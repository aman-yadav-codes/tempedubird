import { db } from "@/lib/db/db";

export interface MedicineBatch {
  id: number;
  medicine_id: number;
  institution_id: number | null;
  business_id: number | null;
  batch_number: string;
  mfg_date: string | null;
  expiry_date: string;
  purchase_price: number;
  selling_price: number;
  gst_percent: number;
  available_qty: number;
  min_stock_alert: number;
  rack_location: string | null;
  barcode: string | null;
  supplier_name: string | null;
  supplier_phone: string | null;
  supplier_gst: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MedicineWithBatches {
  id: number;
  institution_id: number | null;
  business_id: number | null;
  medicine_name: string;
  generic_name: string | null;
  category: string | null;
  manufacturer: string | null;
  gst_percent: number;
  min_stock_alert: number;
  rack_location: string | null;
  barcode: string | null;
  supplier_name: string | null;
  supplier_phone: string | null;
  supplier_gst: string | null;
  total_available_qty: number;
  batches: Array<
    MedicineBatch & {
      medicine_name: string;
      generic_name: string | null;
      category: string | null;
      manufacturer: string | null;
      is_expired: boolean;
      is_low_stock: boolean;
      is_expiring_soon: boolean;
    }
  >;
}

export interface MedicalBillItem {
  medicine_id: number;
  batch_id: number;
  medicine_name: string;
  generic_name?: string | null;
  batch_number: string;
  expiry_date: string;
  quantity: number;
  unit_price: number;
  gst_percent: number;
  gst_amount: number;
  line_total: number;
  returned_qty?: number;
}

export interface MedicalBill {
  id: number;
  institution_id: number | null;
  business_id: number | null;
  bill_number: string;
  customer_name: string;
  customer_phone: string | null;
  doctor_name: string | null;
  prescription_url: string | null;
  prescription_text: string | null;
  items: MedicalBillItem[];
  subtotal_amount: number;
  discount_percent: number;
  discount_amount: number;
  gst_amount: number;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
  refunded_amount: number;
  payment_status: "paid" | "unpaid" | "partial" | "refunded";
  payment_method: string;
  order_status: "completed" | "pending" | "returned" | "partial_return";
  notes: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface MedicalReturnRecord {
  id: number;
  institution_id: number | null;
  business_id: number | null;
  bill_id: number;
  bill_number: string;
  items: Array<{
    medicine_id: number;
    batch_id: number;
    medicine_name: string;
    batch_number: string;
    return_qty: number;
    refund_amount: number;
  }>;
  total_refund_amount: number;
  refund_method: string;
  reason: string | null;
  processed_by: number | null;
  created_at: string;
}

export interface MedicalDashboardStats {
  dispensed_today_units: number;
  dispensed_today_bills: number;
  low_stock_count: number;
  expired_count: number;
  expiring_soon_count: number;
  pending_orders_count: number;
  today_sales_total: number;
  today_collected_total: number;
  total_medicines: number;
  total_batches: number;
}

let medicalTablesEnsured = false;

export async function ensureMedicalStaffTables() {
  if (medicalTablesEnsured) return;

  await db.query(`
    CREATE TABLE IF NOT EXISTS medical_medicines (
      id BIGSERIAL PRIMARY KEY,
      institution_id INTEGER,
      business_id INTEGER,
      medicine_name VARCHAR(255) NOT NULL,
      generic_name VARCHAR(255),
      category VARCHAR(120) DEFAULT 'General',
      manufacturer VARCHAR(255),
      gst_percent NUMERIC(5, 2) NOT NULL DEFAULT 12,
      min_stock_alert INTEGER NOT NULL DEFAULT 10,
      rack_location VARCHAR(120),
      barcode VARCHAR(150),
      supplier_name VARCHAR(255),
      supplier_phone VARCHAR(60),
      supplier_gst VARCHAR(60),
      created_by INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS medical_medicine_batches (
      id BIGSERIAL PRIMARY KEY,
      medicine_id BIGINT NOT NULL REFERENCES medical_medicines(id) ON DELETE CASCADE,
      institution_id INTEGER,
      business_id INTEGER,
      batch_number VARCHAR(120) NOT NULL,
      mfg_date DATE,
      expiry_date DATE NOT NULL,
      purchase_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
      selling_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
      gst_percent NUMERIC(5, 2) NOT NULL DEFAULT 12,
      available_qty INTEGER NOT NULL DEFAULT 0,
      min_stock_alert INTEGER NOT NULL DEFAULT 10,
      rack_location VARCHAR(120),
      barcode VARCHAR(150),
      supplier_name VARCHAR(255),
      supplier_phone VARCHAR(60),
      supplier_gst VARCHAR(60),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_by INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS medical_bills (
      id BIGSERIAL PRIMARY KEY,
      institution_id INTEGER,
      business_id INTEGER,
      bill_number VARCHAR(80) UNIQUE NOT NULL,
      customer_name VARCHAR(255) NOT NULL DEFAULT 'Walk-in Patient',
      customer_phone VARCHAR(60),
      doctor_name VARCHAR(255),
      prescription_url TEXT,
      prescription_text TEXT,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      subtotal_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
      discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
      discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
      gst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
      total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
      paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
      due_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
      refunded_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
      payment_status VARCHAR(30) NOT NULL DEFAULT 'paid',
      payment_method VARCHAR(60) NOT NULL DEFAULT 'Cash',
      order_status VARCHAR(30) NOT NULL DEFAULT 'completed',
      notes TEXT,
      created_by INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS medical_returns (
      id BIGSERIAL PRIMARY KEY,
      institution_id INTEGER,
      business_id INTEGER,
      bill_id BIGINT NOT NULL REFERENCES medical_bills(id) ON DELETE CASCADE,
      bill_number VARCHAR(80) NOT NULL,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      total_refund_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
      refund_method VARCHAR(60) NOT NULL DEFAULT 'Cash',
      reason TEXT,
      processed_by INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_med_medicines_inst ON medical_medicines(institution_id);
    CREATE INDEX IF NOT EXISTS idx_med_medicines_name ON medical_medicines(medicine_name);
    CREATE INDEX IF NOT EXISTS idx_med_medicines_barcode ON medical_medicines(barcode);
    CREATE INDEX IF NOT EXISTS idx_med_batches_med ON medical_medicine_batches(medicine_id);
    CREATE INDEX IF NOT EXISTS idx_med_batches_inst ON medical_medicine_batches(institution_id);
    CREATE INDEX IF NOT EXISTS idx_med_batches_expiry ON medical_medicine_batches(expiry_date);
    CREATE INDEX IF NOT EXISTS idx_med_batches_barcode ON medical_medicine_batches(barcode);
    CREATE INDEX IF NOT EXISTS idx_med_bills_inst ON medical_bills(institution_id);
    CREATE INDEX IF NOT EXISTS idx_med_bills_created ON medical_bills(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_med_bills_status ON medical_bills(payment_status, order_status);
  `);

  medicalTablesEnsured = true;
}

export interface MedicalScopeFilter {
  isPlatformAdmin: boolean;
  institutionId: number | null;
  businessIds: number[];
}

function buildScopeClause(alias: string, scope: MedicalScopeFilter, startParamIndex = 1): {
  clause: string;
  params: unknown[];
} {
  if (scope.isPlatformAdmin && !scope.institutionId && scope.businessIds.length === 0) {
    return { clause: "TRUE", params: [] };
  }
  const instIds = new Set<number>();
  if (scope.institutionId) instIds.add(scope.institutionId);
  const bizIds = new Set<number>(scope.businessIds);

  const parts: string[] = [];
  const params: unknown[] = [];
  let idx = startParamIndex;

  if (instIds.size > 0 && bizIds.size > 0) {
    params.push(Array.from(instIds), Array.from(bizIds));
    parts.push(`(${alias}.institution_id = ANY($${idx}::int[]) OR ${alias}.business_id = ANY($${idx + 1}::int[]))`);
  } else if (instIds.size > 0) {
    params.push(Array.from(instIds));
    parts.push(`(${alias}.institution_id = ANY($${idx}::int[]) OR ${alias}.business_id = ANY($${idx}::int[]))`);
  } else if (bizIds.size > 0) {
    params.push(Array.from(bizIds));
    parts.push(`(${alias}.business_id = ANY($${idx}::int[]) OR ${alias}.institution_id = ANY($${idx}::int[]))`);
  } else {
    parts.push("FALSE");
  }

  return { clause: parts.join(" AND "), params };
}

export async function getMedicalDashboardStats(scope: MedicalScopeFilter): Promise<MedicalDashboardStats> {
  await ensureMedicalStaffTables();
  const batchScope = buildScopeClause("b", scope, 1);
  const billScope = buildScopeClause("mb", scope, 1);

  const [batchRes, billRes, medCountRes] = await Promise.all([
    db.query<{
      low_stock_count: number;
      expired_count: number;
      expiring_soon_count: number;
      total_batches: number;
    }>(
      `
      SELECT
        COUNT(*) FILTER (
          WHERE b.is_active = TRUE
            AND b.expiry_date >= CURRENT_DATE
            AND b.available_qty <= b.min_stock_alert
        )::int AS low_stock_count,
        COUNT(*) FILTER (
          WHERE b.is_active = TRUE
            AND b.expiry_date < CURRENT_DATE
            AND b.available_qty > 0
        )::int AS expired_count,
        COUNT(*) FILTER (
          WHERE b.is_active = TRUE
            AND b.expiry_date >= CURRENT_DATE
            AND b.expiry_date <= (CURRENT_DATE + INTERVAL '30 days')
            AND b.available_qty > 0
        )::int AS expiring_soon_count,
        COUNT(*) FILTER (WHERE b.is_active = TRUE)::int AS total_batches
      FROM medical_medicine_batches b
      WHERE ${batchScope.clause}
      `,
      batchScope.params
    ),
    db.query<{
      dispensed_today_units: number;
      dispensed_today_bills: number;
      pending_orders_count: number;
      today_sales_total: string;
      today_collected_total: string;
    }>(
      `
      SELECT
        COALESCE(SUM(
          CASE
            WHEN mb.created_at::date = CURRENT_DATE AND mb.order_status != 'returned'
            THEN COALESCE((
              SELECT SUM(GREATEST(0, COALESCE((it->>'quantity')::int, 0) - COALESCE((it->>'returned_qty')::int, 0)))
              FROM jsonb_array_elements(mb.items) AS it
            ), 0)
            ELSE 0
          END
        ), 0)::int AS dispensed_today_units,
        COUNT(*) FILTER (WHERE mb.created_at::date = CURRENT_DATE AND mb.order_status != 'returned')::int AS dispensed_today_bills,
        COUNT(*) FILTER (WHERE mb.payment_status IN ('unpaid', 'partial') OR mb.order_status = 'pending')::int AS pending_orders_count,
        COALESCE(SUM(CASE WHEN mb.created_at::date = CURRENT_DATE AND mb.order_status != 'returned' THEN GREATEST(0, mb.total_amount - mb.refunded_amount) ELSE 0 END), 0)::numeric(12,2) AS today_sales_total,
        COALESCE(SUM(CASE WHEN mb.created_at::date = CURRENT_DATE THEN GREATEST(0, mb.paid_amount - mb.refunded_amount) ELSE 0 END), 0)::numeric(12,2) AS today_collected_total
      FROM medical_bills mb
      WHERE ${billScope.clause}
      `,
      billScope.params
    ),
    db.query<{ total_medicines: number }>(
      `
      SELECT COUNT(*)::int AS total_medicines
      FROM medical_medicines m
      WHERE ${buildScopeClause("m", scope, 1).clause}
      `,
      buildScopeClause("m", scope, 1).params
    ),
  ]);

  const b = batchRes.rows[0];
  const bl = billRes.rows[0];

  return {
    dispensed_today_units: Number(bl?.dispensed_today_units || 0),
    dispensed_today_bills: Number(bl?.dispensed_today_bills || 0),
    low_stock_count: Number(b?.low_stock_count || 0),
    expired_count: Number(b?.expired_count || 0),
    expiring_soon_count: Number(b?.expiring_soon_count || 0),
    pending_orders_count: Number(bl?.pending_orders_count || 0),
    today_sales_total: Number(bl?.today_sales_total || 0),
    today_collected_total: Number(bl?.today_collected_total || 0),
    total_medicines: Number(medCountRes.rows[0]?.total_medicines || 0),
    total_batches: Number(b?.total_batches || 0),
  };
}

export async function listMedicinesAndBatches(
  scope: MedicalScopeFilter,
  options?: { search?: string; filter?: "all" | "low_stock" | "expired" | "expiring_soon" | "in_stock" }
): Promise<MedicineWithBatches[]> {
  await ensureMedicalStaffTables();
  const baseScope = buildScopeClause("m", scope, 1);
  const params: unknown[] = [...baseScope.params];
  const whereParts = [baseScope.clause];

  const search = options?.search?.trim();
  if (search) {
    params.push(`%${search}%`);
    const pIdx = params.length;
    whereParts.push(`(
      m.medicine_name ILIKE $${pIdx}
      OR COALESCE(m.generic_name, '') ILIKE $${pIdx}
      OR COALESCE(m.category, '') ILIKE $${pIdx}
      OR COALESCE(m.manufacturer, '') ILIKE $${pIdx}
      OR COALESCE(m.barcode, '') ILIKE $${pIdx}
      OR EXISTS (
        SELECT 1 FROM medical_medicine_batches bx
        WHERE bx.medicine_id = m.id
          AND (bx.batch_number ILIKE $${pIdx} OR COALESCE(bx.barcode, '') ILIKE $${pIdx})
      )
    )`);
  }

  const medRes = await db.query(
    `
    SELECT m.*
    FROM medical_medicines m
    WHERE ${whereParts.join(" AND ")}
    ORDER BY m.medicine_name ASC, m.id DESC
    `,
    params
  );

  if (medRes.rows.length === 0) return [];

  const medIds = medRes.rows.map((r) => Number(r.id));
  const batchWhere: string[] = [`b.medicine_id = ANY($1::bigint[])`, `b.is_active = TRUE`];

  if (options?.filter === "low_stock") {
    batchWhere.push(`b.expiry_date >= CURRENT_DATE AND b.available_qty <= b.min_stock_alert`);
  } else if (options?.filter === "expired") {
    batchWhere.push(`b.expiry_date < CURRENT_DATE AND b.available_qty > 0`);
  } else if (options?.filter === "expiring_soon") {
    batchWhere.push(`b.expiry_date >= CURRENT_DATE AND b.expiry_date <= (CURRENT_DATE + INTERVAL '30 days') AND b.available_qty > 0`);
  } else if (options?.filter === "in_stock") {
    batchWhere.push(`b.expiry_date >= CURRENT_DATE AND b.available_qty > 0`);
  }

  const batchRes = await db.query(
    `
    SELECT
      b.*,
      (b.expiry_date < CURRENT_DATE) AS is_expired,
      (b.available_qty <= b.min_stock_alert) AS is_low_stock,
      (b.expiry_date >= CURRENT_DATE AND b.expiry_date <= (CURRENT_DATE + INTERVAL '30 days')) AS is_expiring_soon
    FROM medical_medicine_batches b
    WHERE ${batchWhere.join(" AND ")}
    ORDER BY b.expiry_date ASC, b.id ASC
    `,
    [medIds]
  );

  const batchesByMed = new Map<number, MedicineWithBatches["batches"]>();
  const medById = new Map<number, any>();
  for (const m of medRes.rows) {
    medById.set(Number(m.id), m);
  }

  for (const b of batchRes.rows) {
    const mid = Number(b.medicine_id);
    const parent = medById.get(mid);
    const arr = batchesByMed.get(mid) || [];
    arr.push({
      ...b,
      id: Number(b.id),
      medicine_id: mid,
      purchase_price: Number(b.purchase_price || 0),
      selling_price: Number(b.selling_price || 0),
      gst_percent: Number(b.gst_percent || 0),
      available_qty: Number(b.available_qty || 0),
      min_stock_alert: Number(b.min_stock_alert || 10),
      expiry_date: b.expiry_date ? new Date(b.expiry_date).toISOString().slice(0, 10) : "",
      mfg_date: b.mfg_date ? new Date(b.mfg_date).toISOString().slice(0, 10) : null,
      medicine_name: parent?.medicine_name || "",
      generic_name: parent?.generic_name || null,
      category: parent?.category || null,
      manufacturer: parent?.manufacturer || null,
      is_expired: Boolean(b.is_expired),
      is_low_stock: Boolean(b.is_low_stock),
      is_expiring_soon: Boolean(b.is_expiring_soon),
    });
    batchesByMed.set(mid, arr);
  }

  const result: MedicineWithBatches[] = [];
  for (const m of medRes.rows) {
    const mid = Number(m.id);
    const batches = batchesByMed.get(mid) || [];
    if (options?.filter && options.filter !== "all" && batches.length === 0) {
      continue;
    }
    const totalAvailableQty = batches
      .filter((b) => !b.is_expired)
      .reduce((sum, b) => sum + Number(b.available_qty || 0), 0);

    result.push({
      id: mid,
      institution_id: m.institution_id ? Number(m.institution_id) : null,
      business_id: m.business_id ? Number(m.business_id) : null,
      medicine_name: m.medicine_name,
      generic_name: m.generic_name,
      category: m.category,
      manufacturer: m.manufacturer,
      gst_percent: Number(m.gst_percent || 0),
      min_stock_alert: Number(m.min_stock_alert || 10),
      rack_location: m.rack_location,
      barcode: m.barcode,
      supplier_name: m.supplier_name,
      supplier_phone: m.supplier_phone,
      supplier_gst: m.supplier_gst,
      total_available_qty: totalAvailableQty,
      batches,
    });
  }

  return result;
}

export async function addMedicineWithBatch(input: {
  institution_id: number | null;
  business_id: number | null;
  created_by: number | null;
  medicine_id?: number | null;
  medicine_name: string;
  generic_name?: string | null;
  category?: string | null;
  manufacturer?: string | null;
  batch_number: string;
  mfg_date?: string | null;
  expiry_date: string;
  purchase_price: number;
  selling_price: number;
  gst_percent: number;
  available_qty: number;
  min_stock_alert: number;
  rack_location?: string | null;
  barcode?: string | null;
  supplier_name?: string | null;
  supplier_phone?: string | null;
  supplier_gst?: string | null;
}) {
  await ensureMedicalStaffTables();
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    let medicineId = input.medicine_id ? Number(input.medicine_id) : null;

    if (!medicineId) {
      // Check if an identical medicine already exists in this store
      const existingMed = await client.query<{ id: number }>(
        `
        SELECT id FROM medical_medicines
        WHERE LOWER(TRIM(medicine_name)) = LOWER(TRIM($1))
          AND (institution_id = $2 OR ($2 IS NULL AND institution_id IS NULL))
        LIMIT 1
        `,
        [input.medicine_name, input.institution_id]
      );

      if (existingMed.rows[0]) {
        medicineId = Number(existingMed.rows[0].id);
        await client.query(
          `
          UPDATE medical_medicines
          SET generic_name = COALESCE($1, generic_name),
              category = COALESCE($2, category),
              manufacturer = COALESCE($3, manufacturer),
              gst_percent = $4,
              min_stock_alert = $5,
              rack_location = COALESCE($6, rack_location),
              barcode = COALESCE($7, barcode),
              supplier_name = COALESCE($8, supplier_name),
              supplier_phone = COALESCE($9, supplier_phone),
              supplier_gst = COALESCE($10, supplier_gst),
              updated_at = NOW()
          WHERE id = $11
          `,
          [
            input.generic_name || null,
            input.category || null,
            input.manufacturer || null,
            Number(input.gst_percent || 0),
            Number(input.min_stock_alert || 10),
            input.rack_location || null,
            input.barcode || null,
            input.supplier_name || null,
            input.supplier_phone || null,
            input.supplier_gst || null,
            medicineId,
          ]
        );
      } else {
        const medInsert = await client.query<{ id: number }>(
          `
          INSERT INTO medical_medicines (
            institution_id, business_id, medicine_name, generic_name, category, manufacturer,
            gst_percent, min_stock_alert, rack_location, barcode, supplier_name, supplier_phone, supplier_gst, created_by
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
          RETURNING id
          `,
          [
            input.institution_id,
            input.business_id,
            input.medicine_name.trim(),
            input.generic_name?.trim() || null,
            input.category?.trim() || "General",
            input.manufacturer?.trim() || null,
            Number(input.gst_percent || 0),
            Number(input.min_stock_alert || 10),
            input.rack_location?.trim() || null,
            input.barcode?.trim() || null,
            input.supplier_name?.trim() || null,
            input.supplier_phone?.trim() || null,
            input.supplier_gst?.trim() || null,
            input.created_by,
          ]
        );
        medicineId = Number(medInsert.rows[0].id);
      }
    }

    // Check if the same batch_number already exists for this medicine -> update qty or insert new batch
    const existingBatch = await client.query<{ id: number }>(
      `
      SELECT id FROM medical_medicine_batches
      WHERE medicine_id = $1 AND LOWER(TRIM(batch_number)) = LOWER(TRIM($2)) AND is_active = TRUE
      LIMIT 1
      `,
      [medicineId, input.batch_number]
    );

    let batchRow: any;
    if (existingBatch.rows[0]) {
      const upd = await client.query(
        `
        UPDATE medical_medicine_batches
        SET mfg_date = COALESCE($1, mfg_date),
            expiry_date = $2,
            purchase_price = $3,
            selling_price = $4,
            gst_percent = $5,
            available_qty = available_qty + $6,
            min_stock_alert = $7,
            rack_location = COALESCE($8, rack_location),
            barcode = COALESCE($9, barcode),
            supplier_name = COALESCE($10, supplier_name),
            supplier_phone = COALESCE($11, supplier_phone),
            supplier_gst = COALESCE($12, supplier_gst),
            updated_at = NOW()
        WHERE id = $13
        RETURNING *
        `,
        [
          input.mfg_date || null,
          input.expiry_date,
          Number(input.purchase_price || 0),
          Number(input.selling_price || 0),
          Number(input.gst_percent || 0),
          Number(input.available_qty || 0),
          Number(input.min_stock_alert || 10),
          input.rack_location || null,
          input.barcode || null,
          input.supplier_name || null,
          input.supplier_phone || null,
          input.supplier_gst || null,
          existingBatch.rows[0].id,
        ]
      );
      batchRow = upd.rows[0];
    } else {
      const ins = await client.query(
        `
        INSERT INTO medical_medicine_batches (
          medicine_id, institution_id, business_id, batch_number, mfg_date, expiry_date,
          purchase_price, selling_price, gst_percent, available_qty, min_stock_alert,
          rack_location, barcode, supplier_name, supplier_phone, supplier_gst, created_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
        RETURNING *
        `,
        [
          medicineId,
          input.institution_id,
          input.business_id,
          input.batch_number.trim(),
          input.mfg_date || null,
          input.expiry_date,
          Number(input.purchase_price || 0),
          Number(input.selling_price || 0),
          Number(input.gst_percent || 0),
          Number(input.available_qty || 0),
          Number(input.min_stock_alert || 10),
          input.rack_location?.trim() || null,
          input.barcode?.trim() || null,
          input.supplier_name?.trim() || null,
          input.supplier_phone?.trim() || null,
          input.supplier_gst?.trim() || null,
          input.created_by,
        ]
      );
      batchRow = ins.rows[0];
    }

    await client.query("COMMIT");
    return { medicine_id: medicineId, batch: batchRow };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listMedicalBills(
  scope: MedicalScopeFilter,
  options?: { payment_status?: string; search?: string; limit?: number }
): Promise<MedicalBill[]> {
  await ensureMedicalStaffTables();
  const baseScope = buildScopeClause("mb", scope, 1);
  const params: unknown[] = [...baseScope.params];
  const whereParts = [baseScope.clause];

  if (options?.payment_status && options.payment_status !== "all") {
    if (options.payment_status === "pending") {
      whereParts.push(`(mb.payment_status IN ('unpaid', 'partial') OR mb.order_status = 'pending')`);
    } else if (options.payment_status === "returned") {
      whereParts.push(`mb.order_status IN ('returned', 'partial_return')`);
    } else {
      params.push(options.payment_status);
      whereParts.push(`mb.payment_status = $${params.length}`);
    }
  }

  const search = options?.search?.trim();
  if (search) {
    params.push(`%${search}%`);
    const pIdx = params.length;
    whereParts.push(`(
      mb.bill_number ILIKE $${pIdx}
      OR mb.customer_name ILIKE $${pIdx}
      OR COALESCE(mb.customer_phone, '') ILIKE $${pIdx}
      OR COALESCE(mb.doctor_name, '') ILIKE $${pIdx}
    )`);
  }

  const limit = Math.min(200, Math.max(10, Number(options?.limit || 100)));
  params.push(limit);

  const res = await db.query(
    `
    SELECT mb.*
    FROM medical_bills mb
    WHERE ${whereParts.join(" AND ")}
    ORDER BY mb.created_at DESC, mb.id DESC
    LIMIT $${params.length}
    `,
    params
  );

  return res.rows.map((r) => ({
    ...r,
    id: Number(r.id),
    items: Array.isArray(r.items) ? r.items : [],
    subtotal_amount: Number(r.subtotal_amount || 0),
    discount_percent: Number(r.discount_percent || 0),
    discount_amount: Number(r.discount_amount || 0),
    gst_amount: Number(r.gst_amount || 0),
    total_amount: Number(r.total_amount || 0),
    paid_amount: Number(r.paid_amount || 0),
    due_amount: Number(r.due_amount || 0),
    refunded_amount: Number(r.refunded_amount || 0),
  }));
}

export async function createMedicalBill(input: {
  institution_id: number | null;
  business_id: number | null;
  created_by: number | null;
  customer_name: string;
  customer_phone?: string | null;
  doctor_name?: string | null;
  prescription_url?: string | null;
  prescription_text?: string | null;
  items: Array<{ batch_id: number; quantity: number }>;
  discount_percent?: number;
  discount_flat?: number;
  payment_method?: string;
  paid_amount?: number;
  order_status?: "completed" | "pending";
  notes?: string | null;
}) {
  await ensureMedicalStaffTables();
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error("Add at least one medicine batch to generate a bill");
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");

    const resolvedItems: MedicalBillItem[] = [];
    let rawSubtotal = 0;
    let rawGst = 0;

    for (const reqItem of input.items) {
      const qty = Math.max(1, Number(reqItem.quantity || 1));
      const batchRes = await client.query(
        `
        SELECT
          b.*,
          m.medicine_name,
          m.generic_name,
          (b.expiry_date < CURRENT_DATE) AS is_expired
        FROM medical_medicine_batches b
        JOIN medical_medicines m ON m.id = b.medicine_id
        WHERE b.id = $1 AND b.is_active = TRUE
        FOR UPDATE
        `,
        [Number(reqItem.batch_id)]
      );

      const batch = batchRes.rows[0];
      if (!batch) {
        throw new Error(`Batch #${reqItem.batch_id} not found`);
      }
      if (batch.is_expired) {
        throw new Error(`Batch ${batch.batch_number} (${batch.medicine_name}) is expired and cannot be billed`);
      }
      if (Number(batch.available_qty) < qty) {
        throw new Error(
          `Insufficient stock for ${batch.medicine_name} (Batch ${batch.batch_number}). Available: ${batch.available_qty}, Requested: ${qty}`
        );
      }

      const unitPrice = Number(batch.selling_price || 0);
      const gstPercent = Number(batch.gst_percent || 0);
      const baseLine = Number((unitPrice * qty).toFixed(2));
      const gstLine = Number(((baseLine * gstPercent) / 100).toFixed(2));
      const lineTotal = Number((baseLine + gstLine).toFixed(2));

      rawSubtotal += baseLine;
      rawGst += gstLine;

      resolvedItems.push({
        medicine_id: Number(batch.medicine_id),
        batch_id: Number(batch.id),
        medicine_name: batch.medicine_name,
        generic_name: batch.generic_name,
        batch_number: batch.batch_number,
        expiry_date: batch.expiry_date ? new Date(batch.expiry_date).toISOString().slice(0, 10) : "",
        quantity: qty,
        unit_price: unitPrice,
        gst_percent: gstPercent,
        gst_amount: gstLine,
        line_total: lineTotal,
        returned_qty: 0,
      });

      await client.query(
        `
        UPDATE medical_medicine_batches
        SET available_qty = available_qty - $1,
            updated_at = NOW()
        WHERE id = $2
        `,
        [qty, batch.id]
      );
    }

    const subtotal = Number(rawSubtotal.toFixed(2));
    const discountPct = Math.min(100, Math.max(0, Number(input.discount_percent || 0)));
    const discountFromPct = Number(((subtotal * discountPct) / 100).toFixed(2));
    const discountFlat = Math.max(0, Number(input.discount_flat || 0));
    const discountAmount = Math.min(subtotal, Number((discountFromPct + discountFlat).toFixed(2)));
    const discountedRatio = subtotal > 0 ? (subtotal - discountAmount) / subtotal : 1;
    const gstAmount = Number((rawGst * discountedRatio).toFixed(2));
    const totalAmount = Number((subtotal - discountAmount + gstAmount).toFixed(2));

    const requestedPaid =
      input.paid_amount === undefined || input.paid_amount === null
        ? totalAmount
        : Math.max(0, Math.min(totalAmount, Number(input.paid_amount)));
    const dueAmount = Number((totalAmount - requestedPaid).toFixed(2));

    let paymentStatus: "paid" | "unpaid" | "partial" = "paid";
    if (requestedPaid <= 0 && totalAmount > 0) {
      paymentStatus = "unpaid";
    } else if (dueAmount > 0.01) {
      paymentStatus = "partial";
    }

    const orderStatus = input.order_status || (paymentStatus === "unpaid" ? "pending" : "completed");
    const billNumber = `MED-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;

    const billRes = await client.query(
      `
      INSERT INTO medical_bills (
        institution_id, business_id, bill_number, customer_name, customer_phone, doctor_name,
        prescription_url, prescription_text, items,
        subtotal_amount, discount_percent, discount_amount, gst_amount, total_amount,
        paid_amount, due_amount, payment_status, payment_method, order_status, notes, created_by
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,
        $10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21
      )
      RETURNING *
      `,
      [
        input.institution_id,
        input.business_id,
        billNumber,
        input.customer_name?.trim() || "Walk-in Patient",
        input.customer_phone?.trim() || null,
        input.doctor_name?.trim() || null,
        input.prescription_url || null,
        input.prescription_text || null,
        JSON.stringify(resolvedItems),
        subtotal,
        discountPct,
        discountAmount,
        gstAmount,
        totalAmount,
        requestedPaid,
        dueAmount,
        paymentStatus,
        input.payment_method || "Cash",
        orderStatus,
        input.notes || null,
        input.created_by,
      ]
    );

    await client.query("COMMIT");
    return billRes.rows[0];
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function processMedicalReturn(input: {
  bill_id: number;
  items: Array<{ batch_id: number; return_qty: number }>;
  refund_method?: string;
  reason?: string | null;
  processed_by: number | null;
  scope: MedicalScopeFilter;
}) {
  await ensureMedicalStaffTables();
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const scopeWhere = buildScopeClause("mb", input.scope, 2);
    const billRes = await client.query(
      `SELECT mb.* FROM medical_bills mb WHERE mb.id = $1 AND ${scopeWhere.clause} FOR UPDATE`,
      [input.bill_id, ...scopeWhere.params]
    );

    const bill = billRes.rows[0];
    if (!bill) throw new Error("Bill not found or unauthorized");

    const existingItems: MedicalBillItem[] = Array.isArray(bill.items) ? bill.items : [];
    const returnMap = new Map<number, number>();
    for (const ri of input.items) {
      if (Number(ri.return_qty) > 0) {
        returnMap.set(Number(ri.batch_id), Number(ri.return_qty));
      }
    }

    if (returnMap.size === 0) {
      throw new Error("Select at least one medicine quantity to return");
    }

    let totalRefund = 0;
    const returnDetails: MedicalReturnRecord["items"] = [];
    const updatedBillItems = existingItems.map((item) => {
      const reqRetQty = returnMap.get(Number(item.batch_id)) || 0;
      if (reqRetQty <= 0) return item;

      const prevRet = Number(item.returned_qty || 0);
      const maxReturnable = Math.max(0, Number(item.quantity) - prevRet);
      const actualRet = Math.min(maxReturnable, reqRetQty);
      if (actualRet <= 0) return item;

      const perUnitWithGst = Number(item.quantity) > 0 ? Number(item.line_total) / Number(item.quantity) : Number(item.unit_price);
      const refundForLine = Number((perUnitWithGst * actualRet).toFixed(2));
      totalRefund += refundForLine;

      returnDetails.push({
        medicine_id: Number(item.medicine_id),
        batch_id: Number(item.batch_id),
        medicine_name: item.medicine_name,
        batch_number: item.batch_number,
        return_qty: actualRet,
        refund_amount: refundForLine,
      });

      return {
        ...item,
        returned_qty: prevRet + actualRet,
      };
    });

    if (returnDetails.length === 0) {
      throw new Error("No returnable quantity remaining for the selected items");
    }

    // Restore stock back to each exact batch_id
    for (const det of returnDetails) {
      await client.query(
        `
        UPDATE medical_medicine_batches
        SET available_qty = available_qty + $1,
            updated_at = NOW()
        WHERE id = $2
        `,
        [det.return_qty, det.batch_id]
      );
    }

    const totalRefundFixed = Number(totalRefund.toFixed(2));
    const newRefundedAmount = Number((Number(bill.refunded_amount || 0) + totalRefundFixed).toFixed(2));
    const allReturned = updatedBillItems.every((it) => Number(it.returned_qty || 0) >= Number(it.quantity));
    const newOrderStatus = allReturned ? "returned" : "partial_return";
    const newPaymentStatus = allReturned && Number(bill.paid_amount) > 0 ? "refunded" : bill.payment_status;

    await client.query(
      `
      UPDATE medical_bills
      SET items = $1::jsonb,
          refunded_amount = $2,
          order_status = $3,
          payment_status = $4,
          updated_at = NOW()
      WHERE id = $5
      `,
      [JSON.stringify(updatedBillItems), newRefundedAmount, newOrderStatus, newPaymentStatus, bill.id]
    );

    const retRes = await client.query(
      `
      INSERT INTO medical_returns (
        institution_id, business_id, bill_id, bill_number, items, total_refund_amount, refund_method, reason, processed_by
      ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9)
      RETURNING *
      `,
      [
        bill.institution_id,
        bill.business_id,
        bill.id,
        bill.bill_number,
        JSON.stringify(returnDetails),
        totalRefundFixed,
        input.refund_method || "Cash",
        input.reason || null,
        input.processed_by,
      ]
    );

    await client.query("COMMIT");
    return retRes.rows[0];
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
