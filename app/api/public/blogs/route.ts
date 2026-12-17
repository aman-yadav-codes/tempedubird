import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { ensureBlogPostsTable, syncExpiredPromotions } from "@/lib/db/ensure-blog-schema";
import { getFrontendConfig } from "@/lib/config/frontend-config";

export const dynamic = "force-dynamic";

const VERTICAL_BLOG_KEYWORDS: Record<string, string[]> = {
  course: ["course", "curriculum", "exam", "admission", "coaching", "academic", "study", "syllabus", "learning"],
  academic: ["course", "curriculum", "exam", "admission", "coaching", "academic", "study", "syllabus", "learning"],
  job: ["career", "salary", "hiring", "placement", "job", "interview", "skills", "recruitment"],
  professional: ["career", "expert", "counseling", "faculty", "consultant", "specialist", "trust"],
  business: ["business", "management", "marketing", "lead", "growth", "agency", "subscription", "enterprise"],
  product: ["product", "marketplace", "digital", "commerce", "quality", "catalog", "brand"],
  service: ["service", "management", "digital", "support", "pipeline", "consulting"],
  property: ["real", "estate", "property", "commercial", "residential", "campus", "infrastructure"],
  vehicle: ["vehicle", "automotive", "car", "transport", "mobility", "electric"],
  event: ["event", "conference", "summit", "workshop", "expo", "fest", "culture"],
  dish: ["food", "restaurant", "dining", "menu", "kitchen", "culinary"],
  room: ["hostel", "hotel", "residential", "stay", "accommodation", "room"],
  financial: ["finance", "subscription", "margin", "fee", "investment", "loan", "tax"],
  places: ["campus", "city", "heritage", "travel", "destination", "culture"],
};

const STOP_WORDS = new Set(["and", "the", "for", "all", "with", "from", "into", "your"]);

function tokenizeTopic(text?: string | null): string[] {
  if (!text) return [];
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    )
  );
}

export async function GET(req: Request) {
  try {
    await ensureBlogPostsTable();
    await syncExpiredPromotions();
    const url = new URL(req.url);
    const isRelatedMode =
      url.searchParams.get("related") === "1" || url.searchParams.get("related") === "true";
    const categoryNameParam = url.searchParams.get("categoryName")?.trim() || "";
    const subCategoryNameParam = url.searchParams.get("subcategoryName")?.trim() || "";
    const categoryIdParam = url.searchParams.get("categoryId")?.trim();
    const subcategoryIdParam = url.searchParams.get("subcategoryId")?.trim();
    const categoryIdNum = categoryIdParam && /^\d+$/.test(categoryIdParam) ? Number(categoryIdParam) : null;
    const subcategoryIdNum =
      subcategoryIdParam && /^\d+$/.test(subcategoryIdParam) ? Number(subcategoryIdParam) : null;

    const search = url.searchParams.get("search")?.trim();
    const category = url.searchParams.get("category")?.trim();
    const subCategory = url.searchParams.get("subCategory")?.trim() || url.searchParams.get("sub_category")?.trim();
    const listingType = url.searchParams.get("listingType")?.trim().toLowerCase() || url.searchParams.get("listing_type")?.trim().toLowerCase();
    const businessCategoryIdParam = url.searchParams.get("businessCategoryId")?.trim() || url.searchParams.get("business_category_id")?.trim();
    const businessCategoryId = businessCategoryIdParam && /^\d+$/.test(businessCategoryIdParam) ? Number(businessCategoryIdParam) : null;
    const tag = url.searchParams.get("tag")?.trim();
    const featured = url.searchParams.get("featured");
    const strictInst = url.searchParams.get("strictInstitution") === "true";
    const paramInstId =
      url.searchParams.get("institutionId") ||
      url.searchParams.get("institution_id") ||
      url.searchParams.get("businessId") ||
      url.searchParams.get("business_id");
    const envInstId = (
      process.env.BUSINESS_ID ||
      process.env.NEXT_PUBLIC_BUSINESS_ID ||
      process.env.INSTITUTION_ID ||
      process.env.NEXT_PUBLIC_INSTITUTION_ID ||
      ""
    ).trim();
    const effectiveInstId =
      paramInstId && /^\d+$/.test(paramInstId)
        ? Number(paramInstId)
        : envInstId && /^\d+$/.test(envInstId)
        ? Number(envInstId)
        : null;

    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));
    const offset = (page - 1) * limit;

    const where: string[] = [
      "bp.status = 'published'",
      "COALESCE(bp.article_status, 'active') = 'active'",
      "COALESCE(bp.is_published, TRUE) = TRUE",
    ];
    const params: unknown[] = [];

    if (search) {
      params.push(`%${search}%`);
      where.push(`(
        bp.title ILIKE $${params.length} 
        OR bp.summary ILIKE $${params.length} 
        OR bp.tags ILIKE $${params.length}
        OR COALESCE(bp.business_category_name, '') ILIKE $${params.length}
        OR COALESCE(bp.category, '') ILIKE $${params.length}
        OR COALESCE(bp.sub_category, '') ILIKE $${params.length}
        OR COALESCE(ip.name, '') ILIKE $${params.length}
      )`);
    }

    if (!isRelatedMode) {
      if (listingType && listingType !== "all") {
        params.push(listingType);
        where.push(`LOWER(COALESCE(bp.listing_type, 'general')) = $${params.length}`);
      }

      if (businessCategoryId && businessCategoryId > 0) {
        params.push(businessCategoryId);
        where.push(`bp.business_category_id = $${params.length}`);
      }

      if (category && category !== "all" && category !== "All Categories") {
        params.push(category);
        where.push(`bp.category = $${params.length}`);
      }

      if (subCategory && subCategory !== "all") {
        params.push(subCategory);
        where.push(`bp.sub_category = $${params.length}`);
      }

      if (tag) {
        params.push(`%${tag}%`);
        where.push(`bp.tags ILIKE $${params.length}`);
      }

      if (featured === "true") {
        where.push(`bp.is_featured = true`);
      }
    }

    const isPlatformMode = getFrontendConfig().mode === "platform_admin";
    if (effectiveInstId && Number.isInteger(effectiveInstId) && effectiveInstId > 0) {
      params.push(effectiveInstId);
      if (isPlatformMode && !strictInst) {
        // In platform_admin mode, always include global platform articles alongside institution articles
        where.push(`(bp.institution_id = $${params.length} OR bp.institution_id IS NULL)`);
      } else {
        where.push(`(bp.institution_id = $${params.length})`);
      }
    }

    const whereSql = `WHERE ${where.join(" AND ")}`;

    if (isRelatedMode) {
      const candidateRes = await db.query(
        `
          SELECT 
            bp.id,
            bp.slug,
            bp.listing_type,
            bp.business_category_id,
            bp.business_category_name,
            bp.category_id,
            bp.category,
            bp.subcategory_id,
            bp.sub_category,
            bp.title,
            bp.summary,
            bp.cover_image,
            bp.tags,
            bp.is_featured,
            bp.is_sponsored,
            bp.promotion_status,
            bp.read_time_mins,
            bp.author_name,
            bp.author_role,
            bp.published_at,
            bp.created_at,
            bp.institution_id,
            ip.name AS institution_name
          FROM blog_posts bp
          LEFT JOIN institution_profiles ip ON ip.id = bp.institution_id
          ${whereSql}
          ORDER BY
            CASE WHEN bp.promotion_status = 'active' AND bp.is_sponsored = TRUE THEN 1 ELSE 0 END DESC,
            bp.is_featured DESC,
            COALESCE(bp.published_at, bp.created_at) DESC,
            bp.id DESC
          LIMIT 120
        `,
        params
      );

      const lowCatInput = categoryNameParam.toLowerCase();
      const lowSubInput = subCategoryNameParam.toLowerCase();
      const lowTypeInput = (listingType || "").toLowerCase();
      const topicTokens = Array.from(
        new Set([...tokenizeTopic(categoryNameParam), ...tokenizeTopic(subCategoryNameParam)])
      );
      const verticalTokens = VERTICAL_BLOG_KEYWORDS[lowTypeInput] || [];

      const scored = candidateRes.rows.map((row: Record<string, unknown>) => {
        let score = 0;
        const rowCat = String(row.category || "").toLowerCase();
        const rowSubCat = String(row.sub_category || "").toLowerCase();
        const rowBizCat = String(row.business_category_name || "").toLowerCase();
        const rowTitle = String(row.title || "").toLowerCase();
        const rowTags = String(row.tags || "").toLowerCase();
        const rowSummary = String(row.summary || "").toLowerCase();
        const rowType = String(row.listing_type || "").toLowerCase();

        if (subcategoryIdNum && Number(row.subcategory_id) === subcategoryIdNum) score += 120;
        if (categoryIdNum && Number(row.category_id) === categoryIdNum) score += 100;
        if (businessCategoryId && Number(row.business_category_id) === businessCategoryId) score += 85;
        if (lowSubInput && (rowSubCat === lowSubInput || rowBizCat === lowSubInput)) score += 75;
        if (lowCatInput && (rowCat === lowCatInput || rowSubCat === lowCatInput || rowBizCat === lowCatInput)) {
          score += 65;
        }
        if (lowTypeInput && lowTypeInput !== "all" && rowType === lowTypeInput) score += 45;

        const headingHaystack = `${rowTitle} ${rowCat} ${rowSubCat} ${rowBizCat} ${rowTags}`;
        for (const tok of topicTokens) {
          if (headingHaystack.includes(tok)) score += 22;
          else if (rowSummary.includes(tok)) score += 10;
        }
        for (const vtok of verticalTokens) {
          if (headingHaystack.includes(vtok)) score += 8;
          else if (rowSummary.includes(vtok)) score += 4;
        }

        const isSponsoredBoost = row.promotion_status === "active" && row.is_sponsored ? 6 : 0;
        const isFeaturedBoost = row.is_featured ? 3 : 0;
        return {
          ...row,
          relevanceScore: score + isSponsoredBoost + isFeaturedBoost,
          directMatchScore: score,
        };
      });

      scored.sort((a: { relevanceScore: number; id: unknown }, b: { relevanceScore: number; id: unknown }) => {
        if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
        return Number(b.id) - Number(a.id);
      });

      const sliced = scored.slice(0, limit);
      return NextResponse.json({
        blogs: sliced,
        total: sliced.length,
        hasExactMatch: sliced.some((r: { directMatchScore: number }) => r.directMatchScore >= 20),
      });
    }

    const [countResult, listResult] = await Promise.all([
      db.query<{ count: string }>(
        `
          SELECT COUNT(*)::text as count
          FROM blog_posts bp
          LEFT JOIN institution_profiles ip ON ip.id = bp.institution_id
          ${whereSql}
        `,
        params
      ),
      db.query(
        `
          SELECT 
            bp.id,
            bp.slug,
            bp.listing_type,
            bp.business_category_id,
            bp.business_category_name,
            bp.category_id,
            bp.category,
            bp.subcategory_id,
            bp.sub_category,
            bp.title,
            bp.summary,
            bp.cover_image,
            bp.video_url,
            bp.tags,
            bp.is_featured,
            bp.is_sponsored,
            bp.promotion_status,
            bp.promotion_placement,
            bp.submission_type,
            bp.submission_source,
            bp.company_name,
            bp.read_time_mins,
            bp.views_count,
            bp.author_name,
            bp.author_role,
            bp.author_avatar,
            bp.published_at,
            bp.created_at,
            bp.institution_id,
            ip.name AS institution_name,
            ip.slug AS institution_slug,
            (
              SELECT media.url
              FROM institution_media media
              WHERE media.institution_id = ip.id
                AND COALESCE(media.is_deleted, FALSE) = FALSE
                AND media.url IS NOT NULL AND media.url <> ''
                AND (lower(COALESCE(media.media_type, '')) = 'logo' OR lower(COALESCE(media.title, '')) LIKE '%logo%')
              ORDER BY media.sort_order ASC, media.id ASC
              LIMIT 1
            ) AS institution_logo
          FROM blog_posts bp
          LEFT JOIN institution_profiles ip ON ip.id = bp.institution_id
          ${whereSql}
          ORDER BY
            CASE WHEN bp.promotion_status = 'active' AND bp.is_sponsored = TRUE THEN 1 ELSE 0 END DESC,
            bp.is_featured DESC,
            bp.published_at DESC,
            bp.id DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `,
        [...params, limit, offset]
      ),
    ]);

    let finalBlogs = listResult.rows;
    let finalTotal = parseInt(countResult.rows[0]?.count || "0", 10);

    if (finalBlogs.length === 0 && effectiveInstId) {
      try {
        const newsRes = await db.query(
          `SELECT
             n.id,
             n.slug,
             n.title,
             n.content,
             n.published_at,
             n.created_at,
             n.image_urls,
             n.target_label,
             n.target_role_code,
             ip.name AS institution_name,
             ip.slug AS institution_slug
           FROM institution_news n
           LEFT JOIN institution_profiles ip ON ip.id = n.institution_id
           WHERE n.institution_id = $1 AND COALESCE(n.is_deleted, FALSE) = FALSE AND COALESCE(n.is_active, TRUE) = TRUE
           ORDER BY n.published_at DESC, n.id DESC
           LIMIT $2 OFFSET $3`,
          [effectiveInstId, limit, offset]
        );
        const countNews = await db.query(
          `SELECT COUNT(*)::text as count FROM institution_news WHERE institution_id = $1 AND COALESCE(n.is_deleted, FALSE) = FALSE AND COALESCE(n.is_active, TRUE) = TRUE`,
          [effectiveInstId]
        ).catch(async () => {
          return db.query(`SELECT COUNT(*)::text as count FROM institution_news WHERE institution_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE`, [effectiveInstId]);
        });
        finalTotal = parseInt(countNews.rows[0]?.count || "0", 10);
        finalBlogs = newsRes.rows.map((n: any) => ({
          id: n.id,
          slug: n.slug || `news-${n.id}`,
          title: n.title,
          category: "Campus News & Announcements",
          sub_category: n.target_role_code || "General",
          summary: n.content ? n.content.replace(/<[^>]*>?/gm, "").slice(0, 180) : n.title,
          content_html: n.content,
          cover_image: (Array.isArray(n.image_urls) && n.image_urls[0]) || "/images/placeholders/campus.jpg",
          video_url: null,
          tags: n.target_label || "Campus News",
          is_featured: true,
          read_time_mins: 3,
          views_count: 120,
          author_name: "Administration Desk",
          author_role: "Campus Notice Board",
          author_avatar: null,
          institution_name: n.institution_name || "Campus",
          institution_slug: n.institution_slug || null,
          published_at: n.published_at || n.created_at,
          created_at: n.created_at,
        }));
      } catch (newsErr) {
        console.warn("Failed to query institution_news fallback:", newsErr);
      }
    }

    return NextResponse.json({
      blogs: finalBlogs,
      total: finalTotal,
      page,
      limit,
      totalPages: Math.ceil(finalTotal / limit),
    });
  } catch (error: any) {
    console.error("[public/blogs/route] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to load articles" }, { status: 500 });
  }
}
