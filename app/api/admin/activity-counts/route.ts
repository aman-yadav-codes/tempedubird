import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import {
  TRACKED_SECTIONS,
  getUserActivityCounts,
  invalidateUserActivityCountsCache,
  markSectionsSeen,
  resolveSectionKeyForRoute,
  resolveUserActivityScope,
} from "@/lib/db/section-activity";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(req.url);
    if (url.searchParams.get("refresh") === "1") {
      invalidateUserActivityCountsCache(user.id);
    }
    const instParam = url.searchParams.get("institutionId") || req.headers.get("x-institution-id");
    const requestedInstitutionId = instParam && /^\d+$/.test(instParam) ? Number(instParam) : null;

    const scope = await resolveUserActivityScope(db, user, isPlatformAdminUser(user), requestedInstitutionId, req);
    const counts = await getUserActivityCounts(db, scope);

    return NextResponse.json({
      success: true,
      ...counts,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load activity counts";
    const status = message === "Unauthorized" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const keysToMark: string[] = [];

    if (body?.markAll === true) {
      keysToMark.push(...TRACKED_SECTIONS.map((s) => s.key));
      await db
        .query(
          `UPDATE notification_recipients
           SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
           WHERE user_id = $1 AND is_read = FALSE`,
          [user.id]
        )
        .catch(() => {});
    } else {
      if (typeof body?.route === "string" && body.route.trim()) {
        const resolved = resolveSectionKeyForRoute(body.route);
        if (resolved) keysToMark.push(resolved);
      }
      if (Array.isArray(body?.sectionKeys)) {
        for (const k of body.sectionKeys) {
          if (typeof k === "string" && k.trim()) keysToMark.push(k.trim());
        }
      }
    }

    if (keysToMark.length > 0) {
      await markSectionsSeen(db, user.id, keysToMark);
    }

    const url = new URL(req.url);
    if (url.searchParams.get("refresh") === "1") {
      invalidateUserActivityCountsCache(user.id);
    }
    const instParam = url.searchParams.get("institutionId") || req.headers.get("x-institution-id");
    const requestedInstitutionId = instParam && /^\d+$/.test(instParam) ? Number(instParam) : null;

    const scope = await resolveUserActivityScope(db, user, isPlatformAdminUser(user), requestedInstitutionId, req);
    const counts = await getUserActivityCounts(db, scope);

    return NextResponse.json({
      success: true,
      ...counts,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update activity counts";
    const status = message === "Unauthorized" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
