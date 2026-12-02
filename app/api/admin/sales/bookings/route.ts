import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireAdmin } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { buildBookingSourceUrl, ensureServiceBookingsTable } from "@/lib/queries/bookings";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAdmin(req);
    const isPlatformAdmin = isPlatformAdminUser(user);
    await ensureServiceBookingsTable();

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const status = searchParams.get("status")?.trim() || "";
    const businessId = searchParams.get("businessId")?.trim() || "";
    const verticalType = searchParams.get("verticalType")?.trim() || "";

    const whereClauses: string[] = [];
    const params: any[] = [];

    if (!isPlatformAdmin) {
      const [bpRes, ppRes, instRes] = await Promise.all([
        db.query(`SELECT id FROM business_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(`SELECT id FROM professional_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(
          `SELECT institution_id FROM institution_memberships WHERE user_id = $1
           UNION SELECT id AS institution_id FROM institution_profiles WHERE user_id = $1`,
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
        OR ip.user_id = $${uIdx}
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
       ${whereStr}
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
    const status = message === "Unauthorized" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAdmin(req);
    const isPlatformAdmin = isPlatformAdminUser(user);
    await ensureServiceBookingsTable();

    const body = await req.json();
    const { id, status, notes } = body;

    if (!id || !status) {
      return NextResponse.json({ error: "Booking ID and status are required" }, { status: 400 });
    }

    if (!isPlatformAdmin) {
      const checkRes = await db.query(
        `SELECT b.id FROM service_bookings b
         LEFT JOIN business_profiles bp ON bp.id = b.business_id
         LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
         LEFT JOIN institution_profiles ip ON ip.id = b.institution_id
         WHERE b.id = $1 AND (bp.user_id = $2 OR pp.user_id = $2 OR ip.user_id = $2 OR b.seller_user_id = $2 OR b.customer_user_id = $2)`,
        [Number(id), user.id]
      );
      if (checkRes.rows.length === 0) {
        return NextResponse.json({ error: "Unauthorized to update this booking" }, { status: 403 });
      }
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
