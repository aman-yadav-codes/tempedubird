import nodemailer from "nodemailer";
import { db } from "@/lib/db/db";

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SendEmailResult {
  ok: true;
  provider: "smtp" | "resend";
}

export interface SendEmailError {
  ok: false;
  error: string;
  status: number;
  notConfigured?: boolean;
}

export type EmailProviderType = "smtp" | "gmail" | "resend";

export interface StoredEmailSettingsRecord {
  id: number;
  institution_id: number;
  provider: EmailProviderType;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  smtp_user: string;
  smtp_pass: string;
  from_email: string;
  from_name: string;
  resend_api_key: string;
  updated_by: number | null;
  updated_at: string;
}

let emailSettingsTableReady: Promise<void> | null = null;

export async function ensureEmailSettingsTable(): Promise<void> {
  if (!emailSettingsTableReady) {
    emailSettingsTableReady = db
      .query(`
        CREATE TABLE IF NOT EXISTS email_settings (
          id SERIAL PRIMARY KEY,
          institution_id INTEGER NOT NULL DEFAULT 0,
          provider VARCHAR(30) NOT NULL DEFAULT 'smtp',
          smtp_host VARCHAR(255) NOT NULL DEFAULT '',
          smtp_port INTEGER NOT NULL DEFAULT 587,
          smtp_secure BOOLEAN NOT NULL DEFAULT FALSE,
          smtp_user VARCHAR(255) NOT NULL DEFAULT '',
          smtp_pass TEXT NOT NULL DEFAULT '',
          from_email VARCHAR(255) NOT NULL DEFAULT '',
          from_name VARCHAR(255) NOT NULL DEFAULT '',
          resend_api_key TEXT NOT NULL DEFAULT '',
          updated_by INTEGER,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (institution_id)
        )
      `)
      .then(() => undefined)
      .catch((err) => {
        emailSettingsTableReady = null;
        throw err;
      });
  }
  await emailSettingsTableReady;
}

function resolveSmtpSecure(port: number, requestedSecure: boolean): boolean {
  if (port === 465) return true;
  if (port === 587 || port === 25 || port === 2525) return false;
  return requestedSecure;
}

function getEnvSmtpConfig() {
  const gmailUser = (process.env.GMAIL_USER || "").trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || "").trim();

  const host = (process.env.SMTP_HOST || process.env.MAIL_HOST || (gmailUser && gmailPass ? "smtp.gmail.com" : "")).trim();
  const user = (process.env.SMTP_USER || process.env.MAIL_USER || gmailUser).trim();
  const pass = (process.env.SMTP_PASS || process.env.MAIL_PASS || gmailPass).trim();
  const portRaw = process.env.SMTP_PORT || process.env.MAIL_PORT || (gmailUser && gmailPass ? "465" : "587");
  const port = Number(portRaw) || 587;
  const secureEnv = (process.env.SMTP_SECURE || process.env.MAIL_SECURE || "").trim().toLowerCase();
  const secure = resolveSmtpSecure(port, secureEnv === "true");
  const from = (
    process.env.SMTP_FROM ||
    process.env.MAIL_FROM ||
    process.env.EMAIL_FROM ||
    (user ? `EduBird <${user}>` : "")
  ).trim();

  if (!host || !user || !pass) return null;
  return { host, port, secure, user, pass, from: from || user };
}

function isDbRowUsable(row: StoredEmailSettingsRecord | null | undefined): boolean {
  if (!row) return false;
  if (row.provider === "resend") {
    return Boolean(row.resend_api_key?.trim());
  }
  const host = row.provider === "gmail" ? "smtp.gmail.com" : row.smtp_host?.trim();
  return Boolean(host && row.smtp_user?.trim() && row.smtp_pass?.trim());
}

export async function getRawEmailSettings(institutionId?: number | null): Promise<StoredEmailSettingsRecord | null> {
  await ensureEmailSettingsTable();
  const idsToTry = institutionId && institutionId > 0 ? [institutionId, 0] : [0];
  const res = await db.query<StoredEmailSettingsRecord>(
    `SELECT * FROM email_settings WHERE institution_id = ANY($1::int[])`,
    [idsToTry],
  );
  if (institutionId && institutionId > 0) {
    const exact = res.rows.find((r) => Number(r.institution_id) === Number(institutionId) && isDbRowUsable(r));
    if (exact) return exact;
  }
  const globalRow = res.rows.find((r) => Number(r.institution_id) === 0 && isDbRowUsable(r));
  if (globalRow) return globalRow;
  if (institutionId && institutionId > 0) {
    return res.rows.find((r) => Number(r.institution_id) === Number(institutionId)) || res.rows[0] || null;
  }
  return res.rows[0] || null;
}

export async function isEmailConfigured(institutionId?: number | null): Promise<boolean> {
  const dbRow = await getRawEmailSettings(institutionId).catch(() => null);
  if (isDbRowUsable(dbRow)) return true;
  if (getEnvSmtpConfig()) return true;
  return Boolean((process.env.RESEND_API_KEY || "").trim());
}

export async function saveEmailSettings(input: {
  institutionId?: number | null;
  provider: EmailProviderType;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPass?: string;
  fromEmail?: string;
  fromName?: string;
  resendApiKey?: string;
  updatedBy?: number | null;
}): Promise<StoredEmailSettingsRecord> {
  await ensureEmailSettingsTable();
  const instId = input.institutionId && input.institutionId > 0 ? Number(input.institutionId) : 0;
  const existingRes = await db.query<StoredEmailSettingsRecord>(
    `SELECT * FROM email_settings WHERE institution_id = $1 LIMIT 1`,
    [instId],
  );
  const existing = existingRes.rows[0] || null;

  const provider: EmailProviderType =
    input.provider === "gmail" || input.provider === "resend" ? input.provider : "smtp";
  const smtpHost =
    provider === "gmail"
      ? "smtp.gmail.com"
      : (input.smtpHost ?? existing?.smtp_host ?? "").trim();
  const smtpPort =
    provider === "gmail" && !input.smtpPort
      ? 465
      : Number(input.smtpPort || existing?.smtp_port || 587) || 587;
  const rawSecure =
    input.smtpSecure !== undefined ? Boolean(input.smtpSecure) : (provider === "gmail" || smtpPort === 465);
  const smtpSecure = resolveSmtpSecure(smtpPort, rawSecure);
  const smtpUser = (input.smtpUser ?? existing?.smtp_user ?? "").trim();
  const smtpPass = input.smtpPass && input.smtpPass.trim() ? input.smtpPass.trim() : (existing?.smtp_pass ?? "");
  const resendApiKey =
    input.resendApiKey && input.resendApiKey.trim()
      ? input.resendApiKey.trim()
      : (existing?.resend_api_key ?? "");
  const fromEmail = (input.fromEmail ?? existing?.from_email ?? smtpUser ?? "").trim();
  const fromName = (input.fromName ?? existing?.from_name ?? "").trim();

  const res = await db.query<StoredEmailSettingsRecord>(
    `INSERT INTO email_settings (
       institution_id, provider, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass,
       from_email, from_name, resend_api_key, updated_by, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
     ON CONFLICT (institution_id) DO UPDATE SET
       provider = EXCLUDED.provider,
       smtp_host = EXCLUDED.smtp_host,
       smtp_port = EXCLUDED.smtp_port,
       smtp_secure = EXCLUDED.smtp_secure,
       smtp_user = EXCLUDED.smtp_user,
       smtp_pass = EXCLUDED.smtp_pass,
       from_email = EXCLUDED.from_email,
       from_name = EXCLUDED.from_name,
       resend_api_key = EXCLUDED.resend_api_key,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING *`,
    [
      instId,
      provider,
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass,
      fromEmail,
      fromName,
      resendApiKey,
      input.updatedBy ?? null,
    ],
  );
  return res.rows[0];
}

export async function sendTransactionalEmail(
  input: SendEmailInput,
  options?: { institutionId?: number | null },
): Promise<SendEmailResult | SendEmailError> {
  const dbConfig = await getRawEmailSettings(options?.institutionId).catch(() => null);
  const envSmtp = getEnvSmtpConfig();
  const envResendKey = (process.env.RESEND_API_KEY || "").trim();

  let smtp: { host: string; port: number; secure: boolean; user: string; pass: string; from: string } | null = null;
  let resendApiKey = "";
  let resendFrom = "";

  if (isDbRowUsable(dbConfig) && dbConfig) {
    const senderEmail = (dbConfig.from_email || dbConfig.smtp_user || "").trim();
    const senderLabel = dbConfig.from_name?.trim();
    const formattedFrom = senderEmail
      ? (senderLabel ? `${senderLabel} <${senderEmail}>` : senderEmail)
      : "";
    if (dbConfig.provider === "resend") {
      resendApiKey = dbConfig.resend_api_key.trim();
      resendFrom = formattedFrom || "EduBird <onboarding@resend.dev>";
    } else {
      const effectivePort =
        dbConfig.provider === "gmail" && Number(dbConfig.smtp_port) === 587 && dbConfig.smtp_secure
          ? 465
          : Number(dbConfig.smtp_port) || 587;
      smtp = {
        host: dbConfig.provider === "gmail" ? "smtp.gmail.com" : dbConfig.smtp_host.trim(),
        port: effectivePort,
        secure: resolveSmtpSecure(effectivePort, Boolean(dbConfig.smtp_secure)),
        user: dbConfig.smtp_user.trim(),
        pass: dbConfig.smtp_pass,
        from: formattedFrom || dbConfig.smtp_user.trim(),
      };
    }
  } else if (envSmtp) {
    smtp = envSmtp;
  } else if (envResendKey) {
    resendApiKey = envResendKey;
    resendFrom = (
      process.env.EMAIL_FROM ||
      process.env.SMTP_FROM ||
      process.env.MAIL_FROM ||
      "EduBird <onboarding@resend.dev>"
    ).trim();
  }

  if (smtp) {
    const attemptSmtpSend = async (useSecure: boolean) => {
      const transporter = nodemailer.createTransport({
        host: smtp!.host,
        port: smtp!.port,
        secure: useSecure,
        auth: {
          user: smtp!.user,
          pass: smtp!.pass,
        },
        ...(useSecure ? {} : { tls: { minVersion: "TLSv1.2" as const } }),
      });

      await transporter.sendMail({
        from: smtp!.from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      });
    };

    try {
      await attemptSmtpSend(smtp.secure);
      return { ok: true, provider: "smtp" };
    } catch (err) {
      const firstMsg = err instanceof Error ? err.message : String(err || "");
      const isTlsProtocolMismatch =
        /wrong version number|EPROTO|SSL routines|tls_validate_record_header/i.test(firstMsg);
      if (isTlsProtocolMismatch) {
        try {
          await attemptSmtpSend(!smtp.secure);
          return { ok: true, provider: "smtp" };
        } catch (retryErr) {
          const retryMessage = retryErr instanceof Error ? retryErr.message : "SMTP delivery failed";
          return {
            ok: false,
            error: `Failed to send email via SMTP: ${retryMessage}`,
            status: 502,
          };
        }
      }
      const message = err instanceof Error ? err.message : "SMTP delivery failed";
      return {
        ok: false,
        error: `Failed to send email via SMTP: ${message}`,
        status: 502,
      };
    }
  }

  if (resendApiKey) {
    try {
      const from = resendFrom || "EduBird <onboarding@resend.dev>";

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [input.to],
          subject: input.subject,
          text: input.text,
          html: input.html,
        }),
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { message?: string };
        return {
          ok: false,
          error: errJson.message || "Failed to send email via Resend",
          status: 502,
        };
      }

      return { ok: true, provider: "resend" };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Resend delivery failed";
      return {
        ok: false,
        error: `Failed to send email via Resend: ${message}`,
        status: 502,
      };
    }
  }

  return {
    ok: false,
    error:
      "Email / SMTP service is not configured. Please provide your SMTP, Gmail, or Resend details here or configure it anytime in Settings → Email / SMTP.",
    status: 503,
    notConfigured: true,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendPasswordResetOtpEmail(input: {
  to: string;
  recipientName?: string | null;
  otp: string;
  expiresMinutes: number;
}): Promise<SendEmailResult | SendEmailError> {
  const safeName = escapeHtml(input.recipientName?.trim() || "User");
  const safeOtp = escapeHtml(input.otp);
  const subject = `${input.otp} is your EduBird password reset OTP`;

  const text = [
    `Hello ${input.recipientName?.trim() || "User"},`,
    "",
    `Your one-time verification code (OTP) to reset your EduBird password is: ${input.otp}`,
    "",
    `This code expires in ${input.expiresMinutes} minutes. Do not share this code with anyone.`,
    "",
    "If you did not request a password reset, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc; padding: 32px 16px; color: #0f172a;">
      <div style="max-width: 480px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 32px; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06);">
        <div style="margin-bottom: 20px;">
          <span style="font-size: 22px; font-weight: 800; color: #0f172a;">Edu<span style="color: #D91B1B;">Bird</span></span>
        </div>
        <h1 style="font-size: 18px; font-weight: 700; margin: 0 0 12px 0; color: #0f172a;">Password Reset Verification</h1>
        <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 20px 0;">
          Hi ${safeName}, use the verification code below to reset your password. This OTP is valid for <strong>${input.expiresMinutes} minutes</strong>.
        </p>
        <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 20px;">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #991b1b; font-weight: 700; margin-bottom: 6px;">One-Time Password</div>
          <div style="font-size: 32px; font-weight: 800; letter-spacing: 0.25em; color: #D91B1B; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">${safeOtp}</div>
        </div>
        <p style="font-size: 12px; line-height: 1.5; color: #64748b; margin: 0;">
          For your security, never share this code with anyone. If you did not request a password reset, please ignore this email.
        </p>
      </div>
    </div>
  `;

  return sendTransactionalEmail({
    to: input.to,
    subject,
    text,
    html,
  });
}
