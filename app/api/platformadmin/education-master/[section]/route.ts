import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/auth";
import {
  listEducationSectionRecords,
  createEducationSectionRecord,
  updateEducationSectionRecord,
  toggleOrArchiveSectionRecord,
  deleteMasterRecordSafely,
} from "@/lib/queries/education-master";

function toCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  return `"${str.replace(/"/g, '""')}"`;
}

function toCsvDocument(rows: Record<string, any>[]): string {
  if (!rows.length) return "\uFEFFid\r\n";
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(toCsvCell).join(","),
    ...rows.map((r) => headers.map((h) => toCsvCell(r[h])).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

function handleError(err: any) {
  if (err?.statusCode === 409 || err?.code === "23505" || err?.code === "23503") {
    return NextResponse.json({ error: err.message || "Constraint or dependency conflict" }, { status: 409 });
  }
  const msg = err?.message || "Request failed";
  const status = msg.includes("Forbidden") ? 403 : msg.includes("Unauthorized") ? 401 : 400;
  return NextResponse.json({ error: msg }, { status });
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ section: string }> }
) {
  try {
    await requireSuperAdmin(req);
    const { section } = await params;
    const url = new URL(req.url);
    const format = url.searchParams.get("format");

    const result = await listEducationSectionRecords(section, {
      search: url.searchParams.get("search") || "",
      status: url.searchParams.get("status") || "all",
      filter1: url.searchParams.get("filter1") || "all",
      filter2: url.searchParams.get("filter2") || "all",
      sortBy: url.searchParams.get("sortBy") || "",
      sortDir: url.searchParams.get("sortDir") === "desc" ? "desc" : "asc",
      page: Number(url.searchParams.get("page") || 1),
      limit: format === "csv" ? 200 : Number(url.searchParams.get("limit") || 20),
    });

    if (format === "csv") {
      const csv = toCsvDocument(result.data);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${section}-export.csv"`,
        },
      });
    }

    return NextResponse.json(result);
  } catch (err: any) {
    return handleError(err);
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ section: string }> }
) {
  try {
    const user = await requireSuperAdmin(req);
    const { section } = await params;
    const body = await req.json();
    const created = await createEducationSectionRecord(section, body, user?.id ?? null);
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err: any) {
    return handleError(err);
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ section: string }> }
) {
  try {
    const user = await requireSuperAdmin(req);
    const { section } = await params;
    const body = await req.json();
    const id = Number(body?.id);
    if (!id) {
      return NextResponse.json({ error: "Record id is required" }, { status: 400 });
    }
    const updated = await updateEducationSectionRecord(section, id, body, user?.id ?? null);
    if (!updated) {
      return NextResponse.json({ error: "Record not found" }, { status: 404 });
    }
    return NextResponse.json({ data: updated });
  } catch (err: any) {
    return handleError(err);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ section: string }> }
) {
  try {
    const user = await requireSuperAdmin(req);
    const { section } = await params;
    const body = await req.json();
    const id = Number(body?.id);
    const action = body?.action;
    if (!id || !action) {
      return NextResponse.json({ error: "id and action are required" }, { status: 400 });
    }
    const updated = await toggleOrArchiveSectionRecord(
      section,
      id,
      action,
      user?.id ?? null,
      body?.source_table
    );
    return NextResponse.json({ data: updated });
  } catch (err: any) {
    return handleError(err);
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ section: string }> }
) {
  try {
    const user = await requireSuperAdmin(req);
    const { section } = await params;
    const url = new URL(req.url);
    const id = Number(url.searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ error: "id query param is required" }, { status: 400 });
    }
    const result = await deleteMasterRecordSafely(section, id, user?.id ?? null);
    return NextResponse.json(result);
  } catch (err: any) {
    return handleError(err);
  }
}
