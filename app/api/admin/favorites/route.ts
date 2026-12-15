import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser, isPortalUserWithoutBusiness } from "@/lib/auth/permissions";
import { ensurePlatformActivitiesTable } from "@/lib/queries/platform-activities";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

export const dynamic = "force-dynamic";

function authStatus(err: unknown): number {
  const msg = err instanceof Error ? err.message : "";
  if (msg.includes("Forbidden")) return 403;
  if (msg.includes("Unauthorized")) return 401;
  return 500;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    await ensurePlatformActivitiesTable();
    const businessScope = await resolveBusinessScopeContext(db);
    const isPlatformAdmin = isPlatformAdminUser(user);
    const portalNoBiz = isPortalUserWithoutBusiness(user);

    const { searchParams } = new URL(req.url);
    const targetType = (searchParams.get("type") || "all").trim().toLowerCase();
    const search = (searchParams.get("search") || "").trim();

    const whereClauses: string[] = [`f.record_type = 'favorite'`];
    const params: any[] = [];

    if (portalNoBiz) {
      params.push(user.id);
      whereClauses.push(`f.user_id = $${params.length}`);
    } else if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
      params.push(businessScope.scopeIds);
      const sIdx = params.length;
      whereClauses.push(`(
        f.business_id = ANY($${sIdx}::int[])
        OR f.institution_id = ANY($${sIdx}::int[])
        OR bp.institution_profile_id = ANY($${sIdx}::int[])
        OR prod.business_profile_id = ANY($${sIdx}::int[])
        OR bprod.business_id = ANY($${sIdx}::int[])
        OR srv.business_profile_id = ANY($${sIdx}::int[])
        OR bsvc.business_id = ANY($${sIdx}::int[])
      )`);
    } else if (!isPlatformAdmin) {
      const [bpRes, ppRes, instRes] = await Promise.all([
        db.query(`SELECT id, institution_profile_id FROM business_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(`SELECT id FROM professional_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
        db.query(
          `SELECT institution_id FROM institution_memberships WHERE user_id = $1
           UNION SELECT id AS institution_id FROM institution_profiles WHERE created_by = $1`,
          [user.id]
        ).catch(() => ({ rows: [] })),
      ]);
      const businessIds = bpRes.rows.map((r: any) => Number(r.id)).filter(Boolean);
      const professionalIds = ppRes.rows.map((r: any) => Number(r.id)).filter(Boolean);
      const institutionIds = Array.from(
        new Set([
          ...bpRes.rows.map((r: any) => Number(r.institution_profile_id)).filter(Boolean),
          ...instRes.rows.map((r: any) => Number(r.institution_id)).filter(Boolean),
        ])
      );

      params.push(user.id);
      const uIdx = params.length;
      params.push(businessIds);
      const bIdx = params.length;
      params.push(professionalIds);
      const pIdx = params.length;
      params.push(institutionIds);
      const iIdx = params.length;

      whereClauses.push(`(
        f.user_id = $${uIdx}
        OR (f.business_id IS NOT NULL AND f.business_id = ANY($${bIdx}::int[]))
        OR (f.professional_id IS NOT NULL AND f.professional_id = ANY($${pIdx}::int[]))
        OR (f.institution_id IS NOT NULL AND f.institution_id = ANY($${iIdx}::int[]))
        OR (prod.business_profile_id IS NOT NULL AND prod.business_profile_id = ANY($${bIdx}::int[]))
        OR (bprod.business_id IS NOT NULL AND bprod.business_id = ANY($${bIdx}::int[]))
        OR (srv.business_profile_id IS NOT NULL AND srv.business_profile_id = ANY($${bIdx}::int[]))
        OR (bsvc.business_id IS NOT NULL AND bsvc.business_id = ANY($${bIdx}::int[]))
      )`);
    }

    if (targetType && targetType !== "all") {
      params.push(targetType);
      whereClauses.push(`LOWER(COALESCE(f.target_type, '')) = $${params.length}`);
    }

    if (search) {
      params.push(`%${search}%`);
      const qIdx = params.length;
      whereClauses.push(`(
        COALESCE(f.title, '') ILIKE $${qIdx}
        OR COALESCE(f.metadata->>'title', '') ILIKE $${qIdx}
        OR COALESCE(bp.name, '') ILIKE $${qIdx}
        OR COALESCE(pp.name, '') ILIKE $${qIdx}
        OR COALESCE(prod.title, '') ILIKE $${qIdx}
        OR COALESCE(bprod.custom_name, '') ILIKE $${qIdx}
        OR COALESCE(srv.title, '') ILIKE $${qIdx}
        OR COALESCE(bsvc.custom_title, '') ILIKE $${qIdx}
        OR COALESCE(prog.title, '') ILIKE $${qIdx}
        OR COALESCE(u.full_name, '') ILIKE $${qIdx}
        OR COALESCE(u.email, '') ILIKE $${qIdx}
      )`);
    }

    const whereSql = `WHERE ${whereClauses.join(" AND ")}`;

    const res = await db.query(
      `SELECT
         f.id,
         f.user_id,
         u.full_name AS user_name,
         u.email AS user_email,
         u.phone AS user_phone,
         COALESCE(NULLIF(LOWER(f.target_type), ''), 'business') AS target_type,
         f.business_id,
         f.professional_id,
         f.product_id,
         f.service_id,
         f.program_id,
         COALESCE(
           NULLIF(f.metadata->>'entity_id', ''),
           COALESCE(f.product_id, f.service_id, f.program_id, f.professional_id, f.business_id)::text
         ) AS entity_id,
         COALESCE(
           NULLIF(f.title, ''),
           NULLIF(f.metadata->>'title', ''),
           prod.title,
           bprod.custom_name,
           srv.title,
           bsvc.custom_title,
           prog.title,
           pp.name,
           bp.name,
           'Saved Item'
         ) AS display_title,
         COALESCE(
           NULLIF(f.metadata->>'subtitle', ''),
           NULLIF(f.metadata->>'business_name', ''),
           bp.name,
           b_prod.name,
           b_srv.name,
           pp.profession_type,
           bp.business_type
         ) AS display_subtitle,
         COALESCE(
           NULLIF(f.metadata->>'image_url', ''),
           prod.image_url,
           bprod.custom_image_url,
           srv.image_url,
           pp.avatar_url,
           bp.logo_url,
           bp.banner_url,
           ip.logo_url
         ) AS display_image,
         COALESCE(
           NULLIF(f.source_url, ''),
           NULLIF(f.metadata->>'target_url', ''),
           CASE
             WHEN f.target_type = 'product' AND f.product_id IS NOT NULL THEN '/products/' || COALESCE(prod.slug, f.product_id::text)
             WHEN f.target_type = 'service' AND f.service_id IS NOT NULL THEN '/services/' || COALESCE(srv.slug, f.service_id::text)
             WHEN f.target_type = 'professional' AND f.professional_id IS NOT NULL THEN '/professional/' || COALESCE(pp.slug, f.professional_id::text)
             WHEN f.business_id IS NOT NULL THEN '/business/' || COALESCE(bp.slug, f.business_id::text)
             ELSE '/explore'
           END
         ) AS target_url,
         COALESCE(f.metadata->>'price', CASE WHEN f.amount > 0 THEN f.amount::text ELSE NULL END) AS price,
         COALESCE(bp.name, b_prod.name, b_srv.name, f.metadata->>'business_name') AS business_name,
         COALESCE(bp.slug, b_prod.slug, b_srv.slug) AS business_slug,
         bp.city AS business_city,
         f.created_at
       FROM platform_activities f
       LEFT JOIN users u ON u.id = f.user_id
       LEFT JOIN business_profiles bp ON bp.id = f.business_id
       LEFT JOIN institution_profiles ip ON ip.id = bp.institution_profile_id
       LEFT JOIN professional_profiles pp ON pp.id = f.professional_id
       LEFT JOIN products prod ON prod.id = f.product_id
       LEFT JOIN business_products bprod ON bprod.id = f.product_id
       LEFT JOIN business_profiles b_prod ON b_prod.id = COALESCE(bprod.business_id, bprod.business_profile_id, prod.business_profile_id)
       LEFT JOIN services srv ON srv.id = f.service_id
       LEFT JOIN business_services bsvc ON bsvc.id = f.service_id
       LEFT JOIN business_profiles b_srv ON b_srv.id = COALESCE(bsvc.business_id, srv.business_profile_id)
       LEFT JOIN institution_programs prog ON prog.id = f.program_id
       ${whereSql}
       ORDER BY f.id DESC
       LIMIT 300`,
      params
    );

    const rows = res.rows;
    const stats = {
      total: rows.length,
      businesses: rows.filter((r) => r.target_type === "business" || r.target_type === "places").length,
      products: rows.filter((r) => r.target_type === "product").length,
      services: rows.filter((r) => r.target_type === "service" || r.target_type === "financial").length,
      otherVerticals: rows.filter(
        (r) => !["business", "places", "product", "service", "financial"].includes(r.target_type)
      ).length,
      uniqueUsers: new Set(rows.map((r) => r.user_id).filter(Boolean)).size,
    };

    return NextResponse.json({
      success: true,
      data: rows,
      stats,
    });
  } catch (err: unknown) {
    console.error("[GET /api/admin/favorites] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load favorites" },
      { status: authStatus(err) }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    await ensurePlatformActivitiesTable();
    const isPlatformAdmin = isPlatformAdminUser(user);
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id || !Number.isInteger(id)) {
      return NextResponse.json({ error: "Valid favorite ID is required" }, { status: 400 });
    }

    if (isPlatformAdmin) {
      await db.query(`DELETE FROM platform_activities WHERE id = $1 AND record_type = 'favorite'`, [id]);
    } else {
      await db.query(
        `DELETE FROM platform_activities WHERE id = $1 AND record_type = 'favorite' AND user_id = $2`,
        [id, user.id]
      );
    }

    return NextResponse.json({ success: true, message: "Favorite removed" });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove favorite" },
      { status: authStatus(err) }
    );
  }
}
