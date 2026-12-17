"use client";

import React, { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Check,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useActiveIntent } from "@/hooks/use-active-intent";
import { useUserLocation } from "@/hooks/use-user-location";
import { useCartStore } from "@/store";
import {
  INTENT_MODES,
  type IntentModeConfig,
  type IntentModeId,
} from "@/lib/catalog/intent-modes";
import { buildDiscoverySeoUrl, extractCleanCity } from "@/lib/utils/seo-slug";
import { cn } from "@/lib/utils";

interface CategoryRow {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  category_type: string;
}

function inferIntentFromPathname(pathname: string | null): IntentModeId {
  const p = (pathname || "").toLowerCase();
  if (p.startsWith("/vehicle")) return "vehicles";
  if (p.startsWith("/propert")) return "property";
  if (p.startsWith("/service")) return "services";
  if (p.startsWith("/course") || p.startsWith("/institute")) return "courses";
  if (p.startsWith("/job")) return "jobs";
  if (p.startsWith("/dish")) return "food";
  if (p.startsWith("/room") || p.startsWith("/hostel")) return "accommodation";
  if (p.startsWith("/event")) return "events";
  if (p.startsWith("/professional")) return "professionals";
  if (p.startsWith("/business") || p.startsWith("/location")) return "places";
  return "products";
}

export function ActiveModeFilterSheet() {
  const pathname = usePathname();
  const router = useRouter();
  const { activeIntent, activeMode, intentConfig, setActiveIntent, clearActiveIntent } =
    useActiveIntent();
  const { location: userLocation, availableLocations, requestLocation, setLocation, isDetecting } =
    useUserLocation();
  const { getTotalCount } = useCartStore();

  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [hasExploreFilters, setHasExploreFilters] = useState(false);

  // Filter draft state
  const [draftMode, setDraftMode] = useState<IntentModeId>("products");
  const [keyword, setKeyword] = useState("");
  const [locValue, setLocValue] = useState("");
  const [radius, setRadius] = useState("no_radius");
  const [minRating, setMinRating] = useState("0");
  const [sortBy, setSortBy] = useState("featured");
  const [selectedCatId, setSelectedCatId] = useState<number | null>(null);
  const [selectedSubcatId, setSelectedSubcatId] = useState<number | null>(null);
  const [extraFilters, setExtraFilters] = useState<Record<string, string>>({});

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [subcategories, setSubcategories] = useState<CategoryRow[]>([]);
  const [loadingCats, setLoadingCats] = useState(false);

  useEffect(() => {
    setMounted(true);
    const checkExploreHost = () => {
      if (typeof document !== "undefined") {
        setHasExploreFilters(document.body.dataset.exploreFilters === "true");
      }
    };
    checkExploreHost();

    const handleExplorePresence = () => checkExploreHost();
    const handleOpenEvent = () => {
      if (typeof document !== "undefined" && document.body.dataset.exploreFilters === "true") {
        return;
      }
      setOpen(true);
    };

    window.addEventListener("143panda-explore-mounted", handleExplorePresence);
    window.addEventListener("143panda-open-active-filter", handleOpenEvent);
    return () => {
      window.removeEventListener("143panda-explore-mounted", handleExplorePresence);
      window.removeEventListener("143panda-open-active-filter", handleOpenEvent);
    };
  }, [pathname]);

  const effectiveMode: IntentModeId = useMemo(
    () => activeMode || inferIntentFromPathname(pathname),
    [activeMode, pathname]
  );

  useEffect(() => {
    if (!open) return;
    setDraftMode(effectiveMode);
    setSelectedCatId(activeIntent.selected_category_id || null);
    setSelectedSubcatId(activeIntent.selected_subcategory_id || null);
    setLocValue(extractCleanCity(userLocation) || "");
  }, [open, effectiveMode, activeIntent.selected_category_id, activeIntent.selected_subcategory_id, userLocation]);

  const effectiveCfg: IntentModeConfig = useMemo(
    () => INTENT_MODES.find((m) => m.id === draftMode) || INTENT_MODES[0],
    [draftMode]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingCats(true);
    fetch(`/api/public/categories?type=${encodeURIComponent(effectiveCfg.categoryApiType)}&onlyRoot=true&limit=200`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled) setCategories(Array.isArray(json?.data) ? json.data : []);
      })
      .catch(() => {
        if (!cancelled) setCategories([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCats(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, effectiveCfg.categoryApiType]);

  useEffect(() => {
    if (!open || !selectedCatId) {
      setSubcategories([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/public/categories?parentId=${selectedCatId}&limit=200`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled) setSubcategories(Array.isArray(json?.data) ? json.data : []);
      })
      .catch(() => {
        if (!cancelled) setSubcategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedCatId]);

  const cartCount = mounted ? getTotalCount() : 0;
  const isAdminRoute =
    pathname?.startsWith("/admin") ||
    pathname?.startsWith("/platformadmin") ||
    pathname?.startsWith("/workspace") ||
    pathname?.startsWith("/student") ||
    pathname?.startsWith("/auth") ||
    pathname?.startsWith("/login");

  if (!mounted || isAdminRoute) return null;

  const handleApply = async () => {
    const chosenCat = categories.find((c) => c.id === selectedCatId) || null;
    const chosenSubcat = subcategories.find((s) => s.id === selectedSubcatId) || null;

    await setActiveIntent({
      active_mode: draftMode,
      selected_category_id: chosenCat?.id ?? null,
      selected_subcategory_id: chosenSubcat?.id ?? null,
      selected_category_name: chosenCat?.name ?? null,
      selected_category_slug: chosenCat?.slug ?? null,
      selected_subcategory_name: chosenSubcat?.name ?? null,
      selected_subcategory_slug: chosenSubcat?.slug ?? null,
    });

    if (locValue.trim()) {
      setLocation(locValue.trim());
    }

    const seoBase = buildDiscoverySeoUrl({
      type: effectiveCfg.discoveryType,
      category: chosenSubcat?.slug || chosenCat?.slug || undefined,
      city: extractCleanCity(locValue || userLocation) || undefined,
    });

    const sp = new URLSearchParams();
    if (keyword.trim()) sp.set("q", keyword.trim());
    if (chosenCat?.id) sp.set("categoryId", String(chosenCat.id));
    if (chosenSubcat?.id) sp.set("subcategoryId", String(chosenSubcat.id));
    if (radius && radius !== "no_radius") sp.set("radius", radius);
    if (minRating && minRating !== "0") sp.set("minRating", minRating);
    if (sortBy && sortBy !== "featured") sp.set("sort", sortBy);
    Object.entries(extraFilters).forEach(([k, v]) => {
      if (v && v !== "all" && v !== "0") sp.set(k, v);
    });

    setOpen(false);
    const qs = sp.toString();
    router.push(qs ? `${seoBase}?${qs}` : seoBase);
  };

  return (
    <>
      {/* Mobile bottom-corner floating Filter icon (hidden when /explore renders its live mobile filter trigger) */}
      {!hasExploreFilters && (
        <div
          className={cn(
            "fixed right-4 z-40 md:hidden transition-all duration-300",
            cartCount > 0 ? "bottom-20" : "bottom-5"
          )}
        >
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="size-12 rounded-full bg-[#0066EE] hover:bg-[#0052CC] text-white shadow-2xl flex items-center justify-center active:scale-95 transition-all cursor-pointer border-2 border-white/50 ring-4 ring-blue-500/20 relative"
            title={`Filter (${intentConfig?.shortLabel || effectiveCfg.shortLabel})`}
            aria-label="Open Active Mode Filter"
          >
            <SlidersHorizontal className="size-5" />
            {(activeMode || activeIntent.selected_category_id || keyword) && (
              <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-amber-400 ring-2 ring-[#0066EE]" />
            )}
          </button>
        </div>
      )}

      {/* Active Mode Filter Dialog (works across Desktop, Tablet, and Mobile) */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[94vw] max-w-lg max-h-[88vh] overflow-y-auto rounded-2xl p-5 border shadow-2xl space-y-4">
          <DialogHeader className="space-y-1 text-left">
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle className="text-base font-black text-slate-900 flex items-center gap-2">
                <SlidersHorizontal className="size-4 text-[#0066EE]" />
                <span>Filter {effectiveCfg.shortLabel}</span>
              </DialogTitle>
              <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                {effectiveCfg.modeBadge}
              </Badge>
            </div>
            <DialogDescription className="text-xs text-slate-500">
              Filter by location, category, rating &amp; active mode preferences.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Switch Intent Mode */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-amber-500" />
                  <span>Active Mode</span>
                </label>
                {activeMode && (
                  <button
                    type="button"
                    onClick={async () => {
                      await clearActiveIntent();
                      setSelectedCatId(null);
                      setSelectedSubcatId(null);
                      setOpen(false);
                      window.dispatchEvent(new CustomEvent("143panda-open-intent-selector"));
                      if (pathname !== "/") router.push("/#intent-marketplace-hub");
                    }}
                    className="text-[11px] font-bold text-[#0066EE] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="size-3" />
                    <span>All Modes</span>
                  </button>
                )}
              </div>
              <select
                value={draftMode}
                onChange={(e) => {
                  const next = e.target.value as IntentModeId;
                  setDraftMode(next);
                  setSelectedCatId(null);
                  setSelectedSubcatId(null);
                  setExtraFilters({});
                }}
                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-900 focus:bg-white focus:border-[#0066EE] outline-none cursor-pointer"
              >
                {INTENT_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.shortLabel})
                  </option>
                ))}
              </select>
            </div>

            {/* Keyword Search */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Keyword Search</label>
              <div className="relative">
                <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={effectiveCfg.searchPlaceholder}
                  className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0066EE] text-xs font-medium text-slate-900 outline-none"
                />
                {keyword && (
                  <button
                    type="button"
                    onClick={() => setKeyword("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Location & Radius */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Location / City</label>
                  <button
                    type="button"
                    onClick={() => requestLocation?.()}
                    disabled={isDetecting}
                    className="text-[11px] font-bold text-emerald-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <LocateFixed className="size-3" />
                    <span>{isDetecting ? "Detecting..." : "Use GPS"}</span>
                  </button>
                </div>
                <div className="relative">
                  <MapPin className="size-3.5 text-[#0066EE] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    list="active-mode-filter-cities"
                    value={locValue}
                    onChange={(e) => setLocValue(e.target.value)}
                    placeholder="City or area (e.g. Varanasi)"
                    className="w-full h-10 pl-8 pr-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0066EE] text-xs font-semibold text-slate-900 outline-none"
                  />
                  <datalist id="active-mode-filter-cities">
                    {availableLocations.map((locName) => (
                      <option key={locName} value={locName} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Distance Radius</label>
                <select
                  value={radius}
                  onChange={(e) => setRadius(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none cursor-pointer"
                >
                  <option value="no_radius">Any Distance (No radius)</option>
                  <option value="5">Within 5 km</option>
                  <option value="10">Within 10 km</option>
                  <option value="25">Within 25 km</option>
                  <option value="50">Within 50 km</option>
                </select>
              </div>
            </div>

            {/* Dynamic Category & Subcategory for Active Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Category</label>
                <select
                  value={selectedCatId || ""}
                  disabled={loadingCats}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    setSelectedCatId(id);
                    setSelectedSubcatId(null);
                  }}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none cursor-pointer disabled:opacity-60"
                >
                  <option value="">
                    {loadingCats ? "Loading..." : `All ${effectiveCfg.shortLabel} Categories`}
                  </option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Subcategory</label>
                <select
                  value={selectedSubcatId || ""}
                  disabled={!selectedCatId || subcategories.length === 0}
                  onChange={(e) => setSelectedSubcatId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none cursor-pointer disabled:opacity-60"
                >
                  <option value="">All Subcategories</option>
                  {subcategories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Rating & Sort */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Minimum Rating</label>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none cursor-pointer"
                >
                  <option value="0">All Ratings</option>
                  <option value="4.5">4.5+ Stars</option>
                  <option value="4.0">4.0+ Stars</option>
                  <option value="3.5">3.5+ Stars</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Sort Results</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none cursor-pointer"
                >
                  <option value="featured">Featured / Default</option>
                  <option value="name_asc">Name (A-Z)</option>
                  <option value="rating_desc">Highest Rated</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                </select>
              </div>
            </div>

            {/* Intent-Specific Filters */}
            {effectiveCfg.filters.filter((f) => f.key !== "rating" && f.key !== "priceSort").length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {effectiveCfg.filters
                  .filter((f) => f.key !== "rating" && f.key !== "priceSort")
                  .map((f) => (
                    <div key={f.key} className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">{f.label}</label>
                      <select
                        value={extraFilters[f.key] || f.options[0]?.value || "all"}
                        onChange={(e) =>
                          setExtraFilters((prev) => ({ ...prev, [f.key]: e.target.value }))
                        }
                        className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none cursor-pointer"
                      >
                        {f.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setKeyword("");
                  setRadius("no_radius");
                  setMinRating("0");
                  setSortBy("featured");
                  setSelectedCatId(null);
                  setSelectedSubcatId(null);
                  setExtraFilters({});
                  toast.info("Filters cleared");
                }}
                className="h-10 px-4 rounded-xl text-xs font-bold cursor-pointer"
              >
                Reset
              </Button>
              <Button
                type="button"
                onClick={handleApply}
                className="flex-1 h-10 rounded-xl bg-[#0066EE] hover:bg-[#0052CC] text-white text-xs font-extrabold gap-1.5 cursor-pointer"
              >
                <Check className="size-4" />
                <span>Apply {effectiveCfg.shortLabel} Filters</span>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
