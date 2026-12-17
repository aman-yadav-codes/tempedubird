"use client";

import { useEffect, useState, useCallback, useMemo, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useUserLocation } from "@/hooks/use-user-location";
import { useActiveIntent } from "@/hooks/use-active-intent";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ChevronDown,
  ChevronRight,
  Search,
  MapPin,
  Building2,
  Briefcase,
  Package,
  Layers,
  Phone,
  MessageCircle,
  Mail,
  Globe,
  Navigation,
  Heart,
  Star,
  ShieldCheck,
  AlertTriangle,
  Send,
  Loader2,
  Sparkles,
  Filter,
  ArrowUpDown,
  Tag,
  FolderTree,
  Folder,
  BookOpen,
  SlidersHorizontal,
  CheckCircle2,
  Users,
  LayoutGrid,
  List,
  ArrowRight,
  X,
  ExternalLink,
  Calendar,
  Clock,
  IndianRupee,
  DollarSign,
  LocateFixed,
  ShoppingCart,
  Plus,
  Minus,
  Car,
  Home,
  BedDouble,
  UtensilsCrossed,
  RefreshCw,
} from "lucide-react";
import { useAuthStore, useCartStore, checkAuthOrPrompt, checkBuyerActionAllowed } from "@/store";
import { isPlatformAdminRestrictedUser } from "@/lib/auth/store-ownership";
import { FavoriteHeartButton } from "@/components/shared/favorite-heart-button";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { toast } from "sonner";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { buildBusinessSeoUrl, buildProfessionalSeoUrl, buildCourseSeoUrl, buildJobSeoUrl, buildDiscoverySeoUrl, slugify, extractCleanCity, formatCategorySlug, inferListingTypeFromCategorySlug } from "@/lib/utils/seo-slug";
import { getCatalogCountryMeta } from "@/lib/config/country-config";
import {
  readStoredUserCoords,
  writeStoredUserCoords,
  findCityCoordinates,
  resolveLocationSelectionDetails,
  type GeoCoords,
} from "@/lib/utils/geo-location";
import { OrderCheckoutDialog, CheckoutItem } from "@/components/checkout/order-checkout-dialog";
import { CartDrawer } from "@/components/checkout/cart-drawer";
import { CartFloatingButton } from "@/components/checkout/cart-floating-button";
import { ServiceBookingDialog, BookingServiceItem } from "@/components/checkout/service-booking-dialog";
import { CompactProductCard } from "@/components/shared/compact-product-card";
import { CompactServiceCard } from "@/components/shared/compact-service-card";
import { ListingQuickActions } from "@/components/public/listing-quick-actions";
import { PortalBannerAd, type AdListingSection } from "@/components/public/portal-banner-ad";
import { SeoDiscoveryLinks } from "@/components/public/seo-discovery-links";
import { RelatedListingBlogsSection } from "@/components/public/related-listing-blogs-section";
import { formatCombinedAddress } from "@/lib/utils/format-address";
import {
  isListingTypeAllowedForBusinessCategory,
  resolveValidListingType,
  getRequiredBusinessCategorySlug,
  filterBusinessCategoriesForListingType,
} from "@/lib/catalog/listing-types";

interface DiscoveryItem {
  id: number;
  resultType: "business" | "professional" | "product" | "service" | "course" | "job" | "property" | "vehicle" | "event" | "dish" | "room" | "financial";
  name: string;
  title?: string;
  brand?: string | null;
  brand_name?: string | null;
  price?: number | string | null;
  rating?: number | null;
  slug?: string;
  business_type?: string;
  profession_type?: string;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  website?: string | null;
  city?: string | null;
  state?: string | null;
  locality?: string | null;
  address?: string | null;
  postal_code?: string | null;
  country_code?: string;
  about?: string | null;
  description?: string | null;
  established_year?: number | null;
  experience_years?: number | null;
  logo_url?: string | null;
  avatar_url?: string | null;
  default_image_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  is_verified?: boolean;
  verified_at?: string | null;
  is_featured?: boolean;
  category_name?: string | null;
  avg_rating?: number;
  review_count?: number;
  suggested_price_inr?: number | null;
  suggested_price_usd?: number | null;
  pricing_model?: string | null;
  duration_minutes?: number | null;
  seller_info?: any;
  provider_info?: any;
  // Course specific
  code?: string;
  duration_value?: number;
  duration_unit?: string;
  university_name?: string;
  seats_available?: number;
  authority_type?: string;
  thumbnail_url?: string;
  // Job specific
  department?: string;
  employment_type?: string;
  experience_level?: string;
  work_mode?: string;
  location?: string;
  salary_range?: string;
  openings_count?: number;
  company_name?: string;
  company_logo?: string;
  // Property specific
  bedrooms?: number | null;
  bathrooms?: number | null;
  built_up_area?: number | string | null;
  area_unit?: string | null;
  rental_amount?: number | null;
  availability_status?: string | null;
  // Vehicle specific
  manufacturing_year?: number | null;
  color?: string | null;
  mileage?: string | null;
  kilometers_driven?: number | null;
  registration_number?: string | null;
  // Event specific
  venue_name?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  is_free?: boolean | null;
  organizer_name?: string | null;
  business_name?: string | null;
  business_slug?: string | null;
  business_id?: number | string | null;
  institution_id?: number | string | null;
  institution_profile_id?: number | string | null;
  institution_slug?: string | null;
  institution_name?: string | null;
  image_url?: string | null;
  fee?: number | string | null;
  annual_fee?: number | string | null;
  sale_price?: number | string | null;
  discounted_price?: number | string | null;
  [key: string]: any;
}

export const BUSINESS_CATEGORY_VERTICALS: Record<string, Array<{ type: string; label: string }>> = {
  "retail-and-shopping": [
    { type: "business", label: "Businesses" },
    { type: "product", label: "Products" },
    { type: "service", label: "Services" },
    { type: "event", label: "Events" },
    { type: "professional", label: "Professionals" },
    { type: "job", label: "Jobs" },
  ],
  "real-estate": [
    { type: "property", label: "Property" },
    { type: "business", label: "Businesses" },
    { type: "service", label: "Services" },
    { type: "professional", label: "Professionals" },
    { type: "job", label: "Jobs" },
  ],
  "construction": [
    { type: "business", label: "Businesses" },
    { type: "service", label: "Services" },
    { type: "product", label: "Products" },
    { type: "professional", label: "Professionals" },
    { type: "job", label: "Jobs" },
  ],
  "automotive": [
    { type: "vehicle", label: "Vehicle" },
    { type: "business", label: "Businesses" },
    { type: "product", label: "Products" },
    { type: "service", label: "Services" },
    { type: "professional", label: "Professionals" },
    { type: "event", label: "Events" },
    { type: "job", label: "Jobs" },
  ],
  "transport": [
    { type: "business", label: "Businesses" },
    { type: "vehicle", label: "Vehicle" },
    { type: "service", label: "Services" },
    { type: "job", label: "Jobs" },
  ],
  "hospitality": [
    { type: "room", label: "Rooms" },
    { type: "business", label: "Businesses" },
    { type: "service", label: "Services" },
    { type: "professional", label: "Professionals" },
    { type: "job", label: "Jobs" },
  ],
  "events": [
    { type: "event", label: "Events" },
    { type: "business", label: "Businesses" },
    { type: "service", label: "Services" },
    { type: "product", label: "Products" },
    { type: "professional", label: "Professionals" },
    { type: "job", label: "Jobs" },
  ],
  "places-to-visit": [
    { type: "places", label: "Places to Visit" },
    { type: "business", label: "Businesses" },
    { type: "event", label: "Events" },
    { type: "service", label: "Services" },
  ],
  "financial-services": [
    { type: "business", label: "Businesses" },
    { type: "financial", label: "Finance" },
    { type: "service", label: "Services" },
    { type: "professional", label: "Professionals" },
    { type: "job", label: "Jobs" },
  ],
  "real-estate-and-construction": [
    { type: "property", label: "Property" },
    { type: "business", label: "Businesses" },
    { type: "product", label: "Products" },
    { type: "professional", label: "Professionals" },
    { type: "course", label: "Courses" },
    { type: "event", label: "Events" },
    { type: "job", label: "Jobs" },
  ],
  "automotive-and-transport": [
    { type: "vehicle", label: "Vehicle" },
    { type: "business", label: "Businesses" },
    { type: "product", label: "Products" },
    { type: "service", label: "Services" },
    { type: "professional", label: "Professionals" },
    { type: "event", label: "Events" },
    { type: "job", label: "Jobs" },
  ],
  "education-and-coaching": [
    { type: "business", label: "Businesses" },
    { type: "course", label: "Courses" },
    { type: "professional", label: "Professionals" },
    { type: "event", label: "Events" },
    { type: "product", label: "Products" },
    { type: "job", label: "Jobs" },
  ],
  "hospitality-and-events": [
    { type: "room", label: "Rooms" },
    { type: "business", label: "Businesses" },
    { type: "event", label: "Events" },
    { type: "service", label: "Services" },
    { type: "professional", label: "Professionals" },
    { type: "course", label: "Courses" },
    { type: "job", label: "Jobs" },
  ],
  "healthcare-and-medical": [
    { type: "business", label: "Businesses" },
    { type: "professional", label: "Professionals" },
    { type: "product", label: "Products" },
    { type: "service", label: "Services" },
    { type: "event", label: "Events" },
    { type: "course", label: "Courses" },
    { type: "job", label: "Jobs" },
  ],
  "it-and-digital-agencies": [
    { type: "business", label: "Businesses" },
    { type: "service", label: "Services" },
    { type: "product", label: "Products" },
    { type: "course", label: "Courses" },
    { type: "professional", label: "Professionals" },
    { type: "event", label: "Events" },
    { type: "job", label: "Jobs" },
  ],
  "professional-and-financial-services": [
    { type: "business", label: "Businesses" },
    { type: "financial", label: "Finance" },
    { type: "service", label: "Services" },
    { type: "professional", label: "Professionals" },
    { type: "course", label: "Courses" },
    { type: "product", label: "Products" },
    { type: "event", label: "Events" },
    { type: "job", label: "Jobs" },
  ],
  "food-dining-and-cafes": [
    { type: "dish", label: "Dishes" },
    { type: "business", label: "Businesses" },
    { type: "product", label: "Products" },
    { type: "service", label: "Services" },
    { type: "event", label: "Events" },
    { type: "professional", label: "Professionals" },
    { type: "course", label: "Courses" },
    { type: "job", label: "Jobs" },
  ],
  "home-services-and-maintenance": [
    { type: "business", label: "Businesses" },
    { type: "service", label: "Services" },
    { type: "product", label: "Products" },
    { type: "professional", label: "Professionals" },
    { type: "course", label: "Courses" },
    { type: "event", label: "Events" },
    { type: "job", label: "Jobs" },
  ],
  "fitness-and-sports": [
    { type: "business", label: "Businesses" },
    { type: "course", label: "Courses" },
    { type: "product", label: "Products" },
    { type: "service", label: "Services" },
    { type: "professional", label: "Professionals" },
    { type: "event", label: "Events" },
    { type: "job", label: "Jobs" },
  ],
  "salons-and-personal-care": [
    { type: "business", label: "Businesses" },
    { type: "service", label: "Services" },
    { type: "product", label: "Products" },
    { type: "professional", label: "Professionals" },
    { type: "course", label: "Courses" },
    { type: "event", label: "Events" },
    { type: "job", label: "Jobs" },
  ],
};

export const DEFAULT_ALL_VERTICALS = [
  { type: "business", label: "Businesses" },
  { type: "product", label: "Products" },
  { type: "service", label: "Services" },
  { type: "professional", label: "Professionals" },
  { type: "course", label: "Courses" },
  { type: "job", label: "Jobs" },
  { type: "property", label: "Property" },
  { type: "vehicle", label: "Vehicle" },
  { type: "financial", label: "Finance" },
  { type: "dish", label: "Dishes" },
  { type: "room", label: "Rooms" },
  { type: "event", label: "Events" },
  { type: "places", label: "Places to Visit" },
];

export const VERTICAL_DEFAULT_BUSINESS_CATEGORY: Record<string, string> = {
  vehicle: "automotive",
  property: "real-estate",
  event: "events",
  dish: "food-dining-and-cafes",
  room: "hospitality",
  places: "places-to-visit",
  place: "places-to-visit",
  financial: "financial-services",
};

export interface CustomerExplorePageProps {
  initialType?: string;
  initialCategory?: string;
  initialCategoryName?: string;
  initialSubcategory?: string;
  initialCity?: string;
  initialQuery?: string;
}

function CustomerExplorePageContent({
  initialType,
  initialCategory,
  initialCategoryName,
  initialSubcategory,
  initialCity,
  initialQuery,
}: CustomerExplorePageProps = {}) {
  const { user, accessToken } = useAuthStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQ = searchParams?.get("q") || searchParams?.get("query") || searchParams?.get("search") || initialQuery || "";
  const rawCatParam = searchParams?.get("category") || searchParams?.get("category_slug") || initialCategory || "";
  const rawSubcatParam = searchParams?.get("subcategory") || searchParams?.get("subcategory_slug") || initialSubcategory || "";
  const isAllCat = rawCatParam.toLowerCase().startsWith("all-") || rawCatParam.toLowerCase() === "all";
  const urlCategoryParam = isAllCat ? "" : rawCatParam;
  const inferredTypeFromCat =
    inferListingTypeFromCategorySlug(rawSubcatParam) ||
    inferListingTypeFromCategorySlug(rawCatParam);
  const rawType = inferredTypeFromCat || (searchParams?.get("type") as any) || initialType || "all";
  const normalizeExploreType = (t?: string | null) => {
    const v = (t || "").toLowerCase().trim();
    if (v === "finance" || v === "financials") return "financial";
    if (v === "properties") return "property";
    if (v === "vehicles") return "vehicle";
    if (v === "events") return "event";
    if (v === "dishes") return "dish";
    if (v === "rooms") return "room";
    if (v === "place" || v === "places-to-visit") return "places";
    return v || "all";
  };
  const normalizedRawType = normalizeExploreType(rawType);
  const urlType = ["all", "business", "service", "product", "professional", "course", "job", "property", "vehicle", "event", "dish", "room", "financial", "places"].includes(normalizedRawType) ? normalizedRawType : "all";
  const urlCountry = searchParams?.get("country") || "";
  const urlCity = searchParams?.get("city") || searchParams?.get("location") || initialCity || "";
  const urlSubcategoryParam = rawSubcatParam;
  const urlCategory = isAllCat ? null : (searchParams?.get("categoryId") ? Number(searchParams.get("categoryId")) : null);
  const urlCategoryName = isAllCat ? "" : (searchParams?.get("categoryName") || initialCategoryName || formatCategorySlug(urlCategoryParam) || "");

  const urlBiz = searchParams?.get("businessId") || searchParams?.get("business_id");
  const activeBusinessId = urlBiz && /^\d+$/.test(urlBiz.trim()) ? Number(urlBiz.trim()) : null;
  const envBusinessIdNum =
    process.env.NEXT_PUBLIC_BUSINESS_ID && /^\d+$/.test(process.env.NEXT_PUBLIC_BUSINESS_ID.trim())
      ? Number(process.env.NEXT_PUBLIC_BUSINESS_ID.trim())
      : null;
  const isBusinessMode = Boolean(
    activeBusinessId ||
    process.env.NEXT_PUBLIC_APP_MODE === "business" ||
    process.env.NEXT_PUBLIC_APP_MODE === "institution"
  );
  const scopedBusinessId = activeBusinessId || (isBusinessMode ? envBusinessIdNum : null);

  const urlBizCatParam = searchParams?.get("businessCategoryId") || searchParams?.get("business_category_id");
  const urlBizCat = urlBizCatParam && /^\d+$/.test(urlBizCatParam.trim()) ? Number(urlBizCatParam.trim()) : null;

  const { location: userGlobalLocation, coords: globalCoords, setLocation: setGlobalLocation } = useUserLocation();
  const {
    mounted: intentMounted,
    activeIntent,
    activeMode,
    intentConfig,
    clearActiveIntent,
  } = useActiveIntent();
  const isIntentLocked = Boolean(
    intentMounted &&
      activeMode &&
      intentConfig &&
      (!initialType || initialType === intentConfig.discoveryType || urlType === "all")
  );

  const [query, setQuery] = useState(urlQ);
  const [activeType, setActiveType] = useState<"all" | "business" | "service" | "product" | "professional" | "course" | "job" | "property" | "vehicle" | "event" | "dish" | "room" | "financial" | "places" | "place">(urlType as any);
  const adSection: AdListingSection =
    activeType === "all"
      ? "general"
      : activeType === "place"
        ? "places"
        : (activeType as AdListingSection);
  const [country, setCountry] = useState<string>(urlCountry);
  const normalizedUrlCity = urlCity && !["all", "all locations", "worldwide", "india", "united states", "usa", "us", "south africa", "za"].includes(urlCity.trim().toLowerCase()) ? urlCity.trim() : "";
  const [city, setCity] = useState<string>(
    extractCleanCity(urlCity) || normalizedUrlCity || extractCleanCity(userGlobalLocation) || ""
  );
  const urlExactLocParam = searchParams?.get("location") || "";
  const [selectedLocationLabel, setSelectedLocationLabel] = useState<string>(
    (urlExactLocParam && urlExactLocParam.toLowerCase() !== "all locations" ? urlExactLocParam : "") ||
    extractCleanCity(urlCity) ||
    normalizedUrlCity ||
    (userGlobalLocation && userGlobalLocation !== "All Locations" ? userGlobalLocation : "")
  );
  const [locality, setLocality] = useState<string>("");
  const [postalCode, setPostalCode] = useState<string>("");
  const userOverrideCityRef = useRef<string | null>(null);
  const prevUrlRouteCityKeyRef = useRef<string>(`${initialType || ""}|${urlCity}`);
  const [locDropdownOpen, setLocDropdownOpen] = useState<boolean>(false);
  const [locSearchInput, setLocSearchInput] = useState<string>("");
  const [locSuggestions, setLocSuggestions] = useState<Array<{
    id: string;
    place_id?: string;
    name: string;
    description?: string;
    secondary_text?: string;
  }>>([]);
  const [locLoading, setLocLoading] = useState<boolean>(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [detectingLoc, setDetectingLoc] = useState<boolean>(false);
  const locBoxRef = useRef<HTMLDivElement>(null);

  // Cascading Category & Subcategory states
  const [businessCategories, setBusinessCategories] = useState<Array<{ id: number; name: string; slug?: string }>>([]);
  const [selectedBusinessCategoryId, setSelectedBusinessCategoryId] = useState<number | null>(urlBizCat);
  const [categories, setCategories] = useState<Array<{ id: number; name: string; slug?: string; parent_id?: number | null; business_category_id?: number | null }>>([]);
  const [subcategories, setSubcategories] = useState<Array<{ id: number; name: string; slug?: string }>>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(urlCategory);
  const [selectedCategoryName, setSelectedCategoryName] = useState<string>(urlCategoryName);
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>(urlCategoryParam);
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<number | null>(null);
  const [selectedSubcategoryName, setSelectedSubcategoryName] = useState<string>("");
  const [selectedSubcategorySlug, setSelectedSubcategorySlug] = useState<string>(urlSubcategoryParam);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingSubcategories, setLoadingSubcategories] = useState(false);

  // New filters matching FindMy search layout
  const [radius, setRadius] = useState<string>("no_radius");
  const [minRating, setMinRating] = useState<number>(0);
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showAllSidebarCategories, setShowAllSidebarCategories] = useState<boolean>(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.dataset.exploreFilters = "true";
    window.dispatchEvent(new CustomEvent("143panda-explore-mounted"));
    const handleOpenFilter = () => {
      setMobileFiltersOpen(true);
    };
    window.addEventListener("143panda-open-active-filter", handleOpenFilter);
    return () => {
      delete document.body.dataset.exploreFilters;
      window.dispatchEvent(new CustomEvent("143panda-explore-mounted"));
      window.removeEventListener("143panda-open-active-filter", handleOpenFilter);
    };
  }, []);

  // Helper to keep browser URL in sync using ONLY clean structured URLs
  const syncUrlParams = useCallback(
    (overrides?: {
      type?: string;
      city?: string;
      category?: string | null;
      subcategory?: string | null;
      businessCategory?: string | null;
      q?: string;
      brand?: string;
    }) => {
      if (typeof window === "undefined") return;

      const targetType = overrides?.type !== undefined ? overrides.type : activeType;
      const targetCity = overrides?.city !== undefined ? overrides.city : city;
      const targetCat = overrides?.category !== undefined ? overrides.category : (selectedCategorySlug || selectedCategoryName);
      const targetSubcat = overrides?.subcategory !== undefined ? overrides.subcategory : (selectedSubcategorySlug || selectedSubcategoryName);
      const activeBcObj = selectedBusinessCategoryId ? businessCategories.find((b) => b.id === selectedBusinessCategoryId) : null;
      const rawBizCatSlug = isBusinessMode
        ? null
        : overrides?.businessCategory !== undefined
          ? overrides.businessCategory
          : (activeBcObj?.slug || (activeBcObj?.name ? slugify(activeBcObj.name) : null));
      const defBcSlug = VERTICAL_DEFAULT_BUSINESS_CATEGORY[targetType] || "";
      const hasExplicitBizCat = Boolean(
        rawBizCatSlug &&
        (rawBizCatSlug !== defBcSlug || (targetCat && slugify(targetCat) === slugify(rawBizCatSlug))) &&
        (!targetSubcat || (targetCat && slugify(targetCat) === slugify(rawBizCatSlug)) || overrides?.businessCategory !== undefined)
      );
      const resolvedBizCatSlug = hasExplicitBizCat ? rawBizCatSlug : null;
      const targetQ = overrides?.q !== undefined ? overrides.q : query;

      const newBasePath = buildDiscoverySeoUrl({
        type: targetType,
        businessCategory: resolvedBizCatSlug,
        category: isBusinessMode && !targetSubcat ? null : targetCat,
        subcategory: targetSubcat,
        city: targetCity,
      });

      const qParam = targetQ && targetQ.trim()
        ? `${newBasePath.includes("?") ? "&" : "?"}q=${encodeURIComponent(targetQ.trim())}`
        : "";
      const finalUrl = `${newBasePath}${qParam}`;

      if (window.location.pathname + window.location.search !== finalUrl) {
        window.history.replaceState(null, "", finalUrl);
      }
    },
    [activeType, city, selectedCategorySlug, selectedCategoryName, selectedSubcategorySlug, selectedSubcategoryName, selectedBusinessCategoryId, businessCategories, isBusinessMode, query]
  );

  // Sync browser URL on all discovery/listing pages so header location, filter box, heading, and URL always match
  useEffect(() => {
    if (typeof window === "undefined" || isBusinessMode) return;
    if (window.location.pathname === "/") return;

    const effectiveCity =
      userOverrideCityRef.current !== null
        ? userOverrideCityRef.current
        : (city || extractCleanCity(urlCity) || "");

    const currentCat = isBusinessMode && !selectedSubcategorySlug ? "" : (selectedCategorySlug || urlCategoryParam || selectedCategoryName);
    const currentSubcat = selectedSubcategorySlug || urlSubcategoryParam || selectedSubcategoryName;
    const rawBcSlug = isBusinessMode
      ? null
      : (businessCategories.find((b) => b.id === selectedBusinessCategoryId)?.slug || null);
    const defBcSlug = VERTICAL_DEFAULT_BUSINESS_CATEGORY[activeType] || "";
    const keepBcSlug = Boolean(
      rawBcSlug &&
      (rawBcSlug !== defBcSlug || (currentCat && slugify(currentCat) === slugify(rawBcSlug))) &&
      (!currentSubcat || (currentCat && slugify(currentCat) === slugify(rawBcSlug)))
    );

    const canonicalBase = buildDiscoverySeoUrl({
      type: activeType,
      businessCategory: keepBcSlug ? rawBcSlug : null,
      category: currentCat || null,
      subcategory: currentSubcat || null,
      city: effectiveCity,
    });
    const qParam = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
    const canonicalUrl = `${canonicalBase}${qParam}`;
    if (window.location.pathname + window.location.search !== canonicalUrl) {
      window.history.replaceState(null, "", canonicalUrl);
    }
  }, [
    activeType,
    isBusinessMode,
    businessCategories,
    selectedBusinessCategoryId,
    selectedCategorySlug,
    selectedCategoryName,
    selectedSubcategorySlug,
    selectedSubcategoryName,
    urlCategoryParam,
    urlSubcategoryParam,
    city,
    urlCity,
    query,
  ]);

  // Sync state if URL search parameters change
  useEffect(() => {
    let ignore = false;
    if (urlQ) setQuery(urlQ);

    const forcedCatVertical =
      inferListingTypeFromCategorySlug(urlSubcategoryParam) ||
      inferListingTypeFromCategorySlug(urlCategoryParam) ||
      inferredTypeFromCat;
    const effectiveType = forcedCatVertical
      ? forcedCatVertical
      : (urlType && urlType !== "all")
        ? urlType
        : (initialType || urlType || "all");
    const normalizedType = normalizeExploreType(effectiveType);
    if (["all", "business", "service", "product", "professional", "course", "job", "property", "vehicle", "event", "dish", "room", "financial", "places"].includes(normalizedType)) {
      setActiveType(normalizedType as any);
    }

    const reqDefSlug = VERTICAL_DEFAULT_BUSINESS_CATEGORY[normalizedType];
    const matchedReqBc = reqDefSlug && businessCategories.length > 0
      ? businessCategories.find((b) => b.slug === reqDefSlug || b.slug?.includes(reqDefSlug))
      : null;

    const FORCED_VERTICAL_TYPES = new Set(["property", "vehicle", "event", "financial", "dish", "room", "places"]);

    const applyCategoryVerticalType = (rawCatType?: string | null) => {
      if (!rawCatType) return matchedReqBc;
      const catVerticalType = normalizeExploreType(rawCatType);
      if (
        (FORCED_VERTICAL_TYPES.has(catVerticalType) || normalizedType === "all") &&
        ["property", "vehicle", "dish", "room", "financial", "event", "places", "job", "course", "service", "product", "professional"].includes(catVerticalType)
      ) {
        setActiveType(catVerticalType as any);
        const catDefSlug = VERTICAL_DEFAULT_BUSINESS_CATEGORY[catVerticalType];
        if (catDefSlug && businessCategories.length > 0) {
          return businessCategories.find((b) => b.slug === catDefSlug || b.slug?.includes(catDefSlug)) || matchedReqBc;
        }
      }
      return matchedReqBc;
    };

    if (urlCategoryParam) {
      const cleanParamSlug = urlCategoryParam.toLowerCase().trim();
      const inIdx = cleanParamSlug.lastIndexOf("-in-");
      const lookupSlug = inIdx !== -1 ? cleanParamSlug.substring(0, inIdx) : cleanParamSlug;
      const matchedRootBc = businessCategories.length > 0
        ? businessCategories.find(
          (b) =>
            b.slug?.toLowerCase().trim() === cleanParamSlug ||
            b.slug?.toLowerCase().trim() === lookupSlug ||
            slugify(b.name) === cleanParamSlug
        )
        : null;

      if (matchedRootBc) {
        const rootSlug = (matchedRootBc.slug || cleanParamSlug).toLowerCase().trim();
        if (
          normalizedType !== "all" &&
          normalizedType !== "business" &&
          !isListingTypeAllowedForBusinessCategory(normalizedType, rootSlug) &&
          matchedReqBc
        ) {
          // Restricted listing type opened with incompatible business category -> enforce its required business category
          setSelectedBusinessCategoryId(matchedReqBc.id);
          setSelectedCategoryId(matchedReqBc.id);
          setSelectedCategoryName(matchedReqBc.name);
          setSelectedCategorySlug(matchedReqBc.slug || reqDefSlug || "");
        } else {
          setSelectedBusinessCategoryId(matchedRootBc.id);
          setSelectedCategoryId(matchedRootBc.id);
          setSelectedCategoryName(matchedRootBc.name || formatCategorySlug(urlCategoryParam) || urlCategoryParam);
          setSelectedCategorySlug(matchedRootBc.slug || urlCategoryParam);
        }
        setSelectedSubcategoryId(null);
        setSelectedSubcategoryName("");
        setSelectedSubcategorySlug("");
      } else {
        const typeParam = normalizedType && normalizedType !== "all" ? `&type=${normalizedType}` : "";
        fetch(`/api/public/categories?slug=${encodeURIComponent(lookupSlug)}${typeParam}`)
          .then((r) => r.json())
          .then(async (json) => {
            if (ignore) return;
            let cat = Array.isArray(json?.data) ? json.data[0] : json?.data;
            if (!cat && typeParam) {
              try {
                const fallbackRes = await fetch(`/api/public/categories?slug=${encodeURIComponent(lookupSlug)}`);
                const fallbackJson = await fallbackRes.json();
                if (ignore) return;
                cat = Array.isArray(fallbackJson?.data) ? fallbackJson.data[0] : fallbackJson?.data;
              } catch { }
            }
            if (ignore) return;
            if (cat) {
              const bizCatId = cat.business_category_id
                ? Number(cat.business_category_id)
                : cat.category_type === "business" && !cat.parent_id
                  ? Number(cat.id)
                  : null;

              if (cat.parent_id) {
                const resolvedDefBc = applyCategoryVerticalType(cat.category_type);
                setSelectedCategoryId(Number(cat.parent_id));
                setSelectedSubcategoryId(Number(cat.id));
                setSelectedSubcategoryName(cat.name || "");
                setSelectedSubcategorySlug(cat.slug || urlCategoryParam);
                if (cat.parent_name) setSelectedCategoryName(cat.parent_name);
                if (resolvedDefBc) setSelectedBusinessCategoryId(resolvedDefBc.id);
                else if (bizCatId) setSelectedBusinessCategoryId(bizCatId);
              } else if (cat.category_type === "business") {
                const catSlugLower = (cat.slug || urlCategoryParam).toLowerCase().trim();
                if (
                  normalizedType !== "all" &&
                  normalizedType !== "business" &&
                  !isListingTypeAllowedForBusinessCategory(normalizedType, catSlugLower) &&
                  matchedReqBc
                ) {
                  setSelectedBusinessCategoryId(matchedReqBc.id);
                  setSelectedCategoryId(matchedReqBc.id);
                  setSelectedCategoryName(matchedReqBc.name);
                  setSelectedCategorySlug(matchedReqBc.slug || reqDefSlug || "");
                } else {
                  setSelectedCategoryId(Number(cat.id));
                  setSelectedCategoryName(cat.name || formatCategorySlug(urlCategoryParam) || urlCategoryParam);
                  setSelectedCategorySlug(cat.slug || urlCategoryParam);
                  setSelectedBusinessCategoryId(Number(cat.id));
                }
                setSelectedSubcategoryId(null);
                setSelectedSubcategoryName("");
                setSelectedSubcategorySlug("");
              } else {
                // Vertical-specific category (like dish, vehicle, property, course, job, finance, places, etc.)
                const resolvedDefBc = applyCategoryVerticalType(cat.category_type);
                if (resolvedDefBc) {
                  setSelectedBusinessCategoryId(resolvedDefBc.id);
                  setSelectedCategoryId(resolvedDefBc.id);
                } else if (bizCatId) {
                  setSelectedBusinessCategoryId(bizCatId);
                  setSelectedCategoryId(bizCatId);
                } else {
                  setSelectedCategoryId(Number(cat.id));
                }
                setSelectedSubcategoryId(Number(cat.id));
                setSelectedSubcategoryName(cat.name || "");
                setSelectedSubcategorySlug(cat.slug || urlCategoryParam);
              }
            } else {
              if (matchedReqBc) {
                setSelectedBusinessCategoryId(matchedReqBc.id);
              }
              const formatted = formatCategorySlug(urlCategoryParam) || urlCategoryParam;
              setSelectedCategoryName(formatted);
              setSelectedCategorySlug(urlCategoryParam);
            }
          })
          .catch(() => {
            if (ignore) return;
            const formatted = formatCategorySlug(urlCategoryParam) || urlCategoryParam;
            setSelectedCategoryName(formatted);
            setSelectedCategorySlug(urlCategoryParam);
          });
      }
    } else if (urlCategory) {
      fetch(`/api/public/categories?id=${urlCategory}`)
        .then((r) => r.json())
        .then((json) => {
          if (ignore) return;
          const cat = json?.data;
          const bizCatId = cat?.business_category_id
            ? Number(cat.business_category_id)
            : cat?.category_type === "business" && !cat.parent_id
              ? Number(cat.id)
              : null;

          if (cat && cat.parent_id) {
            const resolvedDefBc = applyCategoryVerticalType(cat.category_type);
            setSelectedCategoryId(Number(cat.parent_id));
            setSelectedSubcategoryId(Number(cat.id));
            setSelectedSubcategoryName(cat.name || "");
            setSelectedSubcategorySlug(cat.slug || "");
            if (cat.parent_name) setSelectedCategoryName(cat.parent_name);
            if (resolvedDefBc) setSelectedBusinessCategoryId(resolvedDefBc.id);
            else if (bizCatId) setSelectedBusinessCategoryId(bizCatId);
          } else if (cat) {
            if (cat.category_type === "business") {
              setSelectedCategoryId(Number(cat.id));
              setSelectedCategoryName(cat.name || urlCategoryName);
              setSelectedCategorySlug(cat.slug || "");
              setSelectedSubcategoryId(null);
              setSelectedSubcategoryName("");
              setSelectedSubcategorySlug("");
              setSelectedBusinessCategoryId(Number(cat.id));
            } else {
              const resolvedDefBc = applyCategoryVerticalType(cat.category_type);
              if (resolvedDefBc) {
                setSelectedBusinessCategoryId(resolvedDefBc.id);
                setSelectedCategoryId(resolvedDefBc.id);
              } else if (bizCatId) {
                setSelectedBusinessCategoryId(bizCatId);
                setSelectedCategoryId(bizCatId);
              } else {
                setSelectedCategoryId(Number(cat.id));
              }
              setSelectedSubcategoryId(Number(cat.id));
              setSelectedSubcategoryName(cat.name || urlCategoryName);
              setSelectedSubcategorySlug(cat.slug || "");
            }
          } else {
            setSelectedCategoryId(urlCategory);
            if (urlCategoryName) setSelectedCategoryName(urlCategoryName);
          }
        })
        .catch(() => {
          if (ignore) return;
          setSelectedCategoryId(urlCategory);
          if (urlCategoryName) setSelectedCategoryName(urlCategoryName);
        });
    } else {
      if (urlBizCat) {
        setSelectedBusinessCategoryId(urlBizCat);
      } else if (matchedReqBc) {
        setSelectedBusinessCategoryId(matchedReqBc.id);
      } else if (businessCategories.length > 0 || !reqDefSlug) {
        setSelectedBusinessCategoryId(null);
      }

      setSelectedCategoryId(null);
      setSelectedCategoryName("");
      setSelectedCategorySlug("");
      setSelectedSubcategoryId(null);
      setSelectedSubcategoryName("");
      setSelectedSubcategorySlug("");
    }

    if (urlSubcategoryParam) {
      fetch(`/api/public/categories?slug=${encodeURIComponent(urlSubcategoryParam)}`)
        .then((r) => r.json())
        .then((json) => {
          if (ignore) return;
          const sub = Array.isArray(json?.data) ? json.data[0] : json?.data;
          if (sub) {
            const resolvedDefBc = applyCategoryVerticalType(sub.category_type);
            if (resolvedDefBc) {
              setSelectedBusinessCategoryId(resolvedDefBc.id);
            }
            setSelectedSubcategoryId(Number(sub.id));
            setSelectedSubcategoryName(sub.name || urlSubcategoryParam);
            setSelectedSubcategorySlug(sub.slug || urlSubcategoryParam);
          }
        })
        .catch(() => { });
    }

    const nextRouteLocKey = `${initialType || ""}|${urlCity}`;
    if (prevUrlRouteCityKeyRef.current !== nextRouteLocKey) {
      prevUrlRouteCityKeyRef.current = nextRouteLocKey;
      userOverrideCityRef.current = null;
    }

    if (userOverrideCityRef.current === null) {
      const hasGlobalLoc = Boolean(userGlobalLocation && userGlobalLocation !== "All Locations");
      const cleanUrlCity = extractCleanCity(urlCity);
      const cleanGlobalCity = extractCleanCity(userGlobalLocation);
      if (
        hasGlobalLoc &&
        (!cleanUrlCity || cleanGlobalCity.toLowerCase() === cleanUrlCity.toLowerCase())
      ) {
        setCity(cleanGlobalCity || cleanUrlCity || "");
        setSelectedLocationLabel(userGlobalLocation);
      } else {
        const resolvedCity = cleanUrlCity || cleanGlobalCity || "";
        setCity(resolvedCity);
        setSelectedLocationLabel(resolvedCity || (hasGlobalLoc ? userGlobalLocation : ""));
      }
    }
    if (globalCoords) {
      setUserCoords(globalCoords);
    }
    if (urlCountry) setCountry(urlCountry);

    return () => {
      ignore = true;
    };
  }, [urlQ, urlType, initialType, inferredTypeFromCat, urlCity, urlCountry, urlCategory, urlCategoryParam, urlSubcategoryParam, urlCategoryName, urlBizCat, userGlobalLocation, globalCoords, businessCategories]);

  // Helper called when user picks or clears location inside the filter bar
  const selectExploreLocation = useCallback(
    (nextLocRaw: string, nextCoords?: GeoCoords | null, cleanCityOverride?: string) => {
      const trimmedRaw = (nextLocRaw || "").trim();
      const isClearing = !trimmedRaw || trimmedRaw.toLowerCase() === "all locations";
      const exactLabel = isClearing ? "" : trimmedRaw;
      const clean = isClearing
        ? ""
        : cleanCityOverride !== undefined
          ? extractCleanCity(cleanCityOverride) || cleanCityOverride
          : extractCleanCity(trimmedRaw);

      userOverrideCityRef.current = clean;
      setCity(clean);
      setSelectedLocationLabel(exactLabel);

      let finalCoords = nextCoords;
      if (isClearing) {
        finalCoords = null;
      } else if (finalCoords === undefined) {
        const known = findCityCoordinates(clean || exactLabel);
        if (known) finalCoords = { lat: known.lat, lng: known.lng };
      }

      if (finalCoords !== undefined) {
        setUserCoords(finalCoords);
        writeStoredUserCoords(finalCoords);
      }

      setGlobalLocation(exactLabel || "All Locations", false, undefined, finalCoords);
      syncUrlParams({ city: clean });
      setLocSearchInput("");
      setLocSuggestions([]);
      setLocDropdownOpen(false);
    },
    [setGlobalLocation, syncUrlParams]
  );

  useEffect(() => {
    const stored = readStoredUserCoords();
    if (stored) {
      setUserCoords(stored);
      return;
    }
    if (typeof window === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (readStoredUserCoords()) return;
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserCoords(next);
        writeStoredUserCoords(next);
      },
      () => {
        // silent fallback if user hasn't granted GPS
      },
      { enableHighAccuracy: false, timeout: 6000 }
    );
  }, []);

  const handleUseCurrentLocation = useCallback(() => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }
    setDetectingLoc(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const nextCoords = { lat, lng };
        setUserCoords(nextCoords);
        writeStoredUserCoords(nextCoords);
        let resolvedName = "";
        let resolvedCity = "";
        try {
          const res = await fetch(`/api/public/places?action=reverse&lat=${lat}&lng=${lng}`);
          const json = await res.json();
          resolvedName = json?.name || json?.locality || json?.city || "";
          resolvedCity = json?.city || resolvedName;
        } catch {
          // fallback
        }
        setDetectingLoc(false);
        if (resolvedName) {
          selectExploreLocation(resolvedName, nextCoords, resolvedCity);
          toast.success(`Location set to ${resolvedName}`);
        } else {
          setLocDropdownOpen(false);
          toast.success("Current GPS location enabled for distance");
        }
      },
      () => {
        setDetectingLoc(false);
        toast.error("Unable to access your current location");
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }, [selectExploreLocation]);

  const formatItemDistance = useCallback(
    (item: {
      distance_km?: number | string | null;
      latitude?: number | string | null;
      longitude?: number | string | null;
      lat?: number | string | null;
      lng?: number | string | null;
      seller_info?: { latitude?: number | string | null; longitude?: number | string | null } | null;
    }) => {
      let km: number | null = null;
      if (userCoords) {
        const lat2 = Number(item.seller_info?.latitude ?? item.latitude ?? item.lat);
        const lng2 = Number(item.seller_info?.longitude ?? item.longitude ?? item.lng);
        if (Number.isFinite(lat2) && Number.isFinite(lng2) && (lat2 !== 0 || lng2 !== 0)) {
          const toRad = (deg: number) => (deg * Math.PI) / 180;
          const R = 6371;
          const dLat = toRad(lat2 - userCoords.lat);
          const dLon = toRad(lng2 - userCoords.lng);
          const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(userCoords.lat)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
          km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        }
      }
      if (km === null && item.distance_km !== undefined && item.distance_km !== null && Number.isFinite(Number(item.distance_km))) {
        km = Number(item.distance_km);
      }
      if (km === null || !Number.isFinite(km)) return "-- km";
      return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
    },
    [userCoords]
  );

  // Close Google Places dropdown when clicking outside
  useEffect(() => {
    if (!locDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (locBoxRef.current && !locBoxRef.current.contains(e.target as Node)) {
        setLocDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [locDropdownOpen]);

  // Debounced Google Places worldwide location autocomplete for filter bar
  useEffect(() => {
    const trimmed = locSearchInput.trim();
    if (trimmed.length < 2) {
      setLocSuggestions([]);
      setLocLoading(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLocLoading(true);
      try {
        const res = await fetch(
          `/api/public/places/autocomplete?input=${encodeURIComponent(trimmed)}&country=all`
        );
        const data = await res.json();
        if (!cancelled) {
          setLocSuggestions(Array.isArray(data?.predictions) ? data.predictions : []);
        }
      } catch {
        if (!cancelled) setLocSuggestions([]);
      } finally {
        if (!cancelled) setLocLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [locSearchInput]);

  // Sync with global header location / country change events (e.g. Pin button in header)
  useEffect(() => {
    const handleLocationChange = (e: any) => {
      const newLoc = e?.detail?.location;
      const newCountry = e?.detail?.countryCode;
      const newCoords = e?.detail?.coords;
      if (newLoc !== undefined) {
        const trimmed = (newLoc || "").trim();
        const isClearing = !trimmed || trimmed.toLowerCase() === "all locations";
        const clean = isClearing ? "" : extractCleanCity(trimmed);
        userOverrideCityRef.current = clean;
        setCity(clean);
        setSelectedLocationLabel(isClearing ? "" : trimmed);
        syncUrlParams({ city: clean });
      }
      if (newCoords !== undefined) {
        setUserCoords(newCoords || null);
      }
      if (newCountry) {
        setCountry(newCountry);
      }
    };

    const handleCountryChange = (e: any) => {
      const newCountry = e?.detail?.countryCode;
      if (newCountry) {
        setCountry(newCountry);
      }
    };

    window.addEventListener("edubird-location-change", handleLocationChange);
    window.addEventListener("edubird-country-change", handleCountryChange);

    return () => {
      window.removeEventListener("edubird-location-change", handleLocationChange);
      window.removeEventListener("edubird-country-change", handleCountryChange);
    };
  }, [syncUrlParams]);

  // Results
  const [loading, setLoading] = useState(true);
  const [businesses, setBusinesses] = useState<DiscoveryItem[]>([]);
  const [professionals, setProfessionals] = useState<DiscoveryItem[]>([]);
  const [products, setProducts] = useState<DiscoveryItem[]>([]);
  const [services, setServices] = useState<DiscoveryItem[]>([]);
  const [courses, setCourses] = useState<DiscoveryItem[]>([]);
  const [jobs, setJobs] = useState<DiscoveryItem[]>([]);
  const [properties, setProperties] = useState<DiscoveryItem[]>([]);
  const [vehicles, setVehicles] = useState<DiscoveryItem[]>([]);
  const [events, setEvents] = useState<DiscoveryItem[]>([]);
  const [dishes, setDishes] = useState<DiscoveryItem[]>([]);
  const [rooms, setRooms] = useState<DiscoveryItem[]>([]);

  // Filter: Sort By, Keyword Search, Brand, Intent-Specific Filters
  const [sortBy, setSortBy] = useState<string>("featured");
  const [productNameSearch, setProductNameSearch] = useState<string>("");
  const [selectedBrand, setSelectedBrand] = useState<string>("all");
  const [jobWorkMode, setJobWorkMode] = useState<string>("all");
  const [jobExperience, setJobExperience] = useState<string>("all");
  const [propertyPurpose, setPropertyPurpose] = useState<string>("all");
  const [vehicleFuel, setVehicleFuel] = useState<string>("all");
  const [dishDietary, setDishDietary] = useState<string>("all");
  const [availableLocations, setAvailableLocations] = useState<Array<{ id: number; name: string; type: string }>>([]);

  // Load active SEO locations for the location filter
  useEffect(() => {
    let ignore = false;
    async function loadActiveLocations() {
      try {
        const res = await fetch("/api/public/locations?type=city");
        const json = await res.json();
        if (!ignore && json?.data) {
          setAvailableLocations(json.data);
        }
      } catch (err) {
        console.error("Failed to load active SEO locations:", err);
      }
    }
    loadActiveLocations();
    return () => { ignore = true; };
  }, []);

  // Load categories dynamically based on selected Type and Main Business Type
  useEffect(() => {
    let ignore = false;
    async function loadTypeCategories() {
      setLoadingCategories(true);
      try {
        const typeParam = activeType === "all" ? "" : `type=${activeType}&`;
        const bizParam = scopedBusinessId ? `businessId=${scopedBusinessId}&` : "";
        const usedParam = isBusinessMode && scopedBusinessId ? "onlyUsed=true&" : "";
        const bizCatParam = !isBusinessMode && selectedBusinessCategoryId ? `businessCategoryId=${selectedBusinessCategoryId}&` : "";
        const rootParam = !isBusinessMode && selectedBusinessCategoryId ? "" : "onlyRoot=true&";
        const res = await fetch(`/api/public/categories?${typeParam}${bizParam}${usedParam}${bizCatParam}${rootParam}limit=300`);
        const json = await res.json();
        if (!ignore && json?.data) {
          setCategories(json.data);
        }
      } catch (err) {
        console.error("Failed to load categories for type:", err);
      } finally {
        if (!ignore) setLoadingCategories(false);
      }
    }
    loadTypeCategories();
    return () => { ignore = true; };
  }, [activeType, scopedBusinessId, isBusinessMode, selectedBusinessCategoryId]);

  // Load Main Business Categories (Platform mode only)
  useEffect(() => {
    if (isBusinessMode) {
      setBusinessCategories([]);
      return;
    }
    fetch(`/api/public/categories?type=business&onlyRoot=true&limit=100`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.data && Array.isArray(d.data)) {
          const clean = d.data.filter((c: any) => c.name && c.name.toLowerCase() !== "admin" && c.slug !== "admin");
          setBusinessCategories(clean);
        }
      })
      .catch(() => { });
  }, [isBusinessMode]);

  // Reference to track activeType changes for vertical switching
  const prevActiveTypeRef = useRef<string>(activeType);

  // Auto-select natural business category for vertical when listing type changes or categories load (Platform mode only)
  useEffect(() => {
    if (isBusinessMode || businessCategories.length === 0) return;

    const typeChanged = prevActiveTypeRef.current !== activeType;
    prevActiveTypeRef.current = activeType;

    if (activeType && VERTICAL_DEFAULT_BUSINESS_CATEGORY[activeType]) {
      const defSlug = VERTICAL_DEFAULT_BUSINESS_CATEGORY[activeType];
      const matchedBc = businessCategories.find((b) => b.slug === defSlug || b.slug?.includes(defSlug));
      if (matchedBc) {
        if (!selectedBusinessCategoryId || typeChanged) {
          setSelectedBusinessCategoryId(matchedBc.id);
          if (activeType === "business") {
            setSelectedCategoryId(matchedBc.id);
            setSelectedCategoryName(matchedBc.name);
            setSelectedCategorySlug(matchedBc.slug || defSlug);
          }
        }
      }
    }
  }, [businessCategories, activeType, selectedBusinessCategoryId]);

  const displayCategories = useMemo(() => {
    return businessCategories.length > 0 ? businessCategories : categories;
  }, [businessCategories, categories]);

  // Business categories filtered strictly according to active listing type (dish -> Food only, rooms -> Hospitality only, etc.)
  const availableBusinessCategories = useMemo(() => {
    return filterBusinessCategoriesForListingType(activeType, businessCategories);
  }, [activeType, businessCategories]);

  const filteredCategories = useMemo(() => {
    if (!selectedBusinessCategoryId) return displayCategories;
    return displayCategories.filter((c: any) => c.business_category_id === selectedBusinessCategoryId || c.id === selectedBusinessCategoryId);
  }, [displayCategories, selectedBusinessCategoryId]);

  // Active business category slug for vertical context
  const activeBusinessCategoryKey = useMemo(() => {
    if (selectedBusinessCategoryId) {
      const bc = businessCategories.find((b) => b.id === selectedBusinessCategoryId);
      if (bc?.slug) return bc.slug.toLowerCase().trim();
    }
    if (selectedCategoryId) {
      const bc = businessCategories.find((b) => b.id === selectedCategoryId);
      if (bc?.slug) return bc.slug.toLowerCase().trim();
      const cat = categories.find((c) => c.id === selectedCategoryId);
      if (cat?.business_category_id) {
        const parentBc = businessCategories.find((b) => b.id === cat.business_category_id);
        if (parentBc?.slug) return parentBc.slug.toLowerCase().trim();
      }
    }
    const raw = (selectedCategorySlug || urlCategoryParam || selectedCategoryName || "").toLowerCase().trim();
    for (const key of Object.keys(BUSINESS_CATEGORY_VERTICALS)) {
      if (raw.startsWith(key) || raw.includes(key)) {
        return key;
      }
    }
    const nameSlug = slugify(selectedCategoryName || "");
    for (const key of Object.keys(BUSINESS_CATEGORY_VERTICALS)) {
      if (nameSlug.startsWith(key) || nameSlug.includes(key)) {
        return key;
      }
    }
    if (activeType && VERTICAL_DEFAULT_BUSINESS_CATEGORY[activeType]) {
      return VERTICAL_DEFAULT_BUSINESS_CATEGORY[activeType];
    }
    return "";
  }, [selectedBusinessCategoryId, selectedCategoryId, businessCategories, categories, selectedCategorySlug, urlCategoryParam, selectedCategoryName, activeType]);

  const allowedVerticals = useMemo(() => {
    if (activeBusinessCategoryKey && BUSINESS_CATEGORY_VERTICALS[activeBusinessCategoryKey]) {
      // Show ONLY the verticals strictly allowed for this business category (Rules 2-6)
      return BUSINESS_CATEGORY_VERTICALS[activeBusinessCategoryKey];
    }
    return DEFAULT_ALL_VERTICALS;
  }, [activeBusinessCategoryKey]);

  // Ensure restricted listing types (dish, room, property, vehicle, financial, places)
  // stay locked to their compatible Business Category without overriding unrestricted verticals.
  useEffect(() => {
    if (activeType === "all" || businessCategories.length === 0) return;

    const reqSlug = VERTICAL_DEFAULT_BUSINESS_CATEGORY[activeType];
    if (reqSlug) {
      const isCompatible =
        activeType === "places" || activeType === "place"
          ? activeBusinessCategoryKey.includes("places")
          : isListingTypeAllowedForBusinessCategory(activeType, activeBusinessCategoryKey);

      if (!activeBusinessCategoryKey || !isCompatible) {
        const matchedBc = businessCategories.find((b) => b.slug === reqSlug || b.slug?.includes(reqSlug));
        if (matchedBc && selectedBusinessCategoryId !== matchedBc.id) {
          setSelectedBusinessCategoryId(matchedBc.id);
          if (selectedCategorySlug && selectedCategorySlug !== matchedBc.slug) {
            setSelectedCategoryId(matchedBc.id);
            setSelectedCategoryName(matchedBc.name);
            setSelectedCategorySlug(matchedBc.slug || reqSlug);
          }
        }
      }
    }
  }, [activeType, activeBusinessCategoryKey, businessCategories, selectedBusinessCategoryId, selectedCategorySlug]);

  const effectiveBusinessCategoryId = useMemo(() => {
    if (selectedBusinessCategoryId) return selectedBusinessCategoryId;
    if (selectedCategoryId) {
      const isRootBiz = businessCategories.some((bc) => bc.id === selectedCategoryId);
      if (isRootBiz) return selectedCategoryId;
      const cat = categories.find((c) => c.id === selectedCategoryId);
      if (cat?.business_category_id) return cat.business_category_id;
      if (cat?.parent_id) {
        const isParentBiz = businessCategories.some((bc) => bc.id === cat.parent_id);
        if (isParentBiz) return cat.parent_id;
      }
    }
    if (activeBusinessCategoryKey) {
      const found = businessCategories.find((bc) => bc.slug === activeBusinessCategoryKey || bc.slug?.includes(activeBusinessCategoryKey));
      if (found) return found.id;
    }
    if (activeType && VERTICAL_DEFAULT_BUSINESS_CATEGORY[activeType]) {
      const defKey = VERTICAL_DEFAULT_BUSINESS_CATEGORY[activeType];
      const found = businessCategories.find((bc) => bc.slug === defKey || bc.slug?.includes(defKey));
      if (found) return found.id;
    }
    return null;
  }, [selectedBusinessCategoryId, selectedCategoryId, businessCategories, categories, activeBusinessCategoryKey, activeType]);

  const [typeCategories, setTypeCategories] = useState<Array<{ id: number; name: string; slug?: string; parent_id?: number | null }>>([]);
  const [loadingTypeCategories, setLoadingTypeCategories] = useState(false);

  useEffect(() => {
    let ignore = false;
    async function loadTypeCategoriesForActiveVertical() {
      setLoadingTypeCategories(true);
      try {
        const bizCatId = effectiveBusinessCategoryId;
        let url = "";

        if (isBusinessMode && scopedBusinessId) {
          url = `/api/public/categories?type=${activeType}&businessId=${scopedBusinessId}&onlyUsed=true&limit=300`;
        } else if ((activeType === "business" || activeType === "places" || activeType === "place") && bizCatId) {
          url = `/api/public/categories?parentId=${bizCatId}&limit=300`;
        } else if (activeType === "places" || activeType === "place") {
          url = `/api/public/categories?parentId=9652&limit=300`;
        } else if (activeType === "business") {
          url = `/api/public/categories?type=business&onlyRoot=true&limit=300`;
        } else if (["vehicle", "property", "dish", "room", "financial", "event"].includes(activeType)) {
          url = `/api/public/categories?type=${activeType}&limit=300`;
        } else if (bizCatId) {
          url = `/api/public/categories?type=${activeType}&businessCategoryId=${bizCatId}&limit=300`;
        } else {
          url = `/api/public/categories?type=${activeType}&limit=300`;
        }

        const res = await fetch(url);
        const json = await res.json();
        let list = Array.isArray(json?.data) ? json.data : [];

        if (!isBusinessMode && list.length === 0 && activeType !== "business" && bizCatId) {
          const fallbackRes = await fetch(`/api/public/categories?type=${activeType}&limit=300`);
          const fallbackJson = await fallbackRes.json();
          if (Array.isArray(fallbackJson?.data) && fallbackJson.data.length > 0) {
            list = fallbackJson.data;
          }
        }

        if (!ignore) {
          setTypeCategories(list);
        }
      } catch (err) {
        console.error("Failed to load categories for active vertical:", err);
      } finally {
        if (!ignore) setLoadingTypeCategories(false);
      }
    }

    loadTypeCategoriesForActiveVertical();
    return () => { ignore = true; };
  }, [activeType, effectiveBusinessCategoryId, isBusinessMode, scopedBusinessId]);

  // Load subcategories dynamically based on selected Category
  useEffect(() => {
    let ignore = false;
    async function loadCategorySubcategories() {
      if (!selectedCategoryId) {
        setSubcategories([]);
        setSelectedSubcategoryId(null);
        setSelectedSubcategoryName("");
        return;
      }
      setLoadingSubcategories(true);
      try {
        const bizParam = activeBusinessId ? `&businessId=${activeBusinessId}` : "";
        const res = await fetch(`/api/public/categories?parentId=${selectedCategoryId}${bizParam}&limit=300`);
        const json = await res.json();
        if (!ignore && json?.data) {
          setSubcategories(json.data);
        }
      } catch (err) {
        console.error("Failed to load subcategories:", err);
      } finally {
        if (!ignore) setLoadingSubcategories(false);
      }
    }
    loadCategorySubcategories();
    return () => { ignore = true; };
  }, [selectedCategoryId, activeBusinessId]);

  const availableBrands = useMemo(() => {
    const brandsSet = new Set<string>();
    products.forEach((p) => {
      const b = (p.brand || (p as any).brand_name || "").trim();
      if (b && b.toLowerCase() !== "generic") {
        brandsSet.add(b);
      }
    });
    return Array.from(brandsSet).sort();
  }, [products]);

  const filteredProducts = useMemo(() => {
    let list = [...products];

    // Filter by search
    if (productNameSearch.trim()) {
      const q = productNameSearch.toLowerCase().trim();
      list = list.filter((p) =>
        (p.name || p.title || "").toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.brand || "").toLowerCase().includes(q)
      );
    }

    // Filter by brand (Only applicable for Product)
    if (selectedBrand && selectedBrand !== "all") {
      list = list.filter((p) => ((p.brand || (p as any).brand_name || "").trim()) === selectedBrand);
    }

    if (minRating > 0) {
      list = list.filter((p) => Number(p.rating || 0) >= minRating);
    }

    // Sort
    if (sortBy === "price_asc") {
      list.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
    } else if (sortBy === "price_desc") {
      list.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
    } else if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || a.title || "").localeCompare(b.name || b.title || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || b.title || "").localeCompare(a.name || a.title || ""));
    } else if (sortBy === "rating_desc") {
      list.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }

    return list;
  }, [products, productNameSearch, selectedBrand, sortBy]);

  const filteredBusinesses = useMemo(() => {
    let list = [...businesses];
    if (productNameSearch.trim()) {
      const q = productNameSearch.toLowerCase().trim();
      list = list.filter((b) =>
        (b.name || "").toLowerCase().includes(q) ||
        (b.description || b.about || "").toLowerCase().includes(q)
      );
    }
    if (minRating > 0) {
      list = list.filter((b) => Number(b.rating || (b as any).avg_rating || 0) >= minRating);
    }
    if (verifiedOnly) {
      list = list.filter((b) => Boolean(b.is_verified));
    }
    if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || "").localeCompare(a.name || ""));
    } else if (sortBy === "rating_desc") {
      list.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [businesses, productNameSearch, sortBy]);

  const filteredProfessionals = useMemo(() => {
    let list = [...professionals];
    if (productNameSearch.trim()) {
      const q = productNameSearch.toLowerCase().trim();
      list = list.filter((p) =>
        (p.name || "").toLowerCase().includes(q) ||
        (p.description || p.about || "").toLowerCase().includes(q)
      );
    }
    if (minRating > 0) {
      list = list.filter((b) => Number(b.rating || (b as any).avg_rating || 0) >= minRating);
    }
    if (verifiedOnly) {
      list = list.filter((b) => Boolean(b.is_verified));
    }
    if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || "").localeCompare(a.name || ""));
    } else if (sortBy === "rating_desc") {
      list.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [professionals, productNameSearch, sortBy]);

  const filteredServices = useMemo(() => {
    let list = [...services];
    if (productNameSearch.trim()) {
      const q = productNameSearch.toLowerCase().trim();
      list = list.filter((s) =>
        (s.name || s.title || "").toLowerCase().includes(q) ||
        (s.description || "").toLowerCase().includes(q)
      );
    }
    if (sortBy === "price_asc") {
      list.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
    } else if (sortBy === "price_desc") {
      list.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
    } else if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || a.title || "").localeCompare(b.name || b.title || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || b.title || "").localeCompare(a.name || a.title || ""));
    } else if (sortBy === "rating_desc") {
      list.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [services, productNameSearch, sortBy]);

  const filteredCourses = useMemo(() => {
    let list = [...courses];
    if (productNameSearch.trim()) {
      const q = productNameSearch.toLowerCase().trim();
      list = list.filter((c) =>
        (c.name || "").toLowerCase().includes(q) ||
        (c.description || "").toLowerCase().includes(q) ||
        (c.code || "").toLowerCase().includes(q) ||
        (c.university_name || "").toLowerCase().includes(q)
      );
    }
    if (minRating > 0) {
      list = list.filter((b) => Number(b.rating || (b as any).avg_rating || 0) >= minRating);
    }
    if (verifiedOnly) {
      list = list.filter((b) => Boolean(b.is_verified));
    }
    if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || "").localeCompare(a.name || ""));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [courses, productNameSearch, sortBy]);

  const filteredJobs = useMemo(() => {
    let list = [...jobs];
    if (productNameSearch.trim()) {
      const q = productNameSearch.toLowerCase().trim();
      list = list.filter((j) =>
        (j.name || j.title || "").toLowerCase().includes(q) ||
        (j.description || "").toLowerCase().includes(q) ||
        (j.department || "").toLowerCase().includes(q) ||
        (j.company_name || "").toLowerCase().includes(q)
      );
    }
    if (minRating > 0) {
      list = list.filter((b) => Number(b.rating || (b as any).avg_rating || 0) >= minRating);
    }
    if (verifiedOnly) {
      list = list.filter((b) => Boolean(b.is_verified));
    }
    if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || a.title || "").localeCompare(b.name || b.title || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || b.title || "").localeCompare(a.name || a.title || ""));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [jobs, productNameSearch, sortBy]);

  const filteredProperties = useMemo(() => {
    let list = [...properties];
    if (productNameSearch.trim()) {
      const q = productNameSearch.toLowerCase().trim();
      list = list.filter(
        (p) =>
          (p.name || p.title || "").toLowerCase().includes(q) ||
          (p.description || "").toLowerCase().includes(q) ||
          (p.city || "").toLowerCase().includes(q) ||
          (p.business_name || "").toLowerCase().includes(q)
      );
    }
    if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || a.title || "").localeCompare(b.name || b.title || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || b.title || "").localeCompare(a.name || a.title || ""));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [properties, productNameSearch, sortBy]);

  const filteredVehicles = useMemo(() => {
    let list = [...vehicles];
    if (productNameSearch.trim()) {
      const q = productNameSearch.toLowerCase().trim();
      list = list.filter(
        (v) =>
          (v.name || v.title || "").toLowerCase().includes(q) ||
          (v.description || "").toLowerCase().includes(q) ||
          (v.city || "").toLowerCase().includes(q) ||
          (v.business_name || "").toLowerCase().includes(q)
      );
    }
    if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || a.title || "").localeCompare(b.name || b.title || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || b.title || "").localeCompare(a.name || a.title || ""));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [vehicles, productNameSearch, sortBy]);

  const filteredEvents = useMemo(() => {
    let list = [...events];
    if (productNameSearch.trim()) {
      const q = productNameSearch.toLowerCase().trim();
      list = list.filter(
        (e) =>
          (e.name || e.title || "").toLowerCase().includes(q) ||
          (e.description || "").toLowerCase().includes(q) ||
          (e.venue_name || "").toLowerCase().includes(q) ||
          (e.city || "").toLowerCase().includes(q) ||
          (e.business_name || "").toLowerCase().includes(q)
      );
    }
    if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || a.title || "").localeCompare(b.name || b.title || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || b.title || "").localeCompare(a.name || a.title || ""));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [events, productNameSearch, sortBy]);

  const filteredDishes = useMemo(() => {
    let list = [...dishes];
    if (productNameSearch) {
      const q = productNameSearch.toLowerCase();
      list = list.filter(
        (d) =>
          (d.name || d.title || "").toLowerCase().includes(q) ||
          (d.description || "").toLowerCase().includes(q) ||
          (d.category_name || "").toLowerCase().includes(q) ||
          (d.subcategory_name || "").toLowerCase().includes(q) ||
          (d.business_name || "").toLowerCase().includes(q)
      );
    }
    if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || a.title || "").localeCompare(b.name || b.title || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || b.title || "").localeCompare(a.name || a.title || ""));
    } else if (sortBy === "price_asc") {
      list.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
    } else if (sortBy === "price_desc") {
      list.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [dishes, productNameSearch, sortBy]);

  const filteredRooms = useMemo(() => {
    let list = [...rooms];
    if (productNameSearch) {
      const q = productNameSearch.toLowerCase();
      list = list.filter(
        (r) =>
          (r.name || r.title || "").toLowerCase().includes(q) ||
          (r.description || "").toLowerCase().includes(q) ||
          (r.category_name || "").toLowerCase().includes(q) ||
          (r.subcategory_name || "").toLowerCase().includes(q) ||
          (r.business_name || "").toLowerCase().includes(q)
      );
    }
    if (sortBy === "name_asc") {
      list.sort((a, b) => (a.name || a.title || "").localeCompare(b.name || b.title || ""));
    } else if (sortBy === "name_desc") {
      list.sort((a, b) => (b.name || b.title || "").localeCompare(a.name || a.title || ""));
    } else if (sortBy === "price_asc") {
      list.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
    } else if (sortBy === "price_desc") {
      list.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
    } else if (sortBy === "newest") {
      list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [rooms, productNameSearch, sortBy]);

  const totalFilteredCount = useMemo(() => {
    switch (activeType) {
      case "business":
        return filteredBusinesses.length;
      case "professional":
        return filteredProfessionals.length;
      case "product":
        return filteredProducts.length;
      case "service":
        return filteredServices.length;
      case "course":
        return filteredCourses.length;
      case "job":
        return filteredJobs.length;
      case "property":
        return filteredProperties.length;
      case "vehicle":
        return filteredVehicles.length;
      case "event":
        return filteredEvents.length;
      case "dish":
        return filteredDishes.length;
      case "room":
        return filteredRooms.length;
      case "financial":
        return filteredServices.length;
      case "places":
      case "place":
        return filteredBusinesses.length;
      default:
        return (
          filteredBusinesses.length +
          filteredProfessionals.length +
          filteredProducts.length +
          filteredServices.length +
          filteredCourses.length +
          filteredJobs.length +
          filteredProperties.length +
          filteredVehicles.length +
          filteredEvents.length +
          filteredDishes.length +
          filteredRooms.length
        );
    }
  }, [
    activeType,
    filteredBusinesses.length,
    filteredProfessionals.length,
    filteredProducts.length,
    filteredServices.length,
    filteredCourses.length,
    filteredJobs.length,
    filteredProperties.length,
    filteredVehicles.length,
    filteredEvents.length,
  ]);

  // Favorites set
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  // Geolocation
  const [locating, setLocating] = useState(false);
  const [detectedLocation, setDetectedLocation] = useState<string | null>(null);

  // Modals state
  const [enquiryModalItem, setEnquiryModalItem] = useState<DiscoveryItem | null>(null);
  const [reviewModalItem, setReviewModalItem] = useState<DiscoveryItem | null>(null);
  const [reportModalItem, setReportModalItem] = useState<DiscoveryItem | null>(null);
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false);
  const [selectedBookingService, setSelectedBookingService] = useState<BookingServiceItem | null>(null);

  // Cart store actions
  const { addItem, updateQuantity, getItemQuantity, getTotalCount } = useCartStore();
  const [cartMounted, setCartMounted] = useState(false);
  useEffect(() => {
    setCartMounted(true);
  }, []);
  const safeCartQty = (id: string | number) => (cartMounted ? getItemQuantity(id) : 0);
  const mobileCartCount = cartMounted ? getTotalCount() : 0;

  // Enquiry form
  const [enquiryForm, setEnquiryForm] = useState({
    name: "",
    email: "",
    phone: "",
    message: "",
    preferredDate: "",
    preferredTime: "",
  });
  const [submittingEnquiry, setSubmittingEnquiry] = useState(false);

  // Review form
  const [reviewForm, setReviewForm] = useState({
    rating: 5,
    title: "",
    comment: "",
    imageUrl: "",
  });
  const [submittingReview, setSubmittingReview] = useState(false);

  // Report form
  const [reportForm, setReportForm] = useState({
    reason: "incorrect",
    description: "",
  });
  const [submittingReport, setSubmittingReport] = useState(false);

  // Load Favorites if logged in
  useEffect(() => {
    if (!accessToken) return;
    fetch("/api/customer/favorites", {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data?.data)) {
          const favSet = new Set<string>();
          for (const item of data.data) {
            favSet.add(`${item.target_type}-${item.business_id || item.professional_id || item.product_id || item.service_id}`);
          }
          setFavorites(favSet);
        }
      })
      .catch(() => { });
  }, [accessToken]);

  // Request Current Location
  const requestCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        try {
          // Reverse geocode using public open-meteo / nominatim or fallback
          const geoRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`
          );
          if (geoRes.ok) {
            const data = await geoRes.json();
            const addr = data.address || {};
            const detectedCity = addr.city || addr.town || addr.village || addr.state_district || "Current Location";
            const detectedState = addr.state || "";
            const detectedPostcode = addr.postcode || "";
            const countryCode = (addr.country_code || "in").toUpperCase();

            setCity(detectedCity);
            if (countryCode === "US") setCountry("US");
            else setCountry("IN");
            if (detectedPostcode) setPostalCode(detectedPostcode);

            const label = `${detectedCity}${detectedState ? `, ${detectedState}` : ""}`;
            setDetectedLocation(label);
            toast.success(`Location detected: ${label}`);
          }
        } catch (_) {
          setDetectedLocation(`Lat: ${latitude.toFixed(2)}, Lon: ${longitude.toFixed(2)}`);
          toast.success("Location coordinates shared");
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        console.warn("Geolocation permission error:", err);
      },
      { timeout: 8000 }
    );
  }, []);

  // Enforce locked active intent on explore browsing unless direct mismatched SEO URL
  useEffect(() => {
    if (!intentMounted || !isIntentLocked || !intentConfig) return;
    if (activeType !== intentConfig.discoveryType) {
      setActiveType(intentConfig.discoveryType);
    }
    if (!urlCategory && !urlCategoryParam && activeIntent.selected_category_id && !selectedCategoryId) {
      setSelectedCategoryId(activeIntent.selected_category_id);
      if (activeIntent.selected_category_name) setSelectedCategoryName(activeIntent.selected_category_name);
      if (activeIntent.selected_category_slug) setSelectedCategorySlug(activeIntent.selected_category_slug);
    }
    if (!urlSubcategoryParam && activeIntent.selected_subcategory_id && !selectedSubcategoryId) {
      setSelectedSubcategoryId(activeIntent.selected_subcategory_id);
      if (activeIntent.selected_subcategory_name) setSelectedSubcategoryName(activeIntent.selected_subcategory_name);
      if (activeIntent.selected_subcategory_slug) setSelectedSubcategorySlug(activeIntent.selected_subcategory_slug);
    }
  }, [
    intentMounted,
    isIntentLocked,
    intentConfig,
    activeType,
    urlCategory,
    urlCategoryParam,
    urlSubcategoryParam,
    activeIntent.selected_category_id,
    activeIntent.selected_category_name,
    activeIntent.selected_category_slug,
    activeIntent.selected_subcategory_id,
    activeIntent.selected_subcategory_name,
    activeIntent.selected_subcategory_slug,
    selectedCategoryId,
    selectedSubcategoryId,
  ]);

  // Perform Search
  const performSearch = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (activeBusinessId) params.set("businessId", String(activeBusinessId));
      if (query.trim()) params.set("q", query.trim());
      if (isIntentLocked && activeMode) params.set("mode", activeMode);
      const effectiveQueryType = isIntentLocked && intentConfig ? intentConfig.discoveryType : activeType;
      if (effectiveQueryType !== "all") params.set("type", effectiveQueryType);
      if (jobWorkMode !== "all") params.set("workMode", jobWorkMode);
      if (jobExperience !== "all") params.set("experience", jobExperience);
      if (propertyPurpose !== "all") params.set("listingPurpose", propertyPurpose);
      if (vehicleFuel !== "all") params.set("fuelType", vehicleFuel);
      if (dishDietary !== "all") params.set("dietary", dishDietary);
      if (country) params.set("country", country);
      if (city.trim()) params.set("city", city.trim());
      if (locality.trim()) params.set("locality", locality.trim());
      if (postalCode.trim()) params.set("postalCode", postalCode.trim());
      if (!isBusinessMode && selectedBusinessCategoryId) params.set("businessCategoryId", String(selectedBusinessCategoryId));

      const effectiveCatId = selectedSubcategoryId || (isBusinessMode ? null : selectedCategoryId);
      if (effectiveCatId && effectiveCatId > 0) params.set("categoryId", String(effectiveCatId));

      const effectiveCatSlug = selectedSubcategorySlug || selectedCategorySlug;
      if (effectiveCatSlug) params.set("category", effectiveCatSlug);
      else if (selectedSubcategoryName || selectedCategoryName) params.set("category", selectedSubcategoryName || selectedCategoryName);
      if (selectedSubcategorySlug || selectedSubcategoryName) {
        params.set("subcategory", selectedSubcategorySlug || selectedSubcategoryName);
      }

      const res = await fetch(`/api/public/discovery?${params.toString()}`);
      const data = await res.json();

      if (res.ok && data?.data) {
        setBusinesses(data.data.businesses || []);
        setProfessionals(data.data.professionals || []);
        setProducts(data.data.products || []);
        setServices(data.data.services || []);
        setCourses(data.data.courses || []);
        setJobs(data.data.jobs || []);
        setProperties(data.data.properties || []);
        setVehicles(data.data.vehicles || []);
        setEvents(data.data.events || []);
        setDishes(data.data.dishes || []);
        setRooms(data.data.rooms || []);
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to fetch discovery listings");
    } finally {
      setLoading(false);
    }
  }, [activeBusinessId, isBusinessMode, query, activeType, isIntentLocked, activeMode, intentConfig, jobWorkMode, jobExperience, propertyPurpose, vehicleFuel, dishDietary, country, city, locality, postalCode, selectedBusinessCategoryId, selectedCategoryId, selectedSubcategoryId, selectedCategorySlug, selectedCategoryName, selectedSubcategorySlug, selectedSubcategoryName]);

  useEffect(() => {
    performSearch();
  }, [performSearch]);

  // Toggle Favorite
  const handleToggleFavorite = async (item: DiscoveryItem) => {
    if (!checkAuthOrPrompt("Please sign in to save favorites to your account")) {
      return;
    }
    const key = `${item.resultType}-${item.id}`;
    const isFav = favorites.has(key);

    try {
      const res = await fetch("/api/customer/favorites", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          targetType: item.resultType,
          businessId: item.resultType === "business" ? item.id : undefined,
          professionalId: item.resultType === "professional" ? item.id : undefined,
          productId: item.resultType === "product" ? item.id : undefined,
          serviceId: item.resultType === "service" ? item.id : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setFavorites((prev) => {
        const next = new Set(prev);
        if (isFav) next.delete(key);
        else next.add(key);
        return next;
      });

      toast.success(data.message);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error updating favorite");
    }
  };

  // Submit Enquiry
  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enquiryModalItem) return;
    if (isPlatformAdminRestrictedUser(user)) {
      toast.error("Platform Admin Restriction: Platform Admin accounts cannot submit enquiries.");
      return;
    }

    setSubmittingEnquiry(true);
    try {
      const resolvedBusinessId =
        enquiryModalItem.resultType === "business"
          ? enquiryModalItem.id
          : enquiryModalItem.business_id ||
          enquiryModalItem.businessId ||
          enquiryModalItem.institution_id ||
          enquiryModalItem.institution_profile_id ||
          undefined;

      const resolvedProfessionalId =
        enquiryModalItem.resultType === "professional"
          ? enquiryModalItem.id
          : enquiryModalItem.professional_id ||
          enquiryModalItem.professionalId ||
          undefined;

      const res = await fetch("/api/customer/enquiries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          businessId: resolvedBusinessId,
          professionalId: resolvedProfessionalId,
          productId: enquiryModalItem.resultType === "product" ? enquiryModalItem.id : enquiryModalItem.product_id || (enquiryModalItem as any).productId || undefined,
          serviceId: enquiryModalItem.resultType === "service" ? enquiryModalItem.id : enquiryModalItem.service_id || (enquiryModalItem as any).serviceId || undefined,
          courseId: enquiryModalItem.resultType === "course" || (enquiryModalItem as any).courseId ? ((enquiryModalItem as any).courseId || enquiryModalItem.id) : undefined,
          itemTitle: enquiryModalItem.title || enquiryModalItem.name,
          sourceUrl: typeof window !== "undefined" ? window.location.href : undefined,
          customerName: (user?.full_name || enquiryForm.name || "Customer").trim(),
          customerEmail: user?.email || enquiryForm.email || undefined,
          customerPhone: user?.phone || enquiryForm.phone || undefined,
          message: enquiryForm.message,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(data.message || "Enquiry sent successfully!");
      setEnquiryModalItem(null);
      setEnquiryForm({ name: "", email: "", phone: "", message: "", preferredDate: "", preferredTime: "" });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to send enquiry");
    } finally {
      setSubmittingEnquiry(false);
    }
  };

  // Submit Review
  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModalItem) return;

    setSubmittingReview(true);
    try {
      const images = reviewForm.imageUrl ? [reviewForm.imageUrl.trim()] : [];
      const res = await fetch("/api/customer/reviews", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          businessId: reviewModalItem.resultType === "business" ? reviewModalItem.id : undefined,
          professionalId: reviewModalItem.resultType === "professional" ? reviewModalItem.id : undefined,
          rating: reviewForm.rating,
          title: reviewForm.title,
          comment: reviewForm.comment,
          images,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(data.message || "Review submitted successfully!");
      setReviewModalItem(null);
      setReviewForm({ rating: 5, title: "", comment: "", imageUrl: "" });
      performSearch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to submit review");
    } finally {
      setSubmittingReview(false);
    }
  };

  // Submit Report
  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportModalItem) return;

    setSubmittingReport(true);
    try {
      const res = await fetch("/api/customer/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          targetType: reportModalItem.resultType,
          businessId: reportModalItem.resultType === "business" ? reportModalItem.id : undefined,
          professionalId: reportModalItem.resultType === "professional" ? reportModalItem.id : undefined,
          reportReason: reportForm.reason,
          description: reportForm.description,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(data.message || "Report submitted successfully!");
      setReportModalItem(null);
      setReportForm({ reason: "incorrect", description: "" });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to report listing");
    } finally {
      setSubmittingReport(false);
    }
  };

  const formatLocationAreaAndCity = (loc?: string | null) => {
    if (!loc || loc === "All Locations" || loc === "all") return "";
    let trimmed = loc.trim();
    if (trimmed.includes("-") && !trimmed.includes(" ")) {
      trimmed = trimmed
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ");
    }
    if (trimmed.toLowerCase().includes("pandeypur") && !trimmed.toLowerCase().includes("varanasi")) {
      return `${trimmed}, Varanasi`;
    }
    return trimmed;
  };

  const displayLocationText = useMemo(() => {
    if (selectedLocationLabel) return selectedLocationLabel;
    if (city) return formatLocationAreaAndCity(city);
    const hasGlobal = userGlobalLocation && userGlobalLocation !== "All Locations";
    if (userOverrideCityRef.current === null && hasGlobal) {
      return userGlobalLocation;
    }
    if (country && country.toUpperCase() !== "ALL") {
      const cm = getCatalogCountryMeta(country);
      if (cm?.name) return cm.name;
    }
    return "All Locations";
  }, [selectedLocationLabel, city, userGlobalLocation, country]);

  const effectiveFullLocation =
    selectedLocationLabel ||
    formatLocationAreaAndCity(
      city ||
      (userOverrideCityRef.current === null && userGlobalLocation !== "All Locations" ? userGlobalLocation : "") ||
      (country && country.toUpperCase() !== "ALL" ? getCatalogCountryMeta(country)?.name : "") ||
      ""
    );

  const getVerticalLabel = (t: string) => {
    switch (t) {
      case "business": return "Businesses";
      case "service": return "Services";
      case "product": return "Products";
      case "professional": return "Professionals";
      case "course": return "Courses";
      case "job": return "Jobs";
      case "property": return "Properties";
      case "vehicle": return "Vehicles";
      case "event": return "Events";
      case "dish": return "Dishes";
      case "room": return "Rooms";
      case "financial": return "Finance";
      case "places":
      case "place": return "Places to Visit";
      default: return "Explore";
    }
  };

  const getSubtitle = () => {
    switch (activeType) {
      case "room": return `Find trusted hotel guest rooms, luxury suites, resort cottages, and backpacker dorms${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "dish": return `Explore signature restaurant dishes, gourmet delicacies, and food menus${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "vehicle": return `Discover cars, SUVs, bikes, and commercial vehicles${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "property": return `Browse residential real estate, commercial spaces, plots, and properties${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "places":
      case "place": return `Discover popular tourist attractions, historical spots, and heritage places${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "professional": return `Find trusted professionals, consultants, and specialists${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "product": return `Browse trusted products, brands, and retail merchandise${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "job": return `Find active job openings, career roles, and employment opportunities${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "course": return `Explore courses, academic programs, and coaching institutes${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "financial": return `Find certified financial advisors, accounting, and banking services${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      case "event": return `Discover upcoming events, exhibitions, concerts, and festivals${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
      default: return `Find trusted businesses and services${effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}.`;
    }
  };

  const firstVisibleSection =
    (activeType === "all" || activeType === "business" || activeType === "places" || activeType === "place") && filteredBusinesses.length > 0
      ? "business"
      : (activeType === "all" || activeType === "professional") && filteredProfessionals.length > 0
        ? "professional"
        : (activeType === "all" || activeType === "product") && filteredProducts.length > 0
          ? "product"
          : (activeType === "all" || activeType === "service" || activeType === "financial") && filteredServices.length > 0
            ? "service"
            : (activeType === "all" || activeType === "course") && filteredCourses.length > 0
              ? "course"
              : (activeType === "all" || activeType === "job") && filteredJobs.length > 0
                ? "job"
                : (activeType === "all" || activeType === "property") && filteredProperties.length > 0
                  ? "property"
                  : (activeType === "all" || activeType === "vehicle") && filteredVehicles.length > 0
                    ? "vehicle"
                    : (activeType === "all" || activeType === "event") && filteredEvents.length > 0
                      ? "event"
                      : (activeType === "all" || activeType === "dish") && filteredDishes.length > 0
                        ? "dish"
                        : (activeType === "all" || activeType === "room") && filteredRooms.length > 0
                          ? "room"
                          : null;

  const matchingCountBadge = loading ? (
    <div className="h-5 w-36 bg-slate-200 animate-pulse rounded-md" />
  ) : (
    <div className="text-xs sm:text-sm font-semibold text-slate-700 shrink-0">
      <span className="text-blue-600 font-extrabold text-sm sm:text-base">{totalFilteredCount}</span>{" "}
      matching{" "}
      {activeType === "business"
        ? "businesses"
        : activeType === "service"
          ? "services"
          : activeType === "product"
            ? "products"
            : activeType === "course"
              ? "courses"
              : activeType === "job"
                ? "jobs"
                : activeType === "property"
                  ? "properties"
                  : activeType === "vehicle"
                    ? "vehicles"
                    : activeType === "event"
                      ? "events"
                      : activeType === "dish"
                        ? "dishes"
                        : activeType === "room"
                          ? "rooms"
                          : activeType === "professional"
                            ? "professionals"
                            : "listings"}
    </div>
  );

  const renderFiltersContent = (isMobile = false) => (
    <div className={cn("space-y-6", !isMobile ? "bg-white border border-slate-200 rounded-2xl p-5 shadow-xs" : "p-1")}>
      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-amber-500" />
          <span>Filters</span>
        </h2>
        <button
          type="button"
          onClick={() => {
            setProductNameSearch("");
            if (!isIntentLocked) {
              setActiveType("all");
            }
            setSelectedBusinessCategoryId(null);
            setSelectedCategoryId(null);
            setSelectedCategoryName("");
            setSelectedCategorySlug("");
            setSelectedSubcategoryId(null);
            setSelectedSubcategoryName("");
            setSelectedSubcategorySlug("");
            setSelectedBrand("all");
            setJobWorkMode("all");
            setJobExperience("all");
            setPropertyPurpose("all");
            setVehicleFuel("all");
            setDishDietary("all");
            setCity("");
            setRadius("no_radius");
            setMinRating(0);
            setVerifiedOnly(false);
            setSortBy("featured");
            syncUrlParams({ type: isIntentLocked && intentConfig ? intentConfig.discoveryType : "all", city: "", category: null, subcategory: null, q: "", brand: "all" });
          }}
          className="text-xs font-semibold text-amber-600 hover:text-amber-700 transition-colors cursor-pointer"
        >
          Clear all
        </button>
      </div>

      {/* 0. Mobile Search, Location, Radius, Rating & Sort (moved from top bar on mobile) */}
      {isMobile && (
        <div className="space-y-2.5 pb-2 border-b border-slate-200">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Keyword Search</label>
            <div className="relative">
              <Search className="size-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={productNameSearch}
                onChange={(e) => setProductNameSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    syncUrlParams({ q: productNameSearch });
                    performSearch();
                    setMobileFiltersOpen(false);
                  }
                }}
                placeholder="Search listings, products, services..."
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 outline-none focus:bg-white focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1 col-span-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">Location</label>
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={detectingLoc}
                  className="text-[11px] font-bold text-emerald-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <LocateFixed className="size-3" />
                  <span>{detectingLoc ? "Detecting..." : "Use GPS"}</span>
                </button>
              </div>
              <div className="relative flex items-center">
                <MapPin className="size-3.5 text-blue-600 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  list="explore-mobile-location-options"
                  value={selectedLocationLabel || city || ""}
                  onChange={(e) => selectExploreLocation(e.target.value || "All Locations")}
                  placeholder="All Locations or city..."
                  className="w-full h-9 pl-8 pr-7 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 outline-none focus:bg-white"
                />
                {(selectedLocationLabel || city) && (
                  <button
                    type="button"
                    onClick={() => selectExploreLocation("All Locations")}
                    className="absolute right-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Clear location"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
                <datalist id="explore-mobile-location-options">
                  {availableLocations.map((loc) => (
                    <option key={loc.id} value={loc.name} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Radius</label>
              <select
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
                className="w-full h-9 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 px-2.5 outline-none cursor-pointer"
              >
                <option value="no_radius">No radius</option>
                <option value="5">5 km</option>
                <option value="10">10 km</option>
                <option value="25">25 km</option>
                <option value="50">50 km</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Rating</label>
              <select
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
                className="w-full h-9 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 px-2.5 outline-none cursor-pointer"
              >
                <option value="0">All</option>
                <option value="4.5">4.5+ ★</option>
                <option value="4.0">4.0+ ★</option>
                <option value="3.5">3.5+ ★</option>
              </select>
            </div>

            <div className="space-y-1 col-span-2">
              <label className="text-xs font-semibold text-slate-700">Sort By</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full h-9 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 px-2.5 outline-none cursor-pointer"
              >
                <option value="featured">Name / Featured</option>
                <option value="name_asc">Name (A-Z)</option>
                <option value="name_desc">Name (Z-A)</option>
                <option value="rating_desc">Highest Rated</option>
                <option value="newest">Newest</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* 1. Listing Type / Active Intent Mode */}
      {isIntentLocked && intentConfig ? (
        <div className="p-3 rounded-xl bg-sky-50/90 border border-sky-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              Focused Portal Mode
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              {intentConfig.modeBadge}
            </span>
          </div>
          <p className="text-xs text-slate-700 font-medium">
            Showing only <strong>{intentConfig.shortLabel}</strong> categories, search &amp; filters.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={async () => {
              await clearActiveIntent();
              setSelectedBusinessCategoryId(null);
              setSelectedCategoryId(null);
              setSelectedSubcategoryId(null);
              router.push("/#intent-marketplace-hub");
            }}
            className="w-full h-8 text-xs font-bold border-sky-300 text-[#0066EE] hover:bg-white gap-1.5 cursor-pointer"
          >
            <RefreshCw className="size-3.5" />
            <span>Change Mode</span>
          </Button>
        </div>
      ) : (
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
          <span>Listing Type</span>
          <span className="text-[10px] text-slate-400 font-normal">
            {DEFAULT_ALL_VERTICALS.length} available
          </span>
        </label>
        <div className="relative">
          <select
            value={activeType}
            onChange={(e) => {
              const newType = e.target.value as any;
              setActiveType(newType);
              setSelectedCategoryId(null);
              setSelectedCategoryName("");
              setSelectedCategorySlug("");
              setSelectedSubcategoryId(null);
              setSelectedSubcategoryName("");
              setSelectedSubcategorySlug("");

              const reqSlug = getRequiredBusinessCategorySlug(newType) || VERTICAL_DEFAULT_BUSINESS_CATEGORY[newType];
              if (reqSlug) {
                const matchedBc = businessCategories.find((b) => b.slug === reqSlug || b.slug?.includes(reqSlug));
                if (matchedBc) {
                  setSelectedBusinessCategoryId(matchedBc.id);
                  if (newType === "business") {
                    setSelectedCategoryId(matchedBc.id);
                    setSelectedCategoryName(matchedBc.name);
                    setSelectedCategorySlug(matchedBc.slug || reqSlug);
                  }
                  syncUrlParams({ type: newType, category: null, subcategory: null });
                  return;
                }
              } else {
                // Unrestricted listing types (business, product, service, professional, course, job, event) show all business categories by default
                setSelectedBusinessCategoryId(null);
              }
              syncUrlParams({ type: newType, category: null, subcategory: null });
            }}
            className="w-full h-10 rounded-xl bg-slate-50 hover:bg-slate-100/70 border border-slate-200 text-slate-900 text-xs px-3 pr-8 focus:outline-none focus:bg-white focus:border-blue-500 font-medium cursor-pointer transition-all appearance-none"
          >
            {activeType === "all" && (
              <option value="all">All Listing Types</option>
            )}
            {DEFAULT_ALL_VERTICALS.map((v) => (
              <option key={v.type} value={v.type}>
                {v.label}
              </option>
            ))}
          </select>
          <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400 pointer-events-none" />
        </div>
      </div>
      )}

      {/* 1b. Intent-Specific Quick Filters */}
      {activeType === "job" && (
        <div className="space-y-2.5 pt-2 border-t border-slate-200">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Job Type / Work Mode</label>
            <select
              value={jobWorkMode}
              onChange={(e) => setJobWorkMode(e.target.value)}
              className="w-full h-9 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-xs px-3 outline-none cursor-pointer"
            >
              <option value="all">All Job Types</option>
              <option value="Full-time">Full-time</option>
              <option value="Part-time">Part-time</option>
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="On-site">On-site</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Experience</label>
            <select
              value={jobExperience}
              onChange={(e) => setJobExperience(e.target.value)}
              className="w-full h-9 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-xs px-3 outline-none cursor-pointer"
            >
              <option value="all">All Experience</option>
              <option value="Fresher">Fresher / Entry</option>
              <option value="1-3">1–3 Years</option>
              <option value="3-5">3–5 Years</option>
              <option value="5+">5+ Years / Senior</option>
            </select>
          </div>
        </div>
      )}

      {activeType === "property" && (
        <div className="space-y-1 pt-2 border-t border-slate-200">
          <label className="text-xs font-semibold text-slate-700">Property Purpose</label>
          <select
            value={propertyPurpose}
            onChange={(e) => setPropertyPurpose(e.target.value)}
            className="w-full h-9 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-xs px-3 outline-none cursor-pointer"
          >
            <option value="all">Buy &amp; Rent</option>
            <option value="sale">Buy / Sale</option>
            <option value="rent">Rent / Lease</option>
          </select>
        </div>
      )}

      {activeType === "vehicle" && (
        <div className="space-y-1 pt-2 border-t border-slate-200">
          <label className="text-xs font-semibold text-slate-700">Fuel Type</label>
          <select
            value={vehicleFuel}
            onChange={(e) => setVehicleFuel(e.target.value)}
            className="w-full h-9 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-xs px-3 outline-none cursor-pointer"
          >
            <option value="all">All Fuel Types</option>
            <option value="Petrol">Petrol</option>
            <option value="Diesel">Diesel</option>
            <option value="Electric">Electric</option>
            <option value="CNG">CNG / Hybrid</option>
          </select>
        </div>
      )}

      {activeType === "dish" && (
        <div className="space-y-1 pt-2 border-t border-slate-200">
          <label className="text-xs font-semibold text-slate-700">Dietary Preference</label>
          <select
            value={dishDietary}
            onChange={(e) => setDishDietary(e.target.value)}
            className="w-full h-9 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-xs px-3 outline-none cursor-pointer"
          >
            <option value="all">All Dishes</option>
            <option value="veg">Pure Veg</option>
            <option value="non-veg">Non-Veg</option>
          </select>
        </div>
      )}

      {/* 2. Business Category Filter - Platform mode only */}
      {!isBusinessMode && (
        <div className="space-y-2 pt-2 border-t border-slate-200">
          <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
            <span>Business Category</span>
            {availableBusinessCategories.length === 1 && (
              <span className="text-[10px] text-emerald-600 font-semibold">
                {DEFAULT_ALL_VERTICALS.find((v) => v.type === activeType)?.label || activeType} Only
              </span>
            )}
          </label>
          <div className="relative">
            {loadingCategories && businessCategories.length === 0 ? (
              <div className="w-full h-10 rounded-xl bg-slate-100 border border-slate-200 animate-pulse flex items-center px-3 text-xs text-slate-400 font-medium">
                Loading categories...
              </div>
            ) : (
              <>
                <select
                  value={effectiveBusinessCategoryId || ""}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : null;
                    setSelectedBusinessCategoryId(val);
                    setSelectedCategoryId(val);
                    setSelectedSubcategoryId(null);
                    setSelectedSubcategoryName("");
                    setSelectedSubcategorySlug("");
                    if (val) {
                      const cat = businessCategories.find((c) => c.id === val);
                      const catName = cat ? cat.name : "";
                      const catSlug = cat ? (cat.slug || cat.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")) : "";
                      setSelectedCategoryName(catName);
                      setSelectedCategorySlug(catSlug);

                      // Rules 2-6: Check if current activeType is restricted and incompatible with this business category.
                      // If incompatible, automatically change Listing Type to Business ("business")!
                      let nextType = activeType;
                      if (
                        activeType !== "all" &&
                        !isListingTypeAllowedForBusinessCategory(activeType, catSlug)
                      ) {
                        nextType = "business";
                        setActiveType("business");
                      }
                      syncUrlParams({ type: nextType, businessCategory: catSlug || catName, category: catSlug || catName, subcategory: null });
                    } else {
                      setSelectedCategoryName("");
                      setSelectedCategorySlug("");
                      syncUrlParams({ businessCategory: null, category: null, subcategory: null });
                    }
                  }}
                  className="w-full h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-xs px-3 pr-8 focus:outline-none focus:bg-white cursor-pointer appearance-none font-medium"
                >
                  {availableBusinessCategories.length > 1 && (
                    <option value="">
                      {availableBusinessCategories.length > 0
                        ? `All Business Categories (${availableBusinessCategories.length})`
                        : "All Business Categories"}
                    </option>
                  )}
                  {availableBusinessCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400 pointer-events-none" />
              </>
            )}
          </div>
        </div>
      )}

      {/* 3. Category / Subcategory Filter for Selected Listing Type */}
      <div className="space-y-2 pt-2 border-t border-slate-200">
        <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
          <span>
            {activeType === "product"
              ? "Product Category"
              : activeType === "course"
                ? "Course Category"
                : activeType === "job"
                  ? "Job Category"
                  : activeType === "property"
                    ? "Property Category"
                    : activeType === "vehicle"
                      ? "Vehicle Category"
                      : activeType === "event"
                        ? "Event Category"
                        : activeType === "financial"
                          ? "Financial Category"
                          : activeType === "dish"
                            ? "Dish Category"
                            : activeType === "room"
                              ? "Room Category"
                              : activeType === "places" || activeType === "place"
                                ? "Place Category"
                                : activeType === "professional"
                                  ? "Profession Category"
                                  : activeType === "service"
                                    ? "Service Category"
                                    : "Subcategory"}
          </span>
          {typeCategories.length > 0 && (
            <span className="text-[10px] text-slate-400 font-normal">
              ({typeCategories.length})
            </span>
          )}
        </label>

        {loadingTypeCategories && typeCategories.length === 0 ? (
          <div className="w-full h-10 rounded-xl bg-slate-100 border border-slate-200 animate-pulse flex items-center px-3 text-xs text-slate-400 font-medium">
            Loading categories...
          </div>
        ) : typeCategories.length > 0 ? (
          <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => {
                setSelectedSubcategoryId(null);
                setSelectedSubcategoryName("");
                setSelectedSubcategorySlug("");
                const bc = isBusinessMode ? undefined : businessCategories.find((b) => b.id === effectiveBusinessCategoryId);
                const isDedicatedVertical = ["property", "vehicle", "event", "financial", "dish", "room", "places"].includes(activeType);
                const baseSlug = isBusinessMode || isDedicatedVertical ? "" : (bc?.slug || "");
                setSelectedCategoryId(isBusinessMode ? null : effectiveBusinessCategoryId);
                setSelectedCategorySlug(baseSlug);
                setSelectedCategoryName(isBusinessMode || isDedicatedVertical ? "" : (bc?.name || ""));
                syncUrlParams({ category: baseSlug || null, subcategory: null });
              }}
              className={cn(
                "w-full text-left text-xs px-3 py-1.5 rounded-lg transition-colors flex items-center justify-between cursor-pointer",
                !selectedSubcategoryId && !selectedSubcategorySlug && !(selectedCategorySlug && (isBusinessMode || selectedCategoryId !== effectiveBusinessCategoryId))
                  ? "bg-amber-100 text-amber-900 font-semibold"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              )}
            >
              <span>All {activeType === "product" ? "Product Categories" : activeType === "job" ? "Job Categories" : activeType === "property" ? "Property Categories" : activeType === "vehicle" ? "Vehicle Categories" : activeType === "course" ? "Course Categories" : activeType === "event" ? "Event Categories" : activeType === "financial" ? "Financial Categories" : activeType === "dish" ? "Dish Categories" : activeType === "room" ? "Room Categories" : activeType === "places" || activeType === "place" ? "Place Categories" : activeType === "professional" ? "Profession Categories" : activeType === "service" ? "Service Categories" : "Subcategories"}</span>
              <span className="text-[10px] text-slate-400">({typeCategories.length})</span>
            </button>

            {typeCategories.map((cat) => {
              const catSlug = cat.slug || slugify(cat.name);
              const isSelected =
                selectedSubcategoryId === cat.id ||
                (selectedCategoryId === cat.id && !selectedSubcategoryId) ||
                selectedSubcategorySlug === catSlug ||
                (selectedCategorySlug === catSlug && !selectedSubcategorySlug);

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedSubcategoryId(cat.id);
                    setSelectedSubcategoryName(cat.name);
                    setSelectedSubcategorySlug(catSlug);
                    syncUrlParams({ subcategory: catSlug });
                  }}
                  className={cn(
                    "w-full text-left text-xs px-3 py-1.5 rounded-lg transition-colors flex items-center justify-between cursor-pointer",
                    isSelected
                      ? "bg-amber-100 text-amber-900 font-semibold"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  <span className="truncate">{cat.name}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="text-xs text-slate-400 italic py-1">
            No categories found for this listing type
          </div>
        )}
      </div>

      {/* Brand Filter (if products available) */}
      {activeType === "product" && availableBrands.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-200">
          <label className="text-xs font-semibold text-slate-700">Brand</label>
          <select
            value={selectedBrand}
            onChange={(e) => {
              setSelectedBrand(e.target.value);
              syncUrlParams({ brand: e.target.value });
            }}
            className="w-full h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-xs px-3 focus:outline-none focus:bg-white cursor-pointer"
          >
            <option value="all">All Brands ({availableBrands.length})</option>
            {availableBrands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Verified Only Toggle */}
      <div className="pt-2 border-t border-slate-200">
        <label className="flex items-center justify-between cursor-pointer text-xs text-slate-700 font-medium">
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-emerald-600" />
            Verified Listings Only
          </span>
          <input
            type="checkbox"
            checked={verifiedOnly}
            onChange={(e) => setVerifiedOnly(e.target.checked)}
            className="rounded border-slate-300 text-amber-500 focus:ring-amber-500 size-4 cursor-pointer"
          />
        </label>
      </div>

      {isMobile && (
        <div className="pt-3 border-t border-slate-200 sticky bottom-0 bg-white pb-1">
          <Button
            type="button"
            onClick={() => setMobileFiltersOpen(false)}
            className="w-full h-11 rounded-xl bg-[#0070f3] hover:bg-blue-600 text-white font-bold text-xs shadow-md cursor-pointer"
          >
            Show {totalFilteredCount} Results
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50/50 text-slate-900 flex flex-col">
      <div className="w-full py-6 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-6 flex-1">
        {/* 1. Hero Section with Panoramic Skyline & Floating Search Bar */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-sky-100/90 via-sky-50 to-blue-100/70 border border-sky-200/70 p-6 sm:p-10 shadow-xs">
          {/* Right scenic overlay */}
          <div className="absolute right-0 top-0 bottom-0 w-2/5 opacity-25 pointer-events-none overflow-hidden hidden md:block">
            <div className="absolute inset-0 bg-gradient-to-r from-sky-50 via-transparent to-transparent z-10" />
            <img
              src="/images/hero-books.jpg"
              alt="Scenic Skyline"
              className="w-full h-full object-cover object-right"
            />
          </div>

          <div className="relative z-10 max-w-4xl lg:max-w-5xl space-y-2">
            {/* Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
              <Link href="/" className="hover:text-blue-600 transition-colors">Home</Link>
              <ChevronRight className="size-3 text-slate-400" />
              <button
                type="button"
                onClick={() => {
                  setActiveType("all");
                  setSelectedBusinessCategoryId(null);
                  setSelectedCategoryId(null);
                  setSelectedCategoryName("");
                  setSelectedCategorySlug("");
                  setSelectedSubcategoryId(null);
                  setSelectedSubcategoryName("");
                  setSelectedSubcategorySlug("");
                  syncUrlParams({ type: "all", category: null, subcategory: null });
                }}
                className="hover:text-blue-600 transition-colors capitalize font-medium cursor-pointer"
              >
                {getVerticalLabel(activeType)}
              </button>
              {effectiveFullLocation && (
                <>
                  <ChevronRight className="size-3 text-slate-400" />
                  <span className="text-slate-700 font-medium">{effectiveFullLocation}</span>
                </>
              )}
              {(selectedCategoryName || selectedSubcategoryName) && (
                <>
                  <ChevronRight className="size-3 text-slate-400" />
                  <span className="text-blue-600 font-bold">{selectedSubcategoryName || selectedCategoryName}</span>
                </>
              )}
            </nav>

            <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight leading-tight sm:whitespace-nowrap truncate">
              {selectedSubcategoryName || selectedCategoryName || getVerticalLabel(activeType)}
              {effectiveFullLocation ? ` in ${effectiveFullLocation}` : ""}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {getSubtitle()}
            </p>
            {isIntentLocked && intentConfig && (
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  <span>{intentConfig.modeBadge} Active</span>
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await clearActiveIntent();
                    setSelectedBusinessCategoryId(null);
                    setSelectedCategoryId(null);
                    setSelectedSubcategoryId(null);
                    router.push("/#intent-marketplace-hub");
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white hover:bg-sky-50 border border-sky-200 text-[#0066EE] text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                >
                  <RefreshCw className="size-3" />
                  <span>Change Mode</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 2. Unified 1-Row Search & Filter Controls Bar (Hidden on Mobile; moved into bottom Filter Icon Drawer) */}
        {activeType !== "professional" && (
          <div className="hidden md:flex bg-white rounded-2xl shadow-xs border border-slate-200/90 p-2 md:flex-wrap lg:flex-nowrap items-center gap-2">
            {/* 1. First: Keyword Search Box */}
            <div className="relative flex-1 w-full min-w-[200px]">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
              <input
                type="text"
                placeholder={`Search ${activeType === "product" ? "products, brands or stores..." : activeType === "job" ? "jobs, roles or companies..." : activeType === "course" ? "courses, subjects or institutes..." : "all listings, products, services..."}`}
                value={productNameSearch}
                onChange={(e) => setProductNameSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    syncUrlParams({ q: productNameSearch });
                    performSearch();
                  }
                }}
                className="w-full h-10 pl-10 pr-3 bg-transparent text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none font-medium"
              />
            </div>

            {/* 2. Google Places Worldwide Location Selector */}
            <div ref={locBoxRef} className="relative shrink-0 w-full sm:w-auto sm:min-w-[210px]">
              <div
                onClick={() => setLocDropdownOpen(true)}
                className="flex items-center gap-1.5 h-10 px-2.5 bg-slate-50 border border-slate-200/80 focus-within:border-amber-400 focus-within:bg-white rounded-xl transition-colors cursor-text"
              >
                <MapPin className="size-3.5 text-blue-600 shrink-0" />
                <input
                  type="text"
                  value={locDropdownOpen ? locSearchInput : (selectedLocationLabel || city || "")}
                  placeholder={selectedLocationLabel || city || "Where are you now?"}
                  onFocus={() => setLocDropdownOpen(true)}
                  onChange={(e) => {
                    setLocSearchInput(e.target.value);
                    if (!locDropdownOpen) setLocDropdownOpen(true);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-800 placeholder:text-slate-700 focus:outline-none w-full min-w-[115px] pr-1"
                  aria-label="Filter by location"
                />
                {locLoading ? (
                  <Loader2 className="size-3.5 text-amber-500 animate-spin shrink-0" />
                ) : (selectedLocationLabel || city) ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      selectExploreLocation("All Locations");
                    }}
                    className="p-0.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                    title="Clear location (All Locations)"
                    aria-label="Clear location"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLocDropdownOpen((prev) => !prev);
                  }}
                  className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                  aria-label="Toggle location suggestions"
                >
                  <ChevronDown className="size-3.5" />
                </button>
              </div>

              {locDropdownOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-full sm:w-[320px] rounded-2xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
                  <div className="p-1.5 border-b border-slate-100 space-y-1">
                    <button
                      type="button"
                      onClick={handleUseCurrentLocation}
                      disabled={detectingLoc}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-700 font-bold"
                    >
                      <span className="flex items-center gap-2">
                        {detectingLoc ? (
                          <Loader2 className="size-3.5 animate-spin text-emerald-600 shrink-0" />
                        ) : (
                          <LocateFixed className="size-3.5 text-emerald-600 shrink-0" />
                        )}
                        <span>{detectingLoc ? "Detecting location..." : "Use Current Location"}</span>
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600">GPS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => selectExploreLocation("All Locations")}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                        !city ? "bg-blue-50 text-blue-700 font-bold" : "text-slate-700 hover:bg-slate-50 font-semibold"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Globe className="size-3.5 text-blue-600 shrink-0" />
                        <span>All Locations</span>
                      </span>
                      {!city && <CheckCircle2 className="size-3.5 text-blue-600 shrink-0" />}
                    </button>
                  </div>

                  {locSearchInput.trim().length >= 2 ? (
                    <div className="max-h-64 overflow-y-auto py-1">
                      <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-100">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600 flex items-center gap-1.5">
                          <Globe className="size-3" />
                          Worldwide Suggestions
                        </span>
                        <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700">
                          Google Places
                        </span>
                      </div>
                      {locLoading ? (
                        <div className="px-3 py-4 text-xs text-slate-400 flex items-center gap-2">
                          <Loader2 className="size-3.5 animate-spin text-amber-500" />
                          <span>Searching locations...</span>
                        </div>
                      ) : locSuggestions.length > 0 ? (
                        locSuggestions.map((item) => (
                          <button
                            key={item.id || item.place_id}
                            type="button"
                            onClick={async () => {
                              const fallbackLabel =
                                item.name || (item.description ? item.description.split(",")[0].trim() : "");
                              const resolved = await resolveLocationSelectionDetails(item);
                              selectExploreLocation(
                                resolved.label || fallbackLabel,
                                resolved.coords,
                                resolved.city || extractCleanCity(fallbackLabel)
                              );
                            }}
                            className="w-full flex items-start gap-2.5 px-3 py-2 text-left hover:bg-amber-50/60 transition-colors cursor-pointer"
                          >
                            <div className="h-7 w-7 rounded-lg bg-amber-50 flex items-center justify-center shrink-0 mt-0.5">
                              <MapPin className="size-3.5 text-amber-600" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-slate-900 truncate">{item.name}</div>
                              {(item.secondary_text || item.description) && (
                                <div className="text-[11px] text-slate-500 truncate">
                                  {item.secondary_text || item.description}
                                </div>
                              )}
                            </div>
                          </button>
                        ))
                      ) : (
                        <div className="px-3 py-3 text-xs text-slate-400">
                          No matching locations found.
                        </div>
                      )}
                    </div>
                  ) : availableLocations.length > 0 ? (
                    <div className="max-h-56 overflow-y-auto py-1">
                      <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Popular Locations
                      </div>
                      {availableLocations.map((loc) => (
                        <button
                          key={loc.id}
                          type="button"
                          onClick={async () => {
                            const known = findCityCoordinates(loc.name);
                            if (known) {
                              selectExploreLocation(loc.name, { lat: known.lat, lng: known.lng }, loc.name);
                              return;
                            }
                            const resolved = await resolveLocationSelectionDetails({ name: loc.name });
                            selectExploreLocation(
                              resolved.label || loc.name,
                              resolved.coords,
                              resolved.city || loc.name
                            );
                          }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                            (selectedLocationLabel || city).toLowerCase() === loc.name.toLowerCase()
                              ? "bg-blue-50 text-blue-700 font-bold"
                              : "text-slate-700 hover:bg-slate-50 font-medium"
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <MapPin className="size-3 text-slate-400 shrink-0" />
                            <span className="truncate">{loc.name}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* 3. Radius Filter */}
            <div className="flex items-center gap-1 h-10 px-2.5 bg-slate-50 border border-slate-200/80 rounded-xl shrink-0 text-xs w-full sm:w-auto">
              <span className="text-slate-400 font-normal text-xs">Radius</span>
              <select
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
                className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer appearance-none pr-3 text-xs"
              >
                <option value="no_radius">No radius</option>
                <option value="5">5 km</option>
                <option value="10">10 km</option>
                <option value="25">25 km</option>
                <option value="50">50 km</option>
              </select>
              <ChevronDown className="size-3 text-slate-400 pointer-events-none -ml-2" />
            </div>

            {/* 4. Rating Filter */}
            <div className="flex items-center gap-1 h-10 px-2.5 bg-slate-50 border border-slate-200/80 rounded-xl shrink-0 text-xs w-full sm:w-auto">
              <span className="text-slate-400 font-normal text-xs">Rating</span>
              <select
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
                className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer appearance-none pr-3 text-xs"
              >
                <option value="0">All</option>
                <option value="4.5">4.5+ ★</option>
                <option value="4.0">4.0+ ★</option>
                <option value="3.5">3.5+ ★</option>
              </select>
              <ChevronDown className="size-3 text-slate-400 pointer-events-none -ml-2" />
            </div>

            {/* 5. Sort Filter */}
            <div className="flex items-center gap-1 h-10 px-2.5 bg-slate-50 border border-slate-200/80 rounded-xl shrink-0 text-xs w-full sm:w-auto">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer appearance-none pr-3 text-xs"
              >
                <option value="featured">Sort: Name / Featured</option>
                <option value="name_asc">Name (A-Z)</option>
                <option value="name_desc">Name (Z-A)</option>
                <option value="rating_desc">Highest Rated</option>
                <option value="newest">Newest</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
              <ChevronDown className="size-3 text-slate-400 pointer-events-none -ml-2" />
            </div>

            {/* 6. Blue Search Button */}
            <button
              type="button"
              onClick={() => {
                syncUrlParams({ q: productNameSearch });
                performSearch();
              }}
              className="h-10 px-5 rounded-xl bg-[#0070f3] hover:bg-blue-600 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs shrink-0 w-full sm:w-auto cursor-pointer"
            >
              <Search className="size-3.5" />
              <span>Search</span>
            </button>
          </div>
        )}

        {/* 3. Top Listing Advertisement Spot */}
        <PortalBannerAd
          section={adSection}
          placement="top"
          pageKind="listing"
          city={city || null}
          area={locality || null}
          businessCategoryId={selectedBusinessCategoryId}
          categoryId={selectedCategoryId}
          subcategoryId={selectedSubcategoryId}
          hideFallback
        />

        {/* 5. Two-Column Layout: Grid on Left, Filters Sidebar on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Content Column */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-8">

            {/* Results Content */}
            {loading ? (
              <div className="space-y-6">
                <div className="h-6 w-56 bg-slate-200 animate-pulse rounded-md" />
                <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" : "grid grid-cols-1 gap-4"}>
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div
                      key={i}
                      className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs animate-pulse flex flex-col justify-between"
                    >
                      <div>
                        <div className="h-44 w-full bg-slate-200" />
                        <div className="p-4 space-y-3">
                          <div className="h-4 bg-slate-200 rounded-md w-3/4" />
                          <div className="h-3 bg-slate-100 rounded-md w-1/2" />
                          <div className="flex items-center gap-2 pt-1">
                            <div className="h-4 w-12 bg-amber-100 rounded-md" />
                            <div className="h-3 w-20 bg-slate-100 rounded-md" />
                          </div>
                        </div>
                      </div>
                      <div className="p-4 pt-0 border-t border-slate-100 flex items-center justify-between gap-2 mt-2">
                        <div className="h-9 w-full bg-slate-100 rounded-xl" />
                        <div className="h-9 w-20 bg-slate-200 rounded-xl" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-8">
                {/* Section: Businesses & Places to Visit */}
                {(activeType === "all" || activeType === "business" || activeType === "places" || activeType === "place") && filteredBusinesses.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                        {activeType === "places" || activeType === "place" ? (
                          <MapPin className="size-5 text-blue-600" />
                        ) : (
                          <Building2 className="size-5 text-blue-600" />
                        )}
                        {activeType === "places" || activeType === "place"
                          ? `Places to Visit (${filteredBusinesses.length})`
                          : `Businesses & Establishments (${filteredBusinesses.length})`}
                      </h2>
                      {firstVisibleSection === "business" && matchingCountBadge}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {filteredBusinesses.map((biz) => {
                        const favKey = `business-${biz.id}`;
                        const isFavorited = favorites.has(favKey);
                        const whatsappClean = (biz.whatsapp || biz.phone || "").replace(/[^0-9]/g, "");
                        const bizUrl = buildBusinessSeoUrl(biz);

                        return (
                          <div
                            key={biz.id}
                            onClick={() => router.push(bizUrl)}
                            className="bg-white border border-slate-200 hover:border-slate-300 rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between group cursor-pointer"
                          >
                            <div>
                              {/* Top Image Banner with Category Badge */}
                              <div className="relative h-44 w-full bg-slate-100 overflow-hidden">
                                <Link href={bizUrl} className="block w-full h-full">
                                  <img
                                    src={(biz as any).cover_url || (biz as any).banner_url || biz.logo_url || biz.default_image_url || "/images/hero-deer.jpg"}
                                    alt={biz.name}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                </Link>
                                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
                                <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-md text-slate-800 text-[11px] font-semibold px-2.5 py-1 rounded-full border border-slate-200 shadow-xs">
                                  {biz.category_name || biz.business_type || "Business"}
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleFavorite(biz);
                                  }}
                                  className={`absolute top-3 right-3 p-1.5 rounded-full backdrop-blur-md transition-colors cursor-pointer ${isFavorited
                                    ? "bg-rose-50 text-rose-600 border border-rose-200"
                                    : "bg-white/80 text-slate-600 hover:text-rose-600 border border-slate-200"
                                    }`}
                                  title={isFavorited ? "Remove from favorites" : "Save to favorites"}
                                >
                                  <Heart className={`size-4 ${isFavorited ? "fill-rose-600" : ""}`} />
                                </button>
                              </div>

                              {/* Body Info */}
                              <div className="p-4 space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <Link href={buildBusinessSeoUrl(biz)} className="flex-1 min-w-0">
                                    <h3 className="text-base font-bold text-slate-900 group-hover:text-amber-600 transition-colors cursor-pointer truncate">
                                      {biz.name}
                                    </h3>
                                  </Link>
                                  {biz.is_verified && (
                                    <VerifiedBadge
                                      verifiedAt={biz.verified_at}
                                      label="Verified"
                                      variant="outline"
                                      className="bg-emerald-50 text-emerald-700 border-emerald-200 px-1.5 py-0 shrink-0"
                                    />
                                  )}
                                </div>

                                {/* Rating & Reviews */}
                                <div className="flex items-center justify-between text-xs text-slate-500">
                                  <div className="flex items-center gap-1">
                                    <Star className="size-3.5 fill-amber-400 text-amber-400" />
                                    <span className="font-bold text-slate-900">{Number(biz.avg_rating) > 0 ? biz.avg_rating : "4.8"}</span>
                                    <span className="text-slate-500">({Number(biz.review_count) > 0 ? biz.review_count : 12} reviews)</span>
                                  </div>
                                  <div className="flex items-center gap-1 text-slate-500 text-xs">
                                    <MapPin className="size-3 text-amber-500 shrink-0" />
                                    <span className="truncate max-w-[120px]">{biz.city || "Available"}</span>
                                  </div>
                                </div>

                                {/* About snippet */}
                                {biz.about && (
                                  <p className="text-slate-600 text-xs line-clamp-2">
                                    {biz.about}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Footer Actions */}
                            <div className="p-4 pt-3 border-t border-slate-100 mt-2">
                              <ListingQuickActions
                                stopPropagation
                                phone={biz.phone}
                                whatsapp={biz.whatsapp || biz.phone}
                                email={biz.email}
                                whatsappText={`Hi ${biz.name}, I found your profile on 143Panda and would like to enquire.`}
                                emailSubject={`Enquiry: ${biz.name}`}
                                onEnquiry={() => {
                                  setEnquiryModalItem({ ...biz, resultType: "business", businessId: biz.id });
                                  setEnquiryForm({
                                    name: user?.full_name || "",
                                    email: user?.email || "",
                                    phone: user?.phone || "",
                                    message: `Hi ${biz.name}, I would like to enquire about your products and services.`,
                                    preferredDate: "",
                                    preferredTime: "",
                                  });
                                }}
                                cartItem={{
                                  id: `biz_${biz.id}`,
                                  name: biz.name,
                                  business_id: Number(biz.id) || null,
                                  business_name: biz.name,
                                  business_slug: biz.slug || null,
                                  item_type: "service",
                                  vertical_type: "business",
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Section: Professionals */}
                {(activeType === "all" || activeType === "professional") && filteredProfessionals.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                        <Briefcase className="size-5 text-purple-600" />
                        Top Professionals & Consultants ({filteredProfessionals.length})
                      </h2>
                      {firstVisibleSection === "professional" && matchingCountBadge}
                    </div>

                    <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" : "grid grid-cols-1 gap-4"}>
                      {filteredProfessionals.map((pro) => {
                        const favKey = `professional-${pro.id}`;
                        const isFavorited = favorites.has(favKey);
                        const proUrl = buildProfessionalSeoUrl(pro);

                        return (
                          <div
                            key={pro.id}
                            onClick={() => router.push(proUrl)}
                            className={cn(
                              "bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex justify-between group cursor-pointer",
                              viewMode === "grid" ? "flex-col" : "flex-col sm:flex-row sm:items-center gap-4"
                            )}
                          >
                            <div className={cn("min-w-0", viewMode === "list" && "flex-1")}>
                              {/* Top row: Avatar + Info + Heart */}
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                  {/* Circular Avatar */}
                                  <Link href={proUrl} onClick={(e) => e.stopPropagation()} className="shrink-0">
                                    {pro.avatar_url ? (
                                      <img
                                        src={pro.avatar_url}
                                        alt={pro.name}
                                        className="size-14 rounded-full object-cover border-2 border-white shadow-xs shrink-0"
                                      />
                                    ) : (
                                      <div className="size-14 rounded-full bg-rose-100 text-rose-600 font-bold flex items-center justify-center shrink-0 text-base shadow-xs">
                                        {pro.name.slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                  </Link>

                                  {/* Name & Badges */}
                                  <div className="min-w-0 flex-1">
                                    <Link href={proUrl} onClick={(e) => e.stopPropagation()}>
                                      <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                                        {pro.name}
                                      </h3>
                                    </Link>

                                    {/* Verified Badge */}
                                    {pro.is_verified && (
                                      <div className="mt-1">
                                        <VerifiedBadge
                                          verifiedAt={pro.verified_at}
                                          label="Verified"
                                          variant="pill"
                                          icon="check"
                                        />
                                      </div>
                                    )}

                                    {/* Profession & Experience */}
                                    <div className="flex items-center gap-1.5 text-xs text-purple-700 font-medium mt-1.5 truncate">
                                      <Briefcase className="size-3.5 text-purple-600 shrink-0" />
                                      <span className="truncate">
                                        {pro.profession_type || pro.designation || "Professional"}
                                        {pro.experience_years ? ` • ${pro.experience_years} Years Experience` : ""}
                                      </span>
                                    </div>

                                    {/* Rating */}
                                    <div className="flex items-center gap-1 text-xs text-slate-500 font-medium mt-1">
                                      <Star className="size-3.5 fill-amber-400 text-amber-400 shrink-0" />
                                      <span className="font-bold text-slate-800">{pro.avg_rating || "0.0"}</span>
                                      <span className="text-slate-400">({pro.review_count || 0} reviews)</span>
                                    </div>

                                    {formatCombinedAddress(pro as any) && (
                                      <div className="flex items-start gap-1 text-[11px] text-slate-500 mt-1.5">
                                        <MapPin className="size-3 text-rose-500 shrink-0 mt-0.5" />
                                        <span className="line-clamp-2">{formatCombinedAddress(pro as any)}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Favorite Heart Button */}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleFavorite(pro);
                                  }}
                                  className="p-1 text-slate-400 hover:text-rose-600 transition-colors shrink-0 cursor-pointer"
                                  title={isFavorited ? "Remove from favorites" : "Save to favorites"}
                                >
                                  <Heart className={cn("size-4.5", isFavorited && "fill-rose-600 text-rose-600")} />
                                </button>
                              </div>
                            </div>

                            {/* Bottom Action Buttons: Call, WhatsApp, Email, Send Enquiry */}
                            <div className={cn(
                              "flex flex-col gap-2 border-t border-slate-100 pt-3 mt-3",
                              viewMode === "list" ? "sm:border-t-0 sm:pt-0 sm:mt-0 sm:w-56 shrink-0" : "w-full"
                            )}>
                              {(() => {
                                const openProEnquiry = () => {
                                  setEnquiryModalItem({ ...pro, resultType: "professional", professionalId: pro.id });
                                  setEnquiryForm({
                                    name: user?.full_name || "",
                                    email: user?.email || "",
                                    phone: user?.phone || "",
                                    message: `Hi ${pro.name}, I would like to consult with you. Please share your availability and consultation details.`,
                                    preferredDate: "",
                                    preferredTime: "",
                                  });
                                };
                                return (
                                  <ListingQuickActions
                                    stopPropagation
                                    phone={pro.phone}
                                    whatsapp={pro.whatsapp || pro.phone}
                                    email={pro.email}
                                    whatsappText={`Hi ${pro.name}, I would like to consult with you.`}
                                    emailSubject={`Consultation Enquiry: ${pro.name}`}
                                    onEnquiry={openProEnquiry}
                                    onEnquiryEmailFallback={openProEnquiry}
                                    cartItem={{
                                      id: `pro_${pro.id}`,
                                      name: pro.name,
                                      price: Number(pro.price || 0),
                                      image_url: pro.avatar_url || pro.default_image_url,
                                      brand: pro.profession_type || pro.designation || "Professional Consultation",
                                      unit: "Session",
                                      professional_id: pro.id,
                                      business_name: pro.name,
                                      item_type: "service",
                                      vertical_type: "professional",
                                    }}
                                  />
                                );
                              })()}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Section: Products */}
                {(activeType === "all" || activeType === "product") && filteredProducts.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                        <Package className="size-5 text-indigo-600" />
                        Featured Products & Master Catalog ({filteredProducts.length})
                      </h2>
                      {firstVisibleSection === "product" && matchingCountBadge}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {filteredProducts.map((prod) => {
                        const prodUrl = `/products/${prod.slug || prod.id}`;
                        const storeName = prod.seller_info?.business_name || prod.business_name || "Local Store";
                        const storeSlug = prod.seller_info?.business_slug || prod.business_slug;
                        const storeId = prod.seller_info?.business_id || prod.business_id;
                        const prodPrice = Number(prod.sale_price || prod.price || prod.discounted_price || prod.suggested_price || prod.suggested_price_inr || 0);
                        const regularPrice = prod.regular_price ? Number(prod.regular_price) : prod.suggested_max_price ? Number(prod.suggested_max_price) : null;
                        const hasDiscount = Boolean(regularPrice && regularPrice > prodPrice && prodPrice > 0);
                        const discountPercent = hasDiscount && regularPrice ? Math.round(((regularPrice - prodPrice) / regularPrice) * 100) : 0;
                        const savingsAmount = hasDiscount && regularPrice ? Math.round(regularPrice - prodPrice) : 0;
                        const stockQty = prod.stock_quantity ? Number(prod.stock_quantity) : null;
                        const prodImg = prod.default_image_url || prod.image_url;
                        const brandLabel = prod.brand_name || prod.brand || "";
                        const distText = formatItemDistance(prod);

                        return (
                          <Card
                            key={`${prod.id}-${prod.slug || ""}`}
                            onClick={() => router.push(prodUrl)}
                            className="py-0 gap-0 rounded-2xl border shadow-xs hover:shadow-md transition-all overflow-hidden bg-card cursor-pointer group flex flex-col justify-between"
                          >
                            <div>
                              <div className="relative aspect-16/10 bg-muted overflow-hidden">
                                <Link href={prodUrl} className="block w-full h-full">
                                  {prodImg ? (
                                    <img
                                      src={prodImg}
                                      alt={prod.name || prod.title}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center bg-indigo-50 text-indigo-600">
                                      <Package className="size-12 opacity-60" />
                                    </div>
                                  )}
                                </Link>
                                <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5" onClick={(ev) => ev.stopPropagation()}>
                                  <FavoriteHeartButton
                                    targetType="product"
                                    targetId={prod.id}
                                    businessId={Number(storeId) || null}
                                    title={prod.name || prod.title}
                                    subtitle={storeName}
                                    imageUrl={prodImg}
                                    targetUrl={prodUrl}
                                    price={prodPrice || null}
                                    businessName={storeName}
                                  />
                                  <Badge className="bg-emerald-600 text-white font-bold text-[10px] px-2 py-0.5 border-0">
                                    {stockQty ? `${stockQty} in Stock` : "In Stock"}
                                  </Badge>
                                </div>
                                {discountPercent > 0 && (
                                  <div className="absolute top-2.5 right-2.5 pointer-events-none">
                                    <Badge className="bg-amber-500 text-slate-950 font-bold text-[10px] px-2 py-0.5 border-0">
                                      {discountPercent}% OFF
                                    </Badge>
                                  </div>
                                )}
                                {prod.city && (
                                  <div className="absolute bottom-2.5 left-2.5 pointer-events-none">
                                    <Badge variant="secondary" className="bg-black/60 text-white backdrop-blur-xs text-[10px] px-2 py-0.5 flex items-center gap-1">
                                      <MapPin className="size-2.5" />
                                      {prod.city}
                                    </Badge>
                                  </div>
                                )}
                              </div>
                              <CardContent className="p-4 space-y-2">
                                <h3 className="font-bold text-slate-900 text-sm line-clamp-1 group-hover:text-indigo-600 transition-colors">
                                  <Link href={prodUrl}>{prod.name || prod.title}</Link>
                                </h3>
                                <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1 min-w-0">
                                    <Building2 className="size-3 text-slate-400 shrink-0" />
                                    {storeSlug || storeId ? (
                                      <Link
                                        href={storeSlug ? `/business/${storeSlug}` : `/business/${storeId}`}
                                        onClick={(ev) => ev.stopPropagation()}
                                        className="truncate font-medium text-slate-700 hover:text-indigo-600 hover:underline transition-colors"
                                      >
                                        {storeName}
                                      </Link>
                                    ) : (
                                      <span className="truncate font-medium text-slate-700">{storeName}</span>
                                    )}
                                  </div>
                                  {distText && (
                                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md shrink-0">
                                      {distText}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                                  <div className="flex items-baseline gap-2 flex-wrap">
                                    <span className="text-base font-black text-indigo-600">
                                      {prodPrice > 0 ? `₹${prodPrice.toLocaleString("en-IN")}` : "Price on Request"}
                                    </span>
                                    {hasDiscount && regularPrice && (
                                      <span className="text-xs text-slate-400 line-through">
                                        MRP ₹{regularPrice.toLocaleString("en-IN")}
                                      </span>
                                    )}
                                    {savingsAmount > 0 && (
                                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                                        Save ₹{savingsAmount.toLocaleString("en-IN")}
                                      </span>
                                    )}
                                    <span className="text-[11px] text-slate-500">/ {prod.unit || "piece"}</span>
                                  </div>
                                  <span className="bg-slate-100 text-slate-700 text-[11px] font-semibold px-2 py-0.5 rounded flex items-center gap-1 shrink-0">
                                    <Tag className="size-3" />
                                    {brandLabel || "Brand"}
                                  </span>
                                </div>
                              </CardContent>
                            </div>
                            <CardFooter className="p-3.5 px-4 !pt-3 border-t border-slate-100 mt-0">
                              <ListingQuickActions
                                stopPropagation
                                phone={prod.seller_info?.phone || prod.business_phone}
                                whatsapp={prod.seller_info?.whatsapp || prod.seller_info?.phone || prod.business_phone}
                                email={prod.seller_info?.email || prod.email}
                                whatsappText={`Hi, I am interested in buying "${prod.name || prod.title}".`}
                                emailSubject={`Product Enquiry: ${prod.name || prod.title}`}
                                cartItem={{
                                  id: `prod_${prod.id}`,
                                  name: prod.name || prod.title,
                                  price: prodPrice,
                                  image_url: prodImg,
                                  brand: brandLabel || storeName,
                                  unit: prod.unit || "piece",
                                  business_id: Number(storeId) || null,
                                  business_name: storeName,
                                  business_slug: storeSlug ? String(storeSlug) : null,
                                  item_type: "product",
                                  vertical_type: "product",
                                }}
                              />
                            </CardFooter>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Section: Services */}
                {(activeType === "all" || activeType === "service" || activeType === "financial") && filteredServices.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                        <Sparkles className="size-5 text-emerald-600" />
                        {activeType === "financial" ? `Financial Services (${filteredServices.length})` : `Featured Services & Master Services (${filteredServices.length})`}
                      </h2>
                      {firstVisibleSection === "service" && matchingCountBadge}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                      {filteredServices.map((srv) => (
                        <CompactServiceCard
                          key={`${srv.id}-${srv.slug || ""}`}
                          service={srv}
                          business={srv.seller_info ? {
                            id: srv.seller_info.business_id,
                            name: srv.seller_info.business_name,
                            slug: srv.seller_info.business_slug,
                            institution_profile_id: srv.seller_info.institution_id,
                            user_id: srv.seller_info.user_id,
                          } : undefined}
                          onBook={(s) => {
                            setSelectedBookingService({
                              id: s.id,
                              name: s.name,
                              price: (s as any).suggested_price_inr || (s as any).price || 0,
                              regular_price: (s as any).regular_price ? Number((s as any).regular_price) : null,
                              pricing_model: s.pricing_model,
                              estimated_duration: (s as any).estimated_duration || `${(s as any).duration_minutes || 60} mins`,
                              service_location: (s as any).service_location || "In-Person & Online",
                              default_image_url: s.default_image_url,
                              provider_name: (s as any).provider_name || s.seller_info?.business_name || "Service Provider",
                              business_id: (s as any).business_id || s.seller_info?.business_id || null,
                              professional_id: (s as any).professional_id || null,
                              institution_id: (s as any).institution_id || null,
                            });
                            setBookingDialogOpen(true);
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Section: Courses */}
                {(activeType === "all" || activeType === "course") && filteredCourses.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                        <BookOpen className="size-5 text-amber-600" />
                        Featured Academic Courses & Programs ({filteredCourses.length})
                      </h2>
                      {firstVisibleSection === "course" && matchingCountBadge}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredCourses.map((c) => {
                        const courseUrl = buildCourseSeoUrl(c);
                        return (
                          <Card
                            key={c.id}
                            onClick={() => router.push(courseUrl)}
                            className="py-0 gap-0 rounded-2xl border shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between overflow-hidden bg-card cursor-pointer group"
                          >
                            <CardHeader className="p-4 pb-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex-1 min-w-0">
                                  {c.category_name && (
                                    <Badge variant="secondary" className="text-[10px] font-bold px-2 py-0.5 mb-1 bg-amber-50 text-amber-700 border-amber-200">
                                      {c.category_name}
                                    </Badge>
                                  )}
                                  <Link href={courseUrl} className="group-hover:text-primary transition-colors cursor-pointer block">
                                    <h3 className="font-bold text-sm text-foreground leading-snug line-clamp-2">
                                      {c.name}
                                    </h3>
                                  </Link>
                                  {c.code && (
                                    <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                                      Code: {c.code}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0" onClick={(ev) => ev.stopPropagation()}>
                                  <FavoriteHeartButton
                                    targetType="course"
                                    targetId={c.id}
                                    courseId={Number(c.id) || null}
                                    businessId={Number(c.business_id) || null}
                                    title={c.name}
                                    subtitle={c.university_name || (c as any).institution_name || c.category_name}
                                    imageUrl={c.thumbnail_url || c.icon_url}
                                    targetUrl={courseUrl}
                                    price={Number(c.price || (c as any).fee || (c as any).annual_fee || 0) || null}
                                    businessName={c.university_name || (c as any).institution_name}
                                  />
                                  <Link
                                    href={courseUrl}
                                    onClick={(e) => e.stopPropagation()}
                                    className="size-9 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0 hover:bg-amber-500/20 transition-colors"
                                  >
                                    <BookOpen className="size-4.5" />
                                  </Link>
                                </div>
                              </div>
                            </CardHeader>
                            <CardContent className="p-4 pt-1 pb-3 text-xs space-y-2 flex-1">
                              {c.description && (
                                <p className="text-muted-foreground text-[11px] line-clamp-2">
                                  {c.description}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-muted-foreground">
                                {c.duration_value && (
                                  <span className="flex items-center gap-1 font-medium bg-muted/60 px-2 py-0.5 rounded-md">
                                    <Clock className="size-3 text-primary" />
                                    {c.duration_value} {c.duration_unit || "Months"}
                                  </span>
                                )}
                                {c.university_name && (
                                  <span className="flex items-center gap-1 font-medium bg-muted/60 px-2 py-0.5 rounded-md">
                                    <Building2 className="size-3 text-primary" />
                                    {c.university_name}
                                  </span>
                                )}
                                {c.seats_available !== undefined && (
                                  <span className="flex items-center gap-1 font-medium bg-muted/60 px-2 py-0.5 rounded-md">
                                    {c.seats_available} Seats Available
                                  </span>
                                )}
                              </div>
                            </CardContent>
                            <CardFooter className="p-3.5 px-4 !pt-3 border-t border-slate-100 mt-0">
                              <ListingQuickActions
                                stopPropagation
                                phone={c.phone}
                                whatsapp={c.whatsapp || c.phone}
                                email={c.email}
                                whatsappText={`Hi, I am interested in admission for ${c.name}.`}
                                emailSubject={`Admission Enquiry: ${c.name}`}
                                onEnquiryEmailFallback={() => {
                                  setEnquiryModalItem({ ...c, resultType: "course", courseId: c.id });
                                  setEnquiryForm({
                                    name: user?.full_name || "",
                                    email: user?.email || "",
                                    phone: user?.phone || "",
                                    message: `Hi, I am interested in admission for ${c.name}. Please share details and fee structure.`,
                                    preferredDate: "",
                                    preferredTime: "",
                                  });
                                }}
                                cartItem={{
                                  id: `course_${c.id}`,
                                  name: c.name,
                                  price: Number(c.price || (c as any).fee || (c as any).annual_fee || 0),
                                  image_url: c.thumbnail_url || c.icon_url,
                                  brand: c.university_name || (c as any).institution_name || "Course",
                                  unit: "Course",
                                  institution_id: c.institution_id || c.institution_profile_id ? Number(c.institution_id || c.institution_profile_id) || null : null,
                                  business_id: c.business_id ? Number(c.business_id) || null : null,
                                  business_name: c.university_name || (c as any).institution_name || "Institute",
                                  item_type: "service",
                                  vertical_type: "course",
                                }}
                              />
                            </CardFooter>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Section: Jobs */}
                {(activeType === "all" || activeType === "job") && filteredJobs.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                        <Briefcase className="size-5 text-blue-600" />
                        Featured Job Openings & Vacancies ({filteredJobs.length})
                      </h2>
                      {firstVisibleSection === "job" && matchingCountBadge}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredJobs.map((j) => {
                        const jobUrl = buildJobSeoUrl(j);
                        const employerHref = j.institution_slug
                          ? `/institutes/${j.institution_slug}`
                          : j.business_slug
                            ? `/business/${j.business_slug}`
                            : j.institution_id
                              ? `/institutes/${j.institution_id}`
                              : j.business_id
                                ? `/business/${j.business_id}`
                                : null;
                        const employerName = j.company_name || j.institution_name;
                        return (
                          <Card
                            key={j.id}
                            onClick={() => router.push(jobUrl)}
                            className="rounded-2xl border shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between overflow-hidden bg-card group cursor-pointer"
                          >
                            <CardHeader className="p-4 pb-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex-1 min-w-0">
                                  {j.department && (
                                    <Badge variant="secondary" className="text-[10px] font-bold px-2 py-0.5 mb-1 bg-blue-50 text-blue-700 border-blue-200">
                                      {j.department}
                                    </Badge>
                                  )}
                                  <h3 className="font-bold text-sm text-foreground leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                                    <Link href={jobUrl} className="hover:text-primary">
                                      {j.title || j.name}
                                    </Link>
                                  </h3>
                                  {employerName && (
                                    employerHref ? (
                                      <Link
                                        href={employerHref}
                                        onClick={(e) => e.stopPropagation()}
                                        className="text-xs text-muted-foreground font-semibold mt-0.5 hover:text-primary hover:underline truncate block transition-colors"
                                      >
                                        {employerName}
                                      </Link>
                                    ) : (
                                      <p className="text-xs text-muted-foreground font-semibold mt-0.5 truncate">
                                        {employerName}
                                      </p>
                                    )
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0" onClick={(ev) => ev.stopPropagation()}>
                                  <FavoriteHeartButton
                                    targetType="job"
                                    targetId={j.id}
                                    businessId={Number(j.business_id) || null}
                                    title={j.title || j.name}
                                    subtitle={employerName}
                                    targetUrl={jobUrl}
                                    businessName={employerName}
                                  />
                                  <Link
                                    href={jobUrl}
                                    onClick={(e) => e.stopPropagation()}
                                    className="size-9 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0 hover:bg-blue-500/20 transition-colors"
                                  >
                                    <Briefcase className="size-4.5" />
                                  </Link>
                                </div>
                              </div>
                            </CardHeader>
                            <CardContent className="p-4 pt-1 pb-3 text-xs space-y-2 flex-1">
                              {j.description && (
                                <p className="text-muted-foreground text-[11px] line-clamp-2">
                                  {j.description}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-muted-foreground">
                                {j.location && (
                                  <span className="flex items-center gap-1 font-medium bg-muted/60 px-2 py-0.5 rounded-md">
                                    <MapPin className="size-3 text-primary" />
                                    {j.location}
                                  </span>
                                )}
                                {j.employment_type && (
                                  <span className="flex items-center gap-1 font-medium bg-muted/60 px-2 py-0.5 rounded-md">
                                    {j.employment_type}
                                  </span>
                                )}
                                {j.work_mode && (
                                  <span className="flex items-center gap-1 font-medium bg-muted/60 px-2 py-0.5 rounded-md capitalize">
                                    {j.work_mode}
                                  </span>
                                )}
                                {j.salary_range && (
                                  <span className="flex items-center gap-1 font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
                                    {j.salary_range}
                                  </span>
                                )}
                              </div>
                            </CardContent>
                            <CardFooter className="p-3.5 px-4 !pt-3 border-t border-slate-100 mt-0">
                              <ListingQuickActions
                                stopPropagation
                                phone={j.phone || j.business_phone || j.seller_info?.phone}
                                whatsapp={j.whatsapp || j.phone || j.business_phone || j.seller_info?.phone}
                                email={j.email || j.seller_info?.email}
                                whatsappText={`Hi, I would like to apply for the "${j.title || j.name}" role.`}
                                emailSubject={`Job Application: ${j.title || j.name}`}
                                onEnquiry={() => {
                                  setEnquiryModalItem({ ...j, resultType: "job", jobId: j.id });
                                  setEnquiryForm({
                                    name: user?.full_name || "",
                                    email: user?.email || "",
                                    phone: user?.phone || "",
                                    message: `Hi, I would like to apply for the ${j.title || j.name} position. Please review my candidacy.`,
                                    preferredDate: "",
                                    preferredTime: "",
                                  });
                                }}
                                cartItem={{
                                  id: `job_${j.id}`,
                                  name: j.title || j.name,
                                  business_id: Number(j.business_id) || null,
                                  business_name: employerName || null,
                                  business_slug: j.business_slug || null,
                                  institution_id: Number(j.institution_id) || null,
                                  item_type: "service",
                                  vertical_type: "job",
                                }}
                              />
                            </CardFooter>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Properties Section */}
                {(activeType === "all" || activeType === "property") && filteredProperties.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <Home className="size-4 text-emerald-600" />
                        Featured Properties & Real Estate ({filteredProperties.length})
                      </h2>
                      {firstVisibleSection === "property" && matchingCountBadge}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredProperties.map((p) => {
                        const propUrl = `/properties/${p.slug || p.id}`;
                        return (
                          <Card
                            key={p.id}
                            onClick={() => router.push(propUrl)}
                            className="py-0 gap-0 border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow duration-200 overflow-hidden flex flex-col justify-between cursor-pointer group"
                          >
                            <div>
                              <div className="relative h-44 w-full bg-slate-100 overflow-hidden">
                                <Link href={propUrl} className="block w-full h-full">
                                  {p.image_url || p.default_image_url ? (
                                    <img
                                      src={p.image_url || p.default_image_url || ""}
                                      alt={p.title || p.name}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center bg-emerald-50 text-emerald-600">
                                      <Home className="size-12 opacity-60" />
                                    </div>
                                  )}
                                </Link>
                                <div className="absolute top-2.5 left-2.5 z-10" onClick={(ev) => ev.stopPropagation()}>
                                  <FavoriteHeartButton
                                    targetType="property"
                                    targetId={p.id}
                                    businessId={Number(p.business_id) || null}
                                    title={p.title || p.name}
                                    subtitle={p.city || p.business_name}
                                    imageUrl={p.image_url || p.default_image_url}
                                    targetUrl={propUrl}
                                    price={Number(p.price || 0) || null}
                                    businessName={p.business_name}
                                  />
                                </div>
                                <div className="absolute top-2.5 right-2.5 pointer-events-none">
                                  <Badge className="bg-emerald-600 text-white font-bold text-[10px] px-2 py-0.5">
                                    {p.rental_amount ? `₹${Number(p.rental_amount).toLocaleString()}/mo` : p.price ? `₹${Number(p.price).toLocaleString()}` : "Price on Request"}
                                  </Badge>
                                </div>
                                {p.city && (
                                  <div className="absolute bottom-2.5 left-2.5 pointer-events-none">
                                    <Badge variant="secondary" className="bg-black/60 text-white backdrop-blur-xs text-[10px] px-2 py-0.5 flex items-center gap-1">
                                      <MapPin className="size-2.5" />
                                      {p.city}
                                    </Badge>
                                  </div>
                                )}
                              </div>
                              <CardContent className="p-4 space-y-2">
                                <h3 className="font-bold text-slate-900 text-sm line-clamp-1 group-hover:text-emerald-600 transition-colors">
                                  <Link href={propUrl}>
                                    {p.title || p.name}
                                  </Link>
                                </h3>
                                {p.business_name && (
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                                    <Building2 className="size-3 text-slate-400 shrink-0" />
                                    <Link
                                      href={p.business_slug ? `/business/${p.business_slug}` : p.business_id ? `/business/${p.business_id}` : "#"}
                                      onClick={(e) => e.stopPropagation()}
                                      className="truncate font-medium text-slate-700 hover:text-emerald-600 hover:underline transition-colors"
                                    >
                                      {p.business_name}
                                    </Link>
                                  </div>
                                )}
                                {p.description && (
                                  <p className="text-xs text-slate-600 line-clamp-2">
                                    {p.description}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 text-[11px] text-slate-600 pt-1 flex-wrap">
                                  {p.bedrooms ? (
                                    <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                                      {p.bedrooms} BHK
                                    </span>
                                  ) : null}
                                  {p.built_up_area ? (
                                    <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                                      {p.built_up_area} {p.area_unit || "sq ft"}
                                    </span>
                                  ) : null}
                                  {p.address && (
                                    <span className="text-[10px] text-slate-400 truncate max-w-[200px]">
                                      {p.address}
                                    </span>
                                  )}
                                </div>
                              </CardContent>
                            </div>
                            <CardFooter className="p-3.5 px-4 !pt-3 border-t border-slate-100 mt-0">
                              <ListingQuickActions
                                stopPropagation
                                phone={p.phone}
                                whatsapp={p.whatsapp || p.phone}
                                email={p.email}
                                whatsappText={`Hi, I am interested in "${p.title || p.name}".`}
                                emailSubject={`Property Enquiry: ${p.title || p.name}`}
                                onEnquiryEmailFallback={() => {
                                  setEnquiryModalItem({ ...p, resultType: "property", propertyId: p.id });
                                  setEnquiryForm({
                                    name: user?.full_name || "",
                                    email: user?.email || "",
                                    phone: user?.phone || "",
                                    message: `Hi, I am interested in "${p.title || p.name}". Please share more details and arrange a site visit.`,
                                    preferredDate: "",
                                    preferredTime: "",
                                  });
                                }}
                                cartItem={{
                                  id: `prop_${p.id}`,
                                  name: p.title || p.name,
                                  price: Number(p.price || p.rental_amount || 0),
                                  image_url: p.image_url || p.default_image_url,
                                  brand: p.business_name || "Property Visit",
                                  unit: "Site Visit",
                                  business_id: p.business_id || p.businessId || null,
                                  business_name: p.business_name || "Property Owner",
                                  business_slug: p.business_slug || null,
                                  item_type: "service",
                                  vertical_type: "property",
                                }}
                              />
                            </CardFooter>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Vehicles Section */}
                {(activeType === "all" || activeType === "vehicle") && filteredVehicles.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <Car className="size-4 text-blue-600" />
                        Featured Vehicles & Mobility ({filteredVehicles.length})
                      </h2>
                      {firstVisibleSection === "vehicle" && matchingCountBadge}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredVehicles.map((v) => {
                        const vehUrl = `/vehicles/${v.slug || v.id}`;
                        return (
                          <Card
                            key={v.id}
                            onClick={() => router.push(vehUrl)}
                            className="py-0 gap-0 border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow duration-200 overflow-hidden flex flex-col justify-between cursor-pointer group"
                          >
                            <div>
                              <div className="relative h-44 w-full bg-slate-100 overflow-hidden">
                                <Link href={vehUrl} className="block w-full h-full">
                                  {v.image_url || v.default_image_url ? (
                                    <img
                                      src={v.image_url || v.default_image_url || ""}
                                      alt={v.title || v.name}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center bg-blue-50 text-blue-600">
                                      <Car className="size-12 opacity-60" />
                                    </div>
                                  )}
                                </Link>
                                <div className="absolute top-2.5 left-2.5 z-10" onClick={(ev) => ev.stopPropagation()}>
                                  <FavoriteHeartButton
                                    targetType="vehicle"
                                    targetId={v.id}
                                    businessId={Number(v.business_id) || null}
                                    title={v.title || v.name}
                                    subtitle={v.city || v.business_name}
                                    imageUrl={v.image_url || v.default_image_url}
                                    targetUrl={vehUrl}
                                    price={Number(v.price || 0) || null}
                                    businessName={v.business_name}
                                  />
                                </div>
                                <div className="absolute top-2.5 right-2.5 pointer-events-none">
                                  <Badge className="bg-blue-600 text-white font-bold text-[10px] px-2 py-0.5">
                                    {v.price ? `₹${Number(v.price).toLocaleString()}` : "Price on Request"}
                                  </Badge>
                                </div>
                                {v.city && (
                                  <div className="absolute bottom-2.5 left-2.5 pointer-events-none">
                                    <Badge variant="secondary" className="bg-black/60 text-white backdrop-blur-xs text-[10px] px-2 py-0.5 flex items-center gap-1">
                                      <MapPin className="size-2.5" />
                                      {v.city}
                                    </Badge>
                                  </div>
                                )}
                              </div>
                              <CardContent className="p-4 space-y-2">
                                <h3 className="font-bold text-slate-900 text-sm line-clamp-1 group-hover:text-blue-600 transition-colors">
                                  <Link href={vehUrl}>
                                    {v.title || v.name}
                                  </Link>
                                </h3>
                                {v.business_name && (
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                                    <Building2 className="size-3 text-slate-400 shrink-0" />
                                    <Link
                                      href={v.business_slug ? `/business/${v.business_slug}` : v.business_id ? `/business/${v.business_id}` : "#"}
                                      onClick={(e) => e.stopPropagation()}
                                      className="truncate font-medium text-slate-700 hover:text-blue-600 hover:underline transition-colors"
                                    >
                                      {v.business_name}
                                    </Link>
                                  </div>
                                )}
                                {v.description && (
                                  <p className="text-xs text-slate-600 line-clamp-2">
                                    {v.description}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 text-[11px] text-slate-600 pt-1 flex-wrap">
                                  {v.manufacturing_year ? (
                                    <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                                      {v.manufacturing_year}
                                    </span>
                                  ) : null}
                                  {v.color ? (
                                    <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                                      {v.color}
                                    </span>
                                  ) : null}
                                  {v.mileage ? (
                                    <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                                      {v.mileage}
                                    </span>
                                  ) : null}
                                  {v.kilometers_driven ? (
                                    <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                                      {Number(v.kilometers_driven).toLocaleString()} km
                                    </span>
                                  ) : null}
                                </div>
                              </CardContent>
                            </div>
                            <CardFooter className="p-3.5 px-4 !pt-3 border-t border-slate-100 mt-0">
                              <ListingQuickActions
                                stopPropagation
                                phone={v.phone}
                                whatsapp={v.whatsapp || v.phone}
                                email={v.email}
                                whatsappText={`Hi, I am interested in "${v.title || v.name}".`}
                                emailSubject={`Vehicle Enquiry: ${v.title || v.name}`}
                                onEnquiryEmailFallback={() => {
                                  setEnquiryModalItem({ ...v, resultType: "vehicle", vehicleId: v.id });
                                  setEnquiryForm({
                                    name: user?.full_name || "",
                                    email: user?.email || "",
                                    phone: user?.phone || "",
                                    message: `Hi, I am interested in purchasing "${v.title || v.name}". Please share test drive and best price details.`,
                                    preferredDate: "",
                                    preferredTime: "",
                                  });
                                }}
                                cartItem={{
                                  id: `veh_${v.id}`,
                                  name: v.title || v.name,
                                  price: Number(v.price || 0),
                                  image_url: v.image_url || v.default_image_url,
                                  brand: v.business_name || v.brand_name || "Vehicle",
                                  unit: "Booking",
                                  business_id: v.business_id || v.businessId || null,
                                  business_name: v.business_name || "Vehicle Dealer",
                                  business_slug: v.business_slug || null,
                                  item_type: "service",
                                  vertical_type: "vehicle",
                                }}
                              />
                            </CardFooter>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Events Section */}
                {(activeType === "all" || activeType === "event") && filteredEvents.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <Calendar className="size-4 text-purple-600" />
                        Upcoming Events & Expos ({filteredEvents.length})
                      </h2>
                      {firstVisibleSection === "event" && matchingCountBadge}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredEvents.map((e) => {
                        const eventUrl = `/events/${e.slug || e.id}`;
                        return (
                          <Card
                            key={e.id}
                            onClick={() => router.push(eventUrl)}
                            className="py-0 gap-0 border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow duration-200 overflow-hidden flex flex-col justify-between cursor-pointer group"
                          >
                            <div>
                              <div className="relative h-44 w-full bg-slate-100 overflow-hidden">
                                <Link href={eventUrl} className="block w-full h-full">
                                  {e.image_url || e.default_image_url ? (
                                    <img
                                      src={e.image_url || e.default_image_url || ""}
                                      alt={e.title || e.name}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center bg-purple-50 text-purple-600">
                                      <Calendar className="size-12 opacity-60" />
                                    </div>
                                  )}
                                </Link>
                                <div className="absolute top-2.5 left-2.5 z-10" onClick={(ev) => ev.stopPropagation()}>
                                  <FavoriteHeartButton
                                    targetType="event"
                                    targetId={e.id}
                                    businessId={Number(e.business_id) || null}
                                    title={e.title || e.name}
                                    subtitle={e.venue_name || e.city || e.business_name}
                                    imageUrl={e.image_url || e.default_image_url}
                                    targetUrl={eventUrl}
                                    price={Number(e.price || 0) || null}
                                    businessName={e.business_name}
                                  />
                                </div>
                                <div className="absolute top-2.5 right-2.5 pointer-events-none">
                                  <Badge className={e.is_free ? "bg-emerald-600 text-white font-bold text-[10px] px-2 py-0.5" : "bg-[#0066EE] text-white font-bold text-[10px] px-2 py-0.5"}>
                                    {e.is_free ? "Free Entry" : e.price ? `₹${Number(e.price).toLocaleString()}` : "Pass Required"}
                                  </Badge>
                                </div>
                                {e.city && (
                                  <div className="absolute bottom-2.5 left-2.5 pointer-events-none">
                                    <Badge variant="secondary" className="bg-black/60 text-white backdrop-blur-xs text-[10px] px-2 py-0.5 flex items-center gap-1">
                                      <MapPin className="size-2.5" />
                                      {e.city}
                                    </Badge>
                                  </div>
                                )}
                              </div>
                              <CardContent className="p-4 space-y-2">
                                <h3 className="font-bold text-slate-900 text-sm line-clamp-1 group-hover:text-purple-600 transition-colors">
                                  <Link href={eventUrl}>
                                    {e.title || e.name}
                                  </Link>
                                </h3>
                                {e.venue_name && (
                                  <div className="text-[11px] text-slate-600 flex items-center gap-1 font-medium">
                                    <MapPin className="size-3 text-purple-500 shrink-0" />
                                    <span className="truncate">{e.venue_name}</span>
                                  </div>
                                )}
                                {e.business_name && (
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                                    <Building2 className="size-3 text-slate-400 shrink-0" />
                                    <Link
                                      href={e.business_slug ? `/business/${e.business_slug}` : e.business_id ? `/business/${e.business_id}` : "#"}
                                      onClick={(e) => e.stopPropagation()}
                                      className="truncate font-medium text-slate-700 hover:text-purple-600 hover:underline transition-colors"
                                    >
                                      {e.business_name}
                                    </Link>
                                  </div>
                                )}
                                {e.description && (
                                  <p className="text-xs text-slate-600 line-clamp-2">
                                    {e.description}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 text-[11px] text-slate-600 pt-1 flex-wrap">
                                  {e.start_date && (
                                    <span className="bg-purple-50 text-purple-700 font-semibold px-2 py-0.5 rounded flex items-center gap-1">
                                      <Calendar className="size-3" />
                                      {new Date(e.start_date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                                    </span>
                                  )}
                                  {e.start_time && (
                                    <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded flex items-center gap-1">
                                      <Clock className="size-3" />
                                      {e.start_time}
                                    </span>
                                  )}
                                </div>
                              </CardContent>
                            </div>
                            <CardFooter className="p-3.5 px-4 !pt-3 border-t border-slate-100 mt-0">
                              <ListingQuickActions
                                stopPropagation
                                phone={e.phone}
                                whatsapp={e.whatsapp || e.phone}
                                email={e.email}
                                whatsappText={`Hi, I have a query regarding "${e.title || e.name}".`}
                                emailSubject={`Event Pass Enquiry: ${e.title || e.name}`}
                                onEnquiryEmailFallback={() => {
                                  setEnquiryModalItem({ ...e, resultType: "event", eventId: e.id });
                                  setEnquiryForm({
                                    name: user?.full_name || "",
                                    email: user?.email || "",
                                    phone: user?.phone || "",
                                    message: `Hi, I would like to register/attend "${e.title || e.name}". Please confirm schedule and booking.`,
                                    preferredDate: e.start_date || "",
                                    preferredTime: e.start_time || "",
                                  });
                                }}
                                cartItem={{
                                  id: `evt_${e.id}`,
                                  name: e.title || e.name,
                                  price: e.is_free ? 0 : Number(e.price || 0),
                                  image_url: e.image_url || e.default_image_url,
                                  brand: e.business_name || "Event Pass",
                                  unit: "Pass",
                                  business_id: e.business_id || e.businessId || null,
                                  business_name: e.business_name || "Event Organizer",
                                  business_slug: e.business_slug || null,
                                  item_type: "service",
                                  vertical_type: "event",
                                }}
                              />
                            </CardFooter>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Dishes Section */}
                {(activeType === "all" || activeType === "dish") && filteredDishes.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <UtensilsCrossed className="size-4 text-rose-600" />
                        Popular Dishes & Menus ({filteredDishes.length})
                      </h2>
                      {firstVisibleSection === "dish" && matchingCountBadge}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredDishes.map((d) => {
                        const dishUrl = `/dishes/${d.slug || d.id}`;
                        return (
                          <Card
                            key={d.id}
                            onClick={() => router.push(dishUrl)}
                            className="py-0 gap-0 border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow duration-200 overflow-hidden flex flex-col justify-between cursor-pointer group"
                          >
                            <div>
                              <div className="relative h-44 w-full bg-slate-100 overflow-hidden">
                                <Link href={dishUrl} className="block w-full h-full">
                                  {d.image_url || d.default_image_url ? (
                                    <img
                                      src={d.image_url || d.default_image_url || ""}
                                      alt={d.title || d.name}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center bg-rose-50 text-rose-600">
                                      <UtensilsCrossed className="size-12 opacity-60" />
                                    </div>
                                  )}
                                </Link>
                                <div className="absolute top-2.5 left-2.5 z-10" onClick={(ev) => ev.stopPropagation()}>
                                  <FavoriteHeartButton
                                    targetType="dish"
                                    targetId={d.id}
                                    businessId={Number(d.business_id) || null}
                                    title={d.title || d.name}
                                    subtitle={d.business_name || d.city}
                                    imageUrl={d.image_url || d.default_image_url}
                                    targetUrl={dishUrl}
                                    price={Number(d.price || 0) || null}
                                    businessName={d.business_name}
                                  />
                                </div>
                                <div className="absolute top-2.5 right-2.5 pointer-events-none">
                                  <Badge className="bg-[#0066EE] text-white font-bold text-[10px] px-2 py-0.5">
                                    {d.price ? `₹${Number(d.price).toLocaleString()}` : "Price on Request"}
                                  </Badge>
                                </div>
                                {d.city && (
                                  <div className="absolute bottom-2.5 left-2.5 pointer-events-none">
                                    <Badge variant="secondary" className="bg-black/60 text-white backdrop-blur-xs text-[10px] px-2 py-0.5 flex items-center gap-1">
                                      <MapPin className="size-2.5" />
                                      {d.city}
                                    </Badge>
                                  </div>
                                )}
                              </div>
                              <CardContent className="p-4 space-y-2">
                                <h3 className="font-bold text-slate-900 text-sm line-clamp-1 group-hover:text-[#0066EE] transition-colors">
                                  <Link href={dishUrl}>
                                    {d.title || d.name}
                                  </Link>
                                </h3>
                                {d.business_name && (
                                  <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1 min-w-0">
                                      <Building2 className="size-3 text-slate-400 shrink-0" />
                                      <Link
                                        href={d.business_slug ? `/business/${d.business_slug}` : d.business_id ? `/business/${d.business_id}` : "#"}
                                        onClick={(ev) => ev.stopPropagation()}
                                        className="truncate font-medium text-slate-700 hover:text-[#0066EE] hover:underline transition-colors"
                                      >
                                        {d.business_name}
                                      </Link>
                                    </div>
                                    {formatItemDistance(d) && (
                                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md shrink-0">
                                        {formatItemDistance(d)}
                                      </span>
                                    )}
                                  </div>
                                )}
                                {d.description && (
                                  <p className="text-xs text-slate-600 line-clamp-2">
                                    {d.description}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 text-[11px] text-slate-600 pt-1 flex-wrap">
                                  {d.subcategory_name || d.category_name ? (
                                    <span className="bg-sky-50 text-[#0052CC] font-semibold px-2 py-0.5 rounded flex items-center gap-1">
                                      <Tag className="size-3" />
                                      {d.subcategory_name || d.category_name}
                                    </span>
                                  ) : null}
                                  {d.spice_level && (
                                    <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded text-[10px] font-bold">
                                      {d.spice_level}
                                    </span>
                                  )}
                                </div>
                              </CardContent>
                            </div>
                            <CardFooter className="p-3.5 px-4 !pt-3 border-t border-slate-100 mt-0">
                              <ListingQuickActions
                                stopPropagation
                                phone={d.phone || d.business_phone || d.seller_info?.phone}
                                whatsapp={d.whatsapp || d.phone || d.business_phone || d.seller_info?.phone}
                                email={d.email || d.seller_info?.email}
                                whatsappText={`Hi, I would like to order "${d.title || d.name}".`}
                                emailSubject={`Dish Order / Enquiry: ${d.title || d.name}`}
                                onEnquiry={() => {
                                  setEnquiryModalItem({ ...d, resultType: "dish", dishId: d.id });
                                  setEnquiryForm({
                                    name: user?.full_name || "",
                                    email: user?.email || "",
                                    phone: user?.phone || "",
                                    message: `Hi, I would like to order or enquire about "${d.title || d.name}". Please confirm availability.`,
                                    preferredDate: "",
                                    preferredTime: "",
                                  });
                                }}
                                cartItem={{
                                  id: `dish_${d.id}`,
                                  name: d.title || d.name,
                                  price: Number(d.price || d.suggested_price_inr || 0),
                                  image_url: d.image_url || d.default_image_url || null,
                                  brand: d.business_name || d.seller_info?.business_name || "Restaurant",
                                  unit: d.serving_size || "Serving",
                                  business_id: Number(d.business_id || d.seller_info?.business_id) || null,
                                  business_name: d.business_name || d.seller_info?.business_name || null,
                                  business_slug: d.business_slug || d.seller_info?.business_slug || null,
                                  item_type: "product",
                                  vertical_type: "dish",
                                }}
                              />
                            </CardFooter>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Rooms Section */}
                {(activeType === "all" || activeType === "room") && filteredRooms.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <BedDouble className="size-4 text-indigo-600" />
                        Hotel Rooms & Stays ({filteredRooms.length})
                      </h2>
                      {firstVisibleSection === "room" && matchingCountBadge}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredRooms.map((r) => {
                        const roomUrl = `/rooms/${r.slug || r.id}`;
                        return (
                          <Card
                            key={r.id}
                            onClick={() => router.push(roomUrl)}
                            className="py-0 gap-0 border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow duration-200 overflow-hidden flex flex-col justify-between cursor-pointer group"
                          >
                            <div>
                              <div className="relative h-44 w-full bg-slate-100 overflow-hidden">
                                <Link href={roomUrl} className="block w-full h-full">
                                  {r.image_url || r.default_image_url ? (
                                    <img
                                      src={r.image_url || r.default_image_url || ""}
                                      alt={r.title || r.name}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center bg-indigo-50 text-indigo-600">
                                      <BedDouble className="size-12 opacity-60" />
                                    </div>
                                  )}
                                </Link>
                                <div className="absolute top-2.5 left-2.5 z-10" onClick={(ev) => ev.stopPropagation()}>
                                  <FavoriteHeartButton
                                    targetType="room"
                                    targetId={r.id}
                                    businessId={Number(r.business_id) || null}
                                    title={r.title || r.name}
                                    subtitle={r.business_name || r.city}
                                    imageUrl={r.image_url || r.default_image_url}
                                    targetUrl={roomUrl}
                                    price={Number(r.price || 0) || null}
                                    businessName={r.business_name}
                                  />
                                </div>
                                <div className="absolute top-2.5 right-2.5 pointer-events-none">
                                  <Badge className="bg-[#0066EE] text-white font-bold text-[10px] px-2 py-0.5">
                                    {r.price ? `₹${Number(r.price).toLocaleString()} / night` : "Check Rates"}
                                  </Badge>
                                </div>
                                {r.city && (
                                  <div className="absolute bottom-2.5 left-2.5 pointer-events-none">
                                    <Badge variant="secondary" className="bg-black/60 text-white backdrop-blur-xs text-[10px] px-2 py-0.5 flex items-center gap-1">
                                      <MapPin className="size-2.5" />
                                      {r.city}
                                    </Badge>
                                  </div>
                                )}
                              </div>
                              <CardContent className="p-4 space-y-2">
                                <h3 className="font-bold text-slate-900 text-sm line-clamp-1 group-hover:text-indigo-600 transition-colors">
                                  <Link href={roomUrl}>
                                    {r.title || r.name}
                                  </Link>
                                </h3>
                                {r.business_name && (
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                                    <Building2 className="size-3 text-slate-400 shrink-0" />
                                    <Link
                                      href={r.business_slug ? `/business/${r.business_slug}` : r.business_id ? `/business/${r.business_id}` : "#"}
                                      onClick={(ev) => ev.stopPropagation()}
                                      className="truncate font-medium text-slate-700 hover:text-indigo-600 hover:underline transition-colors"
                                    >
                                      {r.business_name}
                                    </Link>
                                  </div>
                                )}
                                {r.description && (
                                  <p className="text-xs text-slate-600 line-clamp-2">
                                    {r.description}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 text-[11px] text-slate-600 pt-1 flex-wrap">
                                  {r.subcategory_name || r.category_name ? (
                                    <span className="bg-indigo-50 text-indigo-700 font-semibold px-2 py-0.5 rounded flex items-center gap-1">
                                      <Tag className="size-3" />
                                      {r.subcategory_name || r.category_name}
                                    </span>
                                  ) : null}
                                  {r.max_adults && (
                                    <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1">
                                      <Users className="size-3" />
                                      Up to {r.max_adults} Guests
                                    </span>
                                  )}
                                </div>
                              </CardContent>
                            </div>
                            <CardFooter className="p-3.5 px-4 !pt-3 border-t border-slate-100 mt-0">
                              <ListingQuickActions
                                stopPropagation
                                phone={r.phone}
                                whatsapp={r.whatsapp || r.phone}
                                email={r.email}
                                whatsappText={`Hi, I would like to check availability for "${r.title || r.name}".`}
                                emailSubject={`Room Booking Enquiry: ${r.title || r.name}`}
                                onEnquiryEmailFallback={() => {
                                  setEnquiryModalItem({ ...r, resultType: "room", roomId: r.id });
                                  setEnquiryForm({
                                    name: user?.full_name || "",
                                    email: user?.email || "",
                                    phone: user?.phone || "",
                                    message: `Hi, I would like to check availability and book "${r.title || r.name}". Please confirm tariff and dates.`,
                                    preferredDate: "",
                                    preferredTime: "",
                                  });
                                }}
                                cartItem={{
                                  id: `room_${r.id}`,
                                  name: r.title || r.name,
                                  price: Number(r.price || 0),
                                  image_url: r.image_url || r.default_image_url,
                                  brand: r.business_name || "Hotel Stay",
                                  unit: "Night",
                                  business_id: r.business_id || r.businessId || null,
                                  business_name: r.business_name || "Hotel & Stay",
                                  business_slug: r.business_slug || null,
                                  item_type: "service",
                                  vertical_type: "room",
                                }}
                              />
                            </CardFooter>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Empty state */}
                {totalFilteredCount === 0 && (
                  <div className="text-center py-16 space-y-3 bg-slate-50 border border-slate-200 rounded-2xl p-8">
                    <Search className="size-10 text-slate-400 mx-auto" />
                    <h3 className="text-base font-bold text-slate-900">No matching listings found</h3>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Try searching for a different keyword or relaxing your category or city filters.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setQuery("");
                        setCity("");
                        setLocality("");
                        setPostalCode("");
                        setSelectedBusinessCategoryId(null);
                        setSelectedCategoryId(null);
                        setSelectedCategoryName("");
                        setSelectedCategorySlug("");
                        setSelectedSubcategoryId(null);
                        setSelectedSubcategoryName("");
                        setSelectedSubcategorySlug("");
                        setSortBy("featured");
                        setProductNameSearch("");
                        setSelectedBrand("all");
                        setActiveType("all");
                        setRadius("no_radius");
                        setMinRating(0);
                        setVerifiedOnly(false);
                        syncUrlParams({ type: "all", city: "", category: null, subcategory: null, q: "", brand: "all" });
                      }}
                      className="text-xs font-semibold cursor-pointer border-slate-300 text-slate-700 hover:bg-slate-100"
                    >
                      Reset All Filters
                    </Button>
                  </div>
                )}

                <PortalBannerAd
                  section={adSection}
                  placement="middle"
                  pageKind="listing"
                  city={city || null}
                  area={locality || null}
                  businessCategoryId={selectedBusinessCategoryId}
                  categoryId={selectedCategoryId}
                  subcategoryId={selectedSubcategoryId}
                  spotIndex={1}
                  hideFallback
                />
              </div>
            )}
          </div>

          {/* Right Column: Filters Sidebar (Desktop Only) */}
          <aside className="hidden lg:block lg:col-span-4 xl:col-span-3 space-y-6 sticky-right-sidebar">
            {renderFiltersContent(false)}
            <PortalBannerAd
              section={adSection}
              placement="right_sidebar"
              pageKind="listing"
              city={city || null}
              area={locality || null}
              businessCategoryId={selectedBusinessCategoryId}
              categoryId={selectedCategoryId}
              subcategoryId={selectedSubcategoryId}
              spotIndex={2}
              hideFallback
            />
          </aside>
        </div>
      </div>

      {/* Related Blog Articles by Listing Category */}
      <RelatedListingBlogsSection
        activeType={activeType}
        businessCategoryId={selectedBusinessCategoryId}
        categoryId={selectedCategoryId}
        subcategoryId={selectedSubcategoryId}
        categoryName={selectedCategoryName}
        subcategoryName={selectedSubcategoryName}
      />

      {/* Full-Width Active SEO Categories & Locations Internal Links Section */}
      <SeoDiscoveryLinks
        activeType={activeType}
        categorySlug={selectedCategorySlug}
        categoryName={selectedCategoryName}
        subcategorySlug={selectedSubcategorySlug}
        subcategoryName={selectedSubcategoryName}
        city={city}
        countryCode={country || undefined}
      />

      {/* Mobile & Tablet Sticky Floating Filter Icon Button in Bottom Corner */}
      <div className={cn(
        "fixed right-4 z-40 lg:hidden transition-all duration-300",
        mobileCartCount > 0 ? "bottom-20" : "bottom-5"
      )}>
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          className="relative size-12 rounded-full bg-[#0066EE] hover:bg-[#0052CC] text-white shadow-2xl flex items-center justify-center active:scale-95 transition-all cursor-pointer border-2 border-white/50 ring-4 ring-blue-500/20"
          title="Open Filters"
          aria-label="Open Filters"
        >
          <SlidersHorizontal className="size-5" />
          {(selectedSubcategoryId || (activeType && activeType !== "all") || effectiveBusinessCategoryId || minRating > 0 || verifiedOnly || productNameSearch) && (
            <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-amber-300 ring-2 ring-[#0066EE] animate-pulse" />
          )}
        </button>
      </div>

      {/* Mobile Filters Modal Dialog */}
      <Dialog open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <DialogContent className="w-[94vw] max-w-md max-h-[85vh] overflow-y-auto rounded-2xl p-5 border shadow-2xl">
          <DialogHeader className="sr-only">
            <DialogTitle>Filter Listings</DialogTitle>
            <DialogDescription>Filter listings by category, subcategory, rating, and verification</DialogDescription>
          </DialogHeader>
          {renderFiltersContent(true)}
        </DialogContent>
      </Dialog>

      {/* Enquiry Modal */}
      <Dialog open={Boolean(enquiryModalItem)} onOpenChange={(open) => !open && setEnquiryModalItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Send className="size-4 text-primary" />
              Contact {enquiryModalItem?.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Send your message directly to this business or professional.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEnquirySubmit} className="space-y-3 pt-2 text-xs">
            {!user && (
              <>
                <div>
                  <Label className="text-xs font-semibold">Your Full Name *</Label>
                  <Input
                    placeholder="e.g. John Doe"
                    value={enquiryForm.name}
                    onChange={(e) => setEnquiryForm({ ...enquiryForm, name: e.target.value })}
                    required
                    className="mt-1 h-9 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs font-semibold">Contact Phone</Label>
                    <Input
                      placeholder="Mobile number"
                      value={enquiryForm.phone}
                      onChange={(e) => setEnquiryForm({ ...enquiryForm, phone: e.target.value })}
                      className="mt-1 h-9 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Email Address</Label>
                    <Input
                      type="email"
                      placeholder="name@email.com"
                      value={enquiryForm.email}
                      onChange={(e) => setEnquiryForm({ ...enquiryForm, email: e.target.value })}
                      className="mt-1 h-9 text-xs"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <Label className="text-xs font-semibold">Your Message / Requirement *</Label>
              <Textarea
                placeholder="Describe your inquiry, requested services, or questions..."
                value={enquiryForm.message}
                onChange={(e) => setEnquiryForm({ ...enquiryForm, message: e.target.value })}
                required
                rows={3}
                className="mt-1 text-xs resize-none"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setEnquiryModalItem(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submittingEnquiry} className="gap-1.5 font-bold">
                {submittingEnquiry ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                Send Enquiry
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Review Modal */}
      <Dialog open={Boolean(reviewModalItem)} onOpenChange={(open) => !open && setReviewModalItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Star className="size-4 text-amber-400 fill-amber-400" />
              Write Review for {reviewModalItem?.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Share your verified experience and rating with the community.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleReviewSubmit} className="space-y-3 pt-2 text-xs">
            {/* Star Rating */}
            <div>
              <Label className="text-xs font-semibold block mb-1">Your Rating *</Label>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewForm({ ...reviewForm, rating: star })}
                    className="p-1 cursor-pointer transition-transform hover:scale-110"
                  >
                    <Star
                      className={`size-6 ${star <= reviewForm.rating
                        ? "fill-amber-400 text-amber-400"
                        : "text-muted-foreground/40"
                        }`}
                    />
                  </button>
                ))}
                <span className="text-xs font-bold text-foreground ml-2">
                  {reviewForm.rating} / 5 Stars
                </span>
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold">Review Title</Label>
              <Input
                placeholder="e.g. Excellent service and very professional!"
                value={reviewForm.title}
                onChange={(e) => setReviewForm({ ...reviewForm, title: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Your Experience & Feedback *</Label>
              <Textarea
                placeholder="Detail what was great or what could be improved..."
                value={reviewForm.comment}
                onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                required
                rows={3}
                className="mt-1 text-xs resize-none"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Photo / Review Image URL (Optional)</Label>
              <Input
                placeholder="https://example.com/photo.jpg"
                value={reviewForm.imageUrl}
                onChange={(e) => setReviewForm({ ...reviewForm, imageUrl: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setReviewModalItem(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submittingReview} className="gap-1.5 font-bold">
                {submittingReview ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                Post Review
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Report Listing Modal */}
      <Dialog open={Boolean(reportModalItem)} onOpenChange={(open) => !open && setReportModalItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-4" />
              Report Listing: {reportModalItem?.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Help us maintain data integrity by reporting incorrect or fraudulent entries.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleReportSubmit} className="space-y-3 pt-2 text-xs">
            <div>
              <Label className="text-xs font-semibold">Reason for Report *</Label>
              <select
                value={reportForm.reason}
                onChange={(e) => setReportForm({ ...reportForm, reason: e.target.value })}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs shadow-xs focus-visible:outline-none"
              >
                <option value="incorrect">Incorrect details or contact info</option>
                <option value="duplicate">Duplicate listing</option>
                <option value="fake">Fake / Non-existent business or professional</option>
                <option value="misleading">Misleading prices or claims</option>
                <option value="other">Other reason</option>
              </select>
            </div>

            <div>
              <Label className="text-xs font-semibold">Details & Explanation *</Label>
              <Textarea
                placeholder="Please describe why this listing is incorrect or problematic..."
                value={reportForm.description}
                onChange={(e) => setReportForm({ ...reportForm, description: e.target.value })}
                required
                rows={3}
                className="mt-1 text-xs resize-none"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setReportModalItem(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="destructive"
                disabled={submittingReport || !reportForm.description.trim()}
                className="gap-1.5 font-bold"
              >
                {submittingReport ? <Loader2 className="size-3.5 animate-spin" /> : <AlertTriangle className="size-3.5" />}
                Submit Report
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Universal Order & Appointment Checkout Dialog */}
      <OrderCheckoutDialog
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        item={checkoutItem}
        country={country === "US" ? "US" : "IN"}
      />

      {/* Cart Drawer & Floating Cart Trigger */}
      <CartDrawer />
      <CartFloatingButton />

      {/* Service Appointment Booking Dialog */}
      <ServiceBookingDialog
        open={bookingDialogOpen}
        onOpenChange={setBookingDialogOpen}
        service={selectedBookingService}
      />
    </div>
  );
}

function ExplorePageSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-6">
        <div className="space-y-3">
          <div className="h-4 w-48 bg-slate-200 animate-pulse rounded-md" />
          <div className="h-8 w-72 bg-slate-200 animate-pulse rounded-lg" />
          <div className="h-4 w-96 bg-slate-100 animate-pulse rounded-md" />
        </div>
        <div className="h-14 w-full bg-white rounded-2xl border border-slate-200 shadow-xs animate-pulse" />
        <div className="h-4 w-36 bg-slate-200 animate-pulse rounded-md" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 xl:col-span-9 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="bg-white border border-slate-200 rounded-2xl overflow-hidden h-72 animate-pulse" />
              ))}
            </div>
          </div>
          <div className="lg:col-span-4 xl:col-span-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 h-96 animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CustomerExplorePage(props: CustomerExplorePageProps = {}) {
  return (
    <Suspense fallback={<ExplorePageSkeleton />}>
      <CustomerExplorePageContent {...props} />
    </Suspense>
  );
}

