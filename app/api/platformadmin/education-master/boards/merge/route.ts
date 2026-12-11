import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/auth";
import { mergeDuplicateBoards } from "@/lib/queries/education-master-options";

export async function POST(req: Request) {
  try {
    const user = await requireSuperAdmin(req);
    const body = await req.json();
    const sourceBoardId = Number(body?.sourceBoardId);
    const targetBoardId = Number(body?.targetBoardId);
    const result = await mergeDuplicateBoards(sourceBoardId, targetBoardId, user?.id ?? null);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    const status = err?.message?.includes("Forbidden") ? 403 : 400;
    return NextResponse.json({ error: err?.message || "Failed to merge boards" }, { status });
  }
}
