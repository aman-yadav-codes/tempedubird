"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useAuthStore } from "@/store";
import {
  canAccessAdminArea,
  hasAdminPagePermission,
  isAllowedPortalRouteWithoutBusiness,
  isClientUser,
  isPortalUserWithoutBusiness,
} from "@/lib/auth/permissions";
import {
  hasExplicitRoleAccessGrant,
  matchesDisabledBusinessRoute,
  resolveRouteAccessLevel,
  type RouteAccessLevel,
} from "@/lib/auth/route-access";
import { shouldUseRoleRoutePrefix, toCanonicalAdminPath, toRoleRoutePath } from "@/lib/auth/role-routes";

export function useAdminGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, isInitialized } = useAuthStore();
  const canonicalPathname = toCanonicalAdminPath(pathname);
  const hasAdminAccess = canAccessAdminArea(user);
  const isPublicPage = !canonicalPathname.startsWith("/admin");
  const isSelfServicePage = canonicalPathname === "/admin/account";
  const isCompanyCreateFlow =
    canonicalPathname === "/admin/company" &&
    (searchParams?.get("mode") === "create" || searchParams?.get("new") === "1");
  const portalWithoutBusiness = isPortalUserWithoutBusiness(user);
  const isPortalAllowedNoBiz =
    portalWithoutBusiness &&
    isAllowedPortalRouteWithoutBusiness(canonicalPathname, searchParams, {
      allowClientOperationsWork: isClientUser(user),
    });
  const isBlockedWithoutBusiness = portalWithoutBusiness && !isPublicPage && !isSelfServicePage && !isCompanyCreateFlow && !isPortalAllowedNoBiz;

  const isPortalDirectPersonalFinanceOrSales =
    portalWithoutBusiness &&
    isPortalAllowedNoBiz &&
    !(isClientUser(user) && (canonicalPathname === "/admin/operations/work" || canonicalPathname === "/admin/operations/tasks"));

  const disabledBusinessTypeRoutes = useAuthStore((s) => s.disabledBusinessTypeRoutes) || [];
  const routeAccessLevels = useAuthStore((s) => s.routeAccessLevels) || {};
  const moduleAccessLevels = useAuthStore((s) => s.moduleAccessLevels) || {};
  const isPlatformAdmin = Boolean(user?.role_codes?.includes("platform_admin") || user?.is_super_admin);
  const isPlatformAdminPanel = isPlatformAdmin && Boolean(pathname?.startsWith("/platformadmin"));

  const sectionAccessLevel: RouteAccessLevel =
    isBlockedWithoutBusiness
      ? "none"
      : isPlatformAdminPanel || isSelfServicePage || isCompanyCreateFlow || isPublicPage || isPortalDirectPersonalFinanceOrSales
        ? "edit"
        : resolveRouteAccessLevel(canonicalPathname, searchParams, routeAccessLevels, disabledBusinessTypeRoutes);

  // Route blocked if it belongs to a disabled / No-Access module/section OR requires a registered business/professional profile
  const isRouteBlockedByBusinessType =
    !isPlatformAdminPanel &&
    !isSelfServicePage &&
    !isCompanyCreateFlow &&
    !isPortalDirectPersonalFinanceOrSales &&
    (isBlockedWithoutBusiness ||
      sectionAccessLevel === "none" ||
      disabledBusinessTypeRoutes.some((dr) =>
        matchesDisabledBusinessRoute(canonicalPathname, dr, searchParams),
      ));

  const explicitlyGrantedByRoleAccess =
    !isPlatformAdminPanel &&
    !isBlockedWithoutBusiness &&
    hasExplicitRoleAccessGrant(canonicalPathname, searchParams, routeAccessLevels, moduleAccessLevels);

  const hasPageAccess =
    !isBlockedWithoutBusiness &&
    (isPublicPage ||
      isSelfServicePage ||
      isCompanyCreateFlow ||
      isPortalDirectPersonalFinanceOrSales ||
      explicitlyGrantedByRoleAccess ||
      hasAdminPagePermission(user, canonicalPathname)) &&
    !isRouteBlockedByBusinessType;
  const isForbidden = !isPublicPage && isInitialized && isAuthenticated && (!hasAdminAccess || !hasPageAccess);
  const isReady = isPublicPage || (isInitialized && isAuthenticated && hasAdminAccess && hasPageAccess);

  useEffect(() => {
    if (!isInitialized || isPublicPage) return;

    if (!isAuthenticated) {
      const timer = setTimeout(() => {
        router.replace("/");
      }, 0);
      return () => clearTimeout(timer);
    }

    if (!hasAdminAccess || !hasPageAccess) {
      const errorMsg = isBlockedWithoutBusiness
        ? "Register a business or professional profile to unlock this feature."
        : isRouteBlockedByBusinessType
          ? "You do not have permission to access this module or section."
          : "You don't have permission to access this area.";
      toast.error(errorMsg, {
        id: "permission-required",
      });
      const fallbackCanonical = canonicalPathname === "/admin" ? "/admin/account" : "/admin";
      if (canonicalPathname !== fallbackCanonical) {
        router.replace(toRoleRoutePath(fallbackCanonical, user));
      }
      return;
    }

    if (shouldUseRoleRoutePrefix(pathname, user)) {
      const timer = setTimeout(() => {
        const targetRoute = toRoleRoutePath(pathname, user);
        const query = searchParams?.toString();
        router.replace(query && !targetRoute.includes("?") ? `${targetRoute}?${query}` : targetRoute);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [canonicalPathname, hasAdminAccess, hasPageAccess, isAuthenticated, isBlockedWithoutBusiness, isInitialized, isPublicPage, isRouteBlockedByBusinessType, pathname, router, user]);

  return { isReady, isForbidden, sectionAccessLevel };
}
