import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { syncSalesWorkChatDetails } from "@/lib/db/sales-work-chat";

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const businessId = searchParams.get("businessId");

    let query = `
      SELECT 
        ci.*,
        bp.name AS business_name
      FROM platform_activities ci
      JOIN business_profiles bp ON bp.id = ci.business_id
      WHERE ci.record_type = 'enquiry' AND bp.user_id = $1
    `;
    const params: any[] = [user.id];

    if (businessId) {
      query += ` AND bp.id = $2`;
      params.push(Number(businessId));
    }
    query += ` ORDER BY ci.id DESC`;

    const res = await db.query(query, params);

    return NextResponse.json({
      success: true,
      enquiries: res.rows,
    });
  } catch (err: unknown) {
    console.error("[GET /api/business/enquiries] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load enquiries" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { id, status } = body;

    if (!id || !status) {
      return NextResponse.json({ error: "Enquiry id and status are required" }, { status: 400 });
    }

    // Verify enquiry belongs to user's business
    const check = await db.query(
      `SELECT ci.id 
       FROM platform_activities ci
       JOIN business_profiles bp ON bp.id = ci.business_id
       WHERE ci.id = $1 AND ci.record_type = 'enquiry' AND bp.user_id = $2 LIMIT 1`,
      [Number(id), user.id]
    );

    if (!check.rows[0]) {
      return NextResponse.json({ error: "Enquiry not found or unauthorized" }, { status: 403 });
    }

    await db.query(`UPDATE platform_activities SET status = $1, updated_at = NOW() WHERE id = $2 AND record_type = 'enquiry'`, [status, Number(id)]);
    try {
      await syncSalesWorkChatDetails("enquiry", `ci_${Number(id)}`);
    } catch {}

    return NextResponse.json({ success: true, message: "Enquiry status updated" });
  } catch (err: unknown) {
    console.error("[PATCH /api/business/enquiries] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update enquiry" },
      { status: 500 }
    );
  }
}

