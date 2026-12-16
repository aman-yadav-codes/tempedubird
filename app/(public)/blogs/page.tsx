"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  Loader2,
  Sparkles,
  ArrowRight,
  Clock,
  Calendar,
  BookOpen,
  Layers,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SeoBreadcrumbs } from "@/components/ui/seo-breadcrumbs";
import { useCategoryAvailability } from "@/hooks/use-category-availability";
import { PortalBannerAd } from "@/components/public/portal-banner-ad";
import { PLATFORM_LISTING_TYPES, getListingTypeOption } from "@/lib/catalog/listing-types";

type BlogItem = {
  id: number;
  slug: string;
  title: string;
  category: string;
  sub_category?: string;
  listing_type?: string;
  business_category_id?: number | null;
  business_category_name?: string | null;
  category_id?: number | null;
  subcategory_id?: number | null;
  summary: string;
  cover_image?: string;
  tags?: string;
  is_featured?: boolean;
  is_sponsored?: boolean;
  promotion_status?: string | null;
  promotion_placement?: string | null;
  company_name?: string | null;
  read_time_mins?: number;
  views_count?: number;
  author_name?: string;
  author_role?: string;
  author_avatar?: string;
  institution_name?: string;
  institution_slug?: string;
  institution_logo?: string;
  published_at: string;
};

export default function BlogsPublicPage() {
  const { isInstitutionalAdmin, activeInstitutionId } = useCategoryAvailability();
  const appMode = process.env.NEXT_PUBLIC_APP_MODE || "platform_admin";
  const isTenantSiteMode = appMode === "business" || appMode === "institution";

  const [blogs, setBlogs] = useState<BlogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedListingType, setSelectedListingType] = useState("all");
  const [selectedBusinessCategory, setSelectedBusinessCategory] = useState("all");
  const [selectedCategory, setSelectedCategory] = useState("All Categories");
  const [selectedSubCategory, setSelectedSubCategory] = useState("all");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ limit: "12", page: String(page) });
    if (isTenantSiteMode && isInstitutionalAdmin && activeInstitutionId) {
      params.set("institutionId", String(activeInstitutionId));
    }

    setLoading(true);
    fetch(`/api/public/blogs?${params.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json) {
          setBlogs(json.blogs || []);
          setTotalPages(Math.max(1, Number(json.totalPages || 1)));
        }
      })
      .catch((err) => {
        console.error("Error fetching blogs:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeInstitutionId, isInstitutionalAdmin, isTenantSiteMode, page]);

  const availableBusinessCategories = useMemo(() => {
    const names = new Set<string>();
    for (const b of blogs) {
      if (selectedListingType !== "all" && (b.listing_type || "general") !== selectedListingType) {
        continue;
      }
      if (b.business_category_name?.trim()) {
        names.add(b.business_category_name.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [blogs, selectedListingType]);

  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const b of blogs) {
      if (selectedListingType !== "all" && (b.listing_type || "general") !== selectedListingType) {
        continue;
      }
      if (
        selectedBusinessCategory !== "all" &&
        (b.business_category_name || "") !== selectedBusinessCategory
      ) {
        continue;
      }
      if (b.category?.trim()) {
        cats.add(b.category.trim());
      }
    }
    return ["All Categories", ...Array.from(cats)];
  }, [blogs, selectedListingType, selectedBusinessCategory]);

  const availableSubCategories = useMemo(() => {
    const subs = new Set<string>();
    for (const b of blogs) {
      if (selectedListingType !== "all" && (b.listing_type || "general") !== selectedListingType) {
        continue;
      }
      if (
        selectedBusinessCategory !== "all" &&
        (b.business_category_name || "") !== selectedBusinessCategory
      ) {
        continue;
      }
      if (selectedCategory !== "All Categories" && b.category !== selectedCategory) {
        continue;
      }
      if (b.sub_category?.trim()) {
        subs.add(b.sub_category.trim());
      }
    }
    return Array.from(subs).sort((a, b) => a.localeCompare(b));
  }, [blogs, selectedListingType, selectedBusinessCategory, selectedCategory]);

  const filtered = blogs.filter((b) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      b.title.toLowerCase().includes(q) ||
      (b.summary && b.summary.toLowerCase().includes(q)) ||
      (b.institution_name && b.institution_name.toLowerCase().includes(q)) ||
      (b.business_category_name && b.business_category_name.toLowerCase().includes(q)) ||
      (b.category && b.category.toLowerCase().includes(q)) ||
      (b.sub_category && b.sub_category.toLowerCase().includes(q)) ||
      (b.tags && b.tags.toLowerCase().includes(q));

    const matchesListingType =
      selectedListingType === "all" || (b.listing_type || "general") === selectedListingType;

    const matchesBusinessCategory =
      selectedBusinessCategory === "all" ||
      (b.business_category_name || "") === selectedBusinessCategory;

    const matchesCategory =
      selectedCategory === "All Categories" || b.category === selectedCategory;

    const matchesSubCategory =
      selectedSubCategory === "all" || (b.sub_category || "") === selectedSubCategory;

    return (
      matchesSearch &&
      matchesListingType &&
      matchesBusinessCategory &&
      matchesCategory &&
      matchesSubCategory
    );
  });

  const hasActiveFilter =
    Boolean(search.trim()) ||
    selectedListingType !== "all" ||
    selectedBusinessCategory !== "all" ||
    selectedCategory !== "All Categories" ||
    selectedSubCategory !== "all";

  const clearAllFilters = () => {
    setSearch("");
    setSelectedListingType("all");
    setSelectedBusinessCategory("all");
    setSelectedCategory("All Categories");
    setSelectedSubCategory("all");
  };

  const featuredPost = blogs.find((b) => b.is_featured) || blogs[0];
  const regularPosts = filtered.filter((b) => b.id !== (!hasActiveFilter ? featuredPost?.id : null));

  return (
    <div className="min-h-screen bg-background pb-20 pt-6">
      <div className="container mx-auto px-4 max-w-7xl space-y-8">
        <SeoBreadcrumbs items={[{ label: "Articles & Blogs" }]} />

        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-border/80 pb-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-600 text-xs font-bold">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Articles, Insights & News</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-foreground tracking-tight">
              Articles, Guides & Latest Updates
            </h1>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Explore informative articles, industry insights, operational guides, product announcements, and company stories.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search articles, topics or tags..."
                className="pl-10 text-xs h-10 rounded-xl bg-card"
              />
            </div>
            <Button asChild size="sm" className="h-10 rounded-xl text-xs font-bold shrink-0">
              <Link href="/content-creation">
                Write for Us <ArrowRight className="h-3.5 w-3.5 ml-1" />
              </Link>
            </Button>
          </div>
        </div>

        {/* Listing Type, Business Category, Category & Subcategory Filters */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              value={selectedListingType}
              onValueChange={(val) => {
                setSelectedListingType(val);
                setSelectedBusinessCategory("all");
                setSelectedCategory("All Categories");
                setSelectedSubCategory("all");
              }}
            >
              <SelectTrigger className="h-9 w-[200px] text-xs font-semibold rounded-xl bg-card">
                <Layers className="h-3.5 w-3.5 mr-1.5 text-muted-foreground shrink-0" />
                <SelectValue placeholder="All Listing Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Listing Types</SelectItem>
                <SelectItem value="general">General / Editorial</SelectItem>
                {PLATFORM_LISTING_TYPES.map((lt) => (
                  <SelectItem key={lt.value} value={lt.value}>
                    {lt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {availableBusinessCategories.length > 0 && (
              <Select
                value={selectedBusinessCategory}
                onValueChange={(val) => {
                  setSelectedBusinessCategory(val);
                  setSelectedCategory("All Categories");
                  setSelectedSubCategory("all");
                }}
              >
                <SelectTrigger className="h-9 w-[210px] text-xs font-semibold rounded-xl bg-card">
                  <SelectValue placeholder="All Business Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Business Categories</SelectItem>
                  {availableBusinessCategories.map((bc) => (
                    <SelectItem key={bc} value={bc}>
                      {bc}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {availableSubCategories.length > 0 && (
              <Select value={selectedSubCategory} onValueChange={setSelectedSubCategory}>
                <SelectTrigger className="h-9 w-[200px] text-xs font-semibold rounded-xl bg-card">
                  <SelectValue placeholder="All Subcategories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Subcategories</SelectItem>
                  {availableSubCategories.map((sub) => (
                    <SelectItem key={sub} value={sub}>
                      {sub}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {hasActiveFilter && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearAllFilters}
                className="h-9 px-3 text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Reset Filters
              </Button>
            )}
          </div>

          {/* Category Pills Bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            {availableCategories.map((cat) => (
              <Button
                key={cat}
                variant={selectedCategory === cat ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setSelectedCategory(cat);
                  setSelectedSubCategory("all");
                }}
                className={`rounded-full text-xs font-bold shrink-0 cursor-pointer ${
                  selectedCategory === cat ? "shadow-xs" : "bg-card hover:bg-muted"
                }`}
              >
                {cat}
              </Button>
            ))}
          </div>
        </div>

        <PortalBannerAd section="blog" placement="top" pageKind="listing" hideFallback />

        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-sm text-muted-foreground gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="font-semibold">Loading educational articles...</p>
          </div>
        ) : filtered.length === 0 ? (
          <Card className="p-16 text-center text-muted-foreground space-y-4 border-dashed rounded-2xl">
            <BookOpen className="h-10 w-10 text-muted-foreground/50 mx-auto" />
            <div className="space-y-1">
              <p className="font-bold text-foreground text-base">No articles found.</p>
              <p className="text-xs">Try adjusting your search query or selecting another category.</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={clearAllFilters}
              className="text-xs font-bold rounded-xl"
            >
              Clear Filters
            </Button>
          </Card>
        ) : (
          <div className="space-y-10">
            {/* Hero Featured Article (Shown when no search/filter is active) */}
            {!hasActiveFilter && featuredPost && (
              <Card className="overflow-hidden border-border/80 bg-card rounded-2xl shadow-md group hover:border-primary/50 transition-all">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-0">
                  <div className="relative h-64 sm:h-80 lg:h-auto lg:col-span-6 overflow-hidden bg-muted">
                    <img
                      src={
                        featuredPost.cover_image ||
                        "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=1200&q=80"
                      }
                      alt={featuredPost.title}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute top-4 left-4 flex flex-wrap gap-2">
                      {featuredPost.is_sponsored && featuredPost.promotion_status === "active" && (
                        <Badge className="bg-amber-500 text-slate-950 font-black text-xs px-2.5 py-1 shadow-xs">
                          Sponsored
                        </Badge>
                      )}
                      <Badge className="bg-primary text-primary-foreground font-black text-xs px-2.5 py-1">
                        Featured Article
                      </Badge>
                      {featuredPost.listing_type && featuredPost.listing_type !== "general" && (
                        <Badge variant="secondary" className="bg-background/90 backdrop-blur-xs text-foreground font-bold text-xs">
                          {getListingTypeOption(featuredPost.listing_type)?.label || featuredPost.listing_type}
                        </Badge>
                      )}
                      {featuredPost.business_category_name && (
                        <Badge variant="secondary" className="bg-background/90 backdrop-blur-xs text-foreground font-bold text-xs">
                          {featuredPost.business_category_name}
                        </Badge>
                      )}
                      <Badge variant="secondary" className="bg-background/90 backdrop-blur-xs text-foreground font-bold text-xs">
                        {featuredPost.category}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-6 sm:p-8 lg:col-span-6 flex flex-col justify-between space-y-6">
                    <div className="space-y-3">
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-primary" />
                          {featuredPost.read_time_mins || 5} min read
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          {new Date(featuredPost.published_at).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>

                      <h2 className="text-2xl sm:text-3xl font-black text-foreground leading-snug group-hover:text-primary transition-colors">
                        <Link href={`/blogs/${featuredPost.slug || featuredPost.id}`}>
                          {featuredPost.title}
                        </Link>
                      </h2>

                      <p className="text-xs sm:text-sm text-muted-foreground line-clamp-3 leading-relaxed">
                        {featuredPost.summary}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-border flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5">
                        <div className="h-9 w-9 rounded-full bg-primary/10 text-primary font-black text-xs flex items-center justify-center">
                          {(featuredPost.author_name || "A").slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-xs text-foreground">
                            {featuredPost.author_name || "EduBird Specialist"}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {featuredPost.author_role || (featuredPost.institution_name ?? "Campus Contributor")}
                          </p>
                        </div>
                      </div>

                      <Button asChild size="sm" className="font-bold text-xs gap-1.5 rounded-xl">
                        <Link href={`/blogs/${featuredPost.slug || featuredPost.id}`}>
                          Read Article <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            )}

            {/* Articles Grid */}
            <div className="grid gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
              {(!hasActiveFilter ? regularPosts : filtered).map((post) => (
                <Card
                  key={post.id}
                  className="overflow-hidden border-border/80 bg-card rounded-2xl shadow-xs hover:border-primary/50 hover:shadow-md transition-all flex flex-col justify-between group"
                >
                  <div>
                    <div className="relative h-48 w-full overflow-hidden bg-muted">
                      <img
                        src={
                          post.cover_image ||
                          "https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1200&q=80"
                        }
                        alt={post.title}
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                        {post.is_sponsored && post.promotion_status === "active" && (
                          <Badge className="bg-amber-500 text-slate-950 font-black text-[10px] shadow-2xs">
                            Sponsored
                          </Badge>
                        )}
                        {post.listing_type && post.listing_type !== "general" && (
                          <Badge className="bg-primary/90 text-primary-foreground font-bold text-[10px]">
                            {getListingTypeOption(post.listing_type)?.label || post.listing_type}
                          </Badge>
                        )}
                        <Badge variant="secondary" className="bg-background/90 backdrop-blur-xs text-foreground font-bold text-[10px]">
                          {post.category || "Campus"}
                        </Badge>
                        {post.sub_category && (
                          <Badge variant="secondary" className="bg-background/90 backdrop-blur-xs text-muted-foreground font-semibold text-[10px]">
                            {post.sub_category}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3 text-primary" />
                          {post.read_time_mins || 5} min
                        </span>
                        <span>•</span>
                        <span>
                          {new Date(post.published_at).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                          })}
                        </span>
                        {post.business_category_name && (
                          <>
                            <span>•</span>
                            <span className="font-semibold text-foreground/80 truncate max-w-[140px]">
                              {post.business_category_name}
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-foreground leading-snug group-hover:text-primary transition-colors line-clamp-2">
                        <Link href={`/blogs/${post.slug || post.id}`}>{post.title}</Link>
                      </h3>

                      <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                        {post.summary}
                      </p>
                    </div>
                  </div>

                  <div className="p-5 pt-0">
                    <div className="pt-3 border-t border-border flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 truncate max-w-[170px]">
                        <div className="h-6 w-6 rounded-full bg-primary/10 text-primary font-bold text-[10px] flex items-center justify-center shrink-0">
                          {(post.author_name || "A").slice(0, 1).toUpperCase()}
                        </div>
                        <span className="font-semibold text-[11px] text-foreground truncate">
                          {post.author_name || "EduBird Faculty"}
                        </span>
                      </div>

                      <Link
                        href={`/blogs/${post.slug || post.id}`}
                        className="font-bold text-xs text-primary flex items-center gap-1 hover:underline"
                      >
                        Read Post <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
            <PortalBannerAd section="blog" placement="middle" pageKind="listing" spotIndex={1} hideFallback />
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="text-xs rounded-xl"
                >
                  Previous
                </Button>
                <span className="text-xs font-semibold text-muted-foreground px-2">
                  Page {page} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="text-xs rounded-xl"
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
