import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/auth";
import { getUserInstitutionIds } from "@/lib/auth/institution-scope";
import { hasPermission, isInstitutionAdminUser, isPlatformAdminUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import { listRolesQuery } from "@/lib/queries/user";

function getErrorMessage(err: unknown) {
  return err instanceof Error ? err.message : "Something went wrong";
}

export async function GET(req: Request) {
  try {
    const currentUser = await requireAdmin(req);
    const url = new URL(req.url);
    const businessTypeIdParam = url.searchParams.get("businessTypeId");
    let businessTypeId = businessTypeIdParam ? Number(businessTypeIdParam) : null;
    const requestedInstId = url.searchParams.get("institutionId")
      ? Number(url.searchParams.get("institutionId"))
      : null;

    let institutionId =
      requestedInstId ??
      currentUser.under_institution_id ??
      (currentUser.memberships?.[0]?.institution_id ?? null);

    if (!institutionId && !isPlatformAdminUser(currentUser)) {
      const dbInstitutionIds = await getUserInstitutionIds(db, currentUser.id);
      institutionId = dbInstitutionIds[0] ?? null;
    }

    // Fallback: if the business/institution profile lacks institution_type_id, match from business_profiles.business_type / category
    if (!businessTypeId && institutionId) {
      const instTypeRes = await db.query<{ institution_type_id: number | null; matched_type_id: number | null }>(
        `
          SELECT
            ip.institution_type_id,
            (
              SELECT it.id
              FROM business_profiles bp
              LEFT JOIN categories c ON c.id = bp.category_id
              INNER JOIN institution_types it
                ON LOWER(TRIM(it.name)) = LOWER(TRIM(COALESCE(NULLIF(bp.business_type, ''), c.name)))
                OR LOWER(TRIM(it.slug)) = LOWER(TRIM(COALESCE(c.slug, '')))
              WHERE bp.institution_profile_id = ip.id
                AND COALESCE(bp.is_active, TRUE) = TRUE
                AND COALESCE(it.is_deleted, FALSE) = FALSE
              ORDER BY bp.id DESC
              LIMIT 1
            ) AS matched_type_id
          FROM institution_profiles ip
          WHERE ip.id = $1
          LIMIT 1
        `,
        [institutionId]
      );
      const row = instTypeRes.rows[0];
      if (row && !row.institution_type_id && row.matched_type_id) {
        businessTypeId = row.matched_type_id;
      }
    }

    const roles = await listRolesQuery(db, institutionId, businessTypeId);
    const canAssignPlatformAdmin = isPlatformAdminUser(currentUser);
    const canAssignInstitutionRoles =
      canAssignPlatformAdmin ||
      isInstitutionAdminUser(currentUser) ||
      hasPermission(currentUser, "managestaff.allstaff.view", { institutionId: institutionId ?? undefined }) ||
      hasPermission(currentUser, "managestaff.allstaff.create", { institutionId: institutionId ?? undefined }) ||
      hasPermission(currentUser, "managestaff.allstaff.view") ||
      hasPermission(currentUser, "managestaff.allstaff.create");
    const assignableRoles = canAssignPlatformAdmin
      ? roles
      : canAssignInstitutionRoles
        ? roles.filter((role) => role.scope_code === "institution")
        : [];

    return NextResponse.json({ data: assignableRoles });
  } catch (err: unknown) {
    const message = getErrorMessage(err);
    if (message === "Forbidden: Admin access required") {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    if (message === "Unauthorized" || message === "User not found") {
      return NextResponse.json({ error: message }, { status: 401 });
    }
    console.error("[GET /api/admin/roles] Error:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
