import { NextResponse } from "next/server";
import { getAuthenticatedUser, requirePermission } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { hasPermission, isPlatformAdminUser, type PermissionUser } from "@/lib/auth/permissions";
import { cancelActiveJob, scheduleJob } from "@/lib/scheduled-jobs";
import {
  createInPlatformArticleNotification,
  ensureBlogPostsTable,
  logBlogAdminAction,
  syncExpiredPromotions,
} from "@/lib/db/ensure-blog-schema";
import { sanitizeArticleHtml, sanitizePlainText } from "@/lib/security/sanitize-article";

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

import { getFrontendConfig } from "@/lib/config/frontend-config";

function checkInstitutionAccess(user: any, institutionId: number | null): boolean {
  if (!institutionId || isPlatformAdminUser(user)) return true;
  const allowedInstIds = [
    ...(user.memberships?.map((m: any) => m.institution_id) ?? []),
    ...(user.under_institution_id ? [user.under_institution_id] : []),
    ...(user.business_id ? [user.business_id] : []),
  ];
  const config = getFrontendConfig();
  if (config.businessId) allowedInstIds.push(config.businessId);
  return allowedInstIds.includes(institutionId);
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = parsePositiveInteger(id);
    if (!postId) return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });

    const user = await getAuthenticatedUser(req);
    await ensureBlogPostsTable();
    await syncExpiredPromotions();

    const result = await db.query(
      `
        SELECT 
          bp.*,
          ip.name AS institution_name,
          ip.slug AS institution_slug,
          pkg.name AS promotion_package_name,
          pkg.price AS promotion_package_price,
          pkg.currency AS promotion_package_currency,
          pkg.duration_days AS promotion_package_duration_days,
          pkg.placement_type AS promotion_package_placement
        FROM blog_posts bp
        LEFT JOIN institution_profiles ip ON ip.id = bp.institution_id
        LEFT JOIN article_promotion_packages pkg ON pkg.id = bp.promotion_package_id
        WHERE bp.id = $1
      `,
      [postId]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    const post = result.rows[0];

    // Permission check
    if (!checkInstitutionAccess(user, post.institution_id)) {
      return NextResponse.json({ error: "Forbidden: Access denied" }, { status: 403 });
    }

    const [paymentsRes, auditRes] = await Promise.all([
      db
        .query(
          `SELECT * FROM article_promotion_payments WHERE article_id = $1 ORDER BY created_at DESC, id DESC`,
          [postId]
        )
        .catch(() => ({ rows: [] })),
      db
        .query(
          `SELECT * FROM blog_admin_audit_logs WHERE article_id = $1 ORDER BY created_at DESC, id DESC LIMIT 50`,
          [postId]
        )
        .catch(() => ({ rows: [] })),
    ]);

    return NextResponse.json({
      data: post,
      payments: paymentsRes.rows,
      auditLogs: auditRes.rows,
    });
  } catch (error) {
    const message = getErrorMessage(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = parsePositiveInteger(id);
    if (!postId) return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });

    const body = await req.json();
    const requestedInstitutionId = parsePositiveInteger(body.institution_id ?? body.institutionId);
    const currentUser = await requirePermission(req, "content.blog.update", requestedInstitutionId);

    await ensureBlogPostsTable();

    // Verify existing post
    const existing = await db.query(`SELECT * FROM blog_posts WHERE id = $1`, [postId]);
    if (existing.rows.length === 0) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    const currentPost = existing.rows[0];
    if (!checkInstitutionAccess(currentUser, currentPost.institution_id)) {
      return NextResponse.json({ error: "Forbidden: Access denied" }, { status: 403 });
    }

    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : currentPost.title;
    const slug = typeof body.slug === "string" && body.slug.trim() ? body.slug.trim() : currentPost.slug;
    const category = typeof body.category === "string" ? body.category.trim() : currentPost.category;
    const subCategory = typeof body.sub_category === "string"
      ? body.sub_category.trim()
      : typeof body.subCategory === "string"
      ? body.subCategory.trim()
      : currentPost.sub_category;
    const listingType =
      body.listing_type !== undefined
        ? (typeof body.listing_type === "string" && body.listing_type.trim() ? body.listing_type.trim().toLowerCase() : "general")
        : (currentPost.listing_type || "general");
    const businessCategoryId =
      body.business_category_id !== undefined || body.businessCategoryId !== undefined
        ? parsePositiveInteger(body.business_category_id ?? body.businessCategoryId)
        : currentPost.business_category_id;
    const businessCategoryName =
      body.business_category_name !== undefined
        ? (typeof body.business_category_name === "string" && body.business_category_name.trim() ? body.business_category_name.trim() : null)
        : currentPost.business_category_name;
    const categoryId =
      body.category_id !== undefined || body.categoryId !== undefined
        ? parsePositiveInteger(body.category_id ?? body.categoryId)
        : currentPost.category_id;
    const subcategoryId =
      body.subcategory_id !== undefined || body.subcategoryId !== undefined
        ? parsePositiveInteger(body.subcategory_id ?? body.subcategoryId)
        : currentPost.subcategory_id;
    const coverImage = typeof body.cover_image === "string" ? body.cover_image.trim() : currentPost.cover_image;
    const videoUrl = typeof body.video_url === "string" ? body.video_url.trim() : currentPost.video_url;
    const summary = typeof body.summary === "string" ? body.summary.trim() : currentPost.summary;
    const tags = typeof body.tags === "string" ? body.tags.trim() : currentPost.tags;
    const contentHtml =
      typeof body.content_html === "string"
        ? sanitizeArticleHtml(body.content_html)
        : currentPost.content_html;
    const content = body.content && typeof body.content === "object" ? body.content : currentPost.content;
    const authorName = typeof body.author_name === "string" ? body.author_name.trim() : currentPost.author_name;
    const authorRole = typeof body.author_role === "string" ? body.author_role.trim() : currentPost.author_role;
    const authorAvatar = typeof body.author_avatar === "string" ? body.author_avatar.trim() : currentPost.author_avatar;
    const isFeatured = body.is_featured !== undefined ? Boolean(body.is_featured) : currentPost.is_featured;
    const readTimeMins = Number(body.read_time_mins) > 0 ? Number(body.read_time_mins) : currentPost.read_time_mins;

    const metaTitle = typeof body.meta_title === "string" ? body.meta_title.trim() : currentPost.meta_title;
    const metaDescription = typeof body.meta_description === "string" ? body.meta_description.trim() : currentPost.meta_description;
    const metaKeywords = typeof body.meta_keywords === "string" ? body.meta_keywords.trim() : currentPost.meta_keywords;
    const canonicalUrl = typeof body.canonical_url === "string" ? body.canonical_url.trim() : currentPost.canonical_url;

    const institutionId = isPlatformAdminUser(currentUser)
      ? (body.institution_id !== undefined ? (parsePositiveInteger(body.institution_id) || null) : currentPost.institution_id)
      : currentPost.institution_id;

    const publishAt = typeof body.publish_at === "string" && body.publish_at ? new Date(body.publish_at) : null;
    const publishAtValue = publishAt && !Number.isNaN(publishAt.getTime()) ? publishAt.toISOString() : null;
    const isPlatformAdmin = isPlatformAdminUser(currentUser);
    let status = publishAtValue && new Date(publishAtValue).getTime() <= Date.now()
      ? "published"
      : (body.status ? normalizeStatus(body.status) : currentPost.status);
    let nextArticleStatus = currentPost.article_status || "draft";
    let nextApproved = Boolean(currentPost.is_approved);
    let nextPublished = Boolean(currentPost.is_published);

    if (isPlatformAdmin && body.status) {
      if (status === "published" && nextArticleStatus !== "rejected") {
        nextArticleStatus = "active";
        nextApproved = true;
        nextPublished = true;
      } else if (status === "review") {
        nextArticleStatus = "pending_review";
        nextPublished = false;
      } else if (status === "draft") {
        nextArticleStatus = nextArticleStatus === "rejected" ? "rejected" : "draft";
        nextPublished = false;
      }
    } else if (!isPlatformAdmin) {
      // Non-platform admins cannot self-approve/activate user-submitted articles
      if (currentPost.submission_source === "user_submitted") {
        status = currentPost.status;
      }
    }

    const result = await db.query(
      `
        UPDATE blog_posts
        SET
          title = $1,
          slug = $2,
          listing_type = $3,
          business_category_id = $4,
          business_category_name = $5,
          category_id = $6,
          category = $7,
          subcategory_id = $8,
          sub_category = $9,
          cover_image = $10,
          video_url = $11,
          summary = $12,
          tags = $13,
          content = $14::jsonb,
          content_html = $15,
          status = $16,
          article_status = $30,
          is_approved = $31,
          is_published = $32,
          is_featured = $17,
          read_time_mins = $18,
          author_name = $19,
          author_role = $20,
          author_avatar = $21,
          meta_title = $22,
          meta_description = $23,
          meta_keywords = $24,
          canonical_url = $25,
          institution_id = $26,
          publish_at = $27,
          published_at = CASE 
            WHEN $16 = 'published' AND published_at IS NULL THEN CURRENT_TIMESTAMP
            ELSE published_at
          END,
          updated_by = $28,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $29
        RETURNING *
      `,
      [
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
        authorName,
        authorRole,
        authorAvatar,
        metaTitle,
        metaDescription,
        metaKeywords,
        canonicalUrl,
        institutionId,
        publishAtValue,
        currentUser.id,
        postId,
        nextArticleStatus,
        nextApproved,
        nextPublished,
      ]
    );

    const updatedPost = result.rows[0];
    await logBlogAdminAction({
      articleId: postId,
      actorUserId: currentUser.id,
      actorName: currentUser.full_name || "Admin",
      actorRole: isPlatformAdmin ? "platform_admin" : "admin",
      action: "article_edited",
      previousState: { title: currentPost.title, status: currentPost.status, article_status: currentPost.article_status },
      newState: { title: updatedPost.title, status: updatedPost.status, article_status: updatedPost.article_status },
      notes: "Article details updated",
    });
    const jobKey = `blog:${updatedPost.id}:publish`;
    if (publishAtValue && status !== "published") {
      await scheduleJob({
        jobKey,
        title: `Publish blog: ${title}`,
        taskType: "blog_publish",
        resourceType: "blog_post",
        resourceId: updatedPost.id,
        scopeType: institutionId ? "institution" : "platform",
        institutionId,
        runAt: publishAtValue,
        payload: { blogPostId: updatedPost.id },
        createdBy: currentUser.id,
      });
    } else {
      await cancelActiveJob(jobKey);
    }

    return NextResponse.json({ data: updatedPost });
  } catch (error) {
    const message = getErrorMessage(error);
    const status = message === "Forbidden: Access denied" ? 403 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = parsePositiveInteger(id);
    if (!postId) return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });

    const currentUser = await requirePermission(req, "content.blog.delete");
    await ensureBlogPostsTable();

    const existing = await db.query(`SELECT * FROM blog_posts WHERE id = $1`, [postId]);
    if (existing.rows.length === 0) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    const currentPost = existing.rows[0];
    if (!checkInstitutionAccess(currentUser, currentPost.institution_id)) {
      return NextResponse.json({ error: "Forbidden: Access denied" }, { status: 403 });
    }

    await cancelActiveJob(`blog:${postId}:publish`);
    await logBlogAdminAction({
      articleId: postId,
      actorUserId: currentUser.id,
      actorName: currentUser.full_name || "Admin",
      actorRole: isPlatformAdminUser(currentUser) ? "platform_admin" : "admin",
      action: "article_deleted",
      previousState: { title: currentPost.title, article_status: currentPost.article_status },
      newState: { deleted: true },
      notes: `Deleted article "${currentPost.title}"`,
    });
    await db.query(`DELETE FROM blog_posts WHERE id = $1`, [postId]);

    return NextResponse.json({ success: true, message: "Article deleted successfully" });
  } catch (error) {
    const message = getErrorMessage(error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * Platform Admin workflow controller:
 * approve, reject, activate, deactivate, publish, unpublish,
 * toggle_featured, enable_promotion, disable_promotion, change_promotion_package, extend_promotion
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = parsePositiveInteger(id);
    if (!postId) return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });

    const currentUser = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(currentUser)) {
      return NextResponse.json(
        { error: "Forbidden: Only Platform Admin can control article approval, activation, or promotions." },
        { status: 403 }
      );
    }

    await ensureBlogPostsTable();
    const existingRes = await db.query(`SELECT * FROM blog_posts WHERE id = $1 LIMIT 1`, [postId]);
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }
    const post = existingRes.rows[0];

    const body = await req.json();
    const action = sanitizePlainText(body.action, 60).toLowerCase();
    const notes = sanitizePlainText(body.notes ?? body.reason, 500) || null;

    if (!action) {
      return NextResponse.json({ error: "Action is required." }, { status: 400 });
    }

    const prevState = {
      article_status: post.article_status,
      status: post.status,
      is_approved: post.is_approved,
      is_published: post.is_published,
      is_featured: post.is_featured,
      promotion_status: post.promotion_status,
      promotion_package_id: post.promotion_package_id,
      payment_status: post.payment_status,
    };

    let updatedRow: any = null;
    let notifTitle = "";
    let notifMsg = "";

    switch (action) {
      case "approve": {
        // Note: Approved articles remain non-public until explicitly activated
        const res = await db.query(
          `UPDATE blog_posts
           SET is_approved = TRUE,
               approved_by = $1,
               approved_at = CURRENT_TIMESTAMP,
               rejected_reason = NULL,
               article_status = CASE WHEN article_status = 'active' THEN 'active' ELSE 'approved' END,
               status = CASE WHEN article_status = 'active' THEN 'published' ELSE 'review' END,
               updated_by = $1,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $2
           RETURNING *`,
          [currentUser.id, postId]
        );
        updatedRow = res.rows[0];
        notifTitle = "Article Approved";
        notifMsg = `Your article "${post.title}" has been approved and is queued for activation.`;
        break;
      }

      case "reject": {
        const reason = notes || "Does not meet 143GB editorial guidelines.";
        const res = await db.query(
          `UPDATE blog_posts
           SET is_approved = FALSE,
               is_published = FALSE,
               status = 'draft',
               article_status = 'rejected',
               rejected_by = $1,
               rejected_at = CURRENT_TIMESTAMP,
               rejected_reason = $2,
               promotion_status = CASE WHEN promotion_status = 'active' THEN 'deactivated' ELSE promotion_status END,
               updated_by = $1,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3
           RETURNING *`,
          [currentUser.id, reason, postId]
        );
        updatedRow = res.rows[0];
        notifTitle = "Article Rejected";
        notifMsg = `Your submission "${post.title}" was not approved: ${reason}`;
        break;
      }

      case "activate":
      case "publish": {
        if (post.article_status === "rejected") {
          return NextResponse.json(
            { error: "Rejected articles cannot be published or activated." },
            { status: 400 }
          );
        }
        const res = await db.query(
          `UPDATE blog_posts
           SET is_approved = TRUE,
               approved_by = COALESCE(approved_by, $1),
               approved_at = COALESCE(approved_at, CURRENT_TIMESTAMP),
               is_published = TRUE,
               activated_by = $1,
               activated_at = CURRENT_TIMESTAMP,
               article_status = 'active',
               status = 'published',
               published_at = COALESCE(published_at, CURRENT_TIMESTAMP),
               updated_by = $1,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $2
           RETURNING *`,
          [currentUser.id, postId]
        );
        updatedRow = res.rows[0];
        notifTitle = "Article Published Live";
        notifMsg = `Your article "${post.title}" is now active and published on the 143GB blog.`;
        break;
      }

      case "deactivate":
      case "unpublish": {
        const res = await db.query(
          `UPDATE blog_posts
           SET is_published = FALSE,
               article_status = 'inactive',
               status = 'draft',
               updated_by = $1,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $2
           RETURNING *`,
          [currentUser.id, postId]
        );
        updatedRow = res.rows[0];
        notifTitle = "Article Deactivated";
        notifMsg = `Your article "${post.title}" has been deactivated from the public blog.`;
        break;
      }

      case "toggle_featured": {
        const nextFeat = !Boolean(post.is_featured);
        const res = await db.query(
          `UPDATE blog_posts SET is_featured = $1, updated_by = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 RETURNING *`,
          [nextFeat, currentUser.id, postId]
        );
        updatedRow = res.rows[0];
        break;
      }

      case "enable_promotion": {
        if (post.article_status === "rejected") {
          return NextResponse.json({ error: "Cannot promote a rejected article." }, { status: 400 });
        }
        const pkgId = parsePositiveInteger(body.package_id ?? body.promotion_package_id) || post.promotion_package_id;
        let durationDays = 30;
        let placementType = post.promotion_placement || "Sponsored Blog Placement";
        let featuredVis = true;

        if (pkgId) {
          const pkgRes = await db.query(
            `SELECT * FROM article_promotion_packages WHERE id = $1 LIMIT 1`,
            [pkgId]
          );
          if (pkgRes.rows[0]) {
            durationDays = Number(pkgRes.rows[0].duration_days || 30);
            placementType = pkgRes.rows[0].placement_type || placementType;
            featuredVis = Boolean(pkgRes.rows[0].featured_visibility);
          }
        }

        const allowUnpaid = Boolean(body.allow_complimentary);
        if (post.payment_status !== "paid" && !allowUnpaid) {
          return NextResponse.json(
            { error: "Verify payment as Paid before activating paid promotion (or grant complimentary admin override)." },
            { status: 400 }
          );
        }

        const res = await db.query(
          `UPDATE blog_posts
           SET promotion_package_id = COALESCE($1, promotion_package_id),
               promotion_status = 'active',
               is_sponsored = TRUE,
               promotion_placement = $2,
               is_featured = CASE WHEN $3 THEN TRUE ELSE is_featured END,
               promotion_starts_at = CURRENT_TIMESTAMP,
               promotion_expires_at = CURRENT_TIMESTAMP + ($4::int * INTERVAL '1 day'),
               updated_by = $5,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $6
           RETURNING *`,
          [pkgId, placementType, featuredVis, durationDays, currentUser.id, postId]
        );
        updatedRow = res.rows[0];
        notifTitle = "Paid Promotion Activated";
        notifMsg = `Sponsored promotion for "${post.title}" is now active for ${durationDays} days.`;
        break;
      }

      case "disable_promotion": {
        const res = await db.query(
          `UPDATE blog_posts
           SET promotion_status = 'deactivated',
               is_sponsored = FALSE,
               is_featured = CASE WHEN submission_source = 'user_submitted' THEN FALSE ELSE is_featured END,
               updated_by = $1,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $2
           RETURNING *`,
          [currentUser.id, postId]
        );
        updatedRow = res.rows[0];
        notifTitle = "Promotion Deactivated";
        notifMsg = `Promotional placement for "${post.title}" has been deactivated.`;
        break;
      }

      case "change_promotion_package": {
        const pkgId = parsePositiveInteger(body.package_id ?? body.promotion_package_id);
        if (!pkgId) return NextResponse.json({ error: "Valid package_id is required." }, { status: 400 });
        const pkgRes = await db.query(`SELECT * FROM article_promotion_packages WHERE id = $1 LIMIT 1`, [pkgId]);
        if (pkgRes.rows.length === 0) return NextResponse.json({ error: "Package not found." }, { status: 404 });
        const pkg = pkgRes.rows[0];
        const res = await db.query(
          `UPDATE blog_posts
           SET promotion_package_id = $1,
               promotion_placement = $2,
               submission_type = 'paid',
               is_sponsored = TRUE,
               promotion_expires_at = CASE
                 WHEN promotion_status = 'active' THEN COALESCE(promotion_starts_at, CURRENT_TIMESTAMP) + ($3::int * INTERVAL '1 day')
                 ELSE promotion_expires_at
               END,
               updated_by = $4,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $5
           RETURNING *`,
          [pkg.id, pkg.placement_type, Number(pkg.duration_days || 30), currentUser.id, postId]
        );
        updatedRow = res.rows[0];
        break;
      }

      case "extend_promotion": {
        const extendDays = parsePositiveInteger(body.extend_days) || 30;
        const res = await db.query(
          `UPDATE blog_posts
           SET promotion_status = 'active',
               is_sponsored = TRUE,
               promotion_starts_at = COALESCE(promotion_starts_at, CURRENT_TIMESTAMP),
               promotion_expires_at = GREATEST(COALESCE(promotion_expires_at, CURRENT_TIMESTAMP), CURRENT_TIMESTAMP) + ($1::int * INTERVAL '1 day'),
               updated_by = $2,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3
           RETURNING *`,
          [extendDays, currentUser.id, postId]
        );
        updatedRow = res.rows[0];
        notifTitle = "Promotion Extended";
        notifMsg = `Promotional duration for "${post.title}" has been extended by ${extendDays} days.`;
        break;
      }

      default:
        return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
    }

    await logBlogAdminAction({
      articleId: postId,
      actorUserId: currentUser.id,
      actorName: currentUser.full_name || "Platform Admin",
      actorRole: "platform_admin",
      action,
      previousState: prevState,
      newState: {
        article_status: updatedRow?.article_status,
        status: updatedRow?.status,
        is_approved: updatedRow?.is_approved,
        is_published: updatedRow?.is_published,
        is_featured: updatedRow?.is_featured,
        promotion_status: updatedRow?.promotion_status,
        promotion_package_id: updatedRow?.promotion_package_id,
      },
      notes: notes || `Executed "${action}"`,
    });

    if (notifTitle && (post.contributor_user_id || post.author_id)) {
      await createInPlatformArticleNotification({
        userId: post.contributor_user_id || post.author_id,
        title: notifTitle,
        message: notifMsg,
        link: "/content-creation",
      });
    }

    return NextResponse.json({ data: updatedRow });
  } catch (error) {
    const message = getErrorMessage(error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
