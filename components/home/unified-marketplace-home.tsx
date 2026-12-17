"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Sparkles,
  Package,
  Wrench,
  UserCheck,
  GraduationCap,
  Briefcase,
  Store,
  MapPin,
  ArrowRight,
  CheckCircle2,
  Tag,
  Star,
  ExternalLink,
  ShoppingCart,
  Calendar,
  Clock,
  Building2,
  TrendingDown,
  ShieldCheck,
  ChevronRight,
  Filter,
  Layers,
  Phone,
  Mail,
  Zap,
  Award,
  BookOpen,
  FolderTree,
  Loader2,
  X,
  Navigation,
  ChevronDown,
  Trophy,
  Plus,
  Building,
  Car,
  UtensilsCrossed,
  Landmark,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useUserLocation } from "@/hooks/use-user-location";
import { useActiveIntent } from "@/hooks/use-active-intent";
import { IntentMarketplaceHub } from "@/components/home/intent-marketplace-hub";
import { useCartStore } from "@/store/slices/cart.store";
import { TrendingLocationCategories } from "@/components/home/trending-location-categories";
import { ProductStoresDialog } from "@/components/public/product-stores-dialog";
import { ServiceStoresDialog } from "@/components/public/service-stores-dialog";
import { ServiceBookingDialog, BookingServiceItem } from "@/components/checkout/service-booking-dialog";
import { buildDiscoverySeoUrl, detectSearchIntentVertical, extractCleanCity } from "@/lib/utils/seo-slug";
import { readStoredUserCoords } from "@/lib/utils/geo-location";
import { toast } from "sonner";

interface ProductData {
  id: number;
  name: string;
  slug?: string;
  description?: string;
  brand?: string | null;
  default_image_url?: string | null;
  suggested_price_inr?: string | number | null;
  category_name?: string | null;
  seller_info?: {
    business_name?: string;
    price?: number;
    city?: string;
    phone?: string;
  } | null;
}

interface ServiceData {
  id: number;
  name: string;
  slug?: string;
  description?: string;
  estimated_duration?: string | null;
  default_image_url?: string | null;
  suggested_price_inr?: string | number | null;
  category_name?: string | null;
  provider_info?: any;
}

interface ProfessionalData {
  id: number;
  name: string;
  slug?: string;
  profession_type?: string;
  about?: string | null;
  experience_years?: number | null;
  avatar_url?: string | null;
  city?: string | null;
  is_verified?: boolean;
  category_name?: string | null;
  avg_rating?: string | number;
  review_count?: number;
}

interface CourseData {
  id: number;
  name: string;
  slug?: string;
  description?: string;
  duration_value?: number;
  duration_unit?: string;
  thumbnail_url?: string | null;
  icon_url?: string | null;
  authority_type?: string | null;
  category_name?: string | null;
  seats_available?: number;
}

interface JobData {
  id: number;
  name?: string;
  title: string;
  slug?: string;
  department?: string;
  employment_type?: string;
  experience_level?: string;
  work_mode?: string;
  location?: string;
  salary_range?: string;
  openings_count?: number;
  company_name?: string;
}

interface BusinessData {
  id: number;
  name: string;
  slug?: string;
  city?: string | null;
  state?: string | null;
  locality?: string | null;
  phone?: string | null;
  logo_url?: string | null;
  business_type?: string | null;
  category_name?: string | null;
  is_verified?: boolean;
}

interface SearchResultItem {
  id: number | string;
  title: string;
  subtitle?: string;
  category_name?: string | null;
  subcategory_name?: string | null;
  category_type?: string;
  designation?: string;
  price?: string | number | null;
  slug?: string;
  href: string;
  profileHref?: string;
  listingHref?: string;
  storefrontHref?: string;
  business_name?: string;
  logo_url?: string | null;
  avatar_url?: string | null;
  type:
    | "business"
    | "professional"
    | "product"
    | "service"
    | "category"
    | "course"
    | "institute"
    | "teacher"
    | "practice"
    | "notes"
    | "job"
    | "property"
    | "vehicle"
    | "event"
    | "dish"
    | "room";
}

interface SearchResultsState {
  businesses: SearchResultItem[];
  professionals: SearchResultItem[];
  products: SearchResultItem[];
  services: SearchResultItem[];
  categories: SearchResultItem[];
  courses: SearchResultItem[];
  institutes: SearchResultItem[];
  teachers: SearchResultItem[];
  practice: SearchResultItem[];
  notes: SearchResultItem[];
  jobs?: SearchResultItem[];
  properties?: SearchResultItem[];
  vehicles?: SearchResultItem[];
  events?: SearchResultItem[];
  dishes?: SearchResultItem[];
  rooms?: SearchResultItem[];
}

// Curated product categories for the filter tabs (avoids showing all dozens of categories)
const CURATED_PRODUCT_TABS = [
  { id: "all", label: "Top Trending Picks" },
  { id: "groceries", label: "Groceries & Staples", keywords: ["atta", "rice", "dal", "flour", "oil", "vegetable", "fruit", "dairy", "milk", "biscuit", "cookie", "tea", "coffee"] },
  { id: "electronics", label: "Electronics & Tech", keywords: ["electronic", "gadget", "appliances", "phone", "macbook", "headphone"] },
  { id: "real_estate", label: "Heritage Villas & Living", keywords: ["villa", "colonial", "house", "luxury", "heritage"] },
  { id: "cleaners", label: "Cleaners & Repellents", keywords: ["clean", "wash", "repellent", "soap", "detergent", "sanitizer"] },
];

export function UnifiedMarketplaceHome() {
  const router = useRouter();
  const {
    location: userLocation,
    setLocation: setUserLocation,
    availableLocations,
    requestLocation,
    isDetecting,
    isDetected,
  } = useUserLocation();
  const { activeMode, intentConfig, clearActiveIntent } = useActiveIntent();
  const { addItem } = useCartStore();

  const displayCity = useMemo(() => {
    return userLocation && userLocation.toLowerCase() !== "all locations" ? userLocation : "Your Area";
  }, [userLocation]);

  // Unified Discovery Data
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<ProductData[]>([]);
  const [services, setServices] = useState<ServiceData[]>([]);
  const [professionals, setProfessionals] = useState<ProfessionalData[]>([]);
  const [courses, setCourses] = useState<CourseData[]>([]);
  const [jobs, setJobs] = useState<JobData[]>([]);
  const [businesses, setBusinesses] = useState<BusinessData[]>([]);
  const [properties, setProperties] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [dishes, setDishes] = useState<any[]>([]);

  const financialCount = useMemo(() => {
    return services.filter(
      (s: any) =>
        s.category_type === "finance" ||
        s.category_name?.toLowerCase().includes("finance") ||
        s.name?.toLowerCase().includes("finance") ||
        s.name?.toLowerCase().includes("loan") ||
        s.name?.toLowerCase().includes("tax") ||
        s.name?.toLowerCase().includes("wealth") ||
        s.name?.toLowerCase().includes("audit")
    ).length;
  }, [services]);

  // Search & Autocomplete State (Identical to PlatformAdminHeader)
  const [searchQuery, setSearchQuery] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [activeSearchTab, setActiveSearchTab] = useState<"all" | "products" | "services" | "businesses" | "professionals" | "categories">("all");
  const [searchResults, setSearchResults] = useState<SearchResultsState | null>(null);
  const [totalSearchCount, setTotalSearchCount] = useState(0);
  const heroSearchContainerRef = useRef<HTMLDivElement>(null);

  const [selectedProductTab, setSelectedProductTab] = useState<string>("all");

  // Modals state
  const [selectedProductForStores, setSelectedProductForStores] = useState<{ id: number | string; name: string } | null>(null);
  const [productStoresDialogOpen, setProductStoresDialogOpen] = useState(false);

  const [selectedServiceForStores, setSelectedServiceForStores] = useState<{ id: number | string; name: string } | null>(null);
  const [serviceStoresDialogOpen, setServiceStoresDialogOpen] = useState(false);

  const [selectedServiceForBooking, setSelectedServiceForBooking] = useState<BookingServiceItem | null>(null);
  const [serviceBookingDialogOpen, setServiceBookingDialogOpen] = useState(false);

  // Close search dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (heroSearchContainerRef.current && !heroSearchContainerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Instant live search debounced query
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      setTotalSearchCount(0);
      setIsSearching(false);
      setIsDropdownOpen(false);
      return;
    }

    setIsSearching(true);
    setIsDropdownOpen(true);

    const timer = setTimeout(async () => {
      try {
        let coordsParams = "";
        try {
          const parsed = readStoredUserCoords();
          if (parsed) {
            coordsParams = `&lat=${parsed.lat}&lng=${parsed.lng}`;
          }
        } catch {
          // ignore storage errors
        }
        const modeParam = activeMode ? `&mode=${encodeURIComponent(activeMode)}` : "";
        const res = await fetch(`/api/public/search?q=${encodeURIComponent(trimmed)}${coordsParams}${modeParam}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.results) {
            setSearchResults(data.results);
            setTotalSearchCount(data.total || 0);
          }
        }
      } catch (err) {
        console.error("Hero search fetch error:", err);
      } finally {
        setIsSearching(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [searchQuery, activeMode]);

  // Autocomplete filtering based on active pill
  const displayedSearchItems = useMemo(() => {
    if (!searchResults) return [];
    if (activeSearchTab === "products") return searchResults.products || [];
    if (activeSearchTab === "services") return searchResults.services || [];
    if (activeSearchTab === "businesses") return searchResults.businesses || [];
    if (activeSearchTab === "professionals") return searchResults.professionals || [];
    if (activeSearchTab === "categories") return searchResults.categories || [];

    return [
      ...(searchResults.categories || []),
      ...(searchResults.jobs || []),
      ...(searchResults.properties || []),
      ...(searchResults.vehicles || []),
      ...(searchResults.events || []),
      ...(searchResults.dishes || []),
      ...(searchResults.rooms || []),
      ...(searchResults.products || []),
      ...(searchResults.services || []),
      ...(searchResults.businesses || []),
      ...(searchResults.professionals || []),
      ...(searchResults.institutes || []),
      ...(searchResults.courses || []),
      ...(searchResults.teachers || []),
    ];
  }, [searchResults, activeSearchTab]);

  const searchCounts = useMemo(() => ({
    all: totalSearchCount,
    products: searchResults?.products?.length || 0,
    services: searchResults?.services?.length || 0,
    businesses: searchResults?.businesses?.length || 0,
    professionals: searchResults?.professionals?.length || 0,
    categories: searchResults?.categories?.length || 0,
    courses: searchResults?.courses?.length || 0,
  }), [totalSearchCount, searchResults]);

  // Load live data from /api/public/discovery
  useEffect(() => {
    let isMounted = true;
    async function fetchDiscovery() {
      try {
        setLoading(true);
        const cleanCity = extractCleanCity(userLocation);
        const cityParam = userLocation && userLocation.toLowerCase() !== "all locations" ? `&city=${encodeURIComponent(cleanCity || userLocation)}` : "";
        const res = await fetch(`/api/public/discovery?limit=12${cityParam}`);
        if (res.ok) {
          const json = await res.json();
          if (isMounted && json?.data) {
            setProducts(json.data.products || []);
            setServices(json.data.services || []);
            setProfessionals(json.data.professionals || []);
            setCourses(json.data.courses || []);
            setJobs(json.data.jobs || []);
            setBusinesses(json.data.businesses || []);
            setProperties(json.data.properties || []);
            setVehicles(json.data.vehicles || []);
            setEvents(json.data.events || []);
            setDishes(json.data.dishes || []);
          }
        }
      } catch (err) {
        console.error("Failed to load discovery data:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    fetchDiscovery();
    return () => {
      isMounted = false;
    };
  }, [userLocation]);

  // Filtered Products for the curated product section (Limited to top 8, 4 per row)
  const displayedProducts = useMemo(() => {
    if (selectedProductTab === "all") {
      return products.slice(0, 8);
    }
    const tabObj = CURATED_PRODUCT_TABS.find((t) => t.id === selectedProductTab);
    if (!tabObj || !tabObj.keywords) {
      return products.slice(0, 8);
    }
    const filtered = products.filter((p) => {
      const text = `${p.name} ${p.category_name || ""} ${p.description || ""}`.toLowerCase();
      return tabObj.keywords!.some((kw) => text.includes(kw));
    });
    return (filtered.length > 0 ? filtered : products).slice(0, 8);
  }, [products, selectedProductTab]);

  // Handle Quick Search Submission
  const handleSearch = (e?: React.FormEvent, customQuery?: string) => {
    if (e) e.preventDefault();
    const q = (customQuery !== undefined ? customQuery : searchQuery).trim();
    if (!q) return;
    setIsDropdownOpen(false);
    const cleanCity = extractCleanCity(userLocation);
    if (intentConfig) {
      const basePath = buildDiscoverySeoUrl({ type: intentConfig.discoveryType, city: cleanCity });
      router.push(`${basePath}?q=${encodeURIComponent(q)}`);
      return;
    }
    const detectedType = detectSearchIntentVertical(q);
    if (detectedType) {
      const basePath = buildDiscoverySeoUrl({ type: detectedType, city: cleanCity });
      router.push(`${basePath}?q=${encodeURIComponent(q)}`);
      return;
    }
    const counts = [
      { type: "course", count: searchCounts.courses },
      { type: "product", count: searchCounts.products },
      { type: "service", count: searchCounts.services },
      { type: "professional", count: searchCounts.professionals },
      { type: "business", count: searchCounts.businesses },
    ].filter((c) => c.count > 0);
    if (counts.length > 0) {
      counts.sort((a, b) => b.count - a.count);
      const basePath = buildDiscoverySeoUrl({ type: counts[0].type, city: cleanCity });
      router.push(`${basePath}?q=${encodeURIComponent(q)}`);
      return;
    }
    const locParam = userLocation && userLocation !== "All Locations" ? `&city=${encodeURIComponent(cleanCity || userLocation)}` : "";
    router.push(`/explore?q=${encodeURIComponent(q)}${locParam}`);
  };

  // Add Product to Cart handler
  const handleAddToCart = (product: ProductData) => {
    const price = Number(product.seller_info?.price ?? product.suggested_price_inr ?? 0);
    addItem({
      id: product.id,
      name: product.name,
      price: price,
      regular_price: price,
      image_url: product.default_image_url || null,
      unit: "pcs",
      business_id: 25, // Pandeypur Mega Store
      business_name: product.seller_info?.business_name || "Pandeypur Mega Department Store",
      item_type: "product",
    });
    toast.success(`Added "${product.name}" to cart!`);
  };

  return (
    <div className="flex-1 flex flex-col w-full bg-background">
      {/* ================= 1. HERO SECTION (143PANDA DISCOVERY THEME) ================= */}
      <section className="relative overflow-visible min-h-[480px] sm:min-h-[540px] flex items-center py-12 sm:py-16 bg-white border-b border-slate-100">

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full space-y-8">
          {/* Google-Style Centered Search Hero */}
          <div className="max-w-3xl mx-auto text-center space-y-6 py-4 sm:py-8">
            {/* Location Pill */}
            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== "undefined") {
                    window.dispatchEvent(new CustomEvent("edubird-open-location-dialog"));
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0c1a2e] hover:bg-[#152742] text-white border border-slate-700/60 text-xs font-bold transition-all cursor-pointer shadow-md active:scale-95"
                title="Click to select or change location"
              >
                <MapPin className="size-3.5 text-amber-400" />
                <span>Location: <strong className="text-white">{displayCity}</strong></span>
                <span className="text-[11px] text-amber-400/90 ml-0.5">Change ⌵</span>
              </button>
            </div>

            {/* Centered Brand Logo */}
            <div className="flex justify-center py-1">
              <Image
                src="/images/143panda-logo.png"
                alt="143Panda"
                width={300}
                height={120}
                priority
                className="h-24 sm:h-28 md:h-32 w-auto object-contain select-none"
              />
            </div>

            {/* Centered Search Box & Autocomplete */}
            <div ref={heroSearchContainerRef} className="relative max-w-2xl mx-auto w-full space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSearch();
                }}
                className="relative group flex items-center bg-white rounded-full shadow-[0_8px_30px_rgba(0,0,0,0.12)] border border-sky-100 px-3 sm:px-4 py-2 sm:py-2.5 transition-all focus-within:ring-4 focus-within:ring-sky-400/20"
              >
                <div className="pl-1 flex items-center pointer-events-none text-sky-500">
                  <Search className="size-5" />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => {
                    if (searchQuery.trim()) setIsDropdownOpen(true);
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchQuery(val);
                    if (val.trim()) {
                      setIsDropdownOpen(true);
                    } else {
                      setIsDropdownOpen(false);
                    }
                  }}
                  placeholder={intentConfig ? intentConfig.searchPlaceholder : "What are you looking for?"}
                  className="w-full h-11 pl-3 pr-4 bg-transparent text-slate-900 placeholder:text-slate-400 text-xs sm:text-sm font-medium focus:outline-none focus:ring-0 border-0"
                />

                <div className="flex items-center gap-1.5 shrink-0 pr-1">
                  {isSearching ? (
                    <Loader2 className="size-4 animate-spin text-sky-500 mr-1" />
                  ) : searchQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setSearchResults(null);
                        setIsDropdownOpen(false);
                      }}
                      className="p-1 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer mr-1 transition-colors"
                      title="Clear search"
                    >
                      <X className="size-4" />
                    </button>
                  ) : null}

                  <Button
                    type="submit"
                    size="icon"
                    className="size-10 sm:size-11 rounded-full bg-[#0080ff] hover:bg-[#0070e0] active:scale-95 text-white shadow-md cursor-pointer transition-transform shrink-0"
                    title="Search"
                  >
                    <Search className="size-5" />
                  </Button>
                </div>
              </form>

                {/* ================= AUTOCOMPLETE SEARCH SUGGESTIONS DROPDOWN ================= */}
                {isDropdownOpen && searchQuery.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-[58px] w-full bg-card rounded-2xl border border-border shadow-2xl z-50 overflow-hidden flex flex-col animate-in fade-in slide-in-from-top-2 duration-150">
                    {/* Filter Pills Header */}
                    <div className="flex items-center gap-1.5 p-2.5 border-b bg-muted/40 overflow-x-auto scrollbar-none text-xs">
                      <button
                        type="button"
                        onClick={() => setActiveSearchTab("all")}
                        className={`px-2.5 py-1 rounded-full font-bold transition-all cursor-pointer whitespace-nowrap text-[11px] ${activeSearchTab === "all"
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "bg-background text-muted-foreground border hover:bg-muted"
                          }`}
                      >
                        All ({searchCounts.all})
                      </button>

                      {searchCounts.products > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveSearchTab("products")}
                          className={`px-2.5 py-1 rounded-full font-semibold transition-all cursor-pointer whitespace-nowrap text-[11px] flex items-center gap-1.5 ${activeSearchTab === "products"
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "bg-background text-muted-foreground border hover:bg-muted"
                            }`}
                        >
                          <Package className="size-3" />
                          <span>Products ({searchCounts.products})</span>
                        </button>
                      )}

                      {searchCounts.services > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveSearchTab("services")}
                          className={`px-2.5 py-1 rounded-full font-semibold transition-all cursor-pointer whitespace-nowrap text-[11px] flex items-center gap-1.5 ${activeSearchTab === "services"
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "bg-background text-muted-foreground border hover:bg-muted"
                            }`}
                        >
                          <Briefcase className="size-3" />
                          <span>Services ({searchCounts.services})</span>
                        </button>
                      )}

                      {searchCounts.businesses > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveSearchTab("businesses")}
                          className={`px-2.5 py-1 rounded-full font-semibold transition-all cursor-pointer whitespace-nowrap text-[11px] flex items-center gap-1.5 ${activeSearchTab === "businesses"
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "bg-background text-muted-foreground border hover:bg-muted"
                            }`}
                        >
                          <Building2 className="size-3" />
                          <span>Businesses ({searchCounts.businesses})</span>
                        </button>
                      )}

                      {searchCounts.professionals > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveSearchTab("professionals")}
                          className={`px-2.5 py-1 rounded-full font-semibold transition-all cursor-pointer whitespace-nowrap text-[11px] flex items-center gap-1.5 ${activeSearchTab === "professionals"
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "bg-background text-muted-foreground border hover:bg-muted"
                            }`}
                        >
                          <UserCheck className="size-3" />
                          <span>Professionals ({searchCounts.professionals})</span>
                        </button>
                      )}

                      {searchCounts.categories > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveSearchTab("categories")}
                          className={`px-2.5 py-1 rounded-full font-semibold transition-all cursor-pointer whitespace-nowrap text-[11px] flex items-center gap-1.5 ${activeSearchTab === "categories"
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "bg-background text-muted-foreground border hover:bg-muted"
                            }`}
                        >
                          <FolderTree className="size-3" />
                          <span>Categories ({searchCounts.categories})</span>
                        </button>
                      )}
                    </div>

                    {/* Suggestions List Container */}
                    <div className="max-h-[380px] overflow-y-auto divide-y divide-border/50 text-left">
                      {displayedSearchItems.length === 0 ? (
                        <div className="p-6 text-center space-y-2">
                          <p className="text-xs font-semibold text-muted-foreground">
                            No results found for &quot;<span className="text-foreground">{searchQuery}</span>&quot;
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="mt-1 text-xs cursor-pointer"
                            onClick={() => {
                              setIsDropdownOpen(false);
                              handleSearch();
                            }}
                          >
                            Search Full Marketplace
                          </Button>
                        </div>
                      ) : (
                        displayedSearchItems.map((item, idx) => {
                          const isProfile = item.type === "business" || item.type === "professional";

                          return (
                            <div
                              key={`${item.type}-${item.id}-${idx}`}
                              className="p-3 hover:bg-muted/50 transition-colors flex items-center justify-between gap-3 group"
                            >
                              {/* Left: Icon, Name, Category Badges & Subtitle */}
                              <div
                                onClick={() => {
                                  setIsDropdownOpen(false);
                                  if (item.type === "product") {
                                    router.push(`${buildDiscoverySeoUrl({ type: "product", category: item.title, city: extractCleanCity(userLocation) })}?q=${encodeURIComponent(item.title)}`);
                                  } else if (isProfile) {
                                    router.push(item.profileHref || item.href);
                                  } else {
                                    router.push(item.storefrontHref || item.listingHref || item.href);
                                  }
                                }}
                                className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer text-left"
                              >
                                {/* Icon Badge */}
                                <div
                                  className={`size-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${item.type === "product"
                                    ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
                                    : item.type === "service"
                                      ? "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-400"
                                      : item.type === "business"
                                        ? "bg-blue-100 text-[#0066EE] dark:bg-blue-950 dark:text-blue-400"
                                        : item.type === "professional"
                                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                                          : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                                    }`}
                                >
                                  {item.type === "product" ? (
                                    <Package className="size-4" />
                                  ) : item.type === "service" ? (
                                    <Briefcase className="size-4" />
                                  ) : item.type === "business" ? (
                                    <Building2 className="size-4" />
                                  ) : item.type === "professional" ? (
                                    <UserCheck className="size-4" />
                                  ) : (
                                    <FolderTree className="size-4" />
                                  )}
                                </div>

                                {/* Text info */}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-bold text-foreground group-hover:text-primary transition-colors">
                                      {item.title}
                                    </span>

                                    {/* Type Pill */}
                                    <Badge
                                      variant="outline"
                                      className={`text-[9px] px-1.5 py-0 uppercase font-bold tracking-wider ${item.type === "product"
                                        ? "border-amber-300 text-amber-700 bg-amber-50 dark:bg-amber-950/40"
                                        : item.type === "service"
                                          ? "border-sky-300 text-sky-700 bg-sky-50 dark:bg-sky-950/40"
                                            : item.type === "business"
                                              ? "border-blue-300 text-[#0066EE] bg-blue-50 dark:bg-blue-950/40"
                                              : item.type === "professional"
                                                ? "border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40"
                                                : "border-slate-300 text-slate-800 bg-slate-50 dark:bg-slate-800/60"
                                        }`}
                                    >
                                      {item.type}
                                    </Badge>

                                    {item.category_name && item.type !== "category" && (
                                      <Badge
                                        variant="secondary"
                                        className="text-[10px] px-1.5 py-0 bg-muted text-muted-foreground font-semibold flex items-center gap-1"
                                      >
                                        <Tag className="size-2.5" />
                                        <span>{item.category_name}</span>
                                      </Badge>
                                    )}
                                  </div>

                                  {item.subtitle && item.type !== "product" && (
                                    <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-1">
                                      {item.subtitle}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {/* Right: Quick Action Buttons */}
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isProfile && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="default"
                                    className="h-6 text-[10px] font-bold px-2 bg-primary hover:bg-primary/90 text-primary-foreground gap-1 cursor-pointer"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setIsDropdownOpen(false);
                                      router.push(item.profileHref || item.href);
                                    }}
                                  >
                                    <span>View Profile</span>
                                    <ExternalLink className="size-2.5" />
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Dropdown Footer: View All Listings */}
                    <div className="p-2 bg-muted/40 border-t flex items-center justify-between text-xs px-3">
                      <span className="text-[10px] text-muted-foreground">
                        Top suggestions for &quot;<strong className="text-foreground">{searchQuery}</strong>&quot;
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 text-[11px] font-bold text-primary hover:text-primary gap-1 cursor-pointer p-0 hover:bg-transparent"
                        onClick={() => {
                          setIsDropdownOpen(false);
                          handleSearch();
                        }}
                      >
                        <span>View All</span>
                        <ArrowRight className="size-3" />
                      </Button>
                    </div>
                  </div>
                )}
            </div>
            {/* Brand Slogan */}
            <div className="pt-2 text-center">
              <Link
                href="/143-reasons-to-love-your-neighbourhood-businesses"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-600 hover:text-[#0066EE] transition-colors group"
              >
                <span>
                  <span className="font-bold text-[#0066EE]">143</span> Reasons to Love Your
                  Neighbourhood Businesses{" "}
                  <span className="text-slate-400 mx-0.5">&mdash;</span>{" "}
                  <span className="font-semibold text-slate-800 group-hover:text-[#0066EE] group-hover:underline">
                    Just Ask Panda
                  </span>
                </span>
              </Link>
            </div>

            {intentConfig && (
              <div className="flex items-center justify-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-[#0052CC] text-xs font-bold">
                  <span>{intentConfig.modeBadge} Active</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await clearActiveIntent();
                      if (typeof window !== "undefined") {
                        window.dispatchEvent(new CustomEvent("143panda-open-intent-selector"));
                      }
                    }}
                    className="ml-1 underline hover:text-[#0066EE] cursor-pointer"
                  >
                    Change Mode
                  </button>
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ================= 2. 143PANDA INTENT-BASED MARKETPLACE FLOW ================= */}
      <IntentMarketplaceHub locationLabel={userLocation} />

      {/* ================= 8. WHY CHOOSE EDUBIRD PLATFORM ================= */}
      <section className="py-14 sm:py-18 bg-muted/15">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <Badge variant="outline" className="text-xs font-bold text-primary bg-primary/10 border-primary/20">
              Platform Guarantee
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
              Why Thousands Trust EduBird
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Built to make local commerce, skill education, and professional consultations transparent and effortless.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                title: "18+ Verified Stores",
                desc: "Compare identical goods across local stores and buy at the lowest verified market price.",
                icon: Store,
              },
              {
                title: "100% Vetted Profiles",
                desc: "Every professional and service provider undergoes credential verification before listing.",
                icon: ShieldCheck,
              },
              {
                title: "Fast Local Delivery",
                desc: "Same-day delivery and convenient store counter pickup across Pandeypur and Varanasi.",
                icon: Zap,
              },
              {
                title: "Direct Support & Return",
                desc: "Dedicated support team ensuring smooth order tracking, refunds, and resolution.",
                icon: CheckCircle2,
              },
            ].map((feature, i) => {
              const Icon = feature.icon;
              return (
                <div key={i} className="p-5 rounded-2xl border border-border/60 bg-card space-y-2.5 text-center flex flex-col items-center">
                  <div className="size-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <Icon className="size-6" />
                  </div>
                  <h3 className="font-bold text-sm text-foreground">{feature.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{feature.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================= DIALOGS ================= */}
      {/* 1. Multi-Store Product Comparison Dialog */}
      <ProductStoresDialog
        productId={selectedProductForStores?.id ?? null}
        productName={selectedProductForStores?.name}
        open={productStoresDialogOpen}
        onOpenChange={setProductStoresDialogOpen}
      />

      {/* 2. Multi-Store Service Comparison Dialog */}
      <ServiceStoresDialog
        serviceId={selectedServiceForStores?.id ?? null}
        serviceName={selectedServiceForStores?.name}
        open={serviceStoresDialogOpen}
        onOpenChange={setServiceStoresDialogOpen}
        onBookService={(bookingItem) => {
          setSelectedServiceForBooking(bookingItem);
          setServiceBookingDialogOpen(true);
        }}
      />

      {/* 3. Instant Service Booking Dialog */}
      <ServiceBookingDialog
        open={serviceBookingDialogOpen}
        onOpenChange={setServiceBookingDialogOpen}
        service={selectedServiceForBooking}
      />
    </div>
  );
}
