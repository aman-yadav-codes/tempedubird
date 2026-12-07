import { NextResponse } from "next/server";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import {
  getPlatformCompanyPublicProfile,
  resolvePublicBusinessOrInstitutionProfile,
} from "@/lib/api/public-institutions";

function parsePositiveInt(raw?: string | null): number | null {
  const clean = String(raw || "").trim();
  if (!/^\d+$/.test(clean)) return null;
  const num = Number(clean);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const paramBizId = parsePositiveInt(
      searchParams.get("businessId") || searchParams.get("business_id"),
    );
    const paramInstId = parsePositiveInt(
      searchParams.get("institutionId") || searchParams.get("institution_id"),
    );
    const slug = searchParams.get("slug")?.trim() || null;

    const config = getFrontendConfig();
    const isBusinessMode = config.mode === "business";

    const envBizId = parsePositiveInt(
      process.env.BUSINESS_ID ||
        process.env.NEXT_PUBLIC_BUSINESS_ID ||
        (config.businessId ? String(config.businessId) : ""),
    );
    const envInstId = parsePositiveInt(
      process.env.INSTITUTION_ID ||
        process.env.NEXT_PUBLIC_INSTITUTION_ID ||
        process.env.DEFAULT_INSTITUTION_ID ||
        process.env.NEXT_PUBLIC_DEFAULT_INSTITUTION_ID ||
        (config.institutionId ? String(config.institutionId) : ""),
    );

    const resolvedBizId = paramBizId ?? (isBusinessMode ? envBizId : null);
    const resolvedInstId = paramInstId ?? (!isBusinessMode ? (envBizId ?? envInstId) : envInstId);

    if (!resolvedBizId && !resolvedInstId && !slug) {
      if (config.mode === "platform_admin" || config.mode === "all") {
        const platformData = await getPlatformCompanyPublicProfile();
        if (platformData) {
          return NextResponse.json({ success: true, data: platformData });
        }
      }
      return NextResponse.json({ error: "institutionId, businessId or slug is required" }, { status: 400 });
    }

    const data = await resolvePublicBusinessOrInstitutionProfile({
      businessId: resolvedBizId ?? (isBusinessMode ? resolvedInstId : null),
      institutionId: resolvedInstId,
      slug,
      preferBusiness: Boolean(paramBizId || isBusinessMode),
    });

    if (!data) {
      return NextResponse.json({ error: "Institution not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load info";
    console.warn("Error in GET /api/public/institution/info:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
