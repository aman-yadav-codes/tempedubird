import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { ensurePageSeoTable, DEFAULT_PLATFORM_SEO_PAGES, type PageSeoRecord } from "@/lib/seo/metadata";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

export async function GET(req: Request) {
  try {
    await ensurePageSeoTable();

    const url = new URL(req.url);
    const path = url.searchParams.get("path") || "/";
    const instIdParam = url.searchParams.get("institution_id") || url.searchParams.get("institutionId");
    const bizIdParam = url.searchParams.get("business_id") || url.searchParams.get("businessId");
    const explicitBusinessId = bizIdParam && !isNaN(Number(bizIdParam)) ? Number(bizIdParam) : null;
    const explicitInstitutionId = instIdParam && !isNaN(Number(instIdParam)) ? Number(instIdParam) : null;

    const scope = await resolveBusinessScopeContext(db, {
      explicitBusinessId,
      explicitInstitutionId,
    });
    const scopeIds = scope.scopeIds;
    const institutionId = explicitInstitutionId ?? explicitBusinessId ?? scope.businessId ?? null;

    const cleanPath = path.split("?")[0].replace(/\/+$/, "") || "/";

    // Check seo_meta_tags (populated by Page Creation with SEO Tags / Links) first
    try {
      const tagRes = await db.query(
        scopeIds.length > 0
          ? `SELECT * FROM seo_meta_tags
             WHERE COALESCE(is_active, TRUE) = TRUE
               AND (page_path = $1 OR route_path = $1)
               AND (business_id = ANY($2::int[]) OR business_id IS NULL)
             ORDER BY CASE WHEN business_id = ANY($2::int[]) THEN 0 ELSE 1 END ASC, id ASC
             LIMIT 1`
          : `SELECT * FROM seo_meta_tags
             WHERE COALESCE(is_active, TRUE) = TRUE
               AND (page_path = $1 OR route_path = $1)
               AND business_id IS NULL
             ORDER BY id ASC
             LIMIT 1`,
        scopeIds.length > 0 ? [cleanPath, scopeIds] : [cleanPath]
      );
      if (tagRes.rows[0]) {
        const tag = tagRes.rows[0];
        return NextResponse.json({
          data: {
            ...tag,
            meta_keywords: Array.isArray(tag.keywords) ? tag.keywords.join(", ") : tag.keywords || "",
            robots: tag.robots_directive || "index, follow",
          },
        });
      }
    } catch {
      // Optional table fallback to page_seo_metadata
    }

    let res = await db.query<PageSeoRecord>(
      `
      SELECT * FROM page_seo_metadata
      WHERE page_path = $1 AND is_active = TRUE
      ORDER BY (CASE WHEN institution_id = $2 THEN 0 WHEN institution_id IS NULL THEN 1 ELSE 2 END) ASC, id ASC
      LIMIT 1
      `,
      [cleanPath, institutionId]
    );

    let record = res.rows[0];

    if (!record && cleanPath.includes("/")) {
      const topSegment = "/" + cleanPath.split("/").filter(Boolean)[0];
      const fallbackRes = await db.query<PageSeoRecord>(
        `
        SELECT * FROM page_seo_metadata
        WHERE page_path = $1 AND is_active = TRUE
        ORDER BY (CASE WHEN institution_id = $2 THEN 0 WHEN institution_id IS NULL THEN 1 ELSE 2 END) ASC, id ASC
        LIMIT 1
        `,
        [topSegment, institutionId]
      );
      record = fallbackRes.rows[0];
    }

    if (!record) {
      // Return default home page seo as fallback
      const defaultRecord = DEFAULT_PLATFORM_SEO_PAGES[0];
      return NextResponse.json({
        data: {
          meta_title: defaultRecord.meta_title,
          meta_description: defaultRecord.meta_description,
          meta_keywords: defaultRecord.meta_keywords,
          canonical_url: defaultRecord.canonical_url,
          og_title: defaultRecord.og_title,
          og_description: defaultRecord.og_description,
          og_image: defaultRecord.og_image,
          twitter_card: defaultRecord.twitter_card,
          favicon_url: defaultRecord.favicon_url,
          robots: defaultRecord.robots,
        },
      });
    }

    return NextResponse.json({
      data: record,
    });
  } catch (error: any) {
    console.warn("Public SEO metadata fallback:", error?.message || error);
    const defaultRecord = DEFAULT_PLATFORM_SEO_PAGES[0];
    return NextResponse.json({
      data: {
        meta_title: defaultRecord.meta_title,
        meta_description: defaultRecord.meta_description,
        meta_keywords: defaultRecord.meta_keywords,
        canonical_url: defaultRecord.canonical_url,
        og_title: defaultRecord.og_title,
        og_description: defaultRecord.og_description,
        og_image: defaultRecord.og_image,
        twitter_card: defaultRecord.twitter_card,
        favicon_url: defaultRecord.favicon_url,
        robots: defaultRecord.robots,
      },
    });
  }
}
