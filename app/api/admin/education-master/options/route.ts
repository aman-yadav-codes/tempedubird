import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/auth";
import { getEducationMasterOptions } from "@/lib/queries/education-master-options";

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const options = await getEducationMasterOptions();
    return NextResponse.json(options);
  } catch (err: any) {
    const status = err?.message?.includes("Forbidden")
      ? 403
      : err?.message?.includes("Unauthorized")
        ? 401
        : 500;
    return NextResponse.json(
      { error: err?.message || "Failed to load education master options" },
      { status }
    );
  }
}
