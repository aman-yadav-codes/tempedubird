import {
  computeLayeredModuleAccessMap,
  ensureRoleModuleAccessSchema,
  maxAccessLevel,
  type AccessLevel,
  type Queryable,
} from "@/lib/auth/role-module-access";
import {
  isClientUser,
  isCustomerUser,
  isPlatformAdminUser,
  isPortalUserWithoutBusiness,
  type PermissionUser,
} from "@/lib/auth/permissions";
import { toCanonicalAdminPath } from "@/lib/auth/role-routes";
import { resolveCategoryForBusinessType } from "@/lib/auth/business-type-matcher";

const INFRASTRUCTURE_API_PREFIXES = [
  "/api/auth/",
  "/api/admin/business-type-access",
  "/api/admin/role-module-access",
  "/api/admin/access-control",
  "/api/admin/access/",
  "/api/admin/notifications",
  "/api/admin/notification-preferences",
  "/api/admin/activity-counts",
  "/api/admin/account",
  "/api/admin/sections",
  "/api/admin/roles",
  "/api/admin/uploads",
  "/api/admin/geography",
  "/api/admin/institutions/options",
  "/api/admin/dashboard",
  "/api/admin/parent",
  "/api/admin/student/enrollments",
];

const API_ROUTE_RULES: Array<[string, string[]]> = [
  ["/api/admin/company/branches", ["/admin/company?tab=contact-branches", "/admin/company"]],
  ["/api/admin/company/payment-methods", ["/admin/company?tab=payment-methods", "/admin/company"]],
  ["/api/admin/company/pages", ["/admin/company?tab=privacy-policy", "/admin/company?tab=terms-and-conditions", "/admin/company"]],
  ["/api/admin/company/faqs", ["/admin/company?tab=faqs", "/admin/company"]],
  ["/api/admin/company/info", ["/admin/company?tab=contact-branches", "/admin/company?tab=about-institute", "/admin/company?tab=address", "/admin/company"]],
  ["/api/admin/company", ["/admin/company"]],
  ["/api/admin/institutions/gallery", ["/admin/institutions/gallery", "/storefront?tab=gallery"]],
  ["/api/admin/institution/gallery", ["/admin/institutions/gallery", "/storefront?tab=gallery"]],
  ["/api/admin/reviews", ["/admin/reviews", "/admin/institution/reviews"]],
  ["/api/admin/institution/reviews", ["/admin/institution/reviews", "/admin/reviews"]],
  ["/api/admin/staff/performance", ["/admin/staff/performance"]],
  ["/api/admin/performance/leaderboard", ["/admin/performance/leaderboard"]],
  ["/api/admin/staff/attendance", ["/admin/staff/attendance"]],
  ["/api/admin/staff/salary-slips", ["/admin/staff/salary-slips"]],
  ["/api/admin/staff/salary", ["/admin/staff/salary"]],
  ["/api/admin/staff/queries", ["/admin/staff/queries"]],
  ["/api/admin/staff/departments", ["/admin/staff/departments"]],
  ["/api/admin/staff/designations", ["/admin/staff/designations"]],
  ["/api/admin/staff/jobs", ["/admin/staff/jobs"]],
  ["/api/admin/staff/applicants", ["/admin/staff/applicants"]],
  ["/api/admin/staff/documents", ["/admin/staff/my-data?tab=documents", "/admin/staff"]],
  ["/api/admin/staff/generate-documents", ["/admin/staff/generate-documents", "/admin/staff"]],
  ["/api/admin/staff", ["/admin/staff"]],
  ["/api/admin/operations/tasks", ["/admin/operations/work", "/admin/operations/tasks", "/admin/operations"]],
  ["/api/admin/operations/projects", ["/admin/operations/projects", "/admin/operations"]],
  ["/api/admin/operations/work-chat", ["/admin/operations/work-chat", "/admin/operations"]],
  ["/api/admin/operations/work-logs", ["/admin/operations/work-logs", "/admin/operations"]],
  ["/api/admin/operations/project-types", ["/admin/operations/project-types", "/admin/operations"]],
  ["/api/admin/operations/project-pipelines", ["/admin/operations/project-pipelines", "/admin/operations"]],
  ["/api/admin/operations/generate-documents", ["/admin/operations/generate-documents", "/admin/operations"]],
  ["/api/admin/operations/penalty-rules", ["/admin/operations/penalty-rules", "/admin/operations"]],
  ["/api/admin/operations", ["/admin/operations"]],
  ["/api/admin/sales/orders", ["/admin/sales/orders"]],
  ["/api/admin/sales/pipeline", ["/admin/sales/pipeline"]],
  ["/api/admin/sales/bookings", ["/admin/sales/bookings"]],
  ["/api/admin/sales/proposals", ["/admin/sales/proposals"]],
  ["/api/admin/sales/clients", ["/admin/sales/clients"]],
  ["/api/admin/sales/subscribers", ["/admin/sales/subscribers"]],
  ["/api/platformadmin/subscribers", ["/admin/sales/subscribers"]],
  ["/api/admin/sales/enquiries", ["/admin/sales/enquiries"]],
  ["/api/admin/sales/commissions", ["/admin/sales/commissions"]],
  ["/api/admin/sales/leads", ["/admin/sales/leads"]],
  ["/api/admin/customers", ["/admin/sales/customers"]],
  ["/api/admin/finance/transactions", ["/admin/finance/transactions"]],
  ["/api/admin/finance/requests", ["/admin/finance/requests"]],
  ["/api/admin/finance/invoices", ["/admin/finance/invoices"]],
  ["/api/admin/finance/allowance", ["/admin/finance/allowance"]],
  ["/api/admin/finance/expenses", ["/admin/finance/expenses"]],
  ["/api/admin/finance/recurring-expenses", ["/admin/finance/recurring-expenses"]],
  ["/api/admin/finance/performance", ["/admin/finance/performance"]],
  ["/api/admin/finance/payment-methods", ["/admin/finance/payment-methods"]],
  ["/api/admin/finance/categories", ["/admin/finance/categories"]],
  ["/api/admin/finance/transportation-fee", ["/admin/finance/transportation-fee"]],
  ["/api/admin/finance", ["/admin/finance"]],
  ["/api/admin/marketing/products", ["/admin/marketing/products"]],
  ["/api/admin/marketing/services", ["/admin/marketing/services"]],
  ["/api/admin/marketing/courses", ["/admin/marketing/courses"]],
  ["/api/admin/marketing/vehicles", ["/admin/marketing/vehicles"]],
  ["/api/admin/marketing/properties", ["/admin/marketing/properties"]],
  ["/api/admin/marketing/events", ["/admin/marketing/events"]],
  ["/api/admin/marketing/dishes", ["/admin/marketing/dishes"]],
  ["/api/admin/marketing/rooms", ["/admin/marketing/rooms"]],
  ["/api/admin/marketing/places", ["/admin/marketing/places"]],
  ["/api/admin/marketing/packages", ["/admin/marketing/packages"]],
  ["/api/admin/marketing/offers", ["/admin/marketing/offers"]],
  ["/api/admin/settings/performance", ["/admin/settings/performance"]],
  ["/api/admin/settings/email", ["/admin/settings?tab=email", "/admin/settings"]],
  ["/api/admin/settings/security", ["/admin/settings/security"]],
  ["/api/admin/settings", ["/admin/settings"]],
  ["/api/admin/ai", ["/admin/ai-settings"]],
  ["/api/admin/analytics", ["/admin/analytics"]],
  ["/api/admin/students/fee-management", ["/admin/students/fee-management"]],
  ["/api/admin/students/attendance", ["/admin/students/attendance"]],
  ["/api/admin/students/performance", ["/admin/students/performance"]],
  ["/api/admin/students", ["/admin/students"]],
  ["/api/admin/classroom/attendance", ["/admin/classroom/attendance"]],
  ["/api/admin/classroom/achievements", ["/admin/classroom/achievements"]],
  ["/api/admin/classroom/assignments", ["/admin/classroom/assignments"]],
  ["/api/admin/classroom/practice-exams", ["/admin/classroom/practice-exams"]],
  ["/api/admin/classroom/exams", ["/admin/classroom/exams"]],
  ["/api/admin/classroom/results", ["/admin/classroom/results"]],
  ["/api/admin/classroom/my-timetable", ["/admin/classroom/my-timetable"]],
  ["/api/admin/classroom/id-card", ["/admin/classroom/id-card"]],
  ["/api/admin/classroom/fees", ["/admin/classroom/fees"]],
  ["/api/admin/classroom/performance", ["/admin/classroom/performance"]],
  ["/api/admin/classroom", ["/admin/classroom/attendance", "/admin/classroom"]],
  ["/api/admin/student/programs", ["/admin/my-program"]],
  ["/api/admin/guardians", ["/admin/guardians", "/admin/students/guardians"]],
  ["/api/admin/affiliate", ["/admin/affiliate"]],
  ["/api/admin/approvals", ["/admin/approvals"]],
  ["/api/admin/vendors", ["/admin/vendors"]],
  ["/api/admin/inventory", ["/admin/inventory"]],
  ["/api/admin/profiles", ["/admin/profiles"]],
];

export function resolveApiCandidateModuleRoutes(pathname: string): string[] {
  for (const [prefix, routes] of API_ROUTE_RULES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return routes;
    }
  }
  return [];
}

/**
 * Resolves the effective Role Access level ('none' | 'view' | 'edit') for a user across
 * one or more canonical module routes within a business/institution context.
 * Returns null if no layered module-access rules apply or institution context is absent.
 */
export async function resolveUserRouteAccessLevel(
  db: Queryable,
  user: PermissionUser & { id: number },
  options: {
    routes: string[];
    institutionId?: number | null;
    clientRoute?: string | null;
  },
): Promise<AccessLevel | null> {
  if (isPlatformAdminUser(user) || isCustomerUser(user)) {
    return null;
  }

  const targetRoutes = Array.from(
    new Set(options.routes.map((route) => toCanonicalAdminPath(route)).filter(Boolean)),
  );
  if (targetRoutes.length === 0) return null;

  const fallbackMemInst = user.memberships?.[0]?.institution_id ?? null;
  const institutionId = Number(options.institutionId || fallbackMemInst || 0);
  if (!Number.isInteger(institutionId) || institutionId <= 0) return null;

  await ensureRoleModuleAccessSchema(db);

  const ctxRes = await db.query<{
    institution_type_id: number | null;
    category_id: number | null;
    subcategory_id: number | null;
    is_owner: boolean;
  }>(
    `SELECT
       ip.institution_type_id,
       bp.category_id,
       bp.subcategory_id,
       (ip.created_by = $2 OR bp.user_id = $2) AS is_owner
     FROM institution_profiles ip
     LEFT JOIN business_profiles bp ON bp.institution_profile_id = ip.id AND COALESCE(bp.is_active, true) = true
     WHERE ip.id = $1
     LIMIT 1`,
    [institutionId, user.id],
  );
  const ctx = ctxRes.rows[0];
  if (!ctx) return null;

  const memRoles = await db.query<{ role_id: number; role_code: string }>(
    `SELECT im.role_id, r.code AS role_code
     FROM institution_memberships im
     JOIN roles r ON r.id = im.role_id AND COALESCE(r.is_deleted, false) = false
     WHERE im.institution_id = $1
       AND im.user_id = $2
       AND im.is_active = true
       AND COALESCE(im.is_deleted, false) = false`,
    [institutionId, user.id],
  );
  const roleIds = memRoles.rows.map((r) => Number(r.role_id));
  const hasOwnerRole =
    ctx.is_owner ||
    memRoles.rows.some((r) => ["institution_admin", "business_owner"].includes((r.role_code || "").toLowerCase()));

  if (hasOwnerRole) {
    const userOverrideCheck = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM institution_user_module_access WHERE institution_id = $1 AND user_id = $2`,
      [institutionId, user.id],
    );
    if (Number(userOverrideCheck.rows[0]?.cnt || 0) === 0) {
      return null;
    }
  }

  if (roleIds.length === 0) return null;

  let catId = ctx.category_id ? Number(ctx.category_id) : 0;
  const subcatId = ctx.subcategory_id ? Number(ctx.subcategory_id) : 0;
  if (!catId && ctx.institution_type_id) {
    const [typesRes, rootCatsRes] = await Promise.all([
      db.query<{ id: number; name: string; slug: string }>(
        `SELECT id, name, slug FROM institution_types WHERE COALESCE(is_deleted, false) = false ORDER BY id ASC`,
      ),
      db.query<{ id: number; name: string; slug: string }>(
        `SELECT id, name, slug
         FROM categories
         WHERE parent_id IS NULL AND category_type = 'business'
           AND COALESCE(is_deleted, false) = false AND COALESCE(is_active, true) = true
         ORDER BY name ASC`,
      ),
    ]);
    const allTypes = typesRes.rows.map((t) => ({ id: Number(t.id), name: t.name, slug: t.slug }));
    const targetType = allTypes.find((t) => t.id === Number(ctx.institution_type_id));
    const matchedCat = resolveCategoryForBusinessType(
      targetType,
      rootCatsRes.rows.map((c) => ({ id: Number(c.id), name: c.name, slug: c.slug })),
      allTypes,
    );
    if (matchedCat) catId = matchedCat.id;
  }

  const anyRuleRes = await db.query<{ has_any: boolean }>(
    `SELECT (
       EXISTS (SELECT 1 FROM institution_user_module_access WHERE institution_id = $1 AND user_id = $2)
       OR EXISTS (SELECT 1 FROM institution_role_module_access WHERE institution_id = $1 AND role_id = ANY($3::int[]))
       OR EXISTS (
         SELECT 1 FROM role_module_access
         WHERE role_id = ANY($3::int[])
           AND category_id IN (0, $4)
           AND subcategory_id IN (0, $5)
       )
     ) AS has_any`,
    [institutionId, user.id, roleIds, catId, subcatId],
  );
  if (!anyRuleRes.rows[0]?.has_any) return null;

  const modRes = await db.query<{
    id: number;
    parent_module_id: number | null;
    module_key: string;
    route: string;
    btm_enabled: boolean | null;
  }>(
    `SELECT
       sm.id,
       sm.parent_module_id,
       sm.module_key,
       sm.route,
       ${ctx.institution_type_id ? "COALESCE(btm.is_enabled, FALSE)" : "TRUE"} AS btm_enabled
     FROM system_modules sm
     ${
       ctx.institution_type_id
         ? "LEFT JOIN business_type_modules btm ON btm.module_id = sm.id AND btm.business_type_id = $1"
         : ""
     }
     WHERE COALESCE(sm.status, 'active') <> 'deleted'`,
    ctx.institution_type_id ? [ctx.institution_type_id] : [],
  );

  const layered = await computeLayeredModuleAccessMap(db, {
    moduleRows: modRes.rows.map((r) => ({
      id: Number(r.id),
      parent_module_id: r.parent_module_id ? Number(r.parent_module_id) : null,
      module_key: String(r.module_key),
      business_type_enabled: Boolean(r.btm_enabled),
    })),
    roleIds,
    institutionId,
    categoryId: catId,
    subcategoryId: subcatId,
    userId: user.id,
    enforceBusinessTypeGate: Boolean(ctx.institution_type_id),
    preserveOwnerAccessControl: hasOwnerRole,
  });

  const routeLevelMap = new Map<string, AccessLevel>();
  for (const r of modRes.rows) {
    if (r.route) {
      routeLevelMap.set(r.route, layered.effectiveLevelMap.get(Number(r.id)) ?? "edit");
    }
  }

  const normalizedClientRoute = options.clientRoute ? toCanonicalAdminPath(options.clientRoute) : null;
  if (normalizedClientRoute && routeLevelMap.has(normalizedClientRoute)) {
    return routeLevelMap.get(normalizedClientRoute)!;
  }

  let matchedLevel: AccessLevel | null = null;
  for (const candidate of targetRoutes) {
    const lvl = routeLevelMap.get(candidate);
    if (lvl) {
      matchedLevel = matchedLevel ? maxAccessLevel(matchedLevel, lvl) : lvl;
    }
  }

  return matchedLevel;
}

const PORTAL_NO_BUSINESS_ALLOWED_API_PREFIXES = [
  "/api/admin/finance/transactions",
  "/api/admin/finance/invoices",
  "/api/admin/finance/recurring-expenses",
  "/api/admin/finance/performance",
  "/api/admin/finance/categories",
  "/api/admin/finance/income",
  "/api/admin/finance/expense",
  "/api/admin/finance/scan-bill",
  "/api/admin/sales/enquiries",
  "/api/admin/sales/bookings",
  "/api/admin/sales/orders",
  "/api/platformadmin/subscribers",
  "/api/admin/favorites",
  "/api/admin/operations/work-chat",
  "/api/admin/operations/tasks",
  "/api/admin/company",
  "/api/admin/institutions/create-business",
  "/api/admin/customers",
];

/**
 * Enforces configured 3-tier role/section permissions ('none' | 'view' | 'edit') at the API layer.
 * - 'none': blocks both GET and write verbs (POST/PUT/PATCH/DELETE).
 * - 'view': allows GET/HEAD, blocks POST/PUT/PATCH/DELETE with Forbidden error.
 * - 'edit': allows all operations.
 */
export async function enforceApiSectionAccess(
  db: Queryable,
  user: PermissionUser & { id: number },
  req: Request,
): Promise<void> {
  if (isPlatformAdminUser(user)) {
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(req.url);
  } catch {
    return;
  }

  const pathname = parsedUrl.pathname;
  if (!pathname.startsWith("/api/admin/") && !pathname.startsWith("/api/platformadmin/subscribers")) return;
  if (INFRASTRUCTURE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return;

  if (isPortalUserWithoutBusiness(user)) {
    const allowedPortalApi = PORTAL_NO_BUSINESS_ALLOWED_API_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
    if (!allowedPortalApi) {
      throw new Error("Forbidden: Register a business or professional profile to unlock this feature.");
    }
    if (pathname.startsWith("/api/admin/operations/tasks") && !isClientUser(user)) {
      throw new Error("Forbidden: Register a business or professional profile to unlock this feature.");
    }
    // Non-business personal Finance/Sales APIs remain accessible; only client operations work checks Role Access
    if (!pathname.startsWith("/api/admin/operations/tasks")) {
      return;
    }
  }

  if (isCustomerUser(user)) {
    return;
  }

  const referer = req.headers.get("referer") || "";
  if (referer.includes("/platformadmin")) return;

  const method = (req.method || "GET").toUpperCase();
  const isMutation = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  const isWorkspaceRequest =
    req.headers.get("x-workspace-scope") === "1" ||
    /\/(admin|workspace|teacher|staff|client)\b/.test(referer);

  // Never block public storefront GET fetches made while logged in
  if (!isMutation && !isWorkspaceRequest) return;

  const candidateRoutes = resolveApiCandidateModuleRoutes(pathname);
  const clientAdminRoute = req.headers.get("x-admin-route");
  const normalizedClientRoute = clientAdminRoute ? toCanonicalAdminPath(clientAdminRoute) : null;

  const targetRoutes = Array.from(
    new Set([
      ...(normalizedClientRoute ? [normalizedClientRoute] : []),
      ...candidateRoutes,
    ]),
  );
  if (targetRoutes.length === 0) return;

  const headerInst = req.headers.get("x-institution-id");
  const queryInst = parsedUrl.searchParams.get("institutionId") ?? parsedUrl.searchParams.get("institution_id");
  const fallbackMemInst = user.memberships?.[0]?.institution_id ?? null;
  const institutionId = Number(headerInst || queryInst || fallbackMemInst || 0);
  if (!Number.isInteger(institutionId) || institutionId <= 0) return;

  const matchedLevel = await resolveUserRouteAccessLevel(db, user, {
    routes: targetRoutes,
    institutionId,
    clientRoute: normalizedClientRoute,
  });

  if (!matchedLevel) return;

  if (matchedLevel === "none") {
    throw new Error("Forbidden: You do not have access to this section.");
  }

  if (matchedLevel === "view" && isMutation) {
    throw new Error("Forbidden: View-only access. Modifications are not allowed in this section.");
  }
}
