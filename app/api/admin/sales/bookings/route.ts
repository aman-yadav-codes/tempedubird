import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isCustomerUser, isPlatformAdminUser, isPortalUserWithoutBusiness } from "@/lib/auth/permissions";
import { isPlatformAdminRestrictedUser } from "@/lib/auth/store-ownership";
import { buildBookingSourceUrl, createServiceBooking, ensureServiceBookingsTable } from "@/lib/queries/bookings";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";
import { syncSalesWorkChatDetails } from "@/lib/db/sales-work-chat";

export const dynamic = "force-dynamic";

function authErrorStatus(err: unknown): number {
  const message = err instanceof Error ? err.message : "";
  if (message.includes("Forbidden")) return 403;
  if (message.includes("Unauthorized")) return 401;
  return 500;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    const isPlatformAdmin = isPlatformAdminUser(user);
    const portalNoBiz = isPortalUserWithoutBusiness(user) || isCustomerUser(user);
    await ensureServiceBookingsTable();

    const businessScope = await resolveBusinessScopeContext(db);
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const status = searchParams.get("status")?.trim() || "";
    const businessId = searchParams.get("businessId")?.trim() || "";
    const verticalType = searchParams.get("verticalType")?.trim() || "";
    const direction = (searchParams.get("direction") || "").trim().toLowerCase(); // "received" | "sent" | "all" | ""
    const userEmail = String((user as any)?.email || "").trim().toLowerCase();
    const userPhoneDigits = String((user as any)?.phone || "").replace(/[^0-9]/g, "");

    const whereClauses: string[] = [];
    const params: any[] = [];

    let userBizIds: number[] = [];
    let userProfIds: number[] = [];
    let userInstIds: number[] = [];
    if (!portalNoBiz && (!businessScope.isBusinessMode || !isPlatformAdmin)) {
      const [bpRes, ppRes, instRes] = await Promise.all([
        db.query(`SELECT id FROM business_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(`SELECT id FROM professional_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(
          `SELECT institution_id FROM institution_memberships WHERE user_id = $1 AND COALESCE(is_active, TRUE) = TRUE AND COALESCE(is_deleted, FALSE) = FALSE
           UNION SELECT id AS institution_id FROM institution_profiles WHERE created_by = $1`,
          [user.id]
        ).catch(() => ({ rows: [] })),
      ]);
      userBizIds = bpRes.rows.map((r: any) => Number(r.id)).filter(Boolean);
      userProfIds = ppRes.rows.map((r: any) => Number(r.id)).filter(Boolean);
      const membershipIds = ((user as any)?.memberships || []).map((m: any) => Number(m?.institution_id)).filter(Boolean);
      userInstIds = Array.from(new Set([...instRes.rows.map((r: any) => Number(r.institution_id)).filter(Boolean), ...membershipIds]));
    }

    const buildSentClause = () => {
      params.push(user.id, userEmail, userPhoneDigits);
      const uIdx = params.length - 2;
      const eIdx = params.length - 1;
      const pIdx = params.length;
      return `(
        b.user_id = $${uIdx}
        OR ($${eIdx} <> '' AND LOWER(COALESCE(b.customer_email, '')) = $${eIdx})
        OR ($${pIdx} <> '' AND LENGTH($${pIdx}) >= 7 AND REGEXP_REPLACE(COALESCE(b.customer_phone, ''), '[^0-9]', '', 'g') = $${pIdx})
      )`;
    };

    const buildReceivedClause = (): string | null => {
      if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
        params.push(businessScope.scopeIds);
        const sIdx = params.length;
        return `(
          b.business_id = ANY($${sIdx}::int[])
          OR b.institution_id = ANY($${sIdx}::int[])
          OR bp.institution_profile_id = ANY($${sIdx}::int[])
          OR pp.institution_profile_id = ANY($${sIdx}::int[])
        )`;
      }
      if (!isPlatformAdmin) {
        params.push(user.id, userBizIds, userProfIds, userInstIds);
        const uIdx = params.length - 3;
        const bIdx = params.length - 2;
        const pIdx = params.length - 1;
        const iIdx = params.length;
        return `(
          b.seller_user_id = $${uIdx}
          OR bp.user_id = $${uIdx}
          OR pp.user_id = $${uIdx}
          OR ip.created_by = $${uIdx}
          OR (b.business_id IS NOT NULL AND b.business_id = ANY($${bIdx}::int[]))
          OR (b.professional_id IS NOT NULL AND b.professional_id = ANY($${pIdx}::int[]))
          OR (b.institution_id IS NOT NULL AND b.institution_id = ANY($${iIdx}::int[]))
        )`;
      }
      return null;
    };

    if (portalNoBiz) {
      whereClauses.push(buildSentClause());
    } else if (direction === "sent") {
      whereClauses.push(buildSentClause());
    } else if (direction === "received") {
      const rec = buildReceivedClause();
      if (rec) whereClauses.push(rec);
    } else if (direction === "all") {
      const rec = buildReceivedClause();
      const sent = buildSentClause();
      if (rec) whereClauses.push(`(${rec} OR ${sent})`);
    } else if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
      const rec = buildReceivedClause();
      if (rec) whereClauses.push(rec);
    } else if (!isPlatformAdmin) {
      const rec = buildReceivedClause();
      const sent = buildSentClause();
      whereClauses.push(rec ? `(${rec} OR ${sent})` : sent);
    }

    if (search) {
      params.push(`%${search}%`);
      whereClauses.push(
        `(b.reference_code ILIKE $${params.length} OR b.customer_name ILIKE $${params.length} OR b.customer_email ILIKE $${params.length} OR b.customer_phone ILIKE $${params.length} OR b.title ILIKE $${params.length} OR bp.name ILIKE $${params.length} OR pp.name ILIKE $${params.length} OR ip.name ILIKE $${params.length} OR COALESCE(bp_buyer.name, '') ILIKE $${params.length})`
      );
    }

    if (status && status !== "all") {
      params.push(status);
      whereClauses.push(`b.status = $${params.length}`);
    }

    if (verticalType && verticalType !== "all") {
      params.push(verticalType);
      whereClauses.push(`COALESCE(b.target_type, 'service') = $${params.length}`);
    }

    if (businessId && businessId !== "all") {
      params.push(Number(businessId));
      whereClauses.push(`(b.business_id = $${params.length} OR b.institution_id = $${params.length} OR bp.institution_profile_id = $${params.length})`);
    }

    const whereStr = whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

    const res = await db.query(
      `SELECT
         b.*,
         b.reference_code AS booking_number,
         b.user_id AS customer_user_id,
         b.target_type AS vertical_type,
         b.title AS service_name,
         b.scheduled_date AS booking_date,
         b.scheduled_time AS booking_time,
         b.message AS notes,
         b.amount AS total_price,
         u_buyer.full_name AS buyer_user_name,
         u_buyer.email AS buyer_user_email,
         bp_buyer.id AS buyer_business_id,
         COALESCE(NULLIF(b.metadata->>'buyer_business_name', ''), bp_buyer.name) AS buyer_business_name,
         COALESCE(bp.name, pp.name, ip.name, 'Store') AS store_name,
         bp.name AS business_name,
         bp.city AS business_city,
         bp.phone AS business_phone,
         pp.name AS professional_name,
         ip.name AS institution_name,
         COALESCE(u_bp.full_name, u_pp.full_name, u_ip.full_name, 'Business Owner') AS seller_name
       FROM platform_activities b
       LEFT JOIN users u_buyer ON u_buyer.id = b.user_id
       LEFT JOIN LATERAL (
         SELECT id, name FROM business_profiles WHERE user_id = b.user_id ORDER BY id ASC LIMIT 1
       ) bp_buyer ON TRUE
       LEFT JOIN business_profiles bp ON bp.id = b.business_id
       LEFT JOIN users u_bp ON u_bp.id = bp.user_id
       LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
       LEFT JOIN users u_pp ON u_pp.id = pp.user_id
       LEFT JOIN institution_profiles ip ON ip.id = b.institution_id
       LEFT JOIN users u_ip ON u_ip.id = ip.created_by
       ${whereStr ? `${whereStr} AND b.record_type = 'booking'` : `WHERE b.record_type = 'booking'`}
       ORDER BY b.id DESC
       LIMIT 250`,
      params
    );

    const ownScopeSet = new Set<number>([...(businessScope.scopeIds || []), ...userBizIds, ...userInstIds]);
    const bookings = res.rows.map((r: any) => {
      const isSeller = isPlatformAdmin ||
        Number(r.seller_user_id) === Number(user.id) ||
        (r.business_id && ownScopeSet.has(Number(r.business_id))) ||
        (r.institution_id && ownScopeSet.has(Number(r.institution_id)));
      const isSent = !isPlatformAdmin && (
        Number(r.customer_user_id) === Number(user.id) ||
        (userEmail && String(r.customer_email || "").trim().toLowerCase() === userEmail)
      );
      const rowDir = direction === "sent" ? "sent" : direction === "received" ? "received" : (isSent && !isSeller ? "sent" : "received");
      return {
        ...r,
        source_url: buildBookingSourceUrl(r),
        direction: rowDir,
        is_seller: Boolean(isSeller),
      };
    });

    return NextResponse.json({
      success: true,
      bookings,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load bookings";
    return NextResponse.json({ error: message }, { status: authErrorStatus(err) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (isPlatformAdminRestrictedUser(user)) {
      return NextResponse.json(
        { error: "Platform Admin Restriction: Platform Admin accounts cannot create bookings." },
        { status: 403 }
      );
    }
    await ensureServiceBookingsTable();

    const businessScope = await resolveBusinessScopeContext(db);
    const body = await req.json();

    const customerName = String(body.customer_name || "").trim();
    const serviceName = String(body.service_name || "").trim();
    if (!customerName || !serviceName) {
      return NextResponse.json(
        { error: "Customer name and service / item name are required" },
        { status: 400 }
      );
    }

    const resolvedBusinessId = businessScope.isBusinessMode
      ? businessScope.businessId
      : body.business_id && Number.isInteger(Number(body.business_id))
      ? Number(body.business_id)
      : null;
    const resolvedInstitutionId = businessScope.isBusinessMode
      ? businessScope.institutionId
      : body.institution_id && Number.isInteger(Number(body.institution_id))
      ? Number(body.institution_id)
      : (user as any)?.institution_id
      ? Number((user as any).institution_id)
      : null;

    const guestsRaw =
      body.guests_or_attendees !== undefined && body.guests_or_attendees !== null && body.guests_or_attendees !== ""
        ? Number(body.guests_or_attendees)
        : null;
    const totalPriceRaw =
      body.total_price !== undefined && body.total_price !== null && body.total_price !== ""
        ? Number(body.total_price)
        : 0;

    const booking = await createServiceBooking({
      customerName,
      customerEmail: body.customer_email ? String(body.customer_email).trim() : null,
      customerPhone: body.customer_phone ? String(body.customer_phone).trim() : null,
      businessId: resolvedBusinessId,
      institutionId: resolvedInstitutionId,
      sellerUserId: user.id,
      verticalType: body.vertical_type ? String(body.vertical_type).trim() : "service",
      serviceName,
      bookingDate: body.booking_date ? String(body.booking_date).trim() : null,
      checkOutDate: body.check_out_date ? String(body.check_out_date).trim() : null,
      bookingTime: body.booking_time ? String(body.booking_time).trim() : null,
      bookingMode: body.booking_mode ? String(body.booking_mode).trim() : null,
      guestsOrAttendees: guestsRaw && !Number.isNaN(guestsRaw) ? guestsRaw : null,
      notes: body.notes ? String(body.notes).trim() : null,
      status: body.status ? String(body.status).trim() : "pending",
      totalPrice: Number.isFinite(totalPriceRaw) ? totalPriceRaw : 0,
      paymentStatus: body.payment_status ? String(body.payment_status).trim() : "pending",
      paymentMethod: body.payment_method ? String(body.payment_method).trim() : "Pay at Venue / Appointment",
    });

    return NextResponse.json(
      {
        success: true,
        message: "Booking created successfully",
        booking,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create booking";
    return NextResponse.json({ error: message }, { status: authErrorStatus(err) });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    const isPlatformAdmin = isPlatformAdminUser(user);
    const portalNoBiz = isPortalUserWithoutBusiness(user);
    await ensureServiceBookingsTable();

    const businessScope = await resolveBusinessScopeContext(db);
    const body = await req.json();
    const { id, status, notes } = body;

    if (!id || !status) {
      return NextResponse.json({ error: "Booking ID and status are required" }, { status: 400 });
    }

    if (portalNoBiz) {
      const checkRes = await db.query(
        `SELECT b.id FROM platform_activities b WHERE b.id = $1 AND b.record_type = 'booking' AND b.user_id = $2`,
        [Number(id), user.id]
      );
      if (checkRes.rows.length === 0) {
        return NextResponse.json({ error: "Unauthorized to update this booking" }, { status: 403 });
      }
    } else if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
      const checkRes = await db.query(
        `SELECT b.id FROM platform_activities b
         LEFT JOIN business_profiles bp ON bp.id = b.business_id
         LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
         WHERE b.id = $1 AND b.record_type = 'booking' AND (
           b.business_id = ANY($2::int[])
           OR b.institution_id = ANY($2::int[])
           OR bp.institution_profile_id = ANY($2::int[])
           OR pp.institution_profile_id = ANY($2::int[])
         )`,
        [Number(id), businessScope.scopeIds]
      );
      if (checkRes.rows.length === 0) {
        return NextResponse.json({ error: "Unauthorized to update this booking" }, { status: 403 });
      }
    } else if (!isPlatformAdmin) {
      const checkRes = await db.query(
        `SELECT b.id FROM platform_activities b
         LEFT JOIN business_profiles bp ON bp.id = b.business_id
         LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
         LEFT JOIN institution_profiles ip ON ip.id = b.institution_id
         WHERE b.id = $1 AND b.record_type = 'booking' AND (bp.user_id = $2 OR pp.user_id = $2 OR ip.created_by = $2 OR b.seller_user_id = $2 OR b.user_id = $2)`,
        [Number(id), user.id]
      );
      if (checkRes.rows.length === 0) {
        return NextResponse.json({ error: "Unauthorized to update this booking" }, { status: 403 });
      }
    }

    const res = await db.query(
      `UPDATE platform_activities
       SET status = $1,
           message = COALESCE($2, message),
           updated_at = NOW()
       WHERE id = $3 AND record_type = 'booking'
       RETURNING *`,
      [status, notes || null, Number(id)]
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    try {
      await syncSalesWorkChatDetails("booking", String(res.rows[0].id));
    } catch {}

    return NextResponse.json({
      success: true,
      message: "Booking status updated",
      booking: res.rows[0],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update booking";
    const status = message === "Unauthorized" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
