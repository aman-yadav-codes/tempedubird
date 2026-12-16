import crypto from "crypto";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import {
  createInPlatformArticleNotification,
  ensureBlogPostsTable,
  logBlogAdminAction,
} from "@/lib/db/ensure-blog-schema";
import { sanitizePlainText } from "@/lib/security/sanitize-article";

/**
 * Verifies an article promotion payment:
 * - Either via cryptographic HMAC-SHA256 gateway signature against RAZORPAY_KEY_SECRET
 * - Or by an authenticated Platform Admin explicitly confirming payment / failure / refund.
 */
export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    await ensureBlogPostsTable();

    const body = await req.json();
    const articleId = Number(body.article_id ?? body.articleId);
    const paymentId = Number(body.payment_id ?? body.paymentId) || null;
    if (!Number.isInteger(articleId) || articleId <= 0) {
      return NextResponse.json({ error: "Valid article_id is required." }, { status: 400 });
    }

    const isAdmin = isPlatformAdminUser(user);

    const artRes = await db.query(`SELECT * FROM blog_posts WHERE id = $1 LIMIT 1`, [articleId]);
    if (artRes.rows.length === 0) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
    }
    const article = artRes.rows[0];

    const payRes = await db.query(
      paymentId
        ? `SELECT * FROM article_promotion_payments WHERE id = $1 AND article_id = $2 LIMIT 1`
        : `SELECT * FROM article_promotion_payments WHERE article_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
      paymentId ? [paymentId, articleId] : [articleId]
    );
    const paymentRow = payRes.rows[0];

    // Path 1: Cryptographic Gateway Signature Verification (Razorpay)
    const gatewayOrderId = sanitizePlainText(body.gateway_order_id ?? body.razorpay_order_id, 140);
    const gatewayPaymentId = sanitizePlainText(body.gateway_payment_id ?? body.razorpay_payment_id, 140);
    const gatewaySignature = sanitizePlainText(body.gateway_signature ?? body.razorpay_signature, 260);

    if (gatewayOrderId && gatewayPaymentId && gatewaySignature) {
      const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
      if (!secret) {
        return NextResponse.json(
          { error: "Payment gateway secret is not configured on the server." },
          { status: 503 }
        );
      }

      const expectedSig = crypto
        .createHmac("sha256", secret)
        .update(`${gatewayOrderId}|${gatewayPaymentId}`)
        .digest("hex");

      const valid =
        expectedSig.length === gatewaySignature.length &&
        crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(gatewaySignature));

      if (!valid) {
        if (paymentRow) {
          await db.query(
            `UPDATE article_promotion_payments SET status = 'failed', notes = 'Invalid gateway signature', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
            [paymentRow.id]
          );
        }
        await db.query(`UPDATE blog_posts SET payment_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [articleId]);
        return NextResponse.json({ error: "Payment signature verification failed." }, { status: 400 });
      }

      if (paymentRow) {
        await db.query(
          `UPDATE article_promotion_payments
           SET status = 'paid',
               gateway_order_id = $1,
               gateway_payment_id = $2,
               gateway_signature = $3,
               verified_by = $4,
               verified_at = CURRENT_TIMESTAMP,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $5`,
          [gatewayOrderId, gatewayPaymentId, gatewaySignature, user.id, paymentRow.id]
        );
      }

      await db.query(
        `UPDATE blog_posts
         SET payment_status = 'paid',
             promotion_status = CASE WHEN promotion_status = 'not_promoted' THEN 'pending_activation' ELSE promotion_status END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [articleId]
      );

      await logBlogAdminAction({
        articleId,
        actorUserId: user.id,
        actorName: user.full_name,
        actorRole: user.primary_role || "contributor",
        action: "payment_verified_gateway",
        previousState: { payment_status: article.payment_status },
        newState: { payment_status: "paid", gateway_payment_id: gatewayPaymentId },
        notes: `Verified cryptographic payment ${gatewayPaymentId}. Pending editorial approval & activation.`,
      });

      return NextResponse.json({ verified: true, payment_status: "paid" });
    }

    // Path 2: Platform Admin Payment Verification Control (ordinary users cannot self-mark paid)
    if (!isAdmin) {
      return NextResponse.json(
        { error: "Forbidden: Only Platform Admin or verified payment gateway confirmation can update payment status." },
        { status: 403 }
      );
    }

    const nextStatus = sanitizePlainText(body.status, 30).toLowerCase();
    if (!["pending", "paid", "failed", "refunded", "not_required"].includes(nextStatus)) {
      return NextResponse.json({ error: "Invalid payment status." }, { status: 400 });
    }
    const notes = sanitizePlainText(body.notes, 500) || null;
    const refNo = sanitizePlainText(body.reference_number, 120) || null;

    if (paymentRow && nextStatus !== "not_required") {
      await db.query(
        `UPDATE article_promotion_payments
         SET status = $1,
             reference_number = COALESCE($2, reference_number),
             notes = COALESCE($3, notes),
             verified_by = $4,
             verified_at = CASE WHEN $1 = 'paid' THEN CURRENT_TIMESTAMP ELSE verified_at END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $5`,
        [nextStatus, refNo, notes, user.id, paymentRow.id]
      );
    }

    await db.query(
      `UPDATE blog_posts
       SET payment_status = $1,
           promotion_status = CASE
             WHEN $1 IN ('failed', 'refunded') AND promotion_status = 'active' THEN 'deactivated'
             WHEN $1 = 'paid' AND promotion_status = 'not_promoted' THEN 'pending_activation'
             ELSE promotion_status
           END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [nextStatus, articleId]
    );

    await logBlogAdminAction({
      articleId,
      actorUserId: user.id,
      actorName: user.full_name || "Platform Admin",
      actorRole: "platform_admin",
      action: `admin_payment_${nextStatus}`,
      previousState: { payment_status: article.payment_status },
      newState: { payment_status: nextStatus },
      notes: notes || `Payment status updated to "${nextStatus}" by Platform Admin.`,
    });

    await createInPlatformArticleNotification({
      userId: article.contributor_user_id || article.author_id,
      title: `Article Payment Update: ${nextStatus.toUpperCase()}`,
      message: `Payment status for "${article.title}" is now ${nextStatus}.`,
      link: "/content-creation",
    });

    return NextResponse.json({ verified: nextStatus === "paid", payment_status: nextStatus });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to verify payment";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
