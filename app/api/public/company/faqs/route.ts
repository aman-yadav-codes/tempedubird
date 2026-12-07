import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAllCompanyFaqs } from "@/lib/queries/company";
import { getFrontendConfig } from "@/lib/config/frontend-config";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const paramBizId = url.searchParams.get("businessId") || url.searchParams.get("business_id");
    const paramInstId = url.searchParams.get("institutionId") || url.searchParams.get("institution_id");
    const cfg = getFrontendConfig();

    let businessId: number | null = null;
    if (paramBizId && /^\d+$/.test(paramBizId.trim())) {
      businessId = Number(paramBizId.trim());
    } else if (paramInstId && /^\d+$/.test(paramInstId.trim())) {
      businessId = Number(paramInstId.trim());
    } else if (cfg.mode === "business" && cfg.businessId) {
      businessId = cfg.businessId;
    }

    const faqs = await getAllCompanyFaqs(db, true, businessId);
    return NextResponse.json({ data: faqs });
  } catch (err) {
    console.error("Error in GET /api/public/company/faqs:", err);
    return NextResponse.json({ error: "Failed to fetch FAQs" }, { status: 500 });
  }
}
