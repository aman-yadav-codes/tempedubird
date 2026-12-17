"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Calendar, Newspaper, Rss } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export interface ProfileFeedItem {
  id: string;
  type: string;
  title: string;
  summary?: string | null;
  imageUrl?: string | null;
  href: string;
  date?: string | null;
}

interface ProfileOverviewFeedProps {
  entityName: string;
  businessId?: number | null;
  institutionId?: number | null;
  items?: ProfileFeedItem[];
}

export function ProfileOverviewFeed({
  entityName,
  businessId = null,
  institutionId = null,
  items = [],
}: ProfileOverviewFeedProps) {
  const [blogItems, setBlogItems] = useState<ProfileFeedItem[]>([]);

  useEffect(() => {
    let ignore = false;
    const params = new URLSearchParams({ limit: "4" });
    if (institutionId && institutionId > 0) {
      params.set("institutionId", String(institutionId));
      params.set("strictInstitution", "true");
    } else if (businessId && businessId > 0) {
      params.set("businessId", String(businessId));
      params.set("strictInstitution", "true");
    } else {
      return;
    }

    fetch(`/api/public/blogs?${params.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        if (ignore) return;
        const rows = Array.isArray(json?.blogs) ? json.blogs : [];
        const mapped: ProfileFeedItem[] = rows.map((b: Record<string, unknown>) => ({
          id: `blog-${String(b.id)}`,
          type: "Article",
          title: String(b.title || "Published Article"),
          summary: (b.summary as string | null) || null,
          imageUrl: (b.cover_image as string | null) || null,
          href: `/blogs/${String(b.slug || b.id)}`,
          date: (b.published_at as string | null) || (b.created_at as string | null) || null,
        }));
        setBlogItems(mapped);
      })
      .catch(() => {
        if (!ignore) setBlogItems([]);
      });

    return () => {
      ignore = true;
    };
  }, [businessId, institutionId]);

  const combinedFeed = [...blogItems, ...items].slice(0, 6);

  return (
    <Card className="rounded-2xl border bg-card p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Rss className="size-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">Activity &amp; Updates Feed</h3>
            <p className="text-xs text-muted-foreground">Latest listings and updates from {entityName}</p>
          </div>
        </div>
        <Badge variant="secondary" className="text-xs font-semibold">
          {combinedFeed.length} {combinedFeed.length === 1 ? "Update" : "Updates"}
        </Badge>
      </div>

      {combinedFeed.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed bg-muted/20 text-center text-xs text-muted-foreground">
          No recent feed updates posted yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {combinedFeed.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className="group flex items-start gap-3 p-3 rounded-xl border bg-muted/15 hover:bg-card hover:border-primary/40 hover:shadow-xs transition-all"
            >
              <div className="relative size-14 rounded-lg overflow-hidden bg-muted border shrink-0 flex items-center justify-center">
                {item.imageUrl ? (
                  <Image src={item.imageUrl} alt={item.title} fill className="object-cover" sizes="56px" />
                ) : (
                  <Newspaper className="size-5 text-muted-foreground/60" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="text-[10px] font-bold px-1.5 py-0">
                    {item.type}
                  </Badge>
                  {item.date && (
                    <span
                      suppressHydrationWarning
                      className="text-[10px] text-muted-foreground flex items-center gap-1 shrink-0"
                    >
                      <Calendar className="size-2.5" />
                      {new Date(item.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                    </span>
                  )}
                </div>
                <h4 className="text-xs sm:text-sm font-bold text-foreground group-hover:text-primary transition-colors line-clamp-1">
                  {item.title}
                </h4>
                {item.summary && (
                  <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">{item.summary}</p>
                )}
              </div>
              <ArrowRight className="size-3.5 text-muted-foreground/60 group-hover:text-primary shrink-0 mt-1" />
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}
