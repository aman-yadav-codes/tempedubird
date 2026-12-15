import { db } from "@/lib/db/db";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { isPlatformAdminUser, NON_STAFF_ROLE_CODES_SQL } from "@/lib/auth/permissions";

export type ScopedCompanyBusinessContext = {
  businessId: number | null;
  institutionId: number | null;
  businessProfileId: number | null;
  isWorkspaceRequest: boolean;
};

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
      WHERE id = $1 AND created_by = $2 AND COALESCE(is_deleted, FALSE) = FALSE
     UNION ALL
     SELECT 1 FROM institution_memberships im
      LEFT JOIN roles r ON r.id = im.role_id
      LEFT JOIN business_profiles bp ON bp.institution_profile_id = im.institution_id
      WHERE im.user_id = $2
        AND im.is_active = TRUE
        AND COALESCE(im.is_deleted, FALSE) = FALSE
        AND (im.institution_id = $1 OR bp.id = $1)
        AND LOWER(COALESCE(r.code, '')) NOT IN (${NON_STAFF_ROLE_CODES_SQL})
     LIMIT 1`,
    [candidateId, userId]
  );
  return res.rows.length > 0;
}

async function resolvePairFromCandidateId(
  candidateId: number,
  userId: number | null,
  isPlatformAdmin: boolean
): Promise<{ businessId: number; institutionId: number | null; businessProfileId: number | null }> {
  const ipRes = await db.query<{ id: number }>(
    `SELECT id FROM institution_profiles WHERE id = $1 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1`,
    [candidateId]
  );
  if (ipRes.rows.length > 0) {
    const bpByInst = await db.query<{ id: number }>(
      `SELECT id FROM business_profiles
       WHERE institution_profile_id = $1
       ORDER BY COALESCE(is_active, TRUE) DESC, id DESC
       LIMIT 1`,
      [candidateId]
    );
    return {
      businessId: candidateId,
      institutionId: candidateId,
      businessProfileId: bpByInst.rows[0]?.id ?? null,
    };
  }

  const bpRes = await db.query<{ id: number; institution_profile_id: number | null }>(
    `SELECT id, institution_profile_id FROM business_profiles
     WHERE id = $1
       AND ($2::boolean = TRUE OR user_id = $3 OR institution_profile_id IS NOT NULL)
     ORDER BY id DESC
     LIMIT 1`,
    [candidateId, isPlatformAdmin, userId]
  );
  if (bpRes.rows.length > 0) {
    return {
      businessId: candidateId,
      institutionId: bpRes.rows[0].institution_profile_id ?? null,
      businessProfileId: bpRes.rows[0].id,
    };
  }

  const profRes = await db.query<{ id: number; institution_profile_id: number | null; business_profile_id: number | null }>(
    `SELECT id, institution_profile_id, business_profile_id FROM professional_profiles
     WHERE (id = $1 OR institution_profile_id = $1 OR business_profile_id = $1)
       AND ($2::boolean = TRUE OR user_id = $3)
     ORDER BY id DESC
     LIMIT 1`,
    [candidateId, isPlatformAdmin, userId]
  );
  if (profRes.rows.length > 0) {
    return {
      businessId: profRes.rows[0].institution_profile_id ?? candidateId,
      institutionId: profRes.rows[0].institution_profile_id ?? null,
      businessProfileId: profRes.rows[0].business_profile_id ?? null,
    };
  }

  return {
    businessId: candidateId,
    institutionId: candidateId,
    businessProfileId: null,
  };
}

export async function resolveScopedCompanyBusinessContext(
  req: Request,
  user?: any,
  body?: Record<string, unknown>
): Promise<ScopedCompanyBusinessContext> {
  const url = new URL(req.url);
  const scope = url.searchParams.get("scope") || (body?.scope ? String(body.scope) : null);
  const mode = url.searchParams.get("mode") || (body?.mode ? String(body.mode) : null);
  const isExplicitNew =
    url.searchParams.get("new") === "1" ||
    body?.new === true ||
    body?.new === "1";
  const isPlatformAdmin = isPlatformAdminUser(user);
  const isWorkspaceRequest = scope === "workspace" || mode === "create" || isExplicitNew || !isPlatformAdmin;

  if (isExplicitNew) {
    return {
      businessId: null,
      institutionId: null,
      businessProfileId: null,
      isWorkspaceRequest: true,
    };
  }

  if (mode === "create" && isPlatformAdmin) {
    return {
      businessId: null,
      institutionId: null,
      businessProfileId: null,
      isWorkspaceRequest: true,
    };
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
        const pair = await resolvePairFromCandidateId(
          candidateId,
          user?.id ? Number(user.id) : null,
          isPlatformAdmin
        );
        return {
          ...pair,
          isWorkspaceRequest,
        };
      }
    }
  }

  const config = getFrontendConfig();
  if (config.mode === "business" && config.businessId) {
    const pair = await resolvePairFromCandidateId(
      config.businessId,
      user?.id ? Number(user.id) : null,
      isPlatformAdmin
    );
    return { ...pair, isWorkspaceRequest };
  }

  if (user?.id && !isPlatformAdmin) {
    // Prefer managed institution memberships first, then owned institution/business/professional profiles
    const createdInst = await db.query<{ inst_id: number; bp_id: number | null }>(
      `SELECT ip.id AS inst_id, bp.id AS bp_id
       FROM institution_profiles ip
       LEFT JOIN business_profiles bp ON bp.institution_profile_id = ip.id
       WHERE ip.created_by = $1 AND COALESCE(ip.is_deleted, FALSE) = FALSE
       ORDER BY ip.id DESC
       LIMIT 1`,
      [user.id]
    );
    if (createdInst.rows.length > 0) {
      return {
        businessId: Number(createdInst.rows[0].inst_id),
        institutionId: Number(createdInst.rows[0].inst_id),
        businessProfileId: createdInst.rows[0].bp_id ? Number(createdInst.rows[0].bp_id) : null,
        isWorkspaceRequest,
      };
    }

    const userBiz = await db.query<{ id: number; institution_profile_id: number | null }>(
      `SELECT id, institution_profile_id FROM business_profiles
       WHERE user_id = $1 AND COALESCE(is_active, TRUE) = TRUE
       ORDER BY id DESC
       LIMIT 1`,
      [user.id]
    );
    if (userBiz.rows.length > 0) {
      const instId = userBiz.rows[0].institution_profile_id ? Number(userBiz.rows[0].institution_profile_id) : null;
      const bpId = Number(userBiz.rows[0].id);
      return {
        businessId: instId ?? bpId,
        institutionId: instId,
        businessProfileId: bpId,
        isWorkspaceRequest,
      };
    }

    const profBiz = await db.query<{ id: number; institution_profile_id: number | null; business_profile_id: number | null }>(
      `SELECT id, institution_profile_id, business_profile_id
       FROM professional_profiles
       WHERE user_id = $1 AND COALESCE(is_active, TRUE) = TRUE
       ORDER BY id DESC
       LIMIT 1`,
      [user.id]
    );
    if (profBiz.rows.length > 0) {
      const instId = profBiz.rows[0].institution_profile_id ? Number(profBiz.rows[0].institution_profile_id) : null;
      const bpId = profBiz.rows[0].business_profile_id ? Number(profBiz.rows[0].business_profile_id) : null;
      return {
        businessId: instId ?? bpId ?? Number(profBiz.rows[0].id),
        institutionId: instId,
        businessProfileId: bpId,
        isWorkspaceRequest,
      };
    }

    const instBiz = await db.query<{ inst_id: number; bp_id: number | null }>(
      `SELECT ip.id AS inst_id, bp.id AS bp_id
       FROM institution_memberships im
       JOIN institution_profiles ip ON ip.id = im.institution_id
       LEFT JOIN roles r ON r.id = im.role_id
       LEFT JOIN business_profiles bp ON bp.institution_profile_id = ip.id
       WHERE im.user_id = $1
         AND im.is_active = TRUE
         AND COALESCE(im.is_deleted, FALSE) = FALSE
         AND COALESCE(ip.is_deleted, FALSE) = FALSE
         AND LOWER(COALESCE(r.code, '')) NOT IN (${NON_STAFF_ROLE_CODES_SQL})
       ORDER BY im.id DESC
       LIMIT 1`,
      [user.id]
    );
    if (instBiz.rows.length > 0) {
      return {
        businessId: Number(instBiz.rows[0].inst_id),
        institutionId: Number(instBiz.rows[0].inst_id),
        businessProfileId: instBiz.rows[0].bp_id ? Number(instBiz.rows[0].bp_id) : null,
        isWorkspaceRequest,
      };
    }
  }

  return {
    businessId: null,
    institutionId: null,
    businessProfileId: null,
    isWorkspaceRequest,
  };
}

export async function resolveScopedCompanyBusinessId(
  req: Request,
  user?: any,
  body?: Record<string, unknown>
): Promise<{ businessId: number | null; isWorkspaceRequest: boolean }> {
  const ctx = await resolveScopedCompanyBusinessContext(req, user, body);
  return {
    businessId: ctx.businessId,
    isWorkspaceRequest: ctx.isWorkspaceRequest,
  };
}
