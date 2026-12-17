import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { listDesignations } from "@/lib/queries/designations";

function getPositiveInt(value: string | null, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export async function handlePublicDesignationsGet(req: Request) {
  const url = new URL(req.url);
  const page = getPositiveInt(url.searchParams.get("page"), 1);
  const limit = Math.min(getPositiveInt(url.searchParams.get("limit"), 10), 50);
  const offset = (page - 1) * limit;
  const search = url.searchParams.get("search")?.trim() || "";
  const institutionIdParam = Number(url.searchParams.get("institutionId") || 0);

  const { data, total } = await listDesignations(db, {
    search,
    limit,
    offset,
    institutionId: institutionIdParam > 0 ? institutionIdParam : null,
  });

  return NextResponse.json({
    data: data.map((d) => ({ id: d.id, name: d.name })),
    pageCount: Math.ceil(total / limit),
    total,
  });
}
