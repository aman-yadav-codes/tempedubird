import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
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
    const user = await requireBusinessOrPlatformAdmin(req);
    await ensureServiceBookingsTable();

    const businessScope = await resolveBusinessScopeContext(db);
    const { searchParams } = new URL(req.url);
    const businessId = searchParams.get("businessId");
    const direction = (searchParams.get("direction") || "received").trim().toLowerCase(); // "received" | "sent" | "all"
    const userInstId = (user as any)?.institution_id ? Number((user as any).institution_id) : null;
    const userEmail = String((user as any)?.email || "").trim().toLowerCase();

    const params: any[] = [];
    const membershipInstIds = Array.from(
      new Set(
        [
          ...(userInstId && userInstId > 0 ? [userInstId] : []),
          ...((user as any)?.memberships || []).map((m: any) => Number(m?.institution_id)).filter((n: number) => n > 0),
        ]
      )
    );

    const buildReceivedClause = () => {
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
      params.push(user.id, membershipInstIds);
      const uIdx = params.length - 1;
      const iIdx = params.length;
      return `(
        b.seller_user_id = $${uIdx}
        OR bp.user_id = $${uIdx}
        OR pp.user_id = $${uIdx}
        OR ip.created_by = $${uIdx}
        OR b.business_id = ANY($${iIdx}::int[])
        OR b.institution_id = ANY($${iIdx}::int[])
        OR bp.institution_profile_id = ANY($${iIdx}::int[])
        OR pp.institution_profile_id = ANY($${iIdx}::int[])
      )`;
    };

    const buildSentClause = () => {
      params.push(user.id, userEmail);
      const uIdx = params.length - 1;
      const eIdx = params.length;
      return `(b.user_id = $${uIdx} OR ($${eIdx} <> '' AND LOWER(COALESCE(b.customer_email, '')) = $${eIdx}))`;
    };

    let scopeWhere: string;
    if (direction === "sent") {
      scopeWhere = buildSentClause();
    } else if (direction === "all") {
      scopeWhere = `(${buildReceivedClause()} OR ${buildSentClause()})`;
    } else {
      scopeWhere = buildReceivedClause();
    }

    let query = `
      SELECT
        b.*,
        b.reference_code AS booking_number,
        b.user_id AS customer_user_id,
        b.target_type AS vertical_type,
        b.title AS service_name,
        b.scheduled_date AS booking_date,
        b.scheduled_time AS booking_time,
        b.message AS notes,
        b.amount AS total_price,
        COALESCE(bp.name, pp.name, ip.name, 'Store') AS store_name,
        bp.name AS business_name,
        bp.city AS business_city,
        bp.phone AS business_phone,
        pp.name AS professional_name,
        ip.name AS institution_name,
        COALESCE(u_bp.full_name, u_pp.full_name, u_ip.full_name, 'Business Owner') AS seller_name
      FROM platform_activities b
      LEFT JOIN business_profiles bp ON bp.id = b.business_id
      LEFT JOIN users u_bp ON u_bp.id = bp.user_id
      LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
      LEFT JOIN users u_pp ON u_pp.id = pp.user_id
      LEFT JOIN institution_profiles ip ON ip.id = b.institution_id
      LEFT JOIN users u_ip ON u_ip.id = ip.created_by
      WHERE ${scopeWhere}
    `;

    if (businessId && !Number.isNaN(Number(businessId))) {
      params.push(Number(businessId));
      query += ` AND bp.id = $${params.length}`;
    }

    query = query.replace("WHERE ", "WHERE b.record_type = 'booking' AND ");
    if (!query.includes("b.record_type = 'booking'")) {
      query += ` WHERE b.record_type = 'booking'`;
    }
    query += ` ORDER BY b.id DESC`;

    const res = await db.query(query, params);
    const ownInstSet = new Set<number>([...(businessScope.scopeIds || []), ...membershipInstIds]);
    const bookings = res.rows.map((r: any) => {
      const isSeller =
        Number(r.seller_user_id) === Number(user.id) ||
        (r.business_id && ownInstSet.has(Number(r.business_id))) ||
        (r.institution_id && ownInstSet.has(Number(r.institution_id)));
      const isSent =
        Number(r.customer_user_id) === Number(user.id) ||
        (userEmail && String(r.customer_email || "").trim().toLowerCase() === userEmail);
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
    console.error("[GET /api/business/bookings] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load bookings" },
      { status: authErrorStatus(err) }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireBusinessOrPlatformAdmin(req);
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

    let resolvedBusinessId: number | null =
      body.business_id && Number.isInteger(Number(body.business_id)) ? Number(body.business_id) : null;
    let resolvedInstitutionId: number | null =
      body.institution_id && Number.isInteger(Number(body.institution_id)) ? Number(body.institution_id) : null;

    if (businessScope.isBusinessMode) {
      resolvedBusinessId = resolvedBusinessId ?? businessScope.businessId;
      resolvedInstitutionId = resolvedInstitutionId ?? businessScope.institutionId;
    } else if (!resolvedBusinessId && !resolvedInstitutionId) {
      const bpRes = await db
        .query<{ id: number; institution_profile_id: number | null }>(
          `SELECT id, institution_profile_id FROM business_profiles WHERE user_id = $1 ORDER BY id ASC LIMIT 1`,
          [user.id]
        )
        .catch(() => ({ rows: [] }));
      if (bpRes.rows[0]) {
        resolvedBusinessId = bpRes.rows[0].id;
        resolvedInstitutionId = bpRes.rows[0].institution_profile_id;
      } else if ((user as any)?.institution_id) {
        resolvedInstitutionId = Number((user as any).institution_id);
      }
    }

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
    console.error("[POST /api/business/bookings] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create booking" },
      { status: authErrorStatus(err) }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireBusinessOrPlatformAdmin(req);
    await ensureServiceBookingsTable();

    const businessScope = await resolveBusinessScopeContext(db);
    const body = await req.json();
    const { id, status, notes } = body;

    if (!id || !status) {
      return NextResponse.json({ error: "Booking ID and status are required" }, { status: 400 });
    }

    const userInstId = (user as any)?.institution_id ? Number((user as any).institution_id) : -1;

    const verify =
      businessScope.isBusinessMode && businessScope.scopeIds.length > 0
        ? await db.query(
            `SELECT b.id
             FROM platform_activities b
             LEFT JOIN business_profiles bp ON bp.id = b.business_id
             LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
             WHERE b.id = $1 AND b.record_type = 'booking'
               AND (
                 b.business_id = ANY($2::int[])
                 OR b.institution_id = ANY($2::int[])
                 OR bp.institution_profile_id = ANY($2::int[])
                 OR pp.institution_profile_id = ANY($2::int[])
               )`,
            [Number(id), businessScope.scopeIds]
          )
        : await db.query(
            `SELECT b.id
             FROM platform_activities b
             LEFT JOIN business_profiles bp ON bp.id = b.business_id
             LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
             LEFT JOIN institution_profiles ip ON ip.id = b.institution_id
             WHERE b.id = $1 AND b.record_type = 'booking'
               AND (
                 b.seller_user_id = $2
                 OR bp.user_id = $2
                 OR pp.user_id = $2
                 OR ip.created_by = $2
                 OR ($3 > 0 AND (b.institution_id = $3 OR bp.institution_profile_id = $3 OR pp.institution_profile_id = $3))
               )`,
            [Number(id), user.id, userInstId]
          );

    if (verify.rows.length === 0) {
      return NextResponse.json({ error: "Booking not found or not authorized" }, { status: 403 });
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

    if (res.rows[0]?.id) {
      try {
        await syncSalesWorkChatDetails("booking", String(res.rows[0].id));
      } catch {}
    }

    return NextResponse.json({
      success: true,
      message: "Booking status updated",
      booking: res.rows[0],
    });
  } catch (err: unknown) {
    console.error("[PATCH /api/business/bookings] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update booking" },
      { status: authErrorStatus(err) }
    );
  }
}
