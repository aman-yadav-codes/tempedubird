"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { usePathname } from "next/navigation";
import {
  Globe,
  MapPin,
  FolderTree,
  Search,
  ChevronRight,
  ChevronDown,
  Loader2,
  CheckCircle2,
  XCircle,
  Plus,
  ArrowLeft,
  Building2,
  Package,
  Briefcase,
  BookOpen,
  Car,
  Home,
  Calendar,
  UtensilsCrossed,
  Bed,
  Layers,
  Filter,
  Sparkles,
  RefreshCw,
  Landmark,
  GraduationCap,
  Compass,
  FileText,
  UserCheck,
  Pencil,
  Trash2,
  Upload,
  Download,
  ChevronLeft,
  AlertTriangle,
  Hash,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useAuthStore } from "@/store";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import {
  resolveValidListingType,
  getRequiredBusinessCategorySlug,
  filterBusinessCategoriesForListingType,
} from "@/lib/catalog/listing-types";
import { SeoDefaultValuesTab } from "./seo-default-values-tab";

// 13 Platform Canonical Listing Types for SEO Locations Management
export const SEO_LISTING_TYPES = [
  { key: "businesses", label: "Businesses", categoryType: "business", icon: Building2 },
  { key: "services", label: "Services", categoryType: "service", icon: Briefcase },
  { key: "products", label: "Products", categoryType: "product", icon: Package },
  { key: "professionals", label: "Professionals", categoryType: "professional", icon: UserCheck },
  { key: "courses", label: "Courses", categoryType: "course", icon: BookOpen },
  { key: "events", label: "Events", categoryType: "event", icon: Calendar },
  { key: "jobs", label: "Jobs", categoryType: "job", icon: FileText },
  { key: "property", label: "Property", categoryType: "property", icon: Home },
  { key: "vehicle", label: "Vehicle", categoryType: "vehicle", icon: Car },
  { key: "finance", label: "Finance", categoryType: "finance", icon: Landmark },
  { key: "dishes", label: "Dishes", categoryType: "dish", icon: UtensilsCrossed },
  { key: "rooms", label: "Rooms", categoryType: "room", icon: Bed },
  { key: "places", label: "Places to Visit", categoryType: "places", icon: Compass },
];

interface SubcategoryItem {
  id: number;
  name: string;
  slug: string;
  parent_id: number;
  category_type?: string;
  is_active: boolean;
  is_seo_active: boolean;
}

interface CategoryItem {
  id: number;
  name: string;
  slug: string;
  category_type: string;
  business_category_id?: number | null;
  icon_url?: string | null;
  is_active: boolean;
  is_seo_active: boolean;
  subcategories?: SubcategoryItem[];
  subcategoriesCount?: number;
  activeSubcategoriesCount?: number;
}

interface LocationItem {
  id: number;
  name: string;
  slug: string;
  type: string;
  parent_id: number | null;
  country_code?: string | null;
  country?: string | null;
  state?: string | null;
  county?: string | null;
  city?: string | null;
  neighborhood?: string | null;
  area?: string | null;
  postal_code?: string | null;
  pincode?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  description?: string | null;
  is_active: boolean;
  is_seo_active: boolean;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
  canonical_url?: string | null;
  source_name?: string | null;
  children_count: number;
  active_children_count?: number;
  postal_codes_count?: number;
}

interface PostalCodeItem {
  id: number;
  code: string;
  code_type: string;
  country_code: string;
  country_name: string;
  state_name?: string | null;
  county_or_district?: string | null;
  primary_city?: string | null;
  place_name?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  source_name?: string | null;
  is_active: boolean;
  is_seo_active: boolean;
  linked_locations_count?: number;
}

const LOCATION_TYPE_OPTIONS = [
  { value: "all", label: "All Types" },
  { value: "country", label: "Country" },
  { value: "state", label: "State" },
  { value: "county", label: "County / District" },
  { value: "city", label: "City" },
  { value: "town", label: "Town" },
  { value: "neighborhood", label: "Neighborhood / Area" },
  { value: "postal_code", label: "ZIP / PIN Codes" },
] as const;

function parseSimpleCsv(text: string): Array<Record<string, string>> {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string) => {
    const cols: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cols.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  };

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const result: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] ?? "";
    });
    result.push(row);
  }
  return result;
}

interface BreadcrumbItem {
  id: number | null;
  name: string;
  type: string;
  slug?: string;
}

const LISTING_TYPE_DISABLED_ROUTE_MARKERS: Record<string, string[]> = {
  service: ["/marketing/services", "/catalog/services", "/admin/services"],
  product: ["/marketing/products", "/catalog/products"],
  course: ["/marketing/courses", "/catalog/courses"],
  job: ["/staff/jobs", "/catalog/jobs"],
  property: ["/marketing/properties", "/catalog/properties"],
  vehicle: ["/marketing/vehicles", "/catalog/vehicles"],
  event: ["/marketing/events", "/catalog/events"],
  dish: ["/marketing/dishes", "/catalog/dishes"],
  room: ["/marketing/rooms", "/catalog/rooms"],
  places: ["/marketing/places", "/catalog/places"],
};

export function SeoLocationsManager() {
  const { user, accessToken, disabledBusinessTypeRoutes } = useAuthStore();
  const pathname = usePathname();
  const isPlatformAdminPanel = isPlatformAdminUser(user) || Boolean(pathname?.startsWith("/platformadmin"));
  const [activeTab, setActiveTab] = useState<"category" | "location" | "defaults">("category");

  // ==========================================
  // Category Tab States (1. Listing Type -> 2. Business Category -> 3. Subcategories)
  // ==========================================
  const [isBusinessMode, setIsBusinessMode] = useState<boolean>(
    process.env.NEXT_PUBLIC_APP_MODE === "business"
  );
  const [allowedListingTypes, setAllowedListingTypes] = useState<string[] | null>(null);
  const [selectedListingType, setSelectedListingType] = useState<string>("businesses");
  const [selectedBusinessCategory, setSelectedBusinessCategory] = useState<string>("all");
  const [businessCategories, setBusinessCategories] = useState<Array<{ id: number; name: string; slug: string }>>([]);
  const [categorySearch, setCategorySearch] = useState<string>("");
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loadingCategories, setLoadingCategories] = useState<boolean>(true);
  const [expandedCategories, setExpandedCategories] = useState<Set<number>>(new Set());
  const [categorySummary, setCategorySummary] = useState<{ seoActive: number; inactive: number; total: number }>({
    seoActive: 0,
    inactive: 0,
    total: 0,
  });

  const visibleListingTypes = useMemo(() => {
    if (!isBusinessMode) return SEO_LISTING_TYPES;

    const disabledRoutes = (disabledBusinessTypeRoutes || []).map((r) => r.toLowerCase());
    const isDisabledByRoute = (categoryType: string) => {
      const markers = LISTING_TYPE_DISABLED_ROUTE_MARKERS[categoryType];
      if (!markers || disabledRoutes.length === 0) return false;
      return markers.some((m) => disabledRoutes.some((dr) => dr.includes(m)));
    };

    if (allowedListingTypes === null) {
      return [SEO_LISTING_TYPES[0]];
    }

    const allowedSet = new Set(allowedListingTypes.map((t) => t.toLowerCase().trim()));
    const filtered = SEO_LISTING_TYPES.filter(
      (lt) => allowedSet.has(lt.categoryType) && !isDisabledByRoute(lt.categoryType)
    );
    return filtered.length > 0 ? filtered : [SEO_LISTING_TYPES[0]];
  }, [isBusinessMode, allowedListingTypes, disabledBusinessTypeRoutes]);

  const currentListingType = useMemo(() => {
    return (
      visibleListingTypes.find(
        (t) => t.key === selectedListingType || t.categoryType === selectedListingType
      ) || visibleListingTypes[0] || SEO_LISTING_TYPES[0]
    );
  }, [selectedListingType, visibleListingTypes]);

  const availableBusinessCategories = useMemo(() => {
    return filterBusinessCategoriesForListingType(selectedListingType, businessCategories);
  }, [selectedListingType, businessCategories]);

  // ==========================================
  // Location Tab States
  // ==========================================
  const [currentParentId, setCurrentParentId] = useState<number | null>(null);
  const [currentParentMeta, setCurrentParentMeta] = useState<any>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([
    { id: null, name: "All locations", type: "root" },
  ]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [postalCodes, setPostalCodes] = useState<PostalCodeItem[]>([]);
  const [locationSearch, setLocationSearch] = useState<string>("");
  const [locationTypeFilter, setLocationTypeFilter] = useState<string>("all");
  const [locationPage, setLocationPage] = useState<number>(1);
  const [locationPagination, setLocationPagination] = useState<{
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
  }>({ page: 1, limit: 50, totalCount: 0, totalPages: 1 });
  const [loadingLocations, setLoadingLocations] = useState<boolean>(true);
  const [locationSummary, setLocationSummary] = useState<{
    seoActive: number;
    inactive: number;
    total: number;
    totalPostalCodes?: number;
    seoActivePostalCodes?: number;
  }>({
    seoActive: 0,
    inactive: 0,
    total: 0,
    totalPostalCodes: 0,
    seoActivePostalCodes: 0,
  });

  // Add / Edit Location Dialog
  const [addLocationDialogOpen, setAddLocationDialogOpen] = useState<boolean>(false);
  const [editingLocationId, setEditingLocationId] = useState<number | null>(null);
  const [newLocationName, setNewLocationName] = useState<string>("");
  const [newLocationSlug, setNewLocationSlug] = useState<string>("");
  const [newLocationType, setNewLocationType] = useState<string>("city");
  const [newCountry, setNewCountry] = useState<string>("");
  const [newStateName, setNewStateName] = useState<string>("");
  const [newCountyName, setNewCountyName] = useState<string>("");
  const [newCityName, setNewCityName] = useState<string>("");
  const [newNeighborhoodName, setNewNeighborhoodName] = useState<string>("");
  const [newPostalCode, setNewPostalCode] = useState<string>("");
  const [newLatitude, setNewLatitude] = useState<string>("");
  const [newLongitude, setNewLongitude] = useState<string>("");
  const [newDescription, setNewDescription] = useState<string>("");
  const [newStatusActive, setNewStatusActive] = useState<boolean>(true);
  const [newSeoActive, setNewSeoActive] = useState<boolean>(true);
  const [newSeoTitle, setNewSeoTitle] = useState<string>("");
  const [newSeoDescription, setNewSeoDescription] = useState<string>("");
  const [newSeoKeywords, setNewSeoKeywords] = useState<string>("");
  const [newCanonicalUrl, setNewCanonicalUrl] = useState<string>("");
  const [duplicateWarning, setDuplicateWarning] = useState<string>("");
  const [creatingLocation, setCreatingLocation] = useState<boolean>(false);

  // Safe Delete / Deactivate Dialog
  const [deleteTarget, setDeleteTarget] = useState<LocationItem | null>(null);
  const [deletingLocation, setDeletingLocation] = useState<boolean>(false);

  // CSV Bulk Import Dialog
  const [csvDialogOpen, setCsvDialogOpen] = useState<boolean>(false);
  const [csvRawText, setCsvRawText] = useState<string>("");
  const [csvPreviewData, setCsvPreviewData] = useState<any>(null);
  const [csvPreviewing, setCsvPreviewing] = useState<boolean>(false);
  const [csvImporting, setCsvImporting] = useState<boolean>(false);

  // ==========================================
  // Fetch Categories strictly by Listing Type & Business Category
  // ==========================================
  const fetchCategories = useCallback(async () => {
    setLoadingCategories(true);
    try {
      const ltParam = `listing_type=${encodeURIComponent(currentListingType.categoryType)}`;
      const bizParam =
        selectedBusinessCategory && selectedBusinessCategory !== "all"
          ? `&business_category_slug=${encodeURIComponent(selectedBusinessCategory)}`
          : "";
      const searchParam = categorySearch ? `&search=${encodeURIComponent(categorySearch)}` : "";
      const res = await fetch(
        `/api/platformadmin/seo-locations/categories?${ltParam}${bizParam}${searchParam}`,
        {
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        }
      );
      const json = await res.json();
      if (json.success) {
        if (typeof json.isBusinessMode === "boolean") {
          setIsBusinessMode(json.isBusinessMode);
        }
        if (Array.isArray(json.allowedListingTypes)) {
          setAllowedListingTypes(json.allowedListingTypes);
        } else if (json.isBusinessMode === false) {
          setAllowedListingTypes(null);
        }
        setCategories(json.categories || []);
        if (json.summary) setCategorySummary(json.summary);
        if (json.businessCategories) {
          setBusinessCategories(json.businessCategories);
        }
        // Expand first 3 categories by default
        if (json.categories && json.categories.length > 0) {
          setExpandedCategories(new Set(json.categories.slice(0, 3).map((c: any) => c.id)));
        }
      } else {
        toast.error(json.error || "Failed to load categories.");
      }
    } catch (err: any) {
      toast.error(err.message || "Network error loading categories.");
    } finally {
      setLoadingCategories(false);
    }
  }, [accessToken, currentListingType.categoryType, selectedBusinessCategory, categorySearch]);

  useEffect(() => {
    if (activeTab === "category") {
      fetchCategories();
    }
  }, [fetchCategories, activeTab]);

  // ==========================================
  // Fetch Locations
  // ==========================================
  const fetchLocations = useCallback(async () => {
    setLoadingLocations(true);
    try {
      const qs = new URLSearchParams();
      if (currentParentId !== null) qs.set("parent_id", String(currentParentId));
      if (locationSearch.trim()) qs.set("search", locationSearch.trim());
      if (locationTypeFilter && locationTypeFilter !== "all") qs.set("type", locationTypeFilter);
      qs.set("page", String(locationPage));
      qs.set("limit", "50");

      const res = await fetch(`/api/platformadmin/seo-locations/locations?${qs.toString()}`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      });
      const json = await res.json();
      if (json.success) {
        setLocations(json.locations || []);
        setPostalCodes(json.postalCodes || []);
        setCurrentParentMeta(json.currentParent || null);
        if (json.breadcrumbs) setBreadcrumbs(json.breadcrumbs);
        if (json.summary) setLocationSummary(json.summary);
        if (json.pagination) setLocationPagination(json.pagination);
      } else {
        toast.error(json.error || "Failed to load locations.");
      }
    } catch (err: any) {
      toast.error(err.message || "Network error loading locations.");
    } finally {
      setLoadingLocations(false);
    }
  }, [accessToken, currentParentId, locationSearch, locationTypeFilter, locationPage]);

  useEffect(() => {
    if (activeTab === "location") {
      fetchLocations();
    }
  }, [fetchLocations, activeTab]);

  // ==========================================
  // Toggle Category / Subcategory SEO Active
  // ==========================================
  const handleToggleCategory = async (id: number, currentActive: boolean, isRoot: boolean) => {
    const nextActive = !currentActive;

    // Optimistic update
    setCategories((prev) =>
      prev.map((cat) => {
        if (cat.id === id) {
          return {
            ...cat,
            is_seo_active: nextActive,
            is_active: nextActive,
          };
        }
        if (cat.subcategories) {
          const subIdx = cat.subcategories.findIndex((s) => s.id === id);
          if (subIdx !== -1) {
            const updatedSubs = [...cat.subcategories];
            updatedSubs[subIdx] = {
              ...updatedSubs[subIdx],
              is_seo_active: nextActive,
              is_active: nextActive,
            };
            return {
              ...cat,
              subcategories: updatedSubs,
              activeSubcategoriesCount: updatedSubs.filter((s) => s.is_seo_active).length,
            };
          }
        }
        return cat;
      })
    );

    try {
      const res = await fetch("/api/platformadmin/seo-locations/categories", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ id, is_seo_active: nextActive }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(
          nextActive
            ? "Marked SEO Active — Will now appear on listing pages"
            : "Marked Inactive — Hidden from listing pages"
        );
        if (json.summary) setCategorySummary(json.summary);
      } else {
        toast.error(json.error || "Failed to update status.");
        fetchCategories(); // revert
      }
    } catch (err: any) {
      toast.error(err.message || "Network error.");
      fetchCategories();
    }
  };

  // Toggle all subcategories of a category
  const handleToggleAllSubcategories = async (category: CategoryItem, activate: boolean) => {
    if (!category.subcategories || category.subcategories.length === 0) return;

    // Optimistic update
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id === category.id) {
          const updatedSubs = (c.subcategories || []).map((s) => ({
            ...s,
            is_seo_active: activate,
            is_active: activate,
          }));
          return {
            ...c,
            is_seo_active: activate,
            is_active: activate,
            subcategories: updatedSubs,
            activeSubcategoriesCount: activate ? updatedSubs.length : 0,
          };
        }
        return c;
      })
    );

    try {
      const res = await fetch("/api/platformadmin/seo-locations/categories", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          id: category.id,
          is_seo_active: activate,
          cascade: true,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(
          activate
            ? `Activated category and all ${category.subcategories.length} subcategories`
            : `Deactivated category and all subcategories`
        );
        if (json.summary) setCategorySummary(json.summary);
      } else {
        toast.error(json.error || "Failed to update category.");
        fetchCategories();
      }
    } catch (err: any) {
      toast.error(err.message || "Network error.");
      fetchCategories();
    }
  };

  // Toggle Category Accordion Expand
  const toggleAccordion = (id: number) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // ==========================================
  // Toggle Location SEO Active
  // ==========================================
  const handleToggleLocation = async (id: number, currentActive: boolean) => {
    const nextActive = !currentActive;

    // Optimistic update
    setLocations((prev) =>
      prev.map((loc) =>
        loc.id === id ? { ...loc, is_seo_active: nextActive, is_active: nextActive } : loc
      )
    );

    try {
      const res = await fetch("/api/platformadmin/seo-locations/locations", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ id, is_seo_active: nextActive }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(
          nextActive
            ? "Location marked SEO Active — Will now appear in public location selectors & listings"
            : "Location marked Inactive — Hidden from public listing filters"
        );
        if (json.summary) setLocationSummary(json.summary);
      } else {
        toast.error(json.error || "Failed to update location.");
        fetchLocations();
      }
    } catch (err: any) {
      toast.error(err.message || "Network error.");
      fetchLocations();
    }
  };

  const handleTogglePostalCode = async (pcId: number, currentActive: boolean) => {
    const nextActive = !currentActive;
    setPostalCodes((prev) =>
      prev.map((pc) => (pc.id === pcId ? { ...pc, is_seo_active: nextActive, is_active: nextActive } : pc))
    );
    try {
      const res = await fetch("/api/platformadmin/seo-locations/locations", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ postal_code_id: pcId, is_seo_active: nextActive }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(nextActive ? "Postal code SEO enabled" : "Postal code SEO disabled");
        if (json.summary) setLocationSummary(json.summary);
      } else {
        toast.error(json.error || "Failed to update postal code.");
        fetchLocations();
      }
    } catch (err: any) {
      toast.error(err.message || "Network error.");
      fetchLocations();
    }
  };

  const suggestDefaultChildType = (parentType?: string | null): string => {
    switch (String(parentType || "").toLowerCase()) {
      case "country":
        return "state";
      case "state":
        return currentParentMeta?.country_code === "US" ? "county" : "city";
      case "county":
        return "city";
      case "city":
      case "town":
        return "neighborhood";
      case "neighborhood":
      case "area":
        return "postal_code";
      default:
        return "country";
    }
  };

  const openAddLocationDialog = () => {
    setEditingLocationId(null);
    setDuplicateWarning("");
    const suggested = suggestDefaultChildType(currentParentMeta?.type);
    setNewLocationType(suggested);
    setNewLocationName("");
    setNewLocationSlug("");
    setNewCountry(
      currentParentMeta?.country ||
        (currentParentMeta?.type === "country" ? currentParentMeta.name : "") ||
        ""
    );
    setNewStateName(
      currentParentMeta?.state ||
        (currentParentMeta?.type === "state" ? currentParentMeta.name : "") ||
        ""
    );
    setNewCountyName(
      currentParentMeta?.county ||
        (currentParentMeta?.type === "county" ? currentParentMeta.name : "") ||
        ""
    );
    setNewCityName(
      currentParentMeta?.city ||
        (currentParentMeta?.type === "city" || currentParentMeta?.type === "town"
          ? currentParentMeta.name
          : "") ||
        ""
    );
    setNewNeighborhoodName("");
    setNewPostalCode("");
    setNewLatitude("");
    setNewLongitude("");
    setNewDescription("");
    setNewStatusActive(true);
    setNewSeoActive(true);
    setNewSeoTitle("");
    setNewSeoDescription("");
    setNewSeoKeywords("");
    setNewCanonicalUrl("");
    setAddLocationDialogOpen(true);
  };

  const openEditLocationDialog = (loc: LocationItem) => {
    setEditingLocationId(loc.id);
    setDuplicateWarning("");
    setNewLocationType(loc.type === "area" ? "neighborhood" : loc.type);
    setNewLocationName(loc.name || "");
    setNewLocationSlug(loc.slug || "");
    setNewCountry(loc.country || "");
    setNewStateName(loc.state || "");
    setNewCountyName(loc.county || "");
    setNewCityName(loc.city || "");
    setNewNeighborhoodName(loc.neighborhood || loc.area || "");
    setNewPostalCode(loc.postal_code || loc.pincode || "");
    setNewLatitude(loc.latitude !== null && loc.latitude !== undefined ? String(loc.latitude) : "");
    setNewLongitude(loc.longitude !== null && loc.longitude !== undefined ? String(loc.longitude) : "");
    setNewDescription(loc.description || "");
    setNewStatusActive(loc.is_active !== false);
    setNewSeoActive(loc.is_seo_active !== false);
    setNewSeoTitle(loc.seo_title || "");
    setNewSeoDescription(loc.seo_description || "");
    setNewSeoKeywords(loc.seo_keywords || "");
    setNewCanonicalUrl(loc.canonical_url || "");
    setAddLocationDialogOpen(true);
  };

  // Create or Update Location
  const handleCreateLocation = async () => {
    if (!newLocationName.trim() && newLocationType !== "postal_code") {
      toast.error("Please enter location name");
      return;
    }
    if (newLocationType === "postal_code" && !newPostalCode.trim() && !newLocationName.trim()) {
      toast.error("Please enter ZIP / PIN code");
      return;
    }

    setDuplicateWarning("");
    setCreatingLocation(true);
    try {
      const payload = {
        name: newLocationName.trim() || newPostalCode.trim(),
        slug: newLocationSlug.trim() || undefined,
        type: newLocationType,
        parent_id: currentParentId,
        country: newCountry.trim() || undefined,
        state: newStateName.trim() || undefined,
        county: newCountyName.trim() || undefined,
        city: newCityName.trim() || undefined,
        neighborhood: newNeighborhoodName.trim() || undefined,
        postal_code: newPostalCode.trim() || undefined,
        latitude: newLatitude.trim() || null,
        longitude: newLongitude.trim() || null,
        description: newDescription.trim() || undefined,
        is_active: newStatusActive,
        is_seo_active: newSeoActive,
        seo_title: newSeoTitle.trim() || undefined,
        seo_description: newSeoDescription.trim() || undefined,
        seo_keywords: newSeoKeywords.trim() || undefined,
        canonical_url: newCanonicalUrl.trim() || undefined,
      };

      const url = editingLocationId
        ? `/api/platformadmin/seo-locations/locations/${editingLocationId}`
        : "/api/platformadmin/seo-locations/locations";
      const res = await fetch(url, {
        method: editingLocationId ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(editingLocationId ? "Location updated successfully!" : "Location added successfully!");
        setAddLocationDialogOpen(false);
        fetchLocations();
      } else {
        if (res.status === 409) {
          setDuplicateWarning(json.error || "Duplicate location detected.");
        }
        toast.error(json.error || "Failed to save location.");
      }
    } catch (err: any) {
      toast.error(err.message || "Network error.");
    } finally {
      setCreatingLocation(false);
    }
  };

  const handleDeleteOrDeactivateLocation = async (mode: "deactivate" | "delete", force = false) => {
    if (!deleteTarget) return;
    setDeletingLocation(true);
    try {
      const res = await fetch(
        `/api/platformadmin/seo-locations/locations/${deleteTarget.id}?mode=${mode}${force ? "&force=true" : ""}`,
        {
          method: "DELETE",
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        }
      );
      const json = await res.json();
      if (json.success) {
        toast.success(
          mode === "deactivate"
            ? `${deleteTarget.name} deactivated safely`
            : `${deleteTarget.name} removed`
        );
        setDeleteTarget(null);
        fetchLocations();
      } else {
        toast.error(json.error || "Action failed.");
      }
    } catch (err: any) {
      toast.error(err.message || "Network error.");
    } finally {
      setDeletingLocation(false);
    }
  };

  const handlePreviewCsv = async (rawText?: string) => {
    const content = rawText ?? csvRawText;
    const rows = parseSimpleCsv(content);
    if (rows.length === 0) {
      toast.error("CSV must contain a header row and at least 1 data row.");
      return;
    }
    setCsvPreviewing(true);
    try {
      const res = await fetch("/api/platformadmin/seo-locations/locations/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ rows, mode: "preview", parent_id: currentParentId }),
      });
      const json = await res.json();
      if (json.success) {
        setCsvPreviewData(json);
      } else {
        toast.error(json.error || "Failed to preview CSV.");
      }
    } catch (err: any) {
      toast.error(err.message || "Network error.");
    } finally {
      setCsvPreviewing(false);
    }
  };

  const handleCommitCsvImport = async (mode: "skip_duplicates" | "update_duplicates") => {
    const rows = parseSimpleCsv(csvRawText);
    if (rows.length === 0) return;
    setCsvImporting(true);
    try {
      const res = await fetch("/api/platformadmin/seo-locations/locations/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ rows, mode, parent_id: currentParentId }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(
          `Import complete: ${json.inserted} added, ${json.updated} updated, ${json.skipped} skipped`
        );
        setCsvDialogOpen(false);
        setCsvPreviewData(null);
        setCsvRawText("");
        fetchLocations();
      } else {
        toast.error(json.error || "CSV import failed.");
      }
    } catch (err: any) {
      toast.error(err.message || "Network error.");
    } finally {
      setCsvImporting(false);
    }
  };

  const downloadCsvTemplate = () => {
    const sample = [
      "name,slug,type,country,country_code,state,county,city,town,neighborhood,postal_code,latitude,longitude,description,is_seo_active,seo_title",
      "Hollywood,hollywood,neighborhood,USA,US,California,Los Angeles County,Los Angeles,,Hollywood,90028,34.0983,-118.3267,Historic district in Los Angeles,true,Businesses in Hollywood Los Angeles",
      "Pahariya,pahariya,neighborhood,India,IN,Uttar Pradesh,,Varanasi,,Pahariya,221007,25.3512,83.0011,Residential and educational hub in Varanasi,true,Listings in Pahariya Varanasi",
    ].join("\n");
    const blob = new Blob([sample], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "143panda-locations-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  // Handle Selection with Dependency Rules (Rules 1-7)
  const handleSelectListingType = (newType: string) => {
    setSelectedListingType(newType);
    const reqSlug = getRequiredBusinessCategorySlug(newType);
    if (reqSlug) {
      const matchCat = businessCategories.find(
        (bc) =>
          bc.slug?.toLowerCase().includes(reqSlug) ||
          bc.name?.toLowerCase().includes(reqSlug)
      );
      if (matchCat) {
        setSelectedBusinessCategory(matchCat.slug || String(matchCat.id));
        return;
      }
    }
    setSelectedBusinessCategory("all");
  };

  const handleSelectBusinessCategory = (newCatSlug: string) => {
    setSelectedBusinessCategory(newCatSlug);
    if (newCatSlug && newCatSlug !== "all") {
      const validLt = resolveValidListingType(selectedListingType, newCatSlug);
      if (validLt === "business" && selectedListingType !== "businesses" && selectedListingType !== "business") {
        setSelectedListingType("businesses");
      }
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Page Title & Subtitle */}
      <div>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="bg-primary/10 text-primary border-primary/20 text-xs px-2.5 py-0.5 font-bold uppercase tracking-wider"
          >
            {isBusinessMode && !isPlatformAdminPanel ? "Business Workspace" : "Platform Management"}
          </Badge>
          <span className="text-xs text-muted-foreground font-medium">
            Directory & Search Engine Optimization
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1 flex items-center gap-2.5 text-foreground">
          <Globe className="size-7 text-primary" />
          SEO locations
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Mark categories and locations that should be available for SEO pages.
        </p>
      </div>

      {/* Summary KPI Cards (Category & Location tabs) */}
      {activeTab !== "defaults" && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* SEO Active Card */}
        <div className="rounded-2xl p-6 bg-slate-950 text-white border border-slate-800 shadow-xl relative overflow-hidden">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            SEO active
          </div>
          <div className="text-4xl sm:text-5xl font-black mt-2 tracking-tight text-white">
            {activeTab === "category"
              ? categorySummary.seoActive.toLocaleString()
              : locationSummary.seoActive.toLocaleString()}
          </div>
          <div className="text-xs text-slate-400 mt-2 font-medium">
            {activeTab === "category"
              ? "Categories and subcategories marked for location URLs"
              : `Locations marked for SEO${
                  locationSummary.totalPostalCodes
                    ? ` • ${(locationSummary.seoActivePostalCodes || 0).toLocaleString()} ZIP/PIN active`
                    : ""
                }`}
          </div>
        </div>

        {/* Inactive Card */}
        <div className="rounded-2xl p-6 bg-slate-950 text-white border border-slate-800 shadow-xl relative overflow-hidden">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Inactive
          </div>
          <div className="text-4xl sm:text-5xl font-black mt-2 tracking-tight text-slate-300">
            {activeTab === "category"
              ? categorySummary.inactive.toLocaleString()
              : locationSummary.inactive.toLocaleString()}
          </div>
          <div className="text-xs text-slate-400 mt-2 font-medium">
            {activeTab === "category"
              ? "Categories and subcategories not marked for SEO"
              : "Locations not marked for SEO"}
          </div>
        </div>
      </div>
      )}

      {/* Main Tab Controls */}
      <div className="flex items-center gap-6 border-b border-border overflow-x-auto">
        <button
          onClick={() => setActiveTab("category")}
          className={cn(
            "pb-3 text-sm font-bold transition-all relative whitespace-nowrap cursor-pointer",
            activeTab === "category"
              ? "text-primary border-b-2 border-primary"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Category
        </button>
        <button
          onClick={() => setActiveTab("location")}
          className={cn(
            "pb-3 text-sm font-bold transition-all relative whitespace-nowrap cursor-pointer",
            activeTab === "location"
              ? "text-primary border-b-2 border-primary"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Location
        </button>
        <button
          onClick={() => setActiveTab("defaults")}
          className={cn(
            "pb-3 text-sm font-bold transition-all relative whitespace-nowrap cursor-pointer",
            activeTab === "defaults"
              ? "text-primary border-b-2 border-primary"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          SEO Default Values
        </button>
      </div>

      {/* ================================================================= */}
      {/* TAB 3: SEO DEFAULT VALUES TAB VIEW                                */}
      {/* ================================================================= */}
      {activeTab === "defaults" && <SeoDefaultValuesTab />}

      {/* ================================================================= */}
      {/* TAB 1: CATEGORY TAB VIEW                                          */}
      {/* ================================================================= */}
      {activeTab === "category" && (
        <div className="space-y-6">
          {/* Step 1: Select Listing Type & Step 2: Select Business Category */}
          <Card className="rounded-2xl border shadow-xs bg-card">
            <CardContent className="p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. Listing Type Selector */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <span className="inline-flex size-4 items-center justify-center rounded-full bg-rose-600 text-white text-[10px] font-bold">1</span>
                    <Layers className="size-3.5 text-primary" />
                    <span>1. Select Listing Type *</span>
                  </label>
                  <select
                    value={currentListingType.key}
                    onChange={(e) => handleSelectListingType(e.target.value)}
                    className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 cursor-pointer"
                  >
                    {visibleListingTypes.map((lt) => (
                      <option key={lt.key} value={lt.key}>
                        {lt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. Business Category Selector */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <span className="inline-flex size-4 items-center justify-center rounded-full bg-rose-600 text-white text-[10px] font-bold">2</span>
                    <Building2 className="size-3.5 text-primary" />
                    <span>2. Select Business Category (for {currentListingType.label}) *</span>
                  </label>
                  <select
                    value={selectedBusinessCategory}
                    onChange={(e) => handleSelectBusinessCategory(e.target.value)}
                    className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 cursor-pointer"
                  >
                    {availableBusinessCategories.length > 1 && (
                      <option value="all">
                        All {currentListingType.label} Categories ({availableBusinessCategories.length})
                      </option>
                    )}
                    {availableBusinessCategories.map((bc) => (
                      <option key={bc.id} value={bc.slug || String(bc.id)}>
                        {bc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Quick 1-Click Listing Type Pills */}
              <div className="pt-2 border-t border-border/50 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Sparkles className="size-3 text-amber-500" />
                    <span>
                      {isBusinessMode
                        ? `${visibleListingTypes.length} Activated Listing Type${visibleListingTypes.length === 1 ? "" : "s"}`
                        : `${visibleListingTypes.length} Listing Types`}
                    </span>
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    Active: <strong className="text-foreground">{currentListingType.label}</strong> ({businessCategories.length} categories)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {visibleListingTypes.map((lt) => {
                    const Icon = lt.icon;
                    const isSelected = currentListingType.key === lt.key || currentListingType.categoryType === lt.categoryType;
                    return (
                      <button
                        key={lt.key}
                        type="button"
                        onClick={() => handleSelectListingType(lt.key)}
                        className={cn(
                          "px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-2xs border cursor-pointer",
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary shadow-xs"
                            : "bg-background text-muted-foreground border-border hover:bg-muted/70 hover:text-foreground"
                        )}
                      >
                        <Icon className="size-3.5" />
                        <span>{lt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Search Categories Bar & Description */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                placeholder="Search categories..."
                className="pl-10 pr-24 h-12 rounded-2xl bg-card border text-sm font-medium"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                {categories.length} categories
              </span>
            </div>
            <p className="text-xs text-muted-foreground font-medium px-1">
              Check each category or subcategory that should have SEO location URLs. They can be
              selected independently.
            </p>
          </div>

          {/* Categories & Subcategories List */}
          {loadingCategories ? (
            <div className="flex flex-col items-center justify-center p-12 space-y-3 bg-card border rounded-2xl">
              <Loader2 className="size-8 text-primary animate-spin" />
              <p className="text-xs font-semibold text-muted-foreground">Loading categories...</p>
            </div>
          ) : categories.length === 0 ? (
            <div className="text-center p-12 bg-card border rounded-2xl space-y-3">
              <FolderTree className="size-10 text-muted-foreground/50 mx-auto" />
              <h3 className="text-sm font-bold text-foreground">No categories found</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                No categories match the selected filters or search query. Try choosing another
                vertical or relaxing your search keyword.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {categories.map((cat) => {
                const isExpanded = expandedCategories.has(cat.id);
                const subcategories = cat.subcategories || [];

                return (
                  <div
                    key={cat.id}
                    className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden transition-all"
                  >
                    {/* Category Header Row (matching Image 2) */}
                    <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card/60 hover:bg-muted/30 transition-colors">
                      <div className="flex items-start sm:items-center gap-3">
                        <button
                          type="button"
                          onClick={() => toggleAccordion(cat.id)}
                          className="mt-0.5 sm:mt-0 p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                        >
                          {isExpanded ? (
                            <ChevronDown className="size-5" />
                          ) : (
                            <ChevronRight className="size-5" />
                          )}
                        </button>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm sm:text-base font-bold text-foreground">
                              {cat.name}
                            </span>
                            <Badge
                              variant="secondary"
                              className="text-[10px] px-2 py-0.5 font-semibold text-muted-foreground"
                            >
                              {cat.subcategoriesCount || subcategories.length} subcategories
                            </Badge>
                            <Badge
                              variant="outline"
                              className="text-[10px] px-2 py-0.5 font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800"
                            >
                              {cat.activeSubcategoriesCount || 0} active
                            </Badge>
                          </div>
                          <div className="text-xs text-muted-foreground font-mono mt-0.5">
                            slug: {cat.slug}
                          </div>
                        </div>
                      </div>

                      {/* Right controls: Bulk Actions + SEO Active Switch */}
                      <div className="flex items-center gap-3 pl-8 sm:pl-0">
                        {subcategories.length > 0 && (
                          <div className="flex items-center gap-1.5 mr-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleToggleAllSubcategories(cat, true)}
                              className="h-7 text-[10px] font-bold text-muted-foreground hover:text-foreground px-2"
                            >
                              All On
                            </Button>
                            <span className="text-xs text-muted-foreground/40">|</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleToggleAllSubcategories(cat, false)}
                              className="h-7 text-[10px] font-bold text-muted-foreground hover:text-foreground px-2"
                            >
                              All Off
                            </Button>
                          </div>
                        )}

                        <div className="flex items-center gap-2 bg-background/80 px-3 py-1.5 rounded-xl border border-border shadow-2xs">
                          <Switch
                            id={`cat-switch-${cat.id}`}
                            checked={cat.is_seo_active}
                            onCheckedChange={() =>
                              handleToggleCategory(cat.id, cat.is_seo_active, true)
                            }
                          />
                          <Label
                            htmlFor={`cat-switch-${cat.id}`}
                            className="text-xs font-bold cursor-pointer whitespace-nowrap select-none"
                          >
                            SEO active
                          </Label>
                        </div>
                      </div>
                    </div>

                    {/* Subcategories Container (expanded) */}
                    {isExpanded && (
                      <div className="p-4 sm:p-5 border-t border-border/60 bg-muted/20 space-y-3">
                        <div className="text-xs font-bold text-foreground">
                          Subcategories ({subcategories.length})
                        </div>

                        {subcategories.length === 0 ? (
                          <p className="text-xs text-muted-foreground italic">
                            No subcategories under this category. The parent category is used directly
                            for listings.
                          </p>
                        ) : (
                          /* Subcategories Grid (Matching Image 2: 4 columns cards) */
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {subcategories.map((sub) => (
                              <div
                                key={sub.id}
                                className={cn(
                                  "p-3 rounded-xl border bg-card shadow-2xs transition-all flex flex-col justify-between gap-2",
                                  sub.is_seo_active
                                    ? "border-primary/40 bg-primary/5"
                                    : "border-border/80 opacity-70"
                                )}
                              >
                                <div>
                                  <div className="text-xs font-bold text-foreground truncate">
                                    {sub.name}
                                  </div>
                                  <div className="text-[10px] text-muted-foreground font-mono truncate mt-0.5">
                                    slug: {sub.slug}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between pt-2 border-t border-border/50">
                                  <span className="text-[10px] font-semibold text-muted-foreground">
                                    {sub.is_seo_active ? "Active" : "Inactive"}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <Switch
                                      id={`sub-switch-${sub.id}`}
                                      checked={sub.is_seo_active}
                                      onCheckedChange={() =>
                                        handleToggleCategory(sub.id, sub.is_seo_active, false)
                                      }
                                      className="scale-90"
                                    />
                                    <Label
                                      htmlFor={`sub-switch-${sub.id}`}
                                      className="text-[10px] font-bold cursor-pointer select-none"
                                    >
                                      SEO active
                                    </Label>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: LOCATION TAB VIEW                                          */}
      {/* ================================================================= */}
      {activeTab === "location" && (
        <div className="space-y-6">
          {/* Search Locations Bar & Description */}
          <div className="space-y-2">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  value={locationSearch}
                  onChange={(e) => {
                    setLocationSearch(e.target.value);
                    setLocationPage(1);
                  }}
                  placeholder="Search locations or ZIP / PIN codes at this level"
                  className="pl-10 pr-28 h-12 rounded-2xl bg-card border text-sm font-medium"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                  {locationPagination.totalCount.toLocaleString()} {locationTypeFilter === "postal_code" ? "codes" : "locations"}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCsvPreviewData(null);
                  setCsvDialogOpen(true);
                }}
                className="h-12 px-4 rounded-2xl font-bold flex items-center gap-2 shrink-0 cursor-pointer"
                title="Bulk Import Locations CSV"
              >
                <Upload className="size-4" />
                <span className="hidden md:inline">Import CSV</span>
              </Button>
              <Button
                type="button"
                onClick={openAddLocationDialog}
                className="h-12 px-4 rounded-2xl font-bold flex items-center gap-2 shrink-0 cursor-pointer"
              >
                <Plus className="size-4" />
                <span className="hidden sm:inline">Add Location</span>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground font-medium px-1">
              Check each location that should be available for SEO pages. Open a place to see its
              smaller places and linked postal codes.
            </p>
          </div>

          {/* Location Type Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {LOCATION_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setLocationTypeFilter(opt.value);
                  setLocationPage(1);
                }}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-bold border transition-all whitespace-nowrap cursor-pointer",
                  locationTypeFilter === opt.value
                    ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                    : "bg-card text-muted-foreground hover:text-foreground border-border hover:bg-muted/40"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Breadcrumbs Navigation */}
          <div className="flex items-center flex-wrap gap-1.5 p-3 rounded-xl bg-card border text-xs font-bold">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <div key={crumb.id ?? "root"} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentParentId(crumb.id);
                      setLocationTypeFilter("all");
                      setLocationPage(1);
                    }}
                    className={cn(
                      "transition-colors hover:underline cursor-pointer",
                      isLast
                        ? "text-primary cursor-default font-extrabold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {crumb.name}
                  </button>
                  {!isLast && <ChevronRight className="size-3.5 text-muted-foreground/60" />}
                </div>
              );
            })}
          </div>

          {/* Locations List */}
          {loadingLocations ? (
            <div className="flex flex-col items-center justify-center p-12 space-y-3 bg-card border rounded-2xl">
              <Loader2 className="size-8 text-primary animate-spin" />
              <p className="text-xs font-semibold text-muted-foreground">Loading locations...</p>
            </div>
          ) : locationTypeFilter === "postal_code" ? (
            postalCodes.length === 0 ? (
              <div className="text-center p-12 bg-card border rounded-2xl space-y-3">
                <Hash className="size-10 text-muted-foreground/50 mx-auto" />
                <h3 className="text-sm font-bold text-foreground">No ZIP / PIN codes found</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  No postal codes match this location or search filter. Click &quot;Add Location&quot; to add and link postal codes.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {postalCodes.map((pc) => (
                  <div
                    key={pc.id}
                    className="rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                        <Hash className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm sm:text-base font-bold text-foreground">
                            {pc.code}
                          </span>
                          <Badge variant="outline" className="text-[10px] px-2 py-0 font-semibold uppercase">
                            {pc.code_type === "pin" ? "PIN CODE" : "ZIP CODE"}
                          </Badge>
                          {Number(pc.linked_locations_count || 0) > 0 && (
                            <Badge variant="secondary" className="text-[10px] px-2 py-0 font-bold">
                              {pc.linked_locations_count} linked places
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground font-mono mt-0.5 truncate">
                          {[pc.place_name || pc.primary_city, pc.county_or_district, pc.state_name, pc.country_name]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 bg-background/80 px-3 py-1.5 rounded-xl border border-border shadow-2xs self-end sm:self-auto">
                      <Switch
                        id={`pc-switch-${pc.id}`}
                        checked={pc.is_seo_active}
                        onCheckedChange={() => handleTogglePostalCode(pc.id, pc.is_seo_active)}
                      />
                      <Label
                        htmlFor={`pc-switch-${pc.id}`}
                        className="text-xs font-bold cursor-pointer whitespace-nowrap select-none"
                      >
                        SEO active
                      </Label>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : locations.length === 0 && postalCodes.length === 0 ? (
            <div className="text-center p-12 bg-card border rounded-2xl space-y-3">
              <MapPin className="size-10 text-muted-foreground/50 mx-auto" />
              <h3 className="text-sm font-bold text-foreground">No locations at this level</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                No child locations have been added under this place yet. Click &quot;Add Location&quot;
                above to insert smaller areas.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {locations.length > 0 && (
                <div className="space-y-2">
                  {locations.map((loc) => (
                    <div
                      key={loc.id}
                      className="rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs hover:bg-muted/30 transition-colors"
                    >
                      {/* Location Info & Drilldown Button */}
                      <div
                        onClick={() => {
                          setCurrentParentId(loc.id);
                          setLocationTypeFilter("all");
                          setLocationSearch("");
                          setLocationPage(1);
                        }}
                        className="flex-1 cursor-pointer flex items-center gap-3 group min-w-0"
                      >
                        <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 group-hover:scale-105 transition-transform shrink-0">
                          <MapPin className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm sm:text-base font-bold text-foreground group-hover:text-primary transition-colors">
                              {loc.name}
                            </span>
                            <Badge variant="outline" className="text-[10px] px-2 py-0 font-semibold uppercase">
                              {loc.type === "area" ? "NEIGHBORHOOD" : loc.type}
                            </Badge>
                            {loc.children_count > 0 && (
                              <Badge variant="secondary" className="text-[10px] px-2 py-0 font-bold">
                                {loc.children_count.toLocaleString()} smaller places
                              </Badge>
                            )}
                            {Number(loc.postal_codes_count || 0) > 0 && (
                              <Badge variant="secondary" className="text-[10px] px-2 py-0 font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                                {Number(loc.postal_codes_count).toLocaleString()} ZIP/PIN
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground font-mono mt-0.5 truncate">
                            {loc.type} &middot; slug: {loc.slug}
                            {loc.postal_code || loc.pincode ? ` · postal: ${loc.postal_code || loc.pincode}` : ""}
                          </div>
                        </div>
                      </div>

                      {/* Right Controls: Active Numbers Pill, Edit/Delete, SEO Active Switch & Drill-down Arrow */}
                      <div className="flex items-center flex-wrap gap-2 sm:gap-3 justify-end">
                        {/* Show active numbers pill right next to SEO Active toggle */}
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[11px] px-2.5 py-1 font-bold whitespace-nowrap",
                            (loc.active_children_count || 0) > 0
                              ? "text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800"
                              : "text-muted-foreground bg-muted/40 border-border"
                          )}
                          title="Active SEO places inside this location"
                        >
                          {(loc.active_children_count ?? 0).toLocaleString()} active
                        </Badge>

                        <div className="flex items-center gap-2 bg-background/80 px-3 py-1.5 rounded-xl border border-border shadow-2xs">
                          <Switch
                            id={`loc-switch-${loc.id}`}
                            checked={loc.is_seo_active}
                            onCheckedChange={() => handleToggleLocation(loc.id, loc.is_seo_active)}
                          />
                          <Label
                            htmlFor={`loc-switch-${loc.id}`}
                            className="text-xs font-bold cursor-pointer whitespace-nowrap select-none"
                          >
                            SEO active
                          </Label>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditLocationDialog(loc);
                          }}
                          className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                          title="Edit location details & SEO"
                        >
                          <Pencil className="size-4" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(loc);
                          }}
                          className="p-2 rounded-xl text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Deactivate or delete location"
                        >
                          <Trash2 className="size-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCurrentParentId(loc.id);
                            setLocationTypeFilter("all");
                            setLocationSearch("");
                            setLocationPage(1);
                          }}
                          className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                          title="Drill down into smaller places"
                        >
                          <ChevronRight className="size-5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Associated ZIP / PIN Codes Section under current parent */}
              {currentParentId !== null && postalCodes.length > 0 && (
                <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-foreground flex items-center gap-2">
                      <Hash className="size-4 text-primary" />
                      <span>Associated ZIP / PIN Codes ({postalCodes.length})</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setLocationTypeFilter("postal_code");
                        setLocationPage(1);
                      }}
                      className="text-xs font-bold h-7"
                    >
                      Manage All Codes
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {postalCodes.slice(0, 18).map((pc) => (
                      <div
                        key={pc.id}
                        className="p-3 rounded-xl border bg-background flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-extrabold text-foreground">{pc.code}</span>
                            <Badge variant="outline" className="text-[9px] px-1.5 py-0 uppercase">
                              {pc.code_type}
                            </Badge>
                          </div>
                          <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                            {pc.place_name || pc.primary_city || pc.county_or_district}
                          </div>
                        </div>
                        <Switch
                          checked={pc.is_seo_active}
                          onCheckedChange={() => handleTogglePostalCode(pc.id, pc.is_seo_active)}
                          className="scale-90"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pagination */}
          {locationPagination.totalPages > 1 && (
            <div className="flex items-center justify-between p-3 rounded-2xl bg-card border text-xs">
              <span className="text-muted-foreground font-medium">
                Page {locationPagination.page} of {locationPagination.totalPages} ({locationPagination.totalCount.toLocaleString()} total)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={locationPage <= 1}
                  onClick={() => setLocationPage((p) => Math.max(1, p - 1))}
                  className="h-8 text-xs font-bold gap-1"
                >
                  <ChevronLeft className="size-3.5" /> Prev
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={locationPage >= locationPagination.totalPages}
                  onClick={() => setLocationPage((p) => p + 1)}
                  className="h-8 text-xs font-bold gap-1"
                >
                  Next <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Location Modal */}
      <Dialog open={addLocationDialogOpen} onOpenChange={setAddLocationDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <MapPin className="size-5 text-primary" />
              {editingLocationId ? "Edit Location & SEO Settings" : "Add New Location"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {duplicateWarning && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
                <AlertTriangle className="size-4 shrink-0" />
                <span>{duplicateWarning}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Parent Location</Label>
                <div className="text-xs font-semibold px-3 py-2.5 rounded-xl bg-muted border truncate">
                  {breadcrumbs[breadcrumbs.length - 1]?.name || "All locations (Root)"}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="loc-type" className="text-xs font-bold">
                  Location Type *
                </Label>
                <select
                  id="loc-type"
                  value={newLocationType}
                  onChange={(e) => setNewLocationType(e.target.value)}
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold shadow-2xs cursor-pointer"
                >
                  <option value="country">Country</option>
                  <option value="state">State / UT</option>
                  <option value="county">County (USA) / District</option>
                  <option value="city">City</option>
                  <option value="town">Town</option>
                  <option value="neighborhood">Neighborhood / Area</option>
                  <option value="postal_code">ZIP Code / PIN Code</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="loc-name" className="text-xs font-bold">
                  {newLocationType === "postal_code" ? "Locality / Post Office Name" : "Name *"}
                </Label>
                <Input
                  id="loc-name"
                  value={newLocationName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewLocationName(val);
                    if (!editingLocationId) {
                      setNewLocationSlug(
                        val
                          .toLowerCase()
                          .trim()
                          .replace(/[^\w\s-]/g, "")
                          .replace(/[\s_-]+/g, "-")
                          .replace(/^-+|-+$/g, "")
                      );
                    }
                  }}
                  placeholder={newLocationType === "postal_code" ? "e.g. Hollywood Post Office" : "e.g. Los Angeles, Hollywood, Varanasi..."}
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="loc-slug" className="text-xs font-bold">
                  URL Slug
                </Label>
                <Input
                  id="loc-slug"
                  value={newLocationSlug}
                  onChange={(e) => setNewLocationSlug(e.target.value)}
                  placeholder="auto-generated-from-name"
                  className="rounded-xl font-mono text-xs"
                />
              </div>
            </div>

            {/* Dynamic Type-Relevant Hierarchy Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {newLocationType !== "country" && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Country</Label>
                  <Input
                    value={newCountry}
                    onChange={(e) => setNewCountry(e.target.value)}
                    placeholder="USA / India"
                    className="rounded-xl"
                  />
                </div>
              )}

              {["county", "city", "town", "neighborhood", "postal_code"].includes(newLocationType) && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">State / UT</Label>
                  <Input
                    value={newStateName}
                    onChange={(e) => setNewStateName(e.target.value)}
                    placeholder="California / Uttar Pradesh"
                    className="rounded-xl"
                  />
                </div>
              )}

              {["city", "town", "neighborhood", "postal_code"].includes(newLocationType) && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">County / District</Label>
                  <Input
                    value={newCountyName}
                    onChange={(e) => setNewCountyName(e.target.value)}
                    placeholder="Los Angeles County / Varanasi"
                    className="rounded-xl"
                  />
                </div>
              )}

              {["neighborhood", "postal_code"].includes(newLocationType) && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">City / Town</Label>
                  <Input
                    value={newCityName}
                    onChange={(e) => setNewCityName(e.target.value)}
                    placeholder="Los Angeles / Varanasi"
                    className="rounded-xl"
                  />
                </div>
              )}

              {newLocationType === "postal_code" && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Neighborhood</Label>
                  <Input
                    value={newNeighborhoodName}
                    onChange={(e) => setNewNeighborhoodName(e.target.value)}
                    placeholder="Hollywood / Pahariya"
                    className="rounded-xl"
                  />
                </div>
              )}

              {["city", "town", "neighborhood", "postal_code"].includes(newLocationType) && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">
                    {newLocationType === "postal_code" ? "ZIP / PIN Code *" : "ZIP / Postal Code (comma-separated for multiple)"}
                  </Label>
                  <Input
                    value={newPostalCode}
                    onChange={(e) => setNewPostalCode(e.target.value)}
                    placeholder="e.g. 90028 or 221001, 221002"
                    className="rounded-xl font-mono text-xs"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Latitude</Label>
                <Input
                  value={newLatitude}
                  onChange={(e) => setNewLatitude(e.target.value)}
                  placeholder="e.g. 34.0983"
                  className="rounded-xl font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Longitude</Label>
                <Input
                  value={newLongitude}
                  onChange={(e) => setNewLongitude(e.target.value)}
                  placeholder="e.g. -118.3267"
                  className="rounded-xl font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Description</Label>
              <Textarea
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                rows={2}
                placeholder="Geographic summary for listings and SEO landing page..."
                className="rounded-xl text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-6 p-3 rounded-xl bg-muted/40 border">
              <div className="flex items-center gap-2">
                <Switch checked={newStatusActive} onCheckedChange={setNewStatusActive} id="loc-status-sw" />
                <Label htmlFor="loc-status-sw" className="text-xs font-bold cursor-pointer">
                  Status Active
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={newSeoActive} onCheckedChange={setNewSeoActive} id="loc-seo-sw" />
                <Label htmlFor="loc-seo-sw" className="text-xs font-bold cursor-pointer">
                  SEO Active (Generate SEO Page)
                </Label>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t">
              <div className="text-xs font-bold text-foreground">SEO Metadata (Auto-filled from defaults if blank)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">SEO Title</Label>
                  <Input
                    value={newSeoTitle}
                    onChange={(e) => setNewSeoTitle(e.target.value)}
                    placeholder="Best Businesses in {Location} | 143Panda"
                    className="rounded-xl text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Canonical URL</Label>
                  <Input
                    value={newCanonicalUrl}
                    onChange={(e) => setNewCanonicalUrl(e.target.value)}
                    placeholder="/usa/california/los-angeles/"
                    className="rounded-xl font-mono text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">SEO Description</Label>
                <Textarea
                  value={newSeoDescription}
                  onChange={(e) => setNewSeoDescription(e.target.value)}
                  rows={2}
                  placeholder="Explore verified local businesses, services & listings..."
                  className="rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">SEO Keywords</Label>
                <Input
                  value={newSeoKeywords}
                  onChange={(e) => setNewSeoKeywords(e.target.value)}
                  placeholder="location, services, businesses, 143Panda"
                  className="rounded-xl text-xs"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddLocationDialogOpen(false)}
              className="rounded-xl font-bold text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleCreateLocation}
              disabled={creatingLocation || (!newLocationName.trim() && !newPostalCode.trim())}
              className="rounded-xl font-bold text-xs"
            >
              {creatingLocation ? <Loader2 className="size-4 animate-spin mr-1" /> : null}
              {editingLocationId ? "Update Location" : "Save Location"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Safe Deactivate / Delete Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <AlertTriangle className="size-5 text-amber-500" />
              Manage &quot;{deleteTarget?.name}&quot;
            </DialogTitle>
          </DialogHeader>
          <div className="text-xs text-muted-foreground space-y-2 py-2">
            <p>
              {deleteTarget && deleteTarget.children_count > 0
                ? `This location contains ${deleteTarget.children_count.toLocaleString()} smaller geographical location(s). Deactivating hides it and its sub-locations safely without losing data.`
                : "Choose whether to deactivate this location safely or remove it from active navigation."}
            </p>
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl text-xs font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={deletingLocation}
              onClick={() => void handleDeleteOrDeactivateLocation("deactivate")}
              className="rounded-xl text-xs font-bold"
            >
              Deactivate Safely
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deletingLocation}
              onClick={() =>
                void handleDeleteOrDeactivateLocation(
                  "delete",
                  Boolean(deleteTarget && deleteTarget.children_count > 0)
                )
              }
              className="rounded-xl text-xs font-bold"
            >
              {deletingLocation ? <Loader2 className="size-3.5 animate-spin mr-1" /> : null}
              {deleteTarget && deleteTarget.children_count > 0 ? "Delete with Children" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk CSV Import Modal */}
      <Dialog open={csvDialogOpen} onOpenChange={setCsvDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <Upload className="size-5 text-primary" />
              Bulk Import Locations via CSV
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-muted/50 border">
              <div className="text-xs text-muted-foreground">
                Upload CSV with hierarchical columns (`country, state, county, city, town, neighborhood, postal_code`) and automatic duplicate detection.
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={downloadCsvTemplate}
                className="text-xs font-bold gap-1.5"
              >
                <Download className="size-3.5" /> Template CSV
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Upload .csv File</Label>
              <Input
                type="file"
                accept=".csv,text/csv"
                className="rounded-xl text-xs cursor-pointer"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const txt = typeof reader.result === "string" ? reader.result : "";
                    setCsvRawText(txt);
                    void handlePreviewCsv(txt);
                  };
                  reader.readAsText(f);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Or Paste CSV Rows</Label>
              <Textarea
                value={csvRawText}
                onChange={(e) => setCsvRawText(e.target.value)}
                rows={5}
                placeholder="name,type,country,state,county,city,neighborhood,postal_code&#10;Hollywood,neighborhood,USA,California,Los Angeles County,Los Angeles,Hollywood,90028"
                className="rounded-xl font-mono text-[11px]"
              />
            </div>

            {csvPreviewData && (
              <div className="space-y-2 p-3 rounded-xl border bg-muted/20">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span>Total: {csvPreviewData.totalRows}</span>
                  <Badge className="bg-emerald-600 text-white text-[10px]">New: {csvPreviewData.newCount}</Badge>
                  <Badge variant="outline" className="text-amber-600 border-amber-400 text-[10px]">
                    Duplicates: {csvPreviewData.duplicateCount}
                  </Badge>
                </div>
                <div className="max-h-40 overflow-y-auto text-[11px] divide-y">
                  {(csvPreviewData.preview || []).slice(0, 25).map((item: any) => (
                    <div key={item.index} className="py-1 flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        #{item.index} {item.name} ({item.type})
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px]",
                          item.status === "new"
                            ? "text-emerald-600"
                            : item.status === "duplicate"
                              ? "text-amber-600"
                              : "text-rose-600"
                        )}
                      >
                        {item.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={csvPreviewing || !csvRawText.trim()}
              onClick={() => void handlePreviewCsv()}
              className="rounded-xl text-xs font-bold"
            >
              {csvPreviewing ? <Loader2 className="size-3.5 animate-spin mr-1" /> : null}
              Detect Duplicates
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={csvImporting || !csvRawText.trim()}
              onClick={() => void handleCommitCsvImport("update_duplicates")}
              className="rounded-xl text-xs font-bold"
            >
              Update Duplicates &amp; Import
            </Button>
            <Button
              type="button"
              disabled={csvImporting || !csvRawText.trim()}
              onClick={() => void handleCommitCsvImport("skip_duplicates")}
              className="rounded-xl text-xs font-bold"
            >
              {csvImporting ? <Loader2 className="size-3.5 animate-spin mr-1" /> : null}
              Skip Duplicates &amp; Import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
