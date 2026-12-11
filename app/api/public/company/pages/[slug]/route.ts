import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getCompanyPageBySlug } from "@/lib/queries/company";
import { getFrontendConfig } from "@/lib/config/frontend-config";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    if (!slug) {
      return NextResponse.json({ error: "Slug parameter is required" }, { status: 400 });
    }

    const url = new URL(req.url);
    const paramBizId = url.searchParams.get("businessId") || url.searchParams.get("business_id");
    const paramInstId = url.searchParams.get("institutionId") || url.searchParams.get("institution_id");
    const cfg = getFrontendConfig();
    const businessId =
      paramBizId && /^\d+$/.test(paramBizId)
        ? Number(paramBizId)
        : paramInstId && /^\d+$/.test(paramInstId)
          ? Number(paramInstId)
          : cfg.mode === "business"
            ? cfg.businessId
            : null;

    const page = await getCompanyPageBySlug(db, slug, businessId);
    if (!page || !page.is_published) {
      return NextResponse.json({ error: "Page not found or unavailable" }, { status: 404 });
    }

    return NextResponse.json({ data: page });
  } catch (err) {
    console.warn("Error in GET /api/public/company/pages/[slug], falling back:", err);
    return NextResponse.json({ error: "Page temporarily unavailable" }, { status: 404 });
  }
}
