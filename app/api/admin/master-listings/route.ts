import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();
    const listingType = (searchParams.get("listing_type") || "").trim();
    const status = (searchParams.get("status") || "").trim();

    const where: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (q) {
      where.push(`(ml.master_id ILIKE $${idx} OR ml.title ILIKE $${idx} OR ml.slug ILIKE $${idx})`);
      params.push(`%${q}%`);
      idx++;
    }
    if (listingType && listingType !== "all") {
      where.push(`ml.listing_type = $${idx}`);
      params.push(listingType);
      idx++;
    }
    if (status && status !== "all") {
      where.push(`ml.status = $${idx}`);
      params.push(status);
      idx++;
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

    const res = await db.query(
      `SELECT
         ml.*,
         c.name AS category_name,
         COUNT(sl.id) FILTER (WHERE sl.listing_status = 'active') AS active_store_count,
         COUNT(sl.id) FILTER (WHERE sl.listing_status != 'active') AS inactive_store_count,
         COUNT(sl.id) AS total_store_count
       FROM master_listings ml
       LEFT JOIN categories c ON c.id = ml.category_id
       LEFT JOIN store_listings sl ON sl.master_id = ml.master_id
       ${whereSql}
       GROUP BY ml.id, c.name
       ORDER BY ml.id DESC
       LIMIT 200`,
      params
    );

    return NextResponse.json({ success: true, data: res.rows });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { listing_type, category_id, title, slug, description, specifications, images, created_by, force_create } = body;

    if (!listing_type || !title) {
      return NextResponse.json({ success: false, error: "listing_type and title are required" }, { status: 400 });
    }

    const cleanSlug = (slug || title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

    // Duplicate prevention check
    if (!force_create) {
      const dupRes = await db.query(
        `SELECT master_id, title, listing_type, canonical_url
         FROM master_listings
         WHERE listing_type = $1 AND (LOWER(title) = LOWER($2) OR slug = $3)
         LIMIT 5`,
        [listing_type, title.trim(), cleanSlug]
      );
      if (dupRes.rows.length > 0) {
        return NextResponse.json({
          success: false,
          duplicate_detected: true,
          suggestions: dupRes.rows,
          message: "Matching master listing(s) already exist. Inherit an existing record or pass force_create=true.",
        }, { status: 409 });
      }
    }

    const prefix = listing_type.slice(0, 2).toUpperCase();
    const masterId = `M-${prefix}-${Date.now().toString().slice(-6)}`;
    const canonicalUrl = `/${listing_type}s/${cleanSlug}`;

    const ins = await db.query(
      `INSERT INTO master_listings (master_id, listing_type, category_id, title, slug, canonical_url, description, specifications, images, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active', $10)
       RETURNING *`,
      [masterId, listing_type, category_id || null, title.trim(), cleanSlug, canonicalUrl, description || null, specifications || {}, images || [], created_by || null]
    );

    return NextResponse.json({ success: true, data: ins.rows[0] }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
