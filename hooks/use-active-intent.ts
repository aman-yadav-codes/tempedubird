"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuthStore } from "@/store";
import {
  getIntentConfig,
  normalizeIntentMode,
  type IntentModeConfig,
  type IntentModeId,
} from "@/lib/catalog/intent-modes";

export interface ActiveIntentState {
  user_id?: number | null;
  active_mode: IntentModeId | null;
  selected_category_id: number | null;
  selected_subcategory_id: number | null;
  selected_category_name?: string | null;
  selected_category_slug?: string | null;
  selected_subcategory_name?: string | null;
  selected_subcategory_slug?: string | null;
  updated_at?: string;
  source?: "guest" | "user";
}

const STORAGE_KEY_INTENT = "143panda_active_intent";
const INTENT_CHANGE_EVENT = "143panda-intent-change";

const EMPTY_STATE: ActiveIntentState = {
  user_id: null,
  active_mode: null,
  selected_category_id: null,
  selected_subcategory_id: null,
};

function readStoredIntent(): ActiveIntentState {
  if (typeof window === "undefined") return EMPTY_STATE;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_INTENT);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw);
    const mode = normalizeIntentMode(parsed?.active_mode);
    if (!mode) return EMPTY_STATE;
    return {
      user_id: parsed?.user_id ?? null,
      active_mode: mode,
      selected_category_id: parsed?.selected_category_id ? Number(parsed.selected_category_id) : null,
      selected_subcategory_id: parsed?.selected_subcategory_id ? Number(parsed.selected_subcategory_id) : null,
      selected_category_name: parsed?.selected_category_name || null,
      selected_category_slug: parsed?.selected_category_slug || null,
      selected_subcategory_name: parsed?.selected_subcategory_name || null,
      selected_subcategory_slug: parsed?.selected_subcategory_slug || null,
      updated_at: parsed?.updated_at || undefined,
      source: parsed?.source === "user" ? "user" : "guest",
    };
  } catch {
    return EMPTY_STATE;
  }
}

function writeStoredIntent(next: ActiveIntentState) {
  if (typeof window === "undefined") return;
  try {
    if (!next.active_mode) {
      localStorage.removeItem(STORAGE_KEY_INTENT);
    } else {
      localStorage.setItem(STORAGE_KEY_INTENT, JSON.stringify(next));
    }
    window.dispatchEvent(new CustomEvent(INTENT_CHANGE_EVENT, { detail: next }));
  } catch {
    // ignore storage quota errors
  }
}

export function useActiveIntent() {
  const { user, accessToken, isInitialized } = useAuthStore();
  const [state, setState] = useState<ActiveIntentState>(EMPTY_STATE);
  const [mounted, setMounted] = useState(false);

  // Hydrate from localStorage on client mount & listen for cross-component updates
  useEffect(() => {
    setMounted(true);
    setState(readStoredIntent());

    const handleChange = (e: any) => {
      if (e?.detail) {
        setState(e.detail);
      } else {
        setState(readStoredIntent());
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === STORAGE_KEY_INTENT) {
        setState(readStoredIntent());
      }
    };

    window.addEventListener(INTENT_CHANGE_EVENT, handleChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(INTENT_CHANGE_EVENT, handleChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  // Sync with logged-in user DB preference (preserving guest choice upon fresh login)
  useEffect(() => {
    if (!mounted || !isInitialized || !user?.id) return;
    let cancelled = false;

    async function syncUserPreference() {
      const localPref = readStoredIntent();
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      try {
        const res = await fetch("/api/user/intent", { headers });
        if (!res.ok) return;
        const json = await res.json();
        if (cancelled) return;
        const dbPref = json?.preference;

        // If user just selected an intent as a guest before logging in, persist it to their account
        if (localPref.active_mode && localPref.source === "guest") {
          const putRes = await fetch("/api/user/intent", {
            method: "PUT",
            headers: { "Content-Type": "application/json", ...headers },
            body: JSON.stringify({
              active_mode: localPref.active_mode,
              selected_category_id: localPref.selected_category_id,
              selected_subcategory_id: localPref.selected_subcategory_id,
            }),
          });
          if (putRes.ok && !cancelled) {
            const merged: ActiveIntentState = {
              ...localPref,
              user_id: Number(user!.id),
              source: "user",
            };
            setState(merged);
            writeStoredIntent(merged);
          }
          return;
        }

        // Otherwise load persisted DB mode if local doesn't override
        if (dbPref?.active_mode && !localPref.active_mode) {
          const synced: ActiveIntentState = {
            user_id: Number(user!.id),
            active_mode: normalizeIntentMode(dbPref.active_mode),
            selected_category_id: dbPref.selected_category_id ?? null,
            selected_subcategory_id: dbPref.selected_subcategory_id ?? null,
            updated_at: dbPref.updated_at,
            source: "user",
          };
          setState(synced);
          writeStoredIntent(synced);
        }
      } catch {
        // fail gracefully using localStorage state
      }
    }

    syncUserPreference();
    return () => {
      cancelled = true;
    };
  }, [mounted, isInitialized, user?.id, accessToken]);

  const setActiveIntent = useCallback(
    async (patch: {
      active_mode: IntentModeId | null;
      selected_category_id?: number | null;
      selected_subcategory_id?: number | null;
      selected_category_name?: string | null;
      selected_category_slug?: string | null;
      selected_subcategory_name?: string | null;
      selected_subcategory_slug?: string | null;
    }) => {
      const normalized = normalizeIntentMode(patch.active_mode);
      const nextState: ActiveIntentState = normalized
        ? {
            user_id: user?.id ? Number(user.id) : null,
            active_mode: normalized,
            selected_category_id: patch.selected_category_id ?? null,
            selected_subcategory_id: patch.selected_subcategory_id ?? null,
            selected_category_name: patch.selected_category_name ?? null,
            selected_category_slug: patch.selected_category_slug ?? null,
            selected_subcategory_name: patch.selected_subcategory_name ?? null,
            selected_subcategory_slug: patch.selected_subcategory_slug ?? null,
            updated_at: new Date().toISOString(),
            source: user?.id ? "user" : "guest",
          }
        : EMPTY_STATE;

      setState(nextState);
      writeStoredIntent(nextState);

      if (user?.id) {
        try {
          await fetch("/api/user/intent", {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            },
            body: JSON.stringify({
              active_mode: nextState.active_mode,
              selected_category_id: nextState.selected_category_id,
              selected_subcategory_id: nextState.selected_subcategory_id,
            }),
          });
        } catch {
          // local state already saved
        }
      }
    },
    [user?.id, accessToken]
  );

  const clearActiveIntent = useCallback(() => {
    return setActiveIntent({
      active_mode: null,
      selected_category_id: null,
      selected_subcategory_id: null,
    });
  }, [setActiveIntent]);

  const intentConfig: IntentModeConfig | null = mounted
    ? getIntentConfig(state.active_mode)
    : null;

  return {
    mounted,
    activeIntent: mounted ? state : EMPTY_STATE,
    activeMode: mounted ? state.active_mode : null,
    intentConfig,
    setActiveIntent,
    clearActiveIntent,
  };
}
