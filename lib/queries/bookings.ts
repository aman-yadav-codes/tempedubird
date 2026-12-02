import { db } from "@/lib/db/db";

export type VerticalBookingType =
  | "service"
  | "vehicle"
  | "property"
  | "event"
  | "room"
  | "course"
  | "job";

let serviceBookingsEnsured = false;

export async function ensureServiceBookingsTable() {
  if (serviceBookingsEnsured) return;

  await db.query(`
    CREATE TABLE IF NOT EXISTS service_bookings (
      id SERIAL PRIMARY KEY,
      booking_number VARCHAR(50) UNIQUE NOT NULL,
      customer_user_id INTEGER,
      customer_name VARCHAR(255) NOT NULL,
      customer_email VARCHAR(255),
      customer_phone VARCHAR(50),
      business_id INTEGER,
      professional_id INTEGER,
      institution_id INTEGER,
      seller_user_id INTEGER,
      service_id INTEGER,
      service_name VARCHAR(255) NOT NULL,
      vertical_type VARCHAR(50) DEFAULT 'service',
      record_id INTEGER,
      booking_date DATE,
      check_out_date DATE,
      booking_time VARCHAR(100),
      booking_mode VARCHAR(100),
      guests_or_attendees INTEGER,
      notes TEXT,
      status VARCHAR(50) DEFAULT 'pending',
      total_price NUMERIC(12, 2) DEFAULT 0,
      payment_status VARCHAR(50) DEFAULT 'pending',
      payment_method VARCHAR(100) DEFAULT 'Pay at Venue / Appointment',
      source_url TEXT,
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS vertical_type VARCHAR(50) DEFAULT 'service';
    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS record_id INTEGER;
    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS institution_id INTEGER;
    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS seller_user_id INTEGER;
    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS payment_method VARCHAR(100) DEFAULT 'Pay at Venue / Appointment';
    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS booking_mode VARCHAR(100);
    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS check_out_date DATE;
    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS guests_or_attendees INTEGER;
    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS source_url TEXT;
    ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

    CREATE INDEX IF NOT EXISTS idx_service_bookings_customer ON service_bookings(customer_user_id);
    CREATE INDEX IF NOT EXISTS idx_service_bookings_business ON service_bookings(business_id);
    CREATE INDEX IF NOT EXISTS idx_service_bookings_prof ON service_bookings(professional_id);
    CREATE INDEX IF NOT EXISTS idx_service_bookings_inst ON service_bookings(institution_id);
    CREATE INDEX IF NOT EXISTS idx_service_bookings_seller ON service_bookings(seller_user_id);
    CREATE INDEX IF NOT EXISTS idx_service_bookings_vertical ON service_bookings(vertical_type);
  `);

  serviceBookingsEnsured = true;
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

  const res = await db.query(
    `INSERT INTO service_bookings (
       booking_number,
       customer_user_id,
       customer_name,
       customer_email,
       customer_phone,
       business_id,
       professional_id,
       institution_id,
       seller_user_id,
       service_id,
       record_id,
       vertical_type,
       service_name,
       booking_date,
       check_out_date,
       booking_time,
       booking_mode,
       guests_or_attendees,
       notes,
       status,
       total_price,
       payment_status,
       payment_method,
       source_url,
       metadata,
       created_at,
       updated_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
       $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25::jsonb,
       NOW(), NOW()
     )
     RETURNING *`,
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
      resolvedRecordId ? Number(resolvedRecordId) : null,
      vt,
      input.serviceName.trim(),
      input.bookingDate || null,
      input.checkOutDate || null,
      input.bookingTime || null,
      input.bookingMode || null,
      input.guestsOrAttendees ? Number(input.guestsOrAttendees) : null,
      input.notes || null,
      input.status || "pending",
      Number(input.totalPrice) || 0,
      input.paymentStatus || "pending",
      input.paymentMethod || "Pay at Venue / Appointment",
      resolvedSourceUrl,
      JSON.stringify(input.metadata || {}),
    ]
  );

  return res.rows[0];
}
