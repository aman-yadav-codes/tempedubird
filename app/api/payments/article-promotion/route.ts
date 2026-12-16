import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { ensureBlogPostsTable, logBlogAdminAction } from "@/lib/db/ensure-blog-schema";
import { sanitizeHttpUrl, sanitizePlainText } from "@/lib/security/sanitize-article";

/**
 * Initiates a gateway order (when gateway credentials exist) or saves a contributor's
 * manual transaction reference / proof while strictly keeping payment_status = 'pending'.
 * Never simulates or marks a payment as 'paid' from frontend claims.
 */
export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    await ensureBlogPostsTable();

    const body = await req.json();
    const articleId = Number(body.article_id ?? body.articleId);
    if (!Number.isInteger(articleId) || articleId <= 0) {
      return NextResponse.json({ error: "Valid article ID is required." }, { status: 400 });
    }

    const artRes = await db.query(
      `SELECT bp.*, pkg.id AS pkg_id, pkg.name AS pkg_name, pkg.price AS pkg_price, pkg.currency AS pkg_currency
       FROM blog_posts bp
       LEFT JOIN article_promotion_packages pkg ON pkg.id = bp.promotion_package_id
       WHERE bp.id = $1
       LIMIT 1`,
      [articleId]
    );
    if (artRes.rows.length === 0) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
    }
    const article = artRes.rows[0];
    if (Number(article.contributor_user_id) !== Number(user.id) && Number(article.author_id) !== Number(user.id)) {
      return NextResponse.json({ error: "Forbidden: You can only manage payment for your own article." }, { status: 403 });
    }

    if (article.payment_status === "paid") {
      return NextResponse.json({ error: "Payment is already verified and marked as Paid." }, { status: 400 });
    }

    const referenceNumber = sanitizePlainText(body.reference_number ?? body.referenceNumber, 120) || null;
    const proofUrl = sanitizeHttpUrl(body.proof_url ?? body.proofUrl);
    const paymentMethod = sanitizePlainText(body.payment_method ?? body.paymentMethod, 60) || "bank_upi_transfer";
    const notes = sanitizePlainText(body.notes, 500) || null;

    if (!article.promotion_package_id) {
      return NextResponse.json({ error: "No promotion package selected on this article." }, { status: 400 });
    }

    const existingPayRes = await db.query(
      `SELECT * FROM article_promotion_payments WHERE article_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
      [articleId]
    );

    const amount = Number(article.pkg_price || existingPayRes.rows[0]?.amount || 0);
    const currency = String(article.pkg_currency || existingPayRes.rows[0]?.currency || "INR");

    const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim();
    const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    const gatewayConfigured = Boolean(razorpayKeyId && razorpayKeySecret);

    let gatewayOrderId = existingPayRes.rows[0]?.gateway_order_id || `art_ord_${articleId}_${Date.now()}`;
    let razorpayOrderPayload: Record<string, unknown> | null = null;

    if (gatewayConfigured && body.action === "create_gateway_order" && razorpayKeyId && razorpayKeySecret) {
      const authHeader = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString("base64");
      const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: Math.round(amount * 100),
          currency,
          receipt: `article_${articleId}_${Date.now()}`,
          notes: {
            article_id: String(articleId),
            package_id: String(article.promotion_package_id),
            user_id: String(user.id),
          },
        }),
      });
      const rzpJson = await rzpRes.json().catch(() => ({}));
      if (!rzpRes.ok || !rzpJson?.id) {
        return NextResponse.json(
          { error: rzpJson?.error?.description || "Failed to initialize payment gateway order." },
          { status: 502 }
        );
      }
      gatewayOrderId = String(rzpJson.id);
      razorpayOrderPayload = {
        keyId: razorpayKeyId,
        orderId: gatewayOrderId,
        amount: rzpJson.amount,
        currency: rzpJson.currency,
      };
    }

    let paymentRow;
    if (existingPayRes.rows[0] && existingPayRes.rows[0].status === "pending") {
      const upd = await db.query(
        `UPDATE article_promotion_payments
         SET payment_method = COALESCE($1, payment_method),
             gateway_provider = COALESCE($2, gateway_provider),
             gateway_order_id = $3,
             reference_number = COALESCE($4, reference_number),
             proof_url = COALESCE($5, proof_url),
             notes = COALESCE($6, notes),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $7
         RETURNING *`,
        [
          paymentMethod,
          gatewayConfigured ? "Razorpay" : "Configured Payment Method",
          gatewayOrderId,
          referenceNumber,
          proofUrl,
          notes,
          existingPayRes.rows[0].id,
        ]
      );
      paymentRow = upd.rows[0];
    } else {
      const ins = await db.query(
        `INSERT INTO article_promotion_payments (
          article_id, package_id, user_id, amount, currency, payment_method, gateway_provider,
          gateway_order_id, reference_number, proof_url, status, notes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', $11)
        RETURNING *`,
        [
          articleId,
          article.promotion_package_id,
          user.id,
          amount,
          currency,
          paymentMethod,
          gatewayConfigured ? "Razorpay" : "Configured Payment Method",
          gatewayOrderId,
          referenceNumber,
          proofUrl,
          notes,
        ]
      );
      paymentRow = ins.rows[0];
    }

    await db.query(
      `UPDATE blog_posts SET payment_status = 'pending', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [articleId]
    );

    if (referenceNumber || proofUrl) {
      await logBlogAdminAction({
        articleId,
        actorUserId: user.id,
        actorName: user.full_name,
        actorRole: user.primary_role || "contributor",
        action: "payment_proof_submitted",
        previousState: { payment_status: article.payment_status },
        newState: { payment_status: "pending", reference_number: referenceNumber },
        notes: referenceNumber
          ? `Transaction reference submitted (${referenceNumber}); awaiting verification.`
          : "Payment proof uploaded; awaiting verification.",
      });
    }

    return NextResponse.json({
      payment: paymentRow,
      gatewayConfigured,
      razorpayOrder: razorpayOrderPayload,
      message: gatewayConfigured
        ? "Gateway order initialized. Complete checkout to verify payment."
        : "Payment record saved as Pending Verification. Platform Admin will verify and confirm your payment.",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to process payment request";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
