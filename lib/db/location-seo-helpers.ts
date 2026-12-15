import { db } from "@/lib/db/db";
import { toLocationSlug } from "@/lib/db/ensure-location-hierarchy";
import { getSeoDefaultsByBusinessId } from "@/lib/db/seo-defaults";

export interface HierarchyAncestors {
  country: string | null;
  country_code: string | null;
  state: string | null;
  county: string | null;
  city: string | null;
  neighborhood: string | null;
  slugChain: string[];
}

export async function resolveAncestorsForParent(
  parentId: number | null
): Promise<HierarchyAncestors> {
  const result: HierarchyAncestors = {
    country: null,
    country_code: null,
    state: null,
    county: null,
    city: null,
    neighborhood: null,
    slugChain: [],
  };

  if (!parentId) return result;

  const res = await db.query<{
    id: number;
    name: string;
    slug: string;
    type: string;
    country_code: string | null;
    country: string | null;
    depth: number;
  }>(
    `WITH RECURSIVE ancestors AS (
       SELECT id, name, slug, type, parent_id, country_code, country, 1 AS depth
       FROM locations
       WHERE id = $1 AND is_deleted = FALSE
       UNION ALL
       SELECT p.id, p.name, p.slug, p.type, p.parent_id, p.country_code, p.country, a.depth + 1
       FROM locations p
       JOIN ancestors a ON a.parent_id = p.id
       WHERE p.is_deleted = FALSE
     )
     SELECT id, name, slug, type, country_code, country, depth
     FROM ancestors
     ORDER BY depth DESC`,
    [parentId]
  );

  for (const row of res.rows) {
    result.slugChain.push(row.slug);
    const t = String(row.type || "").toLowerCase();
    if (t === "country") {
      result.country = row.name;
      result.country_code =
        row.country_code || (row.slug === "india" ? "IN" : row.slug === "usa" ? "US" : null);
    } else if (t === "state") {
      result.state = row.name;
      if (row.country_code && !result.country_code) result.country_code = row.country_code;
    } else if (t === "county") {
      result.county = row.name;
    } else if (t === "city" || t === "town") {
      result.city = row.name;
    } else if (t === "neighborhood" || t === "area") {
      result.neighborhood = row.name;
    }
    if (!result.country && row.country) result.country = row.country;
    if (!result.country_code && row.country_code) result.country_code = row.country_code;
  }

  return result;
}

export async function buildSeoDefaultsForLocation(params: {
  name: string;
  slug: string;
  type: string;
  parentId: number | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  seoKeywords?: string | null;
  canonicalUrl?: string | null;
  businessId?: number | null;
}) {
  const ancestors = await resolveAncestorsForParent(params.parentId);
  const seoDefaults = await getSeoDefaultsByBusinessId(params.businessId ?? null).catch(() => null);

  const countryLabel = params.country || ancestors.country || "";
  const stateLabel = params.state || ancestors.state || "";
  const cityLabel = params.city || ancestors.city || "";
  const parts = [params.name, cityLabel, stateLabel, countryLabel].filter(
    (v, i, arr) => Boolean(v) && arr.indexOf(v) === i
  );
  const placeSummary = parts.join(", ");

  const canonicalSegments = [...ancestors.slugChain, params.slug].filter(Boolean);
  const defaultCanonical = canonicalSegments.length > 0 ? `/${canonicalSegments.join("/")}/` : `/${params.slug}/`;

  const domainTag = seoDefaults?.google_business_profile_url ? "" : "";
  void domainTag;

  return {
    ancestors,
    seo_title:
      params.seoTitle?.trim() ||
      `Best Businesses, Services & Listings in ${placeSummary} | 143Panda`,
    seo_description:
      params.seoDescription?.trim() ||
      `Discover verified local businesses, products, services, professionals, and courses in ${placeSummary} on 143Panda.`,
    seo_keywords:
      params.seoKeywords?.trim() ||
      [
        params.name,
        `${params.name} businesses`,
        `${params.name} services`,
        stateLabel,
        countryLabel,
        "143Panda",
      ]
        .filter(Boolean)
        .join(", "),
    canonical_url: params.canonicalUrl?.trim() || defaultCanonical,
  };
}

export async function checkDuplicateLocation(params: {
  name: string;
  slug: string;
  parentId: number | null;
  excludeId?: number | null;
}) {
  const cleanName = params.name.trim();
  const cleanSlug = toLocationSlug(params.slug || cleanName);

  const res = await db.query<{ id: number; name: string; slug: string; type: string }>(
    `SELECT id, name, slug, type
     FROM locations
     WHERE is_deleted = FALSE
       AND (COALESCE(parent_id, 0) = COALESCE($1, 0))
       AND (LOWER(slug) = LOWER($2) OR LOWER(name) = LOWER($3))
       ${params.excludeId ? "AND id <> $4" : ""}
     LIMIT 1`,
    params.excludeId
      ? [params.parentId, cleanSlug, cleanName, params.excludeId]
      : [params.parentId, cleanSlug, cleanName]
  );

  return res.rows[0] || null;
}

export async function upsertPostalCodeAndLink(params: {
  code: string;
  countryCode: string;
  countryName: string;
  stateName?: string | null;
  countyOrDistrict?: string | null;
  primaryCity?: string | null;
  placeName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  description?: string | null;
  isActive?: boolean;
  isSeoActive?: boolean;
  seoTitle?: string | null;
  seoDescription?: string | null;
  seoKeywords?: string | null;
  canonicalUrl?: string | null;
  sourceName?: string | null;
  locationId?: number | null;
  relationshipType?: string;
}) {
  const cleanCode = String(params.code || "").trim();
  if (!cleanCode) return null;

  const cc = String(params.countryCode || (params.countryName?.toLowerCase().includes("india") ? "IN" : "US"))
    .trim()
    .toUpperCase()
    .slice(0, 8);
  const codeType = cc === "IN" ? "pin" : "zip";

  const pcRes = await db.query<{ id: number; code: string; code_type: string }>(
    `INSERT INTO postal_codes (
       code, code_type, country_code, country_name, state_name, county_or_district,
       primary_city, place_name, latitude, longitude, source_name, description,
       is_active, is_seo_active, seo_title, seo_description, seo_keywords, canonical_url, updated_at
     )
     VALUES (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, $10, $11, $12,
       $13, $14, $15, $16, $17, $18, NOW()
     )
     ON CONFLICT (country_code, code) DO UPDATE SET
       state_name = COALESCE(EXCLUDED.state_name, postal_codes.state_name),
       county_or_district = COALESCE(EXCLUDED.county_or_district, postal_codes.county_or_district),
       primary_city = COALESCE(EXCLUDED.primary_city, postal_codes.primary_city),
       place_name = COALESCE(EXCLUDED.place_name, postal_codes.place_name),
       latitude = COALESCE(EXCLUDED.latitude, postal_codes.latitude),
       longitude = COALESCE(EXCLUDED.longitude, postal_codes.longitude),
       updated_at = NOW()
     RETURNING id, code, code_type`,
    [
      cleanCode,
      codeType,
      cc,
      params.countryName || (cc === "IN" ? "India" : "USA"),
      params.stateName || null,
      params.countyOrDistrict || null,
      params.primaryCity || null,
      params.placeName || null,
      params.latitude ?? null,
      params.longitude ?? null,
      params.sourceName || "Admin / Official Dataset",
      params.description || null,
      params.isActive ?? true,
      params.isSeoActive ?? true,
      params.seoTitle || `${cleanCode} (${params.primaryCity || params.stateName || params.countryName}) Directory | 143Panda`,
      params.seoDescription || `Browse businesses, listings, and services covering ${codeType.toUpperCase()} code ${cleanCode}.`,
      params.seoKeywords || `${cleanCode}, ${params.primaryCity || ""}, ${params.stateName || ""}, ${params.countryName || ""}`,
      params.canonicalUrl || `/${cc === "IN" ? "india" : "usa"}/postal-code/${cleanCode}/`,
    ]
  );

  const postalId = pcRes.rows[0]?.id;
  if (postalId && params.locationId) {
    await db.query(
      `INSERT INTO location_postal_mappings (location_id, postal_code_id, is_primary, relationship_type)
       VALUES ($1, $2, TRUE, $3)
       ON CONFLICT (location_id, postal_code_id) DO NOTHING`,
      [params.locationId, postalId, params.relationshipType || "covers"]
    );
  }

  return pcRes.rows[0];
}
