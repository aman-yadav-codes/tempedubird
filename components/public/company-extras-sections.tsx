"use client";

import React from "react";
import Link from "next/link";
import {
  CreditCard,
  Landmark,
  QrCode,
  Globe,
  ExternalLink,
  HelpCircle,
  Copy,
  Check,
  ShieldCheck,
  FileText,
  Copyright,
  RefreshCw,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type OpeningHourRow = {
  day: string;
  label: string;
  isClosed: boolean;
};

const DAY_ORDER = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

type PaymentMethodItem = {
  id?: number | string;
  name?: string | null;
  display_name?: string | null;
  method_type?: string | null;
  convenience_fee_percent?: number | string | null;
  qr_code_url?: string | null;
  upi_id?: string | null;
  bank_name?: string | null;
  account_holder_name?: string | null;
  account_number?: string | null;
  ifsc_code?: string | null;
  branch_name?: string | null;
  gateway_provider?: string | null;
  merchant_id?: string | null;
  instructions?: string | null;
};

type FaqItemPreview = {
  id?: number | string;
  question?: string | null;
  answer?: string | null;
};

export function normalizeOpeningHoursList(
  openingHours: unknown,
  fallbackText?: string | null
): { entries: OpeningHourRow[]; summaryText: string | null } {
  if (openingHours && typeof openingHours === "object" && !Array.isArray(openingHours)) {
    const obj = openingHours as Record<string, { open?: string; close?: string; is_closed?: boolean; isClosed?: boolean } | string>;
    const keys = Object.keys(obj).sort((a, b) => {
      const ia = DAY_ORDER.indexOf(a.toLowerCase());
      const ib = DAY_ORDER.indexOf(b.toLowerCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    const entries: OpeningHourRow[] = keys.map((day) => {
      const hrs = obj[day];
      const isClosed =
        typeof hrs === "object" && hrs !== null
          ? Boolean(hrs.is_closed || hrs.isClosed)
          : String(hrs).toLowerCase().includes("closed");
      const label =
        typeof hrs === "string"
          ? hrs
          : isClosed
            ? "Closed"
            : `${hrs?.open || "09:00 AM"} - ${hrs?.close || "06:00 PM"}`;
      return { day, label, isClosed };
    });
    if (entries.length > 0) {
      return { entries, summaryText: fallbackText?.trim() || null };
    }
  }

  const text =
    (typeof openingHours === "string" && openingHours.trim()) ||
    (typeof fallbackText === "string" && fallbackText.trim()) ||
    null;

  return { entries: [], summaryText: text };
}

export function extractSocialLinkEntries(
  socialLinks: unknown
): Array<[string, string]> {
  if (!socialLinks || typeof socialLinks !== "object" || Array.isArray(socialLinks)) {
    return [];
  }
  return Object.entries(socialLinks as Record<string, unknown>)
    .filter(([, val]) => typeof val === "string" && val.trim().length > 0)
    .map(([key, val]) => {
      const raw = String(val).trim();
      const href =
        key.toLowerCase() === "whatsapp" && !/^https?:\/\//i.test(raw)
          ? `https://wa.me/${raw.replace(/[^0-9]/g, "")}`
          : /^https?:\/\//i.test(raw)
            ? raw
            : `https://${raw}`;
      return [key, href];
    });
}

export function SocialLinksPills({
  socialLinks,
  dark = false,
}: {
  socialLinks: unknown;
  dark?: boolean;
}) {
  const entries = extractSocialLinkEntries(socialLinks);
  if (entries.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {entries.map(([network, href]) => (
        <a
          key={network}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={
            dark
              ? "inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.14] px-2.5 py-1 text-[11px] font-semibold capitalize text-slate-200 hover:text-white transition-colors"
              : "inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 hover:bg-primary/10 hover:text-primary px-2.5 py-1 text-xs font-semibold capitalize transition-colors"
          }
        >
          <span>{network}</span>
          <ExternalLink className="h-3 w-3 opacity-80" />
        </a>
      ))}
    </div>
  );
}

export function CompanyPaymentMethodsSection({
  paymentMethods = [],
  businessName,
  compact = false,
}: {
  paymentMethods?: PaymentMethodItem[];
  businessName?: string | null;
  compact?: boolean;
}) {
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  if (!Array.isArray(paymentMethods) || paymentMethods.length === 0) {
    return null;
  }

  const handleCopy = (val: string, key: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val);
      setCopiedId(key);
      toast.success(`${label} copied`);
      setTimeout(() => setCopiedId(null), 1600);
    }
  };

  return (
    <Card className="rounded-2xl border shadow-xs">
      <CardHeader className={compact ? "pb-3 border-b" : "pb-4 border-b"}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
            <CreditCard className="size-4 sm:size-5 text-primary" />
            <span>Accepted Payment Methods</span>
          </CardTitle>
          <Badge variant="outline" className="text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20">
            {paymentMethods.length} Verified {paymentMethods.length === 1 ? "Option" : "Options"}
          </Badge>
        </div>
        {!compact && (
          <CardDescription className="text-xs">
            Official payment accounts, UPI QR, and supported gateways for {businessName || "this organization"}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="pt-4">
        <div className={`grid gap-4 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 md:grid-cols-2"}`}>
          {paymentMethods.map((pm) => {
            const type = String(pm.method_type || "upi_qr").toLowerCase();
            return (
              <div
                key={pm.id}
                className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="font-bold text-sm text-foreground truncate">
                        {pm.display_name || pm.name}
                      </h4>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-primary mt-0.5">
                        {type === "bank_transfer" ? (
                          <Landmark className="size-3" />
                        ) : type === "gateway" ? (
                          <Globe className="size-3" />
                        ) : (
                          <QrCode className="size-3" />
                        )}
                        {type.replace(/_/g, " ")}
                      </span>
                    </div>
                    {Number(pm.convenience_fee_percent) > 0 && (
                      <Badge variant="outline" className="text-[10px] font-semibold shrink-0">
                        +{pm.convenience_fee_percent}% fee
                      </Badge>
                    )}
                  </div>

                  {pm.qr_code_url && (
                    <div className="flex justify-center p-2 bg-white rounded-lg border w-fit">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={pm.qr_code_url}
                        alt={`${pm.display_name || pm.name} QR Code`}
                        className="h-28 w-28 object-contain"
                      />
                    </div>
                  )}

                  {pm.upi_id && (
                    <div className="flex items-center justify-between gap-2 text-xs bg-background rounded-lg border px-2.5 py-1.5">
                      <span className="truncate font-mono font-semibold text-foreground">
                        UPI: {pm.upi_id}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(pm.upi_id || "", `upi-${pm.id}`, "UPI ID")}
                        className="text-primary hover:text-primary/80 shrink-0 cursor-pointer"
                        title="Copy UPI ID"
                      >
                        {copiedId === `upi-${pm.id}` ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                      </button>
                    </div>
                  )}

                  {(pm.bank_name || pm.account_number || pm.ifsc_code) && (
                    <div className="text-xs space-y-1 bg-background rounded-lg border p-2.5">
                      {pm.bank_name && (
                        <div className="flex justify-between gap-2">
                          <span className="text-muted-foreground">Bank</span>
                          <span className="font-semibold text-foreground text-right">{pm.bank_name}</span>
                        </div>
                      )}
                      {pm.account_holder_name && (
                        <div className="flex justify-between gap-2">
                          <span className="text-muted-foreground">Account Holder</span>
                          <span className="font-semibold text-foreground text-right">{pm.account_holder_name}</span>
                        </div>
                      )}
                      {pm.account_number && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">Account No.</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(pm.account_number || "", `acc-${pm.id}`, "Account number")}
                            className="inline-flex items-center gap-1 font-mono font-semibold text-foreground hover:text-primary cursor-pointer"
                          >
                            <span>{pm.account_number}</span>
                            {copiedId === `acc-${pm.id}` ? <Check className="size-3" /> : <Copy className="size-3" />}
                          </button>
                        </div>
                      )}
                      {pm.ifsc_code && (
                        <div className="flex justify-between gap-2">
                          <span className="text-muted-foreground">IFSC</span>
                          <span className="font-mono font-semibold text-foreground">{pm.ifsc_code}</span>
                        </div>
                      )}
                      {pm.branch_name && (
                        <div className="flex justify-between gap-2">
                          <span className="text-muted-foreground">Branch</span>
                          <span className="font-medium text-foreground text-right">{pm.branch_name}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {pm.gateway_provider && (
                    <div className="text-xs bg-background rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Gateway</span>
                      <span className="font-semibold text-foreground">
                        {pm.gateway_provider}
                        {pm.merchant_id ? ` (${pm.merchant_id})` : ""}
                      </span>
                    </div>
                  )}
                </div>

                {pm.instructions && (
                  <p className="text-[11px] text-muted-foreground leading-relaxed border-t border-border/50 pt-2">
                    {pm.instructions}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

export function CompanyFaqsPreviewSection({
  faqs = [],
  businessName,
}: {
  faqs?: FaqItemPreview[];
  businessName?: string | null;
}) {
  if (!Array.isArray(faqs) || faqs.length === 0) {
    return null;
  }

  return (
    <Card className="rounded-2xl border shadow-xs">
      <CardHeader className="pb-3 border-b flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
            <HelpCircle className="size-4 sm:size-5 text-primary" />
            <span>Frequently Asked Questions</span>
          </CardTitle>
          <CardDescription className="text-xs mt-0.5">
            Common answers from {businessName || "our team"}
          </CardDescription>
        </div>
        <Link href="/faqs" className="text-xs font-bold text-primary hover:underline shrink-0">
          View All FAQs →
        </Link>
      </CardHeader>
      <CardContent className="pt-4 space-y-2.5">
        {faqs.slice(0, 6).map((faq, idx) => (
          <details
            key={faq.id ?? idx}
            className="group rounded-xl border border-border/80 bg-muted/20 p-3.5 [&[open]]:border-primary/40"
          >
            <summary className="flex cursor-pointer items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-foreground list-none group-open:text-primary">
              <span>{faq.question}</span>
              <span className="text-[10px] text-muted-foreground shrink-0 group-open:rotate-180 transition-transform">
                ▼
              </span>
            </summary>
            <p className="mt-2.5 pt-2.5 border-t border-border/50 text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
              {faq.answer}
            </p>
          </details>
        ))}
      </CardContent>
    </Card>
  );
}

type PolicyLinkKey = "privacy-policy" | "terms-and-conditions" | "refund-policy" | "copyright-policy" | "faqs";

type CachedPolicyPage = {
  title?: string;
  subtitle?: string | null;
  content?: string | null;
  updated_at?: string | null;
};

export function OfficialPolicyLinksCard({
  businessId,
  institutionId,
  businessName,
  faqs: initialFaqs = [],
}: {
  businessId?: number | null;
  institutionId?: number | null;
  businessName?: string | null;
  faqs?: FaqItemPreview[];
} = {}) {
  const links: Array<{
    key: PolicyLinkKey;
    href: string;
    label: string;
    icon: typeof ShieldCheck;
  }> = [
    { key: "privacy-policy", href: "/privacy", label: "Privacy Policy", icon: ShieldCheck },
    { key: "terms-and-conditions", href: "/terms", label: "Terms & Conditions", icon: FileText },
    { key: "refund-policy", href: "/refund-policy", label: "Refund Policy", icon: RefreshCw },
    { key: "copyright-policy", href: "/copyright", label: "Copyright Policy", icon: Copyright },
    { key: "faqs", href: "/faqs", label: "FAQs & Help", icon: HelpCircle },
  ];

  const [activeKey, setActiveKey] = React.useState<PolicyLinkKey | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [pageCache, setPageCache] = React.useState<Record<string, CachedPolicyPage | null>>({});
  const [faqRows, setFaqRows] = React.useState<FaqItemPreview[]>(initialFaqs);
  const [faqFetched, setFaqFetched] = React.useState(false);

  const activeConfig = links.find((l) => l.key === activeKey) ?? null;

  const openPolicyModal = async (key: PolicyLinkKey) => {
    setActiveKey(key);
    const scopeQuery = new URLSearchParams();
    if (businessId && Number(businessId) > 0) scopeQuery.set("businessId", String(businessId));
    if (institutionId && Number(institutionId) > 0) scopeQuery.set("institutionId", String(institutionId));
    const qs = scopeQuery.toString() ? `?${scopeQuery.toString()}` : "";

    if (key === "faqs") {
      if (initialFaqs.length > 0 || faqFetched) return;
      setLoading(true);
      try {
        const res = await fetch(`/api/public/company/faqs${qs}`);
        const json = await res.json();
        setFaqRows(Array.isArray(json?.data) ? json.data : []);
        setFaqFetched(true);
      } catch {
        setFaqRows([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (key in pageCache) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/public/company/pages/${key}${qs}`);
      const json = await res.json();
      setPageCache((prev) => ({
        ...prev,
        [key]: res.ok && json?.data ? json.data : null,
      }));
    } catch {
      setPageCache((prev) => ({ ...prev, [key]: null }));
    } finally {
      setLoading(false);
    }
  };

  const activePage = activeKey && activeKey !== "faqs" ? pageCache[activeKey] ?? null : null;
  const displayFaqs = faqRows.length > 0 ? faqRows : initialFaqs;
  const ActiveIcon = activeConfig?.icon ?? ShieldCheck;

  return (
    <>
      <Card className="rounded-2xl border shadow-xs">
        <CardHeader className="pb-3 border-b">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <span>Policies &amp; Support</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-3 space-y-1.5 text-xs">
          {links.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => void openPolicyModal(key)}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-muted/60 text-foreground font-medium transition-colors cursor-pointer text-left"
            >
              <span className="inline-flex items-center gap-2">
                <Icon className="size-3.5 text-primary" />
                {label}
              </span>
              <ExternalLink className="size-3 text-muted-foreground" />
            </button>
          ))}
        </CardContent>
      </Card>

      <Dialog open={Boolean(activeKey)} onOpenChange={(open) => !open && setActiveKey(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col rounded-2xl">
          <DialogHeader className="border-b pb-3">
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
              <ActiveIcon className="size-5 text-primary shrink-0" />
              <span>{activePage?.title || activeConfig?.label || "Policy & Support"}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {activePage?.subtitle ||
                (businessName ? `Published policy & support information for ${businessName}` : "Official store policy & support details")}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto py-3 pr-1">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2 text-xs">
                <Loader2 className="size-5 animate-spin text-primary" />
                <span>Loading {activeConfig?.label}...</span>
              </div>
            ) : activeKey === "faqs" ? (
              displayFaqs.length === 0 ? (
                <p className="text-xs text-muted-foreground py-8 text-center">
                  No FAQs published yet for {businessName || "this store"}.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {displayFaqs.map((faq, idx) => (
                    <details
                      key={faq.id ?? idx}
                      open={idx === 0}
                      className="group rounded-xl border border-border/80 bg-muted/20 p-3.5 [&[open]]:border-primary/40"
                    >
                      <summary className="flex cursor-pointer items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-foreground list-none group-open:text-primary">
                        <span>{faq.question}</span>
                        <span className="text-[10px] text-muted-foreground shrink-0 group-open:rotate-180 transition-transform">
                          ▼
                        </span>
                      </summary>
                      <p className="mt-2.5 pt-2.5 border-t border-border/50 text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
                        {faq.answer}
                      </p>
                    </details>
                  ))}
                </div>
              )
            ) : activePage?.content ? (
              <div
                className="prose prose-sm prose-slate dark:prose-invert max-w-none leading-relaxed text-xs sm:text-sm"
                dangerouslySetInnerHTML={{ __html: activePage.content }}
              />
            ) : (
              <p className="text-xs text-muted-foreground py-8 text-center">
                No {activeConfig?.label?.toLowerCase()} details published yet for {businessName || "this store"}.
              </p>
            )}
          </div>

          <DialogFooter className="border-t pt-3 flex flex-row items-center justify-between sm:justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              {activePage?.updated_at
                ? `Updated ${new Date(activePage.updated_at).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}`
                : businessName || ""}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={() => setActiveKey(null)} className="rounded-xl text-xs">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
