import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthUser, requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { isPlatformAdminUser, isPlatformFullAccess } from "@/lib/auth/permissions";
import { ensureFeatureSchema } from "@/lib/db/ensure-feature-schema";
import { ensureBusinessAdPreferencesTable, setBusinessAdActiveState } from "@/lib/db/business-ad-preferences";
import { resolveBusinessScopeContext, type BusinessScopeContext } from "@/lib/tenancy/business-scope";

async function authorizeAdsRequest(req: NextRequest, scope: BusinessScopeContext): Promise<NextResponse | null> {
  if (scope.isBusinessMode) {
    try {
      await requireBusinessOrPlatformAdmin(req);
      return null;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Forbidden: Admin access required";
      const status = msg.toLowerCase().includes("unauthorized") ? 401 : 403;
      return NextResponse.json({ error: msg }, { status });
    }
  }
  const user = await getAuthUser(req);
  if (!user?.id || (!isPlatformAdminUser(user) && !isPlatformFullAccess(user))) {
    return NextResponse.json({ error: "Platform Admin access required." }, { status: 403 });
  }
  return null;
}

function normalizeAdListingType(value?: string | null): string {
  const v = String(value || "general").trim().toLowerCase();
  const map: Record<string, string> = {
    all: "general",
    universal: "general",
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

export async function GET(req: NextRequest) {
  try {
    await ensureFeatureSchema();
    await ensureBusinessAdPreferencesTable();
    const scope = await resolveBusinessScopeContext(db, { req });
    const authError = await authorizeAdsRequest(req, scope);
    if (authError) return authError;

    const isScopedBusiness = Boolean(scope.isBusinessMode && scope.businessId);
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim();
    const adsType = searchParams.get("ads_type");
    const targetSection = searchParams.get("target_section");
    const status = searchParams.get("status");
    const institutionIdParam = searchParams.get("institution_id");

    const conditions: string[] = [];
    const params: unknown[] = [];

    let businessPrefJoin = "";
    let businessPrefSelect = "TRUE AS business_is_active";

    if (isScopedBusiness) {
      params.push(scope.scopeIds);
      const scopeIdsIdx = params.length;
      params.push(scope.businessId);
      const bizIdIdx = params.length;
      businessPrefJoin = `
      LEFT JOIN LATERAL (
        SELECT bap.is_active
        FROM business_ad_preferences bap
        WHERE bap.ad_id = ac.id
          AND bap.business_id = ANY($${scopeIdsIdx}::int[])
        ORDER BY (bap.business_id = $${bizIdIdx}) DESC, bap.updated_at DESC
        LIMIT 1
      ) bap ON TRUE`;
      businessPrefSelect = "COALESCE(bap.is_active, TRUE) AS business_is_active";
      conditions.push(`(COALESCE(ac.is_platform_ad, TRUE) = TRUE OR ac.institution_id = ANY($${scopeIdsIdx}::int[]))`);
    }

    if (search) {
      params.push(`%${search}%`);
      conditions.push(
        `(ac.title ILIKE $${params.length} OR COALESCE(ac.headline, '') ILIKE $${params.length} OR COALESCE(ac.institution_name, '') ILIKE $${params.length})`
      );
    }

    if (adsType && adsType !== "all") {
      params.push(adsType);
      conditions.push(`COALESCE(ac.ads_type, ac.placement_zone) = $${params.length}`);
    }

    if (targetSection && targetSection !== "all") {
      params.push(normalizeAdListingType(targetSection));
      conditions.push(
        `(LOWER(COALESCE(ac.target_section, ac.target_entity, 'general')) = $${params.length})`
      );
    }

    if (status && status !== "all") {
      if (isScopedBusiness && status === "active") {
        conditions.push(`(ac.status = 'active' AND COALESCE(bap.is_active, TRUE) = TRUE)`);
      } else if (isScopedBusiness && status === "paused") {
        conditions.push(`(ac.status = 'paused' OR COALESCE(bap.is_active, TRUE) = FALSE)`);
      } else {
        params.push(status);
        conditions.push(`ac.status = $${params.length}`);
      }
    }

    if (!isScopedBusiness && institutionIdParam && !isNaN(Number(institutionIdParam)) && institutionIdParam !== "all") {
      params.push(Number(institutionIdParam));
      conditions.push(`ac.institution_id = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const query = `
      SELECT
        ac.*,
        COALESCE(ac.is_platform_ad, TRUE) AS is_platform_ad,
        ${businessPrefSelect},
        COALESCE(ip.name, bp.name) AS profile_institution_name,
        COALESCE(ip.logo_url, bp.logo_url) AS institution_logo
      FROM ads_campaigns ac
      ${businessPrefJoin}
      LEFT JOIN institution_profiles ip ON ip.id = ac.institution_id
      LEFT JOIN business_profiles bp ON bp.id = ac.institution_id OR bp.institution_profile_id = ac.institution_id
      ${whereClause}
      ORDER BY ac.id DESC
    `;

    const res = await db.query(query, params);
    const ads = res.rows;

    let institutions: { id: number; name: string; city?: string | null; state?: string | null; logo_url?: string | null }[] = [];
    try {
      if (isScopedBusiness) {
        const bpRes = await db.query(
          `SELECT id, name, city, state, logo_url
           FROM business_profiles
           WHERE id = $1 OR institution_profile_id = $1
           ORDER BY (id = $1) DESC
           LIMIT 5`,
          [scope.businessId]
        );
        if (bpRes.rows.length > 0) {
          institutions = bpRes.rows;
        } else {
          const instRes = await db.query(
            `SELECT id, name, city, state, logo_url
             FROM institution_profiles
             WHERE id = ANY($1::int[])
             ORDER BY name ASC`,
            [scope.scopeIds]
          );
          institutions = instRes.rows || [];
        }
      } else {
        const instRes = await db.query(`
          SELECT id, name, city, state, logo_url
          FROM institution_profiles
          ORDER BY name ASC
          LIMIT 300
        `);
        institutions = instRes.rows || [];
      }
    } catch {
      institutions = [];
    }

    const totalCampaigns = ads.length;
    const activeCampaigns = isScopedBusiness
      ? ads.filter((a: { status?: string; business_is_active?: boolean }) => a.status === "active" && a.business_is_active !== false).length
      : ads.filter((a: { status?: string }) => a.status === "active").length;
    const totalImpressions = ads.reduce(
      (sum: number, a: { impressions?: string | number }) => sum + (Number(a.impressions) || 0),
      0
    );
    const totalClicks = ads.reduce(
      (sum: number, a: { clicks?: string | number }) => sum + (Number(a.clicks) || 0),
      0
    );
    const averageCtr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : "0.00";

    return NextResponse.json({
      success: true,
      isBusinessMode: isScopedBusiness,
      businessId: scope.businessId,
      businessName: scope.businessName,
      ads,
      institutions,
      stats: {
        total: totalCampaigns,
        active: activeCampaigns,
        impressions: totalImpressions,
        clicks: totalClicks,
        ctr: `${averageCtr}%`,
      },
    });
  } catch (error: unknown) {
    console.error("[Ads API GET Error]:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch ad campaigns" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureFeatureSchema();
    await ensureBusinessAdPreferencesTable();
    const scope = await resolveBusinessScopeContext(db, { req });
    const authError = await authorizeAdsRequest(req, scope);
    if (authError) return authError;

    const isScopedBusiness = Boolean(scope.isBusinessMode && scope.businessId);
    const body = await req.json();

    const {
      title,
      institution_id,
      institution_name,
      ads_type = "top",
      target_section = "general",
      appearance_scope = "all",
      target_city,
      target_area,
      target_location_id,
      target_location_label,
      target_latitude,
      target_longitude,
      radius_km = 0,
      target_business_category_id,
      target_business_category_name,
      target_category_id,
      target_category_name,
      target_subcategory_id,
      target_subcategory_name,
      image_url,
      creative_url,
      headline,
      description,
      cta_text = "Learn More",
      target_url,
      open_in_new_tab = true,
      start_datetime,
      end_datetime,
      max_impressions = 0,
      max_clicks = 0,
      status = "active",
    } = body;

    if (!title?.trim()) {
      return NextResponse.json({ error: "Campaign title is required" }, { status: 400 });
    }

    const resolvedInstitutionId = isScopedBusiness
      ? scope.businessId!
      : (institution_id ? Number(institution_id) : null);
    const resolvedInstitutionName = isScopedBusiness
      ? (institution_name?.trim() || scope.businessName || null)
      : (institution_name?.trim() || null);

    const finalSection = normalizeAdListingType(target_section);
    const finalImage =
      image_url?.trim() ||
      creative_url?.trim() ||
      "https://images.unsplash.com/photo-1557804506-669a67965ba0?w=1200&q=80";

    const res = await db.query(
      `
      INSERT INTO ads_campaigns (
        title,
        institution_id,
        institution_name,
        is_platform_ad,
        ads_type,
        placement_zone,
        target_section,
        target_entity,
        appearance_scope,
        target_city,
        target_area,
        target_location_id,
        target_location_label,
        target_latitude,
        target_longitude,
        radius_km,
        target_business_category_id,
        target_business_category_name,
        target_category_id,
        target_category_name,
        target_subcategory_id,
        target_subcategory_name,
        image_url,
        creative_url,
        headline,
        description,
        cta_text,
        target_url,
        open_in_new_tab,
        start_datetime,
        end_datetime,
        start_date,
        end_date,
        max_impressions,
        max_clicks,
        impressions,
        clicks,
        status,
        created_at,
        updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22,
        $23, $24, $25, $26, $27, $28, $29, $30::timestamp, $31::timestamp, $32::date, $33::date, $34, $35, 0, 0, $36, NOW(), NOW()
      ) RETURNING *;
      `,
      [
        title.trim(),
        resolvedInstitutionId,
        resolvedInstitutionName,
        !isScopedBusiness,
        ads_type || "top",
        ads_type || "top",
        finalSection,
        finalSection,
        appearance_scope || "all",
        target_city?.trim() || null,
        target_area?.trim() || null,
        target_location_id ? Number(target_location_id) : null,
        target_location_label?.trim() || null,
        target_latitude !== undefined && target_latitude !== null && target_latitude !== ""
          ? Number(target_latitude)
          : null,
        target_longitude !== undefined && target_longitude !== null && target_longitude !== ""
          ? Number(target_longitude)
          : null,
        Number(radius_km) > 0 ? Number(radius_km) : 0,
        target_business_category_id ? Number(target_business_category_id) : null,
        target_business_category_name?.trim() || null,
        target_category_id ? Number(target_category_id) : null,
        target_category_name?.trim() || null,
        target_subcategory_id ? Number(target_subcategory_id) : null,
        target_subcategory_name?.trim() || null,
        finalImage,
        finalImage,
        headline?.trim() || null,
        description?.trim() || null,
        cta_text?.trim() || "Learn More",
        target_url?.trim() || "#",
        Boolean(open_in_new_tab),
        start_datetime ? new Date(start_datetime) : new Date(),
        end_datetime ? new Date(end_datetime) : null,
        start_datetime ? new Date(start_datetime) : new Date(),
        end_datetime ? new Date(end_datetime) : null,
        parseInt(String(max_impressions)) || 0,
        parseInt(String(max_clicks)) || 0,
        status || "active",
      ]
    );

    return NextResponse.json({ success: true, ad: res.rows[0] });
  } catch (error: unknown) {
    console.error("[Ads API POST Error]:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create ad campaign" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureFeatureSchema();
    await ensureBusinessAdPreferencesTable();
    const scope = await resolveBusinessScopeContext(db, { req });
    const authError = await authorizeAdsRequest(req, scope);
    if (authError) return authError;

    const isScopedBusiness = Boolean(scope.isBusinessMode && scope.businessId);
    if (!isScopedBusiness || !scope.businessId) {
      return NextResponse.json(
        { error: "Per-business advertisement activation is only available in business mode." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const adId = Number(body?.id);
    if (!Number.isInteger(adId) || adId <= 0 || typeof body?.is_active !== "boolean") {
      return NextResponse.json({ error: "Valid ad id and boolean is_active are required" }, { status: 400 });
    }

    const existingRes = await db.query(
      `SELECT id, COALESCE(is_platform_ad, TRUE) AS is_platform_ad, institution_id
       FROM ads_campaigns
       WHERE id = $1 AND (COALESCE(is_platform_ad, TRUE) = TRUE OR institution_id = ANY($2::int[]))
       LIMIT 1`,
      [adId, scope.scopeIds]
    );
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    const actor = await getAuthUser(req).catch(() => null);
    const pref = await setBusinessAdActiveState({
      businessId: scope.businessId,
      adId,
      isActive: body.is_active,
      updatedBy: actor?.id ?? null,
    });

    if (existingRes.rows[0].is_platform_ad === false && scope.scopeIds.includes(Number(existingRes.rows[0].institution_id))) {
      await db.query(
        `UPDATE ads_campaigns SET status = $1, updated_at = NOW() WHERE id = $2`,
        [body.is_active ? "active" : "paused", adId]
      );
    }

    return NextResponse.json({
      success: true,
      ad_id: pref.ad_id,
      business_id: pref.business_id,
      business_is_active: pref.is_active,
    });
  } catch (error: unknown) {
    console.error("[Ads API PATCH Error]:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update business ad preference" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    await ensureFeatureSchema();
    await ensureBusinessAdPreferencesTable();
    const scope = await resolveBusinessScopeContext(db, { req });
    const authError = await authorizeAdsRequest(req, scope);
    if (authError) return authError;

    const isScopedBusiness = Boolean(scope.isBusinessMode && scope.businessId);
    const body = await req.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: "Ad ID is required for update" }, { status: 400 });
    }

    const existingRes = await db.query(
      isScopedBusiness
        ? `SELECT * FROM ads_campaigns WHERE id = $1 AND (COALESCE(is_platform_ad, TRUE) = TRUE OR institution_id = ANY($2::int[])) LIMIT 1`
        : `SELECT * FROM ads_campaigns WHERE id = $1 LIMIT 1`,
      isScopedBusiness ? [Number(id), scope.scopeIds] : [Number(id)]
    );
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }
    const existing = existingRes.rows[0];
    if (isScopedBusiness && existing.is_platform_ad !== false) {
      return NextResponse.json(
        { error: "Platform advertisements cannot be edited in business mode; you can deactivate them for your business." },
        { status: 403 }
      );
    }

    const finalSection =
      body.target_section !== undefined
        ? normalizeAdListingType(body.target_section)
        : existing.target_section || existing.target_entity || "general";
    const finalAdsType = body.ads_type !== undefined ? body.ads_type : existing.ads_type || "top";
    const finalImage =
      body.image_url !== undefined || body.creative_url !== undefined
        ? body.image_url?.trim() || body.creative_url?.trim() || existing.image_url
        : existing.image_url || existing.creative_url;
    const finalStart =
      body.start_datetime !== undefined
        ? body.start_datetime
          ? new Date(body.start_datetime)
          : null
        : existing.start_datetime;
    const finalEnd =
      body.end_datetime !== undefined
        ? body.end_datetime
          ? new Date(body.end_datetime)
          : null
        : existing.end_datetime;

    const res = await db.query(
      `
      UPDATE ads_campaigns
      SET
        title = $1,
        institution_id = $2,
        institution_name = $3,
        ads_type = $4,
        placement_zone = $5,
        target_section = $6,
        target_entity = $7,
        appearance_scope = $8,
        target_city = $9,
        target_area = $10,
        target_location_id = $11,
        target_location_label = $12,
        target_latitude = $13,
        target_longitude = $14,
        radius_km = $15,
        target_business_category_id = $16,
        target_business_category_name = $17,
        target_category_id = $18,
        target_category_name = $19,
        target_subcategory_id = $20,
        target_subcategory_name = $21,
        image_url = $22,
        creative_url = $23,
        headline = $24,
        description = $25,
        cta_text = $26,
        target_url = $27,
        open_in_new_tab = $28,
        start_datetime = $29::timestamp,
        end_datetime = $30::timestamp,
        start_date = $31::date,
        end_date = $32::date,
        max_impressions = $33,
        max_clicks = $34,
        status = $35,
        updated_at = NOW()
      WHERE id = $36
      RETURNING *;
      `,
      [
        body.title !== undefined ? String(body.title).trim() : existing.title,
        isScopedBusiness
          ? (existing.institution_id ?? scope.businessId)
          : body.institution_id !== undefined
            ? body.institution_id
              ? Number(body.institution_id)
              : null
            : existing.institution_id,
        body.institution_name !== undefined
          ? body.institution_name?.trim() || (isScopedBusiness ? scope.businessName : null)
          : existing.institution_name,
        finalAdsType,
        finalAdsType,
        finalSection,
        finalSection,
        body.appearance_scope !== undefined ? body.appearance_scope || "all" : existing.appearance_scope || "all",
        body.target_city !== undefined ? body.target_city?.trim() || null : existing.target_city,
        body.target_area !== undefined ? body.target_area?.trim() || null : existing.target_area,
        body.target_location_id !== undefined
          ? body.target_location_id
            ? Number(body.target_location_id)
            : null
          : existing.target_location_id,
        body.target_location_label !== undefined
          ? body.target_location_label?.trim() || null
          : existing.target_location_label,
        body.target_latitude !== undefined
          ? body.target_latitude !== null && body.target_latitude !== ""
            ? Number(body.target_latitude)
            : null
          : existing.target_latitude,
        body.target_longitude !== undefined
          ? body.target_longitude !== null && body.target_longitude !== ""
            ? Number(body.target_longitude)
            : null
          : existing.target_longitude,
        body.radius_km !== undefined
          ? Number(body.radius_km) > 0
            ? Number(body.radius_km)
            : 0
          : Number(existing.radius_km) || 0,
        body.target_business_category_id !== undefined
          ? body.target_business_category_id
            ? Number(body.target_business_category_id)
            : null
          : existing.target_business_category_id,
        body.target_business_category_name !== undefined
          ? body.target_business_category_name?.trim() || null
          : existing.target_business_category_name,
        body.target_category_id !== undefined
          ? body.target_category_id
            ? Number(body.target_category_id)
            : null
          : existing.target_category_id,
        body.target_category_name !== undefined
          ? body.target_category_name?.trim() || null
          : existing.target_category_name,
        body.target_subcategory_id !== undefined
          ? body.target_subcategory_id
            ? Number(body.target_subcategory_id)
            : null
          : existing.target_subcategory_id,
        body.target_subcategory_name !== undefined
          ? body.target_subcategory_name?.trim() || null
          : existing.target_subcategory_name,
        finalImage,
        finalImage,
        body.headline !== undefined ? body.headline?.trim() || null : existing.headline,
        body.description !== undefined ? body.description?.trim() || null : existing.description,
        body.cta_text !== undefined ? body.cta_text?.trim() || "Learn More" : existing.cta_text,
        body.target_url !== undefined ? body.target_url?.trim() || "#" : existing.target_url,
        body.open_in_new_tab !== undefined ? Boolean(body.open_in_new_tab) : existing.open_in_new_tab,
        finalStart,
        finalEnd,
        finalStart,
        finalEnd,
        body.max_impressions !== undefined
          ? parseInt(String(body.max_impressions)) || 0
          : existing.max_impressions,
        body.max_clicks !== undefined ? parseInt(String(body.max_clicks)) || 0 : existing.max_clicks,
        body.status !== undefined ? body.status : existing.status,
        Number(id),
      ]
    );

    return NextResponse.json({ success: true, ad: res.rows[0] });
  } catch (error: unknown) {
    console.error("[Ads API PUT Error]:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update ad campaign" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureFeatureSchema();
    const scope = await resolveBusinessScopeContext(db, { req });
    const authError = await authorizeAdsRequest(req, scope);
    if (authError) return authError;

    const isScopedBusiness = Boolean(scope.isBusinessMode && scope.businessId);
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Ad ID is required" }, { status: 400 });
    }

    if (isScopedBusiness) {
      const checkRes = await db.query(
        `SELECT id, COALESCE(is_platform_ad, TRUE) AS is_platform_ad, institution_id
         FROM ads_campaigns
         WHERE id = $1
           AND (COALESCE(is_platform_ad, TRUE) = TRUE OR institution_id = ANY($2::int[]))
         LIMIT 1`,
        [Number(id), scope.scopeIds]
      );
      if (checkRes.rows.length === 0) {
        return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
      }
      if (checkRes.rows[0].is_platform_ad !== false) {
        return NextResponse.json(
          { error: "Platform advertisements cannot be deleted in business mode; you can deactivate them for your business." },
          { status: 403 }
        );
      }
    }

    const delRes = await db.query(
      isScopedBusiness
        ? "DELETE FROM ads_campaigns WHERE id = $1 AND COALESCE(is_platform_ad, TRUE) = FALSE AND institution_id = ANY($2::int[]) RETURNING id"
        : "DELETE FROM ads_campaigns WHERE id = $1 RETURNING id",
      isScopedBusiness ? [Number(id), scope.scopeIds] : [Number(id)]
    );
    if (delRes.rowCount === 0) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("[Ads API DELETE Error]:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete ad campaign" },
      { status: 500 }
    );
  }
}
