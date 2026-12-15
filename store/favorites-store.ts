import { create } from "zustand";
import { toast } from "sonner";
import { checkAuthOrPrompt, useAuthStore } from "@/store";

export interface FavoriteToggleInput {
  targetType: string;
  targetId: number | string;
  businessId?: number | null;
  professionalId?: number | null;
  productId?: number | null;
  serviceId?: number | null;
  courseId?: number | null;
  title?: string | null;
  subtitle?: string | null;
  imageUrl?: string | null;
  targetUrl?: string | null;
  price?: number | string | null;
  businessName?: string | null;
}

interface FavoritesState {
  keys: Record<string, boolean>;
  loadedForToken: string | null;
  loading: boolean;
  loadFavorites: (token?: string | null, force?: boolean) => Promise<void>;
  isFavorited: (targetType: string, targetId: number | string | null | undefined) => boolean;
  toggleFavorite: (input: FavoriteToggleInput, e?: React.MouseEvent) => Promise<boolean>;
  clearFavorites: () => void;
}

let inFlightFavoritesPromise: Promise<void> | null = null;

export function makeFavoriteKey(targetType: string, targetId: number | string): string {
  return `${String(targetType || "").toLowerCase().trim()}-${String(targetId).trim()}`;
}

export const useFavoritesStore = create<FavoritesState>((set, get) => ({
  keys: {},
  loadedForToken: null,
  loading: false,

  loadFavorites: async (token?: string | null, force = false) => {
    const activeToken = token ?? useAuthStore.getState().accessToken;
    if (!activeToken) {
      set({ keys: {}, loadedForToken: null, loading: false });
      return;
    }
    if (!force && get().loadedForToken === activeToken) return;
    if (inFlightFavoritesPromise && !force) return inFlightFavoritesPromise;

    set({ loading: true });
    inFlightFavoritesPromise = fetch("/api/customer/favorites", {
      headers: { Authorization: `Bearer ${activeToken}` },
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return;
        const json = await res.json().catch(() => ({}));
        const nextKeys: Record<string, boolean> = {};
        if (Array.isArray(json?.data)) {
          for (const item of json.data) {
            const eid =
              item.entity_id ||
              (item.target_type === "business" ? item.business_id : null) ||
              (item.target_type === "professional" ? item.professional_id : null) ||
              (item.target_type === "product" ? item.product_id : null) ||
              (item.target_type === "service" ? item.service_id : null) ||
              item.program_id ||
              item.business_id ||
              item.professional_id ||
              item.product_id ||
              item.service_id;
            if (item.target_type && eid !== null && eid !== undefined) {
              nextKeys[makeFavoriteKey(item.target_type, eid)] = true;
            }
          }
        }
        set({ keys: nextKeys, loadedForToken: activeToken });
      })
      .catch(() => {})
      .finally(() => {
        set({ loading: false });
        inFlightFavoritesPromise = null;
      });

    return inFlightFavoritesPromise;
  },

  isFavorited: (targetType, targetId) => {
    if (!targetType || targetId === null || targetId === undefined) return false;
    return Boolean(get().keys[makeFavoriteKey(targetType, targetId)]);
  },

  toggleFavorite: async (input, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!checkAuthOrPrompt("Please sign in to save favorites to your account", e)) {
      return false;
    }

    const activeToken = useAuthStore.getState().accessToken;
    const key = makeFavoriteKey(input.targetType, input.targetId);
    const wasFav = Boolean(get().keys[key]);

    // Optimistic toggle
    set((state) => {
      const next = { ...state.keys };
      if (wasFav) delete next[key];
      else next[key] = true;
      return { keys: next };
    });

    try {
      const res = await fetch("/api/customer/favorites", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
        },
        body: JSON.stringify(input),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "Failed to update favorite");
      }
      toast.success(json?.message || (wasFav ? "Removed from favorites" : "Saved to favorites!"));
      return Boolean(json?.saved);
    } catch (err: unknown) {
      // Revert optimistic update
      set((state) => {
        const next = { ...state.keys };
        if (wasFav) next[key] = true;
        else delete next[key];
        return { keys: next };
      });
      toast.error(err instanceof Error ? err.message : "Error updating favorite");
      return wasFav;
    }
  },

  clearFavorites: () => set({ keys: {}, loadedForToken: null }),
}));
