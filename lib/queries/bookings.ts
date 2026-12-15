import { db } from "@/lib/db/db";
import { ensurePlatformActivitiesTable } from "@/lib/queries/platform-activities";
import { ensureOrCreateSalesWorkChat } from "@/lib/db/sales-work-chat";

export type VerticalBookingType =
  | "service"
  | "vehicle"
  | "property"
  | "event"
  | "room"
  | "course"
  | "job";

export async function ensureServiceBookingsTable() {
  await ensurePlatformActivitiesTable();
}

export function buildBookingSourceUrl(row: {
  source_url?: string | null;
  vertical_type?: string | null;
  record_id?: number | null;
  service_id?: number | null;
  business_id?: number | null;
  professional_id?: number | null;
  institution_id?: number | null;
}) {
  if (row.source_url) return row.source_url;
  const vt = (row.vertical_type || "service").toLowerCase();
  const targetId = row.record_id || row.service_id;
  if (targetId) {
    if (vt === "vehicle") return `/vehicles/${targetId}`;
    if (vt === "property") return `/properties/${targetId}`;
    if (vt === "event") return `/events/${targetId}`;
    if (vt === "room") return `/rooms/${targetId}`;
    if (vt === "course") return `/courses/${targetId}`;
    if (vt === "job") return `/jobs/${targetId}`;
    return `/services/${targetId}`;
  }
  if (row.business_id) return `/business/${row.business_id}`;
  if (row.professional_id) return `/professional/${row.professional_id}`;
  if (row.institution_id) return `/institutes/${row.institution_id}`;
  return "/explore";
}

export async function createServiceBooking(input: {
  customerUserId?: number | null;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  businessId?: number | null;
  professionalId?: number | null;
  institutionId?: number | null;
  sellerUserId?: number | null;
  serviceId?: number | null;
  recordId?: number | null;
  verticalType?: string | null;
  serviceName: string;
  bookingDate?: string | null;
  checkOutDate?: string | null;
  bookingTime?: string | null;
  bookingMode?: string | null;
  guestsOrAttendees?: number | null;
  notes?: string | null;
  status?: string;
  totalPrice?: number | null;
  paymentStatus?: string;
  paymentMethod?: string | null;
  sourceUrl?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  await ensureServiceBookingsTable();

  const vt = (input.verticalType || "service").toLowerCase();
  const prefix = vt === "job" ? "JOB" : "BK";
  const bookingNumber = `${prefix}-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  const resolvedRecordId = input.recordId ?? input.serviceId ?? null;
  const resolvedSourceUrl =
    input.sourceUrl?.trim() ||
    buildBookingSourceUrl({
      vertical_type: vt,
      record_id: resolvedRecordId,
      service_id: input.serviceId,
      business_id: input.businessId,
      professional_id: input.professionalId,
      institution_id: input.institutionId,
    });

  const mergedMeta = {
    ...(input.metadata || {}),
    booking_mode: input.bookingMode || null,
    check_out_date: input.checkOutDate || null,
    guests_or_attendees: input.guestsOrAttendees ? Number(input.guestsOrAttendees) : null,
    record_id: resolvedRecordId ? Number(resolvedRecordId) : null,
  };

  const res = await db.query(
    `INSERT INTO platform_activities (
       record_type,
       reference_code,
       user_id,
       customer_name,
       customer_email,
       customer_phone,
       business_id,
       professional_id,
       institution_id,
       seller_user_id,
       service_id,
       target_type,
       title,
       scheduled_date,
       scheduled_time,
       message,
       status,
       amount,
       payment_status,
       payment_method,
       source_url,
       metadata,
       created_at,
       updated_at
     ) VALUES (
       'booking', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
       $13, $14, $15, $16, $17, $18, $19, $20, $21::jsonb,
       NOW(), NOW()
     )
     RETURNING *,
       reference_code AS booking_number,
       user_id AS customer_user_id,
       target_type AS vertical_type,
       title AS service_name,
       scheduled_date AS booking_date,
       scheduled_time AS booking_time,
       message AS notes,
       amount AS total_price`,
    [
      bookingNumber,
      input.customerUserId ?? null,
      input.customerName.trim(),
      input.customerEmail?.trim().toLowerCase() || null,
      input.customerPhone?.trim() || null,
      input.businessId ? Number(input.businessId) : null,
      input.professionalId ? Number(input.professionalId) : null,
      input.institutionId ? Number(input.institutionId) : null,
      input.sellerUserId ? Number(input.sellerUserId) : null,
      input.serviceId ? Number(input.serviceId) : null,
      vt,
      input.serviceName.trim(),
      input.bookingDate || null,
      input.bookingTime || null,
      input.notes || null,
      input.status || "pending",
      Number(input.totalPrice) || 0,
      input.paymentStatus || "pending",
      input.paymentMethod || "Pay at Venue / Appointment",
      resolvedSourceUrl,
      JSON.stringify(mergedMeta),
    ]
  );

  const created = res.rows[0];
  if (created?.id) {
    try {
      await ensureOrCreateSalesWorkChat({
        sourceType: "booking",
        sourceId: String(created.id),
      });
    } catch (chatErr) {
      console.error("[createServiceBooking] auto work-chat error:", chatErr);
    }
  }

  return created;
}
