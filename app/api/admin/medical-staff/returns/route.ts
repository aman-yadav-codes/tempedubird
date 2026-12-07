import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { ensureMedicalStaffTables, processMedicalReturn } from "@/lib/queries/medical-staff";
import { medicalAuthErrorStatus, resolveMedicalRequestContext } from "../context";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await ensureMedicalStaffTables();
    const { scope, institutionId, businessId } = await resolveMedicalRequestContext(req);
    const res = await db.query(
      `
      SELECT * FROM medical_returns
      WHERE ($1::boolean = TRUE AND $2::int IS NULL)
         OR institution_id = $2
         OR ($3::int IS NOT NULL AND business_id = $3)
      ORDER BY created_at DESC
      LIMIT 100
      `,
      [scope.isPlatformAdmin, institutionId, businessId]
    );
    return NextResponse.json({ success: true, returns: res.rows });
  } catch (err) {
    console.error("[GET /api/admin/medical-staff/returns] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load returns" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}

export async function POST(req: Request) {
  try {
    await ensureMedicalStaffTables();
    const { user, scope } = await resolveMedicalRequestContext(req);
    const body = await req.json();

    const billId = Number(body.bill_id);
    if (!billId || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: "bill_id and return items are required" }, { status: 400 });
    }

    const result = await processMedicalReturn({
      bill_id: billId,
      items: body.items.map((it: { batch_id: number; return_qty: number }) => ({
        batch_id: Number(it.batch_id),
        return_qty: Number(it.return_qty),
      })),
      refund_method: body.refund_method || "Cash",
      reason: body.reason || null,
      processed_by: user.id,
      scope,
    });

    return NextResponse.json({ success: true, returnRecord: result });
  } catch (err) {
    console.error("[POST /api/admin/medical-staff/returns] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process return" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}
