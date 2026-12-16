import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import {
  ensureVerificationSchema,
  getVerificationServiceSettings,
} from "@/lib/db/ensure-verification-schema";
import { sanitizePlainText } from "@/lib/security/sanitize-article";

export const dynamic = "force-dynamic";

async function requirePlatformAdmin(req: Request) {
  let user: Awaited<ReturnType<typeof getAuthenticatedUser>> | null = null;
  try {
    user = await getAuthenticatedUser(req);
  } catch {
    return { errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }), user: null };
  }
  if (!user) {
    return { errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }), user: null };
  }
  if (!isPlatformAdminUser(user)) {
    return {
      errorResponse: NextResponse.json({ error: "Forbidden: Platform Admin access required" }, { status: 403 }),
      user: null,
    };
  }
  return { errorResponse: null, user };
}

export async function GET(req: Request) {
  try {
    const auth = await requirePlatformAdmin(req);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;

    await ensureVerificationSchema();

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search") || "").trim().toLowerCase();

    const [settings, requestsRes, bizRes, profRes, staffRes] = await Promise.all([
      getVerificationServiceSettings(db),
      db.query(
        `SELECT
           vr.*,
           bp.slug AS business_slug,
           c.slug AS business_category_slug,
           pp.slug AS professional_slug,
           verifier.full_name AS verified_by_name
         FROM verification_requests vr
         LEFT JOIN business_profiles bp ON bp.id = vr.business_id
         LEFT JOIN categories c ON c.id = bp.category_id
         LEFT JOIN professional_profiles pp ON pp.id = vr.professional_id
         LEFT JOIN users verifier ON verifier.id = vr.verified_by
         ORDER BY
           CASE WHEN vr.verification_status = 'pending' THEN 0 WHEN vr.verification_status = 'scheduled' THEN 1 ELSE 2 END,
           vr.created_at DESC
         LIMIT 250`
      ),
      db.query(
        `SELECT
           bp.id,
           bp.user_id,
           bp.name,
           bp.slug,
           bp.city,
           bp.state,
           bp.phone,
           bp.email,
           COALESCE(bp.is_verified, FALSE) AS is_verified,
           COALESCE(bp.verification_status, 'unverified') AS verification_status,
           bp.verified_at,
           bp.verification_notes,
           bp.is_active,
           bp.created_at,
           c.name AS category_name,
           c.slug AS category_slug,
           u.full_name AS owner_name,
           v.full_name AS verified_by_name
         FROM business_profiles bp
         LEFT JOIN categories c ON c.id = bp.category_id
         LEFT JOIN users u ON u.id = bp.user_id
         LEFT JOIN users v ON v.id = bp.verified_by
         WHERE COALESCE(bp.is_active, TRUE) = TRUE
           ${search ? `AND (LOWER(bp.name) LIKE $1 OR LOWER(COALESCE(bp.city, '')) LIKE $1 OR LOWER(COALESCE(u.full_name, '')) LIKE $1)` : ""}
         ORDER BY COALESCE(bp.is_verified, FALSE) DESC, bp.verified_at DESC NULLS LAST, bp.id DESC
         LIMIT 300`,
        search ? [`%${search}%`] : []
      ),
      db.query(
        `SELECT
           pp.id,
           pp.user_id,
           'professional_profiles'::text AS source_table,
           pp.name,
           pp.slug,
           COALESCE(pp.designation, pp.profession_type, 'Professional') AS designation,
           pp.city,
           pp.state,
           pp.phone,
           pp.email,
           COALESCE(pp.is_verified, FALSE) AS is_verified,
           COALESCE(pp.verification_status, 'unverified') AS verification_status,
           pp.verified_at,
           pp.verification_notes,
           pp.is_active,
           pp.created_at,
           v.full_name AS verified_by_name
         FROM professional_profiles pp
         LEFT JOIN users v ON v.id = pp.verified_by
         WHERE COALESCE(pp.is_active, TRUE) = TRUE
           ${search ? `AND (LOWER(pp.name) LIKE $1 OR LOWER(COALESCE(pp.city, '')) LIKE $1 OR LOWER(COALESCE(pp.designation, pp.profession_type, '')) LIKE $1)` : ""}
         ORDER BY COALESCE(pp.is_verified, FALSE) DESC, pp.verified_at DESC NULLS LAST, pp.id DESC
         LIMIT 200`,
        search ? [`%${search}%`] : []
      ),
      db.query(
        `SELECT DISTINCT ON (u.id)
           u.id,
           u.id AS user_id,
           'users'::text AS source_table,
           COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) AS name,
           up.professional_slug AS slug,
           COALESCE(d.name, up.designation, r.name, 'Business Staff') AS designation,
           COALESCE(ul_city.name, bp_assoc.city, '') AS city,
           COALESCE(ul_state.name, bp_assoc.state, '') AS state,
           u.phone,
           u.email,
           COALESCE(u.is_verified, FALSE) AS is_verified,
           CASE WHEN COALESCE(u.is_verified, FALSE) = TRUE THEN 'approved' ELSE 'unverified' END AS verification_status,
           u.verified_at,
           u.verification_notes,
           u.is_active,
           u.created_at,
           bp_assoc.name AS business_name,
           v.full_name AS verified_by_name
         FROM users u
         LEFT JOIN user_profiles up ON up.user_id = u.id
         LEFT JOIN designations d ON d.id = up.designation_id
         LEFT JOIN institution_memberships im ON im.user_id = u.id AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE
         LEFT JOIN roles r ON r.id = im.role_id
         LEFT JOIN user_locations ul ON ul.user_id = u.id
         LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
         LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
         LEFT JOIN business_profiles bp_assoc ON COALESCE(bp_assoc.is_active, TRUE) = TRUE
           AND (
             bp_assoc.user_id = u.id
             OR (im.institution_id IS NOT NULL AND bp_assoc.institution_profile_id = im.institution_id)
             OR (up.under_institution_id IS NOT NULL AND (bp_assoc.institution_profile_id = up.under_institution_id OR bp_assoc.id = up.under_institution_id))
           )
         LEFT JOIN users v ON v.id = u.verified_by
         WHERE COALESCE(u.is_deleted, FALSE) = FALSE
           AND COALESCE(u.is_active, TRUE) = TRUE
           AND COALESCE(r.code, '') NOT IN ('student', 'guardian', 'parent', 'customer', 'client')
           AND NOT EXISTS (SELECT 1 FROM professional_profiles pp2 WHERE pp2.user_id = u.id AND COALESCE(pp2.is_active, TRUE) = TRUE)
           ${search ? `AND (LOWER(COALESCE(u.full_name, '')) LIKE $1 OR LOWER(COALESCE(u.email, '')) LIKE $1 OR LOWER(COALESCE(bp_assoc.name, '')) LIKE $1)` : ""}
         ORDER BY u.id DESC
         LIMIT 200`,
        search ? [`%${search}%`] : []
      ),
    ]);

    const businesses = bizRes.rows as Array<Record<string, unknown>>;
    const professionals = [...profRes.rows, ...staffRes.rows].sort((a, b) => {
      if (Boolean(b.is_verified) !== Boolean(a.is_verified)) return b.is_verified ? 1 : -1;
      return Number(b.id) - Number(a.id);
    }) as Array<Record<string, unknown>>;
    const requests = requestsRes.rows as Array<Record<string, unknown>>;

    return NextResponse.json({
      success: true,
      settings,
      requests,
      businesses,
      professionals,
      counts: {
        verifiedBusinesses: businesses.filter((b) => Boolean(b.is_verified)).length,
        totalBusinesses: businesses.length,
        verifiedProfessionals: professionals.filter((p) => Boolean(p.is_verified)).length,
        totalProfessionals: professionals.length,
        pendingRequests: requests.filter((r) => r.verification_status === "pending" || r.verification_status === "scheduled").length,
        totalRequests: requests.length,
      },
    });
  } catch (err: unknown) {
    console.error("[GET /api/platformadmin/verification] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load verification workspace" },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await requirePlatformAdmin(req);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;
    const user = auth.user;

    await ensureVerificationSchema();
    const body = await req.json();

    const businessFee = Math.max(0, Number(body.business_fee_amount ?? body.businessFeeAmount ?? 0));
    const professionalFee = Math.max(0, Number(body.professional_fee_amount ?? body.professionalFeeAmount ?? 0));
    const usdBusinessFee = Math.max(0, Number(body.usd_business_fee ?? body.usdBusinessFee ?? 0));
    const usdProfessionalFee = Math.max(0, Number(body.usd_professional_fee ?? body.usdProfessionalFee ?? 0));
    const currency = sanitizePlainText(body.currency, 10) || "INR";
    const turnaroundDays = sanitizePlainText(body.turnaround_days ?? body.turnaroundDays, 100) || "3-5 Business Days";
    const heroTitle = sanitizePlainText(body.hero_title ?? body.heroTitle, 240);
    const heroDescription = sanitizePlainText(body.hero_description ?? body.heroDescription, 800);
    const isEnabled = body.is_enabled !== false;

    const parseFeatures = (arr: unknown): string[] =>
      Array.isArray(arr) ? arr.map((x) => sanitizePlainText(x, 200)).filter(Boolean) : [];

    const businessFeatures = parseFeatures(body.business_features ?? body.businessFeatures);
    const professionalFeatures = parseFeatures(body.professional_features ?? body.professionalFeatures);

    await db.query(
      `UPDATE verification_service_settings
       SET is_enabled = $1,
           hero_title = COALESCE(NULLIF($2, ''), hero_title),
           hero_description = COALESCE(NULLIF($3, ''), hero_description),
           business_fee_amount = $4,
           professional_fee_amount = $5,
           usd_business_fee = $6,
           usd_professional_fee = $7,
           currency = $8,
           turnaround_days = $9,
           business_features = CASE WHEN jsonb_array_length($10::jsonb) > 0 THEN $10::jsonb ELSE business_features END,
           professional_features = CASE WHEN jsonb_array_length($11::jsonb) > 0 THEN $11::jsonb ELSE professional_features END,
           updated_by = $12,
           updated_at = CURRENT_TIMESTAMP`,
      [
        isEnabled,
        heroTitle,
        heroDescription,
        businessFee,
        professionalFee,
        usdBusinessFee,
        usdProfessionalFee,
        currency.toUpperCase(),
        turnaroundDays,
        JSON.stringify(businessFeatures),
        JSON.stringify(professionalFeatures),
        user.id,
      ]
    );

    const updated = await getVerificationServiceSettings(db);
    return NextResponse.json({
      success: true,
      settings: updated,
      message: "Verification fee & service settings updated.",
    });
  } catch (err: unknown) {
    console.error("[PUT /api/platformadmin/verification] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save verification settings" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requirePlatformAdmin(req);
    if (auth.errorResponse || !auth.user) return auth.errorResponse!;
    const user = auth.user;

    await ensureVerificationSchema();
    const body = await req.json();
    const action = String(body.action || "verify_profile");

    const parsedDate =
      body.verified_at || body.verifiedAt
        ? new Date(String(body.verified_at ?? body.verifiedAt))
        : null;
    const effectiveVerifiedAt =
      parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : null;
    const notes = sanitizePlainText(body.verification_notes ?? body.notes, 500) || null;

    if (action === "update_request") {
      const requestId = Number(body.request_id ?? body.requestId);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        return NextResponse.json({ error: "Valid requestId is required" }, { status: 400 });
      }
      const reqRes = await db.query(`SELECT * FROM verification_requests WHERE id = $1 LIMIT 1`, [requestId]);
      const vReq = reqRes.rows[0];
      if (!vReq) {
        return NextResponse.json({ error: "Verification request not found" }, { status: 404 });
      }

      const nextStatus = sanitizePlainText(body.verification_status ?? body.verificationStatus, 40) || vReq.verification_status;
      const nextPayStatus = sanitizePlainText(body.payment_status ?? body.paymentStatus, 40) || vReq.payment_status;
      const adminNotes = sanitizePlainText(body.admin_notes ?? body.adminNotes, 500);
      const isNowVerified = nextStatus === "verified";
      const verifiedTs = isNowVerified ? effectiveVerifiedAt || new Date().toISOString() : null;

      await db.query(
        `UPDATE verification_requests
         SET verification_status = $1,
             payment_status = $2,
             admin_notes = COALESCE($3, admin_notes),
             verified_at = CASE WHEN $1 = 'verified' THEN COALESCE($4::timestamptz, verified_at, NOW()) WHEN $1 = 'rejected' THEN NULL ELSE verified_at END,
             verified_by = CASE WHEN $1 = 'verified' THEN $5 ELSE verified_by END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $6`,
        [nextStatus, nextPayStatus, adminNotes || null, verifiedTs, user.id, requestId]
      );

      if (isNowVerified) {
        if (vReq.business_id) {
          await db.query(
            `UPDATE business_profiles
             SET is_verified = TRUE, verification_status = 'approved', verified_at = COALESCE($1::timestamptz, NOW()), verified_by = $2, verification_notes = COALESCE($3, verification_notes), updated_at = NOW()
             WHERE id = $4`,
            [verifiedTs, user.id, adminNotes || null, vReq.business_id]
          );
        }
        if (vReq.professional_id) {
          await db.query(
            `UPDATE professional_profiles
             SET is_verified = TRUE, verification_status = 'approved', verified_at = COALESCE($1::timestamptz, NOW()), verified_by = $2, verification_notes = COALESCE($3, verification_notes), updated_at = NOW()
             WHERE id = $4`,
            [verifiedTs, user.id, adminNotes || null, vReq.professional_id]
          );
        }
        if (vReq.target_user_id && vReq.profile_type === "professional") {
          await db.query(
            `UPDATE users
             SET is_verified = TRUE, verified_at = COALESCE($1::timestamptz, NOW()), verified_by = $2, verification_notes = COALESCE($3, verification_notes), updated_at = NOW()
             WHERE id = $4`,
            [verifiedTs, user.id, adminNotes || null, vReq.target_user_id]
          );
        }
      }

      return NextResponse.json({
        success: true,
        message: isNowVerified
          ? "Verification request approved and profile marked verified."
          : "Verification request updated.",
      });
    }

    // verify_profile / revoke_profile
    const targetType = String(body.targetType || body.profileType || "").toLowerCase();
    const sourceTable = String(body.sourceTable || "").toLowerCase();
    const targetId = Number(body.targetId ?? body.id);
    const shouldVerify = body.isVerified !== undefined ? Boolean(body.isVerified) : action !== "revoke_profile";

    if (!Number.isInteger(targetId) || targetId <= 0) {
      return NextResponse.json({ error: "Valid targetId is required" }, { status: 400 });
    }

    const verifiedAtSql = shouldVerify ? effectiveVerifiedAt || new Date().toISOString() : null;

    if (targetType === "business") {
      await db.query(
        `UPDATE business_profiles
         SET is_verified = $1,
             verification_status = $2,
             verified_at = $3::timestamptz,
             verified_by = $4,
             verification_notes = COALESCE($5, verification_notes),
             updated_at = NOW()
         WHERE id = $6`,
        [
          shouldVerify,
          shouldVerify ? "approved" : "rejected",
          verifiedAtSql,
          shouldVerify ? user.id : null,
          notes,
          targetId,
        ]
      );
      if (shouldVerify) {
        await db.query(
          `UPDATE verification_requests
           SET verification_status = 'verified', verified_at = COALESCE($1::timestamptz, NOW()), verified_by = $2, updated_at = CURRENT_TIMESTAMP
           WHERE business_id = $3 AND verification_status IN ('pending', 'scheduled')`,
          [verifiedAtSql, user.id, targetId]
        );
      }
    } else if (sourceTable === "users") {
      await db.query(
        `UPDATE users
         SET is_verified = $1,
             verified_at = $2::timestamptz,
             verified_by = $3,
             verification_notes = COALESCE($4, verification_notes),
             updated_at = NOW()
         WHERE id = $5`,
        [shouldVerify, verifiedAtSql, shouldVerify ? user.id : null, notes, targetId]
      );
      if (shouldVerify) {
        await db.query(
          `UPDATE verification_requests
           SET verification_status = 'verified', verified_at = COALESCE($1::timestamptz, NOW()), verified_by = $2, updated_at = CURRENT_TIMESTAMP
           WHERE target_user_id = $3 AND profile_type = 'professional' AND verification_status IN ('pending', 'scheduled')`,
          [verifiedAtSql, user.id, targetId]
        );
      }
    } else {
      const ppRes = await db.query(
        `UPDATE professional_profiles
         SET is_verified = $1,
             verification_status = $2,
             verified_at = $3::timestamptz,
             verified_by = $4,
             verification_notes = COALESCE($5, verification_notes),
             updated_at = NOW()
         WHERE id = $6
         RETURNING user_id`,
        [
          shouldVerify,
          shouldVerify ? "approved" : "rejected",
          verifiedAtSql,
          shouldVerify ? user.id : null,
          notes,
          targetId,
        ]
      );
      const linkedUid = ppRes.rows[0]?.user_id;
      if (linkedUid) {
        await db.query(
          `UPDATE users SET is_verified = $1, verified_at = $2::timestamptz, verified_by = $3, updated_at = NOW() WHERE id = $4`,
          [shouldVerify, verifiedAtSql, shouldVerify ? user.id : null, linkedUid]
        );
      }
      if (shouldVerify) {
        await db.query(
          `UPDATE verification_requests
           SET verification_status = 'verified', verified_at = COALESCE($1::timestamptz, NOW()), verified_by = $2, updated_at = CURRENT_TIMESTAMP
           WHERE professional_id = $3 AND verification_status IN ('pending', 'scheduled')`,
          [verifiedAtSql, user.id, targetId]
        );
      }
    }

    return NextResponse.json({
      success: true,
      is_verified: shouldVerify,
      verified_at: verifiedAtSql,
      message: shouldVerify
        ? "Profile marked as physically verified with verification date."
        : "Profile verification removed.",
    });
  } catch (err: unknown) {
    console.error("[PATCH /api/platformadmin/verification] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update verification status" },
      { status: 500 }
    );
  }
}
