import { NextResponse } from "next/server";
import { createAndSendPasswordResetOtp } from "@/lib/auth/password-reset-otp";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { identifier?: unknown };
    const identifier = String(body?.identifier || "").trim();

    const result = await createAndSendPasswordResetOtp(identifier);
    if ("error" in result) {
      return NextResponse.json(
        {
          error: result.error,
          ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {}),
        },
        { status: result.status },
      );
    }

    return NextResponse.json({
      success: true,
      maskedEmail: result.maskedEmail,
      expiresInSeconds: result.expiresInSeconds,
      cooldownSeconds: result.cooldownSeconds,
      message: result.message,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send OTP";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
