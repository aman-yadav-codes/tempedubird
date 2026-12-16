import { NextResponse } from "next/server";
import { getAuthenticatedUser, requirePermission } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { hasPermission, isPlatformAdminUser, type PermissionUser } from "@/lib/auth/permissions";
import { cancelActiveJob, scheduleJob } from "@/lib/scheduled-jobs";
import {
  ensureBlogPostsTable,
  logBlogAdminAction,
  syncExpiredPromotions,
} from "@/lib/db/ensure-blog-schema";
import { sanitizeArticleHtml } from "@/lib/security/sanitize-article";

type BlogStatus = "draft" | "review" | "published";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}

function parsePositiveInteger(value: unknown) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizeStatus(value: unknown): BlogStatus {
  if (value === "review") return "review";
  if (value === "published") return "published";
  return "draft";
}

function generateSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "") +
    "-" +
    Math.random().toString(36).substring(2, 7)
  );
}

import { getFrontendConfig } from "@/lib/config/frontend-config";

function getFirstPermittedInstitutionId(user: PermissionUser, permission: string) {
  if ((user as any).under_institution_id) return (user as any).under_institution_id;
  if ((user as any).business_id) return (user as any).business_id;
  const memberId = user.memberships?.find((membership) =>
    hasPermission(user, permission, { institutionId: membership.institution_id })
  )?.institution_id;
  if (memberId) return memberId;
  const config = getFrontendConfig();
  if (config.businessId) return config.businessId;
  return null;
}

function resolveInstitutionId(
  user: PermissionUser,
  permission: string,
  requestedInstitutionId?: number | null
) {
  if (isPlatformAdminUser(user)) return requestedInstitutionId ?? null;

  if (requestedInstitutionId) {
    if (hasPermission(user, permission, { institutionId: requestedInstitutionId })) {
      return requestedInstitutionId;
    }
    throw new Error("Forbidden: Admin access required");
  }

  const institutionId = getFirstPermittedInstitutionId(user, permission);
  if (institutionId) return institutionId;

  // For business owners or platform administrators with no strict institution mapping, fallback to null or default
  if (isPlatformAdminUser(user)) return null;
  const config = getFrontendConfig();
  if (config.businessId) return config.businessId;

  return null;
}

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    await ensureBlogPostsTable();
    await syncExpiredPromotions();

    const url = new URL(req.url);
    const requestedInstitutionId = parsePositiveInteger(url.searchParams.get("institutionId"));
    const search = url.searchParams.get("search")?.trim();
    const category = url.searchParams.get("category")?.trim();
    const status = url.searchParams.get("status")?.trim();
    const sourceFilter = url.searchParams.get("source")?.trim();
    const articleStatusFilter = url.searchParams.get("articleStatus")?.trim();
    const submissionTypeFilter = url.searchParams.get("submissionType")?.trim();
    const promotionStatusFilter = url.searchParams.get("promotionStatus")?.trim();
    const paymentStatusFilter = url.searchParams.get("paymentStatus")?.trim();

    const canSeePlatform = isPlatformAdminUser(user);
    const institutionIds = [
      ...(user.memberships?.map((membership) => membership.institution_id) ?? []),
      ...((user as any).under_institution_id ? [(user as any).under_institution_id] : []),
      ...((user as any).business_id ? [(user as any).business_id] : []),
    ];
    if (institutionIds.length === 0) {
      const config = getFrontendConfig();
      if (config.businessId) institutionIds.push(config.businessId);
    }

    const values: unknown[] = [];
    const filters: string[] = [];

    if (requestedInstitutionId) {
      if (!canSeePlatform && !institutionIds.includes(requestedInstitutionId)) {
        throw new Error("Forbidden: Admin access required");
      }
      values.push(requestedInstitutionId);
      filters.push(`bp.institution_id = $${values.length}`);
    } else if (!canSeePlatform) {
      if (institutionIds.length > 0) {
        values.push(institutionIds);
        filters.push(`(bp.institution_id = ANY($${values.length}::int[]) OR bp.institution_id IS NULL)`);
      }
    }

    if (search) {
      values.push(`%${search}%`);
      filters.push(`(bp.title ILIKE $${values.length} OR bp.summary ILIKE $${values.length} OR bp.tags ILIKE $${values.length})`);
    }

    if (category && category !== "all") {
      values.push(category);
      filters.push(`bp.category = $${values.length}`);
    }

    if (status && status !== "all") {
      values.push(status);
      filters.push(`bp.status = $${values.length}`);
    }

    if (sourceFilter && sourceFilter !== "all") {
      values.push(sourceFilter);
      filters.push(`COALESCE(bp.submission_source, 'admin_created') = $${values.length}`);
    }

    if (articleStatusFilter && articleStatusFilter !== "all") {
      values.push(articleStatusFilter);
      filters.push(`COALESCE(bp.article_status, 'draft') = $${values.length}`);
    }

    if (submissionTypeFilter && submissionTypeFilter !== "all") {
      values.push(submissionTypeFilter);
      filters.push(`COALESCE(bp.submission_type, 'free') = $${values.length}`);
    }

    if (promotionStatusFilter && promotionStatusFilter !== "all") {
      values.push(promotionStatusFilter);
      filters.push(`COALESCE(bp.promotion_status, 'not_promoted') = $${values.length}`);
    }

    if (paymentStatusFilter && paymentStatusFilter !== "all") {
      values.push(paymentStatusFilter);
      filters.push(`COALESCE(bp.payment_status, 'not_required') = $${values.length}`);
    }

    const whereClause = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

    const result = await db.query(
      `
        SELECT
          bp.*,
          COALESCE(users.full_name, cu.full_name) AS created_by_name,
          cu.email AS contributor_email,
          ip.name AS institution_name,
          ip.slug AS institution_slug,
          pkg.name AS promotion_package_name,
          pkg.price AS promotion_package_price,
          pkg.currency AS promotion_package_currency,
          pkg.duration_days AS promotion_package_duration_days,
          pkg.placement_type AS promotion_package_placement,
          pay.id AS latest_payment_id,
          pay.amount AS payment_amount,
          pay.currency AS payment_currency,
          pay.status AS latest_payment_status,
          pay.payment_method,
          pay.gateway_provider,
          pay.gateway_order_id,
          pay.gateway_payment_id,
          pay.reference_number,
          pay.proof_url,
          pay.verified_at AS payment_verified_at
        FROM blog_posts bp
        LEFT JOIN users ON users.id = bp.author_id
        LEFT JOIN users cu ON cu.id = bp.contributor_user_id
        LEFT JOIN institution_profiles ip ON ip.id = bp.institution_id
        LEFT JOIN article_promotion_packages pkg ON pkg.id = bp.promotion_package_id
        LEFT JOIN LATERAL (
          SELECT id, amount, currency, status, payment_method, gateway_provider, gateway_order_id, gateway_payment_id, reference_number, proof_url, verified_at
          FROM article_promotion_payments p
          WHERE p.article_id = bp.id
          ORDER BY p.created_at DESC, p.id DESC
          LIMIT 1
        ) pay ON TRUE
        ${whereClause}
        ORDER BY bp.updated_at DESC, bp.id DESC
      `,
      values
    );

    let analytics: Record<string, unknown> | undefined = undefined;
    if (canSeePlatform) {
      const [summaryRes, byRoleRes, byCatRes, popularRes, revenueRes] = await Promise.all([
        db.query(`
          SELECT
            COUNT(*)::int AS total_articles,
            COUNT(*) FILTER (WHERE COALESCE(submission_source, 'admin_created') = 'user_submitted')::int AS total_submissions,
            COUNT(*) FILTER (WHERE COALESCE(submission_source, 'admin_created') = 'admin_created')::int AS admin_articles,
            COUNT(*) FILTER (WHERE COALESCE(article_status, 'draft') = 'pending_review')::int AS pending_review,
            COUNT(*) FILTER (WHERE COALESCE(article_status, 'draft') = 'approved')::int AS approved_awaiting_activation,
            COUNT(*) FILTER (WHERE COALESCE(article_status, 'draft') = 'active')::int AS active_articles,
            COUNT(*) FILTER (WHERE COALESCE(article_status, 'draft') = 'inactive')::int AS inactive_articles,
            COUNT(*) FILTER (WHERE COALESCE(article_status, 'draft') = 'rejected')::int AS rejected_articles,
            COUNT(*) FILTER (WHERE COALESCE(submission_source, 'admin_created') = 'user_submitted' AND COALESCE(submission_type, 'free') = 'free')::int AS free_submissions,
            COUNT(*) FILTER (WHERE COALESCE(submission_type, 'free') = 'paid')::int AS paid_submissions,
            COUNT(*) FILTER (WHERE COALESCE(promotion_status, 'not_promoted') = 'active')::int AS active_promotions,
            COUNT(*) FILTER (WHERE COALESCE(promotion_status, 'not_promoted') = 'expired')::int AS expired_promotions
          FROM blog_posts
        `),
        db.query(`
          SELECT COALESCE(NULLIF(TRIM(contributor_role), ''), NULLIF(TRIM(author_role), ''), 'Contributor') AS role,
                 COUNT(*)::int AS count
          FROM blog_posts
          WHERE COALESCE(submission_source, 'admin_created') = 'user_submitted'
          GROUP BY 1
          ORDER BY count DESC
        `),
        db.query(`
          SELECT COALESCE(NULLIF(TRIM(category), ''), 'General') AS category,
                 COUNT(*)::int AS count
          FROM blog_posts
          GROUP BY 1
          ORDER BY count DESC
          LIMIT 12
        `),
        db.query(`
          SELECT id, title, slug, category, COALESCE(views_count, 0)::int AS views_count, author_name, is_sponsored, promotion_status
          FROM blog_posts
          WHERE COALESCE(article_status, 'draft') = 'active'
          ORDER BY COALESCE(views_count, 0) DESC, id DESC
          LIMIT 8
        `),
        db.query(`
          SELECT
            COUNT(*) FILTER (WHERE status = 'paid')::int AS paid_count,
            COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count,
            COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0)::numeric AS total_revenue
          FROM article_promotion_payments
        `),
      ]);
      const sum = summaryRes.rows[0] || {};
      const rev = revenueRes.rows[0] || {};
      analytics = {
        ...sum,
        paid_payments_count: Number(rev.paid_count || 0),
        pending_payments_count: Number(rev.pending_count || 0),
        total_promotion_revenue: Number(rev.total_revenue || 0),
        submissions_by_role: byRoleRes.rows,
        articles_by_category: byCatRes.rows,
        most_popular_articles: popularRes.rows,
      };
    }

    return NextResponse.json({
      data: result.rows,
      ...(analytics ? { analytics } : {}),
    });
  } catch (error) {
    const message = getErrorMessage(error);
    const status =
      message === "Unauthorized" || message.includes("Unauthorized")
        ? 401
        : message === "Forbidden: Admin access required"
        ? 403
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const requestedInstitutionId = parsePositiveInteger(body.institution_id ?? body.institutionId);
    const currentUser = await requirePermission(req, "content.blog.create", requestedInstitutionId);
    const institutionId = resolveInstitutionId(currentUser, "content.blog.create", requestedInstitutionId);

    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) return NextResponse.json({ error: "Title is required." }, { status: 400 });

    const slug = typeof body.slug === "string" && body.slug.trim()
      ? body.slug.trim().toLowerCase().replace(/[^\w-]/g, "")
      : generateSlug(title);

    const category = typeof body.category === "string" ? body.category.trim() : "Academic & Curriculum";
    const subCategory = typeof body.sub_category === "string" && body.sub_category.trim()
      ? body.sub_category.trim()
      : typeof body.subCategory === "string" && body.subCategory.trim()
      ? body.subCategory.trim()
      : null;
    const listingType =
      typeof body.listing_type === "string" && body.listing_type.trim()
        ? body.listing_type.trim().toLowerCase()
        : "general";
    const businessCategoryId = parsePositiveInteger(body.business_category_id ?? body.businessCategoryId);
    const businessCategoryName =
      typeof body.business_category_name === "string" && body.business_category_name.trim()
        ? body.business_category_name.trim()
        : null;
    const categoryId = parsePositiveInteger(body.category_id ?? body.categoryId);
    const subcategoryId = parsePositiveInteger(body.subcategory_id ?? body.subcategoryId);
    const coverImage = typeof body.cover_image === "string" ? body.cover_image.trim() : null;
    const videoUrl = typeof body.video_url === "string" ? body.video_url.trim() : null;
    const summary = typeof body.summary === "string" ? body.summary.trim() : null;
    const tags = typeof body.tags === "string" ? body.tags.trim() : null;
    const contentHtml = sanitizeArticleHtml(typeof body.content_html === "string" ? body.content_html : "");
    const content = body.content && typeof body.content === "object" ? body.content : {};
    const authorName = typeof body.author_name === "string" && body.author_name.trim() ? body.author_name.trim() : (currentUser.full_name || "Platform Editor");
    const authorRole = typeof body.author_role === "string" ? body.author_role.trim() : "Academic Contributor";
    const authorAvatar = typeof body.author_avatar === "string" ? body.author_avatar.trim() : null;
    const isFeatured = Boolean(body.is_featured);
    const readTimeMins = Number(body.read_time_mins) > 0 ? Number(body.read_time_mins) : 5;

    const metaTitle = typeof body.meta_title === "string" ? body.meta_title.trim() : title;
    const metaDescription = typeof body.meta_description === "string" ? body.meta_description.trim() : summary;
    const metaKeywords = typeof body.meta_keywords === "string" ? body.meta_keywords.trim() : tags;
    const canonicalUrl = typeof body.canonical_url === "string" ? body.canonical_url.trim() : null;

    const publishAt = typeof body.publish_at === "string" && body.publish_at ? new Date(body.publish_at) : null;
    const publishAtValue = publishAt && !Number.isNaN(publishAt.getTime()) ? publishAt.toISOString() : null;
    const status = publishAtValue && new Date(publishAtValue).getTime() <= Date.now()
      ? "published"
      : normalizeStatus(body.status);
    const articleStatus =
      status === "published" ? "active" : status === "review" ? "pending_review" : "draft";
    const isApproved = status === "published";
    const isPublished = status === "published";

    await ensureBlogPostsTable();

    const result = await db.query(
      `
        INSERT INTO blog_posts (
          institution_id,
          title,
          slug,
          listing_type,
          business_category_id,
          business_category_name,
          category_id,
          category,
          subcategory_id,
          sub_category,
          cover_image,
          video_url,
          summary,
          tags,
          content,
          content_html,
          status,
          article_status,
          is_approved,
          is_published,
          submission_source,
          submission_type,
          payment_status,
          promotion_status,
          is_featured,
          read_time_mins,
          author_id,
          author_name,
          author_role,
          author_avatar,
          meta_title,
          meta_description,
          meta_keywords,
          canonical_url,
          publish_at,
          published_at,
          created_by,
          updated_by,
          updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16,
          $17, $29, $30, $31, 'admin_created', 'free', 'not_required', 'not_promoted',
          $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28,
          CASE WHEN $17 = 'published' THEN CURRENT_TIMESTAMP ELSE NULL END,
          $20, $20, CURRENT_TIMESTAMP
        )
        RETURNING *
      `,
      [
        institutionId,
        title,
        slug,
        listingType,
        businessCategoryId,
        businessCategoryName,
        categoryId,
        category,
        subcategoryId,
        subCategory,
        coverImage,
        videoUrl,
        summary,
        tags,
        JSON.stringify(content),
        contentHtml,
        status,
        isFeatured,
        readTimeMins,
        currentUser.id,
        authorName,
        authorRole,
        authorAvatar,
        metaTitle,
        metaDescription,
        metaKeywords,
        canonicalUrl,
        publishAtValue,
        articleStatus,
        isApproved,
        isPublished,
      ]
    );

    const post = result.rows[0];
    await logBlogAdminAction({
      articleId: post.id,
      actorUserId: currentUser.id,
      actorName: currentUser.full_name || authorName,
      actorRole: isPlatformAdminUser(currentUser) ? "platform_admin" : "admin",
      action: "admin_created",
      previousState: {},
      newState: { article_status: articleStatus, status },
      notes: `Admin created article "${title}"`,
    });
    const jobKey = `blog:${post.id}:publish`;
    if (publishAtValue && status !== "published") {
      await scheduleJob({
        jobKey,
        title: `Publish blog: ${title}`,
        taskType: "blog_publish",
        resourceType: "blog_post",
        resourceId: post.id,
        scopeType: institutionId ? "institution" : "platform",
        institutionId,
        runAt: publishAtValue,
        payload: { blogPostId: post.id },
        createdBy: currentUser.id,
      });
    } else {
      await cancelActiveJob(jobKey);
    }

    return NextResponse.json({ data: post }, { status: 201 });
  } catch (error) {
    const message = getErrorMessage(error);
    const status = message === "Forbidden: Admin access required" ? 403 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
