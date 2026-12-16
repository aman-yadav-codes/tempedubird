import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { ensureBlogPostsTable } from "@/lib/db/ensure-blog-schema";
import { getCompanyPageBySlug, getCompanyPaymentMethods } from "@/lib/queries/company";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureBlogPostsTable();

    const [cmsPage, packagesRes, categoriesRes, paymentMethods, paymentSettingsRes] = await Promise.all([
      getCompanyPageBySlug(db, "content-creation", null).catch(() => null),
      db
        .query(
          `SELECT id, name, slug, price, currency, duration_days, placement_type, featured_visibility, description, features, is_active, sort_order
           FROM article_promotion_packages
           WHERE is_active = TRUE
           ORDER BY sort_order ASC, price ASC, id ASC`
        )
        .catch(() => ({ rows: [] })),
      db
        .query(
          `SELECT id, name, slug, parent_id
           FROM blog_categories
           ORDER BY parent_id NULLS FIRST, name ASC`
        )
        .catch(() => ({ rows: [] })),
      getCompanyPaymentMethods(db, null, { includePlatformFallback: true, onlyActive: true }).catch(() => []),
      db
        .query(
          `SELECT upi_id, qr_image_url, is_active
           FROM payment_settings
           WHERE scope_type = 'platform' AND institution_id IS NULL AND is_active = TRUE
           LIMIT 1`
        )
        .catch(() => ({ rows: [] })),
    ]);

    const gatewayConfigured = Boolean(
      process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
    );

    return NextResponse.json({
      cms: cmsPage,
      packages: packagesRes.rows,
      categories: categoriesRes.rows,
      paymentMethods,
      platformUpi: paymentSettingsRes.rows?.[0] || null,
      gatewayConfigured,
    });
  } catch (err: unknown) {
    console.error("GET /api/public/content-creation error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load content creation data" },
      { status: 500 }
    );
  }
}
