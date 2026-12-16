import { NextResponse } from "next/server";
import { queryBrowseLocations } from "@/lib/queries/browse-directories";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const parentIdRaw = url.searchParams.get("parentId");
    const parentId = parentIdRaw && /^\d+$/.test(parentIdRaw) ? Number(parentIdRaw) : null;
    const countryCode = url.searchParams.get("countryCode");
    const type = url.searchParams.get("type");
    const q = url.searchParams.get("q");
    const limitRaw = url.searchParams.get("limit");
    const offsetRaw = url.searchParams.get("offset");

    const data = await queryBrowseLocations({
      parentId,
      countryCode,
      type,
      q,
      limit: limitRaw ? Number(limitRaw) : 120,
      offset: offsetRaw ? Number(offsetRaw) : 0,
    });
    return NextResponse.json(data);
  } catch (err: any) {
    console.error("GET /api/public/browse-locations error:", err);
    return NextResponse.json({ error: err?.message || "Failed to load locations" }, { status: 500 });
  }
}
