import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { ensureServiceBookingsTable } from "@/lib/queries/bookings";
import { generateTimeSlots, getBookingSlotSettings } from "@/lib/db/booking-slot-settings";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const businessIdParam = searchParams.get("businessId")?.trim();
    const institutionIdParam = searchParams.get("institutionId")?.trim();

    const businessId =
      businessIdParam && /^\d+$/.test(businessIdParam) ? Number(businessIdParam) : null;
    const institutionId =
      institutionIdParam && /^\d+$/.test(institutionIdParam) ? Number(institutionIdParam) : null;

    if (!businessId && !institutionId) {
      return NextResponse.json(
        { error: "businessId or institutionId is required" },
        { status: 400 }
      );
    }

    await ensureServiceBookingsTable();

    let resolvedInstId = institutionId;
    if (businessId && !resolvedInstId) {
      const bpRes = await db
        .query<{ institution_profile_id: number | null }>(
          `SELECT institution_profile_id FROM business_profiles WHERE id = $1 LIMIT 1`,
          [businessId]
        )
        .catch(() => ({ rows: [] as { institution_profile_id: number | null }[] }));
      resolvedInstId = bpRes.rows[0]?.institution_profile_id ?? null;
    }

    const [res, slotSettings] = await Promise.all([
      db.query<{
        id: number;
        title: string;
        target_type: string | null;
        scheduled_date: string | null;
        scheduled_time: string | null;
        status: string;
        check_out_date: string | null;
      }>(
        `SELECT
           b.id,
           b.title,
           COALESCE(b.target_type, 'service') AS target_type,
           b.scheduled_date::text AS scheduled_date,
           b.scheduled_time,
           b.status,
           (b.metadata->>'check_out_date') AS check_out_date
         FROM platform_activities b
         WHERE b.record_type = 'booking'
           AND COALESCE(b.status, 'pending') <> 'cancelled'
           AND b.scheduled_date IS NOT NULL
           AND (
             ($1::int IS NOT NULL AND b.business_id = $1)
             OR ($2::int IS NOT NULL AND b.institution_id = $2)
           )
         ORDER BY b.scheduled_date ASC, b.id ASC
         LIMIT 300`,
        [businessId, resolvedInstId]
      ),
      getBookingSlotSettings(db, businessId, resolvedInstId),
    ]);

    const slots = res.rows.map((row) => ({
      id: row.id,
      service_name: row.title || "Appointment",
      vertical_type: row.target_type || "service",
      booking_date: row.scheduled_date ? String(row.scheduled_date).slice(0, 10) : "",
      check_out_date: row.check_out_date ? String(row.check_out_date).slice(0, 10) : null,
      booking_time: row.scheduled_time || "10:00 AM - 11:00 AM",
      status: row.status || "pending",
    }));

    return NextResponse.json({
      success: true,
      slots,
      slotSettings,
      generatedSlots: generateTimeSlots(slotSettings),
    });
  } catch (err) {
    console.error("[GET /api/public/storefront/bookings] error:", err);
    return NextResponse.json(
      { error: "Failed to load storefront booking calendar", slots: [] },
      { status: 500 }
    );
  }
}
