import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { CompanyPageRow } from "@/lib/queries/company";

type CompanyPolicyPageViewProps = {
  page: CompanyPageRow | null;
  brandName: string;
  badgeLabel: string;
  fallbackTitle: string;
  emptyMessage: string;
  helpPrefix: string;
  helpLinkText: string;
  icon: LucideIcon;
  rightFooterText?: string;
};

export function CompanyPolicyPageView({
  page,
  brandName,
  badgeLabel,
  fallbackTitle,
  emptyMessage,
  helpPrefix,
  helpLinkText,
  icon: Icon,
  rightFooterText,
}: CompanyPolicyPageViewProps) {
  const updatedLabel = page?.updated_at
    ? new Date(page.updated_at).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
    : "August 2026";

  return (
    <div className="bg-background min-h-screen">
      <section className="border-b border-border bg-card/50">
        <div className="container mx-auto px-4 py-12 lg:py-16 max-w-4xl">
          <div className="flex items-center gap-2 mb-3">
            <Icon className="h-6 w-6 text-primary" />
            <span className="text-sm font-semibold uppercase tracking-wide text-primary">{badgeLabel}</span>
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
            {page?.title || fallbackTitle}
          </h1>
          {page?.subtitle && (
            <p className="mt-4 text-base leading-7 text-muted-foreground">{page.subtitle}</p>
          )}
        </div>
      </section>

      <section className="container mx-auto px-4 py-12 max-w-4xl">
        <div className="rounded-xl border border-border bg-card p-6 sm:p-10 shadow-xs">
          {page?.content ? (
            <div
              className="prose prose-slate dark:prose-invert max-w-none leading-relaxed"
              dangerouslySetInnerHTML={{ __html: page.content }}
            />
          ) : (
            <p className="text-muted-foreground">{emptyMessage}</p>
          )}

          <div className="mt-12 pt-6 border-t text-sm text-muted-foreground flex flex-wrap justify-between gap-4">
            <p>
              {helpPrefix}{" "}
              <Link href="/contact" className="text-primary underline">
                {helpLinkText}
              </Link>
            </p>
            <p>{rightFooterText || `${brandName} • Last updated: ${updatedLabel}`}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
