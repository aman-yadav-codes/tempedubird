import { NextResponse } from "next/server";

import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import { getPageCount, getPagination } from "@/lib/queries/pagination";
import { createManualLead, listVisitorSessions, updateVisitorSessionsFollowUp } from "@/lib/queries/tracker";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

async function resolveLeadScopeIds(user: Awaited<ReturnType<typeof requireBusinessOrPlatformAdmin>>) {
    const businessScope = await resolveBusinessScopeContext(db);
    if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
        return { businessScope, scopeIds: businessScope.scopeIds, userId: null as number | null };
    }
    if (isPlatformAdminUser(user)) {
        return { businessScope, scopeIds: undefined, userId: null as number | null };
    }
    const [bpRes, instRes] = await Promise.all([
        db.query<{ id: number; institution_profile_id: number | null }>(
            `SELECT id, institution_profile_id FROM business_profiles WHERE user_id = $1`,
            [user.id]
        ).catch(() => ({ rows: [] })),
        db.query<{ institution_id: number | null }>(
            `SELECT institution_id FROM institution_memberships WHERE user_id = $1 UNION SELECT id AS institution_id FROM institution_profiles WHERE created_by = $1`,
            [user.id]
        ).catch(() => ({ rows: [] })),
    ]);
    const ids = new Set<number>();
    for (const r of bpRes.rows) {
        if (r.id) ids.add(Number(r.id));
        if (r.institution_profile_id) ids.add(Number(r.institution_profile_id));
    }
    for (const r of instRes.rows) {
        if (r.institution_id) ids.add(Number(r.institution_id));
    }
    return { businessScope, scopeIds: Array.from(ids), userId: user.id };
}

export async function GET(req: Request) {
    try {
        const user = await requireBusinessOrPlatformAdmin(req);
        const { scopeIds, userId } = await resolveLeadScopeIds(user);
        const url = new URL(req.url);
        const { limit, offset } = getPagination(url.searchParams.get("page"), url.searchParams.get("limit"));
        const search = url.searchParams.get("search")?.trim() || "";
        const leadStatus = url.searchParams.get("status")?.trim() || "";
        const { data, total } = await listVisitorSessions(db, {
            search,
            leadStatus,
            limit,
            offset,
            scopeIds,
            userId,
        });
        return NextResponse.json({ data, total, pageCount: getPageCount(total, limit) });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Unauthorized";
        return NextResponse.json({ error: message }, { status: message.includes("Forbidden") ? 403 : 401 });
    }
}

export async function POST(req: Request) {
    try {
        const user = await requireBusinessOrPlatformAdmin(req);
        const { businessScope } = await resolveLeadScopeIds(user);
        const body = await req.json();

        const fullName = String(body?.full_name || "").trim();
        const phone = String(body?.phone || "").trim();
        const email = String(body?.email || "").trim();

        if (!fullName) {
            return NextResponse.json({ error: "Lead name is required" }, { status: 400 });
        }
        if (!phone && !email) {
            return NextResponse.json({ error: "Phone number or email address is required" }, { status: 400 });
        }

        const data = await createManualLead(db, {
            fullName,
            email: email || null,
            phone: phone || null,
            leadStatus: body?.lead_status || "new",
            followUp: body?.follow_up || null,
            currentPageUrl: body?.current_page_url || null,
            institutionId: businessScope.isBusinessMode
                ? (businessScope.institutionId ?? businessScope.businessId)
                : ("institution_id" in user && user.institution_id ? Number(user.institution_id) : null),
            businessId: businessScope.isBusinessMode ? businessScope.businessId : null,
            userId: user.id,
            source: body?.source || "Manual Lead",
        });

        return NextResponse.json({ data, success: true }, { status: 201 });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to create lead";
        const status = message.includes("Forbidden") ? 403 : message.includes("Unauthorized") ? 401 : 500;
        return NextResponse.json({ error: message }, { status });
    }
}

export async function PATCH(req: Request) {
    try {
        await requireBusinessOrPlatformAdmin(req);
        const body = await req.json();
        const trackingTokens = Array.isArray(body?.tracking_tokens)
            ? body.tracking_tokens.filter((value: unknown): value is string => typeof value === "string")
            : [];

        if (!trackingTokens.length) {
            return NextResponse.json({ error: "tracking_tokens is required" }, { status: 400 });
        }
        if (typeof body?.follow_up !== "string" || !body.follow_up.trim()) {
            return NextResponse.json({ error: "Follow-up details are required" }, { status: 422 });
        }

        const result = await updateVisitorSessionsFollowUp(
            db,
            trackingTokens,
            body?.follow_up,
            body?.lead_status
        );
        return NextResponse.json({ data: result });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Unauthorized";
        return NextResponse.json({ error: message }, { status: message.includes("Forbidden") ? 403 : 401 });
    }
}
