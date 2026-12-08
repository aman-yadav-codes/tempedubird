"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Sparkles,
  Building2,
  Award,
  Globe,
  GraduationCap,
  Users,
  FileText,
  ShoppingBag,
  PenTool,
  BookOpen,
  Megaphone,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useUserLocation } from "@/hooks/use-user-location";
import { extractCleanCity } from "@/lib/utils/seo-slug";

export type AdListingSection =
  | "business"
  | "professional"
  | "product"
  | "service"
  | "property"
  | "vehicle"
  | "event"
  | "room"
  | "dish"
  | "course"
  | "job"
  | "financial"
  | "places"
  | "institute"
  | "teacher"
  | "notes"
  | "exam"
  | "practice"
  | "blog"
  | "general";

export interface PortalBannerAdProps {
  section: AdListingSection;
  placement: "top" | "middle" | "right_sidebar";
  pageKind?: "listing" | "detail" | "all";
  businessId?: number | null;
  city?: string | null;
  area?: string | null;
  lat?: number | null;
  lng?: number | null;
  businessCategoryId?: number | null;
  categoryId?: number | null;
  subcategoryId?: number | null;
  spotIndex?: number;
  hideFallback?: boolean;
  fallbackTitle?: string;
  fallbackDescription?: string;
  fallbackCta?: string;
  fallbackUrl?: string;
  fallbackBadge?: string;
  className?: string;
  onEnquire?: () => void;
}

export interface ActiveAdRecord {
  id: number;
  title: string;
  institution_name?: string | null;
  ads_type: string;
  target_section?: string;
  image_url: string;
  headline?: string | null;
  description?: string | null;
  cta_text: string;
  target_url: string;
  open_in_new_tab: boolean;
}

export function PortalBannerAd({
  section,
  placement,
  pageKind = "all",
  businessId,
  city,
  area,
  lat,
  lng,
  businessCategoryId,
  categoryId,
  subcategoryId,
  spotIndex = 0,
  hideFallback = false,
  fallbackTitle,
  fallbackDescription,
  fallbackCta = "Learn More",
  fallbackUrl,
  fallbackBadge,
  className = "",
  onEnquire,
}: PortalBannerAdProps) {
  const { location: userGlobalLocation } = useUserLocation();
  const [ad, setAd] = useState<ActiveAdRecord | null>(null);

  const effectiveCity = (city?.trim() || extractCleanCity(userGlobalLocation) || "").trim();
  const effectiveArea = (area?.trim() || "").trim();

  useEffect(() => {
    let isMounted = true;
    async function fetchAd() {
      try {
        const params = new URLSearchParams({
          section,
          placement,
          pageKind,
          t: String(Date.now()),
        });
        if (businessId && businessId > 0) params.set("businessId", String(businessId));
        if (effectiveCity) params.set("city", effectiveCity);
        if (effectiveArea) params.set("area", effectiveArea);
        if (lat !== undefined && lat !== null && Number.isFinite(lat)) params.set("lat", String(lat));
        if (lng !== undefined && lng !== null && Number.isFinite(lng)) params.set("lng", String(lng));
        if (businessCategoryId && businessCategoryId > 0) params.set("businessCategoryId", String(businessCategoryId));
        if (categoryId && categoryId > 0) params.set("categoryId", String(categoryId));
        if (subcategoryId && subcategoryId > 0) params.set("subcategoryId", String(subcategoryId));

        const res = await fetch(`/api/public/ads?${params.toString()}`, { cache: "no-store" });
        const data = await res.json();
        if (!isMounted) return;

        const list: ActiveAdRecord[] = Array.isArray(data.ads) ? data.ads : [];
        let chosen: ActiveAdRecord | null = null;

        if (list.length > 0) {
          const storageKey = `ad_last_id_${section}_${placement}`;
          let lastShownId: number | null = null;
          if (typeof window !== "undefined") {
            const raw = window.sessionStorage.getItem(storageKey);
            if (raw && /^\d+$/.test(raw)) lastShownId = Number(raw);
          }

          const pool =
            list.length > 1 && lastShownId !== null
              ? list.filter((item) => item.id !== lastShownId)
              : list;
          const activePool = pool.length > 0 ? pool : list;
          chosen = activePool[spotIndex % activePool.length] || activePool[0] || null;

          if (chosen && typeof window !== "undefined") {
            window.sessionStorage.setItem(storageKey, String(chosen.id));
          }
        } else if (data.primaryAd && spotIndex === 0) {
          chosen = data.primaryAd;
        }

        setAd(chosen);
        if (chosen?.id) {
          fetch("/api/public/ads", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: chosen.id, event: "impression" }),
          }).catch(() => {});
        }
      } catch {
        if (isMounted) setAd(null);
      }
    }
    fetchAd();
    return () => {
      isMounted = false;
    };
  }, [
    section,
    placement,
    pageKind,
    businessId,
    effectiveCity,
    effectiveArea,
    lat,
    lng,
    businessCategoryId,
    categoryId,
    subcategoryId,
    spotIndex,
  ]);

  const handleAdClick = (adId: number) => {
    try {
      fetch("/api/public/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: adId, event: "click" }),
      }).catch(() => {});
    } catch {}
  };

  // Section icons
  const SECTION_ICONS: Record<string, typeof Globe> = {
    course: GraduationCap,
    institute: Building2,
    teacher: Users,
    notes: FileText,
    product: ShoppingBag,
    exam: Award,
    practice: PenTool,
    blog: BookOpen,
    general: Globe,
  };
  const SectionIcon = SECTION_ICONS[section] || Sparkles;
  const contactSpotHref = `/contact?enquiry=advertisement&spot=${encodeURIComponent(placement)}&section=${encodeURIComponent(section)}`;

  const renderContactSpotButton = (tone: "dark" | "light" = "dark") => (
    <Link
      href={contactSpotHref}
      onClick={(e) => e.stopPropagation()}
      className={
        tone === "dark"
          ? "inline-flex items-center gap-1 rounded-full bg-black/65 hover:bg-black/85 text-white/95 hover:text-white border border-white/25 backdrop-blur-xs px-2.5 py-1 text-[10px] font-semibold shadow-xs transition-colors"
          : "inline-flex items-center gap-1 rounded-full bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground border border-border px-2.5 py-0.5 text-[10px] font-semibold transition-colors"
      }
      title="Enquire to advertise on this spot"
    >
      <Megaphone className="size-2.5 shrink-0" />
      <span>Contact for this spot</span>
    </Link>
  );

  // ==========================================
  // 1. ACTIVE CAMPAIGN BANNER FROM DB
  // ==========================================
  if (ad) {
    const isNewTab = ad.open_in_new_tab !== false;
    const targetUrl = ad.target_url || "#";

    // 1A. MIDDLE SECTION BANNER
    if (placement === "middle") {
      return (
        <div
          className={`col-span-full w-full min-h-[195px] sm:min-h-[205px] rounded-2xl border border-primary/30 relative overflow-hidden shadow-sm my-3 group transition-all hover:border-primary ${className}`}
        >
          <div className="absolute top-3 right-3 z-20">{renderContactSpotButton("dark")}</div>
          {/* Background Image with Gradient Overlay */}
          <img
            src={ad.image_url}
            alt={ad.title}
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/80 to-slate-950/40" />

          {/* Banner Content */}
          <div className="relative z-10 p-5 sm:p-6 text-white flex flex-col justify-between h-full space-y-3">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="text-[10px] font-black uppercase tracking-wider bg-primary text-primary-foreground border-transparent px-2.5 py-0.5 shadow-xs">
                  <Sparkles className="size-3 mr-1 inline" />
                  SPONSORED
                </Badge>
                {ad.institution_name ? (
                  <Badge variant="outline" className="text-[10px] font-bold text-amber-300 border-amber-400/40 bg-amber-400/10">
                    <Building2 className="size-3 mr-1 inline" />
                    {ad.institution_name}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] font-bold text-slate-300 border-white/20 bg-white/5">
                    <SectionIcon className="size-3 mr-1 inline" />
                    {section.toUpperCase()} OPPORTUNITY
                  </Badge>
                )}
              </div>

              <h4 className="text-lg sm:text-2xl font-black text-white tracking-tight leading-snug">
                {ad.headline || ad.title}
              </h4>
              {ad.description && (
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed line-clamp-2">
                  {ad.description}
                </p>
              )}
            </div>

            <div className="pt-1 flex items-center gap-3">
              <a
                href={targetUrl}
                target={isNewTab ? "_blank" : "_self"}
                rel="noreferrer"
                onClick={() => handleAdClick(ad.id)}
              >
                <Button
                  size="sm"
                  className="font-black text-xs rounded-xl shadow-md cursor-pointer bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 px-4 h-9"
                >
                  <span>{ad.cta_text || "Apply Now"}</span>
                  <ArrowRight className="size-3.5" />
                </Button>
              </a>
              <span className="text-[11px] text-slate-300 hidden sm:inline font-semibold">
                Sponsored Advertisement
              </span>
            </div>
          </div>
        </div>
      );
    }

    // 1B. RIGHT SIDEBAR BANNER
    if (placement === "right_sidebar") {
      return (
        <div
          className={`w-full rounded-2xl border border-primary/30 bg-card overflow-hidden shadow-sm relative group hover:border-primary transition-all ${className}`}
        >
          {/* Creative Top Preview */}
          <div className="relative h-36 w-full bg-muted overflow-hidden">
            <img
              src={ad.image_url}
              alt={ad.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
            <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
              <Badge className="text-[9px] font-black uppercase bg-primary text-primary-foreground">
                SPONSORED
              </Badge>
              {ad.institution_name && (
                <Badge variant="secondary" className="text-[9px] font-bold bg-background/90 text-foreground truncate max-w-[150px]">
                  {ad.institution_name}
                </Badge>
              )}
            </div>
            <div className="absolute top-2.5 right-2.5 z-20">{renderContactSpotButton("dark")}</div>
          </div>

          {/* Body */}
          <div className="p-4 space-y-2.5">
            <h4 className="font-black text-sm text-foreground leading-snug line-clamp-2">
              {ad.headline || ad.title}
            </h4>
            {ad.description && (
              <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                {ad.description}
              </p>
            )}

            <a
              href={targetUrl}
              target={isNewTab ? "_blank" : "_self"}
              rel="noreferrer"
              onClick={() => handleAdClick(ad.id)}
              className="block pt-1"
            >
              <Button
                size="sm"
                className="w-full font-bold text-xs rounded-xl shadow-xs cursor-pointer gap-1.5 h-8"
              >
                <span>{ad.cta_text || "Explore Now"}</span>
                <ArrowRight className="size-3" />
              </Button>
            </a>
          </div>
        </div>
      );
    }

    // 1C. TOP BANNER (HERO / HEADER)
    return (
      <div
        className={`w-full rounded-2xl border border-primary/30 relative overflow-hidden shadow-sm my-4 group hover:border-primary transition-all ${className}`}
      >
        <div className="relative h-44 sm:h-52 w-full overflow-hidden">
          <img
            src={ad.image_url}
            alt={ad.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/75 to-transparent" />
          <div className="absolute top-3 right-3 z-20">{renderContactSpotButton("dark")}</div>

          <div className="absolute inset-0 p-5 sm:p-7 text-white flex flex-col justify-center max-w-xl space-y-2">
            <div className="flex items-center gap-2">
              <Badge className="text-[10px] font-black uppercase bg-primary text-primary-foreground">
                FEATURED {section.toUpperCase()}
              </Badge>
              {ad.institution_name && (
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1">
                  <Building2 className="w-3 h-3" /> {ad.institution_name}
                </span>
              )}
            </div>

            <h3 className="text-xl sm:text-2xl font-black text-white leading-tight">
              {ad.headline || ad.title}
            </h3>
            {ad.description && <p className="text-xs sm:text-sm text-slate-200 line-clamp-2">{ad.description}</p>}

            <div className="pt-2">
              <a
                href={targetUrl}
                target={isNewTab ? "_blank" : "_self"}
                rel="noreferrer"
                onClick={() => handleAdClick(ad.id)}
              >
                <Button size="sm" className="font-bold text-xs rounded-xl shadow-md bg-primary text-primary-foreground gap-1.5 h-9 px-4">
                  <span>{ad.cta_text || "Apply Now"}</span>
                  <ArrowRight className="size-3.5" />
                </Button>
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // 2. FALLBACK BANNER (IF NO CUSTOM AD ACTIVE)
  // ==========================================
  if (hideFallback) {
    return null;
  }

  if (placement === "middle") {
    return (
      <div
        className={`col-span-full min-h-[195px] sm:min-h-[200px] w-full rounded-2xl bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 border border-indigo-500/30 p-5 sm:p-6 text-white flex flex-col justify-between relative overflow-hidden shadow-sm my-2.5 transition-all hover:border-primary/50 ${className}`}
      >
        <div className="absolute -right-12 -top-12 size-48 rounded-full bg-primary/20 blur-3xl pointer-events-none" />
        <div className="absolute top-3 right-3 z-20">{renderContactSpotButton("dark")}</div>
        <div className="space-y-1.5 max-w-2xl z-10">
          <div className="flex items-center gap-2">
            <Badge className="text-[10px] font-black uppercase tracking-wider text-indigo-400 border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 border">
              <Award className="size-3 mr-1 inline" />
              {fallbackBadge || "NATIONAL SCHOLARSHIP 2026"}
            </Badge>
            <span className="text-[10px] text-white/50 font-semibold uppercase tracking-wider">
              Featured {section} opportunity
            </span>
          </div>
          <h4 className="text-lg sm:text-xl font-black text-white tracking-tight leading-snug">
            {fallbackTitle || "Up to 100% Tuition Fee Concession & Merit Grants"}
          </h4>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed line-clamp-2">
            {fallbackDescription ||
              "Apply for verified national scholarship tests, institutional fee waivers & merit concessions across affiliated institutions."}
          </p>
        </div>

        <div className="pt-2 z-10 flex items-center gap-3">
          {fallbackUrl ? (
            <Link href={fallbackUrl}>
              <Button size="sm" className="font-bold text-xs rounded-xl shadow-xs cursor-pointer bg-indigo-600 hover:bg-indigo-500 text-white">
                {fallbackCta || "Check Scholarship Eligibility"} <ArrowRight className="size-3.5 ml-1.5" />
              </Button>
            </Link>
          ) : (
            <Button
              size="sm"
              onClick={onEnquire}
              className="font-bold text-xs rounded-xl shadow-xs cursor-pointer bg-indigo-600 hover:bg-indigo-500 text-white"
            >
              {fallbackCta || "Check Scholarship Eligibility"} <ArrowRight className="size-3.5 ml-1.5" />
            </Button>
          )}
          <span className="text-[11px] text-slate-400 hidden sm:inline">100% Free • Verified by EduBird</span>
        </div>
      </div>
    );
  }

  if (placement === "right_sidebar") {
    return (
      <div
        className={`w-full rounded-2xl border border-border bg-card p-4 shadow-xs space-y-3 ${className}`}
      >
        <div className="flex items-center justify-between gap-2">
          <Badge variant="outline" className="text-[10px] font-bold bg-primary/10 text-primary border-primary/20">
            {fallbackBadge || "SPECIAL OFFER"}
          </Badge>
          {renderContactSpotButton("light")}
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-extrabold text-foreground">
            {fallbackTitle || "Free Entrance Mock Test Pass"}
          </h4>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {fallbackDescription || "Get full access to 1,500+ speed quizzes & past year solved papers."}
          </p>
        </div>
        {fallbackUrl ? (
          <Link href={fallbackUrl}>
            <Button size="sm" variant="outline" className="w-full font-bold text-xs rounded-xl">
              {fallbackCta || "Explore Now"} →
            </Button>
          </Link>
        ) : (
          <Button size="sm" variant="outline" onClick={onEnquire} className="w-full font-bold text-xs rounded-xl">
            {fallbackCta || "Explore Now"} →
          </Button>
        )}
      </div>
    );
  }

  return null;
}
