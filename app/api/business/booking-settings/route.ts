import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";
import {
  ALLOWED_SLOT_DURATION_OPTIONS,
  ALLOWED_SLOT_DURATIONS,
  generateTimeSlots,
  getBookingSlotSettings,
  upsertBookingSlotSettings,
} from "@/lib/db/booking-slot-settings";

export const dynamic = "force-dynamic";

function resolveTargetIds(scope: Awaited<ReturnType<typeof resolveBusinessScopeContext>>, reqUrl: string) {
  const { searchParams } = new URL(reqUrl);
  const rawBizId = searchParams.get("businessId");
  const rawInstId = searchParams.get("institutionId");
  const businessId =
    scope.businessId ||
    (rawBizId && /^\d+$/.test(rawBizId) ? Number(rawBizId) : null);
  const institutionId =
    scope.institutionId ||
    (rawInstId && /^\d+$/.test(rawInstId) ? Number(rawInstId) : null);
  return { businessId, institutionId };
}

export async function GET(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    const scope = await resolveBusinessScopeContext(db, { req });
    const { businessId, institutionId } = resolveTargetIds(scope, req.url);

    const settings = await getBookingSlotSettings(db, businessId, institutionId);
    return NextResponse.json({
      success: true,
      settings,
      slots: generateTimeSlots(settings),
      allowedDurations: ALLOWED_SLOT_DURATION_OPTIONS,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load booking slot settings";
    const status = msg.includes("Forbidden") ? 403 : msg.includes("Unauthorized") ? 401 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await requireBusinessOrPlatformAdmin(req);
    const scope = await resolveBusinessScopeContext(db, { req });
    const { businessId, institutionId } = resolveTargetIds(scope, req.url);

    const body = await req.json();
    const slotDurationMinutes = Number(body.slot_duration_minutes ?? body.slotDurationMinutes);
    const maxBookingsPerSlot = Number(body.max_bookings_per_slot ?? body.maxBookingsPerSlot);
    const startHour = body.start_hour !== undefined ? Number(body.start_hour) : 9;
    const endHour = body.end_hour !== undefined ? Number(body.end_hour) : 19;

    if (!ALLOWED_SLOT_DURATIONS.has(slotDurationMinutes)) {
      return NextResponse.json(
        { error: "Invalid slot duration. Allowed values: 5, 10, 15, 30, 60, 120, 180, or 1440 (1 day)." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(maxBookingsPerSlot) || maxBookingsPerSlot < 1 || maxBookingsPerSlot > 1000) {
      return NextResponse.json(
        { error: "Maximum bookings per slot must be between 1 and 1000." },
        { status: 400 }
      );
    }
    if (!Number.isInteger(startHour) || !Number.isInteger(endHour) || startHour < 0 || endHour > 24 || endHour <= startHour) {
      return NextResponse.json(
        { error: "End hour must be later than start hour (between 0 and 24)." },
        { status: 400 }
      );
    }

    const targetBizId = businessId || (body.business_id ? Number(body.business_id) : null);
    const targetInstId = institutionId || (body.institution_id ? Number(body.institution_id) : null);

    if (!targetBizId && !targetInstId) {
      return NextResponse.json(
        { error: "Active business profile is required to save slot settings." },
        { status: 400 }
      );
    }

    const settings = await upsertBookingSlotSettings(db, {
      businessId: targetBizId,
      institutionId: targetInstId,
      slotDurationMinutes,
      maxBookingsPerSlot,
      startHour,
      endHour,
      updatedBy: user?.id ? Number(user.id) : null,
    });

    return NextResponse.json({
      success: true,
      settings,
      slots: generateTimeSlots(settings),
      message: "Booking slot settings saved.",
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save booking slot settings";
    const status = msg.includes("Forbidden") ? 403 : msg.includes("Unauthorized") ? 401 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
