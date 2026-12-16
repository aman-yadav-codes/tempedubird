"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useUserCountry } from "@/hooks/use-user-country";
import { formatCategorySlug, slugify } from "@/lib/utils/seo-slug";

interface SeoCategoryLink {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  category_type: string;
}

interface SeoLocationLink {
  id: number;
  name: string;
  slug: string;
  type: string;
  parent_id?: number | null;
}

interface SeoTextContentData {
  id: number;
  page_url: string;
  normalized_url: string;
  heading?: string | null;
  content: string;
}

interface SeoDiscoveryLinksProps {
  activeType?: string;
  categoryId?: number;
  categorySlug?: string;
  categoryName?: string;
  subcategoryId?: number;
  subcategorySlug?: string;
  subcategoryName?: string;
  city?: string;
  locality?: string;
  countryCode?: string;
  businessDetailMode?: boolean;
}

const VERTICAL_LABELS: Record<string, { title: string; plural: string; prefix: string; query?: string }> = {
  all: { title: "Local Businesses", plural: "businesses & listings", prefix: "/businesses" },
  business: { title: "Businesses", plural: "businesses", prefix: "/businesses" },
  product: { title: "Products", plural: "products", prefix: "/products" },
  service: { title: "Services", plural: "services", prefix: "/services" },
  professional: { title: "Professionals", plural: "professionals", prefix: "/professionals" },
  course: { title: "Courses", plural: "courses", prefix: "/courses" },
  academic: { title: "Courses", plural: "courses", prefix: "/courses" },
  job: { title: "Jobs", plural: "jobs", prefix: "/jobs" },
  property: { title: "Properties", plural: "properties", prefix: "/properties" },
  vehicle: { title: "Cars & Vehicles", plural: "cars & vehicles", prefix: "/vehicles" },
  event: { title: "Events", plural: "events", prefix: "/events" },
  dish: { title: "Dishes", plural: "dishes", prefix: "/dishes" },
  room: { title: "Rooms & Stays", plural: "rooms & stays", prefix: "/rooms" },
  financial: { title: "Financial Services", plural: "financial services", prefix: "/financial" },
  finance: { title: "Financial Services", plural: "financial services", prefix: "/financial" },
  places: { title: "Places to Visit", plural: "places to visit", prefix: "/places" },
  place: { title: "Places to Visit", plural: "places to visit", prefix: "/places" },
};

function getVerticalMeta(rawType?: string) {
  const key = (rawType || "all").toLowerCase().trim();
  return VERTICAL_LABELS[key] || VERTICAL_LABELS.business;
}

function buildSeoDiscoveryHref({
  type,
  categorySlug,
  locationSlug,
}: {
  type?: string;
  categorySlug?: string;
  locationSlug?: string;
}): string {
  const meta = getVerticalMeta(type);
  const cat = (categorySlug || "").trim().toLowerCase();
  const loc = (locationSlug || "").trim().toLowerCase();

  if (cat && loc) {
    return `${meta.prefix}/${cat}-in-${loc}`;
  }
  if (cat) {
    return `${meta.prefix}/${cat}`;
  }
  if (loc) {
    return `${meta.prefix}-in-${loc}`;
  }
  if (meta.prefix === "/financial") return "/financial/all-financial-services";
  if (meta.prefix === "/places") return "/places/all-places-to-visit";
  return meta.prefix;
}

export function SeoDiscoveryLinks({
  activeType = "all",
  categoryId,
  categorySlug = "",
  categoryName = "",
  subcategoryId,
  subcategorySlug = "",
  subcategoryName = "",
  city = "",
  locality = "",
  countryCode,
  businessDetailMode = false,
}: SeoDiscoveryLinksProps) {
  const pathname = usePathname();
  const { country } = useUserCountry();
  const effectiveCountryCode = (countryCode || country.code || "IN").toUpperCase();
  const effectiveCountryName =
    effectiveCountryCode === country.code ? country.name : effectiveCountryCode === "US" ? "United States" : effectiveCountryCode === "ZA" ? "South Africa" : "India";

  const [categories, setCategories] = useState<SeoCategoryLink[]>([]);
  const [subcategories, setSubcategories] = useState<SeoCategoryLink[]>([]);
  const [locations, setLocations] = useState<SeoLocationLink[]>([]);
  const [areas, setAreas] = useState<SeoLocationLink[]>([]);
  const [resolvedCategoryName, setResolvedCategoryName] = useState<string>("");
  const [textContent, setTextContent] = useState<SeoTextContentData | null>(null);
  const [inactiveUrls, setInactiveUrls] = useState<Set<string>>(new Set());
  const [showAllAreas, setShowAllAreas] = useState(false);

  const effectiveCatSlug = businessDetailMode
    ? (categorySlug || subcategorySlug || "").trim().toLowerCase()
    : (subcategorySlug || categorySlug || "").trim().toLowerCase();

  useEffect(() => {
    let mounted = true;
    const runFetch = () => {
      const params = new URLSearchParams();
      params.set("type", activeType || "all");
      if (categoryId && categoryId > 0) params.set("categoryId", String(categoryId));
      if (categorySlug) params.set("category", categorySlug);
      if (subcategoryId && subcategoryId > 0) params.set("subcategoryId", String(subcategoryId));
      if (subcategorySlug) params.set("subcategory", subcategorySlug);
      params.set("country", effectiveCountryCode);
      if (city) params.set("city", city);
      if (locality) params.set("locality", locality);
      const currentUrl =
        typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : pathname || "";
      if (currentUrl) params.set("pageUrl", currentUrl);

      fetch(`/api/public/seo-links?${params.toString()}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!mounted || !data?.success) return;
          setCategories(Array.isArray(data.categories) ? data.categories : []);
          setSubcategories(Array.isArray(data.subcategories) ? data.subcategories : []);
          setLocations(Array.isArray(data.locations) ? data.locations : []);
          setAreas(Array.isArray(data.areas) ? data.areas : []);
          setResolvedCategoryName(data.activeCategory?.name || "");
          setTextContent(data.textContent || null);
          setInactiveUrls(
            new Set(
              Array.isArray(data.inactiveUrls)
                ? data.inactiveUrls.map((u: string) => String(u).toLowerCase())
                : []
            )
          );
        })
        .catch(() => {
          // Silent fail: do not interrupt main listing rendering
        });
    };

    // Micro-delay ensures replaceState URL sync has settled when filters change
    const timer = setTimeout(runFetch, 20);
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [activeType, categoryId, categorySlug, subcategoryId, subcategorySlug, effectiveCountryCode, city, locality, pathname]);

  const verticalMeta = useMemo(() => getVerticalMeta(activeType), [activeType]);
  const activeCitySlug = useMemo(() => (city ? slugify(city) : ""), [city]);
  const activeLocalitySlug = useMemo(() => (locality ? slugify(locality) : ""), [locality]);

  const displayCategoryTitle = useMemo(() => {
    if (businessDetailMode) {
      if (categoryName) return categoryName;
      if (subcategoryName) return subcategoryName;
      if (resolvedCategoryName) return resolvedCategoryName;
      if (effectiveCatSlug) return formatCategorySlug(effectiveCatSlug);
      return "";
    }
    if (subcategoryName) return subcategoryName;
    if (categoryName) return categoryName;
    if (resolvedCategoryName) return resolvedCategoryName;
    if (effectiveCatSlug) return formatCategorySlug(effectiveCatSlug);
    return "";
  }, [businessDetailMode, subcategoryName, categoryName, resolvedCategoryName, effectiveCatSlug]);

  const visibleLocations = useMemo(
    () => (showAllAreas ? [...locations, ...areas] : locations),
    [locations, areas, showAllAreas]
  );

  const catLocItems = useMemo(
    () =>
      visibleLocations
        .map((loc) => ({
          loc,
          href: buildSeoDiscoveryHref({
            type: activeType,
            categorySlug: effectiveCatSlug,
            locationSlug: loc.slug,
          }),
        }))
        .filter((x) => !inactiveUrls.has(x.href.toLowerCase())),
    [visibleLocations, activeType, effectiveCatSlug, inactiveUrls]
  );

  const nearbyLocationDisplay = useMemo(() => {
    if (locality && city && locality.toLowerCase() !== city.toLowerCase()) {
      return `${locality}, ${city}`;
    }
    return city || locality || areas[0]?.name || locations[0]?.name || "";
  }, [locality, city, areas, locations]);

  const nearbyLocationSlug = useMemo(() => {
    return activeCitySlug || activeLocalitySlug || areas[0]?.slug || locations[0]?.slug || "";
  }, [activeCitySlug, activeLocalitySlug, areas, locations]);

  const categoryItems = useMemo(() => {
    if (businessDetailMode) {
      const sourceCats = subcategories.length > 0 ? subcategories : categories;
      const items: Array<{ key: string; label: string; href: string }> = [];
      const seenHrefs = new Set<string>();

      const pushUnique = (key: string, label: string, href: string) => {
        const lower = href.toLowerCase();
        if (inactiveUrls.has(lower) || seenHrefs.has(lower)) return;
        seenHrefs.add(lower);
        items.push({ key, label, href });
      };

      for (const cat of sourceCats) {
        const targetLocSlug = activeCitySlug || activeLocalitySlug || locations[0]?.slug || "";
        const targetLocName = city || locality || locations[0]?.name || "";
        const href = buildSeoDiscoveryHref({
          type: activeType === "all" ? cat.category_type : activeType,
          categorySlug: cat.slug,
          locationSlug: targetLocSlug,
        });
        pushUnique(
          `subcat-city-${cat.id}-${cat.slug}`,
          targetLocName ? `${cat.name} in ${targetLocName}` : `Explore ${cat.name}`,
          href
        );
      }

      if (areas.length > 0 && (subcategorySlug || categorySlug)) {
        const activeTargetSlug = (subcategorySlug || categorySlug).trim().toLowerCase();
        const activeTargetName = subcategoryName || categoryName || displayCategoryTitle;
        for (const area of areas.slice(0, 12)) {
          const href = buildSeoDiscoveryHref({
            type: activeType,
            categorySlug: activeTargetSlug,
            locationSlug: area.slug,
          });
          pushUnique(
            `subcat-area-${area.id}-${area.slug}`,
            activeTargetName ? `${activeTargetName} in ${area.name}` : `Explore ${area.name}`,
            href
          );
        }
      }

      return items;
    }

    return categories
      .map((cat) => ({
        key: `cat-${cat.id}-${cat.slug}`,
        label: `Explore ${cat.name}`,
        href: buildSeoDiscoveryHref({
          type: activeType === "all" ? cat.category_type : activeType,
          categorySlug: cat.slug,
          locationSlug: activeCitySlug,
        }),
      }))
      .filter((x) => !inactiveUrls.has(x.href.toLowerCase()));
  }, [
    businessDetailMode,
    subcategories,
    categories,
    areas,
    locations,
    activeType,
    activeCitySlug,
    activeLocalitySlug,
    city,
    locality,
    subcategorySlug,
    categorySlug,
    subcategoryName,
    categoryName,
    displayCategoryTitle,
    inactiveUrls,
  ]);

  const verticalLocItems = useMemo(
    () =>
      visibleLocations
        .map((loc) => ({
          loc,
          href: buildSeoDiscoveryHref({
            type: activeType,
            locationSlug: loc.slug,
          }),
        }))
        .filter((x) => !inactiveUrls.has(x.href.toLowerCase())),
    [visibleLocations, activeType, inactiveUrls]
  );

  const topLocItems = useMemo(
    () =>
      visibleLocations
        .map((loc) => ({
          loc,
          href: buildSeoDiscoveryHref({
            type: activeType === "all" ? "business" : activeType,
            locationSlug: loc.slug,
          }),
        }))
        .filter((x) => !inactiveUrls.has(x.href.toLowerCase())),
    [visibleLocations, activeType, inactiveUrls]
  );

  if (catLocItems.length === 0 && categoryItems.length === 0 && topLocItems.length === 0 && !textContent) {
    return null;
  }

  return (
    <section
      aria-label="Explore Active Categories and Locations"
      className="w-full bg-slate-50/50 text-slate-900 border-t border-slate-200/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-8">
        {/* Section 1: Explore current category (or active vertical) across all active locations */}
        {catLocItems.length > 0 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                Explore {displayCategoryTitle || verticalMeta.title} by location
              </h2>
              <p className="text-xs text-slate-500">
                Browse selected places across {effectiveCountryName}.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {catLocItems.map(({ loc, href }) => (
                <Link
                  key={`cat-loc-${loc.id}-${loc.slug}`}
                  href={href}
                  className="flex items-center justify-between gap-3 px-5 py-3 rounded-full border border-slate-200 bg-white hover:bg-blue-50/40 hover:border-blue-400/70 shadow-2xs text-xs sm:text-[13px] font-medium text-slate-700 hover:text-slate-900 transition-all group"
                >
                  <span className="line-clamp-2 leading-snug">
                    Top {displayCategoryTitle || verticalMeta.title} in {loc.name}
                  </span>
                  <ArrowRight className="size-3.5 text-amber-500 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Section 2: All SEO-Active Categories */}
        {categoryItems.length > 0 && (
          <div className="space-y-4 pt-8 border-t border-slate-200/80">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                {displayCategoryTitle ? "Explore top related categories" : `Explore active ${verticalMeta.plural} categories`}
              </h2>
              <p className="text-xs text-slate-500">
                {businessDetailMode && (nearbyLocationDisplay || nearbyLocationSlug)
                  ? `Discover related subcategories in ${nearbyLocationDisplay || city} and nearby areas.`
                  : `Discover more ${verticalMeta.plural} across ${effectiveCountryName}.`}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {categoryItems.map(({ key, label, href }) => (
                <Link
                  key={key}
                  href={href}
                  className="flex items-center justify-between gap-3 px-5 py-3 rounded-full border border-slate-200 bg-white hover:bg-blue-50/40 hover:border-blue-400/70 shadow-2xs text-xs sm:text-[13px] font-medium text-slate-700 hover:text-slate-900 transition-all group"
                >
                  <span className="line-clamp-2 leading-snug">
                    {label}
                  </span>
                  <ArrowRight className="size-3.5 text-amber-500 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Section 3: Broad Vertical across all active locations (shown when filtering inside a category on explore) */}
        {!businessDetailMode && displayCategoryTitle && verticalLocItems.length > 0 && (
          <div className="space-y-4 pt-8 border-t border-slate-200/80">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                Explore {verticalMeta.plural} by location
              </h2>
              <p className="text-xs text-slate-500">
                Browse {verticalMeta.plural} in selected places across {effectiveCountryName}.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {verticalLocItems.map(({ loc, href }) => (
                <Link
                  key={`vert-loc-${loc.id}-${loc.slug}`}
                  href={href}
                  className="flex items-center justify-between gap-3 px-5 py-3 rounded-full border border-slate-200 bg-white hover:bg-blue-50/40 hover:border-blue-400/70 shadow-2xs text-xs sm:text-[13px] font-medium text-slate-700 hover:text-slate-900 transition-all group"
                >
                  <span className="line-clamp-2 leading-snug">
                    {verticalMeta.title} in {loc.name}
                  </span>
                  <ArrowRight className="size-3.5 text-amber-500 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Section 4: All Active Locations in Country */}
        {topLocItems.length > 0 && (
          <div className="space-y-4 pt-8 border-t border-slate-200/80">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                Explore top locations in {effectiveCountryName}
              </h2>
              <p className="text-xs text-slate-500">
                Browse businesses, products, services, property, events and vehicles in selected places.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {topLocItems.map(({ loc, href }) => (
                <Link
                  key={`all-loc-${loc.id}-${loc.slug}`}
                  href={href}
                  className="flex items-center justify-between gap-3 px-5 py-3 rounded-full border border-slate-200 bg-white hover:bg-blue-50/40 hover:border-blue-400/70 shadow-2xs text-xs sm:text-[13px] font-medium text-slate-700 hover:text-slate-900 transition-all group"
                >
                  <span className="line-clamp-2 leading-snug">
                    Explore {loc.name}
                  </span>
                  <ArrowRight className="size-3.5 text-amber-500 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              ))}
            </div>

            {areas.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAllAreas((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 transition-colors cursor-pointer"
                >
                  <span>{showAllAreas ? "Show fewer locations" : `View all locations (${locations.length + areas.length})`}</span>
                  <ArrowRight className="size-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Section 5: Custom Page URL Text Content from Platform Admin -> SEO & Marketing -> Text Content */}
        {textContent && (
          <div className="pt-8 border-t border-slate-200/80 space-y-3">
            {textContent.heading && (
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                {textContent.heading}
              </h2>
            )}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {textContent.content}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
