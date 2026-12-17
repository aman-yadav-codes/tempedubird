"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, BookOpen, Calendar, Clock, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface RelatedBlogPost {
  id: number;
  slug?: string | null;
  title: string;
  summary?: string | null;
  category?: string | null;
  sub_category?: string | null;
  cover_image?: string | null;
  read_time_mins?: number | null;
  author_name?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  is_sponsored?: boolean;
  promotion_status?: string | null;
}

interface RelatedListingBlogsSectionProps {
  activeType?: string;
  businessCategoryId?: number | null;
  categoryId?: number | null;
  subcategoryId?: number | null;
  categoryName?: string;
  subcategoryName?: string;
}

const VERTICAL_HUMAN_LABELS: Record<string, string> = {
  all: "Businesses & Local Services",
  business: "Businesses & Agencies",
  product: "Products & Shopping",
  service: "Services",
  professional: "Professionals & Experts",
  course: "Courses & Education",
  academic: "Courses & Education",
  job: "Jobs & Careers",
  property: "Real Estate & Properties",
  vehicle: "Cars & Vehicles",
  event: "Events & Expos",
  dish: "Food & Dishes",
  room: "Rooms & Stays",
  financial: "Financial Services",
  places: "Places to Visit",
};

export function RelatedListingBlogsSection({
  activeType = "all",
  businessCategoryId = null,
  categoryId = null,
  subcategoryId = null,
  categoryName = "",
  subcategoryName = "",
}: RelatedListingBlogsSectionProps) {
  const [blogs, setBlogs] = useState<RelatedBlogPost[]>([]);
  const [hasExactMatch, setHasExactMatch] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let ignore = false;
    const params = new URLSearchParams({ related: "1", limit: "4" });
    if (activeType) params.set("listingType", activeType);
    if (businessCategoryId && businessCategoryId > 0) {
      params.set("businessCategoryId", String(businessCategoryId));
    }
    if (categoryId && categoryId > 0) params.set("categoryId", String(categoryId));
    if (subcategoryId && subcategoryId > 0) params.set("subcategoryId", String(subcategoryId));
    if (categoryName) params.set("categoryName", categoryName);
    if (subcategoryName) params.set("subcategoryName", subcategoryName);

    fetch(`/api/public/blogs?${params.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        if (ignore) return;
        const rows = Array.isArray(json?.blogs) ? json.blogs : [];
        setBlogs(rows);
        setHasExactMatch(Boolean(json?.hasExactMatch));
        setLoaded(true);
      })
      .catch(() => {
        if (!ignore) {
          setBlogs([]);
          setLoaded(true);
        }
      });

    return () => {
      ignore = true;
    };
  }, [activeType, businessCategoryId, categoryId, subcategoryId, categoryName, subcategoryName]);

  if (!loaded || blogs.length === 0) {
    return null;
  }

  const displayTopic =
    subcategoryName ||
    categoryName ||
    VERTICAL_HUMAN_LABELS[activeType.toLowerCase()] ||
    "Local Discovery";

  return (
    <section className="border-t border-border/60 bg-muted/15 py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
              <BookOpen className="size-3.5" />
              <span>Guides &amp; Insights</span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-foreground tracking-tight">
              {hasExactMatch || subcategoryName || categoryName
                ? `Related Articles for ${displayTopic}`
                : `Featured Articles & Guides (${displayTopic})`}
            </h2>
            <p className="text-xs text-muted-foreground">
              Explore helpful tips, industry trends, and expert articles curated for this category.
            </p>
          </div>
          <Link
            href="/blogs"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline shrink-0"
          >
            <span>View All Articles</span>
            <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {blogs.map((post) => {
            const href = `/blogs/${post.slug || post.id}`;
            const dateStr = post.published_at || post.created_at;
            return (
              <Card
                key={post.id}
                className="py-0 gap-0 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xs hover:border-primary/40 hover:shadow-md transition-all flex flex-col justify-between group"
              >
                <div>
                  <Link href={href} className="block relative aspect-[16/10] bg-muted overflow-hidden">
                    {post.cover_image ? (
                      <Image
                        src={post.cover_image}
                        alt={post.title}
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                        sizes="(max-width: 768px) 100vw, 320px"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/10 to-indigo-500/10 text-primary">
                        <BookOpen className="size-8 opacity-60" />
                      </div>
                    )}
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      {post.category && (
                        <Badge className="bg-black/70 text-white backdrop-blur-xs text-[10px] font-semibold border-0">
                          {post.category}
                        </Badge>
                      )}
                      {post.is_sponsored && post.promotion_status === "active" && (
                        <Badge className="bg-amber-500 text-white text-[10px] font-bold border-0 flex items-center gap-0.5">
                          <Sparkles className="size-2.5" /> Sponsored
                        </Badge>
                      )}
                    </div>
                  </Link>

                  <div className="p-4 space-y-2">
                    <div className="flex items-center gap-2.5 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="size-3 text-primary" />
                        {post.read_time_mins || 5} min read
                      </span>
                      {dateStr && (
                        <>
                          <span>•</span>
                          <span suppressHydrationWarning className="flex items-center gap-1">
                            <Calendar className="size-3" />
                            {new Date(dateStr).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                            })}
                          </span>
                        </>
                      )}
                    </div>

                    <Link href={href} className="block">
                      <h3 className="text-sm font-bold text-foreground leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                        {post.title}
                      </h3>
                    </Link>

                    {post.summary && (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {post.summary}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-border/50 flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground font-medium truncate max-w-[140px]">
                    {post.author_name || "Editorial Team"}
                  </span>
                  <Link
                    href={href}
                    className="font-bold text-primary hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    Read More <ArrowRight className="size-3" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}
