export type IntentModeId =
  | "products"
  | "services"
  | "courses"
  | "jobs"
  | "property"
  | "vehicles"
  | "finance"
  | "food"
  | "accommodation"
  | "events"
  | "places"
  | "professionals";

export type IntentIconName =
  | "ShoppingBag"
  | "Wrench"
  | "GraduationCap"
  | "Briefcase"
  | "Home"
  | "Car"
  | "Wallet"
  | "UtensilsCrossed"
  | "BedDouble"
  | "CalendarDays"
  | "MapPin"
  | "Users";

export interface IntentFilterOption {
  key: string;
  label: string;
  options: Array<{ value: string; label: string }>;
}

export interface IntentModeConfig {
  id: IntentModeId;
  title: string;
  shortLabel: string;
  modeBadge: string;
  description: string;
  iconName: IntentIconName;
  iconBg: string;
  iconColor: string;
  /** Value passed to /api/public/discovery & /explore?type= */
  discoveryType:
    | "product"
    | "service"
    | "course"
    | "job"
    | "property"
    | "vehicle"
    | "financial"
    | "dish"
    | "room"
    | "event"
    | "places"
    | "professional";
  /** Value passed to /api/public/categories?type= */
  categoryApiType: string;
  /** category_type values in categories table that belong to this intent */
  categoryTableAliases: string[];
  /** master_verticals.code matches when searching master_records */
  masterVerticalCodes: string[];
  searchPlaceholder: string;
  primaryCtaLabel: string;
  exploreHref: string;
  examplePath: string;
  filters: IntentFilterOption[];
}

export const INTENT_MODES: IntentModeConfig[] = [
  {
    id: "products",
    title: "Buy Products",
    shortLabel: "Products",
    modeBadge: "Products Mode",
    description: "Electronics, groceries, books & retail goods from local stores",
    iconName: "ShoppingBag",
    iconBg: "bg-amber-50",
    iconColor: "text-amber-600",
    discoveryType: "product",
    categoryApiType: "product",
    categoryTableAliases: ["product", "products"],
    masterVerticalCodes: ["product", "products", "book", "books", "grocery", "electronics"],
    searchPlaceholder: "Search products, brands, stores...",
    primaryCtaLabel: "Add to Cart",
    exploreHref: "/products",
    examplePath: "Products → Electronics → Mobiles",
    filters: [
      {
        key: "rating",
        label: "Rating",
        options: [
          { value: "0", label: "All Ratings" },
          { value: "4.5", label: "4.5+ ★" },
          { value: "4", label: "4.0+ ★" },
        ],
      },
    ],
  },
  {
    id: "services",
    title: "Book Services",
    shortLabel: "Services",
    modeBadge: "Services Mode",
    description: "Home repairs, plumbing, salon, IT & local maintenance services",
    iconName: "Wrench",
    iconBg: "bg-sky-50",
    iconColor: "text-[#0066EE]",
    discoveryType: "service",
    categoryApiType: "service",
    categoryTableAliases: ["service", "services"],
    masterVerticalCodes: ["service", "services"],
    searchPlaceholder: "Search services, plumbers, repairs...",
    primaryCtaLabel: "Book Service",
    exploreHref: "/services",
    examplePath: "Home Services → Plumbing → Repairs",
    filters: [
      {
        key: "priceSort",
        label: "Pricing",
        options: [
          { value: "featured", label: "Recommended" },
          { value: "price_asc", label: "Price: Low to High" },
          { value: "price_desc", label: "Price: High to Low" },
        ],
      },
    ],
  },
  {
    id: "courses",
    title: "Join Courses",
    shortLabel: "Courses",
    modeBadge: "Courses Mode",
    description: "Degree programs, IT training, coaching & certification batches",
    iconName: "GraduationCap",
    iconBg: "bg-emerald-50",
    iconColor: "text-emerald-600",
    discoveryType: "course",
    categoryApiType: "course",
    categoryTableAliases: ["academic", "course", "courses"],
    masterVerticalCodes: ["course", "courses", "academic"],
    searchPlaceholder: "Search courses, skills, institutes...",
    primaryCtaLabel: "Enquire / Enroll",
    exploreHref: "/courses",
    examplePath: "Education → IT → Web Development",
    filters: [],
  },
  {
    id: "jobs",
    title: "Find Jobs",
    shortLabel: "Jobs",
    modeBadge: "Jobs Mode",
    description: "Full-time, part-time, remote & local career opportunities",
    iconName: "Briefcase",
    iconBg: "bg-sky-50",
    iconColor: "text-[#0066EE]",
    discoveryType: "job",
    categoryApiType: "job",
    categoryTableAliases: ["job", "jobs"],
    masterVerticalCodes: ["job", "jobs"],
    searchPlaceholder: "Search job title, skill or company...",
    primaryCtaLabel: "Apply Now",
    exploreHref: "/jobs",
    examplePath: "IT & Technology → Development → Frontend",
    filters: [
      {
        key: "workMode",
        label: "Job Type",
        options: [
          { value: "all", label: "All Job Types" },
          { value: "Full-time", label: "Full-time" },
          { value: "Part-time", label: "Part-time" },
          { value: "Remote", label: "Remote" },
          { value: "Hybrid", label: "Hybrid" },
          { value: "On-site", label: "On-site" },
        ],
      },
      {
        key: "experience",
        label: "Experience",
        options: [
          { value: "all", label: "All Experience" },
          { value: "Fresher", label: "Fresher / Entry" },
          { value: "1-3", label: "1–3 Years" },
          { value: "3-5", label: "3–5 Years" },
          { value: "5+", label: "5+ Years / Senior" },
        ],
      },
    ],
  },
  {
    id: "property",
    title: "Find Property",
    shortLabel: "Property",
    modeBadge: "Property Mode",
    description: "Apartments, villas, plots, shops & commercial real estate",
    iconName: "Home",
    iconBg: "bg-rose-50",
    iconColor: "text-rose-600",
    discoveryType: "property",
    categoryApiType: "property",
    categoryTableAliases: ["property", "properties"],
    masterVerticalCodes: ["property", "properties"],
    searchPlaceholder: "Search apartments, villas, commercial...",
    primaryCtaLabel: "Book Site Visit",
    exploreHref: "/property",
    examplePath: "Residential → Apartments → Buy / Rent",
    filters: [
      {
        key: "listingPurpose",
        label: "Purpose",
        options: [
          { value: "all", label: "Buy & Rent" },
          { value: "sale", label: "Buy / Sale" },
          { value: "rent", label: "Rent / Lease" },
        ],
      },
    ],
  },
  {
    id: "vehicles",
    title: "Find Vehicles",
    shortLabel: "Vehicles",
    modeBadge: "Vehicles Mode",
    description: "Cars, bikes, scooters, EVs & commercial vehicles",
    iconName: "Car",
    iconBg: "bg-sky-50",
    iconColor: "text-[#0066EE]",
    discoveryType: "vehicle",
    categoryApiType: "vehicle",
    categoryTableAliases: ["vehicle", "vehicles"],
    masterVerticalCodes: ["vehicle", "vehicles"],
    searchPlaceholder: "Search cars, bikes, EVs, commercial...",
    primaryCtaLabel: "Book Test Drive",
    exploreHref: "/vehicle",
    examplePath: "Cars → Bikes → Commercial Vehicles",
    filters: [
      {
        key: "fuelType",
        label: "Fuel",
        options: [
          { value: "all", label: "All Fuel Types" },
          { value: "Petrol", label: "Petrol" },
          { value: "Diesel", label: "Diesel" },
          { value: "Electric", label: "Electric" },
          { value: "CNG", label: "CNG / Hybrid" },
        ],
      },
    ],
  },
  {
    id: "finance",
    title: "Finance Help",
    shortLabel: "Finance",
    modeBadge: "Finance Mode",
    description: "Loans, insurance, tax filing, CA & wealth advisory services",
    iconName: "Wallet",
    iconBg: "bg-amber-50",
    iconColor: "text-amber-600",
    discoveryType: "financial",
    categoryApiType: "financial",
    categoryTableAliases: ["finance", "financial"],
    masterVerticalCodes: ["finance", "financial"],
    searchPlaceholder: "Search loans, insurance, tax advisors...",
    primaryCtaLabel: "Consult Advisor",
    exploreHref: "/finance",
    examplePath: "Loans → Insurance → Investments",
    filters: [],
  },
  {
    id: "food",
    title: "Order Food",
    shortLabel: "Food",
    modeBadge: "Food Mode",
    description: "Restaurants, street food, sweets, meals & fresh dining dishes",
    iconName: "UtensilsCrossed",
    iconBg: "bg-amber-50",
    iconColor: "text-amber-600",
    discoveryType: "dish",
    categoryApiType: "dish",
    categoryTableAliases: ["dish", "dishes"],
    masterVerticalCodes: ["dish", "dishes", "food"],
    searchPlaceholder: "Search restaurants, dishes, desserts...",
    primaryCtaLabel: "Order Dish",
    exploreHref: "/dishes",
    examplePath: "Restaurants → Fast Food → Desserts",
    filters: [
      {
        key: "dietary",
        label: "Dietary",
        options: [
          { value: "all", label: "All Dishes" },
          { value: "veg", label: "Pure Veg" },
          { value: "non-veg", label: "Non-Veg" },
        ],
      },
    ],
  },
  {
    id: "accommodation",
    title: "Book Accommodation",
    shortLabel: "Accommodation",
    modeBadge: "Stays Mode",
    description: "Hotels, guest houses, heritage stays, suites & hostels",
    iconName: "BedDouble",
    iconBg: "bg-amber-50",
    iconColor: "text-amber-600",
    discoveryType: "room",
    categoryApiType: "room",
    categoryTableAliases: ["room", "rooms"],
    masterVerticalCodes: ["room", "rooms", "hotel", "accommodation"],
    searchPlaceholder: "Search hotels, guest houses, stays...",
    primaryCtaLabel: "Book Room",
    exploreHref: "/rooms",
    examplePath: "Hotels → Guest Houses → Stays",
    filters: [],
  },
  {
    id: "events",
    title: "Join Events",
    shortLabel: "Events",
    modeBadge: "Events Mode",
    description: "Concerts, workshops, exhibitions, sports & local meetups",
    iconName: "CalendarDays",
    iconBg: "bg-sky-50",
    iconColor: "text-[#0066EE]",
    discoveryType: "event",
    categoryApiType: "event",
    categoryTableAliases: ["event", "events"],
    masterVerticalCodes: ["event", "events"],
    searchPlaceholder: "Search music, sports, business events...",
    primaryCtaLabel: "Book Pass",
    exploreHref: "/events",
    examplePath: "Music → Sports → Business Events",
    filters: [],
  },
  {
    id: "places",
    title: "Explore Places",
    shortLabel: "Places",
    modeBadge: "Places Mode",
    description: "Tourist attractions, temples, parks, museums & heritage spots",
    iconName: "MapPin",
    iconBg: "bg-rose-50",
    iconColor: "text-rose-600",
    discoveryType: "places",
    categoryApiType: "places",
    categoryTableAliases: ["places", "place"],
    masterVerticalCodes: ["places", "place"],
    searchPlaceholder: "Search attractions, parks, museums...",
    primaryCtaLabel: "View Place",
    exploreHref: "/places-to-visit",
    examplePath: "Attractions → Parks → Museums",
    filters: [],
  },
  {
    id: "professionals",
    title: "Hire Professionals",
    shortLabel: "Professionals",
    modeBadge: "Professionals Mode",
    description: "Doctors, lawyers, architects, tutors & verified consultants",
    iconName: "Users",
    iconBg: "bg-sky-50",
    iconColor: "text-[#0066EE]",
    discoveryType: "professional",
    categoryApiType: "professional",
    categoryTableAliases: ["professional", "professionals"],
    masterVerticalCodes: ["professional", "professionals"],
    searchPlaceholder: "Search doctors, lawyers, consultants...",
    primaryCtaLabel: "Book Consultation",
    exploreHref: "/professionals",
    examplePath: "Doctors → Lawyers → Consultants",
    filters: [],
  },
];

const INTENT_MAP = new Map<IntentModeId, IntentModeConfig>(
  INTENT_MODES.map((m) => [m.id, m])
);

export function normalizeIntentMode(raw?: string | null): IntentModeId | null {
  if (!raw || typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (!v || v === "all" || v === "none") return null;
  if (INTENT_MAP.has(v as IntentModeId)) return v as IntentModeId;
  if (v === "product") return "products";
  if (v === "service") return "services";
  if (v === "course" || v === "academic") return "courses";
  if (v === "job") return "jobs";
  if (v === "properties") return "property";
  if (v === "vehicle") return "vehicles";
  if (v === "financial" || v === "financials") return "finance";
  if (v === "dish" || v === "dishes" || v === "restaurants") return "food";
  if (v === "room" || v === "rooms" || v === "hotels" || v === "hotel" || v === "stays") return "accommodation";
  if (v === "event") return "events";
  if (v === "place" || v === "places-to-visit") return "places";
  if (v === "professional") return "professionals";
  return null;
}

export function getIntentConfig(mode?: string | null): IntentModeConfig | null {
  const id = normalizeIntentMode(mode);
  return id ? INTENT_MAP.get(id) ?? null : null;
}

export function resolveIntentFromDiscoveryType(type?: string | null): IntentModeConfig | null {
  return getIntentConfig(type);
}
