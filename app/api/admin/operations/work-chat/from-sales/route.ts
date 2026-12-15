import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isWorkChatAllowed } from "@/lib/auth/work-chat-access";
import { ensureOrCreateSalesWorkChat, type SalesChatSourceType } from "@/lib/db/sales-work-chat";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set<SalesChatSourceType>(["enquiry", "booking", "order"]);

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isWorkChatAllowed(user)) {
      return NextResponse.json({ error: "Work Chat is disabled for this account" }, { status: 403 });
    }

    const body = await req.json();
    const rawType = String(body?.sourceType || body?.source_type || "").trim().toLowerCase() as SalesChatSourceType;
    const rawId = body?.sourceId ?? body?.source_id;

    if (!ALLOWED_TYPES.has(rawType)) {
      return NextResponse.json({ error: "Invalid sourceType (must be enquiry, booking, or order)" }, { status: 400 });
    }
    if (rawId === undefined || rawId === null || String(rawId).trim() === "") {
      return NextResponse.json({ error: "sourceId is required" }, { status: 400 });
    }

    const result = await ensureOrCreateSalesWorkChat({
      sourceType: rawType,
      sourceId: String(rawId).trim(),
      actorUser: user,
      verifyAccess: true,
    });

    if (!result) {
      return NextResponse.json({ error: "Referenced sales record not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to initiate chat";
    const status = msg.startsWith("Forbidden")
      ? 403
      : msg === "Unauthorized" || msg === "User not found"
        ? 401
        : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
