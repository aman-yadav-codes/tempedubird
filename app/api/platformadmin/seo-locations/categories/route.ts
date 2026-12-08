import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";
import {
  getBusinessSeoPreferenceMap,
  upsertBusinessSeoPreferences,
} from "@/lib/db/business-seo-preferences";
import {
  normalizeCategoryType,
  resolveBusinessAllowedListingTypes,
  resolveScopedCategoryIdsForBusiness,
} from "@/lib/tenancy/business-listing-types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    const { searchParams } = new URL(req.url);
    const businessCategoryId = searchParams.get("business_category_id") || searchParams.get("category_id");
    const businessCategorySlug = searchParams.get("business_category_slug") || searchParams.get("category_slug");
    const listingTypeParam = searchParams.get("listing_type") || searchParams.get("vertical") || "product";
    const search = searchParams.get("search")?.trim() || "";

    const scope = await resolveBusinessScopeContext(db, { req });
    const isBusinessMode = Boolean(scope.isBusinessMode && scope.businessId);
    const scopedCategoryIds = await resolveScopedCategoryIdsForBusiness(db, scope);
    const allowedListingTypes = await resolveBusinessAllowedListingTypes(db, scope, scopedCategoryIds);
    const prefMap = isBusinessMode
      ? await getBusinessSeoPreferenceMap(scope.scopeIds, scope.businessId, "category")
      : new Map<number, boolean>();

    // Normalize listing type / vertical
    const lt = normalizeCategoryType(listingTypeParam);

    // 1. Overall Summary Stats for Categories
    const summaryRes = await db.query(
      scopedCategoryIds !== null
        ? `SELECT id, COALESCE(is_seo_active, TRUE) AS is_seo_active
           FROM categories
           WHERE is_deleted = FALSE AND id = ANY($1::int[])`
        : `SELECT 
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = TRUE AND is_deleted = FALSE) AS active_count,
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = FALSE AND is_deleted = FALSE) AS inactive_count,
            COUNT(*) FILTER (WHERE is_deleted = FALSE) AS total_count
          FROM categories`,
      scopedCategoryIds !== null ? [scopedCategoryIds] : []
    );

    const summary =
      scopedCategoryIds !== null
        ? (() => {
            let active = 0;
            let inactive = 0;
            for (const row of summaryRes.rows as Array<{ id: number; is_seo_active: boolean }>) {
              const eff = prefMap.has(Number(row.id))
                ? prefMap.get(Number(row.id))!
                : row.is_seo_active !== false;
              if (eff) active += 1;
              else inactive += 1;
            }
            return {
              seoActive: active,
              inactive,
              total: summaryRes.rows.length,
            };
          })()
        : {
            seoActive: Number(summaryRes.rows[0]?.active_count || 0),
            inactive: Number(summaryRes.rows[0]?.inactive_count || 0),
            total: Number(summaryRes.rows[0]?.total_count || 0),
          };

    if (allowedListingTypes !== null && !allowedListingTypes.includes(lt)) {
      return NextResponse.json({
        success: true,
        isBusinessMode,
        allowedListingTypes,
        summary,
        businessCategories: [],
        typeCategories: [],
        categories: [],
        totalRootCategories: 0,
      });
    }

    // 2. Fetch Root Categories for the chosen listing type (for Step 2 Category dropdown)
    let typeCategoriesSql = "";
    const typeCategoriesParams: any[] = [];
    const scopeFilterForType =
      scopedCategoryIds !== null
        ? (() => {
            typeCategoriesParams.push(scopedCategoryIds);
            return `AND id = ANY($${typeCategoriesParams.length}::int[])`;
          })()
        : "";

    if (lt === "course") {
      typeCategoriesSql = `
        SELECT id, name, slug, icon_url
        FROM categories
        WHERE category_type IN ('academic', 'course', 'courses')
          AND parent_id IS NULL
          AND is_deleted = FALSE
          ${scopeFilterForType}
        ORDER BY name ASC
      `;
    } else if (lt === "places") {
      typeCategoriesSql = `
        SELECT id, name, slug, icon_url
        FROM categories
        WHERE category_type = 'places'
          AND (parent_id = 9652 OR parent_id IS NULL)
          AND is_deleted = FALSE
          ${scopeFilterForType}
        ORDER BY name ASC
      `;
    } else {
      typeCategoriesParams.push(lt);
      typeCategoriesSql = `
        SELECT id, name, slug, icon_url
        FROM categories
        WHERE category_type = $${typeCategoriesParams.length}
          AND parent_id IS NULL
          AND is_deleted = FALSE
          ${scopeFilterForType}
        ORDER BY name ASC
      `;
    }
    const bizCategoriesRes = await db.query(typeCategoriesSql, typeCategoriesParams);

    // 3. Query root categories for the view
    const conditions: string[] = ["c.is_deleted = FALSE"];
    const params: any[] = [];

    if (scopedCategoryIds !== null) {
      params.push(scopedCategoryIds);
      conditions.push(`c.id = ANY($${params.length}::int[])`);
    }

    // Listing Type condition
    if (lt === "course") {
      conditions.push("c.parent_id IS NULL");
      conditions.push(`c.category_type IN ('academic', 'course', 'courses')`);
    } else if (lt === "places") {
      conditions.push(`c.category_type = 'places'`);
      conditions.push(`(c.parent_id = 9652 OR c.parent_id IS NULL)`);
    } else {
      conditions.push("c.parent_id IS NULL");
      params.push(lt);
      conditions.push(`c.category_type = $${params.length}`);
    }

    // Business category filter if specified and not "all"
    if (businessCategoryId && businessCategoryId !== "all" && /^\d+$/.test(businessCategoryId)) {
      params.push(Number(businessCategoryId));
      conditions.push(`c.id = $${params.length}`);
    } else if (businessCategorySlug && businessCategorySlug !== "all") {
      params.push(businessCategorySlug);
      conditions.push(`c.slug = $${params.length}`);
    }

    // Search query
    if (search) {
      params.push(`%${search}%`);
      const sIdx = params.length;
      const subScopeClause =
        scopedCategoryIds !== null
          ? (() => {
              params.push(scopedCategoryIds);
              return ` AND sub.id = ANY($${params.length}::int[])`;
            })()
          : "";
      conditions.push(`(
        c.name ILIKE $${sIdx} 
        OR c.slug ILIKE $${sIdx}
        OR EXISTS (
          SELECT 1 FROM categories sub 
          WHERE sub.parent_id = c.id${subScopeClause} AND (sub.name ILIKE $${sIdx} OR sub.slug ILIKE $${sIdx})
        )
      )`);
    }

    const categoriesQuery = `
      SELECT 
        c.id,
        c.name,
        c.slug,
        c.category_type,
        c.business_category_id,
        c.icon_url,
        COALESCE(c.is_active, TRUE) AS is_active,
        COALESCE(c.is_seo_active, TRUE) AS is_seo_active
      FROM categories c
      WHERE ${conditions.join(" AND ")}
      ORDER BY 
        CASE WHEN c.name ~ '^[0-9]' THEN 1 ELSE 0 END,
        c.name ASC
      LIMIT 150
    `;

    const catRes = await db.query(categoriesQuery, params);
    const rootCategories = catRes.rows;

    // 4. Fetch Subcategories for these root categories
    if (rootCategories.length > 0) {
      const rootIds = rootCategories.map((r: any) => r.id);
      const subParams: any[] = [rootIds];
      const subScopeFilter =
        scopedCategoryIds !== null
          ? (() => {
              subParams.push(scopedCategoryIds);
              return ` AND id = ANY($${subParams.length}::int[])`;
            })()
          : "";
      const subRes = await db.query(
        `
        SELECT 
          id,
          name,
          slug,
          parent_id,
          category_type,
          business_category_id,
          business_subcategory_id,
          COALESCE(is_active, TRUE) AS is_active,
          COALESCE(is_seo_active, TRUE) AS is_seo_active
        FROM categories
        WHERE parent_id = ANY($1)
          AND is_deleted = FALSE${subScopeFilter}
        ORDER BY name ASC
      `,
        subParams
      );

      const subcategoriesByParent = new Map<number, any[]>();
      for (const sub of subRes.rows) {
        const pId = sub.parent_id;
        if (!subcategoriesByParent.has(pId)) {
          subcategoriesByParent.set(pId, []);
        }
        subcategoriesByParent.get(pId)!.push(sub);
      }

      // Attach subcategories and counters (respecting per-business preferences when scoped)
      for (const cat of rootCategories) {
        if (isBusinessMode && prefMap.has(Number(cat.id))) {
          cat.is_seo_active = prefMap.get(Number(cat.id))!;
        }
        const subs = (subcategoriesByParent.get(cat.id) || []).map((s: any) => ({
          ...s,
          is_seo_active:
            isBusinessMode && prefMap.has(Number(s.id))
              ? prefMap.get(Number(s.id))!
              : s.is_seo_active,
        }));
        cat.subcategories = subs;
        cat.subcategoriesCount = subs.length;
        cat.activeSubcategoriesCount = subs.filter(
          (s: any) => s.is_seo_active !== false
        ).length;
      }
    }

    return NextResponse.json({
      success: true,
      isBusinessMode,
      allowedListingTypes,
      summary,
      businessCategories: bizCategoriesRes.rows,
      typeCategories: bizCategoriesRes.rows,
      categories: rootCategories,
      totalRootCategories: rootCategories.length,
    });
  } catch (err: any) {
    console.error("[SEO Categories GET] error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireBusinessOrPlatformAdmin(req);
    const body = await req.json();
    const { id, is_seo_active, cascade } = body;

    if (!id || typeof is_seo_active !== "boolean") {
      return NextResponse.json(
        { error: "id and is_seo_active (boolean) are required." },
        { status: 400 }
      );
    }

    const numId = Number(id);

    const scope = await resolveBusinessScopeContext(db, { req });
    const scopedCategoryIds = await resolveScopedCategoryIdsForBusiness(db, scope);
    if (scopedCategoryIds !== null && !scopedCategoryIds.includes(numId)) {
      return NextResponse.json(
        { error: "Forbidden: Category is outside your business scope." },
        { status: 403 }
      );
    }

    const isBusinessMode = Boolean(scope.isBusinessMode && scope.businessId);
    let updated: any;
    let childrenUpdated = 0;

    if (isBusinessMode && scope.businessId) {
      const catRes = await db.query(
        `SELECT id, name, slug, parent_id, COALESCE(is_active, TRUE) AS is_active, COALESCE(is_seo_active, TRUE) AS is_seo_active
         FROM categories WHERE id = $1 AND is_deleted = FALSE LIMIT 1`,
        [numId]
      );
      if (catRes.rows.length === 0) {
        return NextResponse.json({ error: "Category not found." }, { status: 404 });
      }
      updated = { ...catRes.rows[0], is_seo_active };

      const targetIds = [numId];
      if (cascade && !catRes.rows[0].parent_id) {
        const childRes = await db.query<{ id: number }>(
          scopedCategoryIds !== null
            ? `SELECT id FROM categories WHERE parent_id = $1 AND is_deleted = FALSE AND id = ANY($2::int[])`
            : `SELECT id FROM categories WHERE parent_id = $1 AND is_deleted = FALSE`,
          scopedCategoryIds !== null ? [numId, scopedCategoryIds] : [numId]
        );
        for (const r of childRes.rows) {
          targetIds.push(Number(r.id));
        }
        childrenUpdated = childRes.rows.length;
      }

      await upsertBusinessSeoPreferences({
        businessId: scope.businessId,
        entityType: "category",
        entityIds: targetIds,
        isSeoActive: is_seo_active,
        updatedBy: user?.id ?? null,
      });
    } else {
      // Update the target global category (Platform Admin)
      const updateRes = await db.query(
        `
        UPDATE categories
        SET 
          is_seo_active = $1,
          is_active = $1,
          updated_at = NOW()
        WHERE id = $2
        RETURNING id, name, slug, parent_id, is_active, is_seo_active
      `,
        [is_seo_active, numId]
      );

      if (updateRes.rows.length === 0) {
        return NextResponse.json({ error: "Category not found." }, { status: 404 });
      }

      updated = updateRes.rows[0];

      // Cascade to children if requested
      if (cascade && !updated.parent_id) {
        const cascadeRes = await db.query(
          `
          UPDATE categories
          SET 
            is_seo_active = $1,
            is_active = $1,
            updated_at = NOW()
          WHERE parent_id = $2
          RETURNING id
        `,
          [is_seo_active, numId]
        );
        childrenUpdated = cascadeRes.rowCount || 0;
      }
    }

    // Refresh summary stats
    const summaryRes = await db.query(
      scopedCategoryIds !== null
        ? `SELECT id, COALESCE(is_seo_active, TRUE) AS is_seo_active
           FROM categories
           WHERE is_deleted = FALSE AND id = ANY($1::int[])`
        : `SELECT 
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = TRUE AND is_deleted = FALSE) AS active_count,
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = FALSE AND is_deleted = FALSE) AS inactive_count,
            COUNT(*) FILTER (WHERE is_deleted = FALSE) AS total_count
          FROM categories`,
      scopedCategoryIds !== null ? [scopedCategoryIds] : []
    );

    const summary =
      scopedCategoryIds !== null
        ? await (async () => {
            const prefMap = isBusinessMode
              ? await getBusinessSeoPreferenceMap(scope.scopeIds, scope.businessId, "category")
              : new Map<number, boolean>();
            let active = 0;
            let inactive = 0;
            for (const row of summaryRes.rows as Array<{ id: number; is_seo_active: boolean }>) {
              const eff = prefMap.has(Number(row.id))
                ? prefMap.get(Number(row.id))!
                : row.is_seo_active !== false;
              if (eff) active += 1;
              else inactive += 1;
            }
            return { seoActive: active, inactive, total: summaryRes.rows.length };
          })()
        : {
            seoActive: Number(summaryRes.rows[0]?.active_count || 0),
            inactive: Number(summaryRes.rows[0]?.inactive_count || 0),
            total: Number(summaryRes.rows[0]?.total_count || 0),
          };

    return NextResponse.json({
      success: true,
      data: updated,
      childrenUpdated,
      summary,
    });
  } catch (err: any) {
    const msg = err?.message || "Something went wrong";
    const status = msg === "Unauthorized" || msg === "User not found" ? 401 : msg.includes("Forbidden") ? 403 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
