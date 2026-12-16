import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import { ensureBlogPostsTable } from "@/lib/db/ensure-blog-schema";
import { sanitizePlainText } from "@/lib/security/sanitize-article";

function slugifyPkg(name: string) {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || `pkg-${Date.now()}`
  );
}

export async function GET(req: Request) {
  try {
    await getAuthenticatedUser(req);
    await ensureBlogPostsTable();

    const res = await db.query(
      `SELECT p.*,
              (SELECT COUNT(*)::int FROM blog_posts bp WHERE bp.promotion_package_id = p.id) AS articles_count
       FROM article_promotion_packages p
       ORDER BY p.sort_order ASC, p.price ASC, p.id ASC`
    );
    return NextResponse.json({ data: res.rows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load promotion packages";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Platform Admin access required" }, { status: 403 });
    }
    await ensureBlogPostsTable();

    const body = await req.json();
    const name = sanitizePlainText(body.name, 140);
    if (!name) {
      return NextResponse.json({ error: "Package name is required" }, { status: 400 });
    }
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: "Valid non-negative price is required" }, { status: 400 });
    }
    const durationDays = Number(body.duration_days);
    if (!Number.isInteger(durationDays) || durationDays <= 0) {
      return NextResponse.json({ error: "Duration (in days) must be a positive integer" }, { status: 400 });
    }

    const currency = sanitizePlainText(body.currency || "INR", 10).toUpperCase() || "INR";
    const placementType = sanitizePlainText(body.placement_type || "Sponsored Blog Placement", 100);
    const featuredVisibility = Boolean(body.featured_visibility);
    const description = sanitizePlainText(body.description, 1000) || null;
    const features = Array.isArray(body.features)
      ? body.features.map((f: unknown) => sanitizePlainText(f, 200)).filter(Boolean)
      : [];
    const isActive = body.is_active !== false;
    const sortOrder = Number.isInteger(Number(body.sort_order)) ? Number(body.sort_order) : 0;
    const slug = `${slugifyPkg(name)}-${Math.random().toString(36).slice(2, 6)}`;

    const ins = await db.query(
      `INSERT INTO article_promotion_packages (
        name, slug, price, currency, duration_days, placement_type, featured_visibility,
        description, features, is_active, sort_order, created_by, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, CURRENT_TIMESTAMP)
      RETURNING *`,
      [
        name,
        slug,
        price,
        currency,
        durationDays,
        placementType,
        featuredVisibility,
        description,
        JSON.stringify(features),
        isActive,
        sortOrder,
        user.id,
      ]
    );
    return NextResponse.json({ data: ins.rows[0] }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create promotion package";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PUT(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Platform Admin access required" }, { status: 403 });
    }
    await ensureBlogPostsTable();

    const body = await req.json();
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Valid package id is required" }, { status: 400 });
    }

    const name = sanitizePlainText(body.name, 140);
    if (!name) {
      return NextResponse.json({ error: "Package name is required" }, { status: 400 });
    }
    const price = Number(body.price);
    const durationDays = Number(body.duration_days);
    if (!Number.isFinite(price) || price < 0 || !Number.isInteger(durationDays) || durationDays <= 0) {
      return NextResponse.json({ error: "Valid price and duration_days are required" }, { status: 400 });
    }

    const currency = sanitizePlainText(body.currency || "INR", 10).toUpperCase() || "INR";
    const placementType = sanitizePlainText(body.placement_type || "Sponsored Blog Placement", 100);
    const featuredVisibility = Boolean(body.featured_visibility);
    const description = sanitizePlainText(body.description, 1000) || null;
    const features = Array.isArray(body.features)
      ? body.features.map((f: unknown) => sanitizePlainText(f, 200)).filter(Boolean)
      : [];
    const isActive = body.is_active !== false;
    const sortOrder = Number.isInteger(Number(body.sort_order)) ? Number(body.sort_order) : 0;

    const upd = await db.query(
      `UPDATE article_promotion_packages
       SET name = $1,
           price = $2,
           currency = $3,
           duration_days = $4,
           placement_type = $5,
           featured_visibility = $6,
           description = $7,
           features = $8::jsonb,
           is_active = $9,
           sort_order = $10,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $11
       RETURNING *`,
      [
        name,
        price,
        currency,
        durationDays,
        placementType,
        featuredVisibility,
        description,
        JSON.stringify(features),
        isActive,
        sortOrder,
        id,
      ]
    );
    if (upd.rows.length === 0) {
      return NextResponse.json({ error: "Promotion package not found" }, { status: 404 });
    }
    return NextResponse.json({ data: upd.rows[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update promotion package";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Platform Admin access required" }, { status: 403 });
    }
    await ensureBlogPostsTable();

    const url = new URL(req.url);
    const id = Number(url.searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Valid package id is required" }, { status: 400 });
    }

    await db.query(`DELETE FROM article_promotion_packages WHERE id = $1`, [id]);
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete promotion package";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
