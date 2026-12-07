import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import {
  ensureMedicalStaffTables,
  getMedicalDashboardStats,
  listMedicalBills,
  listMedicinesAndBatches,
} from "@/lib/queries/medical-staff";
import { medicalAuthErrorStatus, resolveMedicalRequestContext } from "./context";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await ensureMedicalStaffTables();
    const { scope, institutionId, businessId } = await resolveMedicalRequestContext(req);
    const url = new URL(req.url);
    const search = url.searchParams.get("search") || "";
    const stockFilter = (url.searchParams.get("stockFilter") || "all") as
      | "all"
      | "low_stock"
      | "expired"
      | "expiring_soon"
      | "in_stock";
    const billStatus = url.searchParams.get("billStatus") || "all";

    const [stats, medicines, bills, returnsRes] = await Promise.all([
      getMedicalDashboardStats(scope),
      listMedicinesAndBatches(scope, { search, filter: stockFilter }),
      listMedicalBills(scope, { payment_status: billStatus, limit: 100 }),
      db.query(
        `
        SELECT mr.*
        FROM medical_returns mr
        WHERE ($1::boolean = TRUE AND $2::int IS NULL)
           OR mr.institution_id = $2
           OR ($3::int IS NOT NULL AND mr.business_id = $3)
        ORDER BY mr.created_at DESC
        LIMIT 50
        `,
        [scope.isPlatformAdmin, institutionId, businessId]
      ),
    ]);

    return NextResponse.json({
      success: true,
      stats,
      medicines,
      bills,
      returns: returnsRes.rows,
      scope: { institutionId, businessId },
    });
  } catch (err) {
    console.error("[GET /api/admin/medical-staff] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load medical staff workspace" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}
