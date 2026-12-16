"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  MapPin,
  Search,
  ChevronRight,
  ChevronDown,
  Globe,
  Building2,
  Loader2,
  Navigation,
  X,
  ExternalLink,
  Layers,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useUserCountry } from "@/hooks/use-user-country";
import { buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import { DIRECTORY_VERTICALS } from "@/lib/config/directory-verticals";
import type { BrowseLocationNode } from "@/lib/queries/browse-directories";

interface ExploreLocationsDirectoryProps {
  initialCountries: BrowseLocationNode[];
  initialStatesByCountry: Record<string, BrowseLocationNode[]>;
  stats: {
    countries: number;
    states: number;
    cities: number;
    towns: number;
    areasAndNeighborhoods: number;
    counties: number;
  };
  initialCountryCode?: string;
}

const LOCATION_TYPE_BADGE: Record<string, string> = {
  country: "bg-indigo-100 text-indigo-800 border-indigo-200",
  state: "bg-blue-100 text-blue-800 border-blue-200",
  city: "bg-emerald-100 text-emerald-800 border-emerald-200",
  county: "bg-sky-100 text-sky-800 border-sky-200",
  area: "bg-amber-100 text-amber-800 border-amber-200",
  neighborhood: "bg-purple-100 text-purple-800 border-purple-200",
  town: "bg-slate-100 text-slate-700 border-slate-200",
};

function getTypeLabel(type: string) {
  if (type === "county") return "District / County";
  if (type === "neighborhood") return "Neighborhood";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

export function ExploreLocationsDirectory({
  initialCountries,
  initialStatesByCountry,
  stats,
  initialCountryCode,
}: ExploreLocationsDirectoryProps) {
  const { setCountry } = useUserCountry();
  const normalizedIpCode = (initialCountryCode || "").trim().toUpperCase();
  const matchedIpCountry = initialCountries.find(
    (c) => (c.countryCode || c.slug.toUpperCase()) === normalizedIpCode
  );
  const defaultCc =
    matchedIpCountry?.countryCode ||
    matchedIpCountry?.slug.toUpperCase() ||
    initialCountries[0]?.countryCode ||
    "IN";
  const [selectedCountry, setSelectedCountry] = useState<string>(defaultCc);
  const [selectedVertical, setSelectedVertical] = useState<string>("business");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<string>("hierarchy"); // "hierarchy" | "city" | "areas" | "town" | "all"

  // Expandable children cache by parentId
  const [expandedNodes, setExpandedNodes] = useState<Record<number, boolean>>({});
  const [childrenByParent, setChildrenByParent] = useState<
    Record<number, { items: BrowseLocationNode[]; total: number; hasMore: boolean; loading: boolean }>
  >({});

  // Flat search / type list state
  const [flatResults, setFlatResults] = useState<BrowseLocationNode[]>([]);
  const [flatTotal, setFlatTotal] = useState<number>(0);
  const [flatHasMore, setFlatHasMore] = useState<boolean>(false);
  const [flatLoading, setFlatLoading] = useState<boolean>(false);

  const loadChildren = useCallback(async (parentId: number, appendOffset = 0) => {
    setChildrenByParent((prev) => ({
      ...prev,
      [parentId]: {
        items: prev[parentId]?.items || [],
        total: prev[parentId]?.total || 0,
        hasMore: prev[parentId]?.hasMore || false,
        loading: true,
      },
    }));
    try {
      const res = await fetch(
        `/api/public/browse-locations?parentId=${parentId}&limit=120&offset=${appendOffset}`
      );
      const data = await res.json();
      setChildrenByParent((prev) => {
        const existing = appendOffset > 0 ? prev[parentId]?.items || [] : [];
        return {
          ...prev,
          [parentId]: {
            items: [...existing, ...(data.items || [])],
            total: Number(data.total || 0),
            hasMore: Boolean(data.hasMore),
            loading: false,
          },
        };
      });
    } catch {
      setChildrenByParent((prev) => ({
        ...prev,
        [parentId]: {
          items: prev[parentId]?.items || [],
          total: prev[parentId]?.total || 0,
          hasMore: false,
          loading: false,
        },
      }));
    }
  }, []);

  const toggleNode = (nodeId: number) => {
    const nextOpen = !expandedNodes[nodeId];
    setExpandedNodes((prev) => ({ ...prev, [nodeId]: nextOpen }));
    if (nextOpen && !childrenByParent[nodeId]) {
      void loadChildren(nodeId, 0);
    }
  };

  const fetchFlat = useCallback(
    async (offset = 0) => {
      const q = searchQuery.trim();
      if (!q && typeFilter === "hierarchy") {
        setFlatResults([]);
        setFlatTotal(0);
        setFlatHasMore(false);
        return;
      }
      setFlatLoading(true);
      try {
        const params = new URLSearchParams({
          countryCode: selectedCountry === "ALL" ? "ALL" : selectedCountry,
          limit: "120",
          offset: String(offset),
        });
        if (q) params.set("q", q);
        if (typeFilter !== "hierarchy" && typeFilter !== "all") {
          params.set("type", typeFilter);
        }
        const res = await fetch(`/api/public/browse-locations?${params.toString()}`);
        const data = await res.json();
        setFlatResults((prev) => (offset > 0 ? [...prev, ...(data.items || [])] : data.items || []));
        setFlatTotal(Number(data.total || 0));
        setFlatHasMore(Boolean(data.hasMore));
      } catch {
        if (offset === 0) setFlatResults([]);
      } finally {
        setFlatLoading(false);
      }
    },
    [searchQuery, typeFilter, selectedCountry]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchFlat(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchFlat]);

  const activeStates =
    selectedCountry === "ALL"
      ? Object.values(initialStatesByCountry).flat()
      : initialStatesByCountry[selectedCountry] || [];

  const selectedVerticalMeta =
    DIRECTORY_VERTICALS.find((v) => v.key === selectedVertical) || DIRECTORY_VERTICALS[0];

  const getListingsHref = (loc: BrowseLocationNode) => {
    return buildDiscoverySeoUrl({
      type: selectedVertical,
      location: loc.slug || loc.name,
    });
  };

  const renderLocationTreeNode = (node: BrowseLocationNode, depth: number) => {
    const isExpanded = Boolean(expandedNodes[node.id]);
    const childState = childrenByParent[node.id];
    const hasKids = node.childCount > 0;
    const listingsHref = getListingsHref(node);

    return (
      <div
        key={node.id}
        className={`${depth > 0 ? "border-l-2 border-primary/20 pl-3 ml-2 sm:ml-4 mt-2" : ""}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-white px-3 py-2 hover:border-primary/40 transition-colors">
          <div className="flex items-center gap-2 min-w-0">
            {hasKids ? (
              <button
                type="button"
                onClick={() => toggleNode(node.id)}
                className="inline-flex items-center justify-center size-6 rounded-md bg-muted hover:bg-primary/10 text-foreground hover:text-primary transition-colors cursor-pointer shrink-0"
                aria-label={`Expand ${node.name}`}
              >
                {childState?.loading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : isExpanded ? (
                  <ChevronDown className="size-3.5" />
                ) : (
                  <ChevronRight className="size-3.5" />
                )}
              </button>
            ) : (
              <MapPin className="size-3.5 text-rose-500 shrink-0 ml-1" />
            )}

            <button
              type="button"
              onClick={() => (hasKids ? toggleNode(node.id) : undefined)}
              className={`text-left text-xs sm:text-sm font-bold text-foreground truncate ${
                hasKids ? "hover:text-primary cursor-pointer" : "cursor-default"
              }`}
            >
              {node.name}
            </button>

            <Badge
              variant="outline"
              className={`text-[10px] font-semibold px-1.5 py-0 ${LOCATION_TYPE_BADGE[node.type] || ""}`}
            >
              {getTypeLabel(node.type)}
            </Badge>

            {hasKids && (
              <span className="text-[11px] font-medium text-muted-foreground">
                ({node.childCount.toLocaleString()})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[11px]">
            {node.canonicalUrl && (
              <Link
                href={node.canonicalUrl}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <span>Directory</span>
                <ExternalLink className="size-3" />
              </Link>
            )}
            <Link
              href={listingsHref}
              className="inline-flex items-center gap-1 rounded-md bg-primary/10 hover:bg-primary text-primary hover:text-primary-foreground px-2.5 py-1 font-bold transition-colors"
            >
              <span>Browse {selectedVerticalMeta.label}</span>
              <ChevronRight className="size-3" />
            </Link>
          </div>
        </div>

        {isExpanded && (
          <div className="mt-1.5 space-y-1.5">
            {childState?.loading && childState.items.length === 0 ? (
              <div className="flex items-center gap-2 py-2 pl-4 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                <span>Loading locations in {node.name}...</span>
              </div>
            ) : childState?.items.length ? (
              <>
                {childState.items.map((child) => renderLocationTreeNode(child, depth + 1))}
                {childState.hasMore && (
                  <div className="pl-4 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={childState.loading}
                      onClick={() => void loadChildren(node.id, childState.items.length)}
                      className="text-xs h-7"
                    >
                      {childState.loading ? (
                        <Loader2 className="size-3 animate-spin mr-1" />
                      ) : null}
                      Load More ({(childState.total - childState.items.length).toLocaleString()} remaining)
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-muted-foreground pl-4 py-1">
                No nested places found under {node.name}.
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  const isFlatMode = Boolean(searchQuery.trim() || typeFilter !== "hierarchy");

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50/70">
      {/* Header Banner */}
      <section className="border-b bg-gradient-to-r from-[#061323] via-[#0d2646] to-[#061323] text-white py-10 sm:py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <Link href="/" className="hover:text-white transition-colors">Home</Link>
            <ChevronRight className="size-3.5 opacity-60" />
            <span className="text-amber-300 font-semibold">Explore Locations</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-bold">
                <Globe className="size-3.5" />
                <span>Country, State, City &amp; Area Directory</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Explore Locations Country, City &amp; Area Wise
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Browse {stats.countries} countries, {stats.states.toLocaleString()} states, {stats.cities.toLocaleString()} cities, {stats.counties.toLocaleString()} districts/counties, {stats.areasAndNeighborhoods.toLocaleString()} areas &amp; neighborhoods, and {stats.towns.toLocaleString()} towns.
              </p>
            </div>

            <div className="w-full lg:w-96 shrink-0">
              <div className="relative">
                <Search className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search country, state, city, town, or area..."
                  className="h-11 pl-10 pr-9 bg-white text-slate-900 border-0 rounded-xl shadow-md text-xs sm:text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Location & Vertical Dropdowns + View Level Pills */}
          <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
            <div className="flex flex-wrap items-center gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Globe className="size-3 text-amber-300" />
                  <span>Location (Country)</span>
                </label>
                <Select
                  value={selectedCountry}
                  onValueChange={(val) => {
                    setSelectedCountry(val);
                    if (val !== "ALL") setCountry(val);
                  }}
                >
                  <SelectTrigger
                    aria-label="Select Location Country"
                    className="h-10 min-w-[205px] rounded-xl border-0 bg-white text-slate-900 text-xs sm:text-sm font-bold shadow-md focus-visible:ring-amber-400"
                  >
                    <SelectValue placeholder="Select country" />
                  </SelectTrigger>
                  <SelectContent>
                    {initialCountries.map((c) => {
                      const cc = c.countryCode || c.slug.toUpperCase();
                      const stateCount = (initialStatesByCountry[cc] || []).length;
                      return (
                        <SelectItem key={c.id} value={cc} className="text-xs sm:text-sm font-semibold">
                          {c.name} ({stateCount} States)
                        </SelectItem>
                      );
                    })}
                    <SelectItem value="ALL" className="text-xs sm:text-sm font-semibold">
                      All Countries
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Layers className="size-3 text-amber-300" />
                  <span>Vertical</span>
                </label>
                <Select value={selectedVertical} onValueChange={setSelectedVertical}>
                  <SelectTrigger
                    aria-label="Select Vertical"
                    className="h-10 min-w-[205px] rounded-xl border-0 bg-white text-slate-900 text-xs sm:text-sm font-bold shadow-md focus-visible:ring-amber-400"
                  >
                    <SelectValue placeholder="Select vertical" />
                  </SelectTrigger>
                  <SelectContent>
                    {DIRECTORY_VERTICALS.map((v) => (
                      <SelectItem key={v.key} value={v.key} className="text-xs sm:text-sm font-semibold">
                        {v.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Level / View Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: "hierarchy", label: "Country / State Tree" },
                { key: "city", label: "Cities" },
                { key: "areas", label: "Areas & Neighborhoods" },
                { key: "county", label: "Districts / Counties" },
                { key: "town", label: "Towns" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTypeFilter(tab.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    typeFilter === tab.key
                      ? "bg-white text-slate-950 shadow-xs"
                      : "bg-white/10 text-slate-200 hover:bg-white/20"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {isFlatMode ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-extrabold text-foreground">
                {searchQuery.trim()
                  ? `Search results for "${searchQuery.trim()}"`
                  : `${typeFilter === "areas" ? "Areas & Neighborhoods" : getTypeLabel(typeFilter)} Directory`}
                <span className="ml-2 text-xs font-semibold text-muted-foreground">
                  ({flatTotal.toLocaleString()} total)
                </span>
              </h2>
            </div>

            {flatLoading && flatResults.length === 0 ? (
              <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                <Loader2 className="size-4 animate-spin" />
                <span>Searching locations...</span>
              </div>
            ) : flatResults.length === 0 ? (
              <Card className="p-8 text-center space-y-2">
                <p className="text-sm font-bold">No matching locations found</p>
                <p className="text-xs text-muted-foreground">
                  Try another search term or switch country.
                </p>
              </Card>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {flatResults.map((loc) => {
                    const contextParts = [loc.parentName, loc.city, loc.state, loc.country]
                      .filter((v, idx, arr) => Boolean(v) && v !== loc.name && arr.indexOf(v) === idx);
                    return (
                      <Card key={loc.id} className="border-border/70 shadow-2xs hover:border-primary/40 transition-colors">
                        <CardContent className="p-4 flex flex-col justify-between gap-3 h-full">
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-bold text-sm text-foreground flex items-center gap-1.5">
                                <MapPin className="size-3.5 text-rose-500 shrink-0" />
                                <span>{loc.name}</span>
                              </div>
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-semibold shrink-0 ${LOCATION_TYPE_BADGE[loc.type] || ""}`}
                              >
                                {getTypeLabel(loc.type)}
                              </Badge>
                            </div>
                            {contextParts.length > 0 && (
                              <p className="text-[11px] text-muted-foreground pl-5">
                                {contextParts.join(" • ")}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/50 text-[11px]">
                            <Link
                              href={getListingsHref(loc)}
                              className="font-bold text-primary hover:underline inline-flex items-center gap-1"
                            >
                              <span>Browse {selectedVerticalMeta.label}</span>
                              <ChevronRight className="size-3" />
                            </Link>
                            {loc.canonicalUrl && (
                              <Link
                                href={loc.canonicalUrl}
                                className="font-semibold text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                              >
                                <span>SEO Page</span>
                                <ExternalLink className="size-3" />
                              </Link>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>

                {flatHasMore && (
                  <div className="flex justify-center pt-2">
                    <Button
                      variant="outline"
                      disabled={flatLoading}
                      onClick={() => void fetchFlat(flatResults.length)}
                      className="gap-2 text-xs font-bold"
                    >
                      {flatLoading && <Loader2 className="size-3.5 animate-spin" />}
                      <span>Load More ({(flatTotal - flatResults.length).toLocaleString()} remaining)</span>
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Navigation className="size-4 text-primary" />
                <h2 className="text-base sm:text-lg font-extrabold text-foreground">
                  {selectedCountry === "ALL"
                    ? "All Countries & States Hierarchy"
                    : `${initialCountries.find((c) => (c.countryCode || c.slug.toUpperCase()) === selectedCountry)?.name || selectedCountry} — States, Cities & Areas`}
                </h2>
              </div>
              <span className="text-xs text-muted-foreground">
                Click any state, district, or city to expand its smaller locations
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {activeStates.map((st) => (
                <Card key={st.id} className="border-border/70 shadow-2xs">
                  <CardHeader className="p-3.5 pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleNode(st.id)}
                        className="flex items-center gap-2 text-left group cursor-pointer min-w-0"
                      >
                        <span className="inline-flex items-center justify-center size-6 rounded-md bg-blue-50 text-blue-700 group-hover:bg-primary group-hover:text-primary-foreground transition-colors shrink-0">
                          {childrenByParent[st.id]?.loading ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : expandedNodes[st.id] ? (
                            <ChevronDown className="size-3.5" />
                          ) : (
                            <ChevronRight className="size-3.5" />
                          )}
                        </span>
                        <CardTitle className="text-sm font-extrabold text-foreground group-hover:text-primary transition-colors truncate">
                          {st.name}
                        </CardTitle>
                        <Badge variant="secondary" className="text-[10px] font-bold shrink-0">
                          {st.childCount.toLocaleString()}
                        </Badge>
                      </button>

                      <div className="flex items-center gap-2 shrink-0 text-[11px]">
                        {st.canonicalUrl && (
                          <Link
                            href={st.canonicalUrl}
                            className="text-muted-foreground hover:text-foreground font-semibold inline-flex items-center gap-0.5"
                          >
                            <span>Page</span>
                            <ExternalLink className="size-3" />
                          </Link>
                        )}
                        <Link
                          href={getListingsHref(st)}
                          className="font-bold text-primary hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>{selectedVerticalMeta.label}</span>
                          <ChevronRight className="size-3" />
                        </Link>
                      </div>
                    </div>
                  </CardHeader>

                  {expandedNodes[st.id] && (
                    <CardContent className="p-3.5 pt-2 border-t border-border/50 space-y-1.5 max-h-[420px] overflow-y-auto">
                      {childrenByParent[st.id]?.loading && !(childrenByParent[st.id]?.items?.length) ? (
                        <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin" />
                          <span>Loading cities, districts &amp; areas in {st.name}...</span>
                        </div>
                      ) : childrenByParent[st.id]?.items?.length ? (
                        <>
                          {childrenByParent[st.id].items.map((child) =>
                            renderLocationTreeNode(child, 1)
                          )}
                          {childrenByParent[st.id].hasMore && (
                            <div className="pt-2">
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={childrenByParent[st.id].loading}
                                onClick={() =>
                                  void loadChildren(st.id, childrenByParent[st.id].items.length)
                                }
                                className="w-full text-xs"
                              >
                                Load More (
                                {(
                                  childrenByParent[st.id].total -
                                  childrenByParent[st.id].items.length
                                ).toLocaleString()}{" "}
                                remaining)
                              </Button>
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground py-2">
                          No sub-locations added under {st.name} yet.
                        </p>
                      )}
                    </CardContent>
                  )}
                </Card>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
