"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Briefcase,
  Building2,
  CalendarDays,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GraduationCap,
  Home,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  UtensilsCrossed,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ListingQuickActions } from "@/components/public/listing-quick-actions";
import { useActiveIntent } from "@/hooks/use-active-intent";
import { useUserLocation } from "@/hooks/use-user-location";
import {
  INTENT_MODES,
  type IntentIconName,
  type IntentModeConfig,
  type IntentModeId,
} from "@/lib/catalog/intent-modes";
import {
  buildBusinessSeoUrl,
  buildCourseSeoUrl,
  buildDiscoverySeoUrl,
  buildJobSeoUrl,
  buildProfessionalSeoUrl,
  extractCleanCity,
} from "@/lib/utils/seo-slug";
import { cn } from "@/lib/utils";

interface CategoryRow {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  category_type: string;
}

const ICON_MAP: Record<IntentIconName, React.ComponentType<{ className?: string }>> = {
  ShoppingBag,
  Wrench,
  GraduationCap,
  Briefcase,
  Home,
  Car,
  Wallet,
  UtensilsCrossed,
  BedDouble,
  CalendarDays,
  MapPin,
  Users,
};

function renderIntentIcon(name: IntentIconName, className?: string) {
  const IconComp = ICON_MAP[name] || ShoppingBag;
  return <IconComp className={className} />;
}

interface IntentMarketplaceHubProps {
  /** Optional location override label */
  locationLabel?: string;
}

export function IntentMarketplaceHub({ locationLabel }: IntentMarketplaceHubProps) {
  const router = useRouter();
  const { location: userLocation } = useUserLocation();
  const {
    mounted,
    activeIntent,
    activeMode,
    intentConfig,
    setActiveIntent,
    clearActiveIntent,
  } = useActiveIntent();

  // Stage management: 1 = Choose Intent, 2 = Select Category, 3 = Focused Experience
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [draftMode, setDraftMode] = useState<IntentModeId>("products");

  // Stage 2: dynamic categories & subcategories from existing /api/public/categories
  const [catSearch, setCatSearch] = useState("");
  const [rootCategories, setRootCategories] = useState<CategoryRow[]>([]);
  const [loadingRootCats, setLoadingRootCats] = useState(false);
  const [selectedCat, setSelectedCat] = useState<CategoryRow | null>(null);
  const [subcategories, setSubcategories] = useState<CategoryRow[]>([]);
  const [loadingSubcats, setLoadingSubcats] = useState(false);

  // Stage 3: locked intent listings & intent-specific filters
  const [focusedQuery, setFocusedQuery] = useState("");
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [focusedPage, setFocusedPage] = useState(1);
  const [loadingListings, setLoadingListings] = useState(false);
  const [focusedItems, setFocusedItems] = useState<any[]>([]);

  // Synchronize initial / persisted active mode when hydrated (without overriding explicit Stage 2 transitions)
  const hydratedStageRef = React.useRef(false);
  useEffect(() => {
    if (!mounted) return;
    const pendingStage2 =
      typeof window !== "undefined" && sessionStorage.getItem("143panda_intent_stage") === "2";
    if (pendingStage2) {
      if (typeof window !== "undefined") sessionStorage.removeItem("143panda_intent_stage");
      if (activeMode) setDraftMode(activeMode);
      setStage(2);
      hydratedStageRef.current = true;
      return;
    }
    if (!hydratedStageRef.current) {
      hydratedStageRef.current = true;
      if (activeMode && intentConfig) {
        setDraftMode(activeMode);
        setStage(3);
      } else {
        setStage(1);
      }
    }
  }, [mounted, activeMode, intentConfig]);

  // Listen for global "open-intent-selector" & "open-intent-stage2" events
  useEffect(() => {
    const handleOpenSelector = () => {
      setStage(1);
      setSelectedCat(null);
      setSubcategories([]);
      setCatSearch("");
      setFocusedItems([]);
      setFilterValues({});
      const el = document.getElementById("intent-marketplace-hub");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    const handleOpenStage2 = (e: any) => {
      const m = e?.detail?.mode as IntentModeId | undefined;
      if (m) setDraftMode(m);
      setSelectedCat(null);
      setSubcategories([]);
      setFilterValues({});
      setFocusedQuery("");
      setFocusedPage(1);
      setStage(2);
      const el = document.getElementById("intent-marketplace-hub");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    window.addEventListener("143panda-open-intent-selector", handleOpenSelector);
    window.addEventListener("143panda-open-intent-stage2", handleOpenStage2);
    return () => {
      window.removeEventListener("143panda-open-intent-selector", handleOpenSelector);
      window.removeEventListener("143panda-open-intent-stage2", handleOpenStage2);
    };
  }, []);

  const currentCfg: IntentModeConfig | null = useMemo(() => {
    if (stage === 2) return INTENT_MODES.find((m) => m.id === draftMode) || null;
    return intentConfig;
  }, [stage, draftMode, intentConfig]);

  // Fetch root categories dynamically for active/draft intent in Stage 2
  useEffect(() => {
    if (stage !== 2 || !currentCfg) return;
    let cancelled = false;
    setLoadingRootCats(true);
    setRootCategories([]);
    setSelectedCat(null);
    setSubcategories([]);

    fetch(
      `/api/public/categories?type=${encodeURIComponent(currentCfg.categoryApiType)}&onlyRoot=true&limit=200`
    )
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const rows = Array.isArray(json?.data) ? json.data : [];
        setRootCategories(rows);
      })
      .catch(() => {
        if (!cancelled) setRootCategories([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingRootCats(false);
      });

    return () => {
      cancelled = true;
    };
  }, [stage, currentCfg?.id]);

  // Fetch subcategories dynamically when a root category is clicked in Stage 2
  const handleSelectRootCategory = useCallback(async (cat: CategoryRow) => {
    setSelectedCat(cat);
    setSubcategories([]);
    setLoadingSubcats(true);
    try {
      const res = await fetch(`/api/public/categories?parentId=${cat.id}&limit=200`);
      const json = await res.json();
      setSubcategories(Array.isArray(json?.data) ? json.data : []);
    } catch {
      setSubcategories([]);
    } finally {
      setLoadingSubcats(false);
    }
  }, []);

  const filteredRootCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return rootCategories;
    return rootCategories.filter((c) => c.name.toLowerCase().includes(q));
  }, [rootCategories, catSearch]);

  // Fetch Stage 3 focused listings strictly scoped to activeMode + selected category/subcategory
  const fetchFocusedListings = useCallback(async () => {
    if (stage !== 3 || !activeMode || !intentConfig) return;
    setLoadingListings(true);
    try {
      const params = new URLSearchParams();
      params.set("mode", activeMode);
      params.set("type", intentConfig.discoveryType);
      params.set("limit", "18");

      const effectiveCity = extractCleanCity(locationLabel || userLocation);
      if (effectiveCity) params.set("city", effectiveCity);
      if (focusedQuery.trim()) params.set("q", focusedQuery.trim());

      const targetCatId = activeIntent.selected_subcategory_id || activeIntent.selected_category_id;
      if (targetCatId) params.set("categoryId", String(targetCatId));

      if (filterValues.workMode && filterValues.workMode !== "all") {
        params.set("workMode", filterValues.workMode);
      }
      if (filterValues.experience && filterValues.experience !== "all") {
        params.set("experience", filterValues.experience);
      }
      if (filterValues.listingPurpose && filterValues.listingPurpose !== "all") {
        params.set("listingPurpose", filterValues.listingPurpose);
      }
      if (filterValues.fuelType && filterValues.fuelType !== "all") {
        params.set("fuelType", filterValues.fuelType);
      }
      if (filterValues.dietary && filterValues.dietary !== "all") {
        params.set("dietary", filterValues.dietary);
      }

      const res = await fetch(`/api/public/discovery?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json?.data) {
        setFocusedItems([]);
        return;
      }

      const d = json.data;
      let items: any[] = [];
      switch (intentConfig.discoveryType) {
        case "product":
          items = d.products || [];
          break;
        case "service":
        case "financial":
          items = d.services || [];
          break;
        case "course":
          items = d.courses || [];
          break;
        case "job":
          items = d.jobs || [];
          break;
        case "property":
          items = d.properties || [];
          break;
        case "vehicle":
          items = d.vehicles || [];
          break;
        case "dish":
          items = d.dishes || [];
          break;
        case "room":
          items = d.rooms || [];
          break;
        case "event":
          items = d.events || [];
          break;
        case "places":
          items = d.businesses || [];
          break;
        case "professional":
          items = d.professionals || [];
          break;
      }

      // Rating / price client refinement when applicable
      if (filterValues.rating && Number(filterValues.rating) > 0) {
        const minR = Number(filterValues.rating);
        items = items.filter((it) => Number(it.rating || 0) >= minR);
      }
      if (filterValues.priceSort === "price_asc") {
        items = [...items].sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
      } else if (filterValues.priceSort === "price_desc") {
        items = [...items].sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
      }

      setFocusedItems(items);
    } catch {
      setFocusedItems([]);
    } finally {
      setLoadingListings(false);
    }
  }, [
    stage,
    activeMode,
    intentConfig,
    locationLabel,
    userLocation,
    focusedQuery,
    activeIntent.selected_category_id,
    activeIntent.selected_subcategory_id,
    filterValues,
  ]);

  useEffect(() => {
    fetchFocusedListings();
  }, [fetchFocusedListings]);

  const handleSelectIntentImmediate = async (modeId: IntentModeId) => {
    setDraftMode(modeId);
    await setActiveIntent({
      active_mode: modeId,
      selected_category_id: null,
      selected_subcategory_id: null,
      selected_category_name: null,
      selected_category_slug: null,
      selected_subcategory_name: null,
      selected_subcategory_slug: null,
    });
    setFilterValues({});
    setFocusedQuery("");
    setFocusedPage(1);
    setStage(2);
  };

  const handleEnterStage3 = async (options?: {
    category?: CategoryRow | null;
    subcategory?: CategoryRow | null;
  }) => {
    const modeToUse = activeMode || draftMode;
    const cat = options?.category ?? selectedCat;
    const sub = options?.subcategory ?? null;
    await setActiveIntent({
      active_mode: modeToUse,
      selected_category_id: cat?.id ?? null,
      selected_subcategory_id: sub?.id ?? null,
      selected_category_name: cat?.name ?? null,
      selected_category_slug: cat?.slug ?? null,
      selected_subcategory_name: sub?.name ?? null,
      selected_subcategory_slug: sub?.slug ?? null,
    });
    setFocusedPage(1);
    setStage(3);
  };

  const handleChangeMode = async () => {
    await clearActiveIntent();
    setSelectedCat(null);
    setSubcategories([]);
    setFocusedItems([]);
    setFocusedQuery("");
    setFilterValues({});
    setStage(1);
  };

  const buildExplorePortalUrl = () => {
    if (!intentConfig) return "/explore";
    const cityClean = extractCleanCity(locationLabel || userLocation);
    const catSlug = activeIntent.selected_subcategory_slug || activeIntent.selected_category_slug || undefined;
    const seoBase = buildDiscoverySeoUrl({
      type: intentConfig.discoveryType,
      category: catSlug,
      city: cityClean || undefined,
    });
    const sp = new URLSearchParams();
    if (focusedQuery.trim()) sp.set("q", focusedQuery.trim());
    if (activeIntent.selected_category_id) sp.set("categoryId", String(activeIntent.selected_category_id));
    if (activeIntent.selected_subcategory_id) sp.set("subcategoryId", String(activeIntent.selected_subcategory_id));
    const qs = sp.toString();
    return qs ? `${seoBase}?${qs}` : seoBase;
  };

  const PAGE_SIZE = 6;
  const totalPages = Math.max(1, Math.ceil(focusedItems.length / PAGE_SIZE));
  const paginatedItems = focusedItems.slice((focusedPage - 1) * PAGE_SIZE, focusedPage * PAGE_SIZE);

  const getItemHref = (it: any, cfg: IntentModeConfig) => {
    switch (cfg.discoveryType) {
      case "job":
        return buildJobSeoUrl(it);
      case "course":
        return buildCourseSeoUrl(it);
      case "professional":
        return buildProfessionalSeoUrl(it);
      case "places":
        return buildBusinessSeoUrl(it);
      case "product":
        return `/products/${it.slug || it.id}`;
      case "service":
      case "financial":
        return `/services/${it.slug || it.id}`;
      case "property":
        return `/properties/${it.slug || it.id}`;
      case "vehicle":
        return `/vehicles/${it.slug || it.id}`;
      case "event":
        return `/events/${it.slug || it.id}`;
      case "dish":
        return `/dishes/${it.slug || it.id}`;
      case "room":
        return `/rooms/${it.slug || it.id}`;
    }
  };

  return (
    <section
      id="intent-marketplace-hub"
      className="py-7 sm:py-14 bg-gradient-to-b from-slate-50/70 via-white to-slate-50/60 border-b border-slate-100"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-5 sm:space-y-8">
        {/* Top Interactive 3-Stage Stepper Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-2xl bg-sky-50 border border-sky-200/80 text-[#0066EE] text-[11px] sm:text-xs font-extrabold leading-snug max-w-full">
            <Sparkles className="size-3.5 text-amber-500 shrink-0" />
            <span>Choose what you need, and get a focused experience!</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-3 max-w-5xl mx-auto pt-1 sm:pt-2">
            {[
              {
                num: 1,
                title: "Choose Your Intent",
                mobileTitle: "Intent",
                sub: "What are you looking for today?",
              },
              {
                num: 2,
                title: "Select Category",
                mobileTitle: "Category",
                sub: "Choose a category and subcategory",
              },
              {
                num: 3,
                title: "Enjoy Focused Experience",
                mobileTitle: "Explore",
                sub: intentConfig
                  ? `Search, filter and explore ${intentConfig.shortLabel} only`
                  : "Search, filter and explore your selection only",
              },
            ].map((s) => {
              const isCurrent = stage === s.num;
              const isDone = stage > s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => {
                    if (s.num === 1) handleChangeMode();
                    else if (s.num === 2 && (activeMode || draftMode)) setStage(2);
                    else if (s.num === 3 && activeMode) setStage(3);
                  }}
                  className={cn(
                    "flex flex-col sm:flex-row items-center sm:items-center gap-1.5 sm:gap-3 px-2 sm:px-4 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl border text-center sm:text-left transition-all cursor-pointer min-w-0",
                    isCurrent
                      ? "bg-[#0066EE] text-white border-[#0066EE] shadow-md shadow-blue-600/20"
                      : isDone
                      ? "bg-sky-50/90 text-slate-900 border-sky-200"
                      : "bg-white text-slate-500 border-slate-200/80"
                  )}
                >
                  <span
                    className={cn(
                      "size-6 sm:size-7 rounded-full flex items-center justify-center text-[11px] sm:text-xs font-black shrink-0",
                      isCurrent
                        ? "bg-white text-[#0066EE]"
                        : isDone
                        ? "bg-[#0066EE] text-white"
                        : "bg-slate-100 text-slate-600"
                    )}
                  >
                    {isDone ? <Check className="size-3.5" /> : s.num}
                  </span>
                  <div className="min-w-0 w-full">
                    <div className="text-[11px] sm:text-xs font-extrabold truncate sm:hidden">{s.mobileTitle}</div>
                    <div className="hidden sm:block text-xs font-extrabold truncate">{s.title}</div>
                    <div
                      className={cn(
                        "hidden md:block text-[11px] truncate",
                        isCurrent ? "text-blue-100" : "text-slate-500"
                      )}
                    >
                      {s.sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* STAGE 1: INITIAL INTENT SELECTION SCREEN */}
        {stage === 1 && (
          <Card className="max-w-5xl mx-auto p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200/90 bg-white shadow-sm space-y-5">
            <div className="text-center space-y-1">
              <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight">
                What are you looking for today?
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Choose one option to get started.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {INTENT_MODES.map((m) => {
                const selected = draftMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectIntentImmediate(m.id)}
                    className={cn(
                      "relative flex flex-col items-center text-center p-4 rounded-2xl border transition-all cursor-pointer group",
                      selected
                        ? "border-[#0066EE] bg-sky-50/70 ring-2 ring-[#0066EE]/20 shadow-sm"
                        : "border-slate-200/80 bg-white hover:border-sky-300 hover:bg-slate-50/60"
                    )}
                  >
                    {selected && (
                      <span className="absolute top-2.5 right-2.5 size-5 rounded-full bg-[#0066EE] text-white flex items-center justify-center shadow-xs">
                        <Check className="size-3" />
                      </span>
                    )}
                    <div
                      className={cn(
                        "size-12 rounded-2xl flex items-center justify-center mb-3 transition-transform group-hover:scale-105",
                        m.iconBg,
                        m.iconColor
                      )}
                    >
                      {renderIntentIcon(m.iconName, "size-6")}
                    </div>
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                      {m.title}
                    </span>
                    <span className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-snug">
                      {m.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        {/* STAGE 2: DYNAMIC INTENT-BASED CATEGORY & SUBCATEGORY SELECTION */}
        {stage === 2 && currentCfg && (
          <Card className="max-w-5xl mx-auto p-5 sm:p-7 rounded-3xl border border-slate-200/90 bg-white shadow-sm space-y-5">
            {/* Stage 2 Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    "size-10 rounded-xl flex items-center justify-center shrink-0",
                    currentCfg.iconBg,
                    currentCfg.iconColor
                  )}
                >
                  {renderIntentIcon(currentCfg.iconName, "size-5")}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg sm:text-xl font-black text-slate-900">
                      {currentCfg.title}
                    </h2>
                    <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold gap-1">
                      <span>{currentCfg.modeBadge}</span>
                      <Check className="size-3" />
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500">
                    Select a category or browse all {currentCfg.shortLabel.toLowerCase()} listings
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleChangeMode}
                  className="h-8 text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="size-3.5 text-[#0066EE]" />
                  <span>Change Mode</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleEnterStage3({ category: selectedCat, subcategory: null })}
                  className="h-8 text-xs font-bold bg-[#0066EE] hover:bg-[#0052CC] text-white gap-1 cursor-pointer"
                >
                  <span>Explore {currentCfg.shortLabel}</span>
                  <ArrowRight className="size-3.5" />
                </Button>
              </div>
            </div>

            {/* Category Search Filter */}
            <div className="relative">
              <Search className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                placeholder={`Search ${currentCfg.shortLabel.toLowerCase()} categories...`}
                className="w-full h-10 pl-10 pr-4 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0066EE] text-xs sm:text-sm outline-none transition-colors"
              />
            </div>

            {/* Dynamic Category + Subcategory Drilldown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Root Categories List */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {currentCfg.shortLabel} Categories ({filteredRootCategories.length})
                </p>
                {loadingRootCats ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500 border rounded-2xl">
                    <Loader2 className="size-4 animate-spin text-[#0066EE]" />
                    <span>Loading categories...</span>
                  </div>
                ) : filteredRootCategories.length === 0 ? (
                  <div className="p-6 text-center border rounded-2xl space-y-2 bg-slate-50/50">
                    <p className="text-xs text-slate-500">
                      No matching categories found. Browse all {currentCfg.shortLabel.toLowerCase()} directly.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleEnterStage3({ category: null, subcategory: null })}
                      className="text-xs font-bold bg-[#0066EE] hover:bg-[#0052CC] text-white"
                    >
                      View All {currentCfg.shortLabel}
                    </Button>
                  </div>
                ) : (
                  <div className="max-h-[340px] overflow-y-auto space-y-1.5 pr-1">
                    {filteredRootCategories.map((cat) => {
                      const isSel = selectedCat?.id === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleSelectRootCategory(cat)}
                          className={cn(
                            "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm font-bold transition-all cursor-pointer",
                            isSel
                              ? "border-[#0066EE] bg-sky-50/80 text-[#0052CC] shadow-2xs"
                              : "border-slate-200/80 bg-white text-slate-800 hover:border-sky-300 hover:bg-slate-50"
                          )}
                        >
                          <span className="truncate">{cat.name}</span>
                          <ChevronRight
                            className={cn(
                              "size-4 shrink-0",
                              isSel ? "text-[#0066EE]" : "text-slate-400"
                            )}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Subcategories List */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {selectedCat ? `${selectedCat.name} Subcategories` : "Subcategories"}
                </p>
                {!selectedCat ? (
                  <div className="h-full min-h-[180px] flex flex-col items-center justify-center p-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 text-center space-y-2">
                    <SlidersHorizontal className="size-6 text-slate-300" />
                    <p className="text-xs text-slate-500 max-w-xs">
                      Select a category on the left to choose a subcategory, or click{" "}
                      <strong>Explore {currentCfg.shortLabel}</strong> to view all listings.
                    </p>
                  </div>
                ) : loadingSubcats ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500 border rounded-2xl">
                    <Loader2 className="size-4 animate-spin text-[#0066EE]" />
                    <span>Loading subcategories...</span>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        All {selectedCat.name}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleEnterStage3({ category: selectedCat, subcategory: null })}
                        className="h-7 text-[11px] font-bold bg-[#0066EE] hover:bg-[#0052CC] text-white cursor-pointer"
                      >
                        Explore Category <ArrowRight className="size-3 ml-1" />
                      </Button>
                    </div>

                    {subcategories.length > 0 ? (
                      <div className="max-h-[260px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                        {subcategories.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() =>
                              handleEnterStage3({ category: selectedCat, subcategory: sub })
                            }
                            className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 bg-white hover:border-[#0066EE] hover:bg-sky-50/60 text-left text-xs font-semibold text-slate-800 transition-all cursor-pointer"
                          >
                            <span className="truncate">{sub.name}</span>
                            <ChevronRight className="size-3.5 text-slate-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 py-3">
                        Click &quot;Explore Category&quot; above to view all {selectedCat.name} listings.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={handleChangeMode}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0066EE] cursor-pointer"
              >
                <ArrowLeft className="size-3.5" />
                <span>Back to Intent Selection</span>
              </button>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                Example: {currentCfg.examplePath}
              </span>
            </div>
          </Card>
        )}

        {/* STAGE 3: FOCUSED INTENT EXPERIENCE */}
        {stage === 3 && intentConfig && (
          <Card className="max-w-5xl mx-auto p-3.5 sm:p-7 rounded-2xl sm:rounded-3xl border border-slate-200/90 bg-white shadow-sm space-y-4 sm:space-y-5 overflow-hidden">
            {/* Stage 3 Header */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                <div
                  className={cn(
                    "size-10 rounded-xl flex items-center justify-center shrink-0",
                    intentConfig.iconBg,
                    intentConfig.iconColor
                  )}
                >
                  {renderIntentIcon(intentConfig.iconName, "size-5")}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-xl font-black text-slate-900">
                      {intentConfig.shortLabel}
                    </h2>
                    <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] sm:text-[11px] font-bold">
                      {intentConfig.modeBadge} Active
                    </Badge>
                    {(activeIntent.selected_category_name || activeIntent.selected_subcategory_name) && (
                      <Badge
                        variant="outline"
                        className="text-[10px] sm:text-[11px] font-semibold bg-sky-50/70 text-[#0052CC] border-sky-200 max-w-full whitespace-normal text-left leading-snug break-words"
                      >
                        {[activeIntent.selected_category_name, activeIntent.selected_subcategory_name]
                          .filter(Boolean)
                          .join(" › ")}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 leading-snug">
                    Showing only {intentConfig.shortLabel.toLowerCase()} search, filters and listings
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full lg:w-auto shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStage(2)}
                  className="h-8 text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="size-3.5" />
                  <span>Category</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleChangeMode}
                  className="h-8 text-xs font-bold border-sky-200 text-[#0066EE] hover:bg-sky-50 gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="size-3.5" />
                  <span>Change Mode</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => router.push(buildExplorePortalUrl())}
                  className="col-span-2 sm:col-span-1 h-8 text-xs font-bold bg-[#0066EE] hover:bg-[#0052CC] text-white gap-1 cursor-pointer justify-center"
                >
                  <span>Full {intentConfig.shortLabel} Portal</span>
                  <ExternalLink className="size-3" />
                </Button>
              </div>
            </div>

            {/* Intent-Specific Search & Filters Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={focusedQuery}
                  onChange={(e) => {
                    setFocusedQuery(e.target.value);
                    setFocusedPage(1);
                  }}
                  placeholder={intentConfig.searchPlaceholder}
                  className="w-full h-10 pl-10 pr-4 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0066EE] text-xs sm:text-sm outline-none transition-colors"
                />
              </div>

              {intentConfig.filters.map((f) => (
                <select
                  key={f.key}
                  value={filterValues[f.key] || f.options[0]?.value || "all"}
                  onChange={(e) => {
                    setFilterValues((prev) => ({ ...prev, [f.key]: e.target.value }));
                    setFocusedPage(1);
                  }}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none cursor-pointer"
                  aria-label={f.label}
                >
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ))}
            </div>

            {/* Intent-Locked Listings Feed */}
            {loadingListings ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="size-5 animate-spin text-[#0066EE]" />
                <span>Loading {intentConfig.shortLabel.toLowerCase()} listings...</span>
              </div>
            ) : paginatedItems.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 space-y-2">
                <p className="text-sm font-bold text-slate-800">
                  No matching {intentConfig.shortLabel.toLowerCase()} found for your current filters.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {(focusedQuery || activeIntent.selected_category_id) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setFocusedQuery("");
                        setFilterValues({});
                        handleEnterStage3({ category: null, subcategory: null });
                      }}
                      className="text-xs font-bold cursor-pointer"
                    >
                      Clear Filters
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => router.push(buildExplorePortalUrl())}
                    className="text-xs font-bold bg-[#0066EE] hover:bg-[#0052CC] text-white cursor-pointer"
                  >
                    Browse All {intentConfig.shortLabel}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 overflow-hidden bg-white">
                  {paginatedItems.map((it, idx) => {
                    const href = getItemHref(it, intentConfig);
                    const title = it.title || it.name || "Listing";
                    const org =
                      it.company_name ||
                      it.seller_info?.business_name ||
                      it.business_name ||
                      it.institution_name ||
                      it.university_name ||
                      it.designation ||
                      "";
                    const loc =
                      it.location ||
                      it.locality ||
                      it.city ||
                      it.seller_info?.city ||
                      "India";
                    const metaRight =
                      intentConfig.discoveryType === "job"
                        ? [it.employment_type || it.work_mode, it.salary_range].filter(Boolean).join(" • ")
                        : Number(it.price || it.suggested_price_inr || it.fee || 0) > 0
                        ? `₹${Number(it.price || it.suggested_price_inr || it.fee).toLocaleString("en-IN")}`
                        : it.category_name || "";

                    return (
                      <div
                        key={`${intentConfig.id}-${it.id}-${idx}`}
                        className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-sky-50/40 transition-colors"
                      >
                        <div className="flex items-start sm:items-center gap-3 min-w-0 w-full sm:flex-1">
                          <div className="size-10 rounded-xl bg-sky-50 border border-sky-100 text-[#0066EE] flex items-center justify-center shrink-0">
                            {renderIntentIcon(intentConfig.iconName, "size-5")}
                          </div>
                          <div className="min-w-0 flex-1">
                            <Link
                              href={href}
                              className="text-sm font-bold text-slate-900 hover:text-[#0066EE] line-clamp-2 sm:truncate block leading-snug"
                            >
                              {title}
                            </Link>
                            <div className="text-[11px] text-slate-500 flex items-center gap-x-2 gap-y-0.5 flex-wrap mt-0.5">
                              {org && <span className="font-semibold text-slate-700">{org}</span>}
                              {loc && (
                                <span className="inline-flex items-center gap-0.5">
                                  <MapPin className="size-3 text-slate-400" />
                                  {loc}
                                </span>
                              )}
                              {metaRight && (
                                <span className="font-bold text-[#0066EE]">{metaRight}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                          <ListingQuickActions
                            compact
                            stopPropagation
                            className="w-full sm:w-auto"
                            phone={it.phone || it.seller_info?.phone || it.business_phone}
                            whatsapp={
                              it.whatsapp ||
                              it.seller_info?.whatsapp ||
                              it.phone ||
                              it.seller_info?.phone ||
                              it.business_phone
                            }
                            email={it.email || it.seller_info?.email}
                            whatsappText={`Hi, I am interested in "${title}".`}
                            emailSubject={`Enquiry: ${title}`}
                            onEnquiry={
                              intentConfig.discoveryType === "product"
                                ? undefined
                                : () => router.push(href)
                            }
                            onEnquiryEmailFallback={() => router.push(href)}
                            cartItem={{
                              id: `${intentConfig.discoveryType === "product" ? "prod" : intentConfig.discoveryType}_${it.id}`,
                              name: title,
                              price: Number(it.price || it.seller_info?.price || it.suggested_price_inr || it.fee || 0),
                              regular_price: it.regular_price ?? null,
                              image_url: it.default_image_url || it.image_url || null,
                              brand: org || intentConfig.shortLabel,
                              unit: it.unit || intentConfig.shortLabel,
                              business_id: Number(it.seller_info?.business_id || it.business_id) || null,
                              business_name: org || null,
                              business_slug: it.seller_info?.business_slug || it.business_slug || null,
                              institution_id: Number(it.institution_id) || null,
                              professional_id:
                                intentConfig.discoveryType === "professional" ? Number(it.id) || null : null,
                              item_type:
                                intentConfig.discoveryType === "product" || intentConfig.discoveryType === "dish"
                                  ? "product"
                                  : "service",
                              vertical_type:
                                intentConfig.discoveryType === "places" ? "place" : intentConfig.discoveryType,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-1.5 pt-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => (
                      <button
                        key={pg}
                        type="button"
                        onClick={() => setFocusedPage(pg)}
                        className={cn(
                          "size-8 rounded-lg text-xs font-bold transition-all cursor-pointer",
                          focusedPage === pg
                            ? "bg-[#0066EE] text-white shadow-xs"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        )}
                      >
                        {pg}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={focusedPage >= totalPages}
                      onClick={() => setFocusedPage((p) => Math.min(totalPages, p + 1))}
                      className="size-8 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                    >
                      <ChevronRight className="size-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </Card>
        )}

        {/* Bottom Highlight Cards matching Reference Flow */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-5xl mx-auto">
          <div className="p-4 rounded-2xl bg-sky-50/80 border border-sky-100 flex items-start gap-3">
            <div className="size-10 rounded-xl bg-[#0066EE]/10 text-[#0066EE] flex items-center justify-center shrink-0">
              <Lock className="size-5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">Locked Experience</h3>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                Only relevant sections are visible (e.g. Jobs mode shows only Jobs).
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-100 flex items-start gap-3">
            <div className="size-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
              <RefreshCw className="size-5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">Change Anytime</h3>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                Switch to another mode whenever you want from the header or page.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-100 flex items-start gap-3">
            <div className="size-10 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
              <Star className="size-5 fill-amber-500" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">One Platform, Many Possibilities</h3>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                Products, Services, Jobs, Property, Food, and more — focused in one place.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
