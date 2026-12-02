import { NextResponse } from "next/server";
import { getActiveSeoDefaults, extractGaMeasurementId } from "@/lib/db/seo-defaults";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getActiveSeoDefaults();
  return NextResponse.json(
    {
      success: true,
      data: {
        force_https: settings.force_https,
        preferred_domain: settings.preferred_domain,
        favicon_url: settings.favicon_url || null,
        google_analytics_id: extractGaMeasurementId(settings.google_analytics_tag) || null,
        google_business_profile_url: settings.google_business_profile_url || null,
        has_sitemap: Boolean(settings.sitemap_xml?.trim() || settings.sitemap_url?.trim()),
        has_robots_txt: Boolean(settings.robots_txt_content?.trim()),
      },
    },
    {
      headers: {
        "Cache-Control": "public, max-age=30, s-maxage=60",
      },
    },
  );
}
