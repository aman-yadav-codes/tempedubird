export interface ListingTypeOption {
  value: string;
  label: string;
  categoryType: string;
  categoryLabel: string;
  subcategoryLabel: string;
  defaultBusinessCategoryKeywords: string[];
  catalogPath: string;
}

export const PLATFORM_LISTING_TYPES: ListingTypeOption[] = [
  {
    value: "businesses",
    label: "Businesses",
    categoryType: "business",
    categoryLabel: "Business Category",
    subcategoryLabel: "Subcategory",
    defaultBusinessCategoryKeywords: [],
    catalogPath: "/admin/profiles",
  },
  {
    value: "services",
    label: "Services",
    categoryType: "service",
    categoryLabel: "Service Category",
    subcategoryLabel: "Sub Service Category",
    defaultBusinessCategoryKeywords: ["services"],
    catalogPath: "/admin/catalog/services",
  },
  {
    value: "products",
    label: "Products",
    categoryType: "product",
    categoryLabel: "Product Category",
    subcategoryLabel: "Sub Product Category",
    defaultBusinessCategoryKeywords: ["retail", "shopping"],
    catalogPath: "/admin/catalog/products",
  },
  {
    value: "professionals",
    label: "Professionals",
    categoryType: "professional",
    categoryLabel: "Professional Category",
    subcategoryLabel: "Specialization",
    defaultBusinessCategoryKeywords: ["professional"],
    catalogPath: "/admin/professionals",
  },
  {
    value: "courses",
    label: "Courses",
    categoryType: "course",
    categoryLabel: "Course Category",
    subcategoryLabel: "Subcategory",
    defaultBusinessCategoryKeywords: ["education", "coaching"],
    catalogPath: "/admin/catalog/courses",
  },
  {
    value: "events",
    label: "Events",
    categoryType: "event",
    categoryLabel: "Event Category",
    subcategoryLabel: "Event Subcategory",
    defaultBusinessCategoryKeywords: ["events", "hospitality"],
    catalogPath: "/admin/catalog/events",
  },
  {
    value: "jobs",
    label: "Jobs",
    categoryType: "job",
    categoryLabel: "Job Category",
    subcategoryLabel: "Role / Subcategory",
    defaultBusinessCategoryKeywords: ["it", "digital", "professional"],
    catalogPath: "/admin/catalog/jobs",
  },
  {
    value: "property",
    label: "Property",
    categoryType: "property",
    categoryLabel: "Property Category",
    subcategoryLabel: "Property Subcategory",
    defaultBusinessCategoryKeywords: ["real estate", "construction"],
    catalogPath: "/admin/catalog/properties",
  },
  {
    value: "vehicle",
    label: "Vehicle",
    categoryType: "vehicle",
    categoryLabel: "Vehicle Category",
    subcategoryLabel: "Vehicle Subcategory",
    defaultBusinessCategoryKeywords: ["automotive", "transport"],
    catalogPath: "/admin/catalog/vehicles",
  },
  {
    value: "finance",
    label: "Finance",
    categoryType: "finance",
    categoryLabel: "Financial Category",
    subcategoryLabel: "Subcategory",
    defaultBusinessCategoryKeywords: ["financial", "finance"],
    catalogPath: "/admin/catalog/services",
  },
  {
    value: "dishes",
    label: "Dishes",
    categoryType: "dish",
    categoryLabel: "Menu Category",
    subcategoryLabel: "Subcategory",
    defaultBusinessCategoryKeywords: ["food", "dining", "cafes", "cafe"],
    catalogPath: "/admin/catalog/dishes",
  },
  {
    value: "rooms",
    label: "Rooms",
    categoryType: "room",
    categoryLabel: "Room Category",
    subcategoryLabel: "Room Subcategory",
    defaultBusinessCategoryKeywords: ["hospitality", "hotels"],
    catalogPath: "/admin/catalog/rooms",
  },
  {
    value: "places",
    label: "Places to Visit",
    categoryType: "places",
    categoryLabel: "Place Category",
    subcategoryLabel: "Subcategory",
    defaultBusinessCategoryKeywords: ["places", "tourist", "attractions", "historical", "heritage"],
    catalogPath: "/admin/catalog/places",
  },
];

// Helper: Normalize any alias (singular, plural, or variant) to canonical ListingTypeOption
export function getListingTypeOption(typeValue?: string | null): ListingTypeOption {
  if (!typeValue) return PLATFORM_LISTING_TYPES[2]; // default Products
  const lower = typeValue.toLowerCase().trim();

  const found = PLATFORM_LISTING_TYPES.find(
    (t) =>
      t.value === lower ||
      t.categoryType === lower ||
      (lower === "product" && t.value === "products") ||
      (lower === "service" && t.value === "services") ||
      (lower === "business" && t.value === "businesses") ||
      (lower === "professional" && t.value === "professionals") ||
      (lower === "course" && t.value === "courses") ||
      (lower === "event" && t.value === "events") ||
      (lower === "job" && t.value === "jobs") ||
      (lower === "properties" && t.value === "property") ||
      (lower === "vehicles" && t.value === "vehicle") ||
      (lower === "financial" && t.value === "finance") ||
      (lower === "dish" && t.value === "dishes") ||
      (lower === "room" && t.value === "rooms") ||
      (lower === "place" && t.value === "places") ||
      (lower === "places-to-visit" && t.value === "places")
  );

  return found || PLATFORM_LISTING_TYPES[2]; // fallback to Products
}

export function resolveListingPath(typeValue: string, currentPathname: string): string {
  const item = getListingTypeOption(typeValue);
  const prefix = currentPathname.startsWith("/workspace")
    ? "/workspace"
    : currentPathname.startsWith("/platformadmin")
      ? "/platformadmin"
      : "/admin";
  return item.catalogPath.replace("/admin", prefix);
}

export function getDefaultBusinessCategoryId(
  typeValue: string,
  businessCategories: Array<{ id: number | string; name: string; slug?: string }>
): string {
  const item = getListingTypeOption(typeValue);
  if (!businessCategories || businessCategories.length === 0) return "";
  for (const kw of item.defaultBusinessCategoryKeywords) {
    const found = businessCategories.find(
      (bc) =>
        bc.name?.toLowerCase().includes(kw) ||
        bc.slug?.toLowerCase().includes(kw)
    );
    if (found) return String(found.id);
  }
  return "";
}

/**
 * Restricted listing types that are ONLY valid under specific business categories.
 * 2. Dish: Available only when Business Type = Food, Dining & Cafe.
 * 3. Rooms: Available only when Business Type = Hospitality.
 * 4. Property: Available only for relevant Property business category (Real Estate).
 * 5. Vehicle: Available only when Business Category = Automotive.
 * 6. Finance: Available only when Business Category = Financial Services.
 */
export const RESTRICTED_LISTING_TYPE_BUSINESS_CATEGORIES: Record<string, string[]> = {
  dish: ["food-dining-and-cafes", "food", "dining", "restaurant", "cafe", "dish", "dishes"],
  dishes: ["food-dining-and-cafes", "food", "dining", "restaurant", "cafe", "dish", "dishes"],
  room: ["hospitality", "hotel", "hotels", "room", "rooms", "stay", "stays"],
  rooms: ["hospitality", "hotel", "hotels", "room", "rooms", "stay", "stays"],
  property: ["real-estate", "real-estate-and-construction", "property", "properties", "real estate"],
  properties: ["real-estate", "real-estate-and-construction", "property", "properties", "real estate"],
  vehicle: ["automotive", "automotive-and-transport", "vehicle", "vehicles", "transport"],
  vehicles: ["automotive", "automotive-and-transport", "vehicle", "vehicles", "transport"],
  finance: ["financial-services", "professional-and-financial-services", "financial", "finance"],
  financial: ["financial-services", "professional-and-financial-services", "financial", "finance"],
};

/**
 * Check if a listing type is compatible with a given business category slug or name.
 */
export function isListingTypeAllowedForBusinessCategory(
  listingType?: string | null,
  businessCategorySlugOrName?: string | null
): boolean {
  if (!listingType || listingType === "all" || listingType === "business" || listingType === "businesses") {
    return true; // Business listing type is allowed for all business categories
  }
  if (!businessCategorySlugOrName || businessCategorySlugOrName === "all") {
    return true;
  }

  const normType = listingType.toLowerCase().trim();
  const normCat = businessCategorySlugOrName.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-");

  const allowedPatterns = RESTRICTED_LISTING_TYPE_BUSINESS_CATEGORIES[normType];
  if (!allowedPatterns) {
    return true; // Unrestricted vertical (e.g. products, services, professionals, jobs, courses, events)
  }

  return allowedPatterns.some((pattern) => normCat.includes(pattern) || pattern.includes(normCat));
}

/**
 * Given a current listing type and a selected business category, returns the valid listing type.
 * If incompatible, automatically falls back to 'business'.
 */
export function resolveValidListingType(
  currentType: string,
  businessCategorySlugOrName?: string | null
): string {
  if (!isListingTypeAllowedForBusinessCategory(currentType, businessCategorySlugOrName)) {
    return "business";
  }
  return currentType;
}

/**
 * Given a listing type, returns the mandatory/default business category slug.
 */
export function getRequiredBusinessCategorySlug(listingType: string): string | null {
  const norm = listingType.toLowerCase().trim();
  if (norm === "dish" || norm === "dishes") return "food-dining-and-cafes";
  if (norm === "room" || norm === "rooms") return "hospitality";
  if (norm === "property" || norm === "properties") return "real-estate";
  if (norm === "vehicle" || norm === "vehicles") return "automotive";
  if (norm === "finance" || norm === "financial") return "financial-services";
  if (norm === "places" || norm === "place") return "places-to-visit";
  if (norm === "course" || norm === "courses") return "education-and-coaching";
  return null;
}

/**
 * Filter the list of business categories based on the selected listing type:
 * - dish / dishes -> "Food, Dining & Cafe" only
 * - room / rooms -> "Hospitality" only
 * - finance / financial -> "Financial Services" only
 * - vehicle / vehicles -> "Automotive" only
 * - property / properties -> "Real Estate" only
 * - All others -> all business categories
 */
export function filterBusinessCategoriesForListingType<T extends { id?: number | string; name?: string; slug?: string }>(
  listingType?: string | null,
  categories: T[] = []
): T[] {
  if (!categories || categories.length === 0) return [];
  if (!listingType || listingType === "all" || listingType === "business" || listingType === "businesses") {
    return categories;
  }

  const norm = listingType.toLowerCase().trim();
  if (norm === "dish" || norm === "dishes") {
    const filtered = categories.filter((c) => {
      const s = (c.slug || c.name || "").toLowerCase();
      return s.includes("food") || s.includes("dining") || s.includes("cafe");
    });
    return filtered.length > 0 ? filtered : categories;
  }
  if (norm === "room" || norm === "rooms") {
    const filtered = categories.filter((c) => {
      const s = (c.slug || c.name || "").toLowerCase();
      return s.includes("hospitality") || s.includes("hotel");
    });
    return filtered.length > 0 ? filtered : categories;
  }
  if (norm === "finance" || norm === "financial") {
    const filtered = categories.filter((c) => {
      const s = (c.slug || c.name || "").toLowerCase();
      return s.includes("financial") || s.includes("finance");
    });
    return filtered.length > 0 ? filtered : categories;
  }
  if (norm === "vehicle" || norm === "vehicles") {
    const filtered = categories.filter((c) => {
      const s = (c.slug || c.name || "").toLowerCase();
      return s.includes("automotive") || s.includes("transport");
    });
    return filtered.length > 0 ? filtered : categories;
  }
  if (norm === "property" || norm === "properties") {
    const filtered = categories.filter((c) => {
      const s = (c.slug || c.name || "").toLowerCase();
      return s.includes("real-estate") || s.includes("real estate") || s.includes("property");
    });
    return filtered.length > 0 ? filtered : categories;
  }

  return categories;
}
