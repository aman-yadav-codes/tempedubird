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
import { slugify } from "@/lib/utils/seo-slug";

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
  if (l) return `${meta.prefix}/in-${l}`;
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
    // MODE 2: Paginated Master Links List with Stats & Status
    // =========================================================
    const verticalFilter = (searchParams.get("vertical") || "all").trim().toLowerCase();
    const kindFilter = (searchParams.get("kind") || "all").trim().toLowerCase();
    const configuredFilter = (searchParams.get("configured") || "all").trim().toLowerCase();
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit")) || 50));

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

    const [catRes, locRes, seoRes, contentRes, linkStatesRes, analyticsRes, catPrefMap, locPrefMap] = await Promise.all([
      db
        .query(
          `SELECT id, name, slug, category_type, parent_id, COALESCE(is_seo_active, TRUE) AS is_seo_active
           FROM categories
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND COALESCE(is_active, TRUE) = TRUE
             ${isScopedBusiness ? "" : "AND COALESCE(is_seo_active, TRUE) = TRUE"}
             AND NULLIF(TRIM(slug), '') IS NOT NULL
             AND (parent_id IS NULL OR (category_type = 'places' AND parent_id = 9652))${catScopeWhere}
           ORDER BY name ASC`,
          catScopeParams
        )
        .catch(() => ({ rows: [] as Array<{ id: number; name: string; slug: string; category_type: string; parent_id: number | null; is_seo_active: boolean }> })),
      db
        .query(
          `SELECT id, name, slug, type, COALESCE(is_seo_active, TRUE) AS is_seo_active
           FROM locations
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND COALESCE(is_active, TRUE) = TRUE
             ${isScopedBusiness ? "" : "AND COALESCE(is_seo_active, TRUE) = TRUE"}
             AND type IN ('state', 'city')${locScopeWhere}
           ORDER BY CASE WHEN type = 'city' THEN 1 ELSE 2 END, name ASC`,
          locScopeParams
        )
        .catch(() => ({ rows: [] as Array<{ id: number; name: string; slug: string; type: string; is_seo_active: boolean }> })),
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
    ]);

    const effectiveCats = isScopedBusiness
      ? catRes.rows.filter((c) => (catPrefMap.has(Number(c.id)) ? catPrefMap.get(Number(c.id))! : c.is_seo_active !== false))
      : catRes.rows;
    const effectiveLocs = isScopedBusiness
      ? locRes.rows.filter((l) => (locPrefMap.has(Number(l.id)) ? locPrefMap.get(Number(l.id))! : l.is_seo_active !== false))
      : locRes.rows;

    // Index link active/inactive overrides
    const stateByUrl = new Map<string, boolean>();
    for (const row of linkStatesRes.rows) {
      if (row.normalized_url) {
        stateByUrl.set(String(row.normalized_url).toLowerCase(), Boolean(row.is_active));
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
    const cleanLocations: Array<{ id: number; name: string; slug: string; type: string }> = [];
    const seenLocSlugs = new Set<string>();
    for (const loc of effectiveLocs) {
      const locSlug = (loc.slug || slugify(loc.name) || "").trim().toLowerCase();
      if (!locSlug || seenLocSlugs.has(locSlug)) continue;
      seenLocSlugs.add(locSlug);
      cleanLocations.push({ id: loc.id, name: loc.name, slug: locSlug, type: loc.type });
    }

    interface LinkEntry {
      url: string;
      normalizedUrl: string;
      label: string;
      vertical: string;
      verticalLabel: string;
      kind: "vertical" | "category" | "location" | "category_location" | "custom";
    }

    const allLinks: LinkEntry[] = [];
    const seenUrls = new Set<string>();

    const pushLink = (entry: LinkEntry) => {
      if (!entry.normalizedUrl || seenUrls.has(entry.normalizedUrl)) return;
      seenUrls.add(entry.normalizedUrl);
      allLinks.push(entry);
    };

    if (isScopedBusiness) {
      pushLink({
        url: "/",
        normalizedUrl: "/",
        label: `${scope.businessName || "Business Website"} (Home Page)`,
        vertical: "business",
        verticalLabel: "Storefront / Website",
        kind: "custom",
      });
      if (scope.businessSlug) {
        const storefrontPath = `/business/${scope.businessSlug}`;
        pushLink({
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
        pushLink({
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
      pushLink({
        url: vp.url,
        normalizedUrl: normalizeSeoPageUrl(vp.url),
        label: vp.label,
        vertical: vp.vertical,
        verticalLabel: vp.verticalLabel,
        kind: "vertical",
      });
    }

    // 2. Active Category URLs + Category x Location URLs
    for (const cat of effectiveCats) {
      const rawType = String(cat.category_type || "business").toLowerCase().trim();
      const vMeta = VERTICAL_MAP[rawType] || (cat.parent_id === 9652 ? VERTICAL_MAP.places : VERTICAL_MAP.business);
      if (allowedBusinessVerticals && !allowedBusinessVerticals.has(vMeta.key)) continue;
      const catSlug = String(cat.slug || "").trim().toLowerCase();
      if (!catSlug) continue;

      const catUrl = buildCanonicalSeoPath(vMeta, catSlug);
      pushLink({
        url: catUrl,
        normalizedUrl: normalizeSeoPageUrl(catUrl),
        label: `${cat.name} (${vMeta.label})`,
        vertical: vMeta.key,
        verticalLabel: vMeta.label,
        kind: "category",
      });

      for (const loc of cleanLocations) {
        const comboUrl = buildCanonicalSeoPath(vMeta, catSlug, loc.slug);
        pushLink({
          url: comboUrl,
          normalizedUrl: normalizeSeoPageUrl(comboUrl),
          label: `${cat.name} in ${loc.name}`,
          vertical: vMeta.key,
          verticalLabel: vMeta.label,
          kind: "category_location",
        });
      }
    }

    // 3. Active Vertical x Location URLs
    const locationVerticals = Object.values(VERTICAL_MAP).filter(
      (v, idx, arr) =>
        arr.findIndex((x) => x.key === v.key) === idx &&
        (!allowedBusinessVerticals || allowedBusinessVerticals.has(v.key))
    );
    for (const vMeta of locationVerticals) {
      for (const loc of cleanLocations) {
        const locUrl = buildCanonicalSeoPath(vMeta, undefined, loc.slug);
        pushLink({
          url: locUrl,
          normalizedUrl: normalizeSeoPageUrl(locUrl),
          label: `${vMeta.label} in ${loc.name}`,
          vertical: vMeta.key,
          verticalLabel: vMeta.label,
          kind: "location",
        });
      }
    }

    // 4. Saved structured custom URLs from seo_meta_tags & seo_page_text_contents (exclude query-string URLs)
    for (const [normUrl, seoRow] of seoByUrl.entries()) {
      if (normUrl.includes("?")) continue;
      if (!seenUrls.has(normUrl)) {
        pushLink({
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
      if (normUrl.includes("?")) continue;
      if (!seenUrls.has(normUrl)) {
        pushLink({
          url: String(contentRow.page_url || normUrl).split("?")[0],
          normalizedUrl: normUrl,
          label: String(contentRow.heading || normUrl),
          vertical: "custom",
          verticalLabel: "Custom / Content",
          kind: "custom",
        });
      }
    }

    // Apply filters
    const filtered = allLinks.filter((item) => {
      if (verticalFilter !== "all" && item.vertical !== verticalFilter) return false;
      if (kindFilter !== "all" && item.kind !== kindFilter) return false;
      const hasSeo = seoByUrl.has(item.normalizedUrl);
      const hasContent = contentByUrl.has(item.normalizedUrl);
      const isActive = stateByUrl.get(item.normalizedUrl) ?? true;
      if (configuredFilter === "seo" && !hasSeo) return false;
      if (configuredFilter === "content" && !hasContent) return false;
      if (configuredFilter === "either" && !hasSeo && !hasContent) return false;
      if (configuredFilter === "active" && !isActive) return false;
      if (configuredFilter === "inactive" && isActive) return false;
      if (search) {
        const hay = `${item.url} ${item.label} ${item.verticalLabel}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const pageCount = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, pageCount);
    const startIdx = (safePage - 1) * limit;
    const pageItems = filtered.slice(startIdx, startIdx + limit).map((item) => {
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
        totalLinks: allLinks.length,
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
