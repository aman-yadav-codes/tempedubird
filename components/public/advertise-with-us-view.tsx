"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Globe,
  Layers,
  LayoutTemplate,
  MapPin,
  Megaphone,
  MousePointerClick,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SeoBreadcrumbs } from "@/components/ui/seo-breadcrumbs";
import { useUserCountry } from "@/hooks/use-user-country";

export interface AdPackageItem {
  id: number;
  name: string;
  tier: string;
  price: number;
  price_monthly: number;
  price_annual?: number;
  price_unit: string;
  currency_symbol?: string;
  country_code?: string;
  database_allowance?: string;
  file_storage_allowance?: string;
  monthly_bandwidth?: string;
  compute_allowance?: string;
  seo_service?: string;
  is_popular?: boolean;
  is_custom_enterprise?: boolean;
  target_audience?: string;
  description?: string;
  features_list?: string[] | string;
}

const AD_PLACEMENTS = [
  {
    zone: "Top Hero Banner Spot",
    placement: "top",
    badge: "Maximum Visibility",
    summary:
      "Wide, high-impact banner displayed directly at the top of category discovery pages and listing detail views.",
    metrics: "Above-the-fold priority placement",
  },
  {
    zone: "Middle Feed Sponsored Card",
    placement: "middle",
    badge: "High Engagement",
    summary:
      "Full-width sponsored showcase embedded natively between organic listings, reviews, and related offerings.",
    metrics: "Captures high-intent comparison shoppers",
  },
  {
    zone: "Right Sidebar Sticky Card",
    placement: "right_sidebar",
    badge: "Always In View",
    summary:
      "Clean right-sidebar placement beside booking CTAs, contact buttons, and institute/store cards.",
    metrics: "Persistent decision-stage touchpoint",
  },
];

const TARGETING_HIGHLIGHTS = [
  {
    icon: Layers,
    title: "All 13 Listing Types",
    desc: "Run targeted ads across Businesses, Products, Services, Professionals, Courses, Jobs, Properties, Vehicles, Events, Dining, Hotels, and Blogs.",
  },
  {
    icon: MapPin,
    title: "Country, City, Area & Radius",
    desc: "Reach users in exact countries (India, USA, South Africa & more), states, cities, neighborhoods, or custom km radius zones.",
  },
  {
    icon: Target,
    title: "Category & Subcategory Match",
    desc: "Align promotions with the exact Business Category and Subcategory customers are actively browsing.",
  },
  {
    icon: RefreshCw,
    title: "Fresh Ad on Every Page Load",
    desc: "Smart fair rotation loads a fresh relevant advertisement on each refresh without cluttered scrolling sidebars.",
  },
];

function parseFeaturesList(raw: string[] | string | undefined): string[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function AdvertiseWithUsView() {
  const { country } = useUserCountry();
  const [packages, setPackages] = useState<AdPackageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");

  useEffect(() => {
    let active = true;
    const cCode = (country.code || "IN").toUpperCase();
    fetch(`/api/public/packages?category=advertisement&country=${encodeURIComponent(cCode)}&_t=${Date.now()}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.success && Array.isArray(data.packages)) {
          setPackages(data.packages);
        }
      })
      .catch((err) => console.error("Failed to fetch advertisement packages:", err))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [country.code]);

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-rose-950/80 text-white py-14 sm:py-20 border-b border-white/10">
        <div className="container mx-auto px-4 max-w-6xl space-y-6">
          <div className="opacity-90 [&_a]:text-slate-300 [&_span]:text-white [&_svg]:text-slate-400">
            <SeoBreadcrumbs items={[{ label: "Advertise With Us" }]} />
          </div>

          <div className="max-w-3xl space-y-4">
            <Badge className="bg-amber-500/20 text-amber-300 border-amber-400/30 font-bold text-xs gap-1.5 px-3 py-1">
              <Megaphone className="size-3.5" />
              <span>Platform Advertising &amp; Sponsored Placements</span>
            </Badge>
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
              Promote Your Brand Directly Where Customers Search &amp; Compare
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Launch hyper-targeted ad campaigns across Top Hero Banners, Middle Feed Sponsored Cards, and Right Sidebar Spots — filtered by Listing Type, Country, City, Area Radius, and Business Category.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a href="#ad-packages">
                <Button size="lg" className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm rounded-xl gap-2 cursor-pointer">
                  <span>View Advertisement Packages</span>
                  <ArrowRight className="size-4" />
                </Button>
              </a>
              <Link href="/contact?enquiry=advertisement">
                <Button
                  size="lg"
                  variant="outline"
                  className="bg-white/10 hover:bg-white/20 text-white border-white/25 font-bold text-xs sm:text-sm rounded-xl cursor-pointer"
                >
                  Talk to Ad Sales Team
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-6xl space-y-16 pt-12">
        {/* Ad Placement Zones */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
                High-Converting Ad Placement Zones
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                Every placement includes a direct landing CTA, impression rotation on refresh, and category matching.
              </p>
            </div>
            <Badge variant="outline" className="w-fit text-xs font-semibold gap-1.5 px-3 py-1">
              <Eye className="size-3.5 text-primary" /> Live Across Listing &amp; Detail Pages
            </Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {AD_PLACEMENTS.map((spot) => (
              <div
                key={spot.placement}
                className="rounded-2xl border bg-card p-6 shadow-xs flex flex-col justify-between space-y-4 hover:border-primary/50 transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                      <LayoutTemplate className="size-5" />
                    </div>
                    <Badge variant="secondary" className="text-[11px] font-bold">
                      {spot.badge}
                    </Badge>
                  </div>
                  <h3 className="text-lg font-extrabold text-foreground">{spot.zone}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{spot.summary}</p>
                </div>

                <div className="pt-3 border-t flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <MousePointerClick className="size-3.5" />
                    {spot.metrics}
                  </span>
                  <Link
                    href={`/contact?enquiry=advertisement&spot=${encodeURIComponent(spot.placement)}`}
                    className="font-bold text-primary hover:underline flex items-center gap-1 shrink-0"
                  >
                    Book Spot <ArrowRight className="size-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Targeting Capabilities */}
        <section className="rounded-3xl border bg-muted/30 p-6 sm:p-8 space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
              Precision Audience &amp; Location Targeting
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Eliminate wasted impressions by targeting users strictly within your service geography and vertical.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {TARGETING_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="rounded-2xl border bg-card p-5 space-y-2.5 shadow-2xs">
                  <div className="size-9 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <Icon className="size-4" />
                  </div>
                  <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Advertisement Packages */}
        <section id="ad-packages" className="scroll-mt-24 space-y-8">
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 font-bold text-xs px-3 py-1">
              <Sparkles className="size-3.5 mr-1.5" />
              Advertisement Packages
            </Badge>
            <h2 className="text-2xl sm:text-4xl font-black text-foreground tracking-tight">
              Flexible Ad Packages for Every Market Size
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Choose a placement tier tailored to your budget, city reach, and campaign schedule. Pricing updates automatically with your selected country in the top bar.
            </p>

            {/* Billing Switcher */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <div className="inline-flex items-center rounded-xl bg-muted/60 border p-1">
                <button
                  type="button"
                  onClick={() => setBillingCycle("monthly")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                    billingCycle === "monthly" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle("yearly")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all flex items-center gap-1 ${
                    billingCycle === "yearly" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
                  }`}
                >
                  <span>Annual</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                    2 Months Free
                  </span>
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-[440px] rounded-3xl bg-muted/40 animate-pulse border" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
              {packages.map((pkg) => {
                const isPopular = Boolean(pkg.is_popular);
                const isEnterprise = Boolean(pkg.is_custom_enterprise) || pkg.tier === "enterprise";
                const displayPrice =
                  billingCycle === "yearly"
                    ? Math.round(Number(pkg.price_annual || (pkg.price_monthly || pkg.price || 0) * 10) / 12)
                    : Number(pkg.price_monthly || pkg.price || 0);
                const symbol = pkg.currency_symbol || country.currencySymbol || "₹";
                const unit = pkg.price_unit || country.currencyCode || "INR";
                const features = parseFeaturesList(pkg.features_list);

                return (
                  <div
                    key={pkg.id}
                    className={`relative rounded-3xl flex flex-col p-6 space-y-5 border transition-all ${
                      isPopular
                        ? "bg-amber-50/40 dark:bg-amber-950/20 border-2 border-amber-500 shadow-xl"
                        : "bg-card border-border hover:border-primary/40 shadow-xs"
                    }`}
                  >
                    {isPopular && (
                      <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                        <Badge className="bg-amber-500 hover:bg-amber-500 text-slate-950 font-black text-[10px] uppercase tracking-wider px-3 py-0.5 shadow">
                          Most Popular Ad Plan
                        </Badge>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-black text-foreground">{pkg.name}</h3>
                        <Badge variant="outline" className="text-[10px] uppercase font-bold">
                          {pkg.tier}
                        </Badge>
                      </div>
                      {pkg.description && (
                        <p className="text-xs text-muted-foreground leading-relaxed min-h-[36px]">
                          {pkg.description}
                        </p>
                      )}
                    </div>

                    <div className="p-4 rounded-2xl bg-muted/40 border space-y-1">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-3xl font-black text-foreground">
                          {symbol}
                          {displayPrice.toLocaleString()}
                        </span>
                        <span className="text-xs text-muted-foreground font-medium">
                          {unit} / month
                        </span>
                      </div>
                      {billingCycle === "yearly" && pkg.price_annual && (
                        <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Billed {symbol}
                          {Number(pkg.price_annual).toLocaleString()} / year
                        </p>
                      )}
                    </div>

                    {/* Key Campaign Specs */}
                    <div className="p-3.5 rounded-2xl bg-muted/30 border space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Placement Spot</span>
                        <strong className="font-bold text-foreground text-right">{pkg.database_allowance || "Custom"}</strong>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Geo Reach</span>
                        <strong className="font-bold text-foreground text-right">{pkg.file_storage_allowance || "Multi-City"}</strong>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Impressions</span>
                        <strong className="font-bold text-foreground text-right">{pkg.monthly_bandwidth || "High Volume"}</strong>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Verticals</span>
                        <strong className="font-bold text-foreground text-right">{pkg.compute_allowance || "All Verticals"}</strong>
                      </div>
                    </div>

                    {features.length > 0 && (
                      <ul className="space-y-2 text-xs text-muted-foreground flex-1">
                        {features.map((feat, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <Link
                      href={`/contact?enquiry=advertisement&package=${encodeURIComponent(
                        `${pkg.name} (${symbol}${displayPrice}/${unit})`
                      )}`}
                      className="pt-2 mt-auto block"
                    >
                      <Button
                        className={`w-full h-11 rounded-xl font-bold text-xs gap-1.5 cursor-pointer ${
                          isEnterprise
                            ? "bg-amber-500 hover:bg-amber-400 text-slate-950"
                            : isPopular
                            ? "bg-primary hover:bg-primary/90 text-primary-foreground"
                            : "bg-slate-900 hover:bg-slate-800 text-white"
                        }`}
                      >
                        <span>{isEnterprise ? "Request Custom Ad Plan" : `Book ${pkg.name}`}</span>
                        <ArrowRight className="size-3.5" />
                      </Button>
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Bottom Guarantee Banner */}
        <section className="rounded-3xl border bg-gradient-to-r from-slate-900 to-slate-800 text-white p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
              <ShieldCheck className="size-4" />
              <span>Need Creative Assistance or Multi-Country Campaigns?</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black">
              Launch Your Campaign Within 24 Hours
            </h3>
            <p className="text-xs sm:text-sm text-slate-300">
              Share your target cities, business category, and preferred placement zone — our team configures targeting, artwork, and tracking for you.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link href="/contact?enquiry=advertisement">
              <Button size="lg" className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl gap-2 cursor-pointer">
                <span>Contact Ad Team</span>
                <ArrowRight className="size-4" />
              </Button>
            </Link>
            <Link href="/explore">
              <Button size="lg" variant="outline" className="bg-white/10 hover:bg-white/20 text-white border-white/25 font-bold text-xs rounded-xl gap-1.5 cursor-pointer">
                <Globe className="size-4" />
                <span>Browse Live Directory</span>
              </Button>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
