import type { Pool } from "pg";

export interface BookingSlotSettings {
  id?: number;
  business_id: number | null;
  institution_id: number | null;
  slot_duration_minutes: number;
  max_bookings_per_slot: number;
  start_hour: number;
  end_hour: number;
  updated_at?: string | null;
}

export const ALLOWED_SLOT_DURATION_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 5, label: "5 mins" },
  { value: 10, label: "10 mins" },
  { value: 15, label: "15 mins" },
  { value: 30, label: "30 mins" },
  { value: 60, label: "1 hour" },
  { value: 120, label: "2 hours" },
  { value: 180, label: "3 hours" },
  { value: 1440, label: "1 day" },
];

export const ALLOWED_SLOT_DURATIONS = new Set(ALLOWED_SLOT_DURATION_OPTIONS.map((o) => o.value));

export const DEFAULT_BOOKING_SLOT_SETTINGS: BookingSlotSettings = {
  business_id: null,
  institution_id: null,
  slot_duration_minutes: 60,
  max_bookings_per_slot: 1,
  start_hour: 9,
  end_hour: 19,
};

let ensuredPromise: Promise<void> | null = null;

export async function ensureBookingSlotSettingsTable(db: Pool): Promise<void> {
  if (!ensuredPromise) {
    ensuredPromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS business_booking_slot_settings (
          id SERIAL PRIMARY KEY,
          business_id INTEGER,
          institution_id INTEGER,
          slot_duration_minutes INTEGER NOT NULL DEFAULT 60,
          max_bookings_per_slot INTEGER NOT NULL DEFAULT 1,
          start_hour INTEGER NOT NULL DEFAULT 9,
          end_hour INTEGER NOT NULL DEFAULT 19,
          updated_by INTEGER,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_booking_slot_settings_business_uniq
          ON business_booking_slot_settings (business_id)
          WHERE business_id IS NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_booking_slot_settings_inst_uniq
          ON business_booking_slot_settings (institution_id)
          WHERE institution_id IS NOT NULL;
      `);
    })().catch((err) => {
      ensuredPromise = null;
      throw err;
    });
  }
  await ensuredPromise;
}

function formatMinutesLabel(totalMins: number): string {
  const clamped = ((totalMins % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, "0")}:${String(mins).padStart(2, "0")} ${period}`;
}

export function generateTimeSlots(settings?: Partial<BookingSlotSettings> | null): string[] {
  const rawDur = Number(settings?.slot_duration_minutes || DEFAULT_BOOKING_SLOT_SETTINGS.slot_duration_minutes);
  const duration = ALLOWED_SLOT_DURATIONS.has(rawDur) ? rawDur : 60;
  if (duration === 1440) {
    return ["Full Day (All Day)"];
  }

  const rawStart = Number(settings?.start_hour ?? DEFAULT_BOOKING_SLOT_SETTINGS.start_hour);
  const rawEnd = Number(settings?.end_hour ?? DEFAULT_BOOKING_SLOT_SETTINGS.end_hour);
  const startHour = Number.isInteger(rawStart) && rawStart >= 0 && rawStart <= 22 ? rawStart : 9;
  const endHour = Number.isInteger(rawEnd) && rawEnd > startHour && rawEnd <= 24 ? rawEnd : Math.max(startHour + 1, 19);

  const startMins = startHour * 60;
  const endMins = endHour * 60;
  const slots: string[] = [];

  for (let m = startMins; m + duration <= endMins; m += duration) {
    slots.push(`${formatMinutesLabel(m)} - ${formatMinutesLabel(m + duration)}`);
  }

  if (slots.length === 0) {
    slots.push(`${formatMinutesLabel(startMins)} - ${formatMinutesLabel(Math.min(1440, startMins + duration))}`);
  }
  return slots;
}

export async function getBookingSlotSettings(
  db: Pool,
  businessId?: number | null,
  institutionId?: number | null
): Promise<BookingSlotSettings> {
  try {
    await ensureBookingSlotSettingsTable(db);
    const bId = businessId && Number(businessId) > 0 ? Number(businessId) : null;
    const iId = institutionId && Number(institutionId) > 0 ? Number(institutionId) : null;
    if (!bId && !iId) {
      return { ...DEFAULT_BOOKING_SLOT_SETTINGS };
    }

    const res = await db.query<BookingSlotSettings>(
      `SELECT id, business_id, institution_id, slot_duration_minutes, max_bookings_per_slot, start_hour, end_hour, updated_at
       FROM business_booking_slot_settings
       WHERE ($1::int IS NOT NULL AND business_id = $1)
          OR ($2::int IS NOT NULL AND institution_id = $2)
       ORDER BY
         CASE WHEN $1::int IS NOT NULL AND business_id = $1 THEN 0 ELSE 1 END ASC,
         id DESC
       LIMIT 1`,
      [bId, iId]
    );

    if (res.rows[0]) {
      const r = res.rows[0];
      return {
        id: r.id,
        business_id: r.business_id,
        institution_id: r.institution_id,
        slot_duration_minutes: ALLOWED_SLOT_DURATIONS.has(Number(r.slot_duration_minutes))
          ? Number(r.slot_duration_minutes)
          : 60,
        max_bookings_per_slot: Math.max(1, Number(r.max_bookings_per_slot) || 1),
        start_hour: Number.isInteger(Number(r.start_hour)) ? Number(r.start_hour) : 9,
        end_hour: Number.isInteger(Number(r.end_hour)) ? Number(r.end_hour) : 19,
        updated_at: r.updated_at || null,
      };
    }

    return {
      ...DEFAULT_BOOKING_SLOT_SETTINGS,
      business_id: bId,
      institution_id: iId,
    };
  } catch (err) {
    console.warn("[getBookingSlotSettings] warning:", err);
    return { ...DEFAULT_BOOKING_SLOT_SETTINGS };
  }
}

export async function upsertBookingSlotSettings(
  db: Pool,
  input: {
    businessId?: number | null;
    institutionId?: number | null;
    slotDurationMinutes: number;
    maxBookingsPerSlot: number;
    startHour?: number;
    endHour?: number;
    updatedBy?: number | null;
  }
): Promise<BookingSlotSettings> {
  await ensureBookingSlotSettingsTable(db);
  const bId = input.businessId && Number(input.businessId) > 0 ? Number(input.businessId) : null;
  const iId = input.institutionId && Number(input.institutionId) > 0 ? Number(input.institutionId) : null;
  const duration = ALLOWED_SLOT_DURATIONS.has(Number(input.slotDurationMinutes))
    ? Number(input.slotDurationMinutes)
    : 60;
  const maxBookings = Math.min(1000, Math.max(1, Math.floor(Number(input.maxBookingsPerSlot) || 1)));
  const startHour = Number.isInteger(Number(input.startHour)) && Number(input.startHour) >= 0 && Number(input.startHour) <= 22
    ? Number(input.startHour)
    : 9;
  const endHour = Number.isInteger(Number(input.endHour)) && Number(input.endHour) > startHour && Number(input.endHour) <= 24
    ? Number(input.endHour)
    : Math.max(startHour + 1, 19);

  const existing = await db.query<{ id: number }>(
    `SELECT id FROM business_booking_slot_settings
     WHERE ($1::int IS NOT NULL AND business_id = $1)
        OR ($2::int IS NOT NULL AND institution_id = $2)
     ORDER BY CASE WHEN $1::int IS NOT NULL AND business_id = $1 THEN 0 ELSE 1 END ASC, id DESC
     LIMIT 1`,
    [bId, iId]
  );

  if (existing.rows[0]?.id) {
    const upd = await db.query<BookingSlotSettings>(
      `UPDATE business_booking_slot_settings
       SET business_id = COALESCE($1, business_id),
           institution_id = COALESCE($2, institution_id),
           slot_duration_minutes = $3,
           max_bookings_per_slot = $4,
           start_hour = $5,
           end_hour = $6,
           updated_by = $7,
           updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [bId, iId, duration, maxBookings, startHour, endHour, input.updatedBy ?? null, existing.rows[0].id]
    );
    return upd.rows[0];
  }

  const ins = await db.query<BookingSlotSettings>(
    `INSERT INTO business_booking_slot_settings (
       business_id, institution_id, slot_duration_minutes, max_bookings_per_slot, start_hour, end_hour, updated_by, created_at, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
     RETURNING *`,
    [bId, iId, duration, maxBookings, startHour, endHour, input.updatedBy ?? null]
  );
  return ins.rows[0];
}

export async function checkBookingSlotCapacity(
  db: Pool,
  params: {
    businessId?: number | null;
    institutionId?: number | null;
    bookingDate?: string | null;
    bookingTime?: string | null;
  }
): Promise<{ allowed: boolean; currentCount: number; maxBookingsPerSlot: number }> {
  const bId = params.businessId && Number(params.businessId) > 0 ? Number(params.businessId) : null;
  const iId = params.institutionId && Number(params.institutionId) > 0 ? Number(params.institutionId) : null;
  const dateStr = (params.bookingDate || "").trim().slice(0, 10);
  const timeStr = (params.bookingTime || "").trim().toLowerCase();

  if ((!bId && !iId) || !dateStr || !timeStr) {
    return { allowed: true, currentCount: 0, maxBookingsPerSlot: 1 };
  }

  const settings = await getBookingSlotSettings(db, bId, iId);
  const countRes = await db.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt
     FROM platform_activities
     WHERE record_type = 'booking'
       AND COALESCE(status, 'pending') <> 'cancelled'
       AND scheduled_date::text LIKE $1 || '%'
       AND LOWER(TRIM(COALESCE(scheduled_time, ''))) = $2
       AND (
         ($3::int IS NOT NULL AND business_id = $3)
         OR ($4::int IS NOT NULL AND institution_id = $4)
       )`,
    [dateStr, timeStr, bId, iId]
  );

  const currentCount = Number(countRes.rows[0]?.cnt || 0);
  return {
    allowed: currentCount < settings.max_bookings_per_slot,
    currentCount,
    maxBookingsPerSlot: settings.max_bookings_per_slot,
  };
}
