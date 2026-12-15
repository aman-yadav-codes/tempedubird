import { NextResponse } from "next/server";
import {
  STAGING_ACCESS_COOKIE,
  STAGING_ROBOTS_HEADER,
  getExpectedStagingPassword,
  getStagingCookieToken,
} from "@/lib/auth/staging-gate";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const submitted = typeof body?.password === "string" ? body.password.trim() : "";

    if (!submitted || submitted !== getExpectedStagingPassword()) {
      return NextResponse.json(
        { error: "Invalid access password. Please try again." },
        {
          status: 401,
          headers: { "X-Robots-Tag": STAGING_ROBOTS_HEADER },
        },
      );
    }

    const token = await getStagingCookieToken();
    const proto = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
    const isSecure = proto === "https" || (!proto && req.url.startsWith("https://"));

    const response = NextResponse.json(
      { success: true },
      { headers: { "X-Robots-Tag": STAGING_ROBOTS_HEADER } },
    );

    response.cookies.set({
      name: STAGING_ACCESS_COOKIE,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: isSecure,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "Failed to verify password" },
      { status: 500, headers: { "X-Robots-Tag": STAGING_ROBOTS_HEADER } },
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json(
    { success: true },
    { headers: { "X-Robots-Tag": STAGING_ROBOTS_HEADER } },
  );
  response.cookies.delete(STAGING_ACCESS_COOKIE);
  return response;
}
