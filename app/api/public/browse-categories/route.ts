import { NextResponse } from "next/server";
import { getBrowseCategoriesData } from "@/lib/queries/browse-directories";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const vertical = url.searchParams.get("vertical") || "all";
    const query = url.searchParams.get("q") || "";
    const data = await getBrowseCategoriesData({ vertical, query });
    return NextResponse.json(data);
  } catch (err: any) {
    console.error("GET /api/public/browse-categories error:", err);
    return NextResponse.json({ error: err?.message || "Failed to load categories" }, { status: 500 });
  }
}
