import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";

export async function GET(_req: NextRequest, context: { params: Promise<{ masterId: string }> }) {
  try {
    const { masterId } = await context.params;
    const masterRes = await db.query(
      `SELECT ml.*, c.name AS category_name
       FROM master_listings ml
       LEFT JOIN categories c ON c.id = ml.category_id
       WHERE ml.master_id = $1
       LIMIT 1`,
      [masterId]
    );
    if (masterRes.rows.length === 0) {
      return NextResponse.json({ success: false, error: "Master listing not found" }, { status: 404 });
    }

    const sellersRes = await db.query(
      `SELECT sl.*, bp.name AS store_name, bp.slug AS store_slug, bp.city, bp.state, bp.phone
       FROM store_listings sl
       JOIN business_profiles bp ON bp.id = sl.store_id
       WHERE sl.master_id = $1
       ORDER BY sl.id DESC`,
      [masterId]
    );

    const logsRes = await db.query(
      `SELECT * FROM master_inheritance_logs WHERE master_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [masterId]
    );

    return NextResponse.json({
      success: true,
      master: masterRes.rows[0],
      sellers: sellersRes.rows,
      logs: logsRes.rows,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ masterId: string }> }) {
  try {
    const { masterId } = await context.params;
    const body = await req.json();
    const { title, description, specifications, images, status, actor_id } = body;

    const upd = await db.query(
      `UPDATE master_listings
       SET title = COALESCE($1, title),
           description = COALESCE($2, description),
           specifications = COALESCE($3, specifications),
           images = COALESCE($4, images),
           status = COALESCE($5, status),
           updated_at = NOW()
       WHERE master_id = $6
       RETURNING *`,
      [title ?? null, description ?? null, specifications ?? null, images ?? null, status ?? null, masterId]
    );

    if (upd.rows.length === 0) {
      return NextResponse.json({ success: false, error: "Master listing not found" }, { status: 404 });
    }

    await db.query(
      `INSERT INTO master_inheritance_logs (master_id, action, actor_id, details)
       VALUES ($1, 'master_updated', $2, $3)`,
      [masterId, actor_id || null, JSON.stringify({ title, status })]
    );

    return NextResponse.json({ success: true, data: upd.rows[0] });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
