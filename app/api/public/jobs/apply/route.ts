import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth/auth";
import { isPlatformAdminRestrictedUser } from "@/lib/auth/store-ownership";
import { db } from "@/lib/db/db";
import { createJobApplication, getJobById } from "@/lib/queries/jobs";
import { createServiceBooking } from "@/lib/queries/bookings";

export async function POST(req: Request) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser?.id) {
      return NextResponse.json(
        { error: "Login required. Please sign in or register before applying for jobs." },
        { status: 401 }
      );
    }
    if (isPlatformAdminRestrictedUser(authUser)) {
      return NextResponse.json(
        { error: "Platform Admin Restriction: Platform Admin accounts cannot apply for jobs or submit bookings." },
        { status: 403 }
      );
    }

    const body = await req.json();

    const jobId = Number(body.job_id);
    if (!jobId || !Number.isInteger(jobId)) {
      return NextResponse.json({ error: "Job ID is required" }, { status: 400 });
    }

    const job = (await getJobById(jobId)) as any;
    const jobStatusLower = String(job?.status || "").trim().toLowerCase();
    const isAccepting = !jobStatusLower || ["active", "published", "open"].includes(jobStatusLower);
    if (!job || !isAccepting) {
      return NextResponse.json({ error: "This job is no longer accepting applications" }, { status: 400 });
    }

    const resolvedName = String(body.applicant_name || authUser.full_name || "").trim();
    const resolvedEmail = String(body.applicant_email || authUser.email || "").trim();
    const resolvedPhone = String(body.applicant_phone || authUser.phone || "").trim();

    if (!resolvedName || (!resolvedEmail && !resolvedPhone)) {
      return NextResponse.json(
        { error: "Full name and email or phone number are required" },
        { status: 400 }
      );
    }

    const application = await createJobApplication({
      job_id: jobId,
      applicant_name: resolvedName,
      applicant_email: resolvedEmail || `${resolvedPhone}@applicant.local`,
      applicant_phone: resolvedPhone,
      resume_url: body.resume_url,
      cover_letter: body.cover_letter,
      experience_years: body.experience_years,
      current_organization: body.current_organization,
    });

    // Resolve employer user/business for booking visibility on buyer & seller side
    const jobBusinessId = job.business_id ? Number(job.business_id) : null;
    const jobInstId = job.institution_id ? Number(job.institution_id) : null;
    let sellerUserId: number | null = job.created_by ? Number(job.created_by) : null;

    if (!sellerUserId && jobBusinessId) {
      const bpRes = await db.query(
        `SELECT user_id FROM business_profiles WHERE id = $1 LIMIT 1`,
        [jobBusinessId]
      ).catch(() => ({ rows: [] as any[] }));
      if (bpRes.rows.length > 0) sellerUserId = bpRes.rows[0].user_id || null;
    }
    if (!sellerUserId && jobInstId) {
      const ipRes = await db.query(
        `SELECT user_id FROM institution_profiles WHERE id = $1 LIMIT 1`,
        [jobInstId]
      ).catch(() => ({ rows: [] as any[] }));
      if (ipRes.rows.length > 0) sellerUserId = ipRes.rows[0].user_id || null;
    }

    const appNotes = [
      body.experience_years ? `Experience: ${body.experience_years}` : null,
      body.current_organization ? `Current Org: ${body.current_organization}` : null,
      body.resume_url ? `Resume: ${body.resume_url}` : null,
      body.cover_letter ? `Note: ${String(body.cover_letter).trim()}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    const booking = await createServiceBooking({
      customerUserId: Number(authUser.id),
      customerName: resolvedName,
      customerEmail: resolvedEmail || null,
      customerPhone: resolvedPhone || null,
      businessId: jobBusinessId,
      institutionId: jobInstId,
      sellerUserId,
      recordId: jobId,
      verticalType: "job",
      serviceName: job.title || "Job Application",
      bookingDate: body.preferred_date || new Date().toISOString().split("T")[0],
      bookingTime: body.preferred_slot || "Application Review",
      bookingMode: body.work_mode || job.work_mode || "Job Application",
      notes: appNotes || "Submitted job application",
      status: "pending",
      totalPrice: 0,
      paymentStatus: "Application",
      paymentMethod: "No Payment Required",
      sourceUrl: body.source_url || `/jobs/${job.slug || jobId}`,
      metadata: {
        job_application_id: application.id,
        experience_years: body.experience_years || null,
        current_organization: body.current_organization || null,
        resume_url: body.resume_url || null,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Application submitted successfully! Track it in your Bookings & Applications.",
      data: application,
      booking,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to submit application";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
