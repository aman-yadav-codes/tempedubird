import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth/auth";
import {
  getUserIntentPreference,
  upsertUserIntentPreference,
} from "@/lib/db/intent-preferences";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user?.id) {
      return NextResponse.json({ success: true, preference: null });
    }
    const preference = await getUserIntentPreference(Number(user.id));
    return NextResponse.json({ success: true, preference });
  } catch (err: any) {
    console.error("[GET /api/user/intent] error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load intent preference" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    const preference = await upsertUserIntentPreference({
      userId: Number(user.id),
      activeMode: body?.active_mode ?? body?.activeMode ?? null,
      selectedCategoryId: body?.selected_category_id ?? body?.selectedCategoryId ?? null,
      selectedSubcategoryId: body?.selected_subcategory_id ?? body?.selectedSubcategoryId ?? null,
    });
    return NextResponse.json({ success: true, preference });
  } catch (err: any) {
    console.error("[PUT /api/user/intent] error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to save intent preference" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return PUT(req);
}
