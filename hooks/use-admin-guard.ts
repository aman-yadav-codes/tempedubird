"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useAuthStore } from "@/store";
import { canAccessAdminArea, hasAdminPagePermission, isClientUser, isCustomerUser } from "@/lib/auth/permissions";
import { matchesDisabledBusinessRoute, resolveRouteAccessLevel, type RouteAccessLevel } from "@/lib/auth/route-access";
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
  const isCustomerOrClientFinance =
    (isCustomerUser(user) || isClientUser(user)) &&
    (canonicalPathname === "/admin/finance" || canonicalPathname.startsWith("/admin/finance/"));
  const disabledBusinessTypeRoutes = useAuthStore((s) => s.disabledBusinessTypeRoutes) || [];
  const routeAccessLevels = useAuthStore((s) => s.routeAccessLevels) || {};
  const isPlatformAdmin = Boolean(user?.role_codes?.includes("platform_admin") || user?.is_super_admin);
  const isPlatformAdminPanel = isPlatformAdmin && Boolean(pathname?.startsWith("/platformadmin"));

  const sectionAccessLevel: RouteAccessLevel =
    isPlatformAdminPanel || isSelfServicePage || isPublicPage || isCustomerOrClientFinance
      ? "edit"
      : resolveRouteAccessLevel(canonicalPathname, searchParams, routeAccessLevels, disabledBusinessTypeRoutes);

  // Route blocked if it belongs to a disabled / No-Access module/section
  const isRouteBlockedByBusinessType =
    !isPlatformAdminPanel &&
    !isSelfServicePage &&
    !isCustomerOrClientFinance &&
    (sectionAccessLevel === "none" ||
      disabledBusinessTypeRoutes.some((dr) =>
        matchesDisabledBusinessRoute(canonicalPathname, dr, searchParams),
      ));

  const hasPageAccess = (isPublicPage || isSelfServicePage || hasAdminPagePermission(user, canonicalPathname)) && !isRouteBlockedByBusinessType;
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
      const errorMsg = isRouteBlockedByBusinessType
        ? "You do not have permission to access this module or section."
        : "You don't have permission to access this area.";
      toast.error(errorMsg, {
        id: "permission-required",
      });
      const fallbackTarget = canonicalPathname === "/admin" ? "/admin/account" : "/admin";
      if (canonicalPathname !== fallbackTarget) {
        router.replace(fallbackTarget);
      }
      return;
    }

    if (shouldUseRoleRoutePrefix(pathname, user)) {
      const timer = setTimeout(() => {
        router.replace(toRoleRoutePath(pathname, user));
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [canonicalPathname, hasAdminAccess, hasPageAccess, isAuthenticated, isInitialized, isPublicPage, isRouteBlockedByBusinessType, pathname, router, user]);

  return { isReady, isForbidden, sectionAccessLevel };
}
