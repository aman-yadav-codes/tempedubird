import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import {
  createInPlatformArticleNotification,
  ensureBlogPostsTable,
  logBlogAdminAction,
  syncExpiredPromotions,
} from "@/lib/db/ensure-blog-schema";
import {
  estimateReadTimeMinutes,
  lexicalStateToSafeHtml,
  sanitizeArticleHtml,
  sanitizeHttpUrl,
  sanitizePlainText,
} from "@/lib/security/sanitize-article";

function buildArticleSlug(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return `${base || "article"}-${Math.random().toString(36).slice(2, 7)}`;
}

function resolveUserRoleLabel(user: Awaited<ReturnType<typeof getAuthenticatedUser>>): string {
  const primary = String(user.primary_role || "").trim();
  const membershipRole = user.memberships?.find((m) => m.role_name || m.role_code);
  const code = user.role_codes?.[0] || membershipRole?.role_code || "contributor";
  const label = membershipRole?.role_name || primary || code;
  return String(label)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    await ensureBlogPostsTable();
    await syncExpiredPromotions();

    const result = await db.query(
      `SELECT
        bp.id,
        bp.slug,
        bp.title,
        bp.category,
        bp.sub_category,
        bp.summary,
        bp.cover_image,
        bp.tags,
        bp.submission_source,
        bp.submission_type,
        bp.article_status,
        bp.status,
        bp.is_approved,
        bp.is_published,
        bp.rejected_reason,
        bp.payment_status,
        bp.promotion_package_id,
        bp.promotion_status,
        bp.promotion_starts_at,
        bp.promotion_expires_at,
        bp.promotion_placement,
        bp.is_sponsored,
        bp.is_featured,
        bp.views_count,
        bp.read_time_mins,
        bp.author_name,
        bp.contributor_role,
        bp.company_name,
        bp.website_url,
        bp.created_at,
        bp.updated_at,
        bp.published_at,
        pkg.name AS promotion_package_name,
        pkg.price AS promotion_package_price,
        pkg.currency AS promotion_package_currency,
        pkg.duration_days AS promotion_package_duration_days,
        pay.id AS latest_payment_id,
        pay.amount AS payment_amount,
        pay.currency AS payment_currency,
        pay.status AS latest_payment_status,
        pay.payment_method,
        pay.gateway_order_id,
        pay.reference_number,
        pay.proof_url
      FROM blog_posts bp
      LEFT JOIN article_promotion_packages pkg ON pkg.id = bp.promotion_package_id
      LEFT JOIN LATERAL (
        SELECT id, amount, currency, status, payment_method, gateway_order_id, reference_number, proof_url
        FROM article_promotion_payments p
        WHERE p.article_id = bp.id
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT 1
      ) pay ON TRUE
      WHERE bp.contributor_user_id = $1 OR bp.author_id = $1
      ORDER BY bp.created_at DESC, bp.id DESC`,
      [user.id]
    );

    return NextResponse.json({
      data: result.rows,
      authorDefaults: {
        name: user.full_name || "",
        role: resolveUserRoleLabel(user),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unauthorized";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    await ensureBlogPostsTable();

    const body = await req.json();

    const title = sanitizePlainText(body.title, 220);
    const category = sanitizePlainText(body.category, 120);
    const subCategory = sanitizePlainText(body.sub_category ?? body.subCategory, 120) || null;
    const summary = sanitizePlainText(body.summary, 600);
    const tags = sanitizePlainText(body.tags, 400);
    const companyName = sanitizePlainText(body.company_name ?? body.companyName, 200) || null;
    const websiteUrl = sanitizeHttpUrl(body.website_url ?? body.websiteUrl);
    const authorBio = sanitizePlainText(body.author_bio ?? body.authorBio, 1000) || null;
    const referencesText = sanitizePlainText(body.references_text ?? body.referencesText, 2000) || null;

    const rawAuthorName = sanitizePlainText(body.author_name ?? body.authorName, 160);
    const authorName = rawAuthorName || user.full_name || "143GB Contributor";
    // Always capture user's actual platform role server-side
    const contributorRole = resolveUserRoleLabel(user);

    const coverImage = sanitizeHttpUrl(body.cover_image ?? body.coverImage);
    const rawAdditional = Array.isArray(body.additional_images) ? body.additional_images : [];
    const additionalImages = rawAdditional
      .map((u: unknown) => sanitizeHttpUrl(u))
      .filter((u: string | null): u is string => Boolean(u))
      .slice(0, 8);

    const rawContentState = body.content && typeof body.content === "object" ? body.content : {};
    const htmlFromBody = sanitizeArticleHtml(body.content_html ?? body.contentHtml);
    const htmlFromLexical = lexicalStateToSafeHtml(rawContentState);
    const contentHtml = htmlFromBody || htmlFromLexical;

    const plainBodyWords = contentHtml
      .replace(/<[^>]*>/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    const declarationOriginal = Boolean(body.declaration_original);
    const declarationImages = Boolean(body.declaration_images);
    const declarationGuidelines = Boolean(body.declaration_guidelines);
    const declarationEditorial = Boolean(body.declaration_editorial);
    const declarationAccepted =
      Boolean(body.declaration_accepted) ||
      (declarationOriginal && declarationImages && declarationGuidelines && declarationEditorial);

    if (!title || title.length < 5) {
      return NextResponse.json({ error: "Please provide a valid article title (at least 5 characters)." }, { status: 400 });
    }
    if (!category) {
      return NextResponse.json({ error: "Please select an article category." }, { status: 400 });
    }
    if (!summary || summary.length < 20) {
      return NextResponse.json({ error: "Please write a short description (at least 20 characters)." }, { status: 400 });
    }
    if (plainBodyWords < 30) {
      return NextResponse.json({ error: "Full article content must contain at least 30 words." }, { status: 400 });
    }
    if (!coverImage) {
      return NextResponse.json({ error: "Please upload or provide a valid Featured Image." }, { status: 400 });
    }
    if (
      !declarationAccepted ||
      !declarationOriginal ||
      !declarationImages ||
      !declarationGuidelines ||
      !declarationEditorial
    ) {
      return NextResponse.json(
        { error: "All four content declarations and guidelines must be accepted before submitting." },
        { status: 400 }
      );
    }

    const submissionType = body.submission_type === "paid" ? "paid" : "free";
    let selectedPackage: {
      id: number;
      name: string;
      price: string | number;
      currency: string;
      duration_days: number;
      placement_type: string;
      featured_visibility: boolean;
    } | null = null;

    if (submissionType === "paid") {
      const packageId = Number(body.promotion_package_id ?? body.package_id);
      if (!Number.isInteger(packageId) || packageId <= 0) {
        return NextResponse.json(
          { error: "Please select an active Paid Promotion Package." },
          { status: 400 }
        );
      }
      const pkgRes = await db.query(
        `SELECT id, name, price, currency, duration_days, placement_type, featured_visibility
         FROM article_promotion_packages
         WHERE id = $1 AND is_active = TRUE
         LIMIT 1`,
        [packageId]
      );
      if (pkgRes.rows.length === 0) {
        return NextResponse.json(
          { error: "Selected promotion package is unavailable or inactive." },
          { status: 400 }
        );
      }
      selectedPackage = pkgRes.rows[0];
    }

    const slug = buildArticleSlug(title);
    const readTimeMins = estimateReadTimeMinutes(contentHtml);
    const paymentStatus = submissionType === "paid" ? "pending" : "not_required";
    const promotionStatus = submissionType === "paid" ? "pending_activation" : "not_promoted";

    const insertRes = await db.query(
      `INSERT INTO blog_posts (
        institution_id,
        title,
        slug,
        listing_type,
        category,
        sub_category,
        cover_image,
        summary,
        tags,
        content,
        content_html,
        status,
        article_status,
        is_approved,
        is_published,
        is_featured,
        read_time_mins,
        author_id,
        author_name,
        author_role,
        author_avatar,
        meta_title,
        meta_description,
        meta_keywords,
        submission_source,
        submission_type,
        contributor_user_id,
        contributor_role,
        company_name,
        website_url,
        author_bio,
        references_text,
        additional_images,
        declaration_accepted,
        declaration_accepted_at,
        promotion_package_id,
        promotion_status,
        promotion_placement,
        is_sponsored,
        payment_status,
        created_by,
        updated_by,
        updated_at
      )
      VALUES (
        NULL, $1, $2, 'general', $3, $4, $5, $6, $7, $8::jsonb, $9,
        'review', 'pending_review', FALSE, FALSE, FALSE, $10,
        $11, $12, $13, $14, $15, $16, $17,
        'user_submitted', $18, $11, $13, $19, $20, $21, $22, $23::jsonb,
        TRUE, CURRENT_TIMESTAMP,
        $24, $25, $26, $27, $28,
        $11, $11, CURRENT_TIMESTAMP
      )
      RETURNING *`,
      [
        title,
        slug,
        category,
        subCategory,
        coverImage,
        summary,
        tags,
        JSON.stringify(rawContentState),
        contentHtml,
        readTimeMins,
        user.id,
        authorName,
        contributorRole,
        user.avatar_url || null,
        title.slice(0, 200),
        summary.slice(0, 250),
        tags.slice(0, 250),
        submissionType,
        companyName,
        websiteUrl,
        authorBio,
        referencesText,
        JSON.stringify(additionalImages),
        selectedPackage ? selectedPackage.id : null,
        promotionStatus,
        selectedPackage ? selectedPackage.placement_type : null,
        submissionType === "paid",
        paymentStatus,
      ]
    );

    const article = insertRes.rows[0];
    let paymentRecord = null;

    if (submissionType === "paid" && selectedPackage) {
      const orderRef = `art_ord_${article.id}_${Date.now()}`;
      const payRes = await db.query(
        `INSERT INTO article_promotion_payments (
          article_id, package_id, user_id, amount, currency, payment_method, gateway_provider, gateway_order_id, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
        RETURNING *`,
        [
          article.id,
          selectedPackage.id,
          user.id,
          Number(selectedPackage.price || 0),
          selectedPackage.currency || "INR",
          sanitizePlainText(body.payment_method, 50) || "online_gateway",
          process.env.RAZORPAY_KEY_ID ? "Razorpay" : "Configured Payment Method",
          orderRef,
        ]
      );
      paymentRecord = payRes.rows[0];
    }

    await logBlogAdminAction({
      articleId: article.id,
      actorUserId: user.id,
      actorName: authorName,
      actorRole: contributorRole,
      action: submissionType === "paid" ? "user_submitted_paid" : "user_submitted_free",
      previousState: {},
      newState: {
        article_status: "pending_review",
        submission_type: submissionType,
        payment_status: paymentStatus,
        promotion_status: promotionStatus,
      },
      notes: `Submitted by ${authorName} (${contributorRole})${selectedPackage ? ` with package "${selectedPackage.name}"` : ""}`,
    });

    // In-platform dashboard notification for platform admins (no email)
    try {
      const admins = await db.query<{ user_id: number }>(
        `SELECT DISTINCT ur.user_id
         FROM user_roles ur
         INNER JOIN roles r ON r.id = ur.role_id
         WHERE LOWER(r.code) IN ('platform_admin', 'super_admin')
         LIMIT 20`
      );
      for (const adm of admins.rows) {
        await createInPlatformArticleNotification({
          userId: adm.user_id,
          title: `New ${submissionType === "paid" ? "Paid " : ""}Article Submission`,
          message: `"${title}" submitted by ${authorName} (${contributorRole}) is awaiting review.`,
          link: "/platformadmin/content/blog",
        });
      }
    } catch {}

    const gatewayConfigured = Boolean(
      process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
    );

    return NextResponse.json(
      {
        data: article,
        payment: paymentRecord,
        package: selectedPackage,
        gatewayConfigured,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to submit article";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
