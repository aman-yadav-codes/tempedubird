import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { ensurePlatformActivitiesTable } from "@/lib/queries/platform-activities";

function normalizeEntityType(raw: string): string {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "institute") return "business";
  if (s === "teacher") return "professional";
  if (s === "products" || s === "shopping") return "product";
  if (s === "services") return "service";
  if (s === "courses") return "course";
  if (s === "jobs") return "job";
  if (s === "properties") return "property";
  if (s === "vehicles") return "vehicle";
  if (s === "events") return "event";
  if (s === "dishes") return "dish";
  if (s === "rooms") return "room";
  if (s === "place" || s === "places-to-visit") return "places";
  return s;
}

export async function GET(req: Request) {
  try {
    await ensurePlatformActivitiesTable();
    const user = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ success: true, data: [], authenticated: false });
    }

    const { searchParams } = new URL(req.url);
    const entityType = searchParams.get("type");
    const params: any[] = [user.id];

    let typeClause = "";
    if (entityType && entityType !== "all") {
      const normalized = normalizeEntityType(entityType);
      params.push(normalized);
      typeClause = `AND (LOWER(COALESCE(f.target_type, '')) = $2 OR LOWER(COALESCE(f.metadata->>'entity_type', '')) = $2)`;
    }

    const result = await db.query(
      `SELECT
         f.id,
         f.user_id,
         COALESCE(NULLIF(f.metadata->>'entity_type', ''), LOWER(f.target_type), 'business') AS entity_type,
         COALESCE(
           NULLIF(f.metadata->>'entity_id', ''),
           COALESCE(f.product_id, f.service_id, f.program_id, f.professional_id, f.business_id, f.institution_id)::text
         ) AS entity_id,
         COALESCE(NULLIF(f.title, ''), f.metadata->>'title') AS title,
         COALESCE(f.metadata->>'subtitle', f.metadata->>'business_name') AS subtitle,
         f.metadata->>'image_url' AS image_url,
         COALESCE(NULLIF(f.source_url, ''), f.metadata->>'target_url') AS target_url,
         f.metadata->>'badge' AS badge,
         COALESCE(f.metadata->>'price', CASE WHEN f.amount > 0 THEN f.amount::text ELSE NULL END) AS price,
         f.metadata,
         f.created_at
       FROM platform_activities f
       WHERE f.record_type = 'favorite'
         AND f.user_id = $1
         ${typeClause}
       ORDER BY f.id DESC`,
      params
    );

    return NextResponse.json({
      success: true,
      data: result.rows,
      authenticated: true,
    });
  } catch (err: any) {
    console.error("GET /api/favorites error:", err);
    return NextResponse.json({ error: err.message || "Failed to fetch favorites" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await ensurePlatformActivitiesTable();
    const user = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized. Please login to save favorites." }, { status: 401 });
    }

    const body = await req.json();
    const {
      entity_type,
      entity_id,
      title,
      subtitle,
      image_url,
      target_url,
      badge,
      price,
      metadata = {},
      action,
    } = body;

    if (!entity_type || entity_id === undefined || entity_id === null || entity_id === "") {
      return NextResponse.json({ error: "entity_type and entity_id are required" }, { status: 400 });
    }

    const rawType = String(entity_type).toLowerCase().trim();
    const normalizedType = normalizeEntityType(rawType);
    const normalizedId = String(entity_id).trim();
    const numericId = /^\d+$/.test(normalizedId) ? Number(normalizedId) : null;

    const existing = await db.query(
      `SELECT id FROM platform_activities
       WHERE record_type = 'favorite'
         AND user_id = $1
         AND (
           LOWER(COALESCE(target_type, '')) = $2
           OR LOWER(COALESCE(metadata->>'entity_type', '')) = $4
         )
         AND (
           COALESCE(metadata->>'entity_id', '') = $3
           OR ($5::int IS NOT NULL AND (
             (target_type IN ('business', 'places') AND business_id = $5)
             OR (target_type = 'professional' AND professional_id = $5)
             OR (target_type = 'product' AND product_id = $5)
             OR (target_type IN ('service', 'financial') AND service_id = $5)
             OR (target_type = 'course' AND program_id = $5)
           ))
         )
       LIMIT 1`,
      [user.id, normalizedType, normalizedId, rawType, numericId]
    );

    if (action === "toggle" && existing.rows.length > 0) {
      await db.query(`DELETE FROM platform_activities WHERE id = $1`, [existing.rows[0].id]);
      return NextResponse.json({
        success: true,
        favorited: false,
        message: "Removed from favorites",
      });
    }

    const meta = {
      ...(metadata && typeof metadata === "object" ? metadata : {}),
      entity_type: rawType,
      entity_id: normalizedId,
      title: title || null,
      subtitle: subtitle || null,
      image_url: image_url || null,
      target_url: target_url || null,
      badge: badge || null,
      price: price || null,
    };

    if (existing.rows.length > 0) {
      const upd = await db.query(
        `UPDATE platform_activities
         SET title = COALESCE($2, title),
             source_url = COALESCE($3, source_url),
             metadata = COALESCE(metadata, '{}'::jsonb) || $4::jsonb
         WHERE id = $1
         RETURNING id, user_id, target_type AS entity_type, metadata->>'entity_id' AS entity_id, title, metadata, created_at`,
        [existing.rows[0].id, title || null, target_url || null, JSON.stringify(meta)]
      );
      return NextResponse.json({
        success: true,
        favorited: true,
        data: upd.rows[0],
        message: "Saved to favorites",
      });
    }

    const businessId = normalizedType === "business" || normalizedType === "places" ? numericId : (Number(metadata?.business_id) || null);
    const professionalId = normalizedType === "professional" ? numericId : null;
    const productId = normalizedType === "product" ? numericId : null;
    const serviceId = normalizedType === "service" || normalizedType === "financial" ? numericId : null;
    const programId = normalizedType === "course" ? numericId : null;
    const numericPrice = price !== undefined && price !== null && !Number.isNaN(Number(String(price).replace(/[^0-9.]/g, "")))
      ? Number(String(price).replace(/[^0-9.]/g, ""))
      : 0;

    const ins = await db.query(
      `INSERT INTO platform_activities (
         record_type, target_type, user_id, business_id, professional_id, product_id, service_id, program_id,
         title, amount, source_url, status, metadata
       ) VALUES (
         'favorite', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active', $11::jsonb
       )
       RETURNING id, user_id, target_type AS entity_type, metadata->>'entity_id' AS entity_id, title, metadata, created_at`,
      [
        normalizedType,
        user.id,
        businessId,
        professionalId,
        productId,
        serviceId,
        programId,
        title || null,
        numericPrice,
        target_url || null,
        JSON.stringify(meta),
      ]
    );

    return NextResponse.json({
      success: true,
      favorited: true,
      data: ins.rows[0],
      message: "Added to favorites",
    });
  } catch (err: any) {
    console.error("POST /api/favorites error:", err);
    return NextResponse.json({ error: err.message || "Failed to update favorite" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    await ensurePlatformActivitiesTable();
    const user = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const entityType = searchParams.get("type") || searchParams.get("entity_type");
    const entityId = searchParams.get("entity_id");

    if (id) {
      await db.query(
        `DELETE FROM platform_activities WHERE id = $1 AND user_id = $2 AND record_type = 'favorite'`,
        [id, user.id]
      );
    } else if (entityType && entityId) {
      const normalized = normalizeEntityType(entityType);
      const rawType = entityType.toLowerCase().trim();
      const eid = String(entityId).trim();
      await db.query(
        `DELETE FROM platform_activities
         WHERE record_type = 'favorite'
           AND user_id = $1
           AND (LOWER(COALESCE(target_type, '')) = $2 OR LOWER(COALESCE(metadata->>'entity_type', '')) = $3)
           AND (
             COALESCE(metadata->>'entity_id', '') = $4
             OR COALESCE(product_id, service_id, program_id, professional_id, business_id, institution_id)::text = $4
           )`,
        [user.id, normalized, rawType, eid]
      );
    } else {
      return NextResponse.json({ error: "Missing identifier for favorite deletion" }, { status: 400 });
    }

    return NextResponse.json({ success: true, message: "Removed from favorites" });
  } catch (err: any) {
    console.error("DELETE /api/favorites error:", err);
    return NextResponse.json({ error: err.message || "Failed to delete favorite" }, { status: 500 });
  }
}
