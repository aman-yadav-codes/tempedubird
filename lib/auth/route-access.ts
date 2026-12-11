import { toCanonicalAdminPath } from "@/lib/auth/role-routes";

/**
 * Splits a URL or route string into its canonicalized pathname and parsed query params.
 */
function parseRoute(rawUrl: string): { path: string; params: URLSearchParams; hasQuery: boolean } {
  const withoutHash = (rawUrl || "").split("#")[0].trim();
  const qIdx = withoutHash.indexOf("?");
  const rawPath = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
  const rawQuery = qIdx >= 0 ? withoutHash.slice(qIdx + 1) : "";
  const canonicalPath = toCanonicalAdminPath(rawPath || "/") || "/";
  const normalizedPath = canonicalPath.length > 1 ? canonicalPath.replace(/\/+$/, "") : canonicalPath;
  return {
    path: normalizedPath,
    params: new URLSearchParams(rawQuery),
    hasQuery: qIdx >= 0 && rawQuery.length > 0,
  };
}

const MULTI_TAB_BASE_PATHS = new Set([
  "/admin/settings",
  "/admin/profiles",
  "/admin/company",
  "/admin/analytics",
  "/admin/categories",
  "/admin/access-control",
  "/admin/my-profile",
  "/admin/staff/my-data",
]);

/**
 * Checks whether a target URL (optionally with current SearchParams) matches a disabled route rule.
 * - Query-specific rules (e.g. `/admin/company?tab=faqs`, `/admin/settings?tab=email`) ONLY block that exact tab/section.
 * - Base path rules (e.g. `/admin/operations/tasks`) match that exact path cleanly without breaking sibling sub-tabs.
 */
export function matchesDisabledBusinessRoute(
  targetUrl: string | undefined,
  disabledRule: string,
  currentSearchParams?: URLSearchParams | { get: (name: string) => string | null } | null,
): boolean {
  if (!targetUrl || targetUrl === "#" || !disabledRule) return false;

  const target = parseRoute(targetUrl);
  const rule = parseRoute(disabledRule);

  if (target.path !== rule.path) {
    return false;
  }

  // Rule targets a specific query-parameter tab/section (e.g. ?tab=email, ?section=roles, ?type=vehicle)
  if (rule.hasQuery) {
    for (const [key, expectedVal] of rule.params.entries()) {
      const targetVal = target.params.get(key) ?? currentSearchParams?.get(key) ?? null;
      if (targetVal !== expectedVal) {
        return false;
      }
    }
    return true;
  }

  // If the rule is a bare multi-tab base path (like `/admin/settings` for `settings_general`),
  // only match when the target does NOT explicitly select a different sub-tab query parameter.
  if (MULTI_TAB_BASE_PATHS.has(rule.path)) {
    const activeTab = target.params.get("tab") ?? currentSearchParams?.get("tab");
    const activeSection = target.params.get("section") ?? currentSearchParams?.get("section");
    const activeType = target.params.get("type") ?? currentSearchParams?.get("type");
    if (
      (activeTab && activeTab !== "general") ||
      Boolean(activeSection) ||
      Boolean(activeType)
    ) {
      return false;
    }
  }

  return true;
}

export type RouteAccessLevel = "none" | "view" | "edit";

/**
 * Resolves the effective access level ('none' | 'view' | 'edit') for a route + search params
 * against the user's `routeAccessLevels` map and `disabledBusinessTypeRoutes`.
 */
export function resolveRouteAccessLevel(
  pathname: string | null | undefined,
  currentSearchParams?: URLSearchParams | { get: (name: string) => string | null } | null,
  routeAccessLevels: Record<string, RouteAccessLevel> = {},
  disabledBusinessTypeRoutes: string[] = [],
): RouteAccessLevel {
  if (!pathname) return "edit";
  const canonicalPath = toCanonicalAdminPath(pathname);

  if (
    disabledBusinessTypeRoutes.some((dr) =>
      matchesDisabledBusinessRoute(canonicalPath, dr, currentSearchParams),
    )
  ) {
    return "none";
  }

  const entries = Object.entries(routeAccessLevels || {});
  if (entries.length === 0) return "edit";

  // 1. Prefer exact query-specific matches first (e.g. /admin/company?tab=address)
  const queryMatches: RouteAccessLevel[] = [];
  for (const [ruleRoute, lvl] of entries) {
    if (!ruleRoute.includes("?")) continue;
    if (matchesDisabledBusinessRoute(canonicalPath, ruleRoute, currentSearchParams)) {
      queryMatches.push(lvl);
    }
  }
  if (queryMatches.length > 0) {
    if (queryMatches.includes("edit")) return "edit";
    if (queryMatches.includes("view")) return "view";
    return "none";
  }

  // 2. Fallback to bare route matches
  const baseMatches: RouteAccessLevel[] = [];
  for (const [ruleRoute, lvl] of entries) {
    if (ruleRoute.includes("?")) continue;
    if (matchesDisabledBusinessRoute(canonicalPath, ruleRoute, currentSearchParams)) {
      baseMatches.push(lvl);
    }
  }
  if (baseMatches.length > 0) {
    if (baseMatches.includes("edit")) return "edit";
    if (baseMatches.includes("view")) return "view";
    return "none";
  }

  return "edit";
}

