import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getActiveSeoDefaults } from "@/lib/db/seo-defaults";

export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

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
  const uploadedXml = settings.sitemap_xml?.trim();

  if (uploadedXml) {
    return new NextResponse(uploadedXml, {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  }

  const origin = resolveOrigin(req, settings.force_https, settings.preferred_domain);
  const paths = new Set<string>([
    "/",
    "/about",
    "/contact",
    "/courses",
    "/products",
    "/services",
    "/professionals",
    "/faqs",
  ]);

  if (!settings.business_id) {
    paths.add("/businesses");
    paths.add("/properties");
    paths.add("/vehicles");
    paths.add("/events");
    paths.add("/dishes");
    paths.add("/rooms");
    paths.add("/jobs");
    paths.add("/financial");
    paths.add("/places");
  }

  try {
    const seoRows = settings.business_id
      ? await db.query<{ page_path: string }>(
          `SELECT DISTINCT page_path FROM seo_meta_tags WHERE business_id = $1 AND page_path IS NOT NULL LIMIT 500`,
          [settings.business_id],
        )
      : await db.query<{ page_path: string }>(
          `SELECT DISTINCT page_path FROM seo_meta_tags WHERE business_id IS NULL AND page_path IS NOT NULL LIMIT 500`,
        );
    for (const row of seoRows.rows) {
      if (row.page_path?.startsWith("/")) {
        paths.add(row.page_path);
      }
    }
  } catch {
    // Fallback to base public paths
  }

  const nowIso = new Date().toISOString();
  const urlsXml = Array.from(paths)
    .map(
      (p) =>
        `  <url>\n    <loc>${escapeXml(`${origin}${p}`)}</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${p === "/" ? "1.0" : "0.8"}</priority>\n  </url>`,
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
