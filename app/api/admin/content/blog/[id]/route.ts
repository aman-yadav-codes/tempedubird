import { NextResponse } from "next/server";
import { getAuthenticatedUser, requirePermission } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { hasPermission, isPlatformAdminUser, type PermissionUser } from "@/lib/auth/permissions";
import { cancelActiveJob, scheduleJob } from "@/lib/scheduled-jobs";
import { ensureBlogPostsTable } from "@/lib/db/ensure-blog-schema";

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

    const result = await db.query(
      `
        SELECT 
          bp.*,
          ip.name AS institution_name,
          ip.slug AS institution_slug
        FROM blog_posts bp
        LEFT JOIN institution_profiles ip ON ip.id = bp.institution_id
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

    return NextResponse.json({ data: post });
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
    const contentHtml = typeof body.content_html === "string" ? body.content_html : currentPost.content_html;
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
    const status = publishAtValue && new Date(publishAtValue).getTime() <= Date.now()
      ? "published"
      : (body.status ? normalizeStatus(body.status) : currentPost.status);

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
      ]
    );

    const updatedPost = result.rows[0];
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
    await db.query(`DELETE FROM blog_posts WHERE id = $1`, [postId]);

    return NextResponse.json({ success: true, message: "Article deleted successfully" });
  } catch (error) {
    const message = getErrorMessage(error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
