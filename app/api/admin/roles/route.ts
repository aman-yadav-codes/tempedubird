import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/auth";
import { getUserInstitutionIds } from "@/lib/auth/institution-scope";
import { hasPermission, isInstitutionAdminUser, isPlatformAdminUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import { listRolesQuery } from "@/lib/queries/user";
import { resolveInstitutionBusinessCategoryScope } from "@/lib/auth/category-business-type-roles";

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

    const categoryIdParam = url.searchParams.get("categoryId");
    const subcategoryIdParam = url.searchParams.get("subcategoryId");
    let categoryId = categoryIdParam ? Number(categoryIdParam) : null;
    let subcategoryId = subcategoryIdParam ? Number(subcategoryIdParam) : null;

    // Resolve businessTypeId + category/subcategory scope from business_profiles / institution_profiles
    if (institutionId && (!businessTypeId || categoryId == null)) {
      const scope = await resolveInstitutionBusinessCategoryScope(db, institutionId);
      if (!businessTypeId && scope.businessTypeId) {
        businessTypeId = scope.businessTypeId;
      }
      if (categoryId == null && scope.categoryId) {
        categoryId = scope.categoryId;
      }
      if (subcategoryId == null && scope.subcategoryId) {
        subcategoryId = scope.subcategoryId;
      }
    }

    const roles = await listRolesQuery(db, institutionId, businessTypeId, {
      categoryId,
      subcategoryId,
    });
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
        ? roles.filter((role) => role.code !== "platform_admin")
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
