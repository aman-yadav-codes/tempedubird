export interface ListingTypeOption {
  value: string;
  label: string;
  categoryLabel: string;
  subcategoryLabel: string;
  defaultBusinessCategoryKeywords: string[];
  catalogPath: string;
}

export const PLATFORM_LISTING_TYPES: ListingTypeOption[] = [
  {
    value: "products",
    label: "Product",
    categoryLabel: "Product Category",
    subcategoryLabel: "Sub Product Category",
    defaultBusinessCategoryKeywords: ["retail", "shopping"],
    catalogPath: "/admin/catalog/products",
  },
  {
    value: "services",
    label: "Service",
    categoryLabel: "Service Category",
    subcategoryLabel: "Sub Service Category",
    defaultBusinessCategoryKeywords: ["financial", "professional", "services"],
    catalogPath: "/admin/catalog/services",
  },
  {
    value: "vehicles",
    label: "Vehicle",
    categoryLabel: "Vehicle Category",
    subcategoryLabel: "Vehicle Subcategory",
    defaultBusinessCategoryKeywords: ["automotive", "transport"],
    catalogPath: "/admin/catalog/vehicles",
  },
  {
    value: "properties",
    label: "Property",
    categoryLabel: "Property Category",
    subcategoryLabel: "Property Subcategory",
    defaultBusinessCategoryKeywords: ["real estate", "construction"],
    catalogPath: "/admin/catalog/properties",
  },
  {
    value: "dishes",
    label: "Dishes & Menus",
    categoryLabel: "Menu Category",
    subcategoryLabel: "Subcategory",
    defaultBusinessCategoryKeywords: ["food", "dining", "cafes", "cafe"],
    catalogPath: "/admin/catalog/dishes",
  },
  {
    value: "events",
    label: "Events",
    categoryLabel: "Event Category",
    subcategoryLabel: "Event Subcategory",
    defaultBusinessCategoryKeywords: ["events", "hospitality"],
    catalogPath: "/admin/catalog/events",
  },
  {
    value: "rooms",
    label: "Rooms & Stays",
    categoryLabel: "Room Category",
    subcategoryLabel: "Room Subcategory",
    defaultBusinessCategoryKeywords: ["hospitality", "hotels"],
    catalogPath: "/admin/catalog/rooms",
  },
  {
    value: "courses",
    label: "Courses",
    categoryLabel: "Course Category",
    subcategoryLabel: "Subcategory",
    defaultBusinessCategoryKeywords: ["education", "coaching"],
    catalogPath: "/admin/catalog/courses",
  },
  {
    value: "jobs",
    label: "Jobs",
    categoryLabel: "Professional Category",
    subcategoryLabel: "Role / Subcategory",
    defaultBusinessCategoryKeywords: ["it", "digital", "professional"],
    catalogPath: "/admin/catalog/jobs",
  },
  {
    value: "places",
    label: "Places to Visit",
    categoryLabel: "Place Category",
    subcategoryLabel: "Subcategory",
    defaultBusinessCategoryKeywords: ["places", "tourist", "attractions", "historical", "heritage"],
    catalogPath: "/admin/catalog/places",
  },
  {
    value: "business",
    label: "Business Profile",
    categoryLabel: "Main Category",
    subcategoryLabel: "Subcategory",
    defaultBusinessCategoryKeywords: [],
    catalogPath: "/admin/profiles",
  },
];

export function resolveListingPath(typeValue: string, currentPathname: string): string {
  const item = PLATFORM_LISTING_TYPES.find((t) => t.value === typeValue);
  if (!item) return currentPathname;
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
  const item = PLATFORM_LISTING_TYPES.find((t) => t.value === typeValue);
  if (!item || !businessCategories || businessCategories.length === 0) return "";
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
