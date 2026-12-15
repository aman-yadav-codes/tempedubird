import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteImageUrl,
  toAbsoluteUrl,
} from "./site-config";
import { extractSocialSameAsUrls } from "./organization";
import { buildReviewsAndAggregateRating, type RawReviewRecord } from "./review";

/**
 * Complete mapping from FindMy / 143Panda business category & subcategory names/slugs
 * to the most specific supported Schema.org LocalBusiness subtype.
 */
export const DEFAULT_CATEGORY_SCHEMA_MAP: Record<string, string> = {
  // Food, Dining & Cafes
  "restaurant": "Restaurant",
  "restaurants": "Restaurant",
  "fine-dining": "Restaurant",
  "fast-food": "FastFoodRestaurant",
  "cafe": "CafeOrCoffeeShop",
  "coffee-shop": "CafeOrCoffeeShop",
  "cafes": "CafeOrCoffeeShop",
  "bakery": "Bakery",
  "sweets-bakery": "Bakery",
  "bar": "BarOrPub",
  "ice-cream": "IceCreamShop",
  "food-dining-and-cafes": "FoodEstablishment",

  // Hospitality & Accommodation
  "hotel": "Hotel",
  "hotels": "Hotel",
  "resort": "Resort",
  "resorts": "Resort",
  "hostel": "Hostel",
  "hostels": "Hostel",
  "bed-and-breakfast": "BedAndBreakfast",
  "guest-house": "BedAndBreakfast",
  "campground": "Campground",
  "safari-lodge": "LodgingBusiness",
  "accommodation": "LodgingBusiness",
  "lodging": "LodgingBusiness",
  "hospitality": "LodgingBusiness",

  // Healthcare & Medical
  "hospital": "Hospital",
  "hospitals": "Hospital",
  "clinic": "MedicalClinic",
  "clinics": "MedicalClinic",
  "dentist": "Dentist",
  "dental": "Dentist",
  "dental-clinic": "Dentist",
  "pharmacy": "Pharmacy",
  "optician": "Optician",
  "veterinary": "VeterinaryCare",
  "veterinary-clinic": "VeterinaryCare",
  "pet-clinic": "VeterinaryCare",
  "diagnostic-lab": "DiagnosticLab",
  "healthcare-and-medical": "MedicalBusiness",

  // Education & Coaching
  "school": "School",
  "schools": "School",
  "college": "CollegeOrUniversity",
  "university": "CollegeOrUniversity",
  "preschool": "Preschool",
  "coaching": "EducationalOrganization",
  "coaching-center": "EducationalOrganization",
  "education-and-coaching": "EducationalOrganization",

  // Real Estate & Construction
  "real-estate": "RealEstateAgent",
  "real-estate-agency": "RealEstateAgent",
  "property-dealer": "RealEstateAgent",
  "construction": "GeneralContractor",
  "contractor": "GeneralContractor",
  "electrician": "Electrician",
  "plumber": "Plumber",
  "roofing": "RoofingContractor",
  "home-services-and-maintenance": "HomeAndConstructionBusiness",

  // Automotive & Transport
  "car-dealer": "AutoDealer",
  "auto-dealer": "AutoDealer",
  "vehicle-dealer": "AutoDealer",
  "auto-repair": "AutoRepair",
  "car-wash": "AutoWash",
  "automotive": "AutomotiveBusiness",
  "travel-agency": "TravelAgency",
  "transport": "TravelAgency",
  "moving-company": "MovingCompany",

  // Fitness & Sports
  "gym": "ExerciseGym",
  "fitness": "SportsActivityLocation",
  "fitness-and-sports": "SportsActivityLocation",
  "sports-club": "SportsClub",
  "golf-course": "GolfCourse",
  "stadium": "StadiumOrArena",

  // Salons & Personal Care
  "beauty-salon": "BeautySalon",
  "beauty-parlour": "BeautySalon",
  "hair-salon": "HairSalon",
  "barber": "HairSalon",
  "spa": "DaySpa",
  "nail-salon": "NailSalon",
  "salons-and-personal-care": "HealthAndBeautyBusiness",

  // Financial & Legal & IT
  "bank": "BankOrCreditUnion",
  "insurance": "InsuranceAgency",
  "insurance-agency": "InsuranceAgency",
  "accounting": "AccountingService",
  "chartered-accountant": "AccountingService",
  "financial-services": "FinancialService",
  "legal": "LegalService",
  "law-firm": "Attorney",
  "it-and-digital-agencies": "ProfessionalService",

  // Retail & Shopping
  "retail-and-shopping": "Store",
  "grocery": "GroceryStore",
  "supermarket": "GroceryStore",
  "clothing": "ClothingStore",
  "electronics": "ElectronicsStore",
  "book-store": "BookStore",
  "furniture": "FurnitureStore",
  "hardware": "HardwareStore",
  "jewelry": "JewelryStore",
  "shoe-store": "ShoeStore",
  "online-business": "OnlineStore",

  // Places / Events / Other
  "places-to-visit": "TouristAttraction",
  "events": "EventVenue",
};

/**
 * Resolves the Schema.org @type for a business profile from admin overrides,
 * subcategory name/slug, root category name/slug, or business_type string.
 */
export function resolveBusinessSchemaType(
  business: {
    category_slug?: string | null;
    category_name?: string | null;
    subcategory_slug?: string | null;
    subcategory_name?: string | null;
    subcategory_names?: string[] | null;
    business_type?: string | null;
    type_name?: string | null;
  },
  customOverrides?: Record<string, string> | null
): string {
  const candidates: string[] = [];

  const pushCandidate = (val?: string | null) => {
    if (!val) return;
    const raw = val.trim().toLowerCase();
    if (!raw) return;
    candidates.push(raw);
    const slugified = raw
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (slugified && slugified !== raw) candidates.push(slugified);
  };

  // Subcategory first (more specific), then business_type, then root category
  pushCandidate(business.subcategory_slug);
  pushCandidate(business.subcategory_name);
  if (Array.isArray(business.subcategory_names)) {
    for (const s of business.subcategory_names.slice(0, 3)) {
      pushCandidate(s);
    }
  }
  pushCandidate(business.business_type);
  pushCandidate(business.type_name);
  pushCandidate(business.category_slug);
  pushCandidate(business.category_name);

  if (customOverrides) {
    for (const key of candidates) {
      if (customOverrides[key]) return customOverrides[key];
    }
  }

  for (const key of candidates) {
    if (DEFAULT_CATEGORY_SCHEMA_MAP[key]) {
      return DEFAULT_CATEGORY_SCHEMA_MAP[key];
    }
  }

  // Keyword fallback across candidates
  const combined = candidates.join(" ");
  if (combined.includes("cafe") || combined.includes("coffee")) return "CafeOrCoffeeShop";
  if (combined.includes("bakery")) return "Bakery";
  if (combined.includes("restaurant") || combined.includes("bistro") || combined.includes("dining")) {
    return "Restaurant";
  }
  if (combined.includes("safari") || combined.includes("lodge")) return "LodgingBusiness";
  if (combined.includes("hotel") || combined.includes("haveli")) return "Hotel";
  if (combined.includes("hostel") || combined.includes("pg")) return "Hostel";
  if (combined.includes("resort")) return "Resort";
  if (combined.includes("dentist") || combined.includes("dental")) return "Dentist";
  if (combined.includes("hospital")) return "Hospital";
  if (combined.includes("veterinary") || combined.includes("vet")) return "VeterinaryCare";
  if (combined.includes("clinic") || combined.includes("doctor")) return "MedicalClinic";
  if (combined.includes("pharmacy") || combined.includes("chemist")) return "Pharmacy";
  if (combined.includes("university") || combined.includes("college")) return "CollegeOrUniversity";
  if (combined.includes("school") || combined.includes("coaching") || combined.includes("academy") || combined.includes("institute")) {
    return "EducationalOrganization";
  }
  if (combined.includes("real estate") || combined.includes("property")) return "RealEstateAgent";
  if (combined.includes("car dealer") || combined.includes("auto") || combined.includes("vehicle")) {
    return "AutoDealer";
  }
  if (combined.includes("travel")) return "TravelAgency";
  if (combined.includes("gym") || combined.includes("fitness")) return "SportsActivityLocation";
  if (combined.includes("hair salon") || combined.includes("barber")) return "HairSalon";
  if (combined.includes("beauty") || combined.includes("salon") || combined.includes("parlour")) {
    return "BeautySalon";
  }
  if (combined.includes("bank")) return "BankOrCreditUnion";
  if (combined.includes("insurance")) return "InsuranceAgency";
  if (combined.includes("accounting") || combined.includes("tax")) return "AccountingService";
  if (combined.includes("legal") || combined.includes("law") || combined.includes("advocate")) {
    return "LegalService";
  }
  if (combined.includes("digital") || combined.includes("software") || combined.includes("agency") || combined.includes("it ")) {
    return "ProfessionalService";
  }
  if (combined.includes("store") || combined.includes("shop") || combined.includes("mart") || combined.includes("retail")) {
    return "Store";
  }

  return "LocalBusiness";
}

const DAY_MAP: Record<string, string> = {
  mon: "Monday",
  monday: "Monday",
  tue: "Tuesday",
  tuesday: "Tuesday",
  wed: "Wednesday",
  wednesday: "Wednesday",
  thu: "Thursday",
  thursday: "Thursday",
  fri: "Friday",
  friday: "Friday",
  sat: "Saturday",
  saturday: "Saturday",
  sun: "Sunday",
  sunday: "Sunday",
};

/**
 * Converts stored business opening_hours JSON/object into Schema.org OpeningHoursSpecification[].
 */
export function buildOpeningHoursSpecifications(
  openingHours: unknown
): SchemaNode[] | undefined {
  if (!openingHours) return undefined;

  let parsed = openingHours;
  if (typeof openingHours === "string") {
    try {
      parsed = JSON.parse(openingHours);
    } catch {
      return undefined;
    }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return undefined;
  }

  const specs: SchemaNode[] = [];
  for (const [dayKey, value] of Object.entries(parsed as Record<string, unknown>)) {
    const schemaDay = DAY_MAP[dayKey.trim().toLowerCase()];
    if (!schemaDay || !value || typeof value !== "object") continue;
    const entry = value as Record<string, unknown>;
    if (entry.is_closed === true || entry.closed === true) continue;
    const openTime = typeof entry.open === "string" ? entry.open.trim() : "";
    const closeTime = typeof entry.close === "string" ? entry.close.trim() : "";
    if (!openTime || !closeTime) continue;

    specs.push({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: `https://schema.org/${schemaDay}`,
      opens: openTime,
      closes: closeTime,
    });
  }

  return specs.length > 0 ? specs : undefined;
}

export interface BusinessSchemaInput {
  business: Record<string, any>;
  reviews?: RawReviewRecord[];
  canonicalUrl: string;
  origin?: string;
  categoryOverrides?: Record<string, string> | null;
  enforceGoogleReviewPolicy?: boolean;
  explicitSchemaType?: string | null;
}

export function buildLocalBusinessSchema(input: BusinessSchemaInput): SchemaNode {
  const { business, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const entityId = `${absUrl}#business`;

  const schemaType =
    input.explicitSchemaType?.trim() ||
    resolveBusinessSchemaType(business, input.categoryOverrides);

  const logoUrl = toAbsoluteImageUrl(business.logo_url, origin);
  const images = collectAbsoluteImages(
    [business.logo_url, business.banner_url, business.gallery_images],
    origin,
    10
  );

  const lat = Number(business.latitude);
  const lng = Number(business.longitude);
  const hasGeo =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0);

  const sameAs = extractSocialSameAsUrls(
    business.social_links,
    business.website && !String(business.website).includes("143panda.com")
      ? business.website
      : undefined
  );

  const reviewData = buildReviewsAndAggregateRating(input.reviews || [], {
    targetSchemaType: schemaType,
    enforceGoogleSelfServingPolicy: input.enforceGoogleReviewPolicy !== false,
  });

  const subcatLabels: string[] = [];
  if (Array.isArray(business.subcategory_names)) {
    for (const s of business.subcategory_names) {
      if (typeof s === "string" && s.trim()) subcatLabels.push(s.trim());
    }
  } else if (business.subcategory_name) {
    subcatLabels.push(String(business.subcategory_name));
  }

  return {
    "@type": schemaType,
    "@id": entityId,
    name: String(business.name || business.brand_name || "Business Profile").trim(),
    legalName: business.legal_name || undefined,
    description: stripHtmlForSchema(
      business.about || business.custom_description || business.tagline,
      600
    ),
    url: absUrl,
    ...(logoUrl ? { logo: logoUrl } : {}),
    ...(images ? { image: images } : {}),
    ...(business.phone ? { telephone: String(business.phone).trim() } : {}),
    ...(business.email ? { email: String(business.email).trim() } : {}),
    ...(business.price_range ? { priceRange: String(business.price_range) } : {}),
    ...(business.established_year
      ? { foundingDate: String(business.established_year) }
      : {}),
    ...(business.address || business.locality || business.city || business.state || business.postal_code
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: business.address || undefined,
            addressLocality: business.locality || business.city || undefined,
            addressRegion: business.state || undefined,
            postalCode: business.postal_code || business.pincode || undefined,
            addressCountry: business.country_code || "IN",
          },
        }
      : {}),
    ...(hasGeo
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude: lat,
            longitude: lng,
          },
        }
      : {}),
    openingHoursSpecification: buildOpeningHoursSpecifications(business.opening_hours),
    ...(subcatLabels.length > 0 ? { knowsAbout: subcatLabels.slice(0, 10) } : {}),
    ...(sameAs ? { sameAs } : {}),
    ...(reviewData.eligible && reviewData.aggregateRating
      ? {
          aggregateRating: reviewData.aggregateRating,
          review: reviewData.review,
        }
      : {}),
  };
}
