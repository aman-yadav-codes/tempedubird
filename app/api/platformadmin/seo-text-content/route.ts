import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { ensureSeoTextContentTable, normalizeSeoPageUrl } from "@/lib/db/ensure-seo-text-content";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureSeoTextContentTable();
    const scope = await resolveBusinessScopeContext(db, { req });
    const scopedBusinessId = scope.isBusinessMode && scope.businessId ? scope.businessId : null;

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";

    const params: Array<string | number> = [];
    const conditions: string[] = [];
    if (scopedBusinessId !== null) {
      params.push(scopedBusinessId);
      conditions.push(`business_id = $${params.length}`);
    } else {
      conditions.push(`business_id IS NULL`);
    }

    if (search) {
      params.push(`%${search}%`);
      const sIdx = params.length;
      conditions.push(
        `(page_url ILIKE $${sIdx} OR normalized_url ILIKE $${sIdx} OR COALESCE(heading, '') ILIKE $${sIdx} OR content ILIKE $${sIdx})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const res = await db.query(
      `SELECT id, business_id, page_url, normalized_url, heading, content, is_active, created_at, updated_at
       FROM seo_page_text_contents
       ${whereClause}
       ORDER BY updated_at DESC, id DESC`,
      params
    );

    return NextResponse.json({
      success: true,
      data: res.rows,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load SEO text contents";
    const status = msg.includes("Forbidden") || msg.includes("Unauthorized") ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureSeoTextContentTable();
    const scope = await resolveBusinessScopeContext(db, { req });
    const scopedBusinessId = scope.isBusinessMode && scope.businessId ? scope.businessId : null;

    const body = await req.json();
    const pageUrl = String(body.page_url || "").trim();
    const heading = body.heading !== undefined ? String(body.heading).trim() : null;
    const content = String(body.content || "").trim();
    const isActive = body.is_active !== undefined ? Boolean(body.is_active) : true;

    const normalizedUrl = normalizeSeoPageUrl(pageUrl);
    if (!normalizedUrl || !content) {
      return NextResponse.json(
        { success: false, error: "Page URL and Text Content are required." },
        { status: 400 }
      );
    }

    const res = await db.query(
      `INSERT INTO seo_page_text_contents (business_id, page_url, normalized_url, heading, content, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       ON CONFLICT ((COALESCE(business_id, 0)), normalized_url)
       DO UPDATE SET
         page_url = EXCLUDED.page_url,
         heading = EXCLUDED.heading,
         content = EXCLUDED.content,
         is_active = EXCLUDED.is_active,
         updated_at = NOW()
       RETURNING id, business_id, page_url, normalized_url, heading, content, is_active, created_at, updated_at`,
      [scopedBusinessId, pageUrl, normalizedUrl, heading || null, content, isActive]
    );

    return NextResponse.json({
      success: true,
      data: res.rows[0],
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save SEO text content";
    const status = msg.includes("Forbidden") || msg.includes("Unauthorized") ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureSeoTextContentTable();
    const scope = await resolveBusinessScopeContext(db, { req });
    const scopedBusinessId = scope.isBusinessMode && scope.businessId ? scope.businessId : null;

    const body = await req.json();
    const id = Number(body.id);
    if (!id || Number.isNaN(id)) {
      return NextResponse.json({ success: false, error: "Valid id is required." }, { status: 400 });
    }

    const existingRes = await db.query(
      scopedBusinessId !== null
        ? `SELECT id, business_id, page_url, normalized_url, heading, content, is_active FROM seo_page_text_contents WHERE id = $1 AND business_id = $2 LIMIT 1`
        : `SELECT id, business_id, page_url, normalized_url, heading, content, is_active FROM seo_page_text_contents WHERE id = $1 AND business_id IS NULL LIMIT 1`,
      scopedBusinessId !== null ? [id, scopedBusinessId] : [id]
    );
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ success: false, error: "Entry not found." }, { status: 404 });
    }
    const current = existingRes.rows[0];

    const nextPageUrl = body.page_url !== undefined ? String(body.page_url).trim() : current.page_url;
    const nextNormalizedUrl = normalizeSeoPageUrl(nextPageUrl);
    const nextHeading =
      body.heading !== undefined ? (String(body.heading).trim() || null) : current.heading;
    const nextContent = body.content !== undefined ? String(body.content).trim() : current.content;
    const nextActive = body.is_active !== undefined ? Boolean(body.is_active) : current.is_active;

    if (!nextNormalizedUrl || !nextContent) {
      return NextResponse.json(
        { success: false, error: "Page URL and Text Content cannot be empty." },
        { status: 400 }
      );
    }

    const updateRes = await db.query(
      `UPDATE seo_page_text_contents
       SET page_url = $1,
           normalized_url = $2,
           heading = $3,
           content = $4,
           is_active = $5,
           updated_at = NOW()
       WHERE id = $6
       RETURNING id, business_id, page_url, normalized_url, heading, content, is_active, created_at, updated_at`,
      [nextPageUrl, nextNormalizedUrl, nextHeading, nextContent, nextActive, id]
    );

    return NextResponse.json({
      success: true,
      data: updateRes.rows[0],
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update SEO text content";
    const status = msg.includes("Forbidden") || msg.includes("Unauthorized") ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureSeoTextContentTable();
    const scope = await resolveBusinessScopeContext(db, { req });
    const scopedBusinessId = scope.isBusinessMode && scope.businessId ? scope.businessId : null;

    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id || Number.isNaN(id)) {
      return NextResponse.json({ success: false, error: "Valid id is required." }, { status: 400 });
    }

    const res = await db.query(
      scopedBusinessId !== null
        ? `DELETE FROM seo_page_text_contents WHERE id = $1 AND business_id = $2 RETURNING id`
        : `DELETE FROM seo_page_text_contents WHERE id = $1 AND business_id IS NULL RETURNING id`,
      scopedBusinessId !== null ? [id, scopedBusinessId] : [id]
    );
    if (res.rowCount === 0) {
      return NextResponse.json({ success: false, error: "Entry not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true, id });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to delete SEO text content";
    const status = msg.includes("Forbidden") || msg.includes("Unauthorized") ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
