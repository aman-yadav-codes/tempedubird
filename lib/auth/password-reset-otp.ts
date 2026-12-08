import crypto from "crypto";
import { db } from "@/lib/db/db";
import { getUserByEmailQuery } from "@/lib/queries/user";
import { sendPasswordResetOtpEmail } from "@/lib/email/send-email";

const OTP_EXPIRY_MINUTES = 10;
const OTP_COOLDOWN_SECONDS = 45;
const OTP_MAX_ATTEMPTS = 5;

let ensuredOtpSchema = false;

export async function ensurePasswordResetOtpTable(): Promise<void> {
  if (ensuredOtpSchema) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS password_reset_otps (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      email VARCHAR(255) NOT NULL,
      otp_hash VARCHAR(128) NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_password_reset_otps_user
      ON password_reset_otps (user_id, created_at DESC);
  `);
  ensuredOtpSchema = true;
}

export function normalizeResetIdentifier(rawIdentifier: string): string {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/\D/g, "");
  if (!trimmed.includes("@") && digits.length >= 6 && digits.length <= 15 && /^\+?[\d\s().-]{6,20}$/.test(trimmed)) {
    return trimmed.startsWith("+") ? `+${digits}` : digits;
  }
  return trimmed.toLowerCase();
}

export function maskEmailAddress(email?: string | null): string {
  if (!email) return "";
  const parts = email.split("@");
  if (parts.length !== 2) return email;
  const [name, domain] = parts;
  const visible = name.slice(0, Math.min(2, name.length));
  return `${visible}***@${domain}`;
}

function hashOtp(userId: number, otp: string): string {
  const secret = process.env.JWT_SECRET || "password-reset-otp-fallback-secret";
  return crypto.createHmac("sha256", secret).update(`${userId}:${otp}`).digest("hex");
}

function safeHashEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function createAndSendPasswordResetOtp(rawIdentifier: string): Promise<
  | {
      ok: true;
      maskedEmail: string;
      expiresInSeconds: number;
      cooldownSeconds: number;
      message: string;
    }
  | {
      ok: false;
      error: string;
      status: number;
      retryAfterSeconds?: number;
    }
> {
  await ensurePasswordResetOtpTable();

  const cleanInput = normalizeResetIdentifier(rawIdentifier);
  if (!cleanInput) {
    return {
      ok: false,
      error: "Please enter your registered phone number or email address.",
      status: 400,
    };
  }

  const user = await getUserByEmailQuery(db, cleanInput);
  if (!user) {
    return {
      ok: false,
      error: "No registered account found with this phone number or email.",
      status: 404,
    };
  }

  const targetEmail = (user.email || "").trim();
  if (!targetEmail || !targetEmail.includes("@")) {
    return {
      ok: false,
      error: "No email address is linked to this account. Please contact your administrator.",
      status: 400,
    };
  }

  const recentRes = await db.query<{ seconds_ago: number }>(
    `SELECT EXTRACT(EPOCH FROM (NOW() - created_at))::float AS seconds_ago
     FROM password_reset_otps
     WHERE user_id = $1 AND used_at IS NULL
     ORDER BY id DESC
     LIMIT 1`,
    [user.id],
  );
  if (recentRes.rows[0]) {
    const secondsAgo = Number(recentRes.rows[0].seconds_ago || 0);
    if (secondsAgo < OTP_COOLDOWN_SECONDS) {
      const wait = Math.max(1, Math.ceil(OTP_COOLDOWN_SECONDS - secondsAgo));
      return {
        ok: false,
        error: `Please wait ${wait}s before requesting another OTP.`,
        status: 429,
        retryAfterSeconds: wait,
      };
    }
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashOtp(Number(user.id), otp);

  const insertRes = await db.query<{ id: number }>(
    `INSERT INTO password_reset_otps (user_id, email, otp_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + ($4 || ' minutes')::interval)
     RETURNING id`,
    [user.id, targetEmail, otpHash, String(OTP_EXPIRY_MINUTES)],
  );
  const newOtpId = Number(insertRes.rows[0].id);

  const emailRes = await sendPasswordResetOtpEmail({
    to: targetEmail,
    recipientName: user.full_name,
    otp,
    expiresMinutes: OTP_EXPIRY_MINUTES,
  });

  if ("error" in emailRes) {
    await db.query(`DELETE FROM password_reset_otps WHERE id = $1`, [newOtpId]).catch(() => {});
    return {
      ok: false,
      error: emailRes.error,
      status: emailRes.status,
    };
  }

  await db
    .query(
      `UPDATE password_reset_otps
       SET used_at = NOW()
       WHERE user_id = $1 AND id <> $2 AND used_at IS NULL`,
      [user.id, newOtpId],
    )
    .catch(() => {});

  const masked = maskEmailAddress(targetEmail);
  return {
    ok: true,
    maskedEmail: masked,
    expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
    cooldownSeconds: OTP_COOLDOWN_SECONDS,
    message: `A 6-digit OTP has been sent to ${masked}.`,
  };
}

export async function verifyAndConsumePasswordResetOtp(
  userId: number,
  rawOtp: string,
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  await ensurePasswordResetOtpTable();

  const cleanOtp = rawOtp.replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    return {
      ok: false,
      error: "Please enter the 6-digit OTP sent to your email.",
      status: 400,
    };
  }

  const res = await db.query<{
    id: number;
    otp_hash: string;
    attempts: number;
    is_expired: boolean;
  }>(
    `SELECT id, otp_hash, attempts, (expires_at <= NOW()) AS is_expired
     FROM password_reset_otps
     WHERE user_id = $1 AND used_at IS NULL
     ORDER BY id DESC
     LIMIT 1`,
    [userId],
  );

  const row = res.rows[0];
  if (!row) {
    return {
      ok: false,
      error: "No active OTP found. Please click Send OTP to receive a new code on your email.",
      status: 400,
    };
  }

  if (row.is_expired) {
    await db.query(`UPDATE password_reset_otps SET used_at = NOW() WHERE id = $1`, [row.id]).catch(() => {});
    return {
      ok: false,
      error: "Your OTP has expired. Please request a new OTP.",
      status: 400,
    };
  }

  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    await db.query(`UPDATE password_reset_otps SET used_at = NOW() WHERE id = $1`, [row.id]).catch(() => {});
    return {
      ok: false,
      error: "Too many incorrect OTP attempts. Please request a new OTP.",
      status: 429,
    };
  }

  const candidateHash = hashOtp(userId, cleanOtp);
  if (!safeHashEqual(candidateHash, row.otp_hash)) {
    const nextAttempts = row.attempts + 1;
    await db.query(
      `UPDATE password_reset_otps
       SET attempts = $2,
           used_at = CASE WHEN $2 >= $3 THEN NOW() ELSE used_at END
       WHERE id = $1`,
      [row.id, nextAttempts, OTP_MAX_ATTEMPTS],
    );
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
    return {
      ok: false,
      error:
        remaining > 0
          ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
          : "Too many incorrect OTP attempts. Please request a new OTP.",
      status: remaining > 0 ? 400 : 429,
    };
  }

  const consumed = await db.query<{ id: number }>(
    `UPDATE password_reset_otps
     SET used_at = NOW()
     WHERE id = $1 AND used_at IS NULL
     RETURNING id`,
    [row.id],
  );
  if (consumed.rows.length === 0) {
    return {
      ok: false,
      error: "This OTP has already been used. Please request a new one.",
      status: 400,
    };
  }

  return { ok: true };
}
