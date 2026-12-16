import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getActiveSeoDefaults } from "@/lib/db/seo-defaults";
import { getInactiveSeoUrls, normalizeSeoPageUrl } from "@/lib/db/ensure-seo-text-content";
import { buildBusinessSeoUrl, buildProfessionalSeoUrl, slugify } from "@/lib/utils/seo-slug";
import { resolveCanonicalOrigin } from "@/lib/seo/schema/site-config";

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
  const hostnameOnly = rawHost.split(":")[0].toLowerCase();
  const isLocal = hostnameOnly === "localhost" || hostnameOnly === "127.0.0.1";
  if (isLocal && rawHost) {
    return `http://${rawHost}`;
  }
  return resolveCanonicalOrigin({
    requestHost: rawHost,
    configuredSiteUrl: process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL,
    preferredDomain,
    forceHttps,
  });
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
    "/faqs",
    "/blogs",
  ]);

  if (!settings.business_id) {
    paths.add("/businesses");
    paths.add("/institutes");
  }

  try {
    const inactiveList = await getInactiveSeoUrls(settings.business_id).catch(() => [] as string[]);
    const inactiveSet = new Set(inactiveList.map((u) => normalizeSeoPageUrl(u)));
    const isBusinessesDisabled = inactiveSet.has("/businesses") || inactiveSet.has("/business");
    if (isBusinessesDisabled) {
      paths.delete("/businesses");
      paths.delete("/institutes");
    }
    if (inactiveSet.has("/")) paths.delete("/");
    if (inactiveSet.has("/about")) paths.delete("/about");
    if (inactiveSet.has("/contact")) paths.delete("/contact");
    if (inactiveSet.has("/faqs")) paths.delete("/faqs");
    if (inactiveSet.has("/blogs")) paths.delete("/blogs");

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

    if (!settings.business_id) {
      const [bizRes, profRes, blogsRes, locRes] = await Promise.all([
        db
          .query(
            `SELECT bp.id, bp.name, bp.slug, bp.locality, bp.city, bp.state, bp.country_code,
                    c.name AS category_name, c.slug AS category_slug,
                    sc.name AS subcategory_name, sc.slug AS subcategory_slug
             FROM business_profiles bp
             LEFT JOIN categories c ON c.id = bp.category_id
             LEFT JOIN categories sc ON sc.id = bp.subcategory_id
             WHERE COALESCE(bp.is_active, TRUE) = TRUE
             ORDER BY bp.is_featured DESC, bp.id DESC
             LIMIT 1000`,
          )
          .catch(() => ({ rows: [] as any[] })),
        db
          .query(
            `SELECT pp.id, pp.name, pp.slug, pp.profession_type, pp.designation
             FROM professional_profiles pp
             WHERE COALESCE(pp.is_active, TRUE) = TRUE
             ORDER BY pp.is_featured DESC, pp.id DESC
             LIMIT 500`,
          )
          .catch(() => ({ rows: [] as any[] })),
        db
          .query<{ id: number; slug: string | null; title: string }>(
            `SELECT id, slug, title FROM blog_posts WHERE status = 'published' ORDER BY id DESC LIMIT 300`,
          )
          .catch(() => ({ rows: [] as any[] })),
        db
          .query<{ canonical_url: string | null; slug: string; type: string }>(
            `SELECT canonical_url, slug, type FROM locations
             WHERE COALESCE(is_active, TRUE) = TRUE
               AND COALESCE(is_deleted, FALSE) = FALSE
               AND COALESCE(is_seo_active, FALSE) = TRUE
             ORDER BY id ASC
             LIMIT 500`,
          )
          .catch(() => ({ rows: [] as any[] })),
      ]);

      if (!isBusinessesDisabled) {
        for (const b of bizRes.rows) {
          const u = buildBusinessSeoUrl(b);
          const normU = u ? normalizeSeoPageUrl(u) : "";
          const catSlug = slugify(b.category_slug || b.category_name || "");
          if (
            u &&
            u.startsWith("/") &&
            !inactiveSet.has(normU) &&
            !(catSlug && (inactiveSet.has(`/businesses/${catSlug}`) || inactiveSet.has(`/${catSlug}`)))
          ) {
            paths.add(u);
          }
        }
      }
      if (!inactiveSet.has("/professionals") && !inactiveSet.has("/professional")) {
        for (const p of profRes.rows) {
          const pUrl = buildProfessionalSeoUrl(p);
          if (pUrl && pUrl.startsWith("/professional/") && !inactiveSet.has(normalizeSeoPageUrl(pUrl))) {
            paths.add(pUrl);
          }
        }
      }
      for (const post of blogsRes.rows) {
        const blogPath = `/blogs/${post.slug || slugify(post.title) || post.id}`;
        if (!inactiveSet.has("/blogs") && !inactiveSet.has(normalizeSeoPageUrl(blogPath))) {
          paths.add(blogPath);
        }
      }
      for (const loc of locRes.rows) {
        const targetLocPath = loc.canonical_url?.startsWith("/")
          ? loc.canonical_url
          : loc.type === "country" && loc.slug
          ? `/${loc.slug}/`
          : "";
        if (targetLocPath && !inactiveSet.has(normalizeSeoPageUrl(targetLocPath))) {
          paths.add(targetLocPath);
        }
      }
    }
  } catch {
    // Fallback to base crawlable public paths
  }

  const nowIso = new Date().toISOString();
  const urlsXml = Array.from(paths)
    .slice(0, 3000)
    .map(
      (p) =>
        `  <url>\n    <loc>${escapeXml(`${origin}${p}`)}</loc>\n    <lastmod>${nowIso}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${p === "/" ? "1.0" : p.startsWith("/business/") ? "0.9" : "0.8"}</priority>\n  </url>`,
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
