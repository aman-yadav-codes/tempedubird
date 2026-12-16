import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { CATALOG_AVAILABLE_COUNTRIES } from "@/lib/config/country-config";
import { slugify } from "@/lib/utils/seo-slug";
import { findSeoTextContentForUrl, getInactiveSeoUrls } from "@/lib/db/ensure-seo-text-content";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";
import { getBusinessSeoPreferenceMap } from "@/lib/db/business-seo-preferences";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function normalizeListingType(raw?: string | null): string {
  const t = (raw || "all").toLowerCase().trim();
  if (t === "businesses") return "business";
  if (t === "services") return "service";
  if (t === "products" || t === "shopping") return "product";
  if (t === "professionals") return "professional";
  if (t === "courses" || t === "academic") return "course";
  if (t === "jobs") return "job";
  if (t === "properties") return "property";
  if (t === "vehicles") return "vehicle";
  if (t === "events") return "event";
  if (t === "dishes") return "dish";
  if (t === "rooms") return "room";
  if (t === "finance" || t === "financials") return "financial";
  if (t === "place" || t === "places-to-visit") return "places";
  return t || "all";
}

function getCategoryTypeClause(normType: string): string | null {
  switch (normType) {
    case "business":
      return `category_type IN ('business', 'businesses')`;
    case "service":
      return `category_type IN ('service', 'services')`;
    case "product":
      return `category_type IN ('product', 'products')`;
    case "professional":
      return `category_type IN ('professional', 'professionals')`;
    case "course":
      return `category_type IN ('academic', 'course', 'courses')`;
    case "job":
      return `category_type IN ('job', 'jobs')`;
    case "property":
      return `category_type IN ('property', 'properties')`;
    case "vehicle":
      return `category_type IN ('vehicle', 'vehicles')`;
    case "event":
      return `category_type IN ('event', 'events')`;
    case "dish":
      return `category_type IN ('dish', 'dishes')`;
    case "room":
      return `category_type IN ('room', 'rooms')`;
    case "financial":
      return `category_type IN ('finance', 'financial')`;
    case "places":
      return `(category_type IN ('places', 'place') OR parent_id = 9652 OR business_category_id = 9652)`;
    default:
      return null;
  }
}

function getCountryAliases(countryCode: string): string[] {
  const upper = (countryCode || "IN").trim().toUpperCase();
  const meta = CATALOG_AVAILABLE_COUNTRIES.find((c) => c.code.toUpperCase() === upper);
  const aliases = new Set<string>([upper.toLowerCase()]);
  if (meta?.name) {
    aliases.add(meta.name.toLowerCase());
    aliases.add(slugify(meta.name));
  }
  if (upper === "US") {
    aliases.add("usa");
    aliases.add("united states of america");
    aliases.add("america");
  }
  if (upper === "GB") {
    aliases.add("uk");
    aliases.add("united kingdom");
    aliases.add("great britain");
  }
  if (upper === "AE") {
    aliases.add("uae");
  }
  if (upper === "ZA") {
    aliases.add("rsa");
  }
  return Array.from(aliases).filter(Boolean);
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const normType = normalizeListingType(searchParams.get("type"));
    const categorySlug = (searchParams.get("category") || "").trim().toLowerCase();
    const subcategorySlug = (searchParams.get("subcategory") || "").trim().toLowerCase();
    const rawCatIdParam = Number(searchParams.get("categoryId") || searchParams.get("category_id") || 0);
    const rawSubcatIdParam = Number(searchParams.get("subcategoryId") || searchParams.get("subcategory_id") || 0);
    const countryCode = (searchParams.get("country") || "IN").trim().toUpperCase();
    const activeCity = (searchParams.get("city") || "").trim();
    const activeLocality = (searchParams.get("locality") || "").trim();
    const pageUrl = (searchParams.get("pageUrl") || "").trim();
    const rawBizId = searchParams.get("businessId") || searchParams.get("business_id");
    const rawInstId = searchParams.get("institutionId") || searchParams.get("institution_id");
    const explicitBusinessId = rawBizId && /^\d+$/.test(rawBizId) ? Number(rawBizId) : null;
    const explicitInstitutionId = rawInstId && /^\d+$/.test(rawInstId) ? Number(rawInstId) : null;

    const scope = await resolveBusinessScopeContext(db, {
      explicitBusinessId,
      explicitInstitutionId,
    });
    const isScopedBusiness = Boolean(scope.isBusinessMode && scope.businessId);

    const [catPrefMap, locPrefMap] = isScopedBusiness
      ? await Promise.all([
          getBusinessSeoPreferenceMap(scope.scopeIds, scope.businessId, "category"),
          getBusinessSeoPreferenceMap(scope.scopeIds, scope.businessId, "location"),
        ])
      : [new Map<number, boolean>(), new Map<number, boolean>()];

    const seoCatCondition = [
      "COALESCE(is_deleted, FALSE) = FALSE",
      "COALESCE(is_active, TRUE) = TRUE",
      ...(isScopedBusiness ? [] : ["COALESCE(is_seo_active, TRUE) = TRUE"]),
      "NULLIF(TRIM(slug), '') IS NOT NULL",
    ];

    const runWithSeoColumnFallback = async <T = unknown>(sqlFn: (withSeoFlag: boolean) => Promise<T>): Promise<T> => {
      try {
        return await sqlFn(true);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("is_seo_active")) {
          await db.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS is_seo_active BOOLEAN DEFAULT TRUE`).catch(() => {});
          await db.query(`ALTER TABLE locations ADD COLUMN IF NOT EXISTS is_seo_active BOOLEAN DEFAULT TRUE`).catch(() => {});
          return await sqlFn(false);
        }
        throw err;
      }
    };

    // 1. Resolve current active category / subcategory & all active categories
    const categoryPayload = await runWithSeoColumnFallback(async (withSeoFlag) => {
      const catFilters = withSeoFlag
        ? [...seoCatCondition]
        : seoCatCondition.filter((c) => !c.includes("is_seo_active"));

      const typeClause = getCategoryTypeClause(normType);

      let activeCategory: {
        id: number;
        name: string;
        slug: string;
        parent_id: number | null;
        category_type: string;
      } | null = null;
      let mainCategory: {
        id: number;
        name: string;
        slug: string;
        parent_id: number | null;
        category_type: string;
      } | null = null;

      if (rawCatIdParam > 0) {
        const mainByIdRes = await db.query(
          `SELECT id, name, slug, parent_id, category_type
           FROM categories
           WHERE ${catFilters.join(" AND ")} AND id = $1
           LIMIT 1`,
          [rawCatIdParam]
        );
        if (mainByIdRes.rows[0]) {
          mainCategory = mainByIdRes.rows[0];
        }
      }

      const lookupSlug = subcategorySlug || categorySlug;
      if (rawSubcatIdParam > 0) {
        const subByIdRes = await db.query(
          `SELECT id, name, slug, parent_id, category_type
           FROM categories
           WHERE ${catFilters.join(" AND ")} AND id = $1
           LIMIT 1`,
          [rawSubcatIdParam]
        );
        if (subByIdRes.rows[0]) {
          activeCategory = subByIdRes.rows[0];
        }
      }
      if (!activeCategory && lookupSlug) {
        const lookupSql = `
          SELECT id, name, slug, parent_id, category_type
          FROM categories
          WHERE ${catFilters.join(" AND ")}
            AND LOWER(slug) = $1
          ORDER BY CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END, id ASC
          LIMIT 1
        `;
        const lookupRes = await db.query(lookupSql, [lookupSlug]);
        if (lookupRes.rows[0]) {
          activeCategory = lookupRes.rows[0];
        }
      }
      if (!activeCategory && mainCategory) {
        activeCategory = mainCategory;
      }
      if (!mainCategory && categorySlug) {
        const mainBySlugRes = await db.query(
          `SELECT id, name, slug, parent_id, category_type
           FROM categories
           WHERE ${catFilters.join(" AND ")} AND LOWER(slug) = $1
           ORDER BY CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END, id ASC
           LIMIT 1`,
          [categorySlug]
        );
        if (mainBySlugRes.rows[0]) {
          mainCategory = mainBySlugRes.rows[0];
        }
      }

      // Root categories for active vertical (or all verticals)
      const rootConds = [...catFilters];
      if (typeClause) {
        rootConds.push(typeClause);
        if (normType === "places") {
          rootConds.push(`(parent_id = 9652 OR parent_id IS NULL)`);
        } else {
          rootConds.push(`parent_id IS NULL`);
        }
      } else {
        rootConds.push(`(parent_id IS NULL OR (category_type = 'places' AND parent_id = 9652))`);
      }

      const rootRes = await db.query(`
        SELECT id, name, slug, parent_id, category_type, COALESCE(is_seo_active, TRUE) AS is_seo_active
        FROM categories
        WHERE ${rootConds.join(" AND ")}
        ORDER BY name ASC
      `);

      let relatedSubcategories: Array<{
        id: number;
        name: string;
        slug: string;
        parent_id: number | null;
        category_type: string;
        is_seo_active?: boolean;
      }> = [];

      const targetSubParentId =
        mainCategory?.id && !mainCategory.parent_id
          ? mainCategory.id
          : activeCategory
          ? activeCategory.parent_id && activeCategory.parent_id !== 9652
            ? activeCategory.parent_id
            : activeCategory.id
          : null;

      if (targetSubParentId) {
        const subConds = [...catFilters, `parent_id = $1`];
        const subRes = await db.query(
          `SELECT id, name, slug, parent_id, category_type, COALESCE(is_seo_active, TRUE) AS is_seo_active
           FROM categories
           WHERE ${subConds.join(" AND ")}
           ORDER BY
             CASE
               WHEN $2 > 0 AND id = $2 THEN 0
               WHEN $3 <> '' AND LOWER(slug) = $3 THEN 1
               ELSE 2
             END ASC,
             name ASC
           LIMIT 40`,
          [targetSubParentId, rawSubcatIdParam || 0, subcategorySlug || ""]
        );
        relatedSubcategories = subRes.rows;
      }

      const seenSlugs = new Set<string>();
      const mergedCategories: Array<{
        id: number;
        name: string;
        slug: string;
        parent_id: number | null;
        category_type: string;
      }> = [];
      const cleanSubcategories: Array<{
        id: number;
        name: string;
        slug: string;
        parent_id: number | null;
        category_type: string;
      }> = [];

      const isAllowedByBizPref = (item: { id: number; is_seo_active?: boolean }) => {
        if (!isScopedBusiness) return true;
        return catPrefMap.has(Number(item.id))
          ? catPrefMap.get(Number(item.id))!
          : item.is_seo_active !== false;
      };

      for (const item of relatedSubcategories) {
        if (!isAllowedByBizPref(item as { id: number; is_seo_active?: boolean })) continue;
        cleanSubcategories.push(item);
      }

      for (const item of [...relatedSubcategories, ...rootRes.rows]) {
        if (!isAllowedByBizPref(item as { id: number; is_seo_active?: boolean })) continue;
        const slugKey = String(item.slug || "").trim().toLowerCase();
        if (!slugKey || seenSlugs.has(slugKey)) continue;
        seenSlugs.add(slugKey);
        mergedCategories.push(item);
      }

      return {
        activeCategory:
          activeCategory && isAllowedByBizPref(activeCategory as { id: number; is_seo_active?: boolean })
            ? activeCategory
            : null,
        categories: mergedCategories,
        subcategories: cleanSubcategories,
      };
    });

    // 2. Resolve SEO-active locations for the selected country
    const locationPayload = await runWithSeoColumnFallback(async (withSeoFlag) => {
      const locSeoClause =
        withSeoFlag && !isScopedBusiness ? `AND COALESCE(is_seo_active, TRUE) = TRUE` : "";
      const locBaseWhere = `COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_active, TRUE) = TRUE ${locSeoClause}`;

      const aliases = getCountryAliases(countryCode);
      // Do not exclude country root when country.is_seo_active is false; child states/cities still have their own SEO flags
      const countryMatchRes = await db.query(
        `SELECT id, name, slug
         FROM locations
         WHERE COALESCE(is_deleted, FALSE) = FALSE
           AND COALESCE(is_active, TRUE) = TRUE
           AND type = 'country'
           AND (LOWER(name) = ANY($1::text[]) OR LOWER(slug) = ANY($1::text[]))
         ORDER BY id ASC
         LIMIT 1`,
        [aliases]
      );

      let rows: Array<{
        id: number;
        name: string;
        slug: string;
        type: string;
        parent_id: number | null;
        is_seo_active?: boolean;
      }> = [];

      const activeCitySlug = activeCity ? slugify(activeCity) : "";
      const activeLocalitySlug = activeLocality ? slugify(activeLocality) : "";

      if (countryMatchRes.rows.length > 0 || countryCode) {
        const [bizCitiesRes, cityRowsRes, stateRowsRes, areaRowsRes] = await Promise.all([
          db.query<{ city: string | null }>(
            `SELECT DISTINCT LOWER(TRIM(city)) AS city
             FROM (
               SELECT city, country_code FROM business_profiles WHERE COALESCE(is_active, TRUE) = TRUE
               UNION ALL
               SELECT city, country_code FROM platform_branches WHERE COALESCE(status, 'active') = 'active'
             ) t
             WHERE UPPER(COALESCE(country_code, 'IN')) = $1
               AND NULLIF(TRIM(city), '') IS NOT NULL
             LIMIT 40`,
            [countryCode]
          ),
          db.query(
            `SELECT id, name, slug, type, parent_id, COALESCE(is_seo_active, TRUE) AS is_seo_active
             FROM locations
             WHERE ${locBaseWhere}
               AND UPPER(COALESCE(country_code, '')) = $1
               AND type = 'city'
             ORDER BY
               CASE WHEN $2 <> '' AND (LOWER(slug) = $2 OR LOWER(name) = LOWER($3)) THEN 0 ELSE 1 END ASC,
               CASE WHEN LOWER(name) = ANY($4::text[]) THEN 0 ELSE 1 END ASC,
               name ASC
             LIMIT 40`,
            [countryCode, activeCitySlug, activeCity, ["varanasi", "lucknow", "delhi", "new delhi", "mumbai", "bengaluru", "bangalore", "hyderabad", "pune", "chennai", "kolkata", "ahmedabad", "jaipur", "surat", "kanpur", "prayagraj", "noida", "gurugram"]]
          ),
          db.query(
            `SELECT id, name, slug, type, parent_id, COALESCE(is_seo_active, TRUE) AS is_seo_active
             FROM locations
             WHERE ${locBaseWhere}
               AND UPPER(COALESCE(country_code, '')) = $1
               AND type = 'state'
             ORDER BY name ASC
             LIMIT 36`,
            [countryCode]
          ),
          db.query(
            `SELECT l.id, l.name, l.slug, l.type, l.parent_id, COALESCE(l.is_seo_active, TRUE) AS is_seo_active
             FROM locations l
             LEFT JOIN locations p ON p.id = l.parent_id
             WHERE ${locBaseWhere.replace(/\b(is_deleted|is_active|is_seo_active)\b/g, "l.$1")}
               AND UPPER(COALESCE(l.country_code, '')) = $1
               AND l.type IN ('area', 'neighborhood')
               AND (
                 ($2 <> '' AND (LOWER(COALESCE(p.slug, '')) = $2 OR LOWER(COALESCE(p.name, '')) = LOWER($3)))
                 OR ($4 <> '' AND (LOWER(l.slug) = $4 OR LOWER(l.name) = LOWER($5)))
               )
             ORDER BY
               CASE WHEN $4 <> '' AND LOWER(l.slug) = $4 THEN 0 ELSE 1 END ASC,
               CASE WHEN l.type = 'area' THEN 0 ELSE 1 END ASC,
               l.name ASC
             LIMIT 30`,
            [countryCode, activeCitySlug, activeCity, activeLocalitySlug, activeLocality]
          ),
        ]);

        const activeCityNames = new Set(bizCitiesRes.rows.map((r) => String(r.city || "").toLowerCase()).filter(Boolean));
        const prioritizedCities = [...cityRowsRes.rows].sort((a, b) => {
          const aExact = activeCitySlug && a.slug?.toLowerCase() === activeCitySlug ? 0 : 1;
          const bExact = activeCitySlug && b.slug?.toLowerCase() === activeCitySlug ? 0 : 1;
          if (aExact !== bExact) return aExact - bExact;
          const aHasBiz = activeCityNames.has(String(a.name || "").toLowerCase()) ? 0 : 1;
          const bHasBiz = activeCityNames.has(String(b.name || "").toLowerCase()) ? 0 : 1;
          if (aHasBiz !== bHasBiz) return aHasBiz - bHasBiz;
          return String(a.name || "").localeCompare(String(b.name || ""));
        });

        rows = [...prioritizedCities, ...stateRowsRes.rows, ...areaRowsRes.rows];
      }

      if (rows.length === 0) {
        // Fallback: check business_profiles/branches if locations table has no entries for countryCode
        const bizCitiesRes = await db.query(
          `SELECT DISTINCT TRIM(city) AS city, TRIM(state) AS state
           FROM (
             SELECT city, state, country_code FROM business_profiles WHERE COALESCE(is_active, TRUE) = TRUE
             UNION ALL
             SELECT pb.city, pb.state, pb.country_code FROM platform_branches pb WHERE COALESCE(pb.status, 'active') = 'active'
           ) t
           WHERE UPPER(COALESCE(country_code, 'IN')) = $1
             AND (NULLIF(TRIM(city), '') IS NOT NULL OR NULLIF(TRIM(state), '') IS NOT NULL)
           ORDER BY city ASC NULLS LAST
           LIMIT 50`,
          [countryCode]
        );

        let fakeId = -1;
        const seenFallback = new Set<string>();
        for (const r of bizCitiesRes.rows) {
          if (r.city) {
            const cSlug = slugify(r.city);
            if (cSlug && !seenFallback.has(cSlug)) {
              seenFallback.add(cSlug);
              rows.push({ id: fakeId--, name: r.city, slug: cSlug, type: "city", parent_id: null });
            }
          }
          if (r.state) {
            const sSlug = slugify(r.state);
            if (sSlug && !seenFallback.has(sSlug)) {
              seenFallback.add(sSlug);
              rows.push({ id: fakeId--, name: r.state, slug: sSlug, type: "state", parent_id: null });
            }
          }
        }
      }

      const citiesAndStates: Array<{ id: number; name: string; slug: string; type: string }> = [];
      const areas: Array<{ id: number; name: string; slug: string; type: string; parent_id: number | null }> = [];
      const seenLocSlugs = new Set<string>();

      const activeCityRow = activeCitySlug
        ? rows.find((r) => r.type === "city" && (r.slug === activeCitySlug || slugify(r.name) === activeCitySlug))
        : null;

      for (const r of rows) {
        if (isScopedBusiness && r.id > 0) {
          const locAllowed = locPrefMap.has(Number(r.id))
            ? locPrefMap.get(Number(r.id))!
            : r.is_seo_active !== false;
          if (!locAllowed) continue;
        }
        const cleanSlug = (r.slug || slugify(r.name) || "").trim().toLowerCase();
        if (!cleanSlug || seenLocSlugs.has(cleanSlug)) continue;
        seenLocSlugs.add(cleanSlug);

        if (r.type === "area" || r.type === "neighborhood") {
          areas.push({
            id: r.id,
            name: r.name,
            slug: cleanSlug,
            type: r.type,
            parent_id: r.parent_id,
          });
        } else {
          citiesAndStates.push({
            id: r.id,
            name: r.name,
            slug: cleanSlug,
            type: r.type,
          });
        }
      }

      // Put city's own active areas first if a city filter is active
      if (activeCityRow) {
        areas.sort((a, b) => {
          const aMatch = a.parent_id === activeCityRow.id ? 0 : 1;
          const bMatch = b.parent_id === activeCityRow.id ? 0 : 1;
          if (aMatch !== bMatch) return aMatch - bMatch;
          return a.name.localeCompare(b.name);
        });
      }

      return {
        locations: citiesAndStates.slice(0, 36),
        areas: areas.slice(0, 24),
      };
    });

    const [textContent, inactiveUrls] = await Promise.all([
      pageUrl
        ? findSeoTextContentForUrl(pageUrl, isScopedBusiness ? scope.scopeIds : null).catch(() => null)
        : Promise.resolve(null),
      getInactiveSeoUrls(isScopedBusiness ? scope.businessId : null).catch(() => [] as string[]),
    ]);

    return NextResponse.json(
      {
        success: true,
        type: normType,
        country: countryCode,
        activeCategory: categoryPayload.activeCategory,
        categories: categoryPayload.categories,
        subcategories: categoryPayload.subcategories,
        locations: locationPayload.locations,
        areas: locationPayload.areas,
        textContent,
        inactiveUrls,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (err: unknown) {
    console.error("[public seo-links GET] error:", err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to load SEO links" },
      { status: 500 }
    );
  }
}
