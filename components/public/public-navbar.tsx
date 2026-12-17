"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  Plus,
  MapPin,
  Globe,
  Bell,
  ChevronDown,
  BookOpen,
  Building2,
  CheckSquare,
  BookMarked,
  UserCheck,
  ShoppingCart,
  MessageSquare,
  Award,
  FileStack,
  Library,
  FileText,
  User,
  LogOut,
  LayoutDashboard,
  Menu,
  X,
  Settings,
  HelpCircle,
  GraduationCap,
  School,
  Info,
  Target,
  Users2,
  Sparkles,
  Image as ImageIcon,
  PhoneCall,
  Briefcase,
  Layers,
  Navigation,
  Loader2,
  Store,
  ExternalLink,
  Boxes,
  Package,
  RefreshCw,
  SlidersHorizontal,
  Check,
  ShoppingBag,
  Wrench,
  Home,
  Car,
  Wallet,
  UtensilsCrossed,
  BedDouble,
  CalendarDays,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore, useCartStore } from "@/store";
import { useActiveInstitution } from "@/hooks/use-active-institution";
import { clearBrowserSessionData } from "@/lib/auth/clear-browser-session";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AuthModalDialog } from "@/components/auth/auth-modal-dialog";
import { AccountSwitcherDialog } from "@/components/auth/account-switcher-dialog";
import { CartDrawer } from "@/components/checkout/cart-drawer";
import { WorkChatCenter } from "@/components/operations/work-chat-center";
import { AdminNotificationCenter } from "@/components/admin-notification-center";
import { AdminUserProfileMenu } from "@/components/admin-user-profile-menu";
import { isWorkChatAllowed } from "@/lib/auth/work-chat-access";
import { toRoleRoutePath } from "@/lib/auth/role-routes";
import type { PublicInstitutionNavItem, PublicNavbarBrand } from "@/lib/api/public-nav";

import { useCategoryAvailability, type CategoryKey } from "@/hooks/use-category-availability";
import { useUserLocation } from "@/hooks/use-user-location";
import { useActiveIntent } from "@/hooks/use-active-intent";
import { INTENT_MODES, type IntentIconName } from "@/lib/catalog/intent-modes";
import { LanguageTranslatorMenu } from "@/components/shared/language-translator-menu";
import { findCityCoordinates, resolveLocationSelectionDetails } from "@/lib/utils/geo-location";
import { extractCleanCity } from "@/lib/utils/seo-slug";
import { LocationPermissionBanner } from "@/components/public/location-permission-modal";
import { parseSearchIntent } from "@/lib/utils/search-intent";

type PublicNavbarProps = {
  brand?: PublicNavbarBrand;
  showInstitutesLink?: boolean;
  institutionNavItems?: PublicInstitutionNavItem[];
  configuredInstitutionId?: number | null;
  isBusinessMode?: boolean;
};

const CATEGORY_ITEMS: { key: CategoryKey; label: string; href: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "courses", label: "Courses", href: "/courses", icon: BookOpen },
  { key: "products", label: "Product", href: "/products", icon: ShoppingCart },
  { key: "teachers", label: "Staff", href: "/professionals", icon: UserCheck },
  { key: "gallery", label: "Gallery", href: "/gallery", icon: ImageIcon },
  { key: "jobs", label: "Jobs", href: "/jobs", icon: Briefcase },
  { key: "blogs", label: "Blog", href: "/blogs", icon: FileText },
  { key: "contact", label: "Contact Us", href: "/contact", icon: PhoneCall },
  { key: "services", label: "Services", href: "/services", icon: Layers },
];

function getInitials(name?: string | null) {
  if (!name || !name.trim()) return "EA";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

export function PublicNavbar({
  brand = {
    name: "EduBird",
    logoUrl: "/icons/edubird.webp",
    isInstitution: false,
  },
  showInstitutesLink,
  institutionNavItems,
  configuredInstitutionId,
  isBusinessMode: isBusinessModeProp,
}: PublicNavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, clearAuth } = useAuthStore();
  const { activeInstitution, activeInstitutionId } = useActiveInstitution();
  const { isCategoryVisible, isInstitutionalAdmin, activeInstitutionName } = useCategoryAvailability();
  const { getTotalCount, toggleCart } = useCartStore();

  const [landingViewMode, setLandingViewMode] = useState<"platform" | "institution">("platform");
  const [institutionInfo, setInstitutionInfo] = useState<any>(null);
  const [switchAccountOpen, setSwitchAccountOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const isBusinessMode =
    isBusinessModeProp ??
    process.env.NEXT_PUBLIC_APP_MODE?.trim().toLowerCase() === "business";

  const isPlatformAdmin = Boolean(
    user?.role_codes?.includes("platform_admin") ||
    user?.role_codes?.includes("super_admin") ||
    user?.is_super_admin
  );

  const renderDashboardMenuItem = () => (
    <DropdownMenuItem asChild className="cursor-pointer py-2.5 px-3 rounded-lg">
      <Link href={toRoleRoutePath("/admin", user)} className="flex items-center justify-between w-full">
        <div className="flex items-center gap-2.5">
          <LayoutDashboard className="h-4 w-4 text-gray-700" />
          <span className="text-xs font-semibold text-gray-900">Dashboard</span>
        </div>
        <span className="text-[10px] text-gray-400">Overview & stats</span>
      </Link>
    </DropdownMenuItem>
  );

  const defaultEnvInstId =
    configuredInstitutionId ??
    (process.env.NEXT_PUBLIC_BUSINESS_ID
      ? Number(process.env.NEXT_PUBLIC_BUSINESS_ID)
      : process.env.NEXT_PUBLIC_INSTITUTION_ID
        ? Number(process.env.NEXT_PUBLIC_INSTITUTION_ID)
        : process.env.NEXT_PUBLIC_DEFAULT_INSTITUTION_ID
          ? Number(process.env.NEXT_PUBLIC_DEFAULT_INSTITUTION_ID)
          : null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Fetch institution info dynamically for logged in institution admin or business storefront
  useEffect(() => {
    const instId = defaultEnvInstId || activeInstitutionId || user?.memberships?.[0]?.institution_id;
    if (instId) {
      const paramKey = isBusinessMode ? "businessId" : "institutionId";
      fetch(`/api/public/institution/info?${paramKey}=${instId}`)
        .then((res) => res.json())
        .then((json) => {
          if (json.data) {
            setInstitutionInfo(json.data);
          }
        })
        .catch(() => undefined);
    } else {
      setInstitutionInfo(null);
    }
  }, [activeInstitutionId, user, defaultEnvInstId, isBusinessMode]);

  const activeUrlParam = searchParams?.get("view") || searchParams?.get("mode") || searchParams?.get("portal");
  const activeInstParamId = searchParams?.get("institution_id") || searchParams?.get("institute_id") || searchParams?.get("inst_id") || searchParams?.get("institution");
  const effectiveNavInstId = activeInstParamId ? Number(activeInstParamId) : defaultEnvInstId;

  // SSR & initial client render must strictly align with brand.isInstitution to prevent hydration mismatch
  const isInstitutionView = mounted
    ? (activeUrlParam !== "platform" && Boolean(effectiveNavInstId))
    : Boolean(brand?.isInstitution);

  const institutionDisplayName =
    institutionInfo?.name ||
    (brand?.isInstitution ? brand.name : "Institution");

  // Platform marketplace: filtered dynamically by isCategoryVisible (jobs & blogs moved to footer)
  const PLATFORM_MARKETPLACE_KEYS: CategoryKey[] = [
    "courses",
    "products",
    "teachers",
    "gallery",
    "contact",
    "services",
  ];
  const platformCategoryItems = CATEGORY_ITEMS.filter((item) =>
    PLATFORM_MARKETPLACE_KEYS.includes(item.key) &&
    item.key !== "jobs" &&
    item.key !== "blogs" &&
    (item.key === "services" ? (mounted && isCategoryVisible("services")) : (!mounted || isCategoryVisible(item.key)))
  );

  // Institution edition menu: items filtered dynamically by isCategoryVisible (jobs & blogs moved to footer)
  const institutionCategoryItems = CATEGORY_ITEMS.filter(
    (item) =>
      item.key !== "institutes" &&
      item.key !== "hostels" &&
      item.key !== "libraries" &&
      item.key !== "services" &&
      item.key !== "jobs" &&
      item.key !== "blogs" &&
      (!mounted || isCategoryVisible(item.key))
  );
  const effectiveInstitutionItems = institutionCategoryItems;
  const {
    location,
    isDetected,
    isDetecting,
    setLocation,
    requestLocation,
    availableLocations,
  } = useUserLocation();
  const { activeMode, intentConfig, setActiveIntent, clearActiveIntent } = useActiveIntent();

  const [navLocationQuery, setNavLocationQuery] = useState("");
  const [navLocationSuggestions, setNavLocationSuggestions] = useState<any[]>([]);
  const [navIsLoadingLocations, setNavIsLoadingLocations] = useState(false);

  useEffect(() => {
    const trimmed = navLocationQuery.trim();
    if (trimmed.length < 2) {
      setNavLocationSuggestions([]);
      setNavIsLoadingLocations(false);
      return;
    }
    const timer = setTimeout(async () => {
      setNavIsLoadingLocations(true);
      try {
        const res = await fetch(`/api/public/places/autocomplete?input=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        if (data?.predictions && Array.isArray(data.predictions)) {
          setNavLocationSuggestions(data.predictions);
        } else {
          setNavLocationSuggestions([]);
        }
      } catch {
        setNavLocationSuggestions([]);
      } finally {
        setNavIsLoadingLocations(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [navLocationQuery]);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState("Courses");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authDialogTab, setAuthDialogTab] = useState<"signin" | "signup">("signin");

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;
    const intent = parseSearchIntent(query);
    const finalParam = intent.cleanQuery ? encodeURIComponent(intent.cleanQuery) : encodeURIComponent(query);
    const separator = intent.targetRoute.includes("?") ? "&" : "?";
    const cleanCity = extractCleanCity(location);
    const locParam = location && location !== "All Locations" ? `&location=${encodeURIComponent(location)}&city=${encodeURIComponent(cleanCity || location)}` : "";

    const targetUrl = intent.targetRoute.startsWith("/explore")
      ? `${intent.targetRoute}${separator}q=${finalParam}${locParam}`
      : `${intent.targetRoute}${separator}search=${finalParam}${locParam}`;

    router.push(targetUrl);
  };

  const displayName = user?.full_name || "";
  const displaySubtext = user?.is_super_admin
    ? "Platform Admin"
    : user?.memberships?.[0]?.institution_name || user?.primary_role || "Member";
  const initials = getInitials(displayName);

  return (
    <header className="sticky top-0 z-50 w-full bg-white shadow-2xs border-b border-gray-100">
      {/* Top Header Bar */}
      <div className="w-full px-3 sm:px-5 lg:px-6 pt-1 pb-0 flex items-center justify-between gap-2 sm:gap-3 min-h-[60px] sm:min-h-[68px]">
        {/* Left: Brand Logo & Name (Dynamically switches to Institution Brand for Institution Admin) */}
        <Link href="/" className={cn("flex items-center gap-2.5 shrink-0 group", !isInstitutionView && "self-end items-end")}>
          {isInstitutionView ? (
            <>
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0284C7] to-[#0066EE] text-white font-black text-sm shadow-sm overflow-hidden border border-sky-200/50">
                {(institutionInfo?.logo_url || brand?.logoUrl) ? (
                  <Image
                    src={institutionInfo?.logo_url || brand?.logoUrl || ""}
                    alt={institutionDisplayName}
                    fill
                    unoptimized
                    sizes="36px"
                    className="object-cover"
                  />
                ) : (
                  <School className="h-5 w-5 text-white" />
                )}
              </div>
              <div className="flex flex-col min-w-0 max-w-[130px] sm:max-w-[190px] md:max-w-[230px] leading-tight">
                <span className="text-xs sm:text-sm font-bold text-slate-900 tracking-tight truncate group-hover:text-[#0066EE] transition-colors">
                  {institutionDisplayName}
                </span>
                <span className="text-[9px] font-semibold text-[#0066EE] uppercase tracking-wider truncate">
                  {Boolean(process.env.NEXT_PUBLIC_BUSINESS_ID || process.env.NEXT_PUBLIC_APP_MODE === "business") ? "Official Portal" : "Campus Portal"}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="relative flex h-14 sm:h-16 w-auto shrink-0 items-end self-end -mb-0.5">
                <Image
                  src="/images/143panda-icon.png"
                  alt="143Panda"
                  width={120}
                  height={64}
                  priority
                  className="h-14 sm:h-16 w-auto object-contain object-bottom hover:translate-y-0.5 transition-transform"
                />
              </div>
            </>
          )}
        </Link>

        {/* Center: Category Navigation Menu in Top Header (Responsive for desktop & tablet) */}
        {isInstitutionView ? (
          <div className="hidden md:flex flex-1 items-center justify-start lg:justify-center mx-2 py-1 overflow-hidden">
            <div className="flex items-center gap-1 sm:gap-1.5 flex-nowrap">
              {/* 1. About Us Direct Link (Unified single page) */}
              <Link
                href="/about"
                className={cn(
                  "flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg whitespace-nowrap text-xs font-semibold transition-all duration-200 cursor-pointer select-none shrink-0",
                  pathname.startsWith("/about")
                    ? "bg-[#EFF6FF] text-[#0052CC] font-bold shadow-2xs border border-sky-200/70"
                    : "text-slate-700 hover:text-[#0066EE] hover:bg-sky-50"
                )}
              >
                <Info className="h-3.5 w-3.5 shrink-0 text-[#0066EE]" />
                <span>About Us</span>
              </Link>

              {/* Primary visible items for institution view */}
              {effectiveInstitutionItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.label || pathname === item.href;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setActiveTab(item.label)}
                    className={cn(
                      "flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg whitespace-nowrap text-xs font-semibold transition-all duration-200 cursor-pointer select-none shrink-0",
                      isActive
                        ? "bg-[#EFF6FF] text-[#0052CC] font-bold shadow-2xs border border-sky-200/70"
                        : "text-slate-700 hover:text-[#0066EE] hover:bg-sky-50"
                    )}
                  >
                    <Icon className={cn("h-3.5 w-3.5 shrink-0", isActive ? "text-[#0052CC]" : "text-[#0066EE]")} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="hidden md:flex flex-1 items-center justify-start lg:justify-center mx-2 py-1 overflow-hidden">
            <div className="flex items-center gap-1 sm:gap-1.5 flex-nowrap">
              {/* Show all platform category items directly */}
              {platformCategoryItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.label || pathname === item.href;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setActiveTab(item.label)}
                    className={cn(
                      "flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg whitespace-nowrap text-xs font-semibold transition-all duration-200 cursor-pointer select-none shrink-0",
                      isActive
                        ? "bg-[#EFF6FF] text-[#0052CC] font-bold shadow-2xs border border-sky-200/70"
                        : "text-slate-700 hover:text-[#0066EE] hover:bg-sky-50"
                    )}
                  >
                    <Icon className={cn("h-3.5 w-3.5 shrink-0", isActive ? "text-[#0052CC]" : "text-[#0066EE]")} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* Right Actions & Dropdowns */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {!isInstitutionView && (
            <div className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
              {intentConfig && (
                <button
                  type="button"
                  onClick={async () => {
                    await clearActiveIntent();
                    if (typeof window !== "undefined") {
                      window.dispatchEvent(new CustomEvent("143panda-open-intent-selector"));
                    }
                    if (pathname !== "/") {
                      router.push("/#intent-marketplace-hub");
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#0052CC] text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                  title="Change active browsing mode"
                >
                  <span>{intentConfig.shortLabel}</span>
                  <RefreshCw className="size-3 text-[#0066EE]" />
                  <span>Change Mode</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== "undefined") {
                    window.dispatchEvent(new CustomEvent("143panda-open-active-filter"));
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white hover:bg-sky-50 border border-slate-200 text-slate-700 hover:text-[#0066EE] text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                title="Filter active mode"
              >
                <SlidersHorizontal className="size-3 text-[#0066EE]" />
                <span>Filter</span>
              </button>
            </div>
          )}
          <LanguageTranslatorMenu compactOnMobile />
          {/* Location Dropdown (Hidden on Institution Website) */}
          {!isInstitutionView && (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-1.5 px-2 sm:px-2.5 h-8 sm:h-9 rounded-xl border border-gray-200 bg-white text-gray-800 hover:bg-gray-50 shadow-2xs transition-colors outline-none cursor-pointer shrink-0"
                  title={`Location: ${location}`}
                  aria-label="Select Location"
                >
                  <MapPin className="h-4 w-4 text-[#0066EE] shrink-0" />
                  <span className="hidden sm:inline text-xs font-bold max-w-[100px] truncate text-gray-800">
                    {location}
                  </span>
                  {isDetected && (
                    <span className="flex h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white shrink-0" title="Live location active" />
                  )}
                  <ChevronDown className="h-3 w-3 text-gray-400 shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 p-1.5 space-y-1">
                <div className="px-2 py-1.5 bg-sky-50/80 rounded-lg mb-1 flex items-center justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0052CC]">
                      Active Region
                    </span>
                    <span className="text-xs font-bold text-gray-900 truncate">
                      {location}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isDetected && (
                      <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full">
                        Auto GPS
                      </span>
                    )}
                    {location !== "All Locations" && (
                      <button
                        type="button"
                        onClick={() => setLocation("All Locations", false)}
                        className="text-[10px] font-bold text-rose-600 hover:text-rose-800 underline cursor-pointer"
                      >
                        All
                      </button>
                    )}
                  </div>
                </div>

                {/* Auto-detect button */}
                <DropdownMenuItem
                  onClick={() => requestLocation(false)}
                  disabled={isDetecting}
                  className="cursor-pointer py-2 px-2.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 font-bold text-xs border border-rose-100 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    {isDetecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-600" />
                    ) : (
                      <Navigation className="h-3.5 w-3.5 text-rose-600" />
                    )}
                    <span>{isDetecting ? "Detecting GPS..." : "Detect Live Location"}</span>
                  </div>
                </DropdownMenuItem>

                <DropdownMenuSeparator className="my-1" />

                {/* Google Location Autocomplete Search */}
                <div className="px-1 py-1" onClick={(e) => e.stopPropagation()}>
                  <div className="relative flex items-center">
                    <Search className="absolute left-2.5 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Search city, area (Google)..."
                      value={navLocationQuery}
                      onChange={(e) => setNavLocationQuery(e.target.value)}
                      className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:border-rose-500 font-medium"
                    />
                    {navIsLoadingLocations && (
                      <Loader2 className="absolute right-2 h-3 w-3 animate-spin text-rose-600 pointer-events-none" />
                    )}
                  </div>
                </div>

                {navLocationSuggestions.length > 0 && (
                  <div className="max-h-48 overflow-y-auto space-y-0.5 border-b border-gray-100 pb-1">
                    <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider px-2 py-0.5 flex items-center justify-between">
                      <span>Google Suggestions</span>
                      <span className="text-rose-600">Google Places</span>
                    </div>
                    {navLocationSuggestions.map((item) => (
                      <DropdownMenuItem
                        key={item.id || item.place_id}
                        onClick={async () => {
                          const quickFallback = item.name || (item.description ? item.description.split(",")[0].trim() : "");
                          setNavLocationQuery("");
                          setNavLocationSuggestions([]);
                          const resolved = await resolveLocationSelectionDetails(item);
                          const chosenLabel = resolved.label || quickFallback;
                          setLocation(chosenLabel, false, resolved.countryCode, resolved.coords);
                        }}
                        className="cursor-pointer text-xs py-1.5 px-2 rounded-lg flex items-start gap-1.5"
                      >
                        <MapPin className="h-3 w-3 text-rose-500 shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-gray-800 truncate">{item.name}</div>
                          <div className="text-[10px] text-gray-400 truncate">{item.secondary_text || item.description}</div>
                        </div>
                      </DropdownMenuItem>
                    ))}
                  </div>
                )}

                <DropdownMenuLabel className="text-[10px] font-bold text-gray-400 uppercase tracking-wider px-2 py-1">
                  Choose City
                </DropdownMenuLabel>

                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  {availableLocations.map((loc) => (
                    <DropdownMenuItem
                      key={loc}
                      onClick={async () => {
                        if (loc === "All Locations" || loc === "Online") {
                          setLocation(loc, false, null, null);
                          return;
                        }
                        const known = findCityCoordinates(loc);
                        if (known) {
                          setLocation(loc, false, "IN", { lat: known.lat, lng: known.lng });
                          return;
                        }
                        const resolved = await resolveLocationSelectionDetails({ name: loc });
                        setLocation(resolved.label || loc, false, resolved.countryCode, resolved.coords);
                      }}
                      className={cn(
                        "cursor-pointer text-xs py-1.5 px-2.5 rounded-lg font-medium",
                        location === loc && "font-bold text-rose-700 bg-rose-50"
                      )}
                    >
                      <span>{loc}</span>
                    </DropdownMenuItem>
                  ))}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Chat Icon Button */}
          {mounted && isAuthenticated && user && isWorkChatAllowed(user, pathname) ? (
            <WorkChatCenter
              className="relative inline-flex items-center justify-center p-1.5 sm:p-2 rounded-full hover:bg-gray-100 text-gray-700 transition-colors cursor-pointer shrink-0"
              iconClassName="h-4 w-4 sm:h-5 sm:w-5 text-gray-700"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                toast.info("Please sign in to open Work Chat");
                setAuthDialogTab("signin");
                setAuthDialogOpen(true);
              }}
              className="relative inline-flex items-center justify-center p-1.5 sm:p-2 rounded-full hover:bg-gray-100 text-gray-700 transition-colors cursor-pointer shrink-0"
              aria-label="Chat"
              title="Sign in to open Chat"
            >
              <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5 text-gray-700" />
            </button>
          )}

          {/* Shopping Cart Button */}
          <button
            type="button"
            onClick={toggleCart}
            className="relative p-1.5 sm:p-2 rounded-full hover:bg-gray-100 text-gray-700 transition-colors cursor-pointer shrink-0"
            aria-label="Shopping Cart"
            title="View Shopping Cart"
          >
            <ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5 text-gray-700" />
            {mounted && getTotalCount() > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-2xs animate-in zoom-in">
                {getTotalCount()}
              </span>
            )}
          </button>

          {/* Logged In User Profile Pill & Notifications vs Sign In Button */}
          {isAuthenticated && user ? (
            <div className="flex items-center gap-1 shrink-0">
              <Link
                href={toRoleRoutePath("/admin", user)}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-gray-700 hover:text-primary hover:bg-gray-100 transition-colors shrink-0"
              >
                <LayoutDashboard className="h-3.5 w-3.5 text-primary" />
                <span>Dashboard</span>
              </Link>
              <AdminNotificationCenter />
              <AdminUserProfileMenu />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthDialogTab("signin");
                setAuthDialogOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-bold rounded-xl bg-[#0066EE] text-white hover:bg-[#0052CC] shadow-2xs transition-colors cursor-pointer shrink-0"
            >
              <User className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
          )}

          {/* Mobile Menu Hamburger Toggle Button */}
          <button
            type="button"
            className="flex md:hidden p-1.5 sm:p-2 text-gray-700 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer shrink-0"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle Navigation Menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5 text-gray-900" /> : <Menu className="h-5 w-5 text-gray-900" />}
          </button>
        </div>
      </div>

      {/* Mobile Slide-Down / Full Responsive Menu Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-gray-200 bg-white/95 backdrop-blur-md px-4 py-4 space-y-4 shadow-lg animate-in slide-in-from-top-2 duration-200 max-h-[85vh] overflow-y-auto">
          {/* Quick Search */}
          <form onSubmit={(e) => { handleSearchSubmit(e); setMobileMenuOpen(false); }} className="relative w-full">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder={isInstitutionView ? `Search ${institutionDisplayName}...` : "Search courses, institutes, teachers..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-[#0066EE] outline-none transition-all"
            />
          </form>

          {/* Institution Menu with Expandable About Us */}
          {isInstitutionView ? (
            <div className="space-y-1">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider px-2 pt-1 pb-1">
                Campus Navigation
              </p>

              {/* About Us Direct Link */}
              <Link
                href="/about"
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  "flex items-center gap-2 p-2.5 rounded-xl text-xs font-semibold transition-all",
                  pathname.startsWith("/about")
                    ? "bg-sky-50 text-[#0052CC] font-bold border border-sky-200"
                    : "text-slate-800 hover:bg-slate-100"
                )}
              >
                <Info className="h-4 w-4 text-[#0066EE]" />
                <span>About Us</span>
              </Link>

              {/* Institution Active Categories */}
              <div className="grid grid-cols-2 gap-1 pt-2">
                {effectiveInstitutionItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={() => { setActiveTab(item.label); setMobileMenuOpen(false); }}
                      className={cn(
                        "flex items-center gap-2 p-2 rounded-xl text-xs font-semibold transition-all",
                        isActive
                          ? "bg-sky-50 text-[#0052CC] font-bold border border-sky-200"
                          : "text-slate-800 hover:bg-slate-100"
                      )}
                    >
                      <Icon className={cn("h-4 w-4", isActive ? "text-[#0052CC]" : "text-[#0066EE]")} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="px-1">
                <p className="text-xs font-black text-slate-900">What are you looking for today?</p>
                <p className="text-[11px] text-slate-500">Choose one option to get started.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {INTENT_MODES.map((m) => {
                  const INTENT_ICON_MAP: Record<IntentIconName, React.ComponentType<{ className?: string }>> = {
                    ShoppingBag,
                    Wrench,
                    GraduationCap,
                    Briefcase,
                    Home,
                    Car,
                    Wallet,
                    UtensilsCrossed,
                    BedDouble,
                    CalendarDays,
                    MapPin,
                    Users,
                  };
                  const IconComp = INTENT_ICON_MAP[m.iconName] || ShoppingBag;
                  const isSelected = activeMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={async () => {
                        await setActiveIntent({
                          active_mode: m.id,
                          selected_category_id: null,
                          selected_subcategory_id: null,
                          selected_category_name: null,
                          selected_category_slug: null,
                          selected_subcategory_name: null,
                          selected_subcategory_slug: null,
                        });
                        setMobileMenuOpen(false);
                        if (typeof window !== "undefined") {
                          sessionStorage.setItem("143panda_intent_stage", "2");
                          window.dispatchEvent(new CustomEvent("143panda-open-intent-stage2", { detail: { mode: m.id } }));
                        }
                        if (pathname !== "/") {
                          router.push("/#intent-marketplace-hub");
                        } else {
                          const el = document.getElementById("intent-marketplace-hub");
                          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                      className={cn(
                        "relative flex flex-col items-center text-center p-3 rounded-2xl border transition-all cursor-pointer",
                        isSelected
                          ? "border-[#0066EE] bg-sky-50/80 ring-2 ring-[#0066EE]/20 shadow-xs"
                          : "border-slate-200/80 bg-white hover:border-sky-300 hover:bg-slate-50/70"
                      )}
                    >
                      {isSelected && (
                        <span className="absolute top-2 right-2 size-4 rounded-full bg-[#0066EE] text-white flex items-center justify-center">
                          <Check className="size-2.5" />
                        </span>
                      )}
                      <div className={cn("size-9 rounded-xl flex items-center justify-center mb-1.5", m.iconBg, m.iconColor)}>
                        <IconComp className="size-4" />
                      </div>
                      <span className="text-[11px] font-extrabold text-slate-900 leading-tight">{m.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mobile User Quick Links */}
          {isAuthenticated && user && (
            <div className="pt-2 border-t border-gray-100 space-y-1">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider px-2">
                Account & Admin
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <Link
                  href={toRoleRoutePath("/admin", user)}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 p-2 rounded-xl bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-800"
                >
                  <LayoutDashboard className="h-4 w-4 text-gray-700" />
                  <span>Dashboard</span>
                </Link>
                <Link
                  href={toRoleRoutePath("/admin/account", user)}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 p-2 rounded-xl bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-800"
                >
                  <User className="h-4 w-4 text-gray-700" />
                  <span>Profile</span>
                </Link>
                <Link
                  href={toRoleRoutePath("/admin/company", user)}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 p-2 rounded-xl bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-800"
                >
                  <Settings className="h-4 w-4 text-gray-700" />
                  <span>Company & Legal</span>
                </Link>
                <Link
                  href="/faqs"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 p-2 rounded-xl bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-800"
                >
                  <HelpCircle className="h-4 w-4 text-gray-700" />
                  <span>Help & FAQs</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Auth Modal Dialog for Sign In & Sign Up */}
      <AuthModalDialog
        open={authDialogOpen}
        onOpenChange={setAuthDialogOpen}
        defaultTab={authDialogTab}
        institutionId={brand.isInstitution ? (activeInstitutionId || 1) : undefined}
      />

      {/* Multi-Role Account Switcher Dialog */}
      {!isBusinessMode && (
        <AccountSwitcherDialog
          open={switchAccountOpen}
          onOpenChange={setSwitchAccountOpen}
        />
      )}

      {/* Live Location Permission Prompt Banner */}
      {!isInstitutionView && <LocationPermissionBanner />}

      {/* Shopping Cart Drawer */}
      <CartDrawer />
    </header>
  );
}
