import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import {
  ensureVerificationSchema,
  getVerificationServiceSettings,
} from "@/lib/db/ensure-verification-schema";
import { getCompanyPaymentMethods } from "@/lib/queries/company";
import { sanitizePlainText } from "@/lib/security/sanitize-article";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await ensureVerificationSchema();

    let user: { id?: number } | null = null;
    try {
      user = await getAuthenticatedUser(req);
    } catch {
      user = null;
    }

    const [settings, paymentMethods, paymentSettingsRes] = await Promise.all([
      getVerificationServiceSettings(db),
      getCompanyPaymentMethods(db, { activeOnly: true }).catch(() => []),
      db
        .query(
          `SELECT upi_id, qr_image_url, is_active
           FROM payment_settings
           WHERE scope_type = 'platform' AND institution_id IS NULL AND is_active = TRUE
           LIMIT 1`
        )
        .catch(() => ({ rows: [] })),
    ]);

    let myBusinesses: Array<Record<string, unknown>> = [];
    let myProfessionals: Array<Record<string, unknown>> = [];
    let myRequests: Array<Record<string, unknown>> = [];

    if (user?.id) {
      const [bRes, pRes, rRes] = await Promise.all([
        db
          .query(
            `SELECT id, name, slug, city, state, address, phone, email, is_verified, verified_at, verification_status
             FROM business_profiles
             WHERE user_id = $1 AND COALESCE(is_active, TRUE) = TRUE
             ORDER BY id DESC`,
            [user.id]
          )
          .catch(() => ({ rows: [] })),
        db
          .query(
            `SELECT id, name, slug, profession_type, city, state, address, phone, email, is_verified, verified_at, verification_status
             FROM professional_profiles
             WHERE user_id = $1 AND COALESCE(is_active, TRUE) = TRUE
             ORDER BY id DESC`,
            [user.id]
          )
          .catch(() => ({ rows: [] })),
        db
          .query(
            `SELECT id, profile_type, profile_name, fee_amount, fee_currency, payment_status, verification_status, verified_at, created_at
             FROM verification_requests
             WHERE requester_user_id = $1 OR target_user_id = $1
             ORDER BY created_at DESC
             LIMIT 20`,
            [user.id]
          )
          .catch(() => ({ rows: [] })),
      ]);
      myBusinesses = bRes.rows;
      myProfessionals = pRes.rows;
      myRequests = rRes.rows;
    }

    const gatewayConfigured = Boolean(
      process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
    );

    return NextResponse.json({
      success: true,
      settings,
      paymentMethods,
      platformUpi: paymentSettingsRes.rows?.[0] || null,
      gatewayConfigured,
      myProfiles: {
        businesses: myBusinesses,
        professionals: myProfessionals,
        requests: myRequests,
      },
    });
  } catch (err: unknown) {
    console.error("[GET /api/public/verification-services] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load verification services" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await ensureVerificationSchema();
    const settings = await getVerificationServiceSettings(db);
    if (!settings.is_enabled) {
      return NextResponse.json(
        { error: "Verification services are currently unavailable." },
        { status: 400 }
      );
    }

    let user: { id?: number } | null = null;
    try {
      user = await getAuthenticatedUser(req);
    } catch {
      user = null;
    }

    const body = await req.json();
    const profileType =
      String(body.profile_type || body.profileType || "business").toLowerCase() === "professional"
        ? "professional"
        : "business";

    const contactName = sanitizePlainText(body.contact_name ?? body.contactName, 200);
    const profileName = sanitizePlainText(body.profile_name ?? body.profileName, 200);
    const email = sanitizePlainText(body.email, 200) || null;
    const phone = sanitizePlainText(body.phone, 60);
    const city = sanitizePlainText(body.city, 120) || null;
    const state = sanitizePlainText(body.state, 120) || null;
    const fullAddress = sanitizePlainText(body.full_address ?? body.address, 600);
    const paymentMethod = sanitizePlainText(body.payment_method ?? body.paymentMethod, 80) || "bank_upi_transfer";
    const paymentReference = sanitizePlainText(body.payment_reference ?? body.paymentReference, 160) || null;
    const businessId = Number(body.business_id ?? body.businessId) > 0 ? Number(body.business_id ?? body.businessId) : null;
    const professionalId =
      Number(body.professional_id ?? body.professionalId) > 0
        ? Number(body.professional_id ?? body.professionalId)
        : null;
    const requestedCurrency = String(body.currency || settings.currency || "INR").toUpperCase();

    if (!contactName || !profileName || !phone || !fullAddress) {
      return NextResponse.json(
        { error: "Contact name, profile/business name, phone, and physical address are required." },
        { status: 400 }
      );
    }

    const feeAmount =
      requestedCurrency === "USD"
        ? profileType === "professional"
          ? Number(settings.usd_professional_fee || settings.professional_fee_amount)
          : Number(settings.usd_business_fee || settings.business_fee_amount)
        : profileType === "professional"
        ? Number(settings.professional_fee_amount)
        : Number(settings.business_fee_amount);
    const feeCurrency = requestedCurrency === "USD" ? "USD" : settings.currency || "INR";

    const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim();
    const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    const gatewayConfigured = Boolean(razorpayKeyId && razorpayKeySecret);

    let gatewayOrderId: string | null = null;
    let razorpayOrderPayload: Record<string, unknown> | null = null;

    if (body.action === "create_gateway_order" && gatewayConfigured && razorpayKeyId && razorpayKeySecret) {
      const authHeader = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString("base64");
      const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: Math.round(feeAmount * 100),
          currency: feeCurrency,
          receipt: `verif_${profileType}_${Date.now()}`,
          notes: {
            profile_type: profileType,
            profile_name: profileName,
            requester_user_id: user?.id ? String(user.id) : "guest",
          },
        }),
      });
      const rzpJson = await rzpRes.json().catch(() => ({}));
      if (!rzpRes.ok || !rzpJson?.id) {
        return NextResponse.json(
          { error: rzpJson?.error?.description || "Failed to create verification payment order." },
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

    const insertRes = await db.query(
      `INSERT INTO verification_requests (
         profile_type, business_id, professional_id, target_user_id, requester_user_id,
         contact_name, profile_name, email, phone, city, state, full_address,
         fee_amount, fee_currency, payment_status, payment_method, payment_reference,
         gateway_order_id, verification_status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'pending', $15, $16, $17, 'pending')
       RETURNING *`,
      [
        profileType,
        profileType === "business" ? businessId : null,
        profileType === "professional" ? professionalId : null,
        user?.id ? Number(user.id) : null,
        user?.id ? Number(user.id) : null,
        contactName,
        profileName,
        email,
        phone,
        city,
        state,
        fullAddress,
        feeAmount,
        feeCurrency,
        paymentMethod,
        paymentReference,
        gatewayOrderId,
      ]
    );

    const requestRow = insertRes.rows[0];

    // Log enquiry in platform_activities so Platform Admin Enquiries feed captures it too
    await db
      .query(
        `INSERT INTO platform_activities (
           record_type, business_id, professional_id, customer_user_id,
           customer_name, customer_email, customer_phone,
           subject, message, status, metadata
         ) VALUES (
           'enquiry', $1, $2, $3, $4, $5, $6, $7, $8, 'new', $9::jsonb
         )`,
        [
          profileType === "business" ? businessId : null,
          profileType === "professional" ? professionalId : null,
          user?.id ? Number(user.id) : null,
          contactName,
          email,
          phone,
          `Physical Verification Request (${profileType === "business" ? "Business" : "Professional"}): ${profileName}`,
          `Address: ${fullAddress}${city ? `, ${city}` : ""}${state ? `, ${state}` : ""} | One-Time Verification Fee: ${feeCurrency} ${feeAmount}${paymentReference ? ` | Ref: ${paymentReference}` : ""}`,
          JSON.stringify({
            source: "verification_services",
            verification_request_id: requestRow.id,
            profile_type: profileType,
            fee_amount: feeAmount,
            fee_currency: feeCurrency,
          }),
        ]
      )
      .catch(() => {});

    return NextResponse.json({
      success: true,
      request: requestRow,
      razorpayOrder: razorpayOrderPayload,
      message: "Physical verification request submitted successfully. Platform Admin will review and complete physical verification.",
    });
  } catch (err: unknown) {
    console.error("[POST /api/public/verification-services] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit verification request" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    await ensureVerificationSchema();
    const body = await req.json();
    const requestId = Number(body.request_id ?? body.requestId);
    const gatewayOrderId = sanitizePlainText(body.razorpay_order_id ?? body.gateway_order_id, 140);
    const gatewayPaymentId = sanitizePlainText(body.razorpay_payment_id ?? body.gateway_payment_id, 140);
    const gatewaySignature = sanitizePlainText(body.razorpay_signature ?? body.gateway_signature, 260);

    if (!Number.isInteger(requestId) || requestId <= 0 || !gatewayOrderId || !gatewayPaymentId || !gatewaySignature) {
      return NextResponse.json({ error: "Invalid payment verification payload." }, { status: 400 });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
    if (!secret) {
      return NextResponse.json({ error: "Payment gateway secret not configured." }, { status: 503 });
    }

    const expectedSig = crypto
      .createHmac("sha256", secret)
      .update(`${gatewayOrderId}|${gatewayPaymentId}`)
      .digest("hex");

    const valid =
      expectedSig.length === gatewaySignature.length &&
      crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(gatewaySignature));

    if (!valid) {
      return NextResponse.json({ error: "Payment signature verification failed." }, { status: 400 });
    }

    const upd = await db.query(
      `UPDATE verification_requests
       SET payment_status = 'paid',
           gateway_order_id = $1,
           gateway_payment_id = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING *`,
      [gatewayOrderId, gatewayPaymentId, requestId]
    );

    return NextResponse.json({
      success: true,
      request: upd.rows[0] || null,
      message: "One-time verification payment verified successfully.",
    });
  } catch (err: unknown) {
    console.error("[PATCH /api/public/verification-services] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to verify payment" },
      { status: 500 }
    );
  }
}
