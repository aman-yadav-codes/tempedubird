import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import {
  createMedicalBill,
  ensureMedicalStaffTables,
  listMedicalBills,
} from "@/lib/queries/medical-staff";
import { medicalAuthErrorStatus, resolveMedicalRequestContext } from "../context";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await ensureMedicalStaffTables();
    const { scope } = await resolveMedicalRequestContext(req);
    const url = new URL(req.url);
    const paymentStatus = url.searchParams.get("payment_status") || "all";
    const search = url.searchParams.get("search") || "";
    const bills = await listMedicalBills(scope, { payment_status: paymentStatus, search });
    return NextResponse.json({ success: true, bills });
  } catch (err) {
    console.error("[GET /api/admin/medical-staff/bills] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch bills" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}

export async function POST(req: Request) {
  try {
    await ensureMedicalStaffTables();
    const { user, institutionId, businessId } = await resolveMedicalRequestContext(req);
    const body = await req.json();

    const bill = await createMedicalBill({
      institution_id: institutionId,
      business_id: businessId,
      created_by: user.id,
      customer_name: String(body.customer_name || "Walk-in Patient"),
      customer_phone: body.customer_phone || null,
      doctor_name: body.doctor_name || null,
      prescription_url: body.prescription_url || null,
      prescription_text: body.prescription_text || null,
      items: Array.isArray(body.items) ? body.items : [],
      discount_percent: Number(body.discount_percent || 0),
      discount_flat: Number(body.discount_flat || 0),
      payment_method: String(body.payment_method || "Cash"),
      paid_amount: body.paid_amount !== undefined && body.paid_amount !== null ? Number(body.paid_amount) : undefined,
      order_status: body.order_status,
      notes: body.notes || null,
    });

    return NextResponse.json({ success: true, bill });
  } catch (err) {
    console.error("[POST /api/admin/medical-staff/bills] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate bill" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    await ensureMedicalStaffTables();
    await resolveMedicalRequestContext(req);
    const body = await req.json();
    const billId = Number(body.bill_id || body.id);
    const addPayment = Math.max(0, Number(body.add_payment || 0));
    const paymentMethod = body.payment_method ? String(body.payment_method) : null;

    if (!billId || addPayment <= 0) {
      return NextResponse.json({ error: "bill_id and positive add_payment are required" }, { status: 400 });
    }

    const existing = await db.query(`SELECT * FROM medical_bills WHERE id = $1 LIMIT 1`, [billId]);
    const bill = existing.rows[0];
    if (!bill) {
      return NextResponse.json({ error: "Bill not found" }, { status: 404 });
    }

    const total = Number(bill.total_amount || 0);
    const nextPaid = Math.min(total, Number((Number(bill.paid_amount || 0) + addPayment).toFixed(2)));
    const nextDue = Math.max(0, Number((total - nextPaid).toFixed(2)));
    const nextPaymentStatus = nextDue <= 0.01 ? "paid" : nextPaid > 0 ? "partial" : "unpaid";
    const nextOrderStatus = nextPaymentStatus === "paid" && bill.order_status === "pending" ? "completed" : bill.order_status;

    const updated = await db.query(
      `
      UPDATE medical_bills
      SET paid_amount = $1,
          due_amount = $2,
          payment_status = $3,
          payment_method = COALESCE($4, payment_method),
          order_status = $5,
          updated_at = NOW()
      WHERE id = $6
      RETURNING *
      `,
      [nextPaid, nextDue, nextPaymentStatus, paymentMethod, nextOrderStatus, billId]
    );

    return NextResponse.json({ success: true, bill: updated.rows[0] });
  } catch (err) {
    console.error("[PATCH /api/admin/medical-staff/bills] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update bill payment" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}
