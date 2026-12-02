import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { resolveBusinessScopeContext, type BusinessScopeContext } from "@/lib/tenancy/business-scope";

export const dynamic = "force-dynamic";

async function resolveScopedCategoryIds(scope: BusinessScopeContext): Promise<number[] | null> {
  if (!scope.isBusinessMode || !scope.businessId) return null;
  if (scope.categoryIds.length === 0 && scope.businessCategoryIds.length === 0) {
    return [];
  }

  const res = await db.query<{ id: number }>(
    `WITH RECURSIVE direct_match AS (
      SELECT id, parent_id
      FROM categories
      WHERE is_deleted = FALSE
        AND (
          id = ANY($1::int[])
          OR parent_id = ANY($1::int[])
          OR business_subcategory_id = ANY($1::int[])
          OR business_category_id = ANY($2::int[])
        )
    ),
    ancestors AS (
      SELECT id, parent_id FROM direct_match
      UNION
      SELECT p.id, p.parent_id
      FROM categories p
      JOIN ancestors a ON a.parent_id = p.id
      WHERE p.is_deleted = FALSE
    )
    SELECT DISTINCT id FROM ancestors`,
    [scope.categoryIds, scope.businessCategoryIds]
  );

  return res.rows.map((r) => Number(r.id));
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const businessCategoryId = searchParams.get("business_category_id") || searchParams.get("category_id");
    const businessCategorySlug = searchParams.get("business_category_slug") || searchParams.get("category_slug");
    const listingTypeParam = searchParams.get("listing_type") || searchParams.get("vertical") || "product";
    const search = searchParams.get("search")?.trim() || "";

    const scope = await resolveBusinessScopeContext(db);
    const scopedCategoryIds = await resolveScopedCategoryIds(scope);

    // Normalize listing type / vertical
    let lt = listingTypeParam.toLowerCase().trim();
    if (lt === "courses") lt = "course";
    if (lt === "products") lt = "product";
    if (lt === "services") lt = "service";
    if (lt === "vehicles") lt = "vehicle";
    if (lt === "properties") lt = "property";
    if (lt === "events") lt = "event";
    if (lt === "dishes") lt = "dish";
    if (lt === "rooms") lt = "room";
    if (lt === "jobs") lt = "job";
    if (lt === "businesses") lt = "business";
    if (lt === "professionals") lt = "professional";
    if (lt === "financial") lt = "finance";
    if (lt === "place" || lt === "places-to-visit") lt = "places";

    // 1. Overall Summary Stats for Categories
    const summaryRes = await db.query(
      scopedCategoryIds !== null
        ? `SELECT 
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = TRUE AND is_deleted = FALSE AND id = ANY($1::int[])) AS active_count,
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = FALSE AND is_deleted = FALSE AND id = ANY($1::int[])) AS inactive_count,
            COUNT(*) FILTER (WHERE is_deleted = FALSE AND id = ANY($1::int[])) AS total_count
          FROM categories`
        : `SELECT 
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = TRUE AND is_deleted = FALSE) AS active_count,
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = FALSE AND is_deleted = FALSE) AS inactive_count,
            COUNT(*) FILTER (WHERE is_deleted = FALSE) AS total_count
          FROM categories`,
      scopedCategoryIds !== null ? [scopedCategoryIds] : []
    );

    const summary = {
      seoActive: Number(summaryRes.rows[0]?.active_count || 0),
      inactive: Number(summaryRes.rows[0]?.inactive_count || 0),
      total: Number(summaryRes.rows[0]?.total_count || 0),
    };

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

      // Attach subcategories and counters
      for (const cat of rootCategories) {
        const subs = subcategoriesByParent.get(cat.id) || [];
        cat.subcategories = subs;
        cat.subcategoriesCount = subs.length;
        cat.activeSubcategoriesCount = subs.filter(
          (s: any) => s.is_seo_active !== false
        ).length;
      }
    }

    return NextResponse.json({
      success: true,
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

    // Update the target category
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

    const updated = updateRes.rows[0];

    // Cascade to children if requested
    let childrenUpdated = 0;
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

    // Refresh summary stats
    const scope = await resolveBusinessScopeContext(db);
    const scopedCategoryIds = await resolveScopedCategoryIds(scope);
    const summaryRes = await db.query(
      scopedCategoryIds !== null
        ? `SELECT 
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = TRUE AND is_deleted = FALSE AND id = ANY($1::int[])) AS active_count,
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = FALSE AND is_deleted = FALSE AND id = ANY($1::int[])) AS inactive_count,
            COUNT(*) FILTER (WHERE is_deleted = FALSE AND id = ANY($1::int[])) AS total_count
          FROM categories`
        : `SELECT 
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = TRUE AND is_deleted = FALSE) AS active_count,
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = FALSE AND is_deleted = FALSE) AS inactive_count,
            COUNT(*) FILTER (WHERE is_deleted = FALSE) AS total_count
          FROM categories`,
      scopedCategoryIds !== null ? [scopedCategoryIds] : []
    );

    const summary = {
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
    const status = err.message === "Forbidden: Admin access required" ? 403 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
