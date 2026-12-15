import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { ensurePlatformActivitiesTable } from "@/lib/queries/platform-activities";

const VALID_VERTICAL_TYPES = new Set([
  "business",
  "places",
  "place",
  "professional",
  "product",
  "service",
  "financial",
  "course",
  "job",
  "property",
  "vehicle",
  "event",
  "dish",
  "room",
]);

function normalizeTargetType(raw: unknown): string {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "place" || s === "places-to-visit") return "places";
  if (s === "products" || s === "shopping") return "product";
  if (s === "services") return "service";
  if (s === "professionals") return "professional";
  if (s === "courses") return "course";
  if (s === "jobs") return "job";
  if (s === "properties") return "property";
  if (s === "vehicles") return "vehicle";
  if (s === "events") return "event";
  if (s === "dishes") return "dish";
  if (s === "rooms") return "room";
  if (s === "businesses") return "business";
  return s;
}

export async function GET(req: NextRequest) {
  try {
    await ensurePlatformActivitiesTable();
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ success: true, data: [] });
    }

    const res = await db.query(
      `SELECT
         f.id,
         f.target_type,
         f.business_id,
         f.professional_id,
         f.product_id,
         f.service_id,
         f.program_id,
         COALESCE(
           NULLIF(f.metadata->>'entity_id', ''),
           CASE
             WHEN f.target_type = 'business' OR f.target_type = 'places' THEN f.business_id::text
             WHEN f.target_type = 'professional' THEN f.professional_id::text
             WHEN f.target_type = 'product' THEN f.product_id::text
             WHEN f.target_type = 'service' OR f.target_type = 'financial' THEN f.service_id::text
             WHEN f.target_type = 'course' THEN f.program_id::text
             ELSE COALESCE(f.product_id, f.service_id, f.program_id, f.professional_id, f.business_id)::text
           END
         ) AS entity_id,
         COALESCE(NULLIF(f.title, ''), f.metadata->>'title', prod.title, bprod.custom_name, srv.title, bsvc.custom_title, prog.title, pp.name, bp.name) AS title,
         COALESCE(f.metadata->>'subtitle', f.metadata->>'business_name', bp.name, pp.profession_type) AS subtitle,
         COALESCE(f.metadata->>'image_url', prod.image_url, bprod.custom_image_url, srv.image_url, prog.thumbnail_url, pp.avatar_url, bp.logo_url, bp.banner_url, ip.logo_url) AS image_url,
         COALESCE(NULLIF(f.source_url, ''), f.metadata->>'target_url') AS target_url,
         COALESCE(f.metadata->>'price', CASE WHEN f.amount > 0 THEN f.amount::text ELSE NULL END) AS price,
         f.metadata,
         f.created_at,
         COALESCE(bp.name, f.metadata->>'business_name') AS business_name,
         bp.slug AS business_slug,
         bp.city AS business_city,
         bp.business_type,
         COALESCE(
           NULLIF(TRIM(bp.logo_url), ''),
           NULLIF(TRIM(bp.banner_url), ''),
           NULLIF(TRIM(ip.logo_url), '')
         ) AS business_logo,
         pp.name AS professional_name,
         pp.slug AS professional_slug,
         pp.city AS professional_city,
         pp.profession_type,
         pp.avatar_url AS professional_avatar,
         COALESCE(prod.title, bprod.custom_name) AS product_name,
         prod.slug AS product_slug,
         COALESCE(prod.image_url, bprod.custom_image_url) AS product_image,
         COALESCE(srv.title, bsvc.custom_title) AS service_name,
         srv.slug AS service_slug,
         srv.image_url AS service_image
       FROM platform_activities f
       LEFT JOIN business_profiles bp ON bp.id = f.business_id
       LEFT JOIN institution_profiles ip ON ip.id = bp.institution_profile_id
       LEFT JOIN professional_profiles pp ON pp.id = f.professional_id
       LEFT JOIN products prod ON prod.id = f.product_id
       LEFT JOIN business_products bprod ON bprod.id = f.product_id
       LEFT JOIN services srv ON srv.id = f.service_id
       LEFT JOIN business_services bsvc ON bsvc.id = f.service_id
       LEFT JOIN institution_programs prog ON prog.id = f.program_id
       WHERE f.record_type = 'favorite' AND f.user_id = $1
       ORDER BY f.id DESC`,
      [user.id]
    );

    return NextResponse.json({ success: true, data: res.rows });
  } catch (err: unknown) {
    console.error("[favorites GET] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load favorites" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensurePlatformActivitiesTable();
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Please log in to save favorites" }, { status: 401 });
    }

    const body = await req.json();
    const rawTargetType = normalizeTargetType(body.targetType || body.entity_type);
    if (!rawTargetType || !VALID_VERTICAL_TYPES.has(rawTargetType)) {
      return NextResponse.json({ error: "Valid targetType is required" }, { status: 400 });
    }

    const numericOrNull = (val: unknown): number | null => {
      const n = Number(val);
      return Number.isInteger(n) && n > 0 ? n : null;
    };

    const rawTargetId =
      body.targetId ??
      body.entity_id ??
      body.businessId ??
      body.professionalId ??
      body.productId ??
      body.serviceId ??
      body.courseId;

    const entityIdStr = rawTargetId !== undefined && rawTargetId !== null ? String(rawTargetId).trim() : "";

    const businessId = numericOrNull(body.businessId) ?? (rawTargetType === "business" || rawTargetType === "places" ? numericOrNull(entityIdStr) : null);
    const professionalId = numericOrNull(body.professionalId) ?? (rawTargetType === "professional" ? numericOrNull(entityIdStr) : null);
    const productId = numericOrNull(body.productId) ?? (rawTargetType === "product" ? numericOrNull(entityIdStr) : null);
    const serviceId = numericOrNull(body.serviceId) ?? (rawTargetType === "service" || rawTargetType === "financial" ? numericOrNull(entityIdStr) : null);
    const programId = numericOrNull(body.courseId) ?? (rawTargetType === "course" ? numericOrNull(entityIdStr) : null);

    const existing = await db.query(
      `SELECT id FROM platform_activities
       WHERE record_type = 'favorite'
         AND user_id = $1
         AND LOWER(target_type) = $2
         AND (
           ($3::text <> '' AND metadata->>'entity_id' = $3)
           OR ($4::int IS NOT NULL AND business_id = $4)
           OR ($5::int IS NOT NULL AND professional_id = $5)
           OR ($6::int IS NOT NULL AND product_id = $6)
           OR ($7::int IS NOT NULL AND service_id = $7)
           OR ($8::int IS NOT NULL AND program_id = $8)
         )
       LIMIT 1`,
      [user.id, rawTargetType, entityIdStr, businessId, professionalId, productId, serviceId, programId]
    );

    if (existing.rows.length > 0) {
      await db.query(`DELETE FROM platform_activities WHERE id = $1`, [existing.rows[0].id]);
      return NextResponse.json({ success: true, saved: false, message: "Removed from saved favorites" });
    }

    const title = typeof body.title === "string" ? body.title.trim().slice(0, 490) : null;
    const subtitle = typeof body.subtitle === "string" ? body.subtitle.trim().slice(0, 255) : null;
    const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : null;
    const targetUrl = typeof body.targetUrl === "string" ? body.targetUrl.trim() : null;
    const businessName = typeof body.businessName === "string" ? body.businessName.trim() : null;
    const numericPrice = body.price !== undefined && body.price !== null && !isNaN(Number(body.price)) ? Number(body.price) : 0;

    const meta = {
      entity_id: entityIdStr || String(businessId || professionalId || productId || serviceId || programId || ""),
      title,
      subtitle,
      image_url: imageUrl,
      target_url: targetUrl,
      price: body.price !== undefined && body.price !== null ? String(body.price) : null,
      business_id: businessId,
      business_name: businessName,
    };

    const res = await db.query(
      `INSERT INTO platform_activities (
         record_type, user_id, target_type, business_id, professional_id, product_id, service_id, program_id,
         title, amount, source_url, metadata, status, created_at, updated_at
       ) VALUES ('favorite', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, 'active', NOW(), NOW())
       RETURNING *`,
      [
        user.id,
        rawTargetType,
        businessId,
        professionalId,
        productId,
        serviceId,
        programId,
        title,
        numericPrice,
        targetUrl,
        JSON.stringify(meta),
      ]
    );

    return NextResponse.json({ success: true, saved: true, data: res.rows[0], message: "Saved to your favorites!" });
  } catch (err: unknown) {
    console.error("[favorites POST] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to toggle favorite" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensurePlatformActivitiesTable();
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id || !Number.isInteger(id)) {
      return NextResponse.json({ error: "Valid favorite ID is required" }, { status: 400 });
    }

    await db.query(
      `DELETE FROM platform_activities WHERE id = $1 AND record_type = 'favorite' AND user_id = $2`,
      [id, user.id]
    );

    return NextResponse.json({ success: true, message: "Removed from favorites" });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete favorite" },
      { status: 500 }
    );
  }
}
