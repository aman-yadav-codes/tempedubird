import { NextRequest, NextResponse } from "next/server";
import { getActiveSeoDefaults } from "@/lib/db/seo-defaults";

export const dynamic = "force-dynamic";

function resolveOrigin(req: NextRequest, forceHttps: boolean, preferredDomain: string): string {
  const rawHost = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim();
  const rawProto = (req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "") || "https").split(",")[0].trim();
  const hostnameOnly = rawHost.split(":")[0].toLowerCase();
  const isLocal = hostnameOnly === "localhost" || hostnameOnly === "127.0.0.1" || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostnameOnly);

  let host = rawHost;
  let proto = rawProto;
  if (!isLocal && host) {
    if (forceHttps) proto = "https";
    if (preferredDomain === "www" && !hostnameOnly.startsWith("www.")) {
      host = `www.${host}`;
    } else if (preferredDomain === "non-www" && hostnameOnly.startsWith("www.")) {
      host = host.replace(/^www\./i, "");
    }
  }
  return host ? `${proto}://${host}` : (process.env.NEXT_PUBLIC_APP_URL || "https://localhost:3000").replace(/\/+$/, "");
}

export async function GET(req: NextRequest) {
  const settings = await getActiveSeoDefaults();
  const customContent = settings.robots_txt_content?.trim();

  if (customContent) {
    return new NextResponse(customContent, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  }

  const origin = resolveOrigin(req, settings.force_https, settings.preferred_domain);
  const sitemapRef = settings.sitemap_url?.trim() || `${origin}/sitemap.xml`;
  const defaultRobots = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /workspace/",
    "Disallow: /admin/",
    "Disallow: /platformadmin/",
    "",
    `Sitemap: ${sitemapRef}`,
  ].join("\n");

  return new NextResponse(defaultRobots, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
