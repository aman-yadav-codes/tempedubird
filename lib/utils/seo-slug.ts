/**
 * Utility functions for generating and parsing SEO-friendly URLs across EduBird
 */

/**
 * Convert any string to a clean URL slug (lower case, hyphens instead of spaces/special chars)
 */
export function slugify(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "") // remove special characters
    .replace(/[\s_-]+/g, "-") // replace spaces and underscores with hyphens
    .replace(/^-+|-+$/g, ""); // trim hyphens
}

/**
 * Extract numeric ID from a slugified parameter (e.g. "155-apex-institute-varanasi" -> 155, "item-title-51" -> 51, or "155" -> 155)
 */
export function extractIdFromSlug(param: string | number | undefined): { id: number; slug: string } {
  if (!param) return { id: 0, slug: "" };
  const str = String(param).trim();

  // Strip trailing -in-location if present for ID extraction purposes
  let cleanStr = str;
  const lastInIdx = str.lastIndexOf("-in-");
  if (lastInIdx !== -1) {
    const afterIn = str.substring(lastInIdx + 4);
    // Location suffix should not end with digits (IDs) and not be part of phrases like "-in-store-"
    if (!/\d+$/.test(afterIn) && !afterIn.includes("-store") && afterIn !== "store") {
      cleanStr = str.substring(0, lastInIdx);
    }
  }

  // 1. Pure number: e.g. "155"
  if (/^\d+$/.test(cleanStr)) {
    return { id: parseInt(cleanStr, 10), slug: "" };
  }

  // 2. Leading number: e.g. "155-apex-institute-varanasi"
  const leadingMatch = cleanStr.match(/^(\d+)-(.*)$/);
  if (leadingMatch) {
    return {
      id: parseInt(leadingMatch[1], 10),
      slug: leadingMatch[2] || "",
    };
  }

  // 3. Trailing number: e.g. "service-title-varanasi-51" or "product-item-1278"
  const trailingMatch = cleanStr.match(/^(.*)-(\d+)$/);
  if (trailingMatch) {
    return {
      id: parseInt(trailingMatch[2], 10),
      slug: trailingMatch[1] || "",
    };
  }

  // 4. Non-delimited alphanumeric strings (e.g. "143gb", "24x7-fitness") have no standalone numeric ID
  return {
    id: 0,
    slug: cleanStr,
  };
}

export function stripLocationSuffixFromSlug(
  rawSlug: string,
  opts?: { locality?: string | null; city?: string | null; state?: string | null }
): string {
  let clean = slugify(rawSlug);
  if (!clean) return "";

  const lastInIdx = clean.lastIndexOf("-in-");
  if (lastInIdx > 2) {
    const afterIn = clean.substring(lastInIdx + 4);
    if (afterIn && !/\d+$/.test(afterIn) && !afterIn.includes("-store") && afterIn !== "store") {
      clean = clean.substring(0, lastInIdx);
    }
  }

  const loc = slugify(opts?.locality);
  const city = slugify(opts?.city);
  const state = slugify(opts?.state);
  const rawCandidates = [
    [loc, city, state].filter(Boolean).join("-"),
    [loc, city].filter(Boolean).join("-"),
    [city, state].filter(Boolean).join("-"),
    loc && state ? `${loc}-${state}` : "",
    loc,
    city,
    state,
  ].filter(Boolean);

  const uniqueCandidates = Array.from(new Set(rawCandidates)).sort((a, b) => b.length - a.length);
  for (const cand of uniqueCandidates) {
    const suffix = `-${cand}`;
    if (clean.endsWith(suffix) && clean.length - suffix.length >= 3) {
      clean = clean.slice(0, clean.length - suffix.length);
      break;
    }
  }

  return clean;
}

/**
 * Build SEO-friendly URL for an Institution
 * Format: /institutes/{id}-{slugified-name}
 */
export function buildInstituteUrl(id: number | string, name: string, _city?: string | null): string {
  const nameSlug = slugify(name);
  const parts = [id, nameSlug].filter(Boolean);
  return `/institutes/${parts.join("-")}`;
}

/**
 * Build SEO-friendly URL for a Course
 * Format: /courses/{id}-{slugified-course-name}-{slugified-institution-name}
 */
export function buildCourseUrl(
  id: number | string,
  courseTitle: string,
  institutionName?: string | null,
  _city?: string | null
): string {
  const courseSlug = slugify(courseTitle);
  const instSlug = slugify(institutionName);
  const parts = [id, courseSlug, instSlug].filter(Boolean);
  return `/courses/${parts.join("-")}`;
}

/**
 * Build SEO-friendly URL for a Teacher / Faculty Member
 * Format: /teachers/{id}-{slugified-teacher-name}-{slugified-designation}-{slugified-institution-name}
 */
export function buildTeacherUrl(
  id: number | string,
  teacherName: string,
  designation?: string | null,
  institutionName?: string | null,
  _city?: string | null
): string {
  const nameSlug = slugify(teacherName);
  const desigSlug = slugify(designation);
  const instSlug = slugify(institutionName);
  const parts = [id, nameSlug, desigSlug, instSlug].filter(Boolean);
  return `/teachers/${parts.join("-")}`;
}

/**
 * Build rich SEO-friendly URL for a Business Profile
 * Format: /{main-category}/{sub-category}-{business-name}
 */
export function resolveBusinessBaseSlug(biz: {
  id?: number | string;
  name?: string | null;
  slug?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
}): string {
  const nameSlug = slugify(biz.name || "");
  const cleanStoredSlug = stripLocationSuffixFromSlug(biz.slug || "", {
    locality: biz.locality,
    city: biz.city,
    state: biz.state,
  });
  const storedMatchesName = Boolean(
    nameSlug &&
      cleanStoredSlug &&
      (cleanStoredSlug === nameSlug || new RegExp(`^${nameSlug}-\\d+$`).test(cleanStoredSlug))
  );
  return storedMatchesName
    ? cleanStoredSlug
    : nameSlug || cleanStoredSlug || `business-${biz.id ?? ""}`;
}

export function buildBusinessSeoUrl(biz: {
  id?: number | string;
  name?: string;
  slug?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  subcategory_name?: string | null;
  subcategory_slug?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
  country_code?: string | null;
}): string {
  const baseBizSlug = resolveBusinessBaseSlug(biz);
  const catSlug = slugify(biz.category_slug || biz.category_name || "");
  if (!catSlug || catSlug === "general" || catSlug === "businesses") {
    return `/business/${baseBizSlug}`;
  }

  return `/business/${catSlug}/${baseBizSlug}`;
}

/**
 * Build rich SEO-friendly URL slug for a Professional Profile
 * Format: {profession/designation}-{name} (avoiding duplicate prefixes)
 */
export function buildProfessionalSlugBase(prof: {
  id?: number | string;
  user_id?: number | string | null;
  name?: string | null;
  profession_type?: string | null;
  designation?: string | null;
  professional_title?: string | null;
  role_name?: string | null;
}): string {
  const roleText =
    prof.profession_type ||
    prof.designation ||
    prof.professional_title ||
    prof.role_name ||
    "";
  const roleSlug = slugify(roleText);
  const nameSlug = slugify(prof.name || "");
  if (roleSlug && nameSlug) {
    if (nameSlug === roleSlug || nameSlug.startsWith(`${roleSlug}-`)) {
      return nameSlug;
    }
    return `${roleSlug}-${nameSlug}`;
  }
  return nameSlug || roleSlug || `professional-${prof.id ?? prof.user_id ?? ""}`;
}

/**
 * Build rich SEO-friendly URL for a Professional Profile
 * Format: /professional/{profession/designation}-{name}
 */
export function buildProfessionalSeoUrl(prof: {
  id?: number | string;
  user_id?: number | string | null;
  name?: string;
  slug?: string | null;
  professional_slug?: string | null;
  profession_type?: string | null;
  designation?: string | null;
  professional_title?: string | null;
  role_name?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  subcategory_name?: string | null;
  subcategory_slug?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
}): string {
  const storedSlug = String(prof.professional_slug || prof.slug || "").trim();
  const baseSlug =
    storedSlug && !/^prof-\d+$/i.test(storedSlug) && !/-staff-\d+$/i.test(storedSlug)
      ? slugify(storedSlug)
      : buildProfessionalSlugBase(prof);

  return `/professional/${baseSlug || prof.id || prof.user_id || ""}`;
}

/**
 * Build rich SEO-friendly URL for a Service
 * Format: /{category}/{service-title}
 */
export function buildServiceSeoUrl(service: {
  id?: number | string;
  name?: string;
  title?: string;
  slug?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  subcategory_name?: string | null;
  subcategory_slug?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
  seller_info?: any;
}): string {
  const catSlug = slugify(service.category_name || service.category_slug || "services") || "services";
  const title = service.title || service.name || `service-${service.id}`;
  const city = service.city || service.seller_info?.city || service.state || null;
  const locality = service.locality || service.seller_info?.locality || null;
  const baseSlug = stripLocationSuffixFromSlug(service.slug || title, { locality, city, state: service.state });

  return `/${catSlug}/${baseSlug}`;
}

/**
 * Build rich SEO-friendly URL for a Course / Academic Program
 * Format: /{category}-courses/{course-name}
 */
export function buildCourseSeoUrl(course: {
  id?: number | string;
  name?: string;
  title?: string;
  slug?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  subcategory_name?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
  institution_name?: string | null;
}): string {
  const rawCat = stripLeadingVerticalPrefix(
    stripTrailingInLoc(slugify(course.category_name || course.category_slug || "")),
    "course"
  );
  const cleanCat =
    !rawCat || rawCat === "courses" || rawCat === "course" || rawCat.startsWith("all-")
      ? "education-coaching"
      : rawCat.replace(/-courses?$/i, "") || "education-coaching";
  const catWithVertical = `${cleanCat}-courses`;
  const title = course.name || course.title || `course-${course.id}`;
  const baseSlug = stripLocationSuffixFromSlug(course.slug || title, {
    locality: course.locality,
    city: course.city,
    state: course.state,
  });

  return `/${catWithVertical}/${baseSlug}`;
}

/**
 * Build rich SEO-friendly URL for a Job Opening / Career Vacancy
 * Format: /jobs/{job-title}
 */
export function buildJobSeoUrl(job: {
  id?: number | string;
  title?: string;
  name?: string;
  slug?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  department?: string | null;
  locality?: string | null;
  location?: string | null;
  city?: string | null;
}): string {
  const baseSlug = stripLocationSuffixFromSlug(
    job.slug || job.title || job.name || `job-${job.id}`,
    { locality: job.locality, city: job.city || job.location }
  );
  return `/jobs/${baseSlug}`;
}

/**
 * Build rich SEO-friendly URL for a Product / Merchandise Listing
 * Format: /{category}/{product-title}
 */
export function buildProductSeoUrl(product: {
  id?: number | string;
  name?: string;
  title?: string;
  slug?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  brand_name?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
  seller_info?: any;
}): string {
  const catSlug = slugify(product.category_name || product.category_slug || "products") || "products";
  const title = product.title || product.name || `product-${product.id}`;
  const city = product.city || product.seller_info?.city || product.state || null;
  const locality = product.locality || product.seller_info?.locality || null;
  const baseSlug = stripLocationSuffixFromSlug(product.slug || title, { locality, city, state: product.state });

  return `/${catSlug}/${baseSlug}`;
}

/**
 * Build rich SEO-friendly URL for Real Estate / Property Listing
 * Format: /{category}/{property-title}
 */
export function buildPropertySeoUrl(prop: {
  id?: number | string;
  name?: string;
  title?: string;
  slug?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  property_type?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
}): string {
  const catSlug = slugify(prop.category_name || prop.category_slug || prop.property_type || "property") || "property";
  const title = prop.title || prop.name || `property-${prop.id}`;
  const baseSlug = stripLocationSuffixFromSlug(prop.slug || title, {
    locality: prop.locality,
    city: prop.city,
    state: prop.state,
  });

  return `/${catSlug}/${baseSlug}`;
}

const KNOWN_COUNTRIES = new Set([
  "india", "in",
  "united states", "usa", "us", "america",
  "united kingdom", "uk", "gb", "great britain",
  "canada", "ca",
  "australia", "au",
  "uae", "united arab emirates", "ae",
  "singapore", "sg",
  "germany", "de", "deutschland",
  "france", "fr",
  "saudi arabia", "sa", "ksa",
  "new zealand", "nz",
  "south africa", "south-africa", "za", "rsa"
]);

const KNOWN_STATES = new Set([
  "uttar pradesh", "up", "maharashtra", "delhi", "new delhi", "rajasthan",
  "bihar", "karnataka", "punjab", "west bengal", "tamil nadu", "telangana",
  "gujarat", "haryana", "madhya pradesh", "mp", "kerala", "odisha", "assam"
]);

/**
 * Cleanly extract only the City name from any composite address or location string.
 * Strips countries, states, and postal codes.
 */
export function extractCleanCity(locationRaw?: string | null): string {
  if (!locationRaw) return "";
  const trimmed = locationRaw.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "all locations" || lower === "all" || lower === "worldwide") return "";
  if (KNOWN_COUNTRIES.has(lower)) return "";

  // Check known Indian cities and common localities/aliases
  if (lower.includes("varanasi") || lower.includes("kashi") || lower.includes("benaras") || lower.includes("pandeypur") || lower.includes("sigra")) {
    return "Varanasi";
  }
  if (lower.includes("delhi") || lower.includes("noida") || lower.includes("gurgaon") || lower.includes("gurugram")) {
    return "New Delhi";
  }
  if (lower.includes("mumbai") || lower.includes("bombay") || lower.includes("thane")) {
    return "Mumbai";
  }
  if (lower.includes("bengaluru") || lower.includes("bangalore")) {
    return "Bengaluru";
  }
  if (lower.includes("kolkata") || lower.includes("calcutta")) {
    return "Kolkata";
  }
  if (lower.includes("hyderabad") || lower.includes("secunderabad")) {
    return "Hyderabad";
  }
  if (lower.includes("lucknow") || lower.includes("kanpur") || lower.includes("prayagraj") || lower.includes("allahabad")) {
    return "Lucknow";
  }
  if (lower.includes("jaipur") || lower.includes("kota")) return "Jaipur";
  if (lower.includes("pune")) return "Pune";
  if (lower.includes("chennai")) return "Chennai";
  if (lower.includes("patna")) return "Patna";
  if (lower.includes("ahmedabad") || lower.includes("surat")) return "Ahmedabad";
  if (lower.includes("chandigarh")) return "Chandigarh";

  if (trimmed.includes(",")) {
    const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);
    const filtered = parts.filter((p) => {
      const pLow = p.toLowerCase();
      return !KNOWN_COUNTRIES.has(pLow) && !KNOWN_STATES.has(pLow) && !/^\d{5,6}$/.test(pLow);
    });
    if (filtered.length > 0) {
      return filtered[filtered.length - 1];
    }
    return "";
  }

  if (KNOWN_STATES.has(lower)) return "";
  return trimmed;
}

/**
 * Extract canonical city name and slug for SEO URLs
 * E.g. "Pandeypur Chauraha, Varanasi" -> "varanasi"
 * E.g. "India" -> "" (Country is not a city)
 */
export function extractCanonicalCitySlug(locationRaw?: string | null): string {
  const city = extractCleanCity(locationRaw);
  return city ? slugify(city) : "";
}

const VERTICAL_URL_SUFFIX_MAP: Record<
  string,
  { vertical: string; verticalSlug: string; prefix: string; label: string }
> = {
  businesses: { vertical: "business", verticalSlug: "businesses", prefix: "/businesses", label: "Businesses" },
  business: { vertical: "business", verticalSlug: "businesses", prefix: "/businesses", label: "Businesses" },
  professionals: { vertical: "professional", verticalSlug: "professionals", prefix: "/professionals", label: "Professionals" },
  professional: { vertical: "professional", verticalSlug: "professionals", prefix: "/professionals", label: "Professionals" },
  products: { vertical: "product", verticalSlug: "products", prefix: "/products", label: "Products" },
  product: { vertical: "product", verticalSlug: "products", prefix: "/products", label: "Products" },
  shopping: { vertical: "product", verticalSlug: "products", prefix: "/products", label: "Products" },
  services: { vertical: "service", verticalSlug: "services", prefix: "/services", label: "Services" },
  service: { vertical: "service", verticalSlug: "services", prefix: "/services", label: "Services" },
  courses: { vertical: "course", verticalSlug: "courses", prefix: "/courses", label: "Courses" },
  course: { vertical: "course", verticalSlug: "courses", prefix: "/courses", label: "Courses" },
  academic: { vertical: "course", verticalSlug: "courses", prefix: "/courses", label: "Courses" },
  jobs: { vertical: "job", verticalSlug: "jobs", prefix: "/jobs", label: "Jobs" },
  job: { vertical: "job", verticalSlug: "jobs", prefix: "/jobs", label: "Jobs" },
  properties: { vertical: "property", verticalSlug: "properties", prefix: "/properties", label: "Properties" },
  property: { vertical: "property", verticalSlug: "properties", prefix: "/properties", label: "Properties" },
  vehicles: { vertical: "vehicle", verticalSlug: "vehicles", prefix: "/vehicles", label: "Vehicles" },
  vehicle: { vertical: "vehicle", verticalSlug: "vehicles", prefix: "/vehicles", label: "Vehicles" },
  events: { vertical: "event", verticalSlug: "events", prefix: "/events", label: "Events" },
  event: { vertical: "event", verticalSlug: "events", prefix: "/events", label: "Events" },
  dishes: { vertical: "dish", verticalSlug: "dishes", prefix: "/dishes", label: "Dishes" },
  dish: { vertical: "dish", verticalSlug: "dishes", prefix: "/dishes", label: "Dishes" },
  rooms: { vertical: "room", verticalSlug: "rooms", prefix: "/rooms", label: "Rooms" },
  room: { vertical: "room", verticalSlug: "rooms", prefix: "/rooms", label: "Rooms" },
  financials: { vertical: "financial", verticalSlug: "financial", prefix: "/financial", label: "Finance" },
  financial: { vertical: "financial", verticalSlug: "financial", prefix: "/financial", label: "Finance" },
  finance: { vertical: "financial", verticalSlug: "financial", prefix: "/financial", label: "Finance" },
  places: { vertical: "places", verticalSlug: "places", prefix: "/places", label: "Places to Visit" },
  place: { vertical: "places", verticalSlug: "places", prefix: "/places", label: "Places to Visit" },
  "places-to-visit": { vertical: "places", verticalSlug: "places", prefix: "/places", label: "Places to Visit" },
  category: { vertical: "business", verticalSlug: "businesses", prefix: "/businesses", label: "Businesses" },
  categories: { vertical: "business", verticalSlug: "businesses", prefix: "/businesses", label: "Businesses" },
  all: { vertical: "business", verticalSlug: "businesses", prefix: "/businesses", label: "Businesses" },
};

const VERTICAL_SUFFIX_KEYS_SORTED = Object.keys(VERTICAL_URL_SUFFIX_MAP)
  .filter((k) => !["category", "categories", "all", "shopping", "academic", "places-to-visit"].includes(k))
  .sort((a, b) => b.length - a.length);

function stripTrailingInLoc(slug: string): string {
  const idx = slug.lastIndexOf("-in-");
  if (idx <= 0) return slug;
  const after = slug.slice(idx + 4);
  if (after && !/\d+$/.test(after) && !after.includes("-store") && after !== "store") {
    return slug.slice(0, idx);
  }
  return slug;
}

const VERTICAL_LEADING_PREFIXES: Record<string, string[]> = {
  business: ["businesses-", "business-"],
  professional: ["professionals-", "professional-"],
  product: ["products-", "product-"],
  service: ["services-", "service-"],
  course: ["courses-", "course-"],
  job: ["jobs-", "job-"],
  property: ["properties-", "property-"],
  vehicle: ["vehicles-", "vehicle-"],
  event: ["events-", "event-"],
  dish: ["dishes-", "dish-"],
  room: ["rooms-", "room-"],
  financial: ["financials-", "financial-", "finance-"],
  places: ["places-", "place-"],
};

export function stripLeadingVerticalPrefix(catSlug: string, verticalKey?: string | null): string {
  let clean = catSlug;
  if (!clean) return "";
  const normVert = (verticalKey || "").toLowerCase().trim();
  const mappedVert = VERTICAL_URL_SUFFIX_MAP[normVert]?.vertical || normVert;
  const prefixes = VERTICAL_LEADING_PREFIXES[mappedVert] || [];
  for (const pfx of prefixes) {
    if (clean.startsWith(pfx) && clean.length > pfx.length) {
      clean = clean.slice(pfx.length);
      break;
    }
  }
  return clean;
}

/**
 * Build structured discovery / listing SEO URL
 * Format: /{category-slug}-{vertical} (or /{category-slug}-{vertical}-in-{location})
 * Example: /education-and-coaching-professionals or /automotive-vehicles-in-varanasi
 */
export function buildDiscoverySeoUrl({
  type,
  category,
  subcategory,
  businessCategory,
  location,
  city,
  locality,
}: {
  type?: string | null;
  category?: string | null;
  subcategory?: string | null;
  businessCategory?: string | null;
  location?: string | null;
  city?: string | null;
  locality?: string | null;
}): string {
  const normType = (type || "").toLowerCase().trim();
  const vertMeta = VERTICAL_URL_SUFFIX_MAP[normType] || VERTICAL_URL_SUFFIX_MAP.businesses;
  const verticalSlug = vertMeta.verticalSlug;
  const prefix = vertMeta.prefix;

  const normalizeCatInput = (rawVal?: string | null): string => {
    let s = stripTrailingInLoc(slugify(rawVal || ""));
    if (!s || s.startsWith("all-")) return "";
    s = stripLeadingVerticalPrefix(s, vertMeta.vertical);
    if (!s || s.startsWith("all-")) return "";
    if (s === verticalSlug || VERTICAL_URL_SUFFIX_MAP[s]?.vertical === vertMeta.vertical) return "";
    return s;
  };

  const bizCatSlug = normalizeCatInput(businessCategory);
  const rawSubOrCat = subcategory || category || "";
  const catSlug = normalizeCatInput(rawSubOrCat);

  const locRaw = city || location || [locality, city].filter(Boolean).join(" ") || locality || "";
  const locSlug = extractCanonicalCitySlug(locRaw);

  if (bizCatSlug && catSlug && bizCatSlug !== catSlug && subcategory) {
    return locSlug
      ? `/${bizCatSlug}-${verticalSlug}/${catSlug}-in-${locSlug}`
      : `/${bizCatSlug}-${verticalSlug}/${catSlug}`;
  }

  const effectiveCatSlug = catSlug || bizCatSlug;
  if (effectiveCatSlug && locSlug) {
    return `/${effectiveCatSlug}-${verticalSlug}-in-${locSlug}`;
  }
  if (effectiveCatSlug) {
    return `/${effectiveCatSlug}-${verticalSlug}`;
  }
  if (locSlug) {
    return `${prefix}-in-${locSlug}`;
  }
  return prefix;
}

export function detectSearchIntentVertical(query: string): string | null {
  const q = (query || "").toLowerCase().trim();
  if (!q) return null;
  if (/\b(b\.?tech|m\.?tech|mba|bba|bca|mca|mbbs|b\.?com|b\.?sc|diploma|course|courses|coaching|jee|neet|upsc|cuet|class\s*\d+|tuition)\b/.test(q)) {
    return "course";
  }
  if (/\b(job|jobs|vacancy|vacancies|hiring|career|recruitment|internship|salary|opening)\b/.test(q)) {
    return "job";
  }
  if (/\b(plumber|electrician|carpenter|mechanic|doctor|dentist|lawyer|advocate|ca|chartered accountant|tutor|consultant|architect|designer|technician)\b/.test(q)) {
    return "professional";
  }
  if (/\b(repair|cleaning|salon|spa|installation|maintenance|service|booking|consultation)\b/.test(q)) {
    return "service";
  }
  if (/\b(flat|apartment|villa|plot|house|bhk|rent|property|pg|office space)\b/.test(q)) {
    return "property";
  }
  if (/\b(car|bike|scooter|suv|sedan|vehicle|honda|maruti|hyundai|tata|mahindra)\b/.test(q)) {
    return "vehicle";
  }
  if (/\b(hotel|room|stay|resort|hostel|dorm|suite)\b/.test(q)) {
    return "room";
  }
  if (/\b(paneer|biryani|pizza|burger|dish|food|thali|coffee|tea|cake|sweet)\b/.test(q)) {
    return "dish";
  }
  if (/\b(potato|potatoes|aloo|onion|tomato|milk|rice|wheat|atta|oil|sugar|grocery|fruit|vegetable|phone|laptop|shirt|shoes|product)\b/.test(q)) {
    return "product";
  }
  return null;
}

/**
 * Parse a category-then-vertical single-segment slug like
 * "education-and-coaching-professionals" or "automotive-vehicles-in-varanasi".
 */
export function parseCategoryVerticalSlug(rawSlug: string | undefined | null): {
  vertical: string;
  verticalSlug: string;
  prefix: string;
  label: string;
  categorySlug: string;
  categoryName: string;
  locationSlug: string;
  city: string;
} | null {
  if (!rawSlug) return null;
  const clean = String(rawSlug).trim().toLowerCase().replace(/^\/+|\/+$/g, "");
  if (!clean) return null;

  const inIdx = clean.lastIndexOf("-in-");
  const beforeIn = inIdx !== -1 ? clean.slice(0, inIdx) : clean;
  const rawLoc = inIdx !== -1 ? clean.slice(inIdx + 4).replace(/^\/+|\/+$/g, "") : "";
  const locationSlug = rawLoc && !KNOWN_COUNTRIES.has(rawLoc) ? rawLoc : "";

  for (const suffix of VERTICAL_SUFFIX_KEYS_SORTED) {
    const token = `-${suffix}`;
    if (beforeIn.endsWith(token) && beforeIn.length > token.length) {
      const categoryPart = beforeIn.slice(0, beforeIn.length - token.length);
      if (!categoryPart || categoryPart === "in") continue;
      const meta = VERTICAL_URL_SUFFIX_MAP[suffix];
      const normalizedCat = categoryPart.startsWith("all-") ? "" : categoryPart;
      const rawCity = locationSlug
        ? locationSlug
            .split("-")
            .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ""))
            .join(" ")
        : "";
      const city = rawCity ? extractCleanCity(rawCity) || rawCity : "";
      return {
        vertical: meta.vertical,
        verticalSlug: meta.verticalSlug,
        prefix: meta.prefix,
        label: meta.label,
        categorySlug: normalizedCat,
        categoryName: normalizedCat ? formatCategorySlug(normalizedCat) : "",
        locationSlug,
        city,
      };
    }
  }

  return null;
}

const VERTICAL_LOCATION_URL_MAP: Record<string, { vertical: string; prefix: string; label: string }> = {
  businesses: { vertical: "business", prefix: "/businesses", label: "Businesses" },
  business: { vertical: "business", prefix: "/businesses", label: "Businesses" },
  products: { vertical: "product", prefix: "/products", label: "Products" },
  product: { vertical: "product", prefix: "/products", label: "Products" },
  services: { vertical: "service", prefix: "/services", label: "Services" },
  service: { vertical: "service", prefix: "/services", label: "Services" },
  professionals: { vertical: "professional", prefix: "/professionals", label: "Professionals" },
  professional: { vertical: "professional", prefix: "/professionals", label: "Professionals" },
  courses: { vertical: "course", prefix: "/courses", label: "Courses" },
  course: { vertical: "course", prefix: "/courses", label: "Courses" },
  jobs: { vertical: "job", prefix: "/jobs", label: "Jobs" },
  job: { vertical: "job", prefix: "/jobs", label: "Jobs" },
  properties: { vertical: "property", prefix: "/properties", label: "Properties" },
  property: { vertical: "property", prefix: "/properties", label: "Properties" },
  vehicles: { vertical: "vehicle", prefix: "/vehicles", label: "Vehicles" },
  vehicle: { vertical: "vehicle", prefix: "/vehicles", label: "Vehicles" },
  events: { vertical: "event", prefix: "/events", label: "Events" },
  event: { vertical: "event", prefix: "/events", label: "Events" },
  dishes: { vertical: "dish", prefix: "/dishes", label: "Dishes" },
  dish: { vertical: "dish", prefix: "/dishes", label: "Dishes" },
  rooms: { vertical: "room", prefix: "/rooms", label: "Rooms" },
  room: { vertical: "room", prefix: "/rooms", label: "Rooms" },
  financial: { vertical: "financial", prefix: "/financial", label: "Finance" },
  financials: { vertical: "financial", prefix: "/financial", label: "Finance" },
  finance: { vertical: "financial", prefix: "/financial", label: "Finance" },
  places: { vertical: "places", prefix: "/places", label: "Places to Visit" },
  place: { vertical: "places", prefix: "/places", label: "Places to Visit" },
};

/**
 * Parse a vertical-by-location single-segment slug like "professionals-in-varanasi".
 */
export function parseVerticalLocationSlug(rawSlug: string | undefined | null): {
  vertical: string;
  prefix: string;
  label: string;
  locationSlug: string;
  city: string;
} | null {
  if (!rawSlug) return null;
  const clean = String(rawSlug).trim().toLowerCase().replace(/^\/+/, "");
  const inIdx = clean.indexOf("-in-");
  if (inIdx <= 0) return null;
  const vertPart = clean.slice(0, inIdx);
  const meta = VERTICAL_LOCATION_URL_MAP[vertPart];
  if (!meta) return null;
  const locationSlug = clean.slice(inIdx + 4).replace(/^\/+|\/+$/g, "");
  if (!locationSlug || KNOWN_COUNTRIES.has(locationSlug)) return null;
  const rawCity = locationSlug
    .split("-")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ""))
    .join(" ");
  const city = extractCleanCity(rawCity) || rawCity;
  return {
    vertical: meta.vertical,
    prefix: meta.prefix,
    label: meta.label,
    locationSlug,
    city,
  };
}

export const KNOWN_CATEGORY_SLUG_LABELS: Record<string, string> = {
  // Places to Visit
  "all-places-to-visit": "Places to Visit",
  "tourist-attractions": "Tourist Attractions",
  "historical-places": "Historical Places",
  "religious-places": "Religious Places",
  "parks": "Parks",
  "parks-and-gardens": "Parks & Gardens",
  "museums": "Museums",
  "museums-and-galleries": "Museums & Galleries",
  "beaches": "Beaches",
  "waterfalls": "Waterfalls",
  "beaches-and-waterfalls": "Beaches & Waterfalls",
  "adventure-destinations": "Adventure Destinations",
  "wildlife-sanctuaries": "Wildlife Sanctuaries",
  "heritage-sites": "Heritage Sites",
  // Finance
  "all-financial-services": "Financial Services",
  "finance-auditing-chartered-accountancy": "Auditing & Chartered Accountancy",
  "finance-commercial-business-loans": "Commercial & Business Loans",
  "finance-insurance-risk-management": "Insurance & Risk Management",
  "finance-taxation-corporate-compliance": "Taxation & Corporate Compliance",
  "finance-wealth-management-investment-advisory": "Wealth Management & Investment Advisory",
  // Property
  "all-properties": "Properties & Real Estate",
  "property-commercial-properties": "Commercial Properties",
  "property-residential-real-estate": "Residential Real Estate",
  "property-industrial-warehousing-estates": "Industrial & Warehousing Estates",
  "property-plots-development-lands": "Plots & Development Lands",
  "commercial-properties": "Commercial Properties",
  "residential-real-estate": "Residential Real Estate",
  "industrial-warehousing-estates": "Industrial & Warehousing Estates",
  "plots-development-lands": "Plots & Development Lands",
  // Dishes
  "all-dishes": "Dishes & Food Menu",
  "dish-bakery-desserts-confectionery": "Bakery, Desserts & Confectionery",
  "dish-beverages-brews-mocktails": "Beverages, Brews & Mocktails",
  "dish-main-course-curries-breads": "Main Course Curries & Breads",
  "dish-starters-appetizers": "Starters & Appetizers",
  "bakery-desserts-and-confectionery": "Bakery, Desserts & Confectionery",
  "bakery-desserts-confectionery": "Bakery, Desserts & Confectionery",
  "beverages-brews-and-mocktails": "Beverages, Brews & Mocktails",
  "beverages-brews-mocktails": "Beverages, Brews & Mocktails",
  "main-course-curries-and-breads": "Main Course Curries & Breads",
  "main-course-curries-breads": "Main Course Curries & Breads",
  "starters-and-appetizers": "Starters & Appetizers",
  "starters-appetizers": "Starters & Appetizers",
  // Rooms & Stays
  "all-rooms": "Rooms & Stays",
  "room-budget-dormitory-stays": "Budget & Dormitory Stays",
  "room-hotel-guest-rooms": "Hotel Guest Rooms",
  "room-luxury-suites-penthouses": "Luxury Suites & Penthouses",
  "room-resort-cottages-heritage-chalets": "Resort Cottages & Heritage Chalets",
  "room-backpacker-mixed-bunk-dorms": "Backpacker Mixed Bunk Dorms",
  "budget-and-dormitory-stays": "Budget & Dormitory Stays",
  "budget-dormitory-stays": "Budget & Dormitory Stays",
  "hotel-guest-rooms": "Hotel Guest Rooms",
  "luxury-suites-and-penthouses": "Luxury Suites & Penthouses",
  "luxury-suites-penthouses": "Luxury Suites & Penthouses",
  "resort-cottages-and-heritage-chalets": "Resort Cottages & Heritage Chalets",
  "resort-cottages-heritage-chalets": "Resort Cottages & Heritage Chalets",
  "backpacker-mixed-bunk-dorms": "Backpacker Mixed Bunk Dorms",
  // Vehicles
  "all-vehicles": "Vehicles & Mobility",
  "vehicle-passenger-cars-suvs": "Passenger Cars & SUVs",
  "vehicle-commercial-transport-vehicles": "Commercial & Transport Vehicles",
  "vehicle-two-wheelers-motorcycles": "Two-Wheelers & Motorcycles",
  "vehicle-luxury-exotic-automobiles": "Luxury & Exotic Automobiles",
  "vehicle-commuter-and-economy-bikes": "Commuter & Economy Bikes",
  "passenger-cars-suvs": "Passenger Cars & SUVs",
  "commercial-transport-vehicles": "Commercial & Transport Vehicles",
  "two-wheelers-motorcycles": "Two-Wheelers & Motorcycles",
  "luxury-exotic-automobiles": "Luxury & Exotic Automobiles",
  "commuter-and-economy-bikes": "Commuter & Economy Bikes",
  "commuter-economy-bikes": "Commuter & Economy Bikes",
  // Events
  "all-events": "Events & Expos",
  "event-corporate-industry-events": "Corporate & Industry Events",
  "event-live-entertainment-cultural-shows": "Live Entertainment & Cultural Shows",
  "event-sports-fitness-tournaments": "Sports & Fitness Tournaments",
  "event-weddings-social-galas": "Weddings & Social Galas",
  "corporate-industry-events": "Corporate & Industry Events",
  "live-entertainment-cultural-shows": "Live Entertainment & Cultural Shows",
  "sports-fitness-tournaments": "Sports & Fitness Tournaments",
  "weddings-social-galas": "Weddings & Social Galas",
  // Professionals
  "all-professionals": "Professionals & Consultants",
  "doctors-and-healthcare-specialists": "Doctors & Healthcare Specialists",
  "academic-tutors-and-education-specialists": "Academic, Tutors & Education Specialists",
  "chartered-accountants-and-financial-advisors": "Chartered Accountants & Financial Advisors",
  "legal-law-and-compliance-experts": "Legal & Law Experts",
  "design-architecture-and-creative-experts": "Design, Architecture & Creative Experts",
  "business-strategy-and-management-consultants": "Business & Strategy Consultants",
  "fitness-wellness-and-sports-trainers": "Fitness & Wellness Trainers",
  "beauty-hair-and-styling-artists": "Beauty & Styling Artists",
  // Jobs
  "all-job-openings": "Job Openings & Careers",
  "administration-hr": "Administration & HR",
  "job-automotive-engineering-operations": "Automotive Engineering & Operations",
  "finance-accounting": "Finance & Accounting",
  "job-healthcare-medical-services": "Healthcare & Medical Services",
  "job-hospitality-restaurant-culinary": "Hospitality & Restaurant Culinary",
  "job-real-estate-construction": "Real Estate & Construction",
  "hospitality-retail-store-operations": "Retail & Store Operations",
  "automotive-engineering-operations": "Automotive Engineering & Operations",
  "healthcare-medical-services": "Healthcare & Medical Services",
  "hospitality-restaurant-culinary": "Hospitality & Restaurant Culinary",
  "real-estate-construction": "Real Estate & Construction",
  // Products
  "all-products": "Products & Merchandise",
  "electronics-and-gadgets": "Electronics & Gadgets",
  "automobiles-cars-and-electric-vehicles": "Automobiles, Cars & Electric Vehicles",
  "building-materials-and-construction-hardware": "Building Materials & Construction",
  "books-and-study-materials": "Books & Study Materials",
  "fashion-accessories-and-footwear": "Fashion Accessories & Apparel",
  "packaged-foods-and-gourmet-groceries": "Bakery & Gourmet Foods",
  "event-decor-and-celebration-supplies": "Event Supplies & Decor",
  "kitchenware-and-appliances": "Kitchenware & Appliances",
  "baby-care": "Baby Care",
  "dairy-products": "Dairy Products",
  "fruits-and-vegetables": "Fruits & Vegetables",
  "meat-fish-poultry": "Meat, Fish & Poultry",
  "chicken-meat-fish": "Chicken, Meat & Fish",
  "bakery-biscuits": "Bakery & Biscuits",
  "bath-body": "Bath & Body",
  "beauty-cosmetics": "Beauty & Cosmetics",
  "chips-namkeen": "Chips & Namkeen",
  "atta-rice-dal": "Atta, Rice & Dal",
  "automotive-spare-parts-accessories": "Automotive Spare Parts & Accessories",
  // Businesses
  "all-businesses": "Local Businesses & Stores",
  "automotive": "Automotive",
  "transport": "Transport",
  "real-estate": "Real Estate",
  "construction": "Construction",
  "hospitality": "Hospitality",
  "events": "Events",
  "financial-services": "Financial Services",
  "education-and-coaching": "Education & Coaching",
  "fitness-and-sports": "Fitness & Sports",
  "food-dining-and-cafes": "Food, Dining & Cafes",
  "healthcare-and-medical": "Healthcare & Medical",
  "home-services-and-maintenance": "Home Services & Maintenance",
  "hospitality-and-events": "Hospitality & Events",
  "it-and-digital-agencies": "IT & Digital Agencies",
  "professional-and-financial-services": "Financial Services",
  "real-estate-and-construction": "Real Estate & Construction",
  "retail-and-shopping": "Retail & Shopping",
  "salons-and-personal-care": "Salons & Personal Care",
};

const VERTICAL_EXACT_SLUGS: Record<string, string> = {
  // Property
  property: "property",
  properties: "property",
  "all-properties": "property",
  "commercial-properties": "property",
  "residential-real-estate": "property",
  "industrial-warehousing-estates": "property",
  "plots-development-lands": "property",
  "multi-storey-apartments-flats": "property",
  "luxury-penthouses-sky-villas": "property",
  "gated-community-independent-villas": "property",
  "studio-apartments-builder-floors": "property",
  "grade-a-corporate-office-spaces": "property",
  "high-street-retail-showrooms-shops": "property",
  "co-working-shared-office-desks": "property",
  "mall-retail-outlets-food-court-units": "property",
  "residential-freehold-plots": "property",
  "commercial-highway-frontage-plots": "property",
  "agricultural-farmhouse-land": "property",
  "logistics-warehouses-cold-storages": "property",
  "factory-sheds-industrial-plots": "property",
  // Vehicle
  vehicle: "vehicle",
  vehicles: "vehicle",
  "all-vehicles": "vehicle",
  "commercial-transport-vehicles": "vehicle",
  "commercial-and-transport-vehicles": "vehicle",
  "luxury-exotic-automobiles": "vehicle",
  "luxury-and-exotic-automobiles": "vehicle",
  "passenger-cars-suvs": "vehicle",
  "passenger-cars-and-suvs": "vehicle",
  "two-wheelers-motorcycles": "vehicle",
  "two-wheelers-and-motorcycles": "vehicle",
  "commuter-and-economy-bikes": "vehicle",
  "commuter-economy-bikes": "vehicle",
  "compact-sedans-premium-saloons": "vehicle",
  "sports-utility-vehicles-suv": "vehicle",
  "hatchbacks-city-commuters": "vehicle",
  "electric-hybrid-passenger-vehicles-ev": "vehicle",
  "light-commercial-trucks-pickups": "vehicle",
  "heavy-haulage-cargo-lorries": "vehicle",
  "mini-passenger-vans-ambulances": "vehicle",
  "intercity-travel-buses-coaches": "vehicle",
  "high-performance-sports-bikes": "vehicle",
  "cruisers-adventure-tourers": "vehicle",
  "electric-scooters-smart-mopeds": "vehicle",
  "supercars-grand-tourers": "vehicle",
  "vintage-classic-collectibles": "vehicle",
  // Events
  event: "event",
  "all-events": "event",
  "corporate-industry-events": "event",
  "corporate-and-industry-events": "event",
  "live-entertainment-cultural-shows": "event",
  "live-entertainment-and-cultural-shows": "event",
  "sports-fitness-tournaments": "event",
  "sports-and-fitness-tournaments": "event",
  "weddings-social-galas": "event",
  "weddings-and-social-galas": "event",
  "annual-business-summits-conferences": "event",
  "technical-workshops-hackathons": "event",
  "product-launches-trade-expos": "event",
  "executive-networking-dinners": "event",
  "destination-royal-weddings": "event",
  "engagement-sangeet-ceremonies": "event",
  "anniversary-birthday-celebrations": "event",
  "music-concerts-live-band-gigs": "event",
  "stand-up-comedy-theatrical-plays": "event",
  "art-exhibitions-literature-fests": "event",
  "corporate-cricket-tournaments": "event",
  "city-marathons-cyclothons": "event",
  // Financial
  financial: "financial",
  "all-financial-services": "financial",
  "auditing-chartered-accountancy": "financial",
  "auditing-and-chartered-accountancy": "financial",
  "commercial-business-loans": "financial",
  "commercial-and-business-loans": "financial",
  "insurance-risk-management": "financial",
  "taxation-corporate-compliance": "financial",
  "taxation-and-corporate-compliance": "financial",
  "wealth-management-investment-advisory": "financial",
  "wealth-management-and-investment-advisory": "financial",
  // Dishes
  dish: "dish",
  dishes: "dish",
  "all-dishes": "dish",
  "bakery-desserts-and-confectionery": "dish",
  "bakery-desserts-confectionery": "dish",
  "beverages-brews-and-mocktails": "dish",
  "beverages-brews-mocktails": "dish",
  "main-course-curries-and-breads": "dish",
  "main-course-curries-breads": "dish",
  "starters-and-appetizers": "dish",
  "starters-appetizers": "dish",
  // Rooms
  room: "room",
  rooms: "room",
  "all-rooms": "room",
  "budget-and-dormitory-stays": "room",
  "budget-dormitory-stays": "room",
  "hotel-guest-rooms": "room",
  "luxury-suites-and-penthouses": "room",
  "luxury-suites-penthouses": "room",
  "resort-cottages-and-heritage-chalets": "room",
  "resort-cottages-heritage-chalets": "room",
  "backpacker-mixed-bunk-dorms": "room",
  // Places to Visit
  places: "places",
  place: "places",
  "all-places-to-visit": "places",
  "parks-and-gardens": "places",
  "museums-and-galleries": "places",
  "beaches-and-waterfalls": "places",
};

const VERTICAL_SLUG_PREFIXES: Array<[string, string]> = [
  ["property-residential-real-estate", "property"],
  ["property-commercial-properties", "property"],
  ["property-plots-development-lands", "property"],
  ["property-industrial-warehousing-estates", "property"],
  ["all-properties", "property"],
  ["vehicle-", "vehicle"],
  ["all-vehicles", "vehicle"],
  ["event-corporate-industry-events", "event"],
  ["event-weddings-social-galas", "event"],
  ["event-live-entertainment-cultural-shows", "event"],
  ["event-sports-fitness-tournaments", "event"],
  ["all-events", "event"],
  ["finance-commercial-business-loans", "financial"],
  ["finance-taxation-corporate-compliance", "financial"],
  ["finance-wealth-management-investment-advisory", "financial"],
  ["finance-insurance-risk-management", "financial"],
  ["finance-auditing-chartered-accountancy", "financial"],
  ["all-financial-services", "financial"],
  ["dish-", "dish"],
  ["all-dishes", "dish"],
  ["room-", "room"],
  ["all-rooms", "room"],
  ["places-", "places"],
  ["all-places-to-visit", "places"],
  ["tourist-attractions", "places"],
  ["historical-places", "places"],
  ["religious-places", "places"],
  ["parks", "places"],
  ["museums", "places"],
  ["beaches", "places"],
  ["waterfalls", "places"],
  ["adventure-destinations", "places"],
  ["wildlife-sanctuaries", "places"],
  ["heritage-sites", "places"],
];

const EXCLUDED_COLLISION_SLUGS = new Set([
  "vehicle-maintenance-and-mobility-services",
  "places-to-visit",
]);

/**
 * Infers the canonical Listing Type ("property", "vehicle", "event", "financial", "dish", "room", "places")
 * from a category slug (with or without "-in-<city>" suffix), or returns null if not a dedicated vertical slug.
 */
export function inferListingTypeFromCategorySlug(slug?: string | null): string | null {
  if (!slug) return null;
  const trimmed = slug.trim().toLowerCase();
  if (!trimmed) return null;
  const inIndex = trimmed.lastIndexOf("-in-");
  const base = inIndex !== -1 ? trimmed.substring(0, inIndex) : trimmed;

  if (EXCLUDED_COLLISION_SLUGS.has(base) || base.startsWith("finance-accounting")) {
    return null;
  }

  if (VERTICAL_EXACT_SLUGS[base]) {
    return VERTICAL_EXACT_SLUGS[base];
  }

  for (const [prefix, vertical] of VERTICAL_SLUG_PREFIXES) {
    if (base === prefix || base.startsWith(`${prefix}-`) || (prefix.endsWith("-") && base.startsWith(prefix))) {
      return vertical;
    }
  }

  return null;
}

/**
 * Returns true if the given category slug (with or without "-in-<city>" suffix)
 * belongs to the Property vertical.
 */
export function isPropertyCategorySlug(slug?: string | null): boolean {
  return inferListingTypeFromCategorySlug(slug) === "property";
}

/**
 * Returns true if the given category slug (with or without "-in-<city>" suffix)
 * belongs to the Vehicle vertical (excluding service categories like vehicle-maintenance-and-mobility-services).
 */
export function isVehicleCategorySlug(slug?: string | null): boolean {
  return inferListingTypeFromCategorySlug(slug) === "vehicle";
}

/**
 * Format any category slug into a clean, human-readable display title.
 * E.g. "property-commercial-properties" -> "Commercial Properties"
 * E.g. "academic-tutors-and-education-specialists" -> "Academic, Tutors & Education Specialists"
 */
export function formatCategorySlug(slug?: string | null): string {
  if (!slug) return "";
  const trimmed = slug.trim().toLowerCase();
  if (KNOWN_CATEGORY_SLUG_LABELS[trimmed]) {
    return KNOWN_CATEGORY_SLUG_LABELS[trimmed];
  }
  // Strip known vertical prefixes (e.g. property-, vehicle-, event-, job-, dish-, room-, etc.)
  const stripped = trimmed.replace(/^(property|vehicle|event|job|service|product|business|dish|room)-/, "");
  if (KNOWN_CATEGORY_SLUG_LABELS[stripped]) {
    return KNOWN_CATEGORY_SLUG_LABELS[stripped];
  }
  // Title-case words and convert "and" to "&"
  return stripped
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
    .replace(/\bAnd\b/g, "&");
}

/**
 * Parse structured discovery / listing slug
 * Example: "doctors-and-healthcare-in-varanasi" -> { categorySlug: "doctors-and-healthcare", categoryName: "Doctors & Healthcare Specialists", locationSlug: "varanasi", city: "Varanasi" }
 */
export function parseDiscoverySeoSlug(slug: string | undefined | null) {
  if (!slug) return { categorySlug: "", categoryName: "", locationSlug: "", city: "" };
  const raw = String(slug).trim();

  let categorySlug = raw;
  let locationSlug = "";

  const inIndex = raw.lastIndexOf("-in-");
  if (inIndex !== -1) {
    categorySlug = raw.substring(0, inIndex);
    locationSlug = raw.substring(inIndex + 4);
  } else if (raw.startsWith("in-")) {
    categorySlug = "";
    locationSlug = raw.substring(3);
  }

  if (categorySlug.startsWith("all-")) {
    categorySlug = "";
  }

  if (locationSlug && KNOWN_COUNTRIES.has(locationSlug.toLowerCase())) {
    locationSlug = "";
  }

  const city = locationSlug
    ? locationSlug
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ")
    : "";

  const categoryName = categorySlug ? formatCategorySlug(categorySlug) : "";

  return { categorySlug, categoryName, locationSlug, city: extractCleanCity(city) || city };
}
