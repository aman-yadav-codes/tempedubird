import { db } from "@/lib/db/db";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { isPlatformAdminUser } from "@/lib/auth/permissions";

export async function userOwnsOrBelongsToCompanyBusiness(
  userId: number,
  candidateId: number
): Promise<boolean> {
  if (!userId || !candidateId) return false;
  const res = await db.query(
    `SELECT 1 FROM business_profiles
      WHERE (id = $1 OR institution_profile_id = $1) AND user_id = $2
     UNION ALL
     SELECT 1 FROM professional_profiles
      WHERE (id = $1 OR institution_profile_id = $1 OR business_profile_id = $1) AND user_id = $2
     UNION ALL
     SELECT 1 FROM institution_profiles
      WHERE id = $1 AND created_by = $2
     UNION ALL
     SELECT 1 FROM institution_memberships im
      LEFT JOIN business_profiles bp ON bp.institution_profile_id = im.institution_id
      WHERE im.user_id = $2 AND im.is_active = TRUE
        AND (im.institution_id = $1 OR bp.id = $1)
     LIMIT 1`,
    [candidateId, userId]
  );
  return res.rows.length > 0;
}

export async function resolveScopedCompanyBusinessId(
  req: Request,
  user?: any,
  body?: Record<string, unknown>
): Promise<{ businessId: number | null; isWorkspaceRequest: boolean }> {
  const url = new URL(req.url);
  const scope = url.searchParams.get("scope") || (body?.scope ? String(body.scope) : null);
  const mode = url.searchParams.get("mode") || (body?.mode ? String(body.mode) : null);
  const isPlatformAdmin = isPlatformAdminUser(user);
  const isWorkspaceRequest = scope === "workspace" || mode === "create" || !isPlatformAdmin;

  if (mode === "create") {
    return { businessId: null, isWorkspaceRequest: true };
  }

  const candidates = [
    url.searchParams.get("businessId"),
    url.searchParams.get("business_id"),
    url.searchParams.get("institutionId"),
    url.searchParams.get("institution_id"),
    req.headers.get("x-business-id"),
    req.headers.get("x-institution-id"),
    body?.business_id !== undefined ? String(body.business_id) : null,
    body?.institution_id !== undefined ? String(body.institution_id) : null,
  ];

  for (const val of candidates) {
    if (val && /^\d+$/.test(val.trim()) && Number(val.trim()) > 0) {
      const candidateId = Number(val.trim());
      if (
        isPlatformAdmin ||
        (user?.id && (await userOwnsOrBelongsToCompanyBusiness(Number(user.id), candidateId)))
      ) {
        return { businessId: candidateId, isWorkspaceRequest };
      }
    }
  }

  const config = getFrontendConfig();
  if (config.mode === "business" && config.businessId) {
    return { businessId: config.businessId, isWorkspaceRequest };
  }

  if (user?.id && !isPlatformAdmin) {
    const userBiz = await db.query(
      `SELECT id FROM business_profiles WHERE user_id = $1 ORDER BY id DESC LIMIT 1`,
      [user.id]
    );
    if (userBiz.rows.length > 0) {
      return { businessId: Number(userBiz.rows[0].id), isWorkspaceRequest };
    }
    const profBiz = await db.query(
      `SELECT COALESCE(institution_profile_id, id) AS resolved_id
       FROM professional_profiles WHERE user_id = $1 ORDER BY id DESC LIMIT 1`,
      [user.id]
    );
    if (profBiz.rows.length > 0) {
      return { businessId: Number(profBiz.rows[0].resolved_id), isWorkspaceRequest };
    }
    const instBiz = await db.query(
      `SELECT COALESCE(bp.id, ip.id) AS resolved_id
       FROM institution_memberships im
       JOIN institution_profiles ip ON ip.id = im.institution_id
       LEFT JOIN business_profiles bp ON bp.institution_profile_id = ip.id
       WHERE im.user_id = $1 AND im.is_active = TRUE
       LIMIT 1`,
      [user.id]
    );
    if (instBiz.rows.length > 0) {
      return { businessId: Number(instBiz.rows[0].resolved_id), isWorkspaceRequest };
    }
  }

  return { businessId: null, isWorkspaceRequest };
}
