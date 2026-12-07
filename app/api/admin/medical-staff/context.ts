import { requireAdmin } from "@/lib/auth/auth";
import { getUserInstitutionIds } from "@/lib/auth/institution-scope";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import type { MedicalScopeFilter } from "@/lib/queries/medical-staff";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

export async function resolveMedicalRequestContext(req: Request) {
  const user = await requireAdmin(req);
  const url = new URL(req.url);
  const isPlatformAdmin = isPlatformAdminUser(user);

  const requestedInstRaw = url.searchParams.get("institutionId") || req.headers.get("x-institution-id");
  const requestedInstId = requestedInstRaw ? Number(requestedInstRaw) : null;

  let institutionId =
    requestedInstId && Number.isFinite(requestedInstId) && requestedInstId > 0
      ? requestedInstId
      : user.under_institution_id ?? user.memberships?.[0]?.institution_id ?? null;

  if (!institutionId && !isPlatformAdmin) {
    const ids = await getUserInstitutionIds(db, user.id);
    institutionId = ids[0] ?? null;
  }

  const businessScope = await resolveBusinessScopeContext(db).catch(() => ({
    isBusinessMode: false,
    scopeIds: [] as number[],
  }));

  const businessIds: number[] = [...(businessScope.scopeIds || [])];
  if (institutionId) {
    const bpRes = await db.query<{ id: number }>(
      `SELECT id FROM business_profiles WHERE institution_profile_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE`,
      [institutionId]
    );
    for (const r of bpRes.rows) {
      if (!businessIds.includes(Number(r.id))) businessIds.push(Number(r.id));
    }
  }

  const primaryBusinessId = businessIds[0] ?? null;
  const scope: MedicalScopeFilter = {
    isPlatformAdmin,
    institutionId: institutionId ? Number(institutionId) : null,
    businessIds,
  };

  return { user, scope, institutionId: scope.institutionId, businessId: primaryBusinessId };
}

export function medicalAuthErrorStatus(err: unknown): number {
  const message = err instanceof Error ? err.message : "";
  if (message.includes("Forbidden")) return 403;
  if (message.includes("Unauthorized") || message === "User not found") return 401;
  return 400;
}
