import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { getAllowedInstitutionIds, getUserInstitutionIds } from "@/lib/auth/institution-scope";
import { isPlatformAdminUser, NON_STAFF_ROLE_CODES_SQL } from "@/lib/auth/permissions";

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    const url = new URL(req.url);
    const scopeMine = url.searchParams.get("scope") === "mine";
    const isPlatformAdmin = Boolean(
      user && !scopeMine && isPlatformAdminUser(user)
    );

    let allowedIds = user ? getAllowedInstitutionIds(user) : null;

    if (user && allowedIds) {
      if (allowedIds.length === 0) {
        const dbIds = await getUserInstitutionIds(db, user.id);
        allowedIds = dbIds;
      }
    }

    let res;
    if (!isPlatformAdmin && user) {
      // Institution admin or non-platform admin: strictly return only institutions
      // that this institution admin has added (created_by) or has active membership in
      if (allowedIds && allowedIds.length > 0) {
        res = await db.query(
          `
          SELECT 
            ip.id,
            COALESCE(ip.name, ip.slug) as name,
            ip.slug,
            COALESCE(
              NULLIF(TRIM(ip.logo_url), ''),
              (
                SELECT NULLIF(TRIM(bp.logo_url), '')
                FROM business_profiles bp
                WHERE (bp.institution_profile_id = ip.id OR bp.id = ip.id)
                  AND NULLIF(TRIM(bp.logo_url), '') IS NOT NULL
                ORDER BY COALESCE(bp.is_active, TRUE) DESC, bp.id ASC
                LIMIT 1
              )
            ) as logo_url,
            it.name as type_name,
            (SELECT bp.slug FROM business_profiles bp
             WHERE COALESCE(bp.is_active, TRUE) = TRUE
               AND (
                 bp.institution_profile_id = ip.id
                 OR (NULLIF(TRIM(ip.slug), '') IS NOT NULL AND LOWER(bp.slug) = LOWER(ip.slug))
                 OR (bp.user_id = ip.created_by AND LOWER(TRIM(bp.name)) = LOWER(TRIM(ip.name)))
               )
             ORDER BY (bp.institution_profile_id = ip.id) DESC, (LOWER(bp.slug) = LOWER(ip.slug)) DESC, bp.id DESC
             LIMIT 1) as business_slug,
            (SELECT pp.slug FROM professional_profiles pp
             WHERE COALESCE(pp.is_active, TRUE) = TRUE
               AND (
                 pp.institution_profile_id = ip.id
                 OR (NULLIF(TRIM(ip.slug), '') IS NOT NULL AND LOWER(pp.slug) = LOWER(ip.slug))
                 OR (pp.user_id = ip.created_by AND LOWER(TRIM(pp.name)) = LOWER(TRIM(ip.name)))
               )
             ORDER BY (pp.institution_profile_id = ip.id) DESC, (LOWER(pp.slug) = LOWER(ip.slug)) DESC, pp.id DESC
             LIMIT 1) as professional_slug
          FROM institution_profiles ip
          LEFT JOIN institution_types it ON it.id = ip.institution_type_id
          WHERE COALESCE(ip.is_active, TRUE) = TRUE
            AND COALESCE(ip.is_deleted, FALSE) = FALSE
            AND (
              ip.created_by = $2
              OR EXISTS (
                SELECT 1 FROM institution_memberships im
                LEFT JOIN roles r ON r.id = im.role_id
                WHERE im.institution_id = ip.id
                  AND im.user_id = $2
                  AND im.is_active = TRUE
                  AND COALESCE(im.is_deleted, FALSE) = FALSE
                  AND LOWER(COALESCE(r.code, '')) NOT IN (${NON_STAFF_ROLE_CODES_SQL})
              )
              OR (
                ip.id = ANY($1::int[])
                AND NOT EXISTS (
                  SELECT 1 FROM institution_memberships im2
                  LEFT JOIN roles r2 ON r2.id = im2.role_id
                  WHERE im2.institution_id = ip.id
                    AND im2.user_id = $2
                    AND LOWER(COALESCE(r2.code, '')) IN (${NON_STAFF_ROLE_CODES_SQL})
                )
              )
            )
          ORDER BY ip.name ASC
          `,
          [allowedIds, user.id]
        );
      } else {
        res = await db.query(
          `
          SELECT 
            ip.id,
            COALESCE(ip.name, ip.slug) as name,
            ip.slug,
            COALESCE(
              NULLIF(TRIM(ip.logo_url), ''),
              (
                SELECT NULLIF(TRIM(bp.logo_url), '')
                FROM business_profiles bp
                WHERE (bp.institution_profile_id = ip.id OR bp.id = ip.id)
                  AND NULLIF(TRIM(bp.logo_url), '') IS NOT NULL
                ORDER BY COALESCE(bp.is_active, TRUE) DESC, bp.id ASC
                LIMIT 1
              )
            ) as logo_url,
            it.name as type_name,
            (SELECT bp.slug FROM business_profiles bp
             WHERE COALESCE(bp.is_active, TRUE) = TRUE
               AND (
                 bp.institution_profile_id = ip.id
                 OR (NULLIF(TRIM(ip.slug), '') IS NOT NULL AND LOWER(bp.slug) = LOWER(ip.slug))
                 OR (bp.user_id = ip.created_by AND LOWER(TRIM(bp.name)) = LOWER(TRIM(ip.name)))
               )
             ORDER BY (bp.institution_profile_id = ip.id) DESC, (LOWER(bp.slug) = LOWER(ip.slug)) DESC, bp.id DESC
             LIMIT 1) as business_slug,
            (SELECT pp.slug FROM professional_profiles pp
             WHERE COALESCE(pp.is_active, TRUE) = TRUE
               AND (
                 pp.institution_profile_id = ip.id
                 OR (NULLIF(TRIM(ip.slug), '') IS NOT NULL AND LOWER(pp.slug) = LOWER(ip.slug))
                 OR (pp.user_id = ip.created_by AND LOWER(TRIM(pp.name)) = LOWER(TRIM(ip.name)))
               )
             ORDER BY (pp.institution_profile_id = ip.id) DESC, (LOWER(pp.slug) = LOWER(ip.slug)) DESC, pp.id DESC
             LIMIT 1) as professional_slug
          FROM institution_profiles ip
          LEFT JOIN institution_types it ON it.id = ip.institution_type_id
          WHERE COALESCE(ip.is_active, TRUE) = TRUE
            AND COALESCE(ip.is_deleted, FALSE) = FALSE
            AND (
              ip.created_by = $1
              OR EXISTS (
                SELECT 1 FROM institution_memberships im
                LEFT JOIN roles r ON r.id = im.role_id
                WHERE im.institution_id = ip.id
                  AND im.user_id = $1
                  AND im.is_active = TRUE
                  AND COALESCE(im.is_deleted, FALSE) = FALSE
                  AND LOWER(COALESCE(r.code, '')) NOT IN (${NON_STAFF_ROLE_CODES_SQL})
              )
            )
          ORDER BY ip.name ASC
          `,
          [user.id]
        );
      }
    } else {
      // Platform admin: return all active institutions
      res = await db.query(`
        SELECT 
          ip.id,
          COALESCE(ip.name, ip.slug) as name,
          ip.slug,
          ip.logo_url,
          it.name as type_name,
          (SELECT bp.slug FROM business_profiles bp
           WHERE COALESCE(bp.is_active, TRUE) = TRUE
             AND (
               bp.institution_profile_id = ip.id
               OR (NULLIF(TRIM(ip.slug), '') IS NOT NULL AND LOWER(bp.slug) = LOWER(ip.slug))
               OR (bp.user_id = ip.created_by AND LOWER(TRIM(bp.name)) = LOWER(TRIM(ip.name)))
             )
           ORDER BY (bp.institution_profile_id = ip.id) DESC, (LOWER(bp.slug) = LOWER(ip.slug)) DESC, bp.id DESC
           LIMIT 1) as business_slug,
          (SELECT pp.slug FROM professional_profiles pp
           WHERE COALESCE(pp.is_active, TRUE) = TRUE
             AND (
               pp.institution_profile_id = ip.id
               OR (NULLIF(TRIM(ip.slug), '') IS NOT NULL AND LOWER(pp.slug) = LOWER(pp.slug))
               OR (pp.user_id = ip.created_by AND LOWER(TRIM(pp.name)) = LOWER(TRIM(ip.name)))
             )
           ORDER BY (pp.institution_profile_id = ip.id) DESC, (LOWER(pp.slug) = LOWER(ip.slug)) DESC, pp.id DESC
           LIMIT 1) as professional_slug
        FROM institution_profiles ip
        LEFT JOIN institution_types it ON it.id = ip.institution_type_id
        WHERE COALESCE(ip.is_active, TRUE) = TRUE
          AND COALESCE(ip.is_deleted, FALSE) = FALSE
        ORDER BY ip.name ASC
      `);
    }

    const institutions = res.rows.map((row: any) => {
      let storefront_url = row.slug ? `/institutes/${row.slug}` : `/institutes/${row.id}`;
      if (row.business_slug) {
        storefront_url = `/business/${row.business_slug}`;
      } else if (row.professional_slug) {
        storefront_url = `/professional/${row.professional_slug}`;
      }
      return {
        ...row,
        storefront_url,
      };
    });

    return NextResponse.json({ institutions });
  } catch (err: any) {
    console.error("GET /api/admin/institutions/options error:", err);
    return NextResponse.json({ error: err.message || "Failed to fetch institutions" }, { status: 500 });
  }
}

