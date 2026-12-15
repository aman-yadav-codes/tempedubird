import { randomBytes } from "crypto";
import { db } from "@/lib/db/db";
import {
  ensureWorkChatTables,
  insertWorkChatMessage,
} from "@/lib/db/work-chat";
import { emitWorkChatEvent } from "@/lib/realtime/work-chat-bus";
import { publishRealtimeNotification } from "@/lib/notifications/socket-publisher";
import { isPlatformAdminUser, NON_STAFF_ROLE_CODES_SQL } from "@/lib/auth/permissions";

export type SalesChatSourceType = "enquiry" | "booking" | "order";

export interface SalesSourceDetails {
  source_type: SalesChatSourceType;
  source_id: string;
  reference_code?: string | null;
  title: string;
  status: string;
  payment_status?: string | null;
  payment_method?: string | null;
  fulfillment_status?: string | null;
  amount?: number | null;
  currency?: string | null;
  vertical_type?: string | null;
  scheduled_date?: string | null;
  check_out_date?: string | null;
  scheduled_time?: string | null;
  booking_mode?: string | null;
  guests_or_attendees?: number | null;
  shipping_address?: string | null;
  source_url?: string | null;
  store_name?: string | null;
  seller_name?: string | null;
  business_id?: number | null;
  institution_id?: number | null;
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  notes?: string | null;
  items?: Array<{
    product_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
  }>;
  created_at?: string | null;
}

type ResolvedSalesRecord = {
  sourceType: SalesChatSourceType;
  sourceId: string;
  taskTitle: string;
  status: string;
  amount: number;
  businessId: number | null;
  professionalId: number | null;
  institutionId: number | null;
  sellerUserId: number | null;
  sellerName: string;
  storeName: string;
  buyerUserId: number | null;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  details: SalesSourceDetails;
  initialChatMessage: string;
};

let ensuredSalesWorkChatCols = false;
let ensureSalesWorkChatColsPromise: Promise<void> | null = null;

export async function ensureSalesWorkChatColumns(): Promise<void> {
  if (ensuredSalesWorkChatCols) return;
  if (ensureSalesWorkChatColsPromise) return ensureSalesWorkChatColsPromise;

  ensureSalesWorkChatColsPromise = (async () => {
    try {
      await ensureWorkChatTables();
      await db.query(`
        ALTER TABLE operations_tasks ADD COLUMN IF NOT EXISTS source_type VARCHAR(30);
        ALTER TABLE operations_tasks ADD COLUMN IF NOT EXISTS source_id VARCHAR(100);
        ALTER TABLE operations_tasks ADD COLUMN IF NOT EXISTS source_details JSONB DEFAULT '{}'::jsonb;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_operations_tasks_source_link
          ON operations_tasks (source_type, source_id)
          WHERE source_type IS NOT NULL AND source_id IS NOT NULL;
      `);
      ensuredSalesWorkChatCols = true;
    } catch (err) {
      console.warn("[ensureSalesWorkChatColumns] warning:", err);
      ensureSalesWorkChatColsPromise = null;
    }
  })();

  return ensureSalesWorkChatColsPromise;
}

async function resolveUserIdByContact(
  explicitUserId?: number | null,
  email?: string | null,
  phone?: string | null
): Promise<number | null> {
  if (explicitUserId && Number.isInteger(Number(explicitUserId)) && Number(explicitUserId) > 0) {
    return Number(explicitUserId);
  }
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanPhoneDigits = String(phone || "").replace(/[^0-9]/g, "");
  if (!cleanEmail && cleanPhoneDigits.length < 7) return null;

  try {
    const res = await db.query<{ id: number }>(
      `SELECT id FROM users
       WHERE ($1 <> '' AND LOWER(TRIM(email)) = $1)
          OR ($2 <> '' AND phone IS NOT NULL AND REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = $2)
       ORDER BY ($1 <> '' AND LOWER(TRIM(email)) = $1) DESC, id DESC
       LIMIT 1`,
      [cleanEmail, cleanPhoneDigits]
    );
    return res.rows[0]?.id ? Number(res.rows[0].id) : null;
  } catch {
    return null;
  }
}

async function resolveSellerAndInstitution(input: {
  businessId?: number | null;
  professionalId?: number | null;
  institutionId?: number | null;
  sellerUserId?: number | null;
}): Promise<{
  institutionId: number | null;
  sellerUserId: number | null;
  sellerName: string;
  storeName: string;
}> {
  let instId = input.institutionId && input.institutionId > 0 ? Number(input.institutionId) : null;
  let sellerUserId = input.sellerUserId && input.sellerUserId > 0 ? Number(input.sellerUserId) : null;
  let storeName = "";
  let sellerName = "";

  if (input.businessId && input.businessId > 0) {
    const bpRes = await db
      .query<{
        id: number;
        name: string | null;
        user_id: number | null;
        institution_profile_id: number | null;
        owner_name: string | null;
      }>(
        `SELECT bp.id, bp.name, bp.user_id, bp.institution_profile_id, u.full_name AS owner_name
         FROM business_profiles bp
         LEFT JOIN users u ON u.id = bp.user_id
         WHERE bp.id = $1
         LIMIT 1`,
        [input.businessId]
      )
      .catch(() => ({ rows: [] as any[] }));
    const bp = bpRes.rows[0];
    if (bp) {
      if (!instId && bp.institution_profile_id) instId = Number(bp.institution_profile_id);
      if (!sellerUserId && bp.user_id) sellerUserId = Number(bp.user_id);
      if (!storeName && bp.name) storeName = bp.name;
      if (!sellerName && bp.owner_name) sellerName = bp.owner_name;
    }
  }

  if (input.professionalId && input.professionalId > 0) {
    const ppRes = await db
      .query<{
        id: number;
        name: string | null;
        user_id: number | null;
        institution_profile_id: number | null;
        owner_name: string | null;
      }>(
        `SELECT pp.id, pp.name, pp.user_id, pp.institution_profile_id, u.full_name AS owner_name
         FROM professional_profiles pp
         LEFT JOIN users u ON u.id = pp.user_id
         WHERE pp.id = $1
         LIMIT 1`,
        [input.professionalId]
      )
      .catch(() => ({ rows: [] as any[] }));
    const pp = ppRes.rows[0];
    if (pp) {
      if (!instId && pp.institution_profile_id) instId = Number(pp.institution_profile_id);
      if (!sellerUserId && pp.user_id) sellerUserId = Number(pp.user_id);
      if (!storeName && pp.name) storeName = pp.name;
      if (!sellerName && pp.owner_name) sellerName = pp.owner_name;
    }
  }

  if (instId) {
    const ipRes = await db
      .query<{ id: number; name: string | null; created_by: number | null; owner_name: string | null }>(
        `SELECT ip.id, ip.name, ip.created_by, u.full_name AS owner_name
         FROM institution_profiles ip
         LEFT JOIN users u ON u.id = ip.created_by
         WHERE ip.id = $1
         LIMIT 1`,
        [instId]
      )
      .catch(() => ({ rows: [] as any[] }));
    const ip = ipRes.rows[0];
    if (ip) {
      if (!sellerUserId && ip.created_by) sellerUserId = Number(ip.created_by);
      if (!storeName && ip.name) storeName = ip.name;
      if (!sellerName && ip.owner_name) sellerName = ip.owner_name;
    }

    if (!sellerUserId) {
      const memRes = await db
        .query<{ user_id: number; full_name: string | null }>(
          `SELECT im.user_id, u.full_name
           FROM institution_memberships im
           JOIN roles r ON r.id = im.role_id
           LEFT JOIN users u ON u.id = im.user_id
           WHERE im.institution_id = $1
             AND im.is_active = TRUE
             AND COALESCE(im.is_deleted, FALSE) = FALSE
             AND LOWER(r.code) IN ('institution_admin', 'business_owner', 'professional_provider', 'head_of_operations')
           ORDER BY im.id ASC
           LIMIT 1`,
          [instId]
        )
        .catch(() => ({ rows: [] as any[] }));
      if (memRes.rows[0]?.user_id) {
        sellerUserId = Number(memRes.rows[0].user_id);
        if (!sellerName && memRes.rows[0].full_name) sellerName = memRes.rows[0].full_name;
      }
    }
  }

  return {
    institutionId: instId ?? (input.businessId ? Number(input.businessId) : null),
    sellerUserId,
    sellerName: sellerName || "Business Owner",
    storeName: storeName || "143Panda Store",
  };
}

function buildInitialSummaryMessage(d: SalesSourceDetails): string {
  const lines: string[] = [];
  if (d.source_type === "enquiry") {
    lines.push(`📋 Enquiry Initiated: ${d.title}`);
    if (d.reference_code) lines.push(`Reference: ${d.reference_code}`);
    if (d.store_name) lines.push(`Business / Provider: ${d.store_name}`);
    if (d.customer_name) {
      const contact = [d.customer_phone, d.customer_email].filter(Boolean).join(" • ");
      lines.push(`Customer: ${d.customer_name}${contact ? ` (${contact})` : ""}`);
    }
    if (d.scheduled_date || d.scheduled_time) {
      lines.push(`Preferred Schedule: ${[d.scheduled_date, d.scheduled_time].filter(Boolean).join(" at ")}`);
    }
    if (d.status) lines.push(`Status: ${d.status}`);
    if (d.notes) lines.push(`Enquiry Message: ${d.notes}`);
  } else if (d.source_type === "booking") {
    lines.push(`📅 Booking ${d.reference_code || ""}: ${d.title}`.trim());
    if (d.vertical_type) lines.push(`Type: ${d.vertical_type}`);
    if (d.store_name) lines.push(`Business / Provider: ${d.store_name}`);
    if (d.customer_name) {
      const contact = [d.customer_phone, d.customer_email].filter(Boolean).join(" • ");
      lines.push(`Customer: ${d.customer_name}${contact ? ` (${contact})` : ""}`);
    }
    if (d.scheduled_date || d.scheduled_time) {
      const dateRange = d.check_out_date
        ? `${d.scheduled_date || "TBD"} -> ${d.check_out_date}`
        : d.scheduled_date || "TBD";
      lines.push(`Schedule: ${dateRange}${d.scheduled_time ? ` (${d.scheduled_time})` : ""}`);
    }
    if (d.booking_mode) lines.push(`Mode: ${d.booking_mode}`);
    if (d.guests_or_attendees) lines.push(`Guests / Attendees: ${d.guests_or_attendees}`);
    const amountText = d.amount && Number(d.amount) > 0 ? `₹${Number(d.amount).toLocaleString("en-IN")}` : "Free / On Request";
    lines.push(`Amount: ${amountText} (${d.payment_status || "Pending"})`);
    if (d.status) lines.push(`Booking Status: ${d.status}`);
    if (d.notes) lines.push(`Notes: ${d.notes}`);
  } else {
    lines.push(`🛒 Order ${d.reference_code || ""}: ${d.title}`.trim());
    if (d.store_name) lines.push(`Store: ${d.store_name}`);
    if (d.customer_name) {
      const contact = [d.customer_phone, d.customer_email].filter(Boolean).join(" • ");
      lines.push(`Customer: ${d.customer_name}${contact ? ` (${contact})` : ""}`);
    }
    if (Array.isArray(d.items) && d.items.length > 0) {
      lines.push("Items:");
      for (const it of d.items.slice(0, 10)) {
        lines.push(`- ${it.product_name} x${it.quantity} (₹${Number(it.total_price || 0).toLocaleString("en-IN")})`);
      }
      if (d.items.length > 10) {
        lines.push(`- ...and ${d.items.length - 10} more item(s)`);
      }
    }
    if (d.amount != null) {
      lines.push(`Total: ₹${Number(d.amount).toLocaleString("en-IN")} | Payment: ${d.payment_status || "Pending"} (${d.payment_method || "Standard"})`);
    }
    if (d.fulfillment_status) lines.push(`Fulfillment Status: ${d.fulfillment_status}`);
    if (d.shipping_address) lines.push(`Address / Pickup: ${d.shipping_address}`);
    if (d.notes) lines.push(`Notes: ${d.notes}`);
  }
  return lines.join("\n");
}

async function resolveEnquiryRecord(rawSourceId: string): Promise<ResolvedSalesRecord | null> {
  const clean = String(rawSourceId || "").trim();
  if (!clean) return null;

  let row: any = null;
  let canonicalId = clean;

  const tryActivity = async (actId: number) => {
    const r = await db.query(
      `SELECT ci.*,
              COALESCE(prod.title, bprod.custom_name, s.title, bsvc.custom_title, ci.title, ci.metadata->>'item_title', bp.name, pp.name, 'Customer Inquiry') AS item_title,
              COALESCE(bp.id, b_from_prod.id, b_from_svc.id) AS resolved_business_id,
              COALESCE(bp.name, b_from_prod.name, b_from_svc.name, pp.name, ip.name, '143Panda Store') AS store_name,
              COALESCE(ci.institution_id, bp.institution_profile_id, prod.institution_id, s.institution_id, pp.institution_profile_id) AS resolved_inst_id,
              COALESCE(ci.seller_user_id, bp.user_id, b_from_prod.user_id, b_from_svc.user_id, pp.user_id, prod.created_by, s.created_by) AS resolved_seller_user_id
       FROM platform_activities ci
       LEFT JOIN business_profiles bp ON bp.id = ci.business_id
       LEFT JOIN professional_profiles pp ON pp.id = ci.professional_id
       LEFT JOIN institution_profiles ip ON ip.id = ci.institution_id
       LEFT JOIN products prod ON prod.id = ci.product_id
       LEFT JOIN business_products bprod ON bprod.id = ci.product_id
       LEFT JOIN business_profiles b_from_prod ON b_from_prod.id = COALESCE(bprod.business_profile_id, bprod.business_id, prod.business_profile_id)
       LEFT JOIN services s ON s.id = ci.service_id
       LEFT JOIN business_services bsvc ON bsvc.id = ci.service_id
       LEFT JOIN business_profiles b_from_svc ON b_from_svc.id = COALESCE(bsvc.business_id, s.business_profile_id)
       WHERE ci.id = $1 AND ci.record_type = 'enquiry'
       LIMIT 1`,
      [actId]
    );
    return r.rows[0] || null;
  };

  const tryVisitorSession = async (vsId: number) => {
    const r = await db.query(
      `SELECT vs.*,
              COALESCE(prog.title, NULLIF(vs.metadata->>'preferred_program', ''), NULLIF(vs.metadata->>'package_name', ''), NULLIF(vs.current_page_url, ''), 'General Enquiry') AS item_title,
              COALESCE(vs.business_id, CASE WHEN COALESCE(vs.metadata->>'business_id', '') ~ '^[0-9]+$' THEN (vs.metadata->>'business_id')::int ELSE NULL END) AS resolved_business_id,
              COALESCE(vs.institution_id, bp_vs.institution_profile_id) AS resolved_inst_id,
              COALESCE(NULLIF(vs.metadata->>'store_name', ''), bp_vs.name, ip_vs.name, '143Panda Store') AS store_name,
              bp_vs.user_id AS resolved_seller_user_id
       FROM visitor_sessions vs
       LEFT JOIN institution_programs prog ON prog.id = vs.program_id
       LEFT JOIN business_profiles bp_vs ON bp_vs.id = COALESCE(vs.business_id, CASE WHEN COALESCE(vs.metadata->>'business_id', '') ~ '^[0-9]+$' THEN (vs.metadata->>'business_id')::int ELSE NULL END)
       LEFT JOIN institution_profiles ip_vs ON ip_vs.id = vs.institution_id
       WHERE vs.id = $1
       LIMIT 1`,
      [vsId]
    );
    return r.rows[0] || null;
  };

  if (clean.startsWith("ci_") && /^\d+$/.test(clean.slice(3))) {
    const actId = Number(clean.slice(3));
    row = await tryActivity(actId);
    canonicalId = `ci_${actId}`;
  } else if (clean.startsWith("vs_") && /^\d+$/.test(clean.slice(3))) {
    const vsId = Number(clean.slice(3));
    row = await tryVisitorSession(vsId);
    canonicalId = `vs_${vsId}`;
  } else if (clean.startsWith("se_") && /^\d+$/.test(clean.slice(3))) {
    const seId = Number(clean.slice(3));
    const seRes = await db.query(
      `SELECT se.id, se.institution_id, se.created_at,
              u.id AS user_id, u.full_name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              COALESCE(p.title, 'Academic Course') AS item_title,
              COALESCE(p.fee_amount, 0) AS estimated_value,
              COALESCE(bp.id, NULL) AS resolved_business_id,
              COALESCE(bp.name, ip.name, 'Institution') AS store_name,
              COALESCE(bp.user_id, ip.created_by) AS resolved_seller_user_id
       FROM student_enrollments se
       INNER JOIN student_profiles sp ON sp.id = se.student_id
       INNER JOIN users u ON u.id = sp.user_id
       LEFT JOIN institution_programs p ON p.id = se.program_id
       LEFT JOIN institution_profiles ip ON ip.id = se.institution_id
       LEFT JOIN LATERAL (
         SELECT id, name, user_id FROM business_profiles
         WHERE institution_profile_id = se.institution_id OR id = se.institution_id
         ORDER BY (institution_profile_id = se.institution_id) DESC LIMIT 1
       ) bp ON TRUE
       WHERE se.id = $1
       LIMIT 1`,
      [seId]
    );
    row = seRes.rows[0] || null;
    canonicalId = `se_${seId}`;
  } else if (/^\d+$/.test(clean)) {
    const n = Number(clean);
    row = await tryActivity(n);
    if (row) {
      canonicalId = `ci_${n}`;
    } else {
      row = await tryVisitorSession(n);
      if (row) canonicalId = `vs_${n}`;
    }
  }

  if (!row) return null;

  const isCi = canonicalId.startsWith("ci_");
  const customerName = String(row.customer_name || row.full_name || "Customer").trim();
  const customerEmail = row.customer_email || row.email || null;
  const customerPhone = row.customer_phone || row.phone || null;
  const rawBizId = row.resolved_business_id ? Number(row.resolved_business_id) : (row.business_id ? Number(row.business_id) : null);
  const rawProfId = row.professional_id ? Number(row.professional_id) : null;
  const rawInstId = row.resolved_inst_id ? Number(row.resolved_inst_id) : (row.institution_id ? Number(row.institution_id) : null);

  const [sellerInfo, buyerUserId] = await Promise.all([
    resolveSellerAndInstitution({
      businessId: rawBizId,
      professionalId: rawProfId,
      institutionId: rawInstId,
      sellerUserId: row.resolved_seller_user_id ? Number(row.resolved_seller_user_id) : null,
    }),
    resolveUserIdByContact(row.user_id ? Number(row.user_id) : null, customerEmail, customerPhone),
  ]);

  const itemTitle = String(row.item_title || "General Enquiry").trim();
  const notes = isCi ? (row.message || null) : (row.follow_up || row.metadata?.notes || null);
  const status = String(row.status || row.lead_status || row.pipeline_stage || "pending");
  const amount = Number(row.estimated_value || 0) || 0;
  const scheduledDate = row.scheduled_date ? String(row.scheduled_date).slice(0, 10) : (row.metadata?.preferred_date || null);
  const scheduledTime = row.scheduled_time || row.metadata?.preferred_time || null;
  const storeName = row.store_name || sellerInfo.storeName;

  const details: SalesSourceDetails = {
    source_type: "enquiry",
    source_id: canonicalId,
    reference_code: row.reference_code || canonicalId.toUpperCase(),
    title: itemTitle,
    status,
    amount: amount > 0 ? amount : null,
    currency: "INR",
    scheduled_date: scheduledDate,
    scheduled_time: scheduledTime,
    source_url: row.source_url || row.metadata?.source_url || null,
    store_name: storeName,
    seller_name: sellerInfo.sellerName,
    business_id: rawBizId,
    institution_id: sellerInfo.institutionId,
    customer_name: customerName,
    customer_email: customerEmail,
    customer_phone: customerPhone,
    notes,
    created_at: row.created_at ? new Date(row.created_at).toISOString() : null,
  };

  return {
    sourceType: "enquiry",
    sourceId: canonicalId,
    taskTitle: `Enquiry: ${itemTitle} — ${customerName}`,
    status,
    amount,
    businessId: rawBizId,
    professionalId: rawProfId,
    institutionId: sellerInfo.institutionId,
    sellerUserId: sellerInfo.sellerUserId,
    sellerName: sellerInfo.sellerName,
    storeName,
    buyerUserId,
    customerName,
    customerEmail,
    customerPhone,
    details,
    initialChatMessage: buildInitialSummaryMessage(details),
  };
}

async function resolveBookingRecord(rawSourceId: string): Promise<ResolvedSalesRecord | null> {
  const numId = Number(String(rawSourceId || "").replace(/[^0-9]/g, ""));
  if (!Number.isInteger(numId) || numId <= 0) return null;

  const res = await db.query(
    `SELECT b.*,
            b.reference_code AS booking_number,
            b.target_type AS vertical_type,
            b.title AS service_name,
            b.scheduled_date AS booking_date,
            (b.metadata->>'check_out_date') AS check_out_date,
            b.scheduled_time AS booking_time,
            (b.metadata->>'booking_mode') AS booking_mode,
            (b.metadata->>'guests_or_attendees') AS guests_or_attendees,
            b.message AS notes,
            b.amount AS total_price,
            COALESCE(bp.name, pp.name, ip.name, 'Provider') AS store_name
     FROM platform_activities b
     LEFT JOIN business_profiles bp ON bp.id = b.business_id
     LEFT JOIN professional_profiles pp ON pp.id = b.professional_id
     LEFT JOIN institution_profiles ip ON ip.id = b.institution_id
     WHERE b.id = $1 AND b.record_type = 'booking'
     LIMIT 1`,
    [numId]
  );
  const row = res.rows[0];
  if (!row) return null;

  const customerName = String(row.customer_name || "Customer").trim();
  const customerEmail = row.customer_email || null;
  const customerPhone = row.customer_phone || null;
  const rawBizId = row.business_id ? Number(row.business_id) : null;
  const rawProfId = row.professional_id ? Number(row.professional_id) : null;
  const rawInstId = row.institution_id ? Number(row.institution_id) : null;

  const [sellerInfo, buyerUserId] = await Promise.all([
    resolveSellerAndInstitution({
      businessId: rawBizId,
      professionalId: rawProfId,
      institutionId: rawInstId,
      sellerUserId: row.seller_user_id ? Number(row.seller_user_id) : null,
    }),
    resolveUserIdByContact(row.user_id ? Number(row.user_id) : null, customerEmail, customerPhone),
  ]);

  const refCode = row.booking_number || `BK-${row.id}`;
  const serviceName = String(row.service_name || "Service Booking").trim();
  const amount = Number(row.total_price || 0) || 0;
  const storeName = row.store_name || sellerInfo.storeName;

  const details: SalesSourceDetails = {
    source_type: "booking",
    source_id: String(row.id),
    reference_code: refCode,
    title: serviceName,
    status: String(row.status || "pending"),
    payment_status: row.payment_status || "Pending",
    payment_method: row.payment_method || null,
    amount,
    currency: "INR",
    vertical_type: row.vertical_type || "service",
    scheduled_date: row.booking_date ? String(row.booking_date).slice(0, 10) : null,
    check_out_date: row.check_out_date ? String(row.check_out_date).slice(0, 10) : null,
    scheduled_time: row.booking_time || null,
    booking_mode: row.booking_mode || null,
    guests_or_attendees: row.guests_or_attendees ? Number(row.guests_or_attendees) : null,
    source_url: row.source_url || null,
    store_name: storeName,
    seller_name: sellerInfo.sellerName,
    business_id: rawBizId,
    institution_id: sellerInfo.institutionId,
    customer_name: customerName,
    customer_email: customerEmail,
    customer_phone: customerPhone,
    notes: row.notes || null,
    created_at: row.created_at ? new Date(row.created_at).toISOString() : null,
  };

  return {
    sourceType: "booking",
    sourceId: String(row.id),
    taskTitle: `Booking ${refCode}: ${serviceName}`,
    status: String(row.status || "pending"),
    amount,
    businessId: rawBizId,
    professionalId: rawProfId,
    institutionId: sellerInfo.institutionId,
    sellerUserId: sellerInfo.sellerUserId,
    sellerName: sellerInfo.sellerName,
    storeName,
    buyerUserId,
    customerName,
    customerEmail,
    customerPhone,
    details,
    initialChatMessage: buildInitialSummaryMessage(details),
  };
}

async function resolveOrderRecord(rawSourceId: string): Promise<ResolvedSalesRecord | null> {
  const numId = Number(String(rawSourceId || "").replace(/[^0-9]/g, ""));
  if (!Number.isInteger(numId) || numId <= 0) return null;

  const res = await db.query(
    `SELECT o.*,
            o.reference_code AS order_number,
            o.amount AS total_amount,
            o.message AS notes,
            COALESCE(bp.name, pp.name, ip.name, '143Panda Store') AS store_name
     FROM platform_activities o
     LEFT JOIN business_profiles bp ON bp.id = o.business_id
     LEFT JOIN professional_profiles pp ON pp.id = o.professional_id
     LEFT JOIN institution_profiles ip ON ip.id = o.institution_id
     WHERE o.id = $1 AND o.record_type = 'order'
     LIMIT 1`,
    [numId]
  );
  const row = res.rows[0];
  if (!row) return null;

  const customerName = String(row.customer_name || "Customer").trim();
  const customerEmail = row.customer_email || null;
  const customerPhone = row.customer_phone || null;
  const rawBizId = row.business_id ? Number(row.business_id) : null;
  const rawProfId = row.professional_id ? Number(row.professional_id) : null;
  const rawInstId = row.institution_id ? Number(row.institution_id) : null;

  const [sellerInfo, buyerUserId] = await Promise.all([
    resolveSellerAndInstitution({
      businessId: rawBizId,
      professionalId: rawProfId,
      institutionId: rawInstId,
      sellerUserId: row.seller_user_id ? Number(row.seller_user_id) : null,
    }),
    resolveUserIdByContact(row.user_id ? Number(row.user_id) : null, customerEmail, customerPhone),
  ]);

  const items: SalesSourceDetails["items"] = Array.isArray(row.items)
    ? row.items.map((it: any) => ({
        product_name: String(it?.product_name || it?.name || "Item"),
        quantity: Number(it?.quantity || 1),
        unit_price: Number(it?.unit_price || 0),
        total_price: Number(it?.total_price || 0),
      }))
    : [];

  const refCode = row.order_number || `ORD-${row.id}`;
  const itemSummary =
    items.length > 0
      ? items.length === 1
        ? items[0].product_name
        : `${items[0].product_name} (+${items.length - 1} more)`
      : String(row.title || "Order");
  const amount = Number(row.total_amount || 0) || 0;
  const storeName = row.store_name || sellerInfo.storeName;

  const details: SalesSourceDetails = {
    source_type: "order",
    source_id: String(row.id),
    reference_code: refCode,
    title: itemSummary,
    status: String(row.fulfillment_status || row.status || "Received"),
    payment_status: row.payment_status || "Pending",
    payment_method: row.payment_method || null,
    fulfillment_status: row.fulfillment_status || row.status || "Received",
    amount,
    currency: "INR",
    vertical_type: row.target_type || "product",
    shipping_address: row.shipping_address || null,
    source_url: row.source_url || null,
    store_name: storeName,
    seller_name: sellerInfo.sellerName,
    business_id: rawBizId,
    institution_id: sellerInfo.institutionId,
    customer_name: customerName,
    customer_email: customerEmail,
    customer_phone: customerPhone,
    notes: row.notes || null,
    items,
    created_at: row.created_at ? new Date(row.created_at).toISOString() : null,
  };

  return {
    sourceType: "order",
    sourceId: String(row.id),
    taskTitle: `Order ${refCode}: ${itemSummary}`,
    status: String(row.fulfillment_status || row.status || "Received"),
    amount,
    businessId: rawBizId,
    professionalId: rawProfId,
    institutionId: sellerInfo.institutionId,
    sellerUserId: sellerInfo.sellerUserId,
    sellerName: sellerInfo.sellerName,
    storeName,
    buyerUserId,
    customerName,
    customerEmail,
    customerPhone,
    details,
    initialChatMessage: buildInitialSummaryMessage(details),
  };
}

export async function resolveSalesRecordForChat(
  sourceType: SalesChatSourceType,
  sourceId: string | number
): Promise<ResolvedSalesRecord | null> {
  if (sourceType === "enquiry") return resolveEnquiryRecord(String(sourceId));
  if (sourceType === "booking") return resolveBookingRecord(String(sourceId));
  if (sourceType === "order") return resolveOrderRecord(String(sourceId));
  return null;
}

export async function canUserAccessSalesChatRecord(
  user: {
    id: number;
    email?: string | null;
    phone?: string | null;
    role_codes?: string[];
    is_super_admin?: boolean;
  },
  record: ResolvedSalesRecord
): Promise<boolean> {
  if (!user?.id) return false;
  if (isPlatformAdminUser(user as any)) return true;

  const uid = Number(user.id);
  if (record.buyerUserId && Number(record.buyerUserId) === uid) return true;
  if (record.sellerUserId && Number(record.sellerUserId) === uid) return true;

  const uEmail = String(user.email || "").trim().toLowerCase();
  const rEmail = String(record.customerEmail || "").trim().toLowerCase();
  if (uEmail && rEmail && uEmail === rEmail) return true;

  const uPhone = String(user.phone || "").replace(/[^0-9]/g, "");
  const rPhone = String(record.customerPhone || "").replace(/[^0-9]/g, "");
  if (uPhone.length >= 7 && rPhone.length >= 7 && uPhone === rPhone) return true;

  if (record.institutionId || record.businessId || record.professionalId) {
    const ownership = await db
      .query(
        `SELECT 1 FROM business_profiles WHERE id = $1 AND user_id = $4
         UNION ALL
         SELECT 1 FROM professional_profiles WHERE id = $2 AND user_id = $4
         UNION ALL
         SELECT 1 FROM institution_profiles WHERE id = $3 AND created_by = $4
         UNION ALL
         SELECT 1 FROM institution_memberships im
          LEFT JOIN roles r ON r.id = im.role_id
          WHERE im.institution_id = $3
            AND im.user_id = $4
            AND im.is_active = TRUE
            AND COALESCE(im.is_deleted, FALSE) = FALSE
            AND LOWER(COALESCE(r.code, '')) NOT IN (${NON_STAFF_ROLE_CODES_SQL})
         LIMIT 1`,
        [record.businessId || -1, record.professionalId || -1, record.institutionId || -1, uid]
      )
      .catch(() => ({ rows: [] as any[] }));
    if (ownership.rows.length > 0) return true;
  }

  return false;
}

export async function ensureOrCreateSalesWorkChat(params: {
  sourceType: SalesChatSourceType;
  sourceId: string | number;
  actorUser?: {
    id: number;
    full_name?: string | null;
    email?: string | null;
    phone?: string | null;
    role_codes?: string[];
    is_super_admin?: boolean;
  } | null;
  verifyAccess?: boolean;
}): Promise<{
  taskId: number;
  created: boolean;
  sourceType: SalesChatSourceType;
  sourceId: string;
  sourceDetails: SalesSourceDetails;
} | null> {
  await ensureSalesWorkChatColumns();

  const resolved = await resolveSalesRecordForChat(params.sourceType, params.sourceId);
  if (!resolved) return null;

  if (params.verifyAccess && params.actorUser) {
    const allowed = await canUserAccessSalesChatRecord(params.actorUser, resolved);
    if (!allowed) {
      throw new Error("Forbidden: You do not have access to chat on this record");
    }
  }

  const assignedClients = [
    {
      id: resolved.buyerUserId || null,
      user_id: resolved.buyerUserId || null,
      name: resolved.customerName,
      email: resolved.customerEmail || "",
      phone: resolved.customerPhone || "",
      role: "Customer",
      entity_type: "client",
    },
  ];

  // Check if chat thread already exists for this sales record
  const existingRes = await db.query<{
    id: number;
    assigned_clients: any;
    institution_id: number | null;
    assigned_employee_id: number | null;
  }>(
    `SELECT id, assigned_clients, institution_id, assigned_employee_id
     FROM operations_tasks
     WHERE source_type = $1 AND source_id = $2
     LIMIT 1`,
    [resolved.sourceType, resolved.sourceId]
  );

  if (existingRes.rows.length > 0) {
    const existing = existingRes.rows[0];
    const taskId = Number(existing.id);
    const mergedClients = Array.isArray(existing.assigned_clients) ? [...existing.assigned_clients] : [];
    const hasCustomer = mergedClients.some(
      (c: any) =>
        (resolved.buyerUserId && Number(c?.user_id) === resolved.buyerUserId) ||
        (resolved.customerEmail && String(c?.email || "").toLowerCase() === resolved.customerEmail.toLowerCase())
    );
    if (!hasCustomer) {
      mergedClients.push(assignedClients[0]);
    } else if (resolved.buyerUserId) {
      for (const c of mergedClients) {
        if (
          !c.user_id &&
          resolved.customerEmail &&
          String(c?.email || "").toLowerCase() === resolved.customerEmail.toLowerCase()
        ) {
          c.user_id = resolved.buyerUserId;
          c.id = resolved.buyerUserId;
        }
      }
    }

    await db.query(
      `UPDATE operations_tasks
       SET source_details = $1::jsonb,
           institution_id = COALESCE(institution_id, $2),
           assigned_employee_id = COALESCE(assigned_employee_id, $3),
           assigned_clients = $4::jsonb,
           updated_at = NOW()
       WHERE id = $5`,
      [
        JSON.stringify(resolved.details),
        resolved.institutionId,
        resolved.sellerUserId,
        JSON.stringify(mergedClients),
        taskId,
      ]
    );

    return {
      taskId,
      created: false,
      sourceType: resolved.sourceType,
      sourceId: resolved.sourceId,
      sourceDetails: resolved.details,
    };
  }

  const creatorUserId =
    resolved.buyerUserId ||
    params.actorUser?.id ||
    resolved.sellerUserId ||
    null;

  const assignedEmployees = resolved.sellerUserId
    ? [
        {
          id: resolved.sellerUserId,
          user_id: resolved.sellerUserId,
          name: resolved.sellerName,
          role: "Business Owner",
        },
      ]
    : [];

  const insertRes = await db.query<{ id: number }>(
    `INSERT INTO operations_tasks (
       title, client_name, institution_id, company_name, price, details,
       assigned_employee_id, assigned_employee_name, assigned_employees,
       assigned_clients, status, urgency, created_by, currency,
       source_type, source_id, source_details, created_at, updated_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9::jsonb,
       $10::jsonb, 'pending', 'medium', $11, 'INR',
       $12, $13, $14::jsonb, NOW(), NOW()
     )
     ON CONFLICT (source_type, source_id) WHERE source_type IS NOT NULL AND source_id IS NOT NULL
     DO UPDATE SET
       source_details = EXCLUDED.source_details,
       updated_at = NOW()
     RETURNING id`,
    [
      resolved.taskTitle.slice(0, 240),
      resolved.customerName.slice(0, 240),
      resolved.institutionId,
      resolved.storeName.slice(0, 240),
      resolved.amount,
      resolved.initialChatMessage,
      resolved.sellerUserId,
      resolved.sellerName.slice(0, 240),
      JSON.stringify(assignedEmployees),
      JSON.stringify(assignedClients),
      creatorUserId,
      resolved.sourceType,
      resolved.sourceId,
      JSON.stringify(resolved.details),
    ]
  );

  const taskId = Number(insertRes.rows[0].id);

  // Initialize access settings so assigned buyer + seller participate seamlessly
  await db
    .query(
      `INSERT INTO work_chat_access_settings (task_id, access_mode, share_token, updated_by)
       VALUES ($1, 'assigned_only', $2, $3)
       ON CONFLICT (task_id) DO NOTHING`,
      [taskId, randomBytes(18).toString("hex"), creatorUserId]
    )
    .catch(() => {});

  // Post initial summary message if no messages exist yet
  const existingMsgRes = await db
    .query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM work_chat_messages WHERE task_id = $1`,
      [taskId]
    )
    .catch(() => ({ rows: [{ cnt: 0 }] }));

  if ((existingMsgRes.rows[0]?.cnt || 0) === 0) {
    const senderId =
      resolved.buyerUserId ||
      params.actorUser?.id ||
      resolved.sellerUserId ||
      1;
    const isBuyerSender = resolved.buyerUserId && Number(senderId) === Number(resolved.buyerUserId);
    const senderName = isBuyerSender
      ? resolved.customerName
      : params.actorUser?.full_name || resolved.sellerName;
    const senderRole = isBuyerSender ? "Customer" : "Seller";

    const msg = await insertWorkChatMessage({
      taskId,
      institutionId: resolved.institutionId,
      senderId,
      senderName: senderName.slice(0, 240),
      senderRole,
      message: resolved.initialChatMessage,
    }).catch(() => null);

    if (msg) {
      const recipients = [resolved.sellerUserId, resolved.buyerUserId].filter(
        (id): id is number => Boolean(id && Number(id) > 0 && Number(id) !== Number(senderId))
      );

      emitWorkChatEvent({
        type: "message",
        taskId,
        institutionId: resolved.institutionId,
        participantIds: recipients,
        payload: { message: msg, workTitle: resolved.taskTitle },
        emittedAt: new Date().toISOString(),
      });

      if (recipients.length > 0) {
        await publishRealtimeNotification({
          recipientIds: recipients,
          notification: {
            id: `sales-chat-${resolved.sourceType}-${resolved.sourceId}-${taskId}`,
            type: "work_chat",
            title: `New ${resolved.sourceType} chat: ${resolved.details.reference_code || resolved.details.title}`,
            message: `${senderName}: ${resolved.details.title}`,
            priority: "normal",
          },
        }).catch(() => {});
      }
    }
  }

  return {
    taskId,
    created: true,
    sourceType: resolved.sourceType,
    sourceId: resolved.sourceId,
    sourceDetails: resolved.details,
  };
}

export async function syncSalesWorkChatDetails(
  sourceType: SalesChatSourceType,
  sourceId: string | number
): Promise<void> {
  try {
    await ensureSalesWorkChatColumns();
    const resolved = await resolveSalesRecordForChat(sourceType, sourceId);
    if (!resolved) return;

    await db.query(
      `UPDATE operations_tasks
       SET source_details = $1::jsonb,
           price = $2,
           updated_at = NOW()
       WHERE source_type = $3 AND source_id = $4`,
      [JSON.stringify(resolved.details), resolved.amount, resolved.sourceType, resolved.sourceId]
    );
  } catch (err) {
    console.warn("[syncSalesWorkChatDetails] warning:", err);
  }
}
