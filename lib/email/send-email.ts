import nodemailer from "nodemailer";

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
}

function getSmtpConfig() {
  const gmailUser = (process.env.GMAIL_USER || "").trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || "").trim();

  const host = (process.env.SMTP_HOST || process.env.MAIL_HOST || (gmailUser && gmailPass ? "smtp.gmail.com" : "")).trim();
  const user = (process.env.SMTP_USER || process.env.MAIL_USER || gmailUser).trim();
  const pass = (process.env.SMTP_PASS || process.env.MAIL_PASS || gmailPass).trim();
  const portRaw = process.env.SMTP_PORT || process.env.MAIL_PORT || (gmailUser && gmailPass ? "465" : "587");
  const port = Number(portRaw) || 587;
  const secureEnv = (process.env.SMTP_SECURE || process.env.MAIL_SECURE || "").trim().toLowerCase();
  const secure = secureEnv === "true" || port === 465;
  const from = (
    process.env.SMTP_FROM ||
    process.env.MAIL_FROM ||
    process.env.EMAIL_FROM ||
    (user ? `EduBird <${user}>` : "")
  ).trim();

  if (!host || !user || !pass) return null;
  return { host, port, secure, user, pass, from: from || user };
}

export async function sendTransactionalEmail(
  input: SendEmailInput,
): Promise<SendEmailResult | SendEmailError> {
  const resendApiKey = (process.env.RESEND_API_KEY || "").trim();
  const smtp = getSmtpConfig();

  if (smtp) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
      });

      await transporter.sendMail({
        from: smtp.from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      });

      return { ok: true, provider: "smtp" };
    } catch (err) {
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
      const from = (
        process.env.EMAIL_FROM ||
        process.env.SMTP_FROM ||
        process.env.MAIL_FROM ||
        "EduBird <onboarding@resend.dev>"
      ).trim();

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
      "Email service is not configured. Please set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (or GMAIL_USER & GMAIL_APP_PASSWORD, or RESEND_API_KEY) in environment variables.",
    status: 503,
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
