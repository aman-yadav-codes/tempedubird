import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const storeId = Number(searchParams.get("store_id") || "0");
    if (!storeId) {
      return NextResponse.json({ success: false, error: "store_id is required" }, { status: 400 });
    }

    const res = await db.query(
      `SELECT
         sl.*,
         ml.title AS master_title,
         ml.listing_type,
         ml.canonical_url,
         ml.description AS master_description,
         ml.images AS master_images,
         ml.specifications AS master_specifications,
         COALESCE(sl.overrides->>'title', ml.title) AS effective_title,
         COALESCE(sl.overrides->>'description', ml.description) AS effective_description
       FROM store_listings sl
       JOIN master_listings ml ON ml.master_id = sl.master_id
       WHERE sl.store_id = $1
       ORDER BY sl.id DESC`,
      [storeId]
    );

    return NextResponse.json({ success: true, data: res.rows });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { store_id, master_id, price, stock_quantity, is_available, overrides, inherited_by } = body;

    if (!store_id || !master_id) {
      return NextResponse.json({ success: false, error: "store_id and master_id are required" }, { status: 400 });
    }

    const storeListingId = `SL-${store_id}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const hasOverrides = overrides && Object.keys(overrides).length > 0;
    const inheritanceType = hasOverrides ? "customized" : "inherited";

    const masterRes = await db.query(
      `SELECT slug, canonical_url, listing_type FROM master_listings WHERE master_id = $1 LIMIT 1`,
      [master_id]
    );
    const masterRow = masterRes.rows[0];
    const storeListingSlug = masterRow
      ? `${masterRow.slug}-${storeListingId.toLowerCase()}`
      : storeListingId.toLowerCase();
    const storeListingUrl = masterRow
      ? `/${masterRow.listing_type}s/${storeListingSlug}`
      : `/products/${storeListingSlug}`;
    const masterCanonicalUrl = masterRow?.canonical_url || storeListingUrl;

    const ins = await db.query(
      `INSERT INTO store_listings (
         store_listing_id, master_id, store_id, inheritance_type, listing_status,
         overrides, price, stock_quantity, is_available, inherited_by
       ) VALUES ($1, $2, $3, $4, 'active', $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        storeListingId,
        master_id,
        store_id,
        inheritanceType,
        overrides || {},
        price ?? null,
        stock_quantity ?? null,
        is_available ?? true,
        inherited_by || null,
      ]
    );

    const insertedRow = ins.rows[0];
    const finalSlug = insertedRow.inherited_slug || storeListingSlug;
    const finalUrl = masterRow ? `/${masterRow.listing_type}s/${finalSlug}` : `/products/${finalSlug}`;

    await db.query(
      `INSERT INTO master_inheritance_logs (master_id, store_listing_id, store_id, action, actor_id, details)
       VALUES ($1, $2, $3, 'inherited', $4, $5)`,
      [master_id, storeListingId, store_id, inherited_by || null, JSON.stringify({ price, stock_quantity, inheritance_code: insertedRow.inheritance_code })]
    );

    return NextResponse.json({
      success: true,
      data: {
        ...insertedRow,
        store_listing_slug: finalSlug,
        store_listing_url: finalUrl,
        canonical_url: masterCanonicalUrl,
      },
    }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { store_listing_id, price, stock_quantity, is_available, listing_status, overrides, actor_id } = body;

    if (!store_listing_id) {
      return NextResponse.json({ success: false, error: "store_listing_id is required" }, { status: 400 });
    }

    const upd = await db.query(
      `UPDATE store_listings
       SET price = COALESCE($1, price),
           stock_quantity = COALESCE($2, stock_quantity),
           is_available = COALESCE($3, is_available),
           listing_status = COALESCE($4, listing_status),
           overrides = CASE WHEN $5::jsonb IS NOT NULL THEN overrides || $5::jsonb ELSE overrides END,
           inheritance_type = CASE WHEN $5::jsonb IS NOT NULL OR $1 IS NOT NULL THEN 'customized' ELSE inheritance_type END,
           updated_at = NOW()
       WHERE store_listing_id = $6
       RETURNING *`,
      [price ?? null, stock_quantity ?? null, is_available ?? null, listing_status ?? null, overrides ? JSON.stringify(overrides) : null, store_listing_id]
    );

    if (upd.rows.length === 0) {
      return NextResponse.json({ success: false, error: "Store listing not found" }, { status: 404 });
    }

    const row = upd.rows[0];
    await db.query(
      `INSERT INTO master_inheritance_logs (master_id, store_listing_id, store_id, action, actor_id, details)
       VALUES ($1, $2, $3, 'customized', $4, $5)`,
      [row.master_id, store_listing_id, row.store_id, actor_id || null, JSON.stringify({ price, stock_quantity, listing_status })]
    );

    return NextResponse.json({ success: true, data: row });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
