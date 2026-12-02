// store/slices/auth.store.ts
// Global auth state stored only in memory.

import { create } from "zustand";
import { toast } from "sonner";
import { hasPermission as userHasPermission } from "@/lib/auth/permissions";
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
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isInitialized: false,
  disabledBusinessTypeRoutes: [],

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
    set({ user: null, accessToken: null, isAuthenticated: false, disabledBusinessTypeRoutes: [] }),

  setInitialized: () => set({ isInitialized: true }),

  setDisabledBusinessTypeRoutes: (disabledBusinessTypeRoutes) =>
    set({ disabledBusinessTypeRoutes }),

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
    const user = get().user;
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
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  const state = useAuthStore.getState();
  if (state.isAuthenticated && state.user) {
    return true;
  }
  toast.error(reason);
  state.setAuthModalOpen(true, reason);
  return false;
}
