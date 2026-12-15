import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { ensurePlatformActivitiesTable } from "@/lib/queries/platform-activities";

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensurePlatformActivitiesTable().catch(() => {});

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
    const offset = (page - 1) * limit;

    const userRow = await db
      .query<{ email: string | null; phone: string | null }>(
        `SELECT email, phone FROM users WHERE id = $1 LIMIT 1`,
        [user.id]
      )
      .catch(() => ({ rows: [] as { email: string | null; phone: string | null }[] }));
    const email = (userRow.rows[0]?.email || user.email || "").trim().toLowerCase();
    const phoneDigits = String(userRow.rows[0]?.phone || (user as any).phone || "").replace(/\D/g, "");
    const phoneLast10 = phoneDigits.length >= 7 ? phoneDigits.slice(-10) : "";

    const params: any[] = [user.id];
    const matchParts: string[] = [`pa.user_id = $1`];
    let p = 2;
    if (email) {
      matchParts.push(`LOWER(TRIM(COALESCE(pa.customer_email, ''))) = $${p++}`);
      params.push(email);
    }
    if (phoneLast10) {
      matchParts.push(
        `(LENGTH(REGEXP_REPLACE(COALESCE(pa.customer_phone, ''), '[^0-9]', '', 'g')) >= 7 AND RIGHT(REGEXP_REPLACE(COALESCE(pa.customer_phone, ''), '[^0-9]', '', 'g'), 10) = $${p++})`
      );
      params.push(phoneLast10);
    }

    const conditions = [`pa.record_type IN ('order', 'booking')`, `(${matchParts.join(" OR ")})`];
    if (search) {
      conditions.push(`(
        LOWER(COALESCE(pa.reference_code, '')) LIKE $${p}
        OR LOWER(COALESCE(pa.title, '')) LIKE $${p}
        OR LOWER(COALESCE(pa.payment_method, '')) LIKE $${p}
      )`);
      params.push(`%${search}%`);
      p++;
    }

    const res = await db.query(
      `SELECT
         pa.id,
         pa.record_type,
         pa.reference_code,
         pa.title,
         pa.amount,
         pa.subtotal_amount,
         pa.discount_amount,
         pa.tax_amount,
         pa.payment_method,
         pa.payment_status,
         pa.status,
         pa.items,
         pa.created_at
       FROM platform_activities pa
       WHERE ${conditions.join(" AND ")}
       ORDER BY pa.created_at DESC, pa.id DESC`,
      params
    );

    const financeRecordsAll = res.rows.map((row: any) => {
      const refCode = String(row.reference_code || `${row.record_type === "booking" ? "BK" : "ORD"}-${row.id}`);
      const itemsArr = Array.isArray(row.items) ? row.items : [];
      const itemsSummary =
        itemsArr.length > 0
          ? itemsArr
              .map((i: any) => `${i.product_name || i.name || "Item"} (${i.quantity || 1})`)
              .join(", ")
          : row.title || `${row.record_type === "booking" ? "Booking" : "Order"} ${refCode}`;

      const rawStatus = String(row.payment_status || "pending").toLowerCase();
      const statusLabel = rawStatus === "paid" ? "Paid" : rawStatus === "cancelled" ? "Cancelled" : "Pending";

      return {
        id: Number(row.id),
        recordType: row.record_type,
        invoiceNumber: `INV-${refCode.replace(/^(ORD|BK|JOB)-/, "")}`,
        orderNumber: refCode,
        date: row.created_at,
        description: itemsSummary,
        amount: Number(row.amount || 0),
        subtotal: Number(row.subtotal_amount || row.amount || 0),
        discount: Number(row.discount_amount || 0),
        tax: Number(row.tax_amount || 0),
        paymentMethod: row.payment_method || "Online",
        status: statusLabel,
        receiptUrl: row.record_type === "booking" ? `/customer/sales/bookings` : `/customer/sales/orders`,
      };
    });

    const total = financeRecordsAll.length;
    const pagedRecords = financeRecordsAll.slice(offset, offset + limit);

    const totalSpent = financeRecordsAll
      .filter((r) => r.status.toLowerCase() === "paid")
      .reduce((sum, r) => sum + r.amount, 0);

    const pendingAmount = financeRecordsAll
      .filter((r) => r.status.toLowerCase() === "pending")
      .reduce((sum, r) => sum + r.amount, 0);

    return NextResponse.json({
      success: true,
      records: pagedRecords,
      pagination: {
        total,
        page,
        pageCount: Math.max(1, Math.ceil(total / limit)),
        limit,
      },
      metrics: {
        totalSpent,
        pendingAmount,
        totalInvoices: total,
        paidInvoices: financeRecordsAll.filter((r) => r.status.toLowerCase() === "paid").length,
      },
    });
  } catch (err: any) {
    if (err?.message === "Unauthorized" || err?.message?.includes("token")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("[Customer Finance API] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to load finance records" },
      { status: 500 }
    );
  }
}
