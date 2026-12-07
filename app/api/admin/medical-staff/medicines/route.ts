import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import {
  addMedicineWithBatch,
  ensureMedicalStaffTables,
  listMedicinesAndBatches,
} from "@/lib/queries/medical-staff";
import { medicalAuthErrorStatus, resolveMedicalRequestContext } from "../context";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await ensureMedicalStaffTables();
    const { scope } = await resolveMedicalRequestContext(req);
    const url = new URL(req.url);
    const search = url.searchParams.get("search") || "";
    const filter = (url.searchParams.get("filter") || "all") as
      | "all"
      | "low_stock"
      | "expired"
      | "expiring_soon"
      | "in_stock";

    const medicines = await listMedicinesAndBatches(scope, { search, filter });
    return NextResponse.json({ success: true, medicines });
  } catch (err) {
    console.error("[GET /api/admin/medical-staff/medicines] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch medicines" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}

export async function POST(req: Request) {
  try {
    await ensureMedicalStaffTables();
    const { user, institutionId, businessId } = await resolveMedicalRequestContext(req);
    const body = await req.json();

    const medicineName = String(body.medicine_name || "").trim();
    const batchNumber = String(body.batch_number || "").trim();
    const expiryDate = String(body.expiry_date || "").trim();

    if (!medicineName) {
      return NextResponse.json({ error: "Medicine name & brand is required" }, { status: 400 });
    }
    if (!batchNumber) {
      return NextResponse.json({ error: "Batch number is required" }, { status: 400 });
    }
    if (!expiryDate) {
      return NextResponse.json({ error: "Expiry date is required" }, { status: 400 });
    }

    // Support YYYY-MM format from month input (normalize to last day of month)
    const normalizedExpiry =
      /^\d{4}-\d{2}$/.test(expiryDate)
        ? (() => {
            const [yr, mo] = expiryDate.split("-").map(Number);
            const lastDay = new Date(yr, mo, 0).getDate();
            return `${yr}-${String(mo).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
          })()
        : expiryDate;

    const normalizedMfg =
      body.mfg_date && /^\d{4}-\d{2}$/.test(String(body.mfg_date))
        ? `${body.mfg_date}-01`
        : body.mfg_date || null;

    const created = await addMedicineWithBatch({
      institution_id: institutionId,
      business_id: businessId,
      created_by: user.id,
      medicine_id: body.medicine_id ? Number(body.medicine_id) : null,
      medicine_name: medicineName,
      generic_name: body.generic_name || null,
      category: body.category || "General",
      manufacturer: body.manufacturer || null,
      batch_number: batchNumber,
      mfg_date: normalizedMfg,
      expiry_date: normalizedExpiry,
      purchase_price: Number(body.purchase_price || 0),
      selling_price: Number(body.selling_price || 0),
      gst_percent: Number(body.gst_percent ?? 12),
      available_qty: Math.max(0, Number(body.available_qty || 0)),
      min_stock_alert: Math.max(0, Number(body.min_stock_alert ?? 10)),
      rack_location: body.rack_location || null,
      barcode: body.barcode || null,
      supplier_name: body.supplier_name || null,
      supplier_phone: body.supplier_phone || null,
      supplier_gst: body.supplier_gst || null,
    });

    return NextResponse.json({ success: true, ...created });
  } catch (err) {
    console.error("[POST /api/admin/medical-staff/medicines] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save medicine batch" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    await ensureMedicalStaffTables();
    await resolveMedicalRequestContext(req);
    const body = await req.json();
    const batchId = Number(body.batch_id || body.id);
    if (!batchId) {
      return NextResponse.json({ error: "batch_id is required" }, { status: 400 });
    }

    const expiryDate = String(body.expiry_date || "").trim();
    const normalizedExpiry =
      expiryDate && /^\d{4}-\d{2}$/.test(expiryDate)
        ? (() => {
            const [yr, mo] = expiryDate.split("-").map(Number);
            const lastDay = new Date(yr, mo, 0).getDate();
            return `${yr}-${String(mo).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
          })()
        : expiryDate || null;

    const normalizedMfg =
      body.mfg_date && /^\d{4}-\d{2}$/.test(String(body.mfg_date))
        ? `${body.mfg_date}-01`
        : body.mfg_date || null;

    const res = await db.query(
      `
      UPDATE medical_medicine_batches
      SET batch_number = COALESCE($1, batch_number),
          mfg_date = COALESCE($2, mfg_date),
          expiry_date = COALESCE($3, expiry_date),
          purchase_price = COALESCE($4, purchase_price),
          selling_price = COALESCE($5, selling_price),
          gst_percent = COALESCE($6, gst_percent),
          available_qty = COALESCE($7, available_qty),
          min_stock_alert = COALESCE($8, min_stock_alert),
          rack_location = COALESCE($9, rack_location),
          barcode = COALESCE($10, barcode),
          supplier_name = COALESCE($11, supplier_name),
          supplier_phone = COALESCE($12, supplier_phone),
          supplier_gst = COALESCE($13, supplier_gst),
          updated_at = NOW()
      WHERE id = $14
      RETURNING *
      `,
      [
        body.batch_number ?? null,
        normalizedMfg,
        normalizedExpiry,
        body.purchase_price !== undefined ? Number(body.purchase_price) : null,
        body.selling_price !== undefined ? Number(body.selling_price) : null,
        body.gst_percent !== undefined ? Number(body.gst_percent) : null,
        body.available_qty !== undefined ? Math.max(0, Number(body.available_qty)) : null,
        body.min_stock_alert !== undefined ? Math.max(0, Number(body.min_stock_alert)) : null,
        body.rack_location ?? null,
        body.barcode ?? null,
        body.supplier_name ?? null,
        body.supplier_phone ?? null,
        body.supplier_gst ?? null,
        batchId,
      ]
    );

    if (res.rows[0] && (body.medicine_name || body.generic_name || body.category || body.manufacturer)) {
      await db.query(
        `
        UPDATE medical_medicines
        SET medicine_name = COALESCE($1, medicine_name),
            generic_name = COALESCE($2, generic_name),
            category = COALESCE($3, category),
            manufacturer = COALESCE($4, manufacturer),
            updated_at = NOW()
        WHERE id = $5
        `,
        [
          body.medicine_name ?? null,
          body.generic_name ?? null,
          body.category ?? null,
          body.manufacturer ?? null,
          res.rows[0].medicine_id,
        ]
      );
    }

    return NextResponse.json({ success: true, batch: res.rows[0] });
  } catch (err) {
    console.error("[PATCH /api/admin/medical-staff/medicines] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update batch" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    await ensureMedicalStaffTables();
    await resolveMedicalRequestContext(req);
    const url = new URL(req.url);
    const batchId = Number(url.searchParams.get("batchId"));
    if (!batchId) {
      return NextResponse.json({ error: "batchId is required" }, { status: 400 });
    }

    await db.query(`UPDATE medical_medicine_batches SET is_active = FALSE, updated_at = NOW() WHERE id = $1`, [
      batchId,
    ]);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[DELETE /api/admin/medical-staff/medicines] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete batch" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}
