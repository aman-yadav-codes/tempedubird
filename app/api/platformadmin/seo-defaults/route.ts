import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";
import {
  getSeoDefaultsByBusinessId,
  upsertSeoDefaults,
  extractGaMeasurementId,
  extractMetaContentToken,
} from "@/lib/db/seo-defaults";

export const dynamic = "force-dynamic";

function resolveTargetBusinessId(
  scope: Awaited<ReturnType<typeof resolveBusinessScopeContext>>,
  isPlatformAdmin: boolean,
  searchParams?: URLSearchParams,
): number | null {
  const paramBiz = searchParams?.get("businessId") || searchParams?.get("business_id");
  const explicitBizId =
    paramBiz && /^\d+$/.test(paramBiz) && Number(paramBiz) > 0 ? Number(paramBiz) : null;

  // Platform admin always defaults to global platform settings unless inspecting a specific business
  if (isPlatformAdmin) {
    return explicitBizId;
  }

  if (scope.isBusinessMode) {
    return scope.businessId ?? null;
  }

  return explicitBizId;
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireBusinessOrPlatformAdmin(req);
    const scope = await resolveBusinessScopeContext(db);
    const isPlatformAdmin = isPlatformAdminUser(user);
    const { searchParams } = new URL(req.url);
    const targetBizId = resolveTargetBusinessId(scope, isPlatformAdmin, searchParams);
    const effectiveBusinessMode = Boolean(targetBizId);
    const settings = await getSeoDefaultsByBusinessId(targetBizId);

    return NextResponse.json({
      success: true,
      data: {
        ...settings,
        resolved_ga_id: extractGaMeasurementId(settings.google_analytics_tag),
        resolved_gsc_token: extractMetaContentToken(settings.search_console_tag),
        resolved_bing_token: extractMetaContentToken(settings.bing_webmaster_tag),
      },
      scope: {
        isBusinessMode: effectiveBusinessMode,
        businessId: targetBizId,
        businessName: effectiveBusinessMode ? scope.businessName : null,
        scopeKey: settings.scope_key,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load SEO default settings";
    const status = message.toLowerCase().includes("forbidden") ? 403 : message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

async function handleSave(req: NextRequest) {
  try {
    const user = await requireBusinessOrPlatformAdmin(req);
    const scope = await resolveBusinessScopeContext(db);
    const isPlatformAdmin = isPlatformAdminUser(user);
    const { searchParams } = new URL(req.url);
    const body = await req.json();

    let targetBizId = resolveTargetBusinessId(scope, isPlatformAdmin, searchParams);
    if ((isPlatformAdmin || !scope.isBusinessMode) && body?.business_id && Number.isInteger(Number(body.business_id)) && Number(body.business_id) > 0) {
      targetBizId = Number(body.business_id);
    }

    const updated = await upsertSeoDefaults(
      targetBizId,
      {
        google_analytics_tag: body.google_analytics_tag,
        search_console_tag: body.search_console_tag,
        bing_webmaster_tag: body.bing_webmaster_tag,
        google_business_profile_url: body.google_business_profile_url,
        favicon_url: body.favicon_url,
        sitemap_url: body.sitemap_url,
        sitemap_xml: body.sitemap_xml,
        sitemap_filename: body.sitemap_filename,
        robots_txt_content: body.robots_txt_content,
        robots_filename: body.robots_filename,
        force_https: Boolean(body.force_https),
        preferred_domain: body.preferred_domain,
      },
      user?.id ?? null,
    );

    const effectiveBusinessMode = Boolean(targetBizId);

    return NextResponse.json({
      success: true,
      message: effectiveBusinessMode
        ? "Business SEO default settings saved successfully"
        : "Platform SEO default settings saved successfully",
      data: {
        ...updated,
        resolved_ga_id: extractGaMeasurementId(updated.google_analytics_tag),
        resolved_gsc_token: extractMetaContentToken(updated.search_console_tag),
        resolved_bing_token: extractMetaContentToken(updated.bing_webmaster_tag),
      },
      scope: {
        isBusinessMode: effectiveBusinessMode,
        businessId: targetBizId,
        businessName: effectiveBusinessMode ? scope.businessName : null,
        scopeKey: updated.scope_key,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save SEO default settings";
    const status = message.toLowerCase().includes("forbidden") ? 403 : message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

export async function PUT(req: NextRequest) {
  return handleSave(req);
}

export async function POST(req: NextRequest) {
  return handleSave(req);
}
