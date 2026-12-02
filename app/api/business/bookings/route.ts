import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { buildBookingSourceUrl, ensureServiceBookingsTable } from "@/lib/queries/bookings";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureServiceBookingsTable();

    const { searchParams } = new URL(req.url);
    const businessId = searchParams.get("businessId");
    const userInstId = (user as any)?.institution_id ? Number((user as any).institution_id) : null;

    const params: any[] = [user.id, userInstId || -1];
    let query = `
      SELECT
        b.*,
        COALESCE(bp.name, pp.name, ip.name, 'Store') AS store_name,
        bp.name AS business_name,
        bp.city AS business_city,
        bp.phone AS business_phone,
        pp.name AS professional_name,
        ip.name AS institution_name,
        COALESCE(u_bp.full_name, u_pp.full_name, u_ip.full_name, 'Business Owner') AS seller_name
      FROM service_bookings b
      LEFT JOIN business_profiles bp ON bp.id = b.business_id
      LEFT JOIN users u_bp ON u_bp.id = bp.user_id
      LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
      LEFT JOIN users u_pp ON u_pp.id = pp.user_id
      LEFT JOIN institution_profiles ip ON ip.id = b.institution_id
      LEFT JOIN users u_ip ON u_ip.id = ip.user_id
      WHERE (
        b.seller_user_id = $1
        OR bp.user_id = $1
        OR pp.user_id = $1
        OR ip.user_id = $1
        OR ($2 > 0 AND (b.institution_id = $2 OR bp.institution_profile_id = $2 OR pp.institution_profile_id = $2))
      )
    `;

    if (businessId) {
      params.push(Number(businessId));
      query += ` AND bp.id = $${params.length}`;
    }

    query += ` ORDER BY b.id DESC`;

    const res = await db.query(query, params);
    const bookings = res.rows.map((r: any) => ({
      ...r,
      source_url: buildBookingSourceUrl(r),
    }));

    return NextResponse.json({
      success: true,
      bookings,
    });
  } catch (err: unknown) {
    console.error("[GET /api/business/bookings] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load bookings" },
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
    const { id, status, notes } = body;

    if (!id || !status) {
      return NextResponse.json({ error: "Booking ID and status are required" }, { status: 400 });
    }

    const userInstId = (user as any)?.institution_id ? Number((user as any).institution_id) : -1;

    const verify = await db.query(
      `SELECT b.id
       FROM service_bookings b
       LEFT JOIN business_profiles bp ON bp.id = b.business_id
       LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
       LEFT JOIN institution_profiles ip ON ip.id = b.institution_id
       WHERE b.id = $1
         AND (
           b.seller_user_id = $2
           OR bp.user_id = $2
           OR pp.user_id = $2
           OR ip.user_id = $2
           OR ($3 > 0 AND (b.institution_id = $3 OR bp.institution_profile_id = $3 OR pp.institution_profile_id = $3))
         )`,
      [Number(id), user.id, userInstId]
    );

    if (verify.rows.length === 0) {
      return NextResponse.json({ error: "Booking not found or not authorized" }, { status: 403 });
    }

    const res = await db.query(
      `UPDATE service_bookings
       SET status = $1,
           notes = COALESCE($2, notes),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [status, notes || null, Number(id)]
    );

    return NextResponse.json({
      success: true,
      message: "Booking status updated",
      booking: res.rows[0],
    });
  } catch (err: unknown) {
    console.error("[PATCH /api/business/bookings] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update booking" },
      { status: 500 }
    );
  }
}
