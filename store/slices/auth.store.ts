// store/slices/auth.store.ts
// Global auth state stored only in memory.

import { create } from "zustand";
import { toast } from "sonner";
import { hasPermission as userHasPermission, isPlatformAdminUser } from "@/lib/auth/permissions";
import { isPlatformAdminRestrictedUser } from "@/lib/auth/store-ownership";
import { resolveRouteAccessLevel, type RouteAccessLevel } from "@/lib/auth/route-access";
import type { SessionUser } from "@/lib/auth/session-user";

export type SafeUser = SessionUser;

interface AuthState {
  user: SafeUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isInitialized: boolean;

  // Global Auth Modal trigger
  authModalOpen: boolean;
  authModalReason: string;
  setAuthModalOpen: (open: boolean, reason?: string) => void;
  requireAuth: (action: () => void, reason?: string) => boolean;

  setAuth: (user: SafeUser, accessToken: string) => void;
  clearAuth: () => void;
  setInitialized: () => void;
  updateUser: (partial: Partial<SafeUser>) => void;
  hasRole: (role: string) => boolean;
  hasPermission: (permission: string, institutionId?: number | null) => boolean;
  disabledBusinessTypeRoutes: string[];
  setDisabledBusinessTypeRoutes: (routes: string[]) => void;
  routeAccessLevels: Record<string, RouteAccessLevel>;
  moduleAccessLevels: Record<string, RouteAccessLevel>;
  setSectionAccessLevels: (
    routeLevels: Record<string, RouteAccessLevel>,
    moduleLevels: Record<string, RouteAccessLevel>,
  ) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isInitialized: false,
  disabledBusinessTypeRoutes: [],
  routeAccessLevels: {},
  moduleAccessLevels: {},

  authModalOpen: false,
  authModalReason: "",
  setAuthModalOpen: (open, reason = "") =>
    set({ authModalOpen: open, authModalReason: reason }),

  requireAuth: (action, reason = "Please sign in to continue") => {
    const state = get();
    if (state.isAuthenticated && state.user) {
      action();
      return true;
    }
    toast.error(reason);
    set({ authModalOpen: true, authModalReason: reason });
    return false;
  },

  setAuth: (user, accessToken) =>
    set({ user, accessToken, isAuthenticated: true, authModalOpen: false, authModalReason: "" }),

  clearAuth: () =>
    set({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      disabledBusinessTypeRoutes: [],
      routeAccessLevels: {},
      moduleAccessLevels: {},
    }),

  setInitialized: () => set({ isInitialized: true }),

  setDisabledBusinessTypeRoutes: (disabledBusinessTypeRoutes) =>
    set({ disabledBusinessTypeRoutes }),

  setSectionAccessLevels: (routeAccessLevels, moduleAccessLevels) =>
    set({ routeAccessLevels, moduleAccessLevels }),

  updateUser: (partial) => {
    const current = get().user;
    if (!current) return;
    set({ user: { ...current, ...partial } });
  },

  hasRole: (role) => {
    const user = get().user;
    return (
      user?.roles?.includes(role) ||
      user?.primary_role === role ||
      false
    );
  },

  hasPermission: (permission, institutionId = null) => {
    const state = get();
    const user = state.user;
    if (
      typeof window !== "undefined" &&
      user &&
      !isPlatformAdminUser(user) &&
      !window.location.pathname.startsWith("/platformadmin") &&
      (window.location.pathname.startsWith("/admin") ||
        window.location.pathname.startsWith("/workspace") ||
        window.location.pathname.startsWith("/staff") ||
        window.location.pathname.startsWith("/teacher"))
    ) {
      const level = resolveRouteAccessLevel(
        window.location.pathname,
        new URLSearchParams(window.location.search),
        state.routeAccessLevels,
        state.disabledBusinessTypeRoutes,
      );
      if (level === "none") return false;
      if (
        level === "view" &&
        /\.(create|edit|update|delete|manage|approve|publish|assign)(\.|$)/i.test(permission)
      ) {
        return false;
      }
    }
    return userHasPermission(user, permission, { institutionId });
  },
}));

/**
 * Global helper to guard actions (apply, book, buy, add to cart, direction, call, whatsapp).
 * If user is not logged in:
 * - Prevents default event & stops propagation
 * - Shows toast error message
 * - Opens global AuthModalDialog
 * Returns true if authenticated, false otherwise.
 */
export function checkAuthOrPrompt(
  reason: string = "Please sign in to continue",
  e?: React.SyntheticEvent
): boolean {
  const state = useAuthStore.getState();
  if (state.isAuthenticated && state.user) {
    return true;
  }
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  toast.error(reason);
  state.setAuthModalOpen(true, reason);
  return false;
}

export function checkBuyerActionAllowed(
  authReason: string = "Please sign in to continue",
  actionLabel: string = "place bookings, orders, or enquiries",
  e?: React.SyntheticEvent
): boolean {
  if (!checkAuthOrPrompt(authReason, e)) {
    return false;
  }
  const user = useAuthStore.getState().user;
  if (isPlatformAdminRestrictedUser(user)) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    toast.error(`Platform Admin Restriction: Platform Admin accounts cannot ${actionLabel}.`);
    return false;
  }
  return true;
}
