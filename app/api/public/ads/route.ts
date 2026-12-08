import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { ensureFeatureSchema } from "@/lib/db/ensure-feature-schema";
import { ensureBusinessAdPreferencesTable } from "@/lib/db/business-ad-preferences";
import { handleDatabaseApiError } from "@/lib/db/api-error";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

export const dynamic = "force-dynamic";

function normalizeSection(raw?: string | null): string {
  const v = String(raw || "general").trim().toLowerCase();
  const map: Record<string, string> = {
    all: "general",
    properties: "property",
    vehicles: "vehicle",
    events: "event",
    rooms: "room",
    dishes: "dish",
    courses: "course",
    jobs: "job",
    services: "service",
    products: "product",
    professionals: "professional",
    businesses: "business",
    finance: "financial",
    place: "places",
    institutes: "institute",
    teachers: "teacher",
    exams: "exam",
    blogs: "blog",
  };
  return map[v] || v || "general";
}

function normalizeNullableInt(raw?: string | null): number | null {
  if (!raw || raw === "all" || raw === "null") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function normalizeNullableFloat(raw?: string | null): number | null {
  if (!raw || raw === "null") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function GET(req: NextRequest) {
  try {
    await ensureFeatureSchema();
    await ensureBusinessAdPreferencesTable();
    const { searchParams } = new URL(req.url);
    const explicitBusinessId = normalizeNullableInt(
      searchParams.get("businessId") || searchParams.get("business_id")
    );
    const explicitInstitutionId = normalizeNullableInt(
      searchParams.get("institutionId") || searchParams.get("institution_id")
    );
    const scope = await resolveBusinessScopeContext(db, {
      explicitBusinessId,
      explicitInstitutionId,
    });

    const section = normalizeSection(searchParams.get("section"));
    const placement = (searchParams.get("placement") || searchParams.get("slot") || "all").trim().toLowerCase();
    const pageKind = (searchParams.get("pageKind") || "all").trim().toLowerCase();

    const visitorCity = (searchParams.get("city") || "").trim().toLowerCase();
    const visitorArea = (searchParams.get("area") || "").trim().toLowerCase();
    let visitorLat = normalizeNullableFloat(searchParams.get("lat"));
    let visitorLng = normalizeNullableFloat(searchParams.get("lng"));

    const bizCategoryId = normalizeNullableInt(searchParams.get("businessCategoryId"));
    const categoryId = normalizeNullableInt(searchParams.get("categoryId"));
    const subcategoryId = normalizeNullableInt(searchParams.get("subcategoryId"));

    // Resolve coordinates for city/area when browser/listing did not pass explicit lat/lng
    if ((visitorLat === null || visitorLng === null) && (visitorArea || visitorCity)) {
      try {
        const lookupName = visitorArea || visitorCity;
        const locRes = await db.query(
          `SELECT latitude, longitude
           FROM locations
           WHERE is_deleted = FALSE
             AND latitude IS NOT NULL
             AND longitude IS NOT NULL
             AND LOWER(name) = $1
           ORDER BY CASE WHEN type = 'area' THEN 0 ELSE 1 END ASC
           LIMIT 1`,
          [lookupName]
        );
        if (locRes.rows[0]) {
          visitorLat = Number(locRes.rows[0].latitude);
          visitorLng = Number(locRes.rows[0].longitude);
        }
      } catch {
        // Optional lookup failure does not block ad delivery
      }
    }

    const conditions: string[] = [
      `status = 'active'`,
      `(start_datetime IS NULL OR start_datetime <= NOW())`,
      `(end_datetime IS NULL OR end_datetime >= NOW())`,
      `(max_impressions = 0 OR impressions < max_impressions)`,
      `(max_clicks = 0 OR clicks < max_clicks)`,
    ];
    const params: unknown[] = [section];

    if (scope.isBusinessMode && scope.scopeIds.length > 0) {
      params.push(scope.scopeIds);
      const scopeIdx = params.length;
      conditions.push(`(COALESCE(is_platform_ad, TRUE) = TRUE OR institution_id = ANY($${scopeIdx}::int[]))`);
      conditions.push(`NOT EXISTS (
        SELECT 1
        FROM business_ad_preferences bap
        WHERE bap.ad_id = ads_campaigns.id
          AND bap.business_id = ANY($${scopeIdx}::int[])
          AND bap.is_active = FALSE
      )`);
    }

    // Listing type match or Universal
    conditions.push(
      `(LOWER(COALESCE(target_section, target_entity, 'general')) = $1 OR LOWER(COALESCE(target_section, target_entity, '')) IN ('general', 'all'))`
    );

    // Placement spot match ("top", "middle", "right_sidebar") or "all"
    if (placement !== "all") {
      params.push(placement);
      conditions.push(
        `(LOWER(COALESCE(ads_type, placement_zone, 'top')) = $${params.length} OR LOWER(COALESCE(ads_type, placement_zone, '')) = 'all')`
      );
    }

    // Appearance scope ("all"/"both", "listing_page", "detail_page")
    if (pageKind === "listing") {
      conditions.push(`COALESCE(appearance_scope, 'all') IN ('all', 'both', 'listing_page')`);
    } else if (pageKind === "detail") {
      conditions.push(`COALESCE(appearance_scope, 'all') IN ('all', 'both', 'detail_page')`);
    }

    // Category / Subcategory / Business Category context filtering
    if (bizCategoryId !== null) {
      params.push(bizCategoryId);
      conditions.push(`(target_business_category_id IS NULL OR target_business_category_id = $${params.length})`);
    }
    if (categoryId !== null) {
      params.push(categoryId);
      conditions.push(`(target_category_id IS NULL OR target_category_id = $${params.length})`);
    }
    if (subcategoryId !== null) {
      params.push(subcategoryId);
      conditions.push(`(target_subcategory_id IS NULL OR target_subcategory_id = $${params.length})`);
    }

    // City / Area / Radius location matching
    const locConditions: string[] = [
      `(COALESCE(TRIM(target_city), '') = '' AND COALESCE(TRIM(target_area), '') = '' AND COALESCE(radius_km, 0) <= 0)`,
    ];

    if (visitorCity) {
      params.push(visitorCity);
      const cityIdx = params.length;
      if (visitorArea) {
        params.push(visitorArea);
        const areaIdx = params.length;
        locConditions.push(
          `(LOWER(TRIM(COALESCE(target_city, ''))) = $${cityIdx} AND (COALESCE(TRIM(target_area), '') = '' OR LOWER(TRIM(COALESCE(target_area, ''))) = $${areaIdx}))`
        );
      } else {
        locConditions.push(
          `(LOWER(TRIM(COALESCE(target_city, ''))) = $${cityIdx} AND COALESCE(TRIM(target_area), '') = '')`
        );
        locConditions.push(`(LOWER(TRIM(COALESCE(target_city, ''))) = $${cityIdx})`);
      }
    }

    if (visitorArea) {
      params.push(visitorArea);
      locConditions.push(`(TRIM(COALESCE(target_area, '')) <> '' AND LOWER(TRIM(target_area)) = $${params.length})`);
    }

    if (visitorLat !== null && visitorLng !== null) {
      params.push(visitorLat);
      const latIdx = params.length;
      params.push(visitorLng);
      const lngIdx = params.length;
      locConditions.push(
        `(target_latitude IS NOT NULL AND target_longitude IS NOT NULL AND COALESCE(radius_km, 0) > 0 AND (
          6371 * acos(LEAST(1.0, GREATEST(-1.0,
            cos(radians($${latIdx})) * cos(radians(target_latitude)) * cos(radians(target_longitude) - radians($${lngIdx}))
            + sin(radians($${latIdx})) * sin(radians(target_latitude))
          )))
        ) <= radius_km)`
      );
    }

    conditions.push(`(${locConditions.join(" OR ")})`);

    const whereClause = `WHERE ${conditions.join(" AND ")}`;
    const query = `
      SELECT
        id,
        title,
        institution_id,
        institution_name,
        ads_type,
        placement_zone,
        target_section,
        target_entity,
        appearance_scope,
        target_city,
        target_area,
        target_location_label,
        radius_km,
        target_business_category_id,
        target_business_category_name,
        target_category_id,
        target_category_name,
        target_subcategory_id,
        target_subcategory_name,
        COALESCE(image_url, creative_url) AS image_url,
        COALESCE(image_url, creative_url) AS banner_image_url,
        headline,
        description,
        COALESCE(cta_text, 'Learn More') AS cta_text,
        COALESCE(cta_text, 'Learn More') AS call_to_action,
        COALESCE(target_url, '#') AS target_url,
        COALESCE(open_in_new_tab, true) AS open_in_new_tab,
        start_datetime,
        end_datetime,
        impressions,
        clicks
      FROM ads_campaigns
      ${whereClause}
      ORDER BY RANDOM()
      LIMIT 25
    `;

    const res = await db.query(query, params);
    const ads = res.rows;

    return NextResponse.json(
      {
        success: true,
        ads,
        primaryAd: ads[0] || null,
        ad: ads[0] || null,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  } catch (error: unknown) {
    console.warn("[Public Ads API GET Error]:", error instanceof Error ? error.message : error);
    return handleDatabaseApiError(error, "Failed to fetch ads");
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureFeatureSchema();
    const body = await req.json();
    const { id, event } = body;

    if (!id) {
      return NextResponse.json({ error: "Ad ID required" }, { status: 400 });
    }

    if (event === "click") {
      await db.query(`UPDATE ads_campaigns SET clicks = clicks + 1 WHERE id = $1`, [Number(id)]);
    } else {
      await db.query(`UPDATE ads_campaigns SET impressions = impressions + 1 WHERE id = $1`, [Number(id)]);
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.warn("[Public Ads Track Error]:", error instanceof Error ? error.message : error);
    return handleDatabaseApiError(error, "Failed to record ad event");
  }
}
