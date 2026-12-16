"use client";

import Link from "next/link";
import { BarChart3, Users, DollarSign, Sparkles, Clock, Eye, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export type BlogAnalyticsData = {
  total_articles?: number;
  total_submissions?: number;
  admin_articles?: number;
  pending_review?: number;
  approved_awaiting_activation?: number;
  active_articles?: number;
  inactive_articles?: number;
  rejected_articles?: number;
  free_submissions?: number;
  paid_submissions?: number;
  pending_payments_count?: number;
  paid_payments_count?: number;
  total_promotion_revenue?: number;
  active_promotions?: number;
  expired_promotions?: number;
  submissions_by_role?: Array<{ role: string; count: number }>;
  articles_by_category?: Array<{ category: string; count: number }>;
  most_popular_articles?: Array<{
    id: number;
    title: string;
    slug: string;
    category: string;
    views_count: number;
    author_name: string | null;
    is_sponsored?: boolean;
    promotion_status?: string | null;
  }>;
};

export function BlogAnalyticsPanel({ analytics }: { analytics?: BlogAnalyticsData | null }) {
  if (!analytics) {
    return (
      <Card className="p-8 text-center text-xs text-muted-foreground">
        Analytics are available for Platform Admin accounts.
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-muted-foreground">Total Submissions</p>
          <p className="text-2xl font-black mt-1">{analytics.total_submissions ?? 0}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Free: {analytics.free_submissions ?? 0} • Paid: {analytics.paid_submissions ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-emerald-700 flex items-center gap-1">
            <DollarSign className="size-3.5" /> Promotion Revenue
          </p>
          <p className="text-2xl font-black mt-1">
            ₹{Number(analytics.total_promotion_revenue || 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Paid: {analytics.paid_payments_count ?? 0} • Pending: {analytics.pending_payments_count ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-purple-700 flex items-center gap-1">
            <Sparkles className="size-3.5" /> Active Promotions
          </p>
          <p className="text-2xl font-black mt-1">{analytics.active_promotions ?? 0}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Expired: {analytics.expired_promotions ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-amber-700 flex items-center gap-1">
            <Clock className="size-3.5" /> Editorial Queue
          </p>
          <p className="text-2xl font-black mt-1">{analytics.pending_review ?? 0}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Approved (inactive): {analytics.approved_awaiting_activation ?? 0}
          </p>
        </Card>
      </div>

      {/* Breakdown Panels */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
            <Users className="size-4 text-primary" /> Submissions by User Role
          </h4>
          {(analytics.submissions_by_role || []).length === 0 ? (
            <p className="text-xs text-muted-foreground">No contributor submissions recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {(analytics.submissions_by_role || []).map((row, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs border-b pb-1.5 last:border-0">
                  <span className="font-semibold text-foreground">{row.role}</span>
                  <Badge variant="secondary" className="text-[11px] font-bold">
                    {row.count}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
            <Layers className="size-4 text-primary" /> Articles by Category
          </h4>
          {(analytics.articles_by_category || []).length === 0 ? (
            <p className="text-xs text-muted-foreground">No categorized articles yet.</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {(analytics.articles_by_category || []).map((row, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs border-b pb-1.5 last:border-0">
                  <span className="font-medium text-foreground truncate max-w-[190px]">{row.category}</span>
                  <Badge variant="outline" className="text-[11px] font-bold">
                    {row.count}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
            <BarChart3 className="size-4 text-primary" /> Most Popular Articles
          </h4>
          {(analytics.most_popular_articles || []).length === 0 ? (
            <p className="text-xs text-muted-foreground">No published articles yet.</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {(analytics.most_popular_articles || []).map((art) => (
                <div key={art.id} className="flex items-start justify-between gap-2 text-xs border-b pb-1.5 last:border-0">
                  <div className="min-w-0">
                    <Link href={`/blogs/${art.slug || art.id}`} target="_blank" className="font-semibold text-foreground hover:text-primary line-clamp-1">
                      {art.title}
                    </Link>
                    <span className="text-[10px] text-muted-foreground block">
                      {art.category} {art.is_sponsored && art.promotion_status === "active" ? "• Sponsored" : ""}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-bold text-muted-foreground shrink-0">
                    <Eye className="size-3" /> {art.views_count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
