"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  Search,
  Layers,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  FolderTree,
  Grid2x2,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import type { DirectoryVerticalSection } from "@/lib/queries/browse-directories";

interface BrowseCategoriesDirectoryProps {
  initialSections: DirectoryVerticalSection[];
  totalCategories: number;
  totalSubcategories: number;
}

export function BrowseCategoriesDirectory({
  initialSections,
  totalCategories,
  totalSubcategories,
}: BrowseCategoriesDirectoryProps) {
  const [selectedVertical, setSelectedVertical] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [expandedCatIds, setExpandedCatIds] = useState<Record<number, boolean>>({});

  const toggleExpandCat = (catId: number) => {
    setExpandedCatIds((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialSections
      .filter((sec) => selectedVertical === "all" || sec.key === selectedVertical)
      .map((sec) => {
        if (!q) return sec;
        const cats = sec.categories
          .map((cat) => {
            const catMatch = cat.name.toLowerCase().includes(q);
            const matchedSubs = cat.subcategories.filter((sub) =>
              sub.name.toLowerCase().includes(q)
            );
            if (!catMatch && matchedSubs.length === 0) return null;
            return {
              ...cat,
              subcategories: catMatch && matchedSubs.length === 0 ? cat.subcategories : matchedSubs,
            };
          })
          .filter((c): c is NonNullable<typeof c> => Boolean(c));
        return {
          ...sec,
          categories: cats,
          categoryCount: cats.length,
          subcategoryCount: cats.reduce((acc, c) => acc + c.subcategories.length, 0),
        };
      })
      .filter((sec) => sec.categories.length > 0);
  }, [initialSections, selectedVertical, searchQuery]);

  const verticalRootHref = (vKey: string) => {
    return buildDiscoverySeoUrl({ type: vKey });
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50/70">
      {/* Header Banner */}
      <section className="border-b bg-gradient-to-r from-[#061323] via-[#0d2646] to-[#061323] text-white py-10 sm:py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <Link href="/" className="hover:text-white transition-colors">Home</Link>
            <ChevronRight className="size-3.5 opacity-60" />
            <span className="text-amber-300 font-semibold">Browse Categories</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-bold">
                <FolderTree className="size-3.5" />
                <span>All Verticals &amp; Subcategories Directory</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Browse Categories Across All Verticals
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Explore {totalCategories.toLocaleString()} categories and {totalSubcategories.toLocaleString()}+ subcategories across Businesses, Products, Services, Professionals, Courses, Jobs, Property, Vehicles, Events, Dishes, Rooms, Finance, and Places to Visit.
              </p>
            </div>

            {/* Instant Filter Search */}
            <div className="w-full lg:w-96 shrink-0">
              <div className="relative">
                <Search className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search categories or subcategories..."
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

          {/* Vertical Selector Pills */}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSelectedVertical("all")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                selectedVertical === "all"
                  ? "bg-amber-400 text-slate-950 shadow-sm"
                  : "bg-white/10 text-slate-200 hover:bg-white/20"
              }`}
            >
              <Grid2x2 className="size-3.5" />
              <span>All Verticals</span>
              <span className="text-[10px] opacity-80">({initialSections.length})</span>
            </button>
            {initialSections.map((sec) => (
              <button
                key={sec.key}
                type="button"
                onClick={() => setSelectedVertical(sec.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  selectedVertical === sec.key
                    ? "bg-amber-400 text-slate-950 shadow-sm font-bold"
                    : "bg-white/10 text-slate-200 hover:bg-white/20"
                }`}
              >
                <span>{sec.label}</span>
                <span className="text-[10px] opacity-75">({sec.categoryCount})</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Vertical-Wise Sections */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
        {filteredSections.length === 0 ? (
          <Card className="p-10 text-center space-y-3">
            <p className="text-base font-bold text-foreground">No matching categories found</p>
            <p className="text-xs text-muted-foreground">
              Try a different keyword or switch back to All Verticals.
            </p>
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedVertical("all");
                }}
              >
                Reset Filters
              </Button>
            </div>
          </Card>
        ) : (
          filteredSections.map((sec) => (
            <section key={sec.key} id={`vertical-${sec.key}`} className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border/70">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <Layers className="size-4" />
                  </div>
                  <h2 className="text-lg sm:text-xl font-black tracking-tight text-foreground">
                    {sec.label}
                  </h2>
                  <Badge variant="secondary" className="text-[11px] font-bold">
                    {sec.categoryCount} {sec.categoryCount === 1 ? "Category" : "Categories"}
                  </Badge>
                  {sec.subcategoryCount > 0 && (
                    <Badge variant="outline" className="text-[11px] font-semibold">
                      {sec.subcategoryCount.toLocaleString()} Subcategories
                    </Badge>
                  )}
                </div>

                <Link
                  href={verticalRootHref(sec.key)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline shrink-0"
                >
                  <span>Explore {sec.label}</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {sec.categories.map((cat) => {
                  const catHref = buildDiscoverySeoUrl({
                    type: sec.key,
                    category: cat.slug || cat.name,
                  });
                  const isExpanded = Boolean(expandedCatIds[cat.id] || searchQuery.trim());
                  const previewLimit = 10;
                  const visibleSubs = isExpanded
                    ? cat.subcategories
                    : cat.subcategories.slice(0, previewLimit);
                  const hiddenCount = Math.max(0, cat.subcategories.length - visibleSubs.length);

                  return (
                    <Card key={cat.id} className="border-border/70 shadow-2xs hover:shadow-sm transition-shadow flex flex-col">
                      <CardHeader className="pb-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <CardTitle className="text-sm font-extrabold leading-snug">
                            <Link
                              href={catHref}
                              className="text-foreground hover:text-primary transition-colors"
                            >
                              {cat.name}
                            </Link>
                          </CardTitle>
                          {cat.subcategories.length > 0 && (
                            <Badge variant="secondary" className="text-[10px] font-bold shrink-0">
                              {cat.subcategories.length}
                            </Badge>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent className="pt-0 flex-1 flex flex-col justify-between gap-3">
                        {cat.subcategories.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Direct {sec.label.toLowerCase()} listings
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {visibleSubs.map((sub) => {
                              const subHref = buildDiscoverySeoUrl({
                                type: sec.key,
                                category: sub.slug || sub.name,
                              });
                              return (
                                <Link
                                  key={sub.id}
                                  href={subHref}
                                  className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/40 hover:bg-primary/10 hover:border-primary/40 hover:text-primary px-2 py-1 text-[11px] font-medium text-foreground/85 transition-colors"
                                >
                                  <span>{sub.name}</span>
                                </Link>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-2 border-t border-border/50 text-[11px]">
                          <Link
                            href={catHref}
                            className="font-bold text-primary hover:underline inline-flex items-center gap-1"
                          >
                            <span>View {cat.name}</span>
                            <ChevronRight className="size-3" />
                          </Link>
                          {cat.subcategories.length > previewLimit && !searchQuery.trim() && (
                            <button
                              type="button"
                              onClick={() => toggleExpandCat(cat.id)}
                              className="font-bold text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                            >
                              {isExpanded ? (
                                <>
                                  <span>Show less</span>
                                  <ChevronDown className="size-3 rotate-180" />
                                </>
                              ) : (
                                <>
                                  <span>+{hiddenCount} more</span>
                                  <ChevronDown className="size-3" />
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </main>
    </div>
  );
}
