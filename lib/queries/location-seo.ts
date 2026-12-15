import { cache } from "react";
import { db } from "@/lib/db/db";
import { ensureLocationHierarchySchema, toLocationSlug } from "@/lib/db/ensure-location-hierarchy";
import { getSeoDefaultsByBusinessId } from "@/lib/db/seo-defaults";

export interface ResolvedLocationNode {
  id: number;
  name: string;
  slug: string;
  type: string;
  parent_id: number | null;
  country_code: string | null;
  country: string | null;
  state: string | null;
  county: string | null;
  city: string | null;
  neighborhood: string | null;
  postal_code: string | null;
  latitude: string | null;
  longitude: string | null;
  description: string | null;
  is_active: boolean;
  is_seo_active: boolean;
  seo_title: string | null;
  seo_description: string | null;
  seo_keywords: string | null;
  canonical_url: string | null;
}

export interface LocationSeoResolution {
  found: boolean;
  seoEnabled: boolean;
  isPostalPage?: boolean;
  location: ResolvedLocationNode | null;
  postalCode?: any;
  breadcrumbs: Array<{ name: string; slug: string; url: string; type: string }>;
  children: ResolvedLocationNode[];
  postalCodes: any[];
  businesses: any[];
  categories: any[];
  seoDefaults: any;
}

export const resolveLocationSeoPath = cache(async (rawSegments: string[]): Promise<LocationSeoResolution> => {
  await ensureLocationHierarchySchema();
  const segments = rawSegments.map((s) => toLocationSlug(decodeURIComponent(s || ""))).filter(Boolean);

  if (segments.length === 0) {
    return { found: false, seoEnabled: false, location: null, breadcrumbs: [], children: [], postalCodes: [], businesses: [], categories: [], seoDefaults: null };
  }

  // Only match root segment if it's an actual country record in `locations`
  const rootRes = await db.query<ResolvedLocationNode>(
    `SELECT id, name, slug, type, parent_id, country_code, country, state, county, city,
            COALESCE(neighborhood, area) AS neighborhood, COALESCE(postal_code, pincode) AS postal_code,
            latitude, longitude, description, is_active, COALESCE(is_seo_active, TRUE) AS is_seo_active,
            seo_title, seo_description, seo_keywords, canonical_url
     FROM locations
     WHERE is_deleted = FALSE
       AND type = 'country'
       AND (LOWER(slug) = $1 OR ($1 = 'us' AND LOWER(country_code) = 'us') OR ($1 = 'in' AND LOWER(country_code) = 'in'))
     LIMIT 1`,
    [segments[0]]
  );

  if (rootRes.rows.length === 0) {
    return { found: false, seoEnabled: false, location: null, breadcrumbs: [], children: [], postalCodes: [], businesses: [], categories: [], seoDefaults: null };
  }

  let current = rootRes.rows[0];
  const breadcrumbs: Array<{ name: string; slug: string; url: string; type: string }> = [
    { name: current.name, slug: current.slug, url: `/${current.slug}/`, type: current.type },
  ];

  // Handle /{country}/postal-code/{code}
  if (segments.length === 3 && segments[1] === "postal-code") {
    const code = rawSegments[2]?.trim() || "";
    const pcRes = await db.query(
      `SELECT * FROM postal_codes WHERE country_code = $1 AND code = $2 LIMIT 1`,
      [current.country_code || (current.slug === "india" ? "IN" : "US"), code]
    );
    if (pcRes.rows.length === 0) {
      return { found: false, seoEnabled: false, location: current, breadcrumbs, children: [], postalCodes: [], businesses: [], categories: [], seoDefaults: null };
    }
    const pc = pcRes.rows[0];
    const seoEnabled = Boolean(pc.is_active && pc.is_seo_active);
    if (!seoEnabled) {
      return { found: true, seoEnabled: false, isPostalPage: true, location: current, postalCode: pc, breadcrumbs, children: [], postalCodes: [pc], businesses: [], categories: [], seoDefaults: null };
    }
    const [mappedLocs, bizRes, catRes, seoDefaults] = await Promise.all([
      db.query<ResolvedLocationNode>(
        `SELECT l.id, l.name, l.slug, l.type, l.parent_id, l.country_code, l.country, l.state, l.county, l.city,
                COALESCE(l.neighborhood, l.area) AS neighborhood, COALESCE(l.postal_code, l.pincode) AS postal_code,
                l.latitude, l.longitude, l.description, l.is_active, COALESCE(l.is_seo_active, TRUE) AS is_seo_active,
                l.seo_title, l.seo_description, l.seo_keywords, l.canonical_url
         FROM location_postal_mappings lpm
         JOIN locations l ON l.id = lpm.location_id AND l.is_deleted = FALSE
         WHERE lpm.postal_code_id = $1
         ORDER BY l.name ASC LIMIT 24`,
        [pc.id]
      ),
      db.query(
        `SELECT bp.id, bp.name, bp.slug, bp.city, bp.state, bp.address, bp.postal_code, bp.logo_url, bp.business_type
         FROM business_profiles bp
         WHERE bp.is_active = TRUE
           AND (bp.postal_code = $1 OR ($2 <> '' AND bp.city ILIKE $2))
         ORDER BY bp.is_featured DESC, bp.id DESC LIMIT 12`,
        [pc.code, pc.primary_city || ""]
      ),
      db.query(
        `SELECT id, name, slug, category_type FROM categories
         WHERE parent_id IS NULL AND is_active = TRUE AND COALESCE(is_seo_active, TRUE) = TRUE
         ORDER BY name ASC LIMIT 12`
      ),
      getSeoDefaultsByBusinessId(null).catch(() => null),
    ]);

    return {
      found: true,
      seoEnabled: true,
      isPostalPage: true,
      location: current,
      postalCode: pc,
      breadcrumbs: [
        ...breadcrumbs,
        { name: `${pc.code_type?.toUpperCase() || "POSTAL"} ${pc.code}`, slug: pc.code, url: `/${current.slug}/postal-code/${pc.code}/`, type: "postal_code" },
      ],
      children: mappedLocs.rows,
      postalCodes: [pc],
      businesses: bizRes.rows,
      categories: catRes.rows,
      seoDefaults,
    };
  }

  let builtUrl = `/${current.slug}`;
  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    // 1. Try direct child first
    let nextRes = await db.query<ResolvedLocationNode>(
      `SELECT id, name, slug, type, parent_id, country_code, country, state, county, city,
              COALESCE(neighborhood, area) AS neighborhood, COALESCE(postal_code, pincode) AS postal_code,
              latitude, longitude, description, is_active, COALESCE(is_seo_active, TRUE) AS is_seo_active,
              seo_title, seo_description, seo_keywords, canonical_url
       FROM locations
       WHERE parent_id = $1 AND LOWER(slug) = $2 AND is_deleted = FALSE
       LIMIT 1`,
      [current.id, seg]
    );

    // 2. If not direct child (e.g. /usa/california/los-angeles skips Los Angeles County), check grandchild under intermediate county
    if (nextRes.rows.length === 0) {
      nextRes = await db.query<ResolvedLocationNode>(
        `SELECT child.id, child.name, child.slug, child.type, child.parent_id, child.country_code, child.country, child.state, child.county, child.city,
                COALESCE(child.neighborhood, child.area) AS neighborhood, COALESCE(child.postal_code, child.pincode) AS postal_code,
                child.latitude, child.longitude, child.description, child.is_active, COALESCE(child.is_seo_active, TRUE) AS is_seo_active,
                child.seo_title, child.seo_description, child.seo_keywords, child.canonical_url
         FROM locations mid
         JOIN locations child ON child.parent_id = mid.id AND child.is_deleted = FALSE
         WHERE mid.parent_id = $1 AND mid.type = 'county' AND mid.is_deleted = FALSE
           AND LOWER(child.slug) = $2
         ORDER BY COALESCE(child.population, 0) DESC
         LIMIT 1`,
        [current.id, seg]
      );
    }

    if (nextRes.rows.length === 0) {
      return { found: false, seoEnabled: false, location: null, breadcrumbs: [], children: [], postalCodes: [], businesses: [], categories: [], seoDefaults: null };
    }

    current = nextRes.rows[0];
    builtUrl += `/${current.slug}`;
    breadcrumbs.push({
      name: current.name,
      slug: current.slug,
      url: `${builtUrl}/`,
      type: current.type,
    });
  }

  // Strictly honor SEO Active & Active flags on target location
  const seoEnabled = Boolean(current.is_active && current.is_seo_active);
  if (!seoEnabled) {
    return {
      found: true,
      seoEnabled: false,
      location: current,
      breadcrumbs,
      children: [],
      postalCodes: [],
      businesses: [],
      categories: [],
      seoDefaults: null,
    };
  }

  const [childRes, postalRes, bizRes, catRes, seoDefaults] = await Promise.all([
    db.query<ResolvedLocationNode>(
      `SELECT id, name, slug, type, parent_id, country_code, country, state, county, city,
              COALESCE(neighborhood, area) AS neighborhood, COALESCE(postal_code, pincode) AS postal_code,
              latitude, longitude, description, is_active, COALESCE(is_seo_active, TRUE) AS is_seo_active,
              seo_title, seo_description, seo_keywords, canonical_url
       FROM locations
       WHERE parent_id = $1 AND is_deleted = FALSE AND is_active = TRUE AND COALESCE(is_seo_active, TRUE) = TRUE
       ORDER BY COALESCE(population, 0) DESC, name ASC
       LIMIT 60`,
      [current.id]
    ),
    db.query(
      `SELECT pc.*
       FROM location_postal_mappings lpm
       JOIN postal_codes pc ON pc.id = lpm.postal_code_id
       WHERE lpm.location_id = $1 AND pc.is_active = TRUE AND COALESCE(pc.is_seo_active, TRUE) = TRUE
       ORDER BY pc.code ASC
       LIMIT 48`,
      [current.id]
    ),
    db.query(
      `SELECT bp.id, bp.name, bp.slug, bp.city, bp.state, bp.address, bp.logo_url, bp.business_type,
              c.name AS category_name
       FROM business_profiles bp
       LEFT JOIN categories c ON c.id = bp.category_id
       WHERE bp.is_active = TRUE
         AND (
           ($1 = 'country' AND (UPPER(COALESCE(bp.country_code, '')) = UPPER(COALESCE($2, '')) OR bp.city ILIKE '%' || $3 || '%'))
           OR ($1 = 'state' AND bp.state ILIKE $3)
           OR ($1 IN ('city', 'town', 'county') AND (bp.city ILIKE $3 OR bp.address ILIKE '%' || $3 || '%'))
           OR ($1 IN ('neighborhood', 'area') AND (bp.address ILIKE '%' || $3 || '%' OR ($4 <> '' AND bp.city ILIKE $4)))
         )
       ORDER BY bp.is_featured DESC, bp.id DESC
       LIMIT 12`,
      [current.type, current.country_code || "", current.name, current.city || ""]
    ),
    db.query(
      `SELECT id, name, slug, category_type FROM categories
       WHERE parent_id IS NULL AND is_active = TRUE AND COALESCE(is_seo_active, TRUE) = TRUE
       ORDER BY name ASC LIMIT 12`
    ),
    getSeoDefaultsByBusinessId(null).catch(() => null),
  ]);

  return {
    found: true,
    seoEnabled: true,
    location: current,
    breadcrumbs,
    children: childRes.rows,
    postalCodes: postalRes.rows,
    businesses: bizRes.rows,
    categories: catRes.rows,
    seoDefaults,
  };
});
