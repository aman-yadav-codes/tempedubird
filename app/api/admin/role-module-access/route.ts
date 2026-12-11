import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { matchCategoryToBusinessTypeId } from "@/lib/auth/business-type-matcher";
import {
  canUserManageInstitutionModuleAccess,
  ensureRoleModuleAccessSchema,
  getRoleModuleAccessTree,
  resetRoleModuleAccess,
  saveRoleModuleAccess,
  type AccessLevel,
} from "@/lib/auth/role-module-access";

async function resolveScopeAuth(req: Request, requestedInstId: number | null) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const isPlatformAdmin = isPlatformAdminUser(user);

  if (!requestedInstId) {
    if (!isPlatformAdmin) {
      return {
        error: NextResponse.json(
          { error: "institutionId is required for business role access management" },
          { status: 403 },
        ),
      };
    }
    return { user, isPlatformAdmin, institutionId: null };
  }

  const allowed = await canUserManageInstitutionModuleAccess(
    db,
    user,
    requestedInstId,
    isPlatformAdmin,
  );
  if (!allowed) {
    return {
      error: NextResponse.json(
        { error: "You do not have permission to manage role access for this business" },
        { status: 403 },
      ),
    };
  }

  return { user, isPlatformAdmin, institutionId: requestedInstId };
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const instParam = searchParams.get("institutionId");
    const catParam = searchParams.get("categoryId");
    const subcatParam = searchParams.get("subcategoryId");
    const roleParam = searchParams.get("roleId");
    const employeeParam = searchParams.get("employeeUserId");
    const moduleIdParam = searchParams.get("moduleId");
    const parentOnly = searchParams.get("parentOnly") === "1" || (!moduleIdParam && searchParams.get("includeAll") !== "1");

    const requestedInstId = instParam ? Number(instParam) : null;
    if (instParam && (!Number.isFinite(requestedInstId) || (requestedInstId ?? 0) <= 0)) {
      return NextResponse.json({ error: "Invalid institutionId" }, { status: 400 });
    }

    const auth = await resolveScopeAuth(req, requestedInstId);
    if ("error" in auth) return auth.error;

    await ensureRoleModuleAccessSchema(db);

    const hasCategoryParam = catParam !== null && catParam !== "";
    const categoryId = catParam && Number(catParam) > 0 ? Number(catParam) : 0;
    const subcategoryId = categoryId > 0 && subcatParam && Number(subcatParam) > 0 ? Number(subcatParam) : 0;
    const roleId = roleParam ? Number(roleParam) : null;
    const employeeUserId = employeeParam ? Number(employeeParam) : null;
    const moduleId = moduleIdParam && Number(moduleIdParam) > 0 ? Number(moduleIdParam) : null;

    // 1. Load Business Categories & map each to canonical institution_types
    const [allTypesRes, rootCatsRes] = await Promise.all([
      db.query<{ id: number; name: string; slug: string }>(
        `SELECT id, name, slug FROM institution_types WHERE COALESCE(is_deleted, false) = false ORDER BY id ASC`,
      ),
      db.query<{ id: number; name: string; slug: string }>(
        `SELECT id, name, slug
         FROM categories
         WHERE COALESCE(is_deleted, false) = false
           AND COALESCE(is_active, true) = true
           AND category_type = 'business'
           AND parent_id IS NULL
         ORDER BY name ASC`,
      ),
    ]);

    const allTypes = allTypesRes.rows.map((t) => ({
      id: Number(t.id),
      name: t.name,
      slug: t.slug,
    }));

    const businessCategories = rootCatsRes.rows.map((cat) => {
      const matched = matchCategoryToBusinessTypeId(cat.name, cat.slug, allTypes);
      return {
        id: Number(cat.id),
        name: cat.name,
        slug: cat.slug,
        business_type_id: matched?.id ?? null,
        business_type_name: matched?.name ?? null,
      };
    });

    // 2. Load Subcategories dynamically for selected Business Category
    let businessSubcategories: { id: number; name: string; slug: string }[] = [];
    if (!auth.institutionId && categoryId > 0) {
      const subRes = await db.query<{ id: number; name: string; slug: string }>(
        `SELECT id, name, slug
         FROM categories
         WHERE parent_id = $1
           AND COALESCE(is_deleted, false) = false
           AND COALESCE(is_active, true) = true
         ORDER BY name ASC`,
        [categoryId],
      );
      businessSubcategories = subRes.rows.map((s) => ({
        id: Number(s.id),
        name: s.name,
        slug: s.slug,
      }));
    }

    const selectedCategory = businessCategories.find((c) => c.id === categoryId) ?? null;
    const platformSelectedBusinessTypeId = selectedCategory?.business_type_id ?? null;

    // 3. Load roles ONLY when in Business Mode OR when a Category selection has been made in Platform Mode
    let rolesRows: {
      id: number;
      name: string;
      code: string;
      configured_count: string;
      override_count: string;
    }[] = [];

    if (auth.institutionId || hasCategoryParam) {
      const rolesRes = await db.query<{
        id: number;
        name: string;
        code: string;
        configured_count: string;
        override_count: string;
      }>(
        auth.institutionId
          ? `SELECT
               r.id,
               r.name,
               r.code,
               (
                 SELECT COUNT(*) FROM role_module_access rma
                 WHERE rma.role_id = r.id
                   AND rma.category_id = 0
                   AND rma.subcategory_id = 0
                   AND rma.access_level IN ('view', 'edit')
               )::text AS configured_count,
               (
                 SELECT COUNT(*) FROM institution_role_module_access irma
                 WHERE irma.institution_id = $1
                   AND irma.role_id = r.id
                   AND irma.access_level IN ('view', 'edit')
               )::text AS override_count
             FROM roles r
             WHERE COALESCE(r.is_deleted, false) = false
               AND LOWER(r.code) <> 'platform_admin'
               AND (r.institution_id IS NULL OR r.institution_id = $1)
               AND (
                 NOT EXISTS (
                   SELECT 1 FROM business_type_roles btr
                   JOIN institution_profiles ip ON ip.id = $1 AND ip.institution_type_id = btr.business_type_id
                 )
                 OR r.id IN (
                   SELECT btr.role_id FROM business_type_roles btr
                   JOIN institution_profiles ip ON ip.id = $1 AND ip.institution_type_id = btr.business_type_id
                   WHERE btr.is_enabled = true
                 )
                 OR EXISTS (
                   SELECT 1 FROM institution_memberships im
                   WHERE im.institution_id = $1 AND im.role_id = r.id
                     AND im.is_active = true AND COALESCE(im.is_deleted, false) = false
                 )
               )
             ORDER BY r.name ASC`
          : `SELECT
               r.id,
               r.name,
               r.code,
               (
                 SELECT COUNT(*) FROM role_module_access rma
                 WHERE rma.role_id = r.id
                   AND rma.category_id = $1
                   AND rma.subcategory_id = $2
                   AND rma.access_level IN ('view', 'edit')
               )::text AS configured_count,
               '0'::text AS override_count
             FROM roles r
             WHERE COALESCE(r.is_deleted, false) = false
               AND LOWER(r.code) <> 'platform_admin'
               AND r.institution_id IS NULL
               ${
                 platformSelectedBusinessTypeId
                   ? `AND (
                        NOT EXISTS (SELECT 1 FROM business_type_roles btr WHERE btr.business_type_id = $3)
                        OR r.id IN (
                          SELECT btr.role_id FROM business_type_roles btr
                          WHERE btr.business_type_id = $3 AND btr.is_enabled = true
                        )
                      )`
                   : ""
               }
             ORDER BY r.name ASC`,
        auth.institutionId
          ? [auth.institutionId]
          : platformSelectedBusinessTypeId
            ? [categoryId, subcategoryId, platformSelectedBusinessTypeId]
            : [categoryId, subcategoryId],
      );
      rolesRows = rolesRes.rows;
    }

    // 4. Load business employees in Business Mode
    let employees: {
      user_id: number;
      full_name: string;
      email: string | null;
      role_id: number;
      role_name: string;
      role_code: string;
      has_custom_access: boolean;
      custom_enabled_count: number;
    }[] = [];

    if (auth.institutionId) {
      const empRes = await db.query<{
        user_id: number;
        full_name: string;
        email: string | null;
        role_id: number;
        role_name: string;
        role_code: string;
        custom_total: string;
        custom_enabled: string;
      }>(
        `SELECT DISTINCT ON (u.id)
           u.id AS user_id,
           COALESCE(NULLIF(TRIM(u.full_name), ''), u.email, 'User #' || u.id) AS full_name,
           u.email,
           r.id AS role_id,
           r.name AS role_name,
           r.code AS role_code,
           (
             SELECT COUNT(*) FROM institution_user_module_access iuma
             WHERE iuma.institution_id = $1 AND iuma.user_id = u.id
           )::text AS custom_total,
           (
             SELECT COUNT(*) FROM institution_user_module_access iuma
             WHERE iuma.institution_id = $1 AND iuma.user_id = u.id AND iuma.access_level IN ('view', 'edit')
           )::text AS custom_enabled
         FROM institution_memberships im
         JOIN users u ON u.id = im.user_id AND COALESCE(u.is_deleted, false) = false
         JOIN roles r ON r.id = im.role_id AND COALESCE(r.is_deleted, false) = false
         WHERE im.institution_id = $1
           AND im.is_active = true
           AND COALESCE(im.is_deleted, false) = false
         ORDER BY u.id, im.id ASC`,
        [auth.institutionId],
      );

      employees = empRes.rows
        .map((row) => ({
          user_id: Number(row.user_id),
          full_name: row.full_name,
          email: row.email,
          role_id: Number(row.role_id),
          role_name: row.role_name,
          role_code: row.role_code,
          has_custom_access: Number(row.custom_total) > 0,
          custom_enabled_count: Number(row.custom_enabled),
        }))
        .sort((a, b) => a.full_name.localeCompare(b.full_name));
    }

    // 5. Load either parent Modules (fast list) OR a single Module + its Sections on demand
    let accessTree: Awaited<ReturnType<typeof getRoleModuleAccessTree>> | null = null;
    const validRoleSelected =
      roleId &&
      Number.isFinite(roleId) &&
      rolesRows.some((r) => Number(r.id) === roleId);

    if (
      (validRoleSelected && !employeeUserId) ||
      (employeeUserId && Number.isFinite(employeeUserId) && auth.institutionId)
    ) {
      accessTree = await getRoleModuleAccessTree(db, {
        roleId: employeeUserId ? null : roleId,
        institutionId: auth.institutionId,
        userId: employeeUserId,
        categoryId: auth.institutionId ? undefined : categoryId,
        subcategoryId: auth.institutionId ? undefined : subcategoryId,
        explicitBusinessTypeId: auth.institutionId ? undefined : platformSelectedBusinessTypeId,
        parentOnly: moduleId ? false : parentOnly,
        moduleId,
      });
    }

    return NextResponse.json({
      success: true,
      mode: auth.institutionId ? "business" : "platform",
      institutionId: auth.institutionId,
      categoryId,
      subcategoryId,
      businessCategories,
      businessSubcategories,
      roles: rolesRows.map((r) => ({
        id: Number(r.id),
        name: r.name,
        code: r.code,
        configured_count: Number(r.configured_count || 0),
        override_count: Number(r.override_count || 0),
      })),
      employees,
      ...(accessTree || {}),
    });
  } catch (err: unknown) {
    console.error("[GET /api/admin/role-module-access] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load role module access" },
      { status: 500 },
    );
  }
}

function parseAccessLevelRecord(raw: unknown): Record<number, AccessLevel> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>)
      .map(([k, v]) => [Number(k), v] as const)
      .filter(([k, v]) => Number.isFinite(k) && (v === "none" || v === "view" || v === "edit")),
  ) as Record<number, AccessLevel>;
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const institutionId = body?.institutionId ? Number(body.institutionId) : null;
    const categoryId = body?.categoryId ? Number(body.categoryId) : 0;
    const subcategoryId = categoryId > 0 && body?.subcategoryId ? Number(body.subcategoryId) : 0;
    const roleId = body?.roleId ? Number(body.roleId) : null;
    const employeeUserId = body?.employeeUserId ? Number(body.employeeUserId) : null;

    const accessLevels = parseAccessLevelRecord(body?.accessLevels);
    const parentCascadeLevels = parseAccessLevelRecord(body?.parentCascadeLevels);

    const enabledModuleIds: number[] = Array.isArray(body?.enabledModuleIds)
      ? body.enabledModuleIds.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];

    const auth = await resolveScopeAuth(req, institutionId);
    if ("error" in auth) return auth.error;

    if (!roleId && !(auth.institutionId && employeeUserId)) {
      return NextResponse.json(
        { error: "roleId or (institutionId + employeeUserId) is required" },
        { status: 400 },
      );
    }

    const result = await saveRoleModuleAccess(db, {
      roleId,
      institutionId: auth.institutionId,
      userId: employeeUserId,
      categoryId: auth.institutionId ? 0 : categoryId,
      subcategoryId: auth.institutionId ? 0 : subcategoryId,
      accessLevels,
      parentCascadeLevels,
      enabledModuleIds,
      updatedBy: auth.user.id,
    });

    return NextResponse.json({
      success: true,
      message: employeeUserId
        ? `Saved custom employee access (${result.editCount} edit, ${result.viewCount} view, ${result.disabledCount} no access)`
        : auth.institutionId
          ? `Saved business role permissions (${result.editCount} edit, ${result.viewCount} view, ${result.disabledCount} no access)`
          : `Saved role permissions (${result.editCount} edit, ${result.viewCount} view, ${result.disabledCount} no access)`,
      ...result,
    });
  } catch (err: unknown) {
    console.error("[PUT /api/admin/role-module-access] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save role module access" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const institutionId = body?.institutionId ? Number(body.institutionId) : null;
    const categoryId = body?.categoryId ? Number(body.categoryId) : 0;
    const subcategoryId = categoryId > 0 && body?.subcategoryId ? Number(body.subcategoryId) : 0;
    const roleId = body?.roleId ? Number(body.roleId) : null;
    const employeeUserId = body?.employeeUserId ? Number(body.employeeUserId) : null;

    const auth = await resolveScopeAuth(req, institutionId);
    if ("error" in auth) return auth.error;

    if (!roleId && !(auth.institutionId && employeeUserId)) {
      return NextResponse.json(
        { error: "roleId or (institutionId + employeeUserId) is required" },
        { status: 400 },
      );
    }

    await resetRoleModuleAccess(db, {
      roleId,
      institutionId: auth.institutionId,
      userId: employeeUserId,
      categoryId: auth.institutionId ? 0 : categoryId,
      subcategoryId: auth.institutionId ? 0 : subcategoryId,
    });

    return NextResponse.json({
      success: true,
      message: employeeUserId
        ? "Employee access reset to role defaults"
        : auth.institutionId
          ? "Role overrides cleared — reverted to platform defaults"
          : "Role configuration cleared — reverted to inherited defaults",
    });
  } catch (err: unknown) {
    console.error("[POST /api/admin/role-module-access] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reset role module access" },
      { status: 500 },
    );
  }
}
