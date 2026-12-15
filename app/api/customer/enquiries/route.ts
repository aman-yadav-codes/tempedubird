import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser, getAuthUser } from "@/lib/auth/auth";
import { isPlatformAdminRestrictedUser } from "@/lib/auth/store-ownership";
import { resolveEnquiryTargetScope } from "@/lib/tenancy/resolve-enquiry-scope";
import { ensurePlatformActivitiesTable } from "@/lib/queries/platform-activities";
import { ensureOrCreateSalesWorkChat } from "@/lib/db/sales-work-chat";

export async function GET(req: NextRequest) {
  try {
    await ensurePlatformActivitiesTable();
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ success: true, data: [] });
    }

    const res = await db.query(
      `SELECT
         i.id,
         i.customer_name,
         i.customer_email,
         i.customer_phone,
         i.message,
         i.status,
         i.scheduled_date AS preferred_date,
         i.scheduled_time AS preferred_time,
         i.created_at,
         bp.name AS business_name,
         bp.phone AS business_phone,
         bp.city AS business_city,
         pp.name AS professional_name,
         pp.phone AS professional_phone,
         pp.city AS professional_city
       FROM platform_activities i
       LEFT JOIN business_profiles bp ON bp.id = i.business_id
       LEFT JOIN professional_profiles pp ON pp.id = i.professional_id
       WHERE i.record_type = 'enquiry' AND i.user_id = $1
       ORDER BY i.id DESC`,
      [user.id]
    );

    return NextResponse.json({ success: true, data: res.rows });
  } catch (err: unknown) {
    console.error("[enquiries GET] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load enquiries" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensurePlatformActivitiesTable();
    const user = await getAuthUser(req);
    if (isPlatformAdminRestrictedUser(user)) {
      return NextResponse.json(
        { error: "Platform Admin Restriction: Platform Admin accounts cannot send enquiries." },
        { status: 403 }
      );
    }
    const body = await req.json();

    const productId = body.productId ? Number(body.productId) : null;
    const serviceId = body.serviceId ? Number(body.serviceId) : null;
    const customerName =
      String(body.customerName || body.name || body.full_name || user?.full_name || "Customer").trim();
    const customerEmail =
      String(body.customerEmail || body.email || user?.email || "").trim() || null;
    const customerPhone =
      String(body.customerPhone || body.phone || user?.phone || "").trim() || null;
    const rawMessage = String(body.message || body.notes || "").trim();
    const message =
      rawMessage ||
      (body.itemTitle ? `Enquiry regarding ${String(body.itemTitle).trim()}` : "");
    const preferredDate = body.preferredDate || null;
    const preferredTime = body.preferredTime || null;
    const sourceUrl = body.sourceUrl || req.headers.get("referer") || null;

    if (!message) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const scope = await resolveEnquiryTargetScope(db, {
      businessId: body.businessId ?? body.business_id,
      institutionId: body.institutionId ?? body.institution_id,
      professionalId: body.professionalId ?? body.professional_id,
      productId,
      serviceId,
      courseId: body.courseId ?? body.course_id,
      jobId: body.jobId ?? body.job_id,
      recordId: body.recordId ?? body.record_id,
      refererUrl: sourceUrl,
    });

    const businessId = scope.businessId;
    const professionalId = scope.professionalId;
    const institutionId = scope.institutionId;

    const res = await db.query(
      `INSERT INTO platform_activities (
         record_type, user_id, business_id, institution_id, professional_id, product_id, service_id,
         customer_name, customer_email, customer_phone, message, status,
         scheduled_date, scheduled_time, source_url, created_at, updated_at
       ) VALUES ('enquiry', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', $11, $12, $13, NOW(), NOW())
       RETURNING *`,
      [
        user?.id || null,
        businessId,
        institutionId,
        professionalId,
        productId,
        serviceId,
        customerName,
        customerEmail,
        customerPhone,
        message,
        preferredDate,
        preferredTime,
        sourceUrl,
      ]
    );

    const createdRow = res.rows[0];
    if (createdRow?.id) {
      try {
        await ensureOrCreateSalesWorkChat({
          sourceType: "enquiry",
          sourceId: `ci_${createdRow.id}`,
          actorUser: user?.id
            ? {
                id: user.id,
                full_name: user.full_name,
                email: user.email,
                phone: user.phone,
                role_codes: user.role_codes,
              }
            : null,
        });
      } catch (chatErr) {
        console.error("[customer/enquiries POST] auto work-chat error:", chatErr);
      }
    }

    return NextResponse.json({
      success: true,
      data: createdRow,
      message: "Enquiry submitted successfully! The provider will contact you shortly.",
    });
  } catch (err: unknown) {
    console.error("[enquiries POST] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit enquiry" },
      { status: 500 }
    );
  }
}

