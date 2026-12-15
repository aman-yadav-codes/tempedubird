"use client";

import React, { useEffect } from "react";
import { Heart } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";
import { makeFavoriteKey, useFavoritesStore, type FavoriteToggleInput } from "@/store/favorites-store";

interface FavoriteHeartButtonProps extends FavoriteToggleInput {
  className?: string;
  iconClassName?: string;
  size?: "sm" | "md";
}

export function FavoriteHeartButton({
  className,
  iconClassName,
  size = "sm",
  ...payload
}: FavoriteHeartButtonProps) {
  const { accessToken } = useAuthStore();
  const keys = useFavoritesStore((s) => s.keys);
  const loadFavorites = useFavoritesStore((s) => s.loadFavorites);
  const toggleFavorite = useFavoritesStore((s) => s.toggleFavorite);

  useEffect(() => {
    if (accessToken) {
      void loadFavorites(accessToken);
    }
  }, [accessToken, loadFavorites]);

  const favKey = makeFavoriteKey(payload.targetType, payload.targetId);
  const isFavorited = Boolean(accessToken && keys[favKey]);

  return (
    <button
      type="button"
      onClick={(e) => void toggleFavorite(payload, e)}
      title={isFavorited ? "Remove from favorites" : "Save to favorites"}
      aria-label={isFavorited ? "Remove from favorites" : "Save to favorites"}
      className={cn(
        "inline-flex items-center justify-center rounded-full border transition-all cursor-pointer shrink-0",
        size === "sm" ? "size-7" : "size-8",
        isFavorited
          ? "bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/50 dark:border-rose-800"
          : "bg-background/90 backdrop-blur-xs text-muted-foreground hover:text-rose-600 border-border/70 hover:border-rose-200 hover:bg-rose-50/70",
        className,
      )}
    >
      <Heart
        className={cn(
          size === "sm" ? "size-3.5" : "size-4",
          isFavorited && "fill-rose-600 text-rose-600",
          iconClassName,
        )}
      />
    </button>
  );
}
