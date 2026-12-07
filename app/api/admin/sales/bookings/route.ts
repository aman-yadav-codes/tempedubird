import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { buildBookingSourceUrl, createServiceBooking, ensureServiceBookingsTable } from "@/lib/queries/bookings";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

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
    const isPlatformAdmin = isPlatformAdminUser(user);
    await ensureServiceBookingsTable();

    const businessScope = await resolveBusinessScopeContext(db);
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const status = searchParams.get("status")?.trim() || "";
    const businessId = searchParams.get("businessId")?.trim() || "";
    const verticalType = searchParams.get("verticalType")?.trim() || "";

    const whereClauses: string[] = [];
    const params: any[] = [];

    if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
      params.push(businessScope.scopeIds);
      whereClauses.push(`(
        b.business_id = ANY($${params.length}::int[])
        OR b.institution_id = ANY($${params.length}::int[])
        OR bp.institution_profile_id = ANY($${params.length}::int[])
        OR pp.institution_profile_id = ANY($${params.length}::int[])
      )`);
    } else if (!isPlatformAdmin) {
      const [bpRes, ppRes, instRes] = await Promise.all([
        db.query(`SELECT id FROM business_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(`SELECT id FROM professional_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(
          `SELECT institution_id FROM institution_memberships WHERE user_id = $1
           UNION SELECT id AS institution_id FROM institution_profiles WHERE created_by = $1`,
          [user.id]
        ).catch(() => ({ rows: [] })),
      ]);
      const businessIds: number[] = bpRes.rows.map((r: any) => Number(r.id)).filter(Boolean);
      const professionalIds: number[] = ppRes.rows.map((r: any) => Number(r.id)).filter(Boolean);
      const institutionIds: number[] = instRes.rows.map((r: any) => Number(r.institution_id)).filter(Boolean);

      params.push(user.id);
      const uIdx = params.length;
      params.push(businessIds);
      const bIdx = params.length;
      params.push(professionalIds);
      const pIdx = params.length;
      params.push(institutionIds);
      const iIdx = params.length;

      whereClauses.push(`(
        b.customer_user_id = $${uIdx}
        OR b.seller_user_id = $${uIdx}
        OR bp.user_id = $${uIdx}
        OR pp.user_id = $${uIdx}
        OR ip.created_by = $${uIdx}
        OR (b.business_id IS NOT NULL AND b.business_id = ANY($${bIdx}))
        OR (b.professional_id IS NOT NULL AND b.professional_id = ANY($${pIdx}))
        OR (b.institution_id IS NOT NULL AND b.institution_id = ANY($${iIdx}))
      )`);
    }

    if (search) {
      params.push(`%${search}%`);
      whereClauses.push(
        `(b.booking_number ILIKE $${params.length} OR b.customer_name ILIKE $${params.length} OR b.customer_phone ILIKE $${params.length} OR b.service_name ILIKE $${params.length} OR bp.name ILIKE $${params.length} OR ip.name ILIKE $${params.length})`
      );
    }

    if (status && status !== "all") {
      params.push(status);
      whereClauses.push(`b.status = $${params.length}`);
    }

    if (verticalType && verticalType !== "all") {
      params.push(verticalType);
      whereClauses.push(`COALESCE(b.vertical_type, 'service') = $${params.length}`);
    }

    if (businessId && businessId !== "all") {
      params.push(Number(businessId));
      whereClauses.push(`b.business_id = $${params.length}`);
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
       ${whereStr ? `${whereStr} AND b.record_type = 'booking'` : `WHERE b.record_type = 'booking'`}
       ORDER BY b.id DESC
       LIMIT 100`,
      params
    );

    const bookings = res.rows.map((r: any) => ({
      ...r,
      source_url: buildBookingSourceUrl(r),
    }));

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
    const user = await requireBusinessOrPlatformAdmin(req);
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
    const user = await requireBusinessOrPlatformAdmin(req);
    const isPlatformAdmin = isPlatformAdminUser(user);
    await ensureServiceBookingsTable();

    const businessScope = await resolveBusinessScopeContext(db);
    const body = await req.json();
    const { id, status, notes } = body;

    if (!id || !status) {
      return NextResponse.json({ error: "Booking ID and status are required" }, { status: 400 });
    }

    if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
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
