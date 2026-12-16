import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { ensureAnalyticsSchema } from "@/lib/db/ensure-analytics-schema";
import { ensureSeoLinkStatesTable, ensureSeoTextContentTable, normalizeSeoPageUrl } from "@/lib/db/ensure-seo-text-content";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";
import { getBusinessSeoPreferenceMap } from "@/lib/db/business-seo-preferences";
import {
  normalizeCategoryType,
  resolveBusinessDisabledListingTypes,
} from "@/lib/tenancy/business-listing-types";
import {
  buildBusinessSeoUrl,
  buildCourseSeoUrl,
  buildJobSeoUrl,
  buildProductSeoUrl,
  buildProfessionalSeoUrl,
  buildServiceSeoUrl,
  slugify,
} from "@/lib/utils/seo-slug";

export const dynamic = "force-dynamic";

interface VerticalMeta {
  key: string;
  label: string;
  prefix: string;
  query?: string;
}

const VERTICAL_MAP: Record<string, VerticalMeta> = {
  business: { key: "business", label: "Businesses", prefix: "/businesses" },
  businesses: { key: "business", label: "Businesses", prefix: "/businesses" },
  product: { key: "product", label: "Products", prefix: "/products" },
  products: { key: "product", label: "Products", prefix: "/products" },
  service: { key: "service", label: "Services", prefix: "/services" },
  services: { key: "service", label: "Services", prefix: "/services" },
  professional: { key: "professional", label: "Professionals", prefix: "/professionals" },
  professionals: { key: "professional", label: "Professionals", prefix: "/professionals" },
  course: { key: "course", label: "Courses", prefix: "/courses" },
  courses: { key: "course", label: "Courses", prefix: "/courses" },
  academic: { key: "course", label: "Courses", prefix: "/courses" },
  job: { key: "job", label: "Jobs", prefix: "/jobs" },
  jobs: { key: "job", label: "Jobs", prefix: "/jobs" },
  property: { key: "property", label: "Property", prefix: "/properties" },
  properties: { key: "property", label: "Property", prefix: "/properties" },
  vehicle: { key: "vehicle", label: "Vehicle", prefix: "/vehicles" },
  vehicles: { key: "vehicle", label: "Vehicle", prefix: "/vehicles" },
  event: { key: "event", label: "Events", prefix: "/events" },
  events: { key: "event", label: "Events", prefix: "/events" },
  dish: { key: "dish", label: "Dishes", prefix: "/dishes" },
  dishes: { key: "dish", label: "Dishes", prefix: "/dishes" },
  room: { key: "room", label: "Rooms", prefix: "/rooms" },
  rooms: { key: "room", label: "Rooms", prefix: "/rooms" },
  finance: { key: "financial", label: "Finance", prefix: "/financial" },
  financial: { key: "financial", label: "Finance", prefix: "/financial" },
  places: { key: "places", label: "Places to Visit", prefix: "/places" },
  place: { key: "places", label: "Places to Visit", prefix: "/places" },
};

const CORE_VERTICAL_PAGES: Array<{ url: string; label: string; vertical: string; verticalLabel: string }> = [
  { url: "/businesses", label: "All Businesses", vertical: "business", verticalLabel: "Businesses" },
  { url: "/products", label: "All Products", vertical: "product", verticalLabel: "Products" },
  { url: "/services", label: "All Services", vertical: "service", verticalLabel: "Services" },
  { url: "/professionals", label: "All Professionals", vertical: "professional", verticalLabel: "Professionals" },
  { url: "/courses", label: "All Courses", vertical: "course", verticalLabel: "Courses" },
  { url: "/jobs", label: "All Jobs", vertical: "job", verticalLabel: "Jobs" },
  { url: "/properties", label: "All Properties", vertical: "property", verticalLabel: "Property" },
  { url: "/vehicles", label: "All Vehicles", vertical: "vehicle", verticalLabel: "Vehicle" },
  { url: "/events", label: "All Events", vertical: "event", verticalLabel: "Events" },
  { url: "/dishes", label: "All Dishes", vertical: "dish", verticalLabel: "Dishes" },
  { url: "/rooms", label: "All Rooms", vertical: "room", verticalLabel: "Rooms" },
  { url: "/financial/all-financial-services", label: "All Financial Services", vertical: "financial", verticalLabel: "Finance" },
  { url: "/places/all-places-to-visit", label: "All Places to Visit", vertical: "places", verticalLabel: "Places to Visit" },
];

function buildCanonicalSeoPath(meta: VerticalMeta, catSlug?: string, locSlug?: string): string {
  const c = (catSlug || "").trim().toLowerCase();
  const l = (locSlug || "").trim().toLowerCase();
  if (c && l) return `${meta.prefix}/${c}-in-${l}`;
  if (c) return `${meta.prefix}/${c}`;
  if (l) return `${meta.prefix}-in-${l}`;
  return meta.prefix;
}

export async function GET(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await Promise.all([
      ensureAnalyticsSchema(),
      ensureSeoTextContentTable(),
      ensureSeoLinkStatesTable(),
      db.query(`ALTER TABLE seo_meta_tags ADD COLUMN IF NOT EXISTS business_id INTEGER`).catch(() => {}),
    ]);
    const scope = await resolveBusinessScopeContext(db, { req });
    const isScopedBusiness = Boolean(scope.isBusinessMode && scope.businessId);
    const scopedBusinessId = isScopedBusiness ? scope.businessId! : null;

    const { searchParams } = new URL(req.url);
    const detailUrl = searchParams.get("detailUrl")?.trim() || "";

    // =========================================================
    // MODE 1: Detailed Analytics for a Specific Link / URL
    // =========================================================
    if (detailUrl) {
      const normalizedDetail = normalizeSeoPageUrl(detailUrl);
      const [pathOnly] = normalizedDetail.split("?");

      const scopeAnalyticsParams = isScopedBusiness ? [scope.scopeIds, String(scopedBusinessId)] : [];
      const scopeAnalyticsClause = isScopedBusiness
        ? ` AND (ae.institution_id = ANY($3::int[]) OR (ae.metadata->>'business_id') = $4)`
        : "";

      // Match events whose normalized path matches exact URL or starts with host + exact URL
      const targetUrlClause = `
        (
          LOWER(TRIM(COALESCE(ae.page_url, ''))) = $1
          OR LOWER(REGEXP_REPLACE(COALESCE(ae.page_url, ''), '^https?://[^/]+', '')) = $1
          OR ($2 <> '/explore' AND LOWER(REGEXP_REPLACE(SPLIT_PART(COALESCE(ae.page_url, ''), '?', 1), '^https?://[^/]+', '')) = $2)
        )${scopeAnalyticsClause}
      `;

      const detailParams = [normalizedDetail, pathOnly, ...scopeAnalyticsParams];

      const [totalsRes, buttonClicksRes, locationsRes, recentEventsRes] = await Promise.all([
        db.query(
          `SELECT
             COUNT(*) FILTER (WHERE ae.event_type = 'click')::INT AS clicks,
             COUNT(*) FILTER (WHERE ae.event_type = 'view')::INT AS views,
             COUNT(*) FILTER (WHERE ae.event_type = 'impression')::INT AS impressions,
             COUNT(*) FILTER (WHERE ae.event_type = 'search')::INT AS searches,
             COUNT(DISTINCT ae.anonymous_id)::INT AS unique_visitors
           FROM analytics_events ae
           WHERE ${targetUrlClause}`,
          detailParams
        ),
        db.query(
          `SELECT COALESCE(ae.button_name, 'General Click') AS button_name, COUNT(*)::INT AS count
           FROM analytics_events ae
           WHERE ae.event_type = 'click' AND ${targetUrlClause}
           GROUP BY COALESCE(ae.button_name, 'General Click')
           ORDER BY count DESC
           LIMIT 20`,
          detailParams
        ),
        db.query(
          `SELECT COALESCE(NULLIF(TRIM(ae.location), ''), 'Unknown') AS location, COUNT(*)::INT AS count
           FROM analytics_events ae
           WHERE ${targetUrlClause}
           GROUP BY COALESCE(NULLIF(TRIM(ae.location), ''), 'Unknown')
           ORDER BY count DESC
           LIMIT 15`,
          detailParams
        ),
        db.query(
          `SELECT ae.id, ae.event_type, ae.page_name, ae.page_url, ae.button_name, ae.keywords, ae.location, ae.anonymous_id, ae.created_at
           FROM analytics_events ae
           WHERE ${targetUrlClause}
           ORDER BY ae.created_at DESC
           LIMIT 50`,
          detailParams
        ),
      ]);

      return NextResponse.json({
        success: true,
        url: normalizedDetail,
        summary: totalsRes.rows[0] || {
          clicks: 0,
          views: 0,
          impressions: 0,
          searches: 0,
          unique_visitors: 0,
        },
        buttonClicks: buttonClicksRes.rows,
        locations: locationsRes.rows,
        recentEvents: recentEventsRes.rows,
      });
    }

    // =========================================================
    // MODE 2: Paginated Master Links List with Stats & Status (100/page, zero full-matrix materialization)
    // =========================================================
    const verticalFilter = (searchParams.get("vertical") || "all").trim().toLowerCase();
    const kindFilter = (searchParams.get("kind") || "all").trim().toLowerCase();
    const configuredFilter = (searchParams.get("configured") || "all").trim().toLowerCase();
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit")) || 100));

    const catScopeWhere = isScopedBusiness
      ? ` AND (id = ANY($1::int[]) OR parent_id = ANY($1::int[]) OR business_subcategory_id = ANY($1::int[]) OR business_category_id = ANY($2::int[]))`
      : "";
    const catScopeParams = isScopedBusiness ? [scope.categoryIds, scope.businessCategoryIds] : [];

    const locTerms = isScopedBusiness
      ? Array.from(
          new Set(
            scope.locationNames.flatMap((name) => {
              const clean = name.trim().toLowerCase();
              const slug = slugify(clean);
              return slug && slug !== clean ? [clean, slug] : [clean];
            })
          )
        ).filter(Boolean)
      : [];
    const locScopeWhere = isScopedBusiness ? ` AND (LOWER(name) = ANY($1::text[]) OR LOWER(slug) = ANY($1::text[]))` : "";
    const locScopeParams = isScopedBusiness ? [locTerms] : [];

    const [catRes, locRes, seoRes, contentRes, linkStatesRes, analyticsRes, catPrefMap, locPrefMap, sjpRes, mjRes, bpRes, ppRes, icRes, mpRes, msRes, brRes, extraLocSearchRes] = await Promise.all([
      db
        .query(
          `SELECT id, name, slug, category_type, parent_id, COALESCE(is_seo_active, TRUE) AS is_seo_active
           FROM categories
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND COALESCE(is_active, TRUE) = TRUE
             ${isScopedBusiness ? "" : "AND COALESCE(is_seo_active, TRUE) = TRUE"}
             AND NULLIF(TRIM(slug), '') IS NOT NULL${catScopeWhere}
           ORDER BY CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END, name ASC`,
          catScopeParams
        )
        .catch(() => ({ rows: [] as Array<{ id: number; name: string; slug: string; category_type: string; parent_id: number | null; is_seo_active: boolean }> })),
      db
        .query(
          `SELECT id, name, slug, type, canonical_url, COALESCE(is_seo_active, TRUE) AS is_seo_active
           FROM locations
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND COALESCE(is_active, TRUE) = TRUE
             ${isScopedBusiness ? "" : "AND COALESCE(is_seo_active, TRUE) = TRUE"}
             AND type IN ('state', 'city')${locScopeWhere}
           ORDER BY CASE WHEN type = 'city' THEN 1 ELSE 2 END, name ASC`,
          locScopeParams
        )
        .catch(() => ({ rows: [] as Array<{ id: number; name: string; slug: string; type: string; canonical_url: string | null; is_seo_active: boolean }> })),
      db
        .query(
          isScopedBusiness
            ? `SELECT id, page_path, template_name, page_type, entity_type, meta_title, meta_description, keywords, og_title, og_description, og_image, og_url, canonical_url, robots_directive, schema_markup_type, is_active FROM seo_meta_tags WHERE business_id = $1`
            : `SELECT id, page_path, template_name, page_type, entity_type, meta_title, meta_description, keywords, og_title, og_description, og_image, og_url, canonical_url, robots_directive, schema_markup_type, is_active FROM seo_meta_tags WHERE business_id IS NULL`,
          isScopedBusiness ? [scopedBusinessId] : []
        )
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      db
        .query(
          isScopedBusiness
            ? `SELECT id, page_url, normalized_url, heading, content, is_active FROM seo_page_text_contents WHERE business_id = $1`
            : `SELECT id, page_url, normalized_url, heading, content, is_active FROM seo_page_text_contents WHERE business_id IS NULL`,
          isScopedBusiness ? [scopedBusinessId] : []
        )
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      db
        .query(
          isScopedBusiness
            ? `SELECT normalized_url, is_active FROM seo_link_states WHERE business_id = $1`
            : `SELECT normalized_url, is_active FROM seo_link_states WHERE business_id = 0`,
          isScopedBusiness ? [scopedBusinessId] : []
        )
        .catch(() => ({ rows: [] as Array<{ normalized_url: string; is_active: boolean }> })),
      db
        .query(
          isScopedBusiness
            ? `SELECT
                 LOWER(REGEXP_REPLACE(COALESCE(page_url, ''), '^https?://[^/]+', '')) AS clean_url,
                 COUNT(*) FILTER (WHERE event_type = 'click')::INT AS clicks,
                 COUNT(*) FILTER (WHERE event_type = 'view')::INT AS views,
                 COUNT(*) FILTER (WHERE event_type = 'impression')::INT AS impressions,
                 COUNT(*) FILTER (WHERE event_type = 'search')::INT AS searches,
                 COUNT(DISTINCT anonymous_id)::INT AS unique_visitors
               FROM analytics_events
               WHERE COALESCE(page_url, '') <> ''
                 AND (institution_id = ANY($1::int[]) OR (metadata->>'business_id') = $2)
               GROUP BY clean_url`
            : `SELECT
                 LOWER(REGEXP_REPLACE(COALESCE(page_url, ''), '^https?://[^/]+', '')) AS clean_url,
                 COUNT(*) FILTER (WHERE event_type = 'click')::INT AS clicks,
                 COUNT(*) FILTER (WHERE event_type = 'view')::INT AS views,
                 COUNT(*) FILTER (WHERE event_type = 'impression')::INT AS impressions,
                 COUNT(*) FILTER (WHERE event_type = 'search')::INT AS searches,
                 COUNT(DISTINCT anonymous_id)::INT AS unique_visitors
               FROM analytics_events
               WHERE COALESCE(page_url, '') <> ''
               GROUP BY clean_url`,
          isScopedBusiness ? [scope.scopeIds, String(scopedBusinessId)] : []
        )
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      isScopedBusiness
        ? getBusinessSeoPreferenceMap(scope.scopeIds, scopedBusinessId, "category")
        : Promise.resolve(new Map<number, boolean>()),
      isScopedBusiness
        ? getBusinessSeoPreferenceMap(scope.scopeIds, scopedBusinessId, "location")
        : Promise.resolve(new Map<number, boolean>()),
      db
        .query(
          isScopedBusiness
            ? `SELECT id, title, slug, location FROM staff_job_postings
               WHERE COALESCE(status, 'open') NOT IN ('deleted', 'archived')
                 AND (business_profile_id = $1 OR ($2::int[] <> '{}' AND institution_id = ANY($2::int[])))
               ORDER BY id DESC LIMIT 1000`
            : `SELECT id, title, slug, location FROM staff_job_postings
               WHERE COALESCE(status, 'open') NOT IN ('deleted', 'archived')
               ORDER BY id DESC LIMIT 1000`,
          isScopedBusiness ? [scopedBusinessId, scope.scopeIds] : []
        )
        .catch(() => ({ rows: [] as Array<{ id: number; title: string; slug: string | null; location: string | null }> })),
      !isScopedBusiness
        ? db
            .query(
              `SELECT id, title, slug, location FROM master_jobs
               WHERE COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_active, TRUE) = TRUE
               ORDER BY id DESC LIMIT 500`
            )
            .catch(() => ({ rows: [] as Array<{ id: number; title: string; slug: string | null; location: string | null }> }))
        : Promise.resolve({ rows: [] as Array<{ id: number; title: string; slug: string | null; location: string | null }> }),
      db
        .query(
          isScopedBusiness
            ? `SELECT bp.id, bp.name, bp.slug, bp.locality, bp.city, bp.state,
                      c.name AS category_name, c.slug AS category_slug,
                      sc.name AS subcategory_name, sc.slug AS subcategory_slug
               FROM business_profiles bp
               LEFT JOIN categories c ON c.id = bp.category_id
               LEFT JOIN categories sc ON sc.id = bp.subcategory_id
               WHERE COALESCE(bp.is_active, TRUE) = TRUE
                 AND (bp.id = $1 OR ($2::int[] <> '{}' AND bp.institution_profile_id = ANY($2::int[])))
               ORDER BY bp.id DESC LIMIT 200`
            : `SELECT bp.id, bp.name, bp.slug, bp.locality, bp.city, bp.state,
                      c.name AS category_name, c.slug AS category_slug,
                      sc.name AS subcategory_name, sc.slug AS subcategory_slug
               FROM business_profiles bp
               LEFT JOIN categories c ON c.id = bp.category_id
               LEFT JOIN categories sc ON sc.id = bp.subcategory_id
               WHERE COALESCE(bp.is_active, TRUE) = TRUE
               ORDER BY bp.is_featured DESC, bp.id DESC LIMIT 1000`,
          isScopedBusiness ? [scopedBusinessId, scope.scopeIds] : []
        )
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      db
        .query(
          isScopedBusiness
            ? `SELECT pp.id, pp.name, pp.slug, pp.profession_type, pp.city, pp.state, pp.locality,
                      c.name AS category_name, c.slug AS category_slug,
                      sc.name AS subcategory_name, sc.slug AS subcategory_slug
               FROM professional_profiles pp
               LEFT JOIN categories c ON c.id = pp.category_id
               LEFT JOIN categories sc ON sc.id = pp.subcategory_id
               WHERE COALESCE(pp.is_active, TRUE) = TRUE
                 AND (pp.business_profile_id = $1 OR ($2::int[] <> '{}' AND pp.institution_profile_id = ANY($2::int[])))
               ORDER BY pp.id DESC LIMIT 500`
            : `SELECT pp.id, pp.name, pp.slug, pp.profession_type, pp.city, pp.state, pp.locality,
                      c.name AS category_name, c.slug AS category_slug,
                      sc.name AS subcategory_name, sc.slug AS subcategory_slug
               FROM professional_profiles pp
               LEFT JOIN categories c ON c.id = pp.category_id
               LEFT JOIN categories sc ON sc.id = pp.subcategory_id
               WHERE COALESCE(pp.is_active, TRUE) = TRUE
               ORDER BY pp.id DESC LIMIT 500`,
          isScopedBusiness ? [scopedBusinessId, scope.scopeIds] : []
        )
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      db
        .query(
          isScopedBusiness
            ? `SELECT ic.id, ic.course_name AS name, ic.slug,
                      c.name AS category_name, c.slug AS category_slug
               FROM institution_courses ic
               LEFT JOIN categories c ON c.id = ic.category_id
               WHERE COALESCE(ic.is_active, TRUE) = TRUE
                 AND (ic.business_profile_id = $1 OR ($2::int[] <> '{}' AND ic.institution_id = ANY($2::int[])))
               ORDER BY ic.id DESC LIMIT 500`
            : `SELECT ic.id, ic.course_name AS name, ic.slug,
                      c.name AS category_name, c.slug AS category_slug
               FROM institution_courses ic
               LEFT JOIN categories c ON c.id = ic.category_id
               WHERE COALESCE(ic.is_active, TRUE) = TRUE
               ORDER BY ic.id DESC LIMIT 500`,
          isScopedBusiness ? [scopedBusinessId, scope.scopeIds] : []
        )
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      db
        .query(
          isScopedBusiness
            ? `SELECT mp.id, mp.name, mp.slug, c.name AS category_name, c.slug AS category_slug
               FROM master_products mp
               LEFT JOIN categories c ON c.id = mp.category_id
               WHERE COALESCE(mp.is_active, TRUE) = TRUE
                 AND (mp.business_profile_id = $1 OR ($2::int[] <> '{}' AND mp.institution_id = ANY($2::int[])))
               ORDER BY mp.id DESC LIMIT 1000`
            : `SELECT mp.id, mp.name, mp.slug, c.name AS category_name, c.slug AS category_slug
               FROM master_products mp
               LEFT JOIN categories c ON c.id = mp.category_id
               WHERE COALESCE(mp.is_active, TRUE) = TRUE
               ORDER BY mp.id DESC LIMIT 1000`,
          isScopedBusiness ? [scopedBusinessId, scope.scopeIds] : []
        )
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      db
        .query(
          isScopedBusiness
            ? `SELECT ms.id, ms.name, ms.slug, c.name AS category_name, c.slug AS category_slug
               FROM master_services ms
               LEFT JOIN categories c ON c.id = ms.category_id
               WHERE COALESCE(ms.is_active, TRUE) = TRUE
                 AND (ms.business_profile_id = $1 OR ($2::int[] <> '{}' AND ms.institution_id = ANY($2::int[])))
               ORDER BY ms.id DESC LIMIT 1000`
            : `SELECT ms.id, ms.name, ms.slug, c.name AS category_name, c.slug AS category_slug
               FROM master_services ms
               LEFT JOIN categories c ON c.id = ms.category_id
               WHERE COALESCE(ms.is_active, TRUE) = TRUE
               ORDER BY ms.id DESC LIMIT 1000`,
          isScopedBusiness ? [scopedBusinessId, scope.scopeIds] : []
        )
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      db
        .query(
          isScopedBusiness
            ? `SELECT br.id, br.title, br.slug, mv.code AS vertical_code
               FROM business_records br
               LEFT JOIN master_verticals mv ON mv.id = br.vertical_id
               WHERE COALESCE(br.is_deleted, FALSE) = FALSE AND COALESCE(br.is_active, TRUE) = TRUE
                 AND (br.business_id = $1 OR ($2::int[] <> '{}' AND br.institution_id = ANY($2::int[])))
               ORDER BY br.id DESC LIMIT 1000`
            : `SELECT br.id, br.title, br.slug, mv.code AS vertical_code
               FROM business_records br
               LEFT JOIN master_verticals mv ON mv.id = br.vertical_id
               WHERE COALESCE(br.is_deleted, FALSE) = FALSE AND COALESCE(br.is_active, TRUE) = TRUE
               ORDER BY br.id DESC LIMIT 1000`,
          isScopedBusiness ? [scopedBusinessId, scope.scopeIds] : []
        )
        .catch(() => ({ rows: [] as Array<{ id: number; title: string; slug: string | null; vertical_code: string | null }> })),
      search && !isScopedBusiness
        ? db
            .query(
              `SELECT id, name, slug, type, canonical_url
               FROM locations
               WHERE COALESCE(is_deleted, FALSE) = FALSE
                 AND COALESCE(is_active, TRUE) = TRUE
                 AND COALESCE(is_seo_active, TRUE) = TRUE
                 AND type IN ('country', 'county', 'town', 'area', 'neighborhood')
                 AND NULLIF(TRIM(canonical_url), '') IS NOT NULL
                 AND (LOWER(name) LIKE $1 OR LOWER(slug) LIKE $1 OR LOWER(canonical_url) LIKE $1)
               ORDER BY id ASC
               LIMIT 100`,
              [`%${search}%`]
            )
            .catch(() => ({ rows: [] as Array<{ id: number; name: string; slug: string; type: string; canonical_url: string | null }> }))
        : Promise.resolve({ rows: [] as Array<{ id: number; name: string; slug: string; type: string; canonical_url: string | null }> }),
    ]);

    const effectiveCats = isScopedBusiness
      ? catRes.rows.filter((c) => (catPrefMap.has(Number(c.id)) ? catPrefMap.get(Number(c.id))! : c.is_seo_active !== false))
      : catRes.rows;
    const effectiveLocs = isScopedBusiness
      ? locRes.rows.filter((l) => (locPrefMap.has(Number(l.id)) ? locPrefMap.get(Number(l.id))! : l.is_seo_active !== false))
      : locRes.rows;

    // Index link active/inactive overrides
    const stateByUrl = new Map<string, boolean>();
    const inactiveUrls = new Set<string>();
    for (const row of linkStatesRes.rows) {
      if (row.normalized_url) {
        const norm = String(row.normalized_url).toLowerCase();
        const activeFlag = Boolean(row.is_active);
        stateByUrl.set(norm, activeFlag);
        if (!activeFlag) inactiveUrls.add(norm);
      }
    }

    // Index SEO meta tags by normalized URL
    const seoByUrl = new Map<string, Record<string, unknown>>();
    for (const row of seoRes.rows) {
      const norm = normalizeSeoPageUrl(String(row.page_path || ""));
      if (norm) seoByUrl.set(norm, row);
    }

    // Index Text Contents by normalized URL
    const contentByUrl = new Map<string, Record<string, unknown>>();
    for (const row of contentRes.rows) {
      const norm = String(row.normalized_url || normalizeSeoPageUrl(String(row.page_url || "")));
      if (norm) contentByUrl.set(norm, row);
    }

    // Index Analytics by normalized URL
    const analyticsByUrl = new Map<
      string,
      { clicks: number; views: number; impressions: number; searches: number; unique_visitors: number }
    >();
    let globalClicks = 0;
    let globalViews = 0;
    let globalImpressions = 0;

    for (const row of analyticsRes.rows) {
      const norm = normalizeSeoPageUrl(String(row.clean_url || ""));
      const c = Number(row.clicks || 0);
      const v = Number(row.views || 0);
      const imp = Number(row.impressions || 0);
      const s = Number(row.searches || 0);
      const uv = Number(row.unique_visitors || 0);
      globalClicks += c;
      globalViews += v;
      globalImpressions += imp;
      if (!norm) continue;
      const existing = analyticsByUrl.get(norm);
      if (existing) {
        existing.clicks += c;
        existing.views += v;
        existing.impressions += imp;
        existing.searches += s;
        existing.unique_visitors += uv;
      } else {
        analyticsByUrl.set(norm, { clicks: c, views: v, impressions: imp, searches: s, unique_visitors: uv });
      }
    }

    // Deduplicated active locations with valid ASCII slugs
    interface CleanLoc {
      id: number;
      name: string;
      lowerName: string;
      slug: string;
      type: string;
      canonicalUrl: string | null;
    }
    const cleanLocations: CleanLoc[] = [];
    const locSlugToIdx = new Map<string, number>();
    for (const loc of effectiveLocs) {
      const locSlug = (loc.slug || slugify(loc.name) || "").trim().toLowerCase();
      if (!locSlug || locSlugToIdx.has(locSlug)) continue;
      locSlugToIdx.set(locSlug, cleanLocations.length);
      cleanLocations.push({
        id: loc.id,
        name: loc.name,
        lowerName: String(loc.name || "").toLowerCase(),
        slug: locSlug,
        type: loc.type,
        canonicalUrl: loc.canonical_url || null,
      });
    }

    interface LinkEntry {
      url: string;
      normalizedUrl: string;
      label: string;
      vertical: string;
      verticalLabel: string;
      kind: "vertical" | "category" | "location" | "category_location" | "listing" | "custom";
    }

    const staticLinks: LinkEntry[] = [];
    const staticByNorm = new Map<string, LinkEntry>();
    const addStatic = (entry: LinkEntry) => {
      if (!entry.normalizedUrl || staticByNorm.has(entry.normalizedUrl)) return;
      staticByNorm.set(entry.normalizedUrl, entry);
      staticLinks.push(entry);
    };

    if (isScopedBusiness) {
      addStatic({
        url: "/",
        normalizedUrl: "/",
        label: `${scope.businessName || "Business Website"} (Home Page)`,
        vertical: "business",
        verticalLabel: "Storefront / Website",
        kind: "custom",
      });
      if (scope.businessSlug) {
        const storefrontPath = `/business/${scope.businessSlug}`;
        addStatic({
          url: storefrontPath,
          normalizedUrl: normalizeSeoPageUrl(storefrontPath),
          label: `${scope.businessName || "Store Front"} (/business/${scope.businessSlug})`,
          vertical: "business",
          verticalLabel: "Store Front",
          kind: "custom",
        });
      }
      if (scope.institutionSlug) {
        const instPath = `/institutes/${scope.institutionSlug}`;
        addStatic({
          url: instPath,
          normalizedUrl: normalizeSeoPageUrl(instPath),
          label: `${scope.businessName || "Institution"} (/institutes/${scope.institutionSlug})`,
          vertical: "business",
          verticalLabel: "Store Front",
          kind: "custom",
        });
      }
    }

    // Determine allowed verticals in business mode based on this business's categories & enabled modules
    const disabledBusinessTypes = isScopedBusiness
      ? await resolveBusinessDisabledListingTypes(db, scope)
      : new Set<string>();
    const allowedBusinessVerticals = isScopedBusiness ? new Set<string>(["business"]) : null;
    if (allowedBusinessVerticals) {
      for (const cat of effectiveCats) {
        const rawType = String(cat.category_type || "business").toLowerCase().trim();
        const vMeta = VERTICAL_MAP[rawType] || (cat.parent_id === 9652 ? VERTICAL_MAP.places : VERTICAL_MAP.business);
        const normalizedType = normalizeCategoryType(rawType || vMeta.key);
        if (!disabledBusinessTypes.has(normalizedType)) {
          allowedBusinessVerticals.add(vMeta.key);
        }
      }
    }

    // 1. Core Vertical Pages
    for (const vp of CORE_VERTICAL_PAGES) {
      if (allowedBusinessVerticals && !allowedBusinessVerticals.has(vp.vertical)) continue;
      addStatic({
        url: vp.url,
        normalizedUrl: normalizeSeoPageUrl(vp.url),
        label: vp.label,
        vertical: vp.vertical,
        verticalLabel: vp.verticalLabel,
        kind: "vertical",
      });
    }

    // 1b. Live Listing & Detail Pages across all verticals (jobs, businesses, professionals, courses, products, services, records)
    const listingLinks: LinkEntry[] = [];
    const listingByNorm = new Map<string, LinkEntry>();
    const addListing = (entry: LinkEntry) => {
      if (!entry.normalizedUrl || staticByNorm.has(entry.normalizedUrl) || listingByNorm.has(entry.normalizedUrl)) return;
      if (allowedBusinessVerticals && !allowedBusinessVerticals.has(entry.vertical)) return;
      listingByNorm.set(entry.normalizedUrl, entry);
      listingLinks.push(entry);
    };

    for (const j of sjpRes.rows) {
      const jobUrl = j.slug ? `/jobs/${String(j.slug).trim()}` : buildJobSeoUrl(j);
      addListing({
        url: jobUrl,
        normalizedUrl: normalizeSeoPageUrl(jobUrl),
        label: [j.title, j.location].filter(Boolean).join(" — ") || jobUrl,
        vertical: "job",
        verticalLabel: "Jobs",
        kind: "listing",
      });
    }
    for (const j of mjRes.rows) {
      const jobUrl = j.slug ? `/jobs/${String(j.slug).trim()}` : buildJobSeoUrl(j);
      addListing({
        url: jobUrl,
        normalizedUrl: normalizeSeoPageUrl(jobUrl),
        label: [j.title, j.location].filter(Boolean).join(" — ") || jobUrl,
        vertical: "job",
        verticalLabel: "Jobs",
        kind: "listing",
      });
    }
    for (const b of bpRes.rows) {
      const bUrl = buildBusinessSeoUrl(b as Record<string, any>);
      addListing({
        url: bUrl,
        normalizedUrl: normalizeSeoPageUrl(bUrl),
        label: [b.name, b.city].filter(Boolean).join(" — ") || bUrl,
        vertical: "business",
        verticalLabel: "Businesses",
        kind: "listing",
      });
    }
    for (const p of ppRes.rows) {
      const pUrl = buildProfessionalSeoUrl(p as Record<string, any>);
      addListing({
        url: pUrl,
        normalizedUrl: normalizeSeoPageUrl(pUrl),
        label: [p.name, p.profession_type || p.city].filter(Boolean).join(" — ") || pUrl,
        vertical: "professional",
        verticalLabel: "Professionals",
        kind: "listing",
      });
    }
    for (const ic of icRes.rows) {
      const cUrl = buildCourseSeoUrl(ic as Record<string, any>);
      addListing({
        url: cUrl,
        normalizedUrl: normalizeSeoPageUrl(cUrl),
        label: String(ic.name || cUrl),
        vertical: "course",
        verticalLabel: "Courses",
        kind: "listing",
      });
    }
    for (const br of brRes.rows) {
      const vCode = String(br.vertical_code || "").toLowerCase();
      const recSlug = String(br.slug || slugify(br.title || "") || br.id).trim();
      const map: Record<string, { prefix: string; vertical: string; vLabel: string }> = {
        vehicles: { prefix: "/vehicles", vertical: "vehicle", vLabel: "Vehicle" },
        properties: { prefix: "/properties", vertical: "property", vLabel: "Property" },
        restaurants: { prefix: "/dishes", vertical: "dish", vLabel: "Dishes" },
        hotels: { prefix: "/rooms", vertical: "room", vLabel: "Rooms" },
        events: { prefix: "/events", vertical: "event", vLabel: "Events" },
        education: { prefix: "/courses", vertical: "course", vLabel: "Courses" },
        places: { prefix: "/places", vertical: "places", vLabel: "Places to Visit" },
        healthcare: { prefix: "/services", vertical: "service", vLabel: "Services" },
        financial: { prefix: "/financial", vertical: "financial", vLabel: "Finance" },
      };
      const meta = map[vCode];
      if (!meta) continue;
      const rUrl = `${meta.prefix}/${recSlug}`;
      addListing({
        url: rUrl,
        normalizedUrl: normalizeSeoPageUrl(rUrl),
        label: String(br.title || rUrl),
        vertical: meta.vertical,
        verticalLabel: meta.vLabel,
        kind: "listing",
      });
    }
    for (const ms of msRes.rows) {
      const sUrl = buildServiceSeoUrl(ms as Record<string, any>);
      addListing({
        url: sUrl,
        normalizedUrl: normalizeSeoPageUrl(sUrl),
        label: String(ms.name || sUrl),
        vertical: "service",
        verticalLabel: "Services",
        kind: "listing",
      });
    }
    for (const mp of mpRes.rows) {
      const pUrl = buildProductSeoUrl(mp as Record<string, any>);
      addListing({
        url: pUrl,
        normalizedUrl: normalizeSeoPageUrl(pUrl),
        label: String(mp.name || pUrl),
        vertical: "product",
        verticalLabel: "Products",
        kind: "listing",
      });
    }

    // 2. Deduplicated Active Categories
    interface CatEntry extends LinkEntry {
      catName: string;
      lowerCatName: string;
      catSlug: string;
      vMeta: VerticalMeta;
      lowerVLabel: string;
    }
    const catEntries: CatEntry[] = [];
    const catByNorm = new Map<string, CatEntry>();
    for (const cat of effectiveCats) {
      const rawType = String(cat.category_type || "business").toLowerCase().trim();
      const vMeta = VERTICAL_MAP[rawType] || (cat.parent_id === 9652 ? VERTICAL_MAP.places : VERTICAL_MAP.business);
      if (allowedBusinessVerticals && !allowedBusinessVerticals.has(vMeta.key)) continue;
      const catSlug = String(cat.slug || "").trim().toLowerCase();
      if (!catSlug) continue;

      const catUrl = buildCanonicalSeoPath(vMeta, catSlug);
      const normCatUrl = normalizeSeoPageUrl(catUrl);
      if (!normCatUrl || staticByNorm.has(normCatUrl) || listingByNorm.has(normCatUrl) || catByNorm.has(normCatUrl)) continue;

      const entry: CatEntry = {
        url: catUrl,
        normalizedUrl: normCatUrl,
        label: `${cat.name} (${vMeta.label})`,
        vertical: vMeta.key,
        verticalLabel: vMeta.label,
        kind: "category",
        catName: String(cat.name || ""),
        lowerCatName: String(cat.name || "").toLowerCase(),
        catSlug,
        vMeta,
        lowerVLabel: vMeta.label.toLowerCase(),
      };
      catByNorm.set(normCatUrl, entry);
      catEntries.push(entry);
    }

    // 2b. Canonical Hierarchy Location Pages (/india/uttar-pradesh/varanasi/, /usa/california/, etc.)
    const locationHierarchyLinks: LinkEntry[] = [];
    const locHierarchyByNorm = new Map<string, LinkEntry>();
    const addLocHierarchy = (name: string, type: string, canonicalUrl: string | null) => {
      if (!canonicalUrl || !canonicalUrl.startsWith("/")) return;
      const normUrl = normalizeSeoPageUrl(canonicalUrl);
      if (
        !normUrl ||
        staticByNorm.has(normUrl) ||
        listingByNorm.has(normUrl) ||
        catByNorm.has(normUrl) ||
        locHierarchyByNorm.has(normUrl)
      ) {
        return;
      }
      const entry: LinkEntry = {
        url: canonicalUrl,
        normalizedUrl: normUrl,
        label: `${name} (${type.charAt(0).toUpperCase() + type.slice(1)} Page)`,
        vertical: "business",
        verticalLabel: "Location Page",
        kind: "location",
      };
      locHierarchyByNorm.set(normUrl, entry);
      locationHierarchyLinks.push(entry);
    };
    for (const loc of cleanLocations) {
      addLocHierarchy(loc.name, loc.type, loc.canonicalUrl);
    }
    for (const loc of extraLocSearchRes.rows) {
      addLocHierarchy(loc.name, loc.type, loc.canonical_url);
    }

    // 3. Deduplicated Verticals for Vertical x Location pages
    const locationVerticals = Object.values(VERTICAL_MAP).filter(
      (v, idx, arr) =>
        arr.findIndex((x) => x.key === v.key) === idx &&
        (!allowedBusinessVerticals || allowedBusinessVerticals.has(v.key))
    );
    const vertByPrefix = new Map<string, VerticalMeta>();
    for (const vMeta of locationVerticals) {
      vertByPrefix.set(vMeta.prefix.toLowerCase(), vMeta);
    }

    // Resolve any existing normalized URL into its LinkEntry in O(1)
    const resolveEntryFromNormUrl = (normUrl: string, allowCustom = true): LinkEntry | null => {
      if (!normUrl || normUrl.includes("?")) return null;
      const staticHit = staticByNorm.get(normUrl);
      if (staticHit) return staticHit;
      const listingHit = listingByNorm.get(normUrl);
      if (listingHit) return listingHit;
      const catHit = catByNorm.get(normUrl);
      if (catHit) return catHit;
      const locHierHit = locHierarchyByNorm.get(normUrl);
      if (locHierHit) return locHierHit;

      const lastSlash = normUrl.lastIndexOf("/");
      if (lastSlash === 0) {
        const lastInIdx = normUrl.lastIndexOf("-in-");
        if (lastInIdx > 1) {
          const vertPrefix = normUrl.slice(0, lastInIdx);
          const locSlug = normUrl.slice(lastInIdx + 4);
          const vMeta = vertByPrefix.get(vertPrefix);
          if (vMeta && locSlug) {
            const lIdx = locSlugToIdx.get(locSlug);
            if (lIdx !== undefined) {
              const loc = cleanLocations[lIdx];
              return {
                url: normUrl,
                normalizedUrl: normUrl,
                label: `${vMeta.label} in ${loc.name}`,
                vertical: vMeta.key,
                verticalLabel: vMeta.label,
                kind: "location",
              };
            }
          }
        }
      }
      if (lastSlash > 0) {
        const prefix = normUrl.slice(0, lastSlash);
        const tail = normUrl.slice(lastSlash + 1);
        const vMeta = vertByPrefix.get(prefix);
        if (vMeta && tail.startsWith("in-")) {
          const locSlug = tail.slice(3);
          const lIdx = locSlugToIdx.get(locSlug);
          if (lIdx !== undefined) {
            const loc = cleanLocations[lIdx];
            return {
              url: normUrl,
              normalizedUrl: normUrl,
              label: `${vMeta.label} in ${loc.name}`,
              vertical: vMeta.key,
              verticalLabel: vMeta.label,
              kind: "location",
            };
          }
        }
      }

      const lastInIdx = normUrl.lastIndexOf("-in-");
      if (lastInIdx > 1) {
        const catPrefix = normUrl.slice(0, lastInIdx);
        const locSlug = normUrl.slice(lastInIdx + 4);
        const catHitForLoc = catByNorm.get(catPrefix);
        const lIdx = locSlugToIdx.get(locSlug);
        if (catHitForLoc && lIdx !== undefined) {
          const loc = cleanLocations[lIdx];
          return {
            url: normUrl,
            normalizedUrl: normUrl,
            label: `${catHitForLoc.catName} in ${loc.name}`,
            vertical: catHitForLoc.vertical,
            verticalLabel: catHitForLoc.verticalLabel,
            kind: "category_location",
          };
        }
      }

      if (!allowCustom) return null;
      const seoRow = seoByUrl.get(normUrl);
      if (seoRow) {
        return {
          url: String(seoRow.page_path || normUrl).split("?")[0],
          normalizedUrl: normUrl,
          label: String(seoRow.template_name || seoRow.meta_title || normUrl),
          vertical: "custom",
          verticalLabel: "Custom / SEO",
          kind: "custom",
        };
      }
      const contentRow = contentByUrl.get(normUrl);
      if (contentRow) {
        return {
          url: String(contentRow.page_url || normUrl).split("?")[0],
          normalizedUrl: normUrl,
          label: String(contentRow.heading || normUrl),
          vertical: "custom",
          verticalLabel: "Custom / Content",
          kind: "custom",
        };
      }
      return null;
    };

    // 4. Genuine Extra Custom & Visited Public URLs (seoByUrl, contentByUrl, analyticsByUrl excluding internal/dashboard paths)
    const extraCustomLinks: LinkEntry[] = [];
    const seenExtraCustom = new Set<string>();
    const inferFromPath = (normUrl: string): { vertical: string; verticalLabel: string; kind: LinkEntry["kind"] } => {
      const seg1 = normUrl.split("/").filter(Boolean)[0] || "";
      const seg1VertPrefix = seg1.includes("-in-") ? seg1.slice(0, seg1.indexOf("-in-")) : seg1;
      const vMeta = VERTICAL_MAP[seg1VertPrefix] || VERTICAL_MAP[seg1VertPrefix.replace(/s$/, "")];
      if (vMeta) {
        return {
          vertical: vMeta.key,
          verticalLabel: vMeta.label,
          kind: normUrl.includes("/in-") || normUrl.includes("-in-") ? "location" : "listing",
        };
      }
      if (seg1 === "india" || seg1 === "usa" || seg1 === "uk") {
        return { vertical: "business", verticalLabel: "Location Page", kind: "location" };
      }
      return { vertical: "custom", verticalLabel: "Website Page", kind: "custom" };
    };
    for (const [normUrl, seoRow] of seoByUrl.entries()) {
      if (normUrl.includes("?") || seenExtraCustom.has(normUrl)) continue;
      const resolved = resolveEntryFromNormUrl(normUrl, false);
      if (!resolved) {
        seenExtraCustom.add(normUrl);
        extraCustomLinks.push({
          url: String(seoRow.page_path || normUrl).split("?")[0],
          normalizedUrl: normUrl,
          label: String(seoRow.template_name || seoRow.meta_title || normUrl),
          vertical: "custom",
          verticalLabel: "Custom / SEO",
          kind: "custom",
        });
      }
    }
    for (const [normUrl, contentRow] of contentByUrl.entries()) {
      if (normUrl.includes("?") || seenExtraCustom.has(normUrl)) continue;
      const resolved = resolveEntryFromNormUrl(normUrl, false);
      if (!resolved) {
        seenExtraCustom.add(normUrl);
        extraCustomLinks.push({
          url: String(contentRow.page_url || normUrl).split("?")[0],
          normalizedUrl: normUrl,
          label: String(contentRow.heading || normUrl),
          vertical: "custom",
          verticalLabel: "Custom / Content",
          kind: "custom",
        });
      }
    }
    if (!isScopedBusiness) {
      for (const normUrl of analyticsByUrl.keys()) {
        if (
          !normUrl ||
          normUrl.includes("?") ||
          seenExtraCustom.has(normUrl) ||
          /^\/(platformadmin|workspace|admin|api|login|register|signup|auth|cart|checkout|uploads|_next)\b/.test(normUrl)
        ) {
          continue;
        }
        const resolved = resolveEntryFromNormUrl(normUrl, false);
        if (!resolved) {
          seenExtraCustom.add(normUrl);
          const inferred = inferFromPath(normUrl);
          extraCustomLinks.push({
            url: normUrl,
            normalizedUrl: normUrl,
            label: normUrl.split("/").filter(Boolean).slice(-1)[0]?.replace(/-/g, " ") || normUrl,
            vertical: inferred.vertical,
            verticalLabel: inferred.verticalLabel,
            kind: inferred.kind,
          });
        }
      }
    }

    // Track rare collisions where a category slug equals `in-${locSlug}` (must skip in location bucket so counts stay 100% deduplicated)
    const collidingLocByVert = new Map<string, Set<number>>();
    let locOverlapCount = 0;
    for (const cat of catEntries) {
      if (cat.catSlug.startsWith("in-")) {
        const lIdx = locSlugToIdx.get(cat.catSlug.slice(3));
        if (lIdx !== undefined) {
          let s = collidingLocByVert.get(cat.vertical);
          if (!s) {
            s = new Set<number>();
            collidingLocByVert.set(cat.vertical, s);
          }
          if (!s.has(lIdx)) {
            s.add(lIdx);
            locOverlapCount++;
          }
        }
      }
    }

    const totalLocPairs = locationVerticals.length * cleanLocations.length - locOverlapCount;
    const totalCatLocPairs = catEntries.length * cleanLocations.length;
    const totalUniverseLinks =
      staticLinks.length +
      listingLinks.length +
      catEntries.length +
      locationHierarchyLinks.length +
      extraCustomLinks.length +
      totalLocPairs +
      totalCatLocPairs;

    const matchesFilters = (entry: LinkEntry): boolean => {
      if (verticalFilter !== "all" && entry.vertical !== verticalFilter) return false;
      if (kindFilter !== "all" && entry.kind !== kindFilter) return false;
      const hasSeo = seoByUrl.has(entry.normalizedUrl);
      const hasContent = contentByUrl.has(entry.normalizedUrl);
      const isActive = stateByUrl.get(entry.normalizedUrl) ?? true;
      if (configuredFilter === "seo" && !hasSeo) return false;
      if (configuredFilter === "content" && !hasContent) return false;
      if (configuredFilter === "either" && !hasSeo && !hasContent) return false;
      if (configuredFilter === "active" && !isActive) return false;
      if (configuredFilter === "inactive" && isActive) return false;
      if (search) {
        const hay = `${entry.url} ${entry.label} ${entry.verticalLabel}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    };

    const startIdxBase = (page - 1) * limit;
    let total = 0;
    let safePage = 1;
    let pageCount = 1;
    let selectedEntries: LinkEntry[] = [];

    if (
      configuredFilter === "seo" ||
      configuredFilter === "content" ||
      configuredFilter === "either" ||
      configuredFilter === "inactive"
    ) {
      // Sparse filter path: evaluate only configured / inactive URLs in O(K) instead of scanning 1.85M combinations
      const candidateUrls = new Set<string>();
      if (configuredFilter === "seo") {
        for (const u of seoByUrl.keys()) candidateUrls.add(u);
      } else if (configuredFilter === "content") {
        for (const u of contentByUrl.keys()) candidateUrls.add(u);
      } else if (configuredFilter === "either") {
        for (const u of seoByUrl.keys()) candidateUrls.add(u);
        for (const u of contentByUrl.keys()) candidateUrls.add(u);
      } else {
        for (const u of inactiveUrls) candidateUrls.add(u);
      }

      const kindOrder: Record<string, number> = {
        vertical: 0,
        listing: 1,
        category: 2,
        location: 3,
        custom: 4,
        category_location: 5,
      };
      const matchedSparse: LinkEntry[] = [];
      for (const normUrl of candidateUrls) {
        const resolved = resolveEntryFromNormUrl(normUrl, true);
        if (!resolved) continue;
        if (matchesFilters(resolved)) matchedSparse.push(resolved);
      }
      matchedSparse.sort((a, b) => (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9) || a.url.localeCompare(b.url));

      total = matchedSparse.length;
      pageCount = Math.max(1, Math.ceil(total / limit));
      safePage = Math.min(page, pageCount);
      const safeStart = (safePage - 1) * limit;
      selectedEntries = matchedSparse.slice(safeStart, safeStart + limit);
    } else {
      // Full/Active path: evaluate small static/listing/category/custom buckets + analytical counts over location & category_location
      const filteredStatic = staticLinks.filter(matchesFilters);
      const filteredListings = listingLinks.filter(matchesFilters);
      const filteredCats = catEntries.filter(matchesFilters);
      const filteredLocHierarchy = locationHierarchyLinks.filter(matchesFilters);
      const filteredCustom = extraCustomLinks.filter(matchesFilters);

      const filterOnlyActive = configuredFilter === "active";
      const excludedLocIdxByVert = new Map<string, Set<number>>();
      const excludedLocIdxByCat = new Map<string, Set<number>>();
      if (filterOnlyActive && inactiveUrls.size > 0) {
        for (const normUrl of inactiveUrls) {
          const resolved = resolveEntryFromNormUrl(normUrl, false);
          if (!resolved) continue;
          if (resolved.kind === "location") {
            const inSlashIdx = resolved.normalizedUrl.lastIndexOf("/in-");
            const inHyphenIdx = resolved.normalizedUrl.lastIndexOf("-in-");
            const locSlug =
              inSlashIdx >= 0
                ? resolved.normalizedUrl.slice(inSlashIdx + 4)
                : inHyphenIdx > 0
                ? resolved.normalizedUrl.slice(inHyphenIdx + 4)
                : "";
            const lIdx = locSlugToIdx.get(locSlug);
            if (lIdx !== undefined) {
              let set = excludedLocIdxByVert.get(resolved.vertical);
              if (!set) {
                set = new Set<number>();
                excludedLocIdxByVert.set(resolved.vertical, set);
              }
              set.add(lIdx);
            }
          } else if (resolved.kind === "category_location") {
            const lastInIdx = resolved.normalizedUrl.lastIndexOf("-in-");
            if (lastInIdx > 1) {
              const catNorm = resolved.normalizedUrl.slice(0, lastInIdx);
              const locSlug = resolved.normalizedUrl.slice(lastInIdx + 4);
              const lIdx = locSlugToIdx.get(locSlug);
              if (lIdx !== undefined) {
                let set = excludedLocIdxByCat.get(catNorm);
                if (!set) {
                  set = new Set<number>();
                  excludedLocIdxByCat.set(catNorm, set);
                }
                set.add(lIdx);
              }
            }
          }
        }
      }

      // Compute Location bucket plan (Vertical x Location)
      const locBucketVerts =
        kindFilter === "all" || kindFilter === "location"
          ? locationVerticals.filter((v) => verticalFilter === "all" || v.key === verticalFilter)
          : [];
      const catLocBucketCats =
        kindFilter === "all" || kindFilter === "category_location"
          ? catEntries.filter((c) => verticalFilter === "all" || c.vertical === verticalFilter)
          : [];

      const totalLocs = cleanLocations.length;
      let sharedLocSearchIndices: number[] | null = null;
      if (search && (locBucketVerts.length > 0 || catLocBucketCats.length > 0) && totalLocs > 0) {
        sharedLocSearchIndices = [];
        for (let i = 0; i < totalLocs; i++) {
          const loc = cleanLocations[i];
          if (loc.slug.includes(search) || loc.lowerName.includes(search)) {
            sharedLocSearchIndices.push(i);
          }
        }
      }

      const mergeExcluded = (baseSet: Set<number> | undefined, overlapSet: Set<number> | undefined): Set<number> | null => {
        if (!baseSet?.size && !overlapSet?.size) return null;
        const out = new Set<number>();
        baseSet?.forEach((i) => out.add(i));
        overlapSet?.forEach((i) => out.add(i));
        return out;
      };

      const collectPrefixMatches = (prefixTestFn: (right: string) => number[]): Map<number, number[]> => {
        const res = new Map<number, number[]>();
        if (!search || search.length < 2) return res;
        // Not used directly; handled per-group below
        return res;
      };
      void collectPrefixMatches;

      // Helper for fast prefix check across cleanLocations
      const locIndicesByRightPrefixCache = new Map<string, number[]>();
      const getLocIndicesMatchingCross = (
        leftCandidates: Array<{ idx: number; urlPrefix: string; labelPrefix: string }>
      ): Map<number, Set<number>> => {
        const crossByOwner = new Map<number, Set<number>>();
        if (!search || search.length < 2 || leftCandidates.length === 0) return crossByOwner;
        for (let k = 1; k < search.length; k++) {
          const left = search.slice(0, k);
          const right = search.slice(k);
          const matchedUrlOwners: number[] = [];
          const matchedLabelOwners: number[] = [];
          for (const owner of leftCandidates) {
            if (owner.urlPrefix.endsWith(left)) matchedUrlOwners.push(owner.idx);
            if (owner.labelPrefix.endsWith(left)) matchedLabelOwners.push(owner.idx);
          }
          if (matchedUrlOwners.length > 0) {
            const cacheKey = `u:${right}`;
            let locIds = locIndicesByRightPrefixCache.get(cacheKey);
            if (!locIds) {
              locIds = [];
              for (let i = 0; i < totalLocs; i++) {
                if (cleanLocations[i].slug.startsWith(right)) locIds.push(i);
              }
              locIndicesByRightPrefixCache.set(cacheKey, locIds);
            }
            if (locIds.length > 0) {
              for (const oid of matchedUrlOwners) {
                let s = crossByOwner.get(oid);
                if (!s) {
                  s = new Set<number>();
                  crossByOwner.set(oid, s);
                }
                for (const li of locIds) s.add(li);
              }
            }
          }
          if (matchedLabelOwners.length > 0) {
            const cacheKey = `l:${right}`;
            let locIds = locIndicesByRightPrefixCache.get(cacheKey);
            if (!locIds) {
              locIds = [];
              for (let i = 0; i < totalLocs; i++) {
                if (cleanLocations[i].lowerName.startsWith(right)) {
                  locIds.push(i);
                }
              }
              locIndicesByRightPrefixCache.set(cacheKey, locIds);
            }
            if (locIds.length > 0) {
              for (const oid of matchedLabelOwners) {
                let s = crossByOwner.get(oid);
                if (!s) {
                  s = new Set<number>();
                  crossByOwner.set(oid, s);
                }
                for (const li of locIds) s.add(li);
              }
            }
          }
        }
        return crossByOwner;
      };

      type LocSliceGroup = {
        kind: "location" | "category_location";
        count: number;
        allMatch: boolean;
        indices: number[] | null;
        excluded: Set<number> | null;
        buildEntry: (lIdx: number) => LinkEntry;
      };

      const locGroups: LocSliceGroup[] = [];
      let locGroupTotalCount = 0;

      if (locBucketVerts.length > 0 && totalLocs > 0) {
        const vertCrossInputs = search
          ? locBucketVerts.map((v, idx) => ({
              idx,
              urlPrefix: `${v.prefix.toLowerCase()}-in-`,
              labelPrefix: `${v.label.toLowerCase()} in `,
            }))
          : [];
        const vertCrossMap = getLocIndicesMatchingCross(vertCrossInputs);

        locBucketVerts.forEach((vMeta, idx) => {
          const excluded = mergeExcluded(
            filterOnlyActive ? excludedLocIdxByVert.get(vMeta.key) : undefined,
            collidingLocByVert.get(vMeta.key)
          );
          const vLabelLower = vMeta.label.toLowerCase();
          const vSelfMatch =
            !search ||
            `${vMeta.prefix.toLowerCase()}-in- ${vLabelLower} in ${vLabelLower}`.includes(search);

          let count = 0;
          let indices: number[] | null = null;
          if (vSelfMatch) {
            count = totalLocs - (excluded ? excluded.size : 0);
          } else {
            const crossSet = vertCrossMap.get(idx);
            const baseList = sharedLocSearchIndices || [];
            if (!crossSet || crossSet.size === 0) {
              indices = baseList;
            } else {
              const merged = new Set<number>(baseList);
              crossSet.forEach((li) => merged.add(li));
              indices = Array.from(merged).sort((a, b) => a - b);
            }
            if (!excluded || excluded.size === 0) {
              count = indices.length;
            } else {
              for (const li of indices) if (!excluded.has(li)) count++;
            }
          }

          if (count > 0) {
            locGroupTotalCount += count;
            locGroups.push({
              kind: "location",
              count,
              allMatch: vSelfMatch,
              indices,
              excluded,
              buildEntry: (lIdx: number) => {
                const loc = cleanLocations[lIdx];
                const locUrl = buildCanonicalSeoPath(vMeta, undefined, loc.slug);
                return {
                  url: locUrl,
                  normalizedUrl: normalizeSeoPageUrl(locUrl),
                  label: `${vMeta.label} in ${loc.name}`,
                  vertical: vMeta.key,
                  verticalLabel: vMeta.label,
                  kind: "location",
                };
              },
            });
          }
        });
      }

      if (catLocBucketCats.length > 0 && totalLocs > 0) {
        const catCrossInputs = search
          ? catLocBucketCats.map((c, idx) => ({
              idx,
              urlPrefix: `${c.normalizedUrl}-in-`,
              labelPrefix: `${c.lowerCatName} in `,
            }))
          : [];
        const catCrossMap = getLocIndicesMatchingCross(catCrossInputs);

        catLocBucketCats.forEach((cat, idx) => {
          const excluded = filterOnlyActive ? excludedLocIdxByCat.get(cat.normalizedUrl) || null : null;
          const catSelfMatch =
            !search ||
            `${cat.normalizedUrl}-in- ${cat.lowerCatName} in ${cat.lowerVLabel}`.includes(search);

          let count = 0;
          let indices: number[] | null = null;
          if (catSelfMatch) {
            count = totalLocs - (excluded ? excluded.size : 0);
          } else {
            const crossSet = catCrossMap.get(idx);
            const baseList = sharedLocSearchIndices || [];
            if (!crossSet || crossSet.size === 0) {
              indices = baseList;
            } else {
              const merged = new Set<number>(baseList);
              crossSet.forEach((li) => merged.add(li));
              indices = Array.from(merged).sort((a, b) => a - b);
            }
            if (!excluded || excluded.size === 0) {
              count = indices.length;
            } else {
              for (const li of indices) if (!excluded.has(li)) count++;
            }
          }

          if (count > 0) {
            locGroupTotalCount += count;
            locGroups.push({
              kind: "category_location",
              count,
              allMatch: catSelfMatch,
              indices,
              excluded,
              buildEntry: (lIdx: number) => {
                const loc = cleanLocations[lIdx];
                const comboUrl = buildCanonicalSeoPath(cat.vMeta, cat.catSlug, loc.slug);
                return {
                  url: comboUrl,
                  normalizedUrl: normalizeSeoPageUrl(comboUrl),
                  label: `${cat.catName} in ${loc.name}`,
                  vertical: cat.vertical,
                  verticalLabel: cat.verticalLabel,
                  kind: "category_location",
                };
              },
            });
          }
        });
      }

      total =
        filteredStatic.length +
        filteredListings.length +
        filteredCats.length +
        filteredLocHierarchy.length +
        filteredCustom.length +
        locGroupTotalCount;
      pageCount = Math.max(1, Math.ceil(total / limit));
      safePage = Math.min(page, pageCount);
      const windowStart = (safePage - 1) * limit;
      const windowEnd = windowStart + limit;

      // Materialize ONLY entries intersecting [windowStart, windowEnd)
      let cursor = 0;
      const takeSmallArray = (arr: LinkEntry[]) => {
        if (arr.length === 0) return;
        const arrEnd = cursor + arr.length;
        if (arrEnd > windowStart && cursor < windowEnd) {
          const from = Math.max(0, windowStart - cursor);
          const to = Math.min(arr.length, windowEnd - cursor);
          for (let i = from; i < to; i++) selectedEntries.push(arr[i]);
        }
        cursor = arrEnd;
      };

      takeSmallArray(filteredStatic);
      takeSmallArray(filteredListings);
      takeSmallArray(filteredCats);
      takeSmallArray(filteredLocHierarchy);
      takeSmallArray(filteredCustom);

      for (const grp of locGroups) {
        if (cursor >= windowEnd) break;
        const grpEnd = cursor + grp.count;
        if (grpEnd <= windowStart) {
          cursor = grpEnd;
          continue;
        }
        const needSkip = Math.max(0, windowStart - cursor);
        const needTake = Math.min(grp.count - needSkip, windowEnd - (cursor + needSkip));
        if (needTake > 0) {
          if (grp.allMatch) {
            if (!grp.excluded || grp.excluded.size === 0) {
              for (let k = 0; k < needTake; k++) {
                selectedEntries.push(grp.buildEntry(needSkip + k));
              }
            } else {
              let seen = 0;
              let taken = 0;
              for (let lIdx = 0; lIdx < totalLocs && taken < needTake; lIdx++) {
                if (grp.excluded.has(lIdx)) continue;
                if (seen >= needSkip) {
                  selectedEntries.push(grp.buildEntry(lIdx));
                  taken++;
                }
                seen++;
              }
            }
          } else if (grp.indices) {
            if (!grp.excluded || grp.excluded.size === 0) {
              for (let k = 0; k < needTake; k++) {
                selectedEntries.push(grp.buildEntry(grp.indices[needSkip + k]));
              }
            } else {
              let seen = 0;
              let taken = 0;
              for (let i = 0; i < grp.indices.length && taken < needTake; i++) {
                const lIdx = grp.indices[i];
                if (grp.excluded.has(lIdx)) continue;
                if (seen >= needSkip) {
                  selectedEntries.push(grp.buildEntry(lIdx));
                  taken++;
                }
                seen++;
              }
            }
          }
        }
        cursor = grpEnd;
      }
      void startIdxBase;
    }

    const pageItems = selectedEntries.map((item) => {
      const stats = analyticsByUrl.get(item.normalizedUrl) || {
        clicks: 0,
        views: 0,
        impressions: 0,
        searches: 0,
        unique_visitors: 0,
      };
      return {
        ...item,
        isActive: stateByUrl.get(item.normalizedUrl) ?? true,
        analytics: stats,
        seo: seoByUrl.get(item.normalizedUrl) || null,
        textContent: contentByUrl.get(item.normalizedUrl) || null,
      };
    });

    return NextResponse.json({
      success: true,
      isBusinessMode: isScopedBusiness,
      allowedVerticals: allowedBusinessVerticals ? Array.from(allowedBusinessVerticals) : null,
      summary: {
        totalLinks: totalUniverseLinks,
        filteredLinks: total,
        seoConfigured: seoByUrl.size,
        contentConfigured: contentByUrl.size,
        totalClicks: globalClicks,
        totalViews: globalViews,
        totalImpressions: globalImpressions,
      },
      items: pageItems,
      total,
      page: safePage,
      limit,
      pageCount,
    });
  } catch (err: unknown) {
    console.error("[PlatformAdmin seo-links GET] error:", err);
    const msg = err instanceof Error ? err.message : "Failed to fetch links";
    const status = msg.includes("Forbidden") || msg.includes("Unauthorized") ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureSeoLinkStatesTable();
    const scope = await resolveBusinessScopeContext(db, { req });
    const stateScopeId = scope.isBusinessMode && scope.businessId ? scope.businessId : 0;

    const body = await req.json();
    const rawUrl = String(body.url || "").trim();
    const isActive = body.is_active;

    if (!rawUrl || typeof isActive !== "boolean") {
      return NextResponse.json(
        { success: false, error: "url and is_active (boolean) are required." },
        { status: 400 }
      );
    }

    const normalizedUrl = normalizeSeoPageUrl(rawUrl);
    if (!normalizedUrl) {
      return NextResponse.json({ success: false, error: "Invalid URL." }, { status: 400 });
    }

    await db.query(
      `INSERT INTO seo_link_states (business_id, normalized_url, url, is_active, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (business_id, normalized_url)
       DO UPDATE SET
         url = EXCLUDED.url,
         is_active = EXCLUDED.is_active,
         updated_at = NOW()`,
      [stateScopeId, normalizedUrl, rawUrl, isActive]
    );

    return NextResponse.json({
      success: true,
      normalizedUrl,
      is_active: isActive,
    });
  } catch (err: unknown) {
    console.error("[PlatformAdmin seo-links PATCH] error:", err);
    const msg = err instanceof Error ? err.message : "Failed to update link status";
    const status = msg.includes("Forbidden") || msg.includes("Unauthorized") ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
