import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isInstitutionAdminUser, isPlatformAdminUser, hasPermission } from "@/lib/auth/permissions";
import {
  getRawEmailSettings,
  isEmailConfigured,
  saveEmailSettings,
  sendTransactionalEmail,
  type EmailProviderType,
} from "@/lib/email/send-email";

export const dynamic = "force-dynamic";

function resolveTargetInstitutionId(
  user: Awaited<ReturnType<typeof getAuthenticatedUser>>,
  requestedInstId?: number | null,
): number {
  if (isPlatformAdminUser(user)) {
    return requestedInstId && requestedInstId > 0 ? Number(requestedInstId) : 0;
  }
  const allowedIds = Array.from(
    new Set(
      [
        ...(user.memberships || []).map((m) => Number(m.institution_id)),
        Number((user as { institution_id?: number }).institution_id),
        Number((user as { under_institution_id?: number }).under_institution_id),
      ].filter((n) => Number.isInteger(n) && n > 0),
    ),
  );
  if (requestedInstId && allowedIds.includes(Number(requestedInstId))) {
    return Number(requestedInstId);
  }
  return allowedIds[0] ?? 0;
}

function canManageEmailSettings(user: Awaited<ReturnType<typeof getAuthenticatedUser>>): boolean {
  return (
    isPlatformAdminUser(user) ||
    isInstitutionAdminUser(user) ||
    Boolean(user.role_codes?.includes("business_owner")) ||
    Boolean(user.role_codes?.includes("head_of_operations")) ||
    hasPermission(user, "institution.general_settings.edit") ||
    hasPermission(user, "settings.general.edit") ||
    hasPermission(user, "operations.tasks.manage")
  );
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!canManageEmailSettings(user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const reqInst = Number(searchParams.get("institutionId")) || null;
    const instId = resolveTargetInstitutionId(user, reqInst);
    const [row, configured] = await Promise.all([
      getRawEmailSettings(instId),
      isEmailConfigured(instId),
    ]);

    return NextResponse.json({
      success: true,
      configured,
      institution_id: instId,
      settings: row
        ? {
            provider: row.provider,
            smtp_host: row.smtp_host,
            smtp_port: row.smtp_port,
            smtp_secure: row.smtp_secure,
            smtp_user: row.smtp_user,
            has_password: Boolean(row.smtp_pass),
            from_email: row.from_email,
            from_name: row.from_name,
            has_resend_key: Boolean(row.resend_api_key),
            updated_at: row.updated_at,
          }
        : {
            provider: "smtp",
            smtp_host: "",
            smtp_port: 587,
            smtp_secure: false,
            smtp_user: "",
            has_password: false,
            from_email: "",
            from_name: "",
            has_resend_key: false,
            updated_at: null,
          },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load email settings";
    return NextResponse.json({ error: msg }, { status: msg.toLowerCase().includes("unauthorized") ? 401 : 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!canManageEmailSettings(user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const reqInst = body?.institutionId ? Number(body.institutionId) : null;
    const instId = resolveTargetInstitutionId(user, reqInst);
    const provider: EmailProviderType =
      body?.provider === "gmail" || body?.provider === "resend" ? body.provider : "smtp";

    const saved = await saveEmailSettings({
      institutionId: instId,
      provider,
      smtpHost: typeof body?.smtp_host === "string" ? body.smtp_host : undefined,
      smtpPort: body?.smtp_port ? Number(body.smtp_port) : undefined,
      smtpSecure: typeof body?.smtp_secure === "boolean" ? body.smtp_secure : undefined,
      smtpUser: typeof body?.smtp_user === "string" ? body.smtp_user : undefined,
      smtpPass: typeof body?.smtp_pass === "string" ? body.smtp_pass : undefined,
      fromEmail: typeof body?.from_email === "string" ? body.from_email : undefined,
      fromName: typeof body?.from_name === "string" ? body.from_name : undefined,
      resendApiKey: typeof body?.resend_api_key === "string" ? body.resend_api_key : undefined,
      updatedBy: user.id,
    });

    const configured = await isEmailConfigured(instId);

    return NextResponse.json({
      success: true,
      configured,
      settings: {
        provider: saved.provider,
        smtp_host: saved.smtp_host,
        smtp_port: saved.smtp_port,
        smtp_secure: saved.smtp_secure,
        smtp_user: saved.smtp_user,
        has_password: Boolean(saved.smtp_pass),
        from_email: saved.from_email,
        from_name: saved.from_name,
        has_resend_key: Boolean(saved.resend_api_key),
        updated_at: saved.updated_at,
      },
      message: "Email / SMTP settings saved successfully.",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save email settings";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!canManageEmailSettings(user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const reqInst = body?.institutionId ? Number(body.institutionId) : null;
    const instId = resolveTargetInstitutionId(user, reqInst);
    const toEmail =
      (typeof body?.to === "string" && body.to.trim()) ||
      (user.email || "").trim();

    if (!toEmail || !toEmail.includes("@")) {
      return NextResponse.json({ error: "Enter a valid test recipient email" }, { status: 400 });
    }

    const res = await sendTransactionalEmail(
      {
        to: toEmail,
        subject: "SMTP Test Email — Work Chat & Notifications",
        text: `Success! Your Email / SMTP configuration is working properly.`,
        html: `<div style="font-family:sans-serif;padding:20px;border:1px solid #e2e8f0;border-radius:10px;"><h3 style="margin:0 0 8px;">Email / SMTP Setup Verified</h3><p style="margin:0;color:#475569;">This test email confirms your SMTP / Email configuration is active and ready to send Work Chat invitations.</p></div>`,
      },
      { institutionId: instId },
    );

    if (!res.ok && "error" in res) {
      return NextResponse.json({ error: res.error, notConfigured: Boolean(res.notConfigured) }, { status: res.status });
    }

    return NextResponse.json({
      success: true,
      provider: res.provider,
      message: `Test email sent to ${toEmail} via ${res.provider.toUpperCase()}.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Test email failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
