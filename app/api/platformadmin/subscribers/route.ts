import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser, isPortalUserWithoutBusiness } from "@/lib/auth/permissions";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

export const dynamic = "force-dynamic";

let subscribersSchemaReady = false;
async function ensureSubscribersTable() {
  if (subscribersSchemaReady) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id SERIAL PRIMARY KEY,
      email VARCHAR(255) NOT NULL,
      page_name VARCHAR(255) NOT NULL DEFAULT 'General',
      page_url TEXT NOT NULL DEFAULT '/',
      referrer TEXT,
      status VARCHAR(50) NOT NULL DEFAULT 'active',
      ip_address VARCHAR(100),
      user_agent TEXT,
      subscribe_count INT NOT NULL DEFAULT 1,
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    ALTER TABLE newsletter_subscribers ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
    ALTER TABLE newsletter_subscribers ADD COLUMN IF NOT EXISTS subscribe_count INT NOT NULL DEFAULT 1;
    ALTER TABLE newsletter_subscribers ADD COLUMN IF NOT EXISTS status VARCHAR(50) NOT NULL DEFAULT 'active';
    ALTER TABLE newsletter_subscribers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
  `);
  subscribersSchemaReady = true;
}

function authStatus(err: unknown): number {
  const msg = err instanceof Error ? err.message : "";
  if (msg.includes("Forbidden")) return 403;
  if (msg.includes("Unauthorized")) return 401;
  return 500;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    await ensureSubscribersTable();
    const businessScope = await resolveBusinessScopeContext(db);
    const portalNoBiz = isPortalUserWithoutBusiness(user);

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const pageFilter = searchParams.get("page_name")?.trim() || "";
    const statusFilter = searchParams.get("status")?.trim() || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(10, parseInt(searchParams.get("limit") || "25", 10)));
    const offset = (page - 1) * limit;

    const isPlatform = isPlatformAdminUser(user);

    // Build filter conditions
    const conditions: string[] = ["1=1"];
    const params: any[] = [];

    if (portalNoBiz) {
      params.push(String(user.id));
      const uIdx = params.length;
      const userEmail = String((user as any)?.email || "").trim().toLowerCase();
      if (userEmail) {
        params.push(userEmail);
        const eIdx = params.length;
        conditions.push(`(
          COALESCE(metadata, '{}'::jsonb)->>'user_id' = $${uIdx}
          OR COALESCE(metadata, '{}'::jsonb)->>'created_by' = $${uIdx}
          OR LOWER(email) = $${eIdx}
        )`);
      } else {
        conditions.push(`(
          COALESCE(metadata, '{}'::jsonb)->>'user_id' = $${uIdx}
          OR COALESCE(metadata, '{}'::jsonb)->>'created_by' = $${uIdx}
        )`);
      }
    } else if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
      const [bpRes, ppRes, instRes] = await Promise.all([
        db.query(`SELECT id, name, slug FROM business_profiles WHERE id = ANY($1::int[]) OR institution_profile_id = ANY($1::int[])`, [businessScope.scopeIds]).catch(() => ({ rows: [] })),
        db.query(`SELECT id, name, slug FROM professional_profiles WHERE id = ANY($1::int[]) OR institution_profile_id = ANY($1::int[])`, [businessScope.scopeIds]).catch(() => ({ rows: [] })),
        db.query(`SELECT id, name, slug FROM institution_profiles WHERE id = ANY($1::int[])`, [businessScope.scopeIds]).catch(() => ({ rows: [] })),
      ]);

      const businessIds: number[] = Array.from(new Set([...businessScope.scopeIds, ...bpRes.rows.map((r: any) => Number(r.id)).filter(Boolean)]));
      const professionalIds: number[] = ppRes.rows.map((r: any) => Number(r.id)).filter(Boolean);
      const institutionIds: number[] = Array.from(new Set([...businessScope.scopeIds, ...instRes.rows.map((r: any) => Number(r.id)).filter(Boolean)]));

      const names: string[] = [
        businessScope.businessName,
        ...bpRes.rows.map((r: any) => r.name),
        ...ppRes.rows.map((r: any) => r.name),
        ...instRes.rows.map((r: any) => r.name),
      ].filter((v): v is string => typeof v === "string" && v.trim().length > 0);

      const slugs: string[] = [
        ...bpRes.rows.map((r: any) => r.slug && `%${r.slug}%`),
        ...ppRes.rows.map((r: any) => r.slug && `%${r.slug}%`),
        ...instRes.rows.map((r: any) => r.slug && `%${r.slug}%`),
      ].filter((v): v is string => typeof v === "string" && v.trim().length > 0);

      params.push(businessIds.map(String));
      const bsIdx = params.length;
      params.push(institutionIds.map(String));
      const isIdx = params.length;
      params.push(professionalIds.map(String));
      const psIdx = params.length;
      params.push(names);
      const nIdx = params.length;
      params.push(slugs);
      const slIdx = params.length;

      conditions.push(`(
        (COALESCE(metadata, '{}'::jsonb)->>'business_id' = ANY($${bsIdx}))
        OR (COALESCE(metadata, '{}'::jsonb)->>'institution_id' = ANY($${isIdx}))
        OR (COALESCE(metadata, '{}'::jsonb)->>'professional_id' = ANY($${psIdx}))
        OR (cardinality($${slIdx}::text[]) > 0 AND page_url LIKE ANY($${slIdx}))
        OR (cardinality($${nIdx}::text[]) > 0 AND page_name = ANY($${nIdx}))
      )`);
    } else if (!isPlatform && user?.id) {
      const [bpRes, ppRes, instRes] = await Promise.all([
        db.query(`SELECT id, name, slug FROM business_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(`SELECT id, name, slug FROM professional_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(`SELECT id, name, slug FROM institution_profiles WHERE created_by = $1 OR id IN (SELECT institution_id FROM institution_memberships WHERE user_id = $1)`, [user.id]).catch(() => ({ rows: [] })),
      ]);

      const businessIds: number[] = bpRes.rows.map((r: any) => Number(r.id)).filter(Boolean);
      const professionalIds: number[] = ppRes.rows.map((r: any) => Number(r.id)).filter(Boolean);
      const institutionIds: number[] = instRes.rows.map((r: any) => Number(r.id)).filter(Boolean);

      const names: string[] = [
        ...bpRes.rows.map((r: any) => r.name),
        ...ppRes.rows.map((r: any) => r.name),
        ...instRes.rows.map((r: any) => r.name),
      ].filter(Boolean);

      const slugs: string[] = [
        ...bpRes.rows.map((r: any) => r.slug && `%${r.slug}%`),
        ...ppRes.rows.map((r: any) => r.slug && `%${r.slug}%`),
        ...instRes.rows.map((r: any) => r.slug && `%${r.slug}%`),
      ].filter(Boolean);

      const bIdStrings = businessIds.map(String);
      const iIdStrings = institutionIds.map(String);

      params.push(user.id);
      const uIdx = params.length;
      params.push(businessIds);
      const bIdx = params.length;
      params.push(professionalIds);
      const pIdx = params.length;
      params.push(institutionIds);
      const iIdx = params.length;
      params.push(bIdStrings);
      const bsIdx = params.length;
      params.push(iIdStrings);
      const isIdx = params.length;
      params.push(names);
      const nIdx = params.length;
      params.push(slugs);
      const slIdx = params.length;

      conditions.push(`(
        (COALESCE(metadata, '{}'::jsonb)->>'user_id' = $${uIdx}::text)
        OR (COALESCE(metadata, '{}'::jsonb)->>'created_by' = $${uIdx}::text)
        OR (COALESCE(metadata, '{}'::jsonb)->>'business_id' = ANY($${bsIdx}))
        OR (COALESCE(metadata, '{}'::jsonb)->>'institution_id' = ANY($${isIdx}))
        OR (cardinality($${bIdx}::int[]) > 0 AND (page_url LIKE ANY($${slIdx}) OR page_name = ANY($${nIdx})))
        OR (cardinality($${pIdx}::int[]) > 0 AND (page_url LIKE ANY($${slIdx}) OR page_name = ANY($${nIdx})))
        OR (cardinality($${iIdx}::int[]) > 0 AND (page_url LIKE ANY($${slIdx}) OR page_name = ANY($${nIdx})))
      )`);
    }

    if (search) {
      params.push(`%${search.toLowerCase()}%`);
      conditions.push(
        `(LOWER(email) LIKE $${params.length} OR LOWER(page_name) LIKE $${params.length} OR LOWER(page_url) LIKE $${params.length})`
      );
    }

    if (pageFilter && pageFilter !== "all") {
      params.push(pageFilter);
      conditions.push(`page_name = $${params.length}`);
    }

    if (statusFilter && statusFilter !== "all") {
      params.push(statusFilter);
      conditions.push(`status = $${params.length}`);
    }

    const whereClause = conditions.join(" AND ");

    // 1. Fetch KPI Summary (scoped)
    const statsRes = await db.query(`
      SELECT
        COUNT(*) AS total_count,
        COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE) AS today_count,
        COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE - INTERVAL '7 days') AS week_count,
        COUNT(*) FILTER (WHERE status = 'active') AS active_count
      FROM newsletter_subscribers
      WHERE ${whereClause}
    `, params);

    // 2. Fetch Top Pages Breakdown (scoped)
    const topPagesRes = await db.query(`
      SELECT page_name, COUNT(*) as count
      FROM newsletter_subscribers
      WHERE ${whereClause} AND page_name IS NOT NULL AND page_name <> ''
      GROUP BY page_name
      ORDER BY count DESC
      LIMIT 10
    `, params);

    // 3. Fetch list of distinct page names for the dropdown filter (scoped)
    const distinctPagesRes = await db.query(`
      SELECT DISTINCT page_name
      FROM newsletter_subscribers
      WHERE ${whereClause} AND page_name IS NOT NULL AND page_name <> ''
      ORDER BY page_name ASC
    `, params);

    // 4. Fetch Paginated Records
    const countRes = await db.query(
      `SELECT COUNT(*) as total FROM newsletter_subscribers WHERE ${whereClause}`,
      params
    );
    const totalFiltered = parseInt(countRes.rows[0]?.total || "0", 10);

    const listParams = [...params, limit, offset];
    const listRes = await db.query(
      `SELECT id, email, page_name, page_url, referrer, status, subscribe_count, created_at, updated_at
       FROM newsletter_subscribers
       WHERE ${whereClause}
       ORDER BY updated_at DESC, created_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    return NextResponse.json({
      success: true,
      stats: {
        total: Number(statsRes.rows[0]?.total_count || 0),
        today: Number(statsRes.rows[0]?.today_count || 0),
        thisWeek: Number(statsRes.rows[0]?.week_count || 0),
        active: Number(statsRes.rows[0]?.active_count || 0),
      },
      topPages: topPagesRes.rows.map((r) => ({
        page_name: r.page_name,
        count: Number(r.count),
      })),
      distinctPages: distinctPagesRes.rows.map((r) => r.page_name),
      pagination: {
        page,
        limit,
        total: totalFiltered,
        totalPages: Math.ceil(totalFiltered / limit),
      },
      data: listRes.rows,
    });
  } catch (err: any) {
    console.error("[GET /api/platformadmin/subscribers] Error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch subscribers" },
      { status: authStatus(err) }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    await ensureSubscribersTable();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Subscriber ID is required" },
        { status: 400 }
      );
    }

    if (isPortalUserWithoutBusiness(user)) {
      const userEmail = String((user as any)?.email || "").trim().toLowerCase();
      const delRes = await db.query(
        `DELETE FROM newsletter_subscribers
         WHERE id = $1
           AND (
             COALESCE(metadata, '{}'::jsonb)->>'user_id' = $2
             OR COALESCE(metadata, '{}'::jsonb)->>'created_by' = $2
             ${userEmail ? "OR LOWER(email) = $3" : ""}
           )
         RETURNING id`,
        userEmail ? [id, String(user.id), userEmail] : [id, String(user.id)]
      );
      if (delRes.rowCount === 0) {
        return NextResponse.json({ success: false, error: "Forbidden: Cannot delete another user's subscription" }, { status: 403 });
      }
    } else {
      await db.query(`DELETE FROM newsletter_subscribers WHERE id = $1`, [id]);
    }

    return NextResponse.json({
      success: true,
      message: "Subscriber removed successfully",
    });
  } catch (err: any) {
    console.error("[DELETE /api/platformadmin/subscribers] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to delete subscriber" },
      { status: authStatus(err) }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    await ensureSubscribersTable();
    const body = await req.json();
    const { id, status } = body;

    if (!id || !status) {
      return NextResponse.json(
        { success: false, error: "ID and status are required" },
        { status: 400 }
      );
    }

    if (isPortalUserWithoutBusiness(user)) {
      const userEmail = String((user as any)?.email || "").trim().toLowerCase();
      const updRes = await db.query(
        `UPDATE newsletter_subscribers
         SET status = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
           AND (
             COALESCE(metadata, '{}'::jsonb)->>'user_id' = $3
             OR COALESCE(metadata, '{}'::jsonb)->>'created_by' = $3
             ${userEmail ? "OR LOWER(email) = $4" : ""}
           )
         RETURNING id`,
        userEmail ? [status, id, String(user.id), userEmail] : [status, id, String(user.id)]
      );
      if (updRes.rowCount === 0) {
        return NextResponse.json({ success: false, error: "Forbidden: Cannot modify another user's subscription" }, { status: 403 });
      }
    } else {
      await db.query(
        `UPDATE newsletter_subscribers SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [status, id]
      );
    }

    return NextResponse.json({
      success: true,
      message: "Subscriber status updated",
    });
  } catch (err: any) {
    console.error("[PATCH /api/platformadmin/subscribers] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update subscriber status" },
      { status: authStatus(err) }
    );
  }
}
