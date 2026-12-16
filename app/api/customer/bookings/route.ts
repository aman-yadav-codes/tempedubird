import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminRestrictedUser, isUserStoreOwner } from "@/lib/auth/store-ownership";
import {
  buildBookingSourceUrl,
  createServiceBooking,
  ensureServiceBookingsTable,
} from "@/lib/queries/bookings";
import { checkBookingSlotCapacity } from "@/lib/db/booking-slot-settings";
import { syncSalesWorkChatDetails } from "@/lib/db/sales-work-chat";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ success: true, data: [] });
    }

    await ensureServiceBookingsTable();

    const normalizedEmail = (user.email || "").trim().toLowerCase();
    const normalizedPhone = (user.phone || "").replace(/[^0-9]/g, "");

    const res = await db.query(
      `SELECT
         b.id,
         b.reference_code AS booking_number,
         b.user_id AS customer_user_id,
         b.customer_name,
         b.customer_email,
         b.customer_phone,
         b.title AS service_name,
         b.service_id,
         (b.metadata->>'record_id')::int AS record_id,
         b.target_type AS vertical_type,
         b.scheduled_date AS booking_date,
         (b.metadata->>'check_out_date') AS check_out_date,
         b.scheduled_time AS booking_time,
         (b.metadata->>'booking_mode') AS booking_mode,
         (b.metadata->>'guests_or_attendees')::int AS guests_or_attendees,
         b.message AS notes,
         b.status,
         b.amount AS total_price,
         b.payment_status,
         b.payment_method,
         b.source_url,
         b.created_at,
         bp.id AS business_id,
         bp.name AS business_name,
         bp.phone AS business_phone,
         bp.city AS business_city,
         bp.logo_url AS business_logo,
         pp.id AS professional_id,
         pp.name AS professional_name,
         pp.phone AS professional_phone,
         pp.city AS professional_city,
         pp.avatar_url AS professional_avatar,
         ip.id AS institution_id,
         ip.name AS institution_name,
         ip.city AS institution_city
       FROM platform_activities b
       LEFT JOIN business_profiles bp ON bp.id = b.business_id
       LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
       LEFT JOIN institution_profiles ip ON ip.id = b.institution_id
       WHERE b.record_type = 'booking'
         AND (
           b.user_id = $1
           OR ($2 <> '' AND LOWER(COALESCE(b.customer_email, '')) = $2)
           OR ($3 <> '' AND REGEXP_REPLACE(COALESCE(b.customer_phone, ''), '[^0-9]', '', 'g') = $3)
         )
       ORDER BY b.id DESC`,
      [user.id, normalizedEmail, normalizedPhone]
    );

    const rows = res.rows.map((r: any) => ({
      ...r,
      source_url: buildBookingSourceUrl(r),
    }));

    return NextResponse.json({ success: true, data: rows });
  } catch (err: unknown) {
    console.error("[GET /api/customer/bookings] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load bookings" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json(
        { error: "Login required. Please sign in or register before booking." },
        { status: 401 }
      );
    }
    if (isPlatformAdminRestrictedUser(user)) {
      return NextResponse.json(
        { error: "Platform Admin Restriction: Platform Admin accounts cannot make bookings." },
        { status: 403 }
      );
    }

    const body = await req.json();

    const {
      businessId,
      professionalId,
      institutionId,
      serviceId,
      recordId,
      verticalType,
      serviceName,
      bookingDate,
      checkOutDate,
      bookingTime,
      bookingMode,
      guestsOrAttendees,
      notes,
      totalPrice,
      paymentMethod,
      customerName,
      customerEmail,
      customerPhone,
      sellerUserId,
      sourceUrl,
    } = body;

    if (!serviceName) {
      return NextResponse.json({ error: "Service or item name is required" }, { status: 400 });
    }

    const currentUserId = Number(user.id);
    if (sellerUserId && Number(sellerUserId) === currentUserId) {
      return NextResponse.json(
        { error: "Store Owner Restriction: You cannot book your own listing." },
        { status: 403 }
      );
    }
    if (businessId) {
      const ownBiz = await db
        .query(`SELECT id, name FROM business_profiles WHERE id = $1 AND user_id = $2 LIMIT 1`, [
          Number(businessId),
          currentUserId,
        ])
        .catch(() => ({ rows: [] as any[] }));
      if (ownBiz.rows.length > 0) {
        return NextResponse.json(
          { error: "Store Owner Restriction: You cannot book from your own business." },
          { status: 403 }
        );
      }
    }
    if (professionalId) {
      const ownProf = await db
        .query(`SELECT id, name FROM professional_profiles WHERE id = $1 AND user_id = $2 LIMIT 1`, [
          Number(professionalId),
          currentUserId,
        ])
        .catch(() => ({ rows: [] as any[] }));
      if (ownProf.rows.length > 0) {
        return NextResponse.json(
          { error: "Store Owner Restriction: You cannot book your own professional profile." },
          { status: 403 }
        );
      }
    }
    if (
      institutionId &&
      isUserStoreOwner(user, { institution_id: institutionId, institution_profile_id: institutionId })
    ) {
      return NextResponse.json(
        { error: "Store Owner Restriction: You cannot book from your own institution store." },
        { status: 403 }
      );
    }

    if ((businessId || institutionId) && bookingDate && bookingTime) {
      const cap = await checkBookingSlotCapacity(db, {
        businessId: businessId ? Number(businessId) : null,
        institutionId: institutionId ? Number(institutionId) : null,
        bookingDate,
        bookingTime,
      });
      if (!cap.allowed) {
        return NextResponse.json(
          {
            error: `This time slot (${bookingTime}) is full (${cap.currentCount}/${cap.maxBookingsPerSlot} bookings reached). Please pick another slot.`,
          },
          { status: 409 }
        );
      }
    }

    const booking = await createServiceBooking({
      customerUserId: Number(user.id),
      customerName: customerName?.trim() || user.full_name || "Customer",
      customerEmail: customerEmail?.trim() || user.email || null,
      customerPhone: customerPhone?.trim() || user.phone || null,
      businessId: businessId ? Number(businessId) : null,
      professionalId: professionalId ? Number(professionalId) : null,
      institutionId: institutionId ? Number(institutionId) : null,
      serviceId: serviceId ? Number(serviceId) : null,
      recordId: recordId ? Number(recordId) : (serviceId ? Number(serviceId) : null),
      verticalType: verticalType || "service",
      serviceName,
      bookingDate: bookingDate || null,
      checkOutDate: checkOutDate || null,
      bookingTime: bookingTime || null,
      bookingMode: bookingMode || null,
      guestsOrAttendees: guestsOrAttendees ? Number(guestsOrAttendees) : null,
      notes: notes || null,
      totalPrice: totalPrice ? Number(totalPrice) : 0,
      paymentMethod: paymentMethod || "Pay at Venue / Appointment",
      paymentStatus: Number(totalPrice) > 0 ? "Pending" : "Free / On Request",
      sourceUrl: sourceUrl || null,
    });

    return NextResponse.json({
      success: true,
      message: "Booking submitted successfully",
      booking,
    });
  } catch (err: unknown) {
    console.error("[POST /api/customer/bookings] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create booking" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureServiceBookingsTable();

    const body = await req.json();
    const { id, status } = body;

    if (!id || !status) {
      return NextResponse.json({ error: "Booking ID and status are required" }, { status: 400 });
    }

    const res = await db.query(
      `UPDATE platform_activities
       SET status = $1, updated_at = NOW()
       WHERE id = $2 AND user_id = $3 AND record_type = 'booking'
       RETURNING *`,
      [status, Number(id), user.id]
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Booking not found or unauthorized" }, { status: 404 });
    }

    try {
      await syncSalesWorkChatDetails("booking", String(res.rows[0].id));
    } catch {}

    return NextResponse.json({ success: true, booking: res.rows[0] });
  } catch (err: unknown) {
    console.error("[PATCH /api/customer/bookings] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update booking" },
      { status: 500 }
    );
  }
}
