import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getCompanyPaymentMethods } from "@/lib/queries/company";
import { getFrontendConfig } from "@/lib/config/frontend-config";

export const dynamic = "force-dynamic";

function parsePositiveInt(val: string | null): number | null {
  const clean = String(val || "").trim();
  if (!/^\d+$/.test(clean)) return null;
  const num = Number(clean);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const paramBizId = parsePositiveInt(url.searchParams.get("businessId") || url.searchParams.get("business_id"));
    const paramInstId = parsePositiveInt(url.searchParams.get("institutionId") || url.searchParams.get("institution_id"));
    const cfg = getFrontendConfig();

    const businessId = paramBizId ?? (cfg.mode === "business" ? cfg.businessId : null);
    const institutionId = paramInstId ?? (cfg.mode === "business" ? cfg.institutionId : null);

    const methods = await getCompanyPaymentMethods(db, {
      businessId,
      institutionId,
      activeOnly: true,
    });

    return NextResponse.json({ data: methods });
  } catch (err) {
    console.error("Error in GET /api/public/company/payment-methods:", err);
    return NextResponse.json({ error: "Failed to fetch payment methods" }, { status: 500 });
  }
}
