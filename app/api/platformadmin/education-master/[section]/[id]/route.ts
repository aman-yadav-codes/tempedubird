import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/auth";
import { getRecordDependenciesAndDetails } from "@/lib/queries/education-master-options";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ section: string; id: string }> }
) {
  try {
    await requireSuperAdmin(req);
    const { section, id } = await params;
    const numId = Number(id);
    if (!numId) {
      return NextResponse.json({ error: "Valid record id is required" }, { status: 400 });
    }
    const details = await getRecordDependenciesAndDetails(section, numId);
    return NextResponse.json(details);
  } catch (err: any) {
    const msg = err?.message || "Failed to fetch record details";
    const status = msg.includes("Forbidden") ? 403 : msg.includes("Unauthorized") ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
