import { db } from "@/lib/db/db";
import { resolveCategoryForBusinessType } from "@/lib/auth/business-type-matcher";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";

export type NearbyBusinessItem = {
  id: number;
  entity_type: "business" | "institute";
  name: string;
  slug: string | null;
  category_name: string | null;
  category_slug: string | null;
  subcategory_name: string | null;
  subcategory_slug: string | null;
  business_type: string | null;
  city: string | null;
  locality: string | null;
  state: string | null;
  country_code: string | null;
  address: string | null;
  logo_url: string | null;
  banner_url: string | null;
  is_verified: boolean;
  is_featured: boolean;
  established_year: number | null;
  rating: number | null;
  review_count: number;
  same_subcategory: boolean;
  same_city: boolean;
  distance_km: number | null;
  storefront_url: string;
};

type SourceBusinessRef = {
  id?: number | string | null;
  institution_profile_id?: number | string | null;
  category_id?: number | string | null;
  subcategory_id?: number | string | null;
  institution_type_id?: number | string | null;
  business_type?: string | null;
  city?: string | null;
  locality?: string | null;
  state?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
};

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Fetches nearby active businesses & institutions in the same subcategory or category,
 * ranked by proximity (same city/locality/coordinates) and category precision.
 */
export async function fetchNearbySimilarBusinesses(
  source: SourceBusinessRef,
  limit = 8,
): Promise<NearbyBusinessItem[]> {
  try {
    const bizId = Number(source.id) > 0 ? Number(source.id) : -1;
    const instId = Number(source.institution_profile_id) > 0 ? Number(source.institution_profile_id) : -1;
    let catId = Number(source.category_id) > 0 ? Number(source.category_id) : 0;
    const subcatId = Number(source.subcategory_id) > 0 ? Number(source.subcategory_id) : 0;
    const instTypeId = Number(source.institution_type_id) > 0 ? Number(source.institution_type_id) : 0;
    const bizTypeText = (source.business_type || "").trim();

    // Resolve category_id fallback when business_profiles.category_id is empty but institution_type_id exists
    if (!catId && instTypeId > 0) {
      const [typesRes, rootCatsRes] = await Promise.all([
        db.query<{ id: number; name: string; slug: string }>(
          `SELECT id, name, slug FROM institution_types WHERE COALESCE(is_deleted, false) = false`,
        ),
        db.query<{ id: number; name: string; slug: string }>(
          `SELECT id, name, slug
           FROM categories
           WHERE parent_id IS NULL AND category_type = 'business'
             AND COALESCE(is_deleted, false) = false AND COALESCE(is_active, true) = true`,
        ),
      ]);
      const types = typesRes.rows.map((t) => ({ id: Number(t.id), name: t.name, slug: t.slug }));
      const targetType = types.find((t) => t.id === instTypeId);
      const matched = resolveCategoryForBusinessType(
        targetType,
        rootCatsRes.rows.map((c) => ({ id: Number(c.id), name: c.name, slug: c.slug })),
        types,
      );
      if (matched) catId = matched.id;
    }

    if (!catId && !subcatId && !instTypeId && !bizTypeText) {
      return [];
    }

    const srcCity = (source.city || "").trim();
    const srcLocality = (source.locality || "").trim();
    const srcState = (source.state || "").trim();
    const srcLat = toFiniteNumber(source.latitude);
    const srcLng = toFiniteNumber(source.longitude);

    const [bizRes, instRes] = await Promise.all([
      db.query(
        `SELECT
           bp.id,
           'business'::text AS entity_type,
           bp.name,
           bp.slug,
           c.name AS category_name,
           c.slug AS category_slug,
           sc.name AS subcategory_name,
           sc.slug AS subcategory_slug,
           bp.business_type,
           bp.category_id,
           bp.subcategory_id,
           bp.city,
           bp.locality,
           bp.state,
           COALESCE(bp.country_code, 'IN') AS country_code,
           bp.address,
           bp.latitude,
           bp.longitude,
           bp.logo_url,
           bp.banner_url,
           COALESCE(bp.is_verified, FALSE) AS is_verified,
           COALESCE(bp.is_featured, FALSE) AS is_featured,
           bp.established_year,
           COALESCE(rev.avg_rating, 0)::float AS rating,
           COALESCE(rev.review_count, 0)::int AS review_count
         FROM business_profiles bp
         LEFT JOIN categories c ON c.id = bp.category_id
         LEFT JOIN categories sc ON sc.id = bp.subcategory_id
         LEFT JOIN (
           SELECT business_id, AVG(rating)::numeric(3,1) AS avg_rating, COUNT(*)::int AS review_count
           FROM platform_reviews
           WHERE status IN ('approved', 'active') OR status IS NULL
           GROUP BY business_id
         ) rev ON rev.business_id = bp.id
         WHERE COALESCE(bp.is_active, TRUE) = TRUE
           AND bp.id <> $1
           AND ($2 <= 0 OR COALESCE(bp.institution_profile_id, -1) <> $2)
           AND (
             ($3 > 0 AND (bp.subcategory_id = $3 OR $3 = ANY(COALESCE(bp.subcategory_ids, '{}'))))
             OR ($4 > 0 AND (bp.category_id = $4 OR $4 = ANY(COALESCE(bp.category_ids, '{}'))))
             OR ($5 <> '' AND LOWER(COALESCE(bp.business_type, '')) = LOWER($5))
           )
         ORDER BY
           CASE
             WHEN $6 <> '' AND LOWER(COALESCE(bp.locality, '')) = LOWER($6) THEN 0
             WHEN $7 <> '' AND LOWER(COALESCE(bp.city, '')) = LOWER($7) THEN 1
             WHEN $8 <> '' AND LOWER(COALESCE(bp.state, '')) = LOWER($8) THEN 2
             ELSE 3
           END ASC,
           CASE WHEN $3 > 0 AND (bp.subcategory_id = $3 OR $3 = ANY(COALESCE(bp.subcategory_ids, '{}'))) THEN 0 ELSE 1 END ASC,
           COALESCE(bp.is_verified, FALSE) DESC,
           COALESCE(bp.is_featured, FALSE) DESC,
           bp.id DESC
         LIMIT 24`,
        [bizId, instId, subcatId, catId, bizTypeText, srcLocality, srcCity, srcState],
      ),
      instTypeId > 0 || bizTypeText
        ? db.query(
            `SELECT
               ip.id,
               'institute'::text AS entity_type,
               ip.name,
               ip.slug,
               it.name AS category_name,
               it.slug AS category_slug,
               ist.name AS subcategory_name,
               ist.slug AS subcategory_slug,
               it.name AS business_type,
               ip.institution_type_id,
               l.city,
               COALESCE(l.area, l.name) AS locality,
               l.state,
               'IN'::text AS country_code,
               l.address,
               l.latitude,
               l.longitude,
               COALESCE(
                 NULLIF(TRIM(ip.logo_url), ''),
                 (SELECT m.url FROM institution_media m
                  WHERE m.institution_id = ip.id AND COALESCE(m.is_deleted, FALSE) = FALSE
                    AND LOWER(COALESCE(m.media_type, '')) = 'logo' AND m.url IS NOT NULL AND m.url <> ''
                  ORDER BY m.sort_order ASC, m.id ASC LIMIT 1)
               ) AS logo_url,
               (SELECT m.url FROM institution_media m
                WHERE m.institution_id = ip.id AND COALESCE(m.is_deleted, FALSE) = FALSE
                  AND LOWER(COALESCE(m.media_type, '')) IN ('banner', 'cover', 'photo', 'gallery') AND m.url IS NOT NULL AND m.url <> ''
                ORDER BY m.sort_order ASC, m.id ASC LIMIT 1) AS banner_url,
               TRUE AS is_verified,
               FALSE AS is_featured,
               ip.established_year,
               COALESCE(rev.avg_rating, 0)::float AS rating,
               COALESCE(rev.review_count, 0)::int AS review_count
             FROM institution_profiles ip
             LEFT JOIN institution_types it ON it.id = ip.institution_type_id
             LEFT JOIN institution_subtypes ist ON ist.id = ip.institution_subtype_id
             LEFT JOIN locations l ON l.id = ip.location_id
             LEFT JOIN (
               SELECT business_id, AVG(rating)::numeric(3,1) AS avg_rating, COUNT(*)::int AS review_count
               FROM platform_reviews
               WHERE status IN ('approved', 'active') OR status IS NULL
               GROUP BY business_id
             ) rev ON rev.business_id = ip.id
             WHERE COALESCE(ip.is_active, TRUE) = TRUE
               AND COALESCE(ip.is_deleted, FALSE) = FALSE
               AND ip.id <> $1
               AND ip.id <> $2
               AND NOT EXISTS (
                 SELECT 1 FROM business_profiles bp2
                 WHERE bp2.institution_profile_id = ip.id AND COALESCE(bp2.is_active, TRUE) = TRUE
               )
               AND (
                 ($3 > 0 AND ip.institution_type_id = $3)
                 OR ($4 <> '' AND LOWER(COALESCE(it.name, '')) = LOWER($4))
               )
             ORDER BY
               CASE
                 WHEN $5 <> '' AND LOWER(COALESCE(l.area, l.name, '')) = LOWER($5) THEN 0
                 WHEN $6 <> '' AND LOWER(COALESCE(l.city, '')) = LOWER($6) THEN 1
                 WHEN $7 <> '' AND LOWER(COALESCE(l.state, '')) = LOWER($7) THEN 2
                 ELSE 3
               END ASC,
               ip.id DESC
             LIMIT 12`,
            [instId, bizId, instTypeId, bizTypeText, srcLocality, srcCity, srcState],
          )
        : Promise.resolve({ rows: [] as any[] }),
    ]);

    const seenNames = new Set<string>();
    const combined: NearbyBusinessItem[] = [];

    for (const r of [...bizRes.rows, ...instRes.rows]) {
      const normName = String(r.name || "").trim().toLowerCase();
      if (!normName || seenNames.has(normName)) continue;
      seenNames.add(normName);

      const rowLat = toFiniteNumber(r.latitude);
      const rowLng = toFiniteNumber(r.longitude);
      const distanceKm =
        srcLat !== null && srcLng !== null && rowLat !== null && rowLng !== null
          ? Number(haversineKm(srcLat, srcLng, rowLat, rowLng).toFixed(1))
          : null;

      const sameSubcategory = Boolean(subcatId > 0 && Number(r.subcategory_id || 0) === subcatId);
      const sameCity = Boolean(srcCity && String(r.city || "").trim().toLowerCase() === srcCity.toLowerCase());

      const seoUrl = buildBusinessSeoUrl({
        id: r.id,
        name: r.name,
        slug: r.slug,
        category_name: r.category_name || r.business_type,
        category_slug: r.category_slug,
        subcategory_name: r.subcategory_name,
        subcategory_slug: r.subcategory_slug,
        locality: r.locality,
        city: r.city,
        state: r.state,
        country_code: r.country_code,
      });

      combined.push({
        id: Number(r.id),
        entity_type: r.entity_type === "institute" ? "institute" : "business",
        name: r.name,
        slug: r.slug || null,
        category_name: r.category_name || r.business_type || null,
        category_slug: r.category_slug || null,
        subcategory_name: r.subcategory_name || null,
        subcategory_slug: r.subcategory_slug || null,
        business_type: r.business_type || r.category_name || null,
        city: r.city || null,
        locality: r.locality || null,
        state: r.state || null,
        country_code: r.country_code || "IN",
        address: r.address || null,
        logo_url: r.logo_url || null,
        banner_url: r.banner_url || null,
        is_verified: Boolean(r.is_verified),
        is_featured: Boolean(r.is_featured),
        established_year: r.established_year ? Number(r.established_year) : null,
        rating: r.rating && Number(r.rating) > 0 ? Number(r.rating) : null,
        review_count: Number(r.review_count || 0),
        same_subcategory: sameSubcategory,
        same_city: sameCity,
        distance_km: distanceKm,
        storefront_url: seoUrl || `/business/${r.slug || r.id}`,
      });
    }

    combined.sort((a, b) => {
      if (a.same_city !== b.same_city) return a.same_city ? -1 : 1;
      if (a.distance_km !== null && b.distance_km !== null && a.distance_km !== b.distance_km) {
        return a.distance_km - b.distance_km;
      }
      if (a.same_subcategory !== b.same_subcategory) return a.same_subcategory ? -1 : 1;
      if (a.is_verified !== b.is_verified) return a.is_verified ? -1 : 1;
      return b.id - a.id;
    });

    return combined.slice(0, limit);
  } catch (err) {
    console.warn("fetchNearbySimilarBusinesses warning:", err);
    return [];
  }
}
