import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import {
  ensureCategoryBusinessTypeRolesSchema,
  getCategoryAndSubcategoryLists,
  resolveCategoryRolesWithMeta,
} from "@/lib/auth/category-business-type-roles";

/**
 * GET /api/admin/business-type-access/category-roles
 * Query params:
 * - categoryId (optional root business category id)
 * - subcategoryId (optional subcategory id; 0 or omitted = All Subcategories)
 * - businessTypeId (optional direct institution_types.id fallback)
 */
export async function GET(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isPlatformAdminUser(user)) {
      return NextResponse.json({ error: "Platform Admin access required" }, { status: 403 });
    }

    await ensureCategoryBusinessTypeRolesSchema(db);

    const { searchParams } = new URL(request.url);
    const requestedCatId = Number(searchParams.get("categoryId") || 0);
    const requestedSubId = Number(searchParams.get("subcategoryId") || 0);
    const requestedBtId = Number(searchParams.get("businessTypeId") || 0);

    const { businessTypes, categories, subcategories } =
      await getCategoryAndSubcategoryLists(db);

    const selectedCategory =
      categories.find((c) => c.id === requestedCatId) ??
      (requestedBtId > 0
        ? categories.find((c) => c.business_type_id === requestedBtId) ?? null
        : categories[0] ?? null);

    const categoryId = selectedCategory ? selectedCategory.id : 0;
    const filteredSubcategories = categoryId > 0
      ? subcategories.filter((s) => s.parent_id === categoryId)
      : [];

    const validSubcategory =
      requestedSubId > 0
        ? filteredSubcategories.find((s) => s.id === requestedSubId) ?? null
        : null;
    const subcategoryId = validSubcategory ? validSubcategory.id : 0;

    const resolvedBtId =
      selectedCategory?.business_type_id ??
      (requestedBtId > 0 ? requestedBtId : null);
    const selectedBusinessType = resolvedBtId
      ? businessTypes.find((b) => Number(b.id) === resolvedBtId) ?? null
      : null;

    const resolved = await resolveCategoryRolesWithMeta({
      categoryId,
      subcategoryId,
      businessTypeId: selectedBusinessType ? Number(selectedBusinessType.id) : null,
    });

    const enabledCount = resolved.roles.filter((r) => r.is_enabled).length;

    return NextResponse.json({
      categories,
      subcategories: filteredSubcategories,
      allSubcategories: subcategories,
      businessTypes,
      selectedCategory,
      selectedSubcategory: validSubcategory,
      selectedBusinessType,
      roles: resolved.roles,
      enabledCount,
      totalCount: resolved.roles.length,
      hasSubcategoryOverride: resolved.hasSubcategoryOverride,
      hasCategoryOverride: resolved.hasCategoryOverride,
      hasBusinessTypeConfig: resolved.hasBusinessTypeConfig,
    });
  } catch (err) {
    console.error("[GET /api/admin/business-type-access/category-roles] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load category role assignments" },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/admin/business-type-access/category-roles
 * Body: {
 *   categoryId: number,
 *   subcategoryId?: number, // 0 = All Subcategories
 *   businessTypeId?: number | null,
 *   enabledRoleIds?: number[],
 *   resetToParent?: boolean
 * }
 */
export async function PUT(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isPlatformAdminUser(user)) {
      return NextResponse.json({ error: "Platform Admin access required" }, { status: 403 });
    }

    await ensureCategoryBusinessTypeRolesSchema(db);

    const body = await request.json().catch(() => ({}));
    const categoryId = Number(body.categoryId || 0);
    const subcategoryId = Math.max(0, Number(body.subcategoryId || 0));
    let businessTypeId = body.businessTypeId ? Number(body.businessTypeId) : null;
    const resetToParent = Boolean(body.resetToParent);

    if (categoryId <= 0 && (!businessTypeId || businessTypeId <= 0)) {
      return NextResponse.json(
        { error: "A Main Category or Business Type must be selected" },
        { status: 400 }
      );
    }

    // Resolve mapped businessTypeId from category if not explicitly supplied
    if (categoryId > 0 && (!businessTypeId || businessTypeId <= 0)) {
      const { categories } = await getCategoryAndSubcategoryLists(db);
      const matchedCat = categories.find((c) => c.id === categoryId);
      businessTypeId = matchedCat?.business_type_id ?? null;
    }

    // If resetting subcategory override back to its Main Category defaults
    if (resetToParent && categoryId > 0 && subcategoryId > 0) {
      await db.query(
        `DELETE FROM category_business_type_roles WHERE category_id = $1 AND subcategory_id = $2`,
        [categoryId, subcategoryId]
      );
      return NextResponse.json({
        success: true,
        reset: true,
        categoryId,
        subcategoryId,
        businessTypeId,
      });
    }

    if (!Array.isArray(body.enabledRoleIds)) {
      return NextResponse.json(
        { error: "enabledRoleIds must be an array of role IDs" },
        { status: 400 }
      );
    }

    const enabledSet = new Set(
      body.enabledRoleIds.map((id: unknown) => Number(id)).filter((n: number) => Number.isFinite(n) && n > 0)
    );

    const allRolesRes = await db.query<{ id: number }>(
      `SELECT id FROM roles
       WHERE COALESCE(is_deleted, FALSE) = FALSE
         AND LOWER(code) <> 'platform_admin'
         AND institution_id IS NULL`
    );
    const roleIds = allRolesRes.rows.map((r) => Number(r.id));
    const enabledFlags = roleIds.map((id) => enabledSet.has(id));

    const client = await db.connect();
    try {
      await client.query("BEGIN");

      if (categoryId > 0 && roleIds.length > 0) {
        await client.query(
          `INSERT INTO category_business_type_roles (category_id, subcategory_id, business_type_id, role_id, is_enabled, updated_at)
           SELECT $1::int, $2::int, $3::int, unnest($4::int[]), unnest($5::boolean[]), NOW()
           ON CONFLICT (category_id, subcategory_id, role_id)
           DO UPDATE SET
             business_type_id = EXCLUDED.business_type_id,
             is_enabled = EXCLUDED.is_enabled,
             updated_at = NOW()`,
          [categoryId, subcategoryId, businessTypeId, roleIds, enabledFlags]
        );
      }

      // When saving at Main Category level (All Subcategories) or directly for a Business Type,
      // also keep business_type_roles synced so all existing business-type lookups stay consistent.
      if (subcategoryId === 0 && businessTypeId && businessTypeId > 0 && roleIds.length > 0) {
        await client.query(
          `INSERT INTO business_type_roles (business_type_id, role_id, is_enabled, updated_at)
           SELECT $1::int, unnest($2::int[]), unnest($3::boolean[]), NOW()
           ON CONFLICT (business_type_id, role_id)
           DO UPDATE SET is_enabled = EXCLUDED.is_enabled, updated_at = NOW()`,
          [businessTypeId, roleIds, enabledFlags]
        );
        await client.query(
          `UPDATE institution_types SET updated_at = NOW() WHERE id = $1`,
          [businessTypeId]
        );
      }

      await client.query("COMMIT");
    } catch (txErr) {
      await client.query("ROLLBACK");
      throw txErr;
    } finally {
      client.release();
    }

    return NextResponse.json({
      success: true,
      categoryId,
      subcategoryId,
      businessTypeId,
      enabledCount: enabledFlags.filter(Boolean).length,
      totalCount: roleIds.length,
    });
  } catch (err) {
    console.error("[PUT /api/admin/business-type-access/category-roles] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save category role assignments" },
      { status: 500 }
    );
  }
}
