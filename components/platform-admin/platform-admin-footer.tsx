"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  MapPin,
  Phone,
  Mail,
  Globe,
  Users,
  Store,
  Handshake,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  Clock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { openPrivacyPreferences } from "@/lib/privacy/consent";
import { useCategoryAvailability, type CategoryKey } from "@/hooks/use-category-availability";
import { SocialLinksPills, extractSocialLinkEntries } from "@/components/public/company-extras-sections";

function AppleIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.62-.75 1.04-1.8 0.92-2.85-.9.04-1.99.6-2.64 1.35-.58.67-.99 1.74-.86 2.78.99.08 2.02-.53 2.58-1.28z" />
    </svg>
  );
}

function PlayStoreIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M3.609 1.814L13.793 12 3.61 22.186c-.33-.31-.53-.765-.53-1.286V3.1c0-.52.2-.975.53-1.286zm11.234 11.236l2.15-2.15-11.83-6.83 9.68 8.98zm0 1.898L5.163 23.93l11.83-6.83-2.15-2.15zM18.37 11.45l2.67 1.54c.73.42.73 1.1 0 1.52l-2.67 1.54-1.73-1.73 1.73-1.37z" />
    </svg>
  );
}

export type FooterCompanyContact = {
  businessId?: number | null;
  brandName?: string | null;
  logoUrl?: string | null;
  tagline?: string | null;
  about?: string | null;
  businessType?: string | null;
  establishedYear?: number | null;
  address?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  tollFree?: string | null;
  email?: string | null;
  website?: string | null;
  workingHours?: string | null;
  openingHours?: unknown;
  socialLinks?: Record<string, unknown> | null;
  isBusinessMode?: boolean;
};

const BUSINESS_DISCOVER_ITEMS: ReadonlyArray<{
  key: CategoryKey | "home" | "about";
  label: string;
  href: string;
}> = [
  { key: "home", label: "Home", href: "/" },
  { key: "about", label: "About Us", href: "/about" },
  { key: "courses", label: "Courses", href: "/courses" },
  { key: "products", label: "Products", href: "/products" },
  { key: "services", label: "Services", href: "/services" },
  { key: "teachers", label: "Staff & Faculty", href: "/professionals" },
  { key: "gallery", label: "Gallery", href: "/gallery" },
  { key: "blogs", label: "Blogs", href: "/blogs" },
  { key: "jobs", label: "Careers / Jobs", href: "/jobs" },
  { key: "practice", label: "Practice", href: "/practice" },
  { key: "notes", label: "Study Notes", href: "/notes" },
  { key: "exams", label: "Exams", href: "/exams" },
  { key: "contact", label: "Contact Us", href: "/contact" },
];

export function PlatformAdminFooter({
  companyContact,
}: {
  companyContact?: FooterCompanyContact | null;
} = {}) {
  const year = new Date().getFullYear();
  const pathname = usePathname();
  const { categories, isCategoryVisible, activeInstitutionName } = useCategoryAvailability();
  const isBusinessScoped = Boolean(
    companyContact?.isBusinessMode ??
      (process.env.NEXT_PUBLIC_APP_MODE?.trim().toLowerCase() === "business"),
  );
  const brandLabel =
    companyContact?.brandName?.trim() ||
    (isBusinessScoped ? (activeInstitutionName || "Official Portal") : "143Panda");
  const brandLogoUrl = companyContact?.logoUrl?.trim() || null;
  const businessType = companyContact?.businessType?.trim() || "";
  const establishedYear = companyContact?.establishedYear ?? null;
  const aboutSummary = companyContact?.about?.trim()
    ? companyContact.about.trim().split(/\r?\n/)[0].slice(0, 180)
    : "";
  const brandTagline =
    companyContact?.tagline?.trim() ||
    (isBusinessScoped
      ? aboutSummary || (businessType ? `${brandLabel} — ${businessType}` : `Official Portal of ${brandLabel}.`)
      : "The premier local discovery, commerce & services platform connecting communities across verified listings.");
  const footerAddress =
    companyContact?.address?.trim() ||
    (isBusinessScoped ? "" : "Pandeypur, Varanasi, Uttar Pradesh 221002");
  const footerPhone =
    companyContact?.phone?.trim() ||
    (isBusinessScoped ? "" : "+91 94152 10103");
  const footerEmail =
    companyContact?.email?.trim() ||
    (isBusinessScoped ? "" : "support@143panda.com");
  const footerWebsite = companyContact?.website?.trim() || "";

  const businessExploreLinks = BUSINESS_DISCOVER_ITEMS.filter((item) => {
    if (item.key === "home" || item.key === "about" || item.key === "contact") return true;
    if (!categories) {
      return ["courses", "products", "teachers", "gallery"].includes(item.key);
    }
    return isCategoryVisible(item.key);
  });

  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [pageName, setPageName] = useState("Home Page");

  useEffect(() => {
    // Detect human-readable page name from title or pathname
    let derivedName = "Home Page";
    if (typeof window !== "undefined" && document.title) {
      const clean = document.title.split("|")[0].split("-")[0].trim();
      if (clean && clean.toLowerCase() !== "143panda" && clean.length > 2) {
        derivedName = clean;
      }
    }
    if (derivedName === "Home Page" && pathname && pathname !== "/") {
      if (pathname.startsWith("/explore")) derivedName = "Explore Directory";
      else if (pathname.startsWith("/businesses")) {
        const slug = pathname.replace("/businesses", "").replace(/^\//, "");
        derivedName = slug
          ? slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
          : "Businesses Directory";
      } else if (pathname.startsWith("/products")) {
        const slug = pathname.replace("/products", "").replace(/^\//, "");
        derivedName = slug
          ? slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
          : "Products Catalog";
      } else if (pathname.startsWith("/services")) derivedName = "Services Directory";
      else if (pathname.startsWith("/professionals")) derivedName = "Professionals Directory";
      else if (pathname.startsWith("/courses")) derivedName = "Courses Directory";
      else if (pathname.startsWith("/jobs")) derivedName = "Jobs Directory";
      else if (pathname.startsWith("/properties")) derivedName = "Properties Directory";
      else if (pathname.startsWith("/vehicles")) derivedName = "Vehicles Directory";
      else if (pathname.startsWith("/events")) derivedName = "Events Directory";
      else if (pathname.startsWith("/dishes")) derivedName = "Dishes Directory";
      else if (pathname.startsWith("/rooms")) derivedName = "Rooms Directory";
      else if (pathname.startsWith("/places")) derivedName = "Places to Visit";
      else if (pathname.startsWith("/financial")) derivedName = "Financial Services";
      else if (pathname.startsWith("/packages")) derivedName = "Packages & Pricing";
      else derivedName = pathname.replace(/^\//, "").replace(/-/g, " ");
    }
    setPageName(derivedName);
  }, [pathname]);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes("@")) {
      toast.error("Please enter a valid email address");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch("/api/public/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          page_name: pageName,
          page_url: typeof window !== "undefined" ? window.location.pathname + window.location.search : pathname || "/",
          business_id: companyContact?.businessId ?? null,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setSubscribed(true);
        toast.success(data.message || `Thank you for subscribing to ${brandLabel} updates!`);
        setEmail("");
      } else {
        toast.error(data.error || "Subscription failed. Please try again.");
      }
    } catch {
      toast.error("Network error. Please try again later.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="w-full border-t border-border/60 bg-gradient-to-b from-card via-muted/20 to-card text-foreground">
      {/* Top Pre-Footer Bar: Subscribe Now & App Download + Community Stats */}
      <div className="py-6 px-3 sm:px-5 lg:px-6 border-b border-border/40">
        <div className="w-full space-y-4">
          {/* 1. Dedicated "Subscribe Now" Section matching user mockup */}
          <div className="rounded-2xl bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-600 text-white p-5 sm:p-6 shadow-sm overflow-hidden relative">
            {/* Soft decorative background glows */}
            <div className="absolute -top-12 -right-12 size-48 rounded-full bg-white/10 blur-2xl pointer-events-none" />
            <div className="absolute -bottom-12 -left-12 size-48 rounded-full bg-indigo-400/20 blur-2xl pointer-events-none" />

            <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-5 sm:gap-6">
              {/* Left: Text & Badges */}
              <div className="space-y-1.5 text-center lg:text-left max-w-xl">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-white/95 text-[11px] font-bold backdrop-blur-xs">
                  <Sparkles className="size-3 text-amber-300" />
                  <span>Stay Connected with {brandLabel}</span>
                  {pageName && pageName !== "General" && (
                    <>
                      <span className="opacity-60">•</span>
                      <span className="text-amber-200 truncate max-w-[180px]">{pageName}</span>
                    </>
                  )}
                </div>
                <h3 className="text-base sm:text-lg lg:text-xl font-extrabold tracking-tight leading-tight text-white">
                  {isBusinessScoped
                    ? "Subscribe for Latest Announcements & Updates"
                    : "Subscribe for Exclusive Local Offers & Updates"}
                </h3>
                <p className="text-xs text-blue-100/90 leading-relaxed">
                  {isBusinessScoped
                    ? `Get important announcements, upcoming updates, and highlights directly from ${brandLabel}.`
                    : "Get weekly updates on verified store discounts, trending products, and new business listings."}
                </p>
              </div>

              {/* Right: Form */}
              <div className="w-full lg:w-auto shrink-0">
                {subscribed ? (
                  <div className="flex items-center justify-center lg:justify-start gap-2.5 px-5 py-3 rounded-xl bg-white/20 border border-white/30 text-white text-xs font-bold shadow-xs">
                    <CheckCircle2 className="size-4.5 text-emerald-300" />
                    <span>You&apos;re subscribed! Thank you for joining {brandLabel}.</span>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSubscribe}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto"
                  >
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email address..."
                        required
                        className="h-10 pl-9.5 pr-4 text-xs bg-white text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-white shadow-xs w-full sm:w-64 md:w-72"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="h-10 px-5 bg-black hover:bg-neutral-900 text-white text-xs font-bold rounded-xl transition-all shadow-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-70 active:scale-98"
                    >
                      {submitting ? (
                        <>
                          <RefreshCw className="size-3.5 animate-spin" />
                          <span>Subscribing...</span>
                        </>
                      ) : (
                        <>
                          <span>Subscribe Now</span>
                          <ArrowRight className="size-3.5" />
                        </>
                      )}
                    </button>
                  </form>
                )}
                <p className="text-[10px] text-blue-200/80 mt-1.5 text-center lg:text-left flex items-center justify-center lg:justify-start gap-1">
                  <span>🔒 No spam ever. Unsubscribe anytime with 1 click.</span>
                </p>
              </div>
            </div>
          </div>

          {/* 2. App Download Banner & Community Stats */}
          <div className="rounded-2xl bg-[#f0f6ff] border border-blue-100/90 p-4 sm:p-5 shadow-xs overflow-hidden">
            <div className="flex flex-col md:flex-row items-center justify-between gap-5 sm:gap-6">
              {/* 1. Left: Get the App */}
              <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4 shrink-0 w-full md:w-auto justify-center sm:justify-start text-center sm:text-left">
                <div className="flex items-center gap-3 sm:gap-4">
                  <div className="relative size-12 sm:size-14 shrink-0 flex items-center justify-center">
                    {isBusinessScoped && brandLogoUrl ? (
                      <div className="size-12 sm:size-14 rounded-xl bg-white border border-blue-100 p-1 shadow-xs overflow-hidden flex items-center justify-center">
                        <img
                          src={brandLogoUrl}
                          alt={brandLabel}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : isBusinessScoped ? (
                      <div className="size-12 sm:size-14 rounded-xl bg-blue-600 text-white font-black text-lg flex items-center justify-center shadow-xs">
                        {brandLabel.charAt(0).toUpperCase()}
                      </div>
                    ) : (
                      <Image
                        src="/images/hero-panda-3d-clean.webp"
                        alt="143Panda Mascot"
                        width={56}
                        height={56}
                        className="size-12 sm:size-14 object-contain drop-shadow-sm"
                      />
                    )}
                  </div>
                  <div className="min-w-0 text-left">
                    <h4 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight leading-tight">
                      Get the {brandLabel} App
                    </h4>
                    <p className="text-xs text-slate-500 leading-tight mt-0.5 whitespace-nowrap">
                      {isBusinessScoped ? "Stay connected on the go!" : "Discover, connect and grow on the go!"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 sm:pl-2 w-full sm:w-auto">
                  <a
                    href="#"
                    className="flex items-center gap-2 bg-black hover:bg-neutral-800 text-white px-3 py-1.5 rounded-lg transition-colors shadow-2xs group"
                    title="Download on the App Store"
                  >
                    <AppleIcon className="size-4.5 fill-current" />
                    <div className="flex flex-col text-left">
                      <span className="text-[8px] text-neutral-300 uppercase leading-none tracking-tight">Download on the</span>
                      <span className="text-[12px] font-bold leading-tight font-sans tracking-tight">App Store</span>
                    </div>
                  </a>

                  <a
                    href="#"
                    className="flex items-center gap-2 bg-black hover:bg-neutral-800 text-white px-3 py-1.5 rounded-lg transition-colors shadow-2xs group"
                    title="GET IT ON Google Play"
                  >
                    <PlayStoreIcon className="size-4.5 fill-current" />
                    <div className="flex flex-col text-left">
                      <span className="text-[8px] text-neutral-300 uppercase leading-none tracking-tight">GET IT ON</span>
                      <span className="text-[12px] font-bold leading-tight font-sans tracking-tight">Google Play</span>
                    </div>
                  </a>
                </div>
              </div>

              {/* Vertical Divider for desktop */}
              <div className="hidden md:block w-px h-10 bg-blue-200/70 shrink-0" />

              {/* 2. Right: Stats Counter */}
              <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:justify-center sm:gap-8 shrink-0 w-full md:w-auto py-3 md:py-0 border-t md:border-t-0 border-blue-100/80">
                {isBusinessScoped ? (
                  <>
                    <div className="flex flex-col sm:flex-row items-center sm:items-center text-center sm:text-left gap-1.5 sm:gap-2.5">
                      <div className="size-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="size-4.5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">Verified</span>
                        <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight truncate">Official Portal</span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center sm:items-center text-center sm:text-left gap-1.5 sm:gap-2.5">
                      <div className="size-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <Store className="size-4.5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight truncate max-w-[110px]">
                          {establishedYear ? `Est. ${establishedYear}` : (businessType || "Trusted")}
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight truncate">
                          {establishedYear ? "Established" : "Organization"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center sm:items-center text-center sm:text-left gap-1.5 sm:gap-2.5">
                      <div className="size-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <Handshake className="size-4.5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">Direct</span>
                        <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight truncate">Support Desk</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {/* 10K+ Happy Users */}
                    <div className="flex flex-col sm:flex-row items-center sm:items-center text-center sm:text-left gap-1.5 sm:gap-2.5">
                      <div className="size-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <Users className="size-4.5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">10K+</span>
                        <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight truncate">Happy Users</span>
                      </div>
                    </div>

                    {/* 5K+ Businesses */}
                    <div className="flex flex-col sm:flex-row items-center sm:items-center text-center sm:text-left gap-1.5 sm:gap-2.5">
                      <div className="size-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <Store className="size-4.5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">5K+</span>
                        <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight truncate">Businesses</span>
                      </div>
                    </div>

                    {/* 1M+ Connections */}
                    <div className="flex flex-col sm:flex-row items-center sm:items-center text-center sm:text-left gap-1.5 sm:gap-2.5">
                      <div className="size-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <Handshake className="size-4.5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">1M+</span>
                        <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight truncate">Connections</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Multi-Column Mega Footer (Discover, Company, Partner Pages, For Business, App) */}
      <div className="relative bg-[#061323] text-slate-200 overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-75"
          style={{
            background:
              "radial-gradient(circle at 85% 30%, rgba(180, 95, 30, 0.16) 0%, rgba(13, 38, 70, 0.45) 45%, rgba(6, 19, 35, 1) 100%)",
          }}
        />

        <div className="relative z-10 w-full py-12 sm:py-14 px-3 sm:px-5 lg:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Left Brand Info Column */}
            <div className="lg:col-span-3 space-y-4">
              {isBusinessScoped ? (
                <Link href="/" className="inline-flex items-center gap-3">
                  {brandLogoUrl ? (
                    <div className="h-11 w-11 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                      <img
                        src={brandLogoUrl}
                        alt={brandLabel}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-300 font-black text-base shrink-0">
                      {brandLabel.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <span className="block text-sm font-black text-white leading-tight truncate max-w-[210px]">
                      {brandLabel}
                    </span>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-300/90 mt-0.5">
                      Official Portal
                    </span>
                  </div>
                </Link>
              ) : (
                <Link href="/" className="inline-flex items-center gap-2">
                  <div className="relative h-11 w-auto flex items-center">
                    <Image
                      src="/images/143panda-logo.png"
                      alt="143Panda"
                      width={140}
                      height={50}
                      className="h-10 w-auto object-contain"
                    />
                  </div>
                </Link>
              )}

              <p className="text-xs text-slate-300/90 leading-relaxed max-w-xs">
                {brandTagline}
              </p>

              <div className="space-y-2 pt-1 text-xs text-slate-300">
                {footerAddress && (
                  <div className="flex items-start gap-2">
                    <MapPin className="size-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{footerAddress}</span>
                  </div>
                )}
                {footerPhone && (
                  <div className="flex items-center gap-2">
                    <Phone className="size-3.5 text-amber-400 shrink-0" />
                    <a href={`tel:${footerPhone.replace(/[^0-9+]/g, "")}`} className="hover:text-white transition-colors">
                      {footerPhone}
                    </a>
                  </div>
                )}
                {footerEmail && (
                  <div className="flex items-center gap-2">
                    <Mail className="size-3.5 text-amber-400 shrink-0" />
                    <span>
                      Need assistance?{" "}
                      <a href={`mailto:${footerEmail}`} className="font-semibold text-white hover:text-amber-300 transition-colors">
                        {footerEmail}
                      </a>
                    </span>
                  </div>
                )}
                {footerWebsite && (
                  <div className="flex items-center gap-2">
                    <Globe className="size-3.5 text-amber-400 shrink-0" />
                    <a
                      href={footerWebsite.startsWith("http") ? footerWebsite : `https://${footerWebsite}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-white transition-colors truncate"
                    >
                      {footerWebsite}
                    </a>
                  </div>
                )}
                {companyContact?.workingHours && (
                  <div className="flex items-start gap-2">
                    <Clock className="size-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span className="leading-snug">{companyContact.workingHours}</span>
                  </div>
                )}
              </div>

              {extractSocialLinkEntries(companyContact?.socialLinks).length > 0 && (
                <div className="pt-1 space-y-1.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Connect With Us
                  </span>
                  <SocialLinksPills socialLinks={companyContact?.socialLinks} dark />
                </div>
              )}

              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <Badge variant="outline" className="text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                  <span className="inline-block size-1.5 rounded-full bg-emerald-400 mr-1.5 animate-pulse" />
                  {isBusinessScoped ? "Official Business Portal" : "All Systems Operational"}
                </Badge>
                {isBusinessScoped ? (
                  establishedYear ? (
                    <Badge variant="outline" className="text-[10px] font-medium text-slate-300 border-white/15 bg-white/5">
                      Est. {establishedYear}
                    </Badge>
                  ) : businessType ? (
                    <Badge variant="outline" className="text-[10px] font-medium text-slate-300 border-white/15 bg-white/5">
                      {businessType}
                    </Badge>
                  ) : null
                ) : (
                  <Badge variant="outline" className="text-[10px] font-medium text-slate-300 border-white/15 bg-white/5">
                    Verified Listings
                  </Badge>
                )}
              </div>
            </div>

            {/* Right 5 Sections */}
            <div className="lg:col-span-9 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-7 sm:gap-8">
              {isBusinessScoped ? (
                <>
                  {/* 1. EXPLORE (Active Menus for this Business ID only) */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                      Explore
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {businessExploreLinks.map((item) => (
                        <li key={item.key}>
                          <Link href={item.href} className="hover:text-white transition-colors">
                            {item.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* 2. ABOUT */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                      About
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      <li><Link href="/about" className="hover:text-white transition-colors">About Us</Link></li>
                      <li><Link href="/about/overview" className="hover:text-white transition-colors">Overview</Link></li>
                      <li><Link href="/about/founder" className="hover:text-white transition-colors">Founder</Link></li>
                      <li><Link href="/about/mission-vision" className="hover:text-white transition-colors">Mission &amp; Vision</Link></li>
                      <li><Link href="/contact" className="hover:text-white transition-colors">Contact Us</Link></li>
                    </ul>
                  </div>

                  {/* 3. POLICIES & HELP */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                      Policies
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      <li><Link href="/faqs" className="hover:text-white transition-colors">FAQ</Link></li>
                      <li><Link href="/terms" className="hover:text-white transition-colors">Terms &amp; Conditions</Link></li>
                      <li><Link href="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link></li>
                      <li>
                        <button
                          type="button"
                          onClick={openPrivacyPreferences}
                          className="hover:text-white transition-colors cursor-pointer text-left"
                        >
                          Privacy Preferences
                        </button>
                      </li>
                      <li><Link href="/refund-policy" className="hover:text-white transition-colors">Refund Policy</Link></li>
                      <li><Link href="/copyright" className="hover:text-white transition-colors">Copyright Policy</Link></li>
                    </ul>
                  </div>

                  {/* 4. QUICK PORTAL */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                      Portal
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      <li><Link href="/login" className="hover:text-white transition-colors">Sign In</Link></li>
                      <li><Link href="/workspace" className="hover:text-white transition-colors">Dashboard</Link></li>
                      <li><Link href="/contact" className="hover:text-white transition-colors">Support &amp; Enquiry</Link></li>
                    </ul>
                  </div>
                </>
              ) : (
                <>
                  {/* 1. DISCOVER */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                      Discover
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      <li><Link href="/businesses" className="hover:text-white transition-colors">Businesses</Link></li>
                      <li><Link href="/properties" className="hover:text-white transition-colors">Property</Link></li>
                      <li><Link href="/vehicles" className="hover:text-white transition-colors">Vehicles / Cars</Link></li>
                      <li><Link href="/dishes" className="hover:text-white transition-colors">Dishes &amp; Restaurants</Link></li>
                      <li><Link href="/rooms" className="hover:text-white transition-colors">Rooms &amp; Stays</Link></li>
                      <li><Link href="/services" className="hover:text-white transition-colors">Services</Link></li>
                      <li><Link href="/products" className="hover:text-white transition-colors">Products</Link></li>
                      <li><Link href="/professionals" className="hover:text-white transition-colors">Professionals</Link></li>
                      <li><Link href="/events" className="hover:text-white transition-colors">Events</Link></li>
                      <li><Link href="/courses" className="hover:text-white transition-colors">Courses</Link></li>
                      <li><Link href="/jobs" className="hover:text-white transition-colors">Jobs</Link></li>
                      <li><Link href="/financial" className="hover:text-white transition-colors">Finance</Link></li>
                      <li><Link href="/places" className="hover:text-white transition-colors">Places to Visit</Link></li>
                      <li><Link href="/locations" className="hover:text-white transition-colors">Explore Locations</Link></li>
                      <li><Link href="/categories" className="hover:text-white transition-colors">Browse Categories</Link></li>
                    </ul>
                  </div>

                  {/* 2. COMPANY */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                      Company
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      <li><Link href="/about" className="hover:text-white transition-colors">About Us</Link></li>
                      <li><Link href="/about/overview" className="hover:text-white transition-colors">Our Story</Link></li>
                      <li><Link href="/blogs" className="hover:text-white transition-colors">Blog</Link></li>
                      <li><Link href="/blog" className="hover:text-white transition-colors">News &amp; Updates</Link></li>
                      <li><Link href="/contact" className="hover:text-white transition-colors">Contact Us</Link></li>
                      <li><Link href="/faqs" className="hover:text-white transition-colors">FAQ</Link></li>
                      <li><Link href="/about/mission-vision" className="hover:text-white transition-colors">How 143Panda Works</Link></li>
                      <li><Link href="/terms" className="hover:text-white transition-colors">Terms &amp; Conditions</Link></li>
                      <li><Link href="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link></li>
                      <li>
                        <button
                          type="button"
                          onClick={openPrivacyPreferences}
                          className="hover:text-white transition-colors cursor-pointer text-left"
                        >
                          Privacy Preferences
                        </button>
                      </li>
                      <li><Link href="/refund-policy" className="hover:text-white transition-colors">Refund Policy</Link></li>
                      <li><Link href="/copyright" className="hover:text-white transition-colors">Copyright Policy</Link></li>
                    </ul>
                  </div>

                  {/* 3. WORK WITH US */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                      Work With Us
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      <li>
                        <Link href="/advertise-with-us" className="hover:text-white transition-colors">
                          Promote Your Business
                        </Link>
                      </li>
                      <li>
                        <Link href="/franchise" className="hover:text-white transition-colors">
                          Franchise Opportunity
                        </Link>
                      </li>
                      <li>
                        <Link href="/become-agent" className="hover:text-white transition-colors">
                          Become an Agent
                        </Link>
                      </li>
                      <li>
                        <Link href="/partnership" className="hover:text-white transition-colors">
                          Become a Partner
                        </Link>
                      </li>
                      <li>
                        <Link href="/become-agent?program=affiliate" className="hover:text-white transition-colors">
                          Affiliate Programme
                        </Link>
                      </li>
                      <li>
                        <Link href="/partnership?program=refer-earn" className="hover:text-white transition-colors">
                          Refer &amp; Earn
                        </Link>
                      </li>
                      <li>
                        <Link href="/jobs" className="hover:text-white transition-colors">
                          Careers
                        </Link>
                      </li>
                      <li>
                        <Link href="/content-creation" className="hover:text-white transition-colors">
                          Write for Us
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=media_press" className="hover:text-white transition-colors">
                          Media &amp; Press
                        </Link>
                      </li>
                    </ul>
                  </div>

                  {/* 4. FOR BUSINESS */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                      For Business
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      <li>
                        <Link href="/contact?enquiry=list_business" className="hover:text-white transition-colors">
                          List Your Business
                        </Link>
                      </li>
                      <li>
                        <Link href="/packages" className="hover:text-white transition-colors">
                          Business Packages
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=website_app" className="hover:text-white transition-colors">
                          Website &amp; App
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=digital_marketing" className="hover:text-white transition-colors">
                          Digital Marketing
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=crm_business" className="hover:text-white transition-colors">
                          CRM for Your Business
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=recruitment_services" className="hover:text-white transition-colors">
                          Recruitment Services
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=business_automation" className="hover:text-white transition-colors">
                          Business Automation
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=business_consultation" className="hover:text-white transition-colors">
                          Business Consultation
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=startup_agreement" className="hover:text-white transition-colors">
                          Startup Agreement Services
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=management_strategy" className="hover:text-white transition-colors">
                          Management Strategy
                        </Link>
                      </li>
                      <li>
                        <Link href="/content-creation" className="hover:text-white transition-colors">
                          Content Creation
                        </Link>
                      </li>
                      <li>
                        <Link href="/contact?enquiry=business_growth" className="hover:text-white transition-colors">
                          Business Growth Solutions
                        </Link>
                      </li>
                      <li>
                        <Link href="/verification-services" className="hover:text-white transition-colors">
                          Verification Services
                        </Link>
                      </li>
                    </ul>
                  </div>
                </>
              )}

              {/* 5. APP */}
              <div className="col-span-2 sm:col-span-1 space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                  App
                </h4>
                <p className="text-xs text-slate-300/90 leading-relaxed">
                  {isBusinessScoped
                    ? `${brandLabel} app coming soon for quick updates and easy access.`
                    : "143Panda app coming soon for faster local discovery."}
                </p>
                <div className="space-y-2.5 pt-1">
                  <a
                    href="#app-ios"
                    className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] px-3.5 py-2.5 transition-colors group"
                  >
                    <AppleIcon className="size-5 text-amber-300 shrink-0" />
                    <div className="min-w-0 text-left">
                      <span className="block text-xs font-bold text-white leading-tight">iOS App</span>
                      <span className="block text-[10px] text-slate-400 leading-tight mt-0.5">
                        Coming soon on the App Store
                      </span>
                    </div>
                  </a>

                  <a
                    href="#app-android"
                    className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] px-3.5 py-2.5 transition-colors group"
                  >
                    <PlayStoreIcon className="size-5 text-emerald-400 shrink-0" />
                    <div className="min-w-0 text-left">
                      <span className="block text-xs font-bold text-white leading-tight">Android App</span>
                      <span className="block text-[10px] text-slate-400 leading-tight mt-0.5">
                        Coming soon on Google Play
                      </span>
                    </div>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Copyright & Legal Bar */}
        <div className="relative z-10 border-t border-white/10 py-5 px-3 sm:px-5 lg:px-6 bg-[#040d19]/70">
          <div className="w-full text-center space-y-1 text-xs text-slate-400">
            <p className="text-slate-300/90 font-medium">
              {isBusinessScoped
                ? `${brandLabel} — ${businessType || "Official Portal"}`
                : <>{brandLabel}&reg; is a unified local discovery, commerce, services &amp; education platform.</>}
            </p>
            <p>
              Copyright &copy; {isBusinessScoped && establishedYear && establishedYear < year ? `${establishedYear}–${year}` : year} {brandLabel}. All rights reserved. |{" "}
              <Link href="/privacy" className="hover:text-white transition-colors">
                Privacy Policy
              </Link>{" "}
              |{" "}
              <button
                type="button"
                onClick={openPrivacyPreferences}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Privacy Preferences
              </button>{" "}
              |{" "}
              <Link href="/terms" className="hover:text-white transition-colors">
                Terms
              </Link>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

