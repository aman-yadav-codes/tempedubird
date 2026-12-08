import type { Pool } from "pg";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { getAuthUser } from "@/lib/auth/auth";
import { isPlatformAdminUser, isPlatformFullAccess } from "@/lib/auth/permissions";

type Queryable = Pick<Pool, "query">;

export type BusinessScopeContext = {
  isBusinessMode: boolean;
  businessId: number | null;
  institutionId: number | null;
  scopeIds: number[];
  businessName: string | null;
  businessSlug?: string | null;
  institutionSlug?: string | null;
  categoryIds: number[];
  businessCategoryIds: number[];
  locationNames: string[];
  countryCodes: string[];
};

export type BusinessScopeResolveOptions = {
  req?: Request | null;
  user?: {
    id?: number | null;
    is_super_admin?: boolean;
    role_codes?: string[];
    permissions?: string[];
    memberships?: Array<{ institution_id?: number | null }>;
  } | null;
  explicitBusinessId?: number | null;
  explicitInstitutionId?: number | null;
};

const EMPTY_SCOPE: BusinessScopeContext = {
  isBusinessMode: false,
  businessId: null,
  institutionId: null,
  scopeIds: [],
  businessName: null,
  businessSlug: null,
  institutionSlug: null,
  categoryIds: [],
  businessCategoryIds: [],
  locationNames: [],
  countryCodes: [],
};

function toPositiveInt(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function getHeaderOrParamId(req: Request | null | undefined, keys: string[]): number | null {
  if (!req) return null;
  for (const key of keys) {
    const headerVal = req.headers.get(key);
    const parsed = toPositiveInt(headerVal);
    if (parsed) return parsed;
  }
  try {
    const url = new URL(req.url);
    for (const key of keys) {
      const paramVal = url.searchParams.get(key);
      const parsed = toPositiveInt(paramVal);
      if (parsed) return parsed;
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

function isWorkspaceReferer(req: Request | null | undefined): boolean {
  const referer = req?.headers.get("referer");
  if (!referer) return false;
  try {
    const path = new URL(referer).pathname;
    return path === "/workspace" || path.startsWith("/workspace/");
  } catch {
    return false;
  }
}

function isPlatformAdminReferer(req: Request | null | undefined): boolean {
  const referer = req?.headers.get("referer");
  if (!referer) return false;
  try {
    const path = new URL(referer).pathname;
    return path === "/platformadmin" || path.startsWith("/platformadmin/");
  } catch {
    return false;
  }
}

function toPositiveInts(values: unknown[]): number[] {
  const out = new Set<number>();
  for (const val of values) {
    if (Array.isArray(val)) {
      for (const item of toPositiveInts(val)) out.add(item);
      continue;
    }
    const n = Number(val);
    if (Number.isInteger(n) && n > 0) out.add(n);
  }
  return Array.from(out);
}

/**
 * Resolves business-mode scoping metadata (categories, locations, linked IDs)
 * from either `.env` dedicated business configuration (`APP_MODE=business`, `BUSINESS_ID`)
 * or an active Workspace / Business Owner / explicit business ID request context.
 */
export async function resolveBusinessScopeContext(
  db: Queryable,
  options?: BusinessScopeResolveOptions,
): Promise<BusinessScopeContext> {
  const config = getFrontendConfig();
  let configuredId: number | null = null;
  let scopedMode = false;

  if (config.mode === "business") {
    scopedMode = true;
    configuredId = toPositiveInt(config.businessId ?? config.institutionId);
  } else if (options?.explicitBusinessId || options?.explicitInstitutionId) {
    configuredId = toPositiveInt(options.explicitBusinessId ?? options.explicitInstitutionId);
    if (configuredId) scopedMode = true;
  } else if (options?.req || options?.user) {
    const req = options.req;
    const actor = options.user ?? (req ? await getAuthUser(req).catch(() => null) : null);
    const isPlatformAdmin = Boolean(actor && (isPlatformAdminUser(actor) || isPlatformFullAccess(actor)));
    const requestedBizId = getHeaderOrParamId(req, ["x-business-id", "businessId", "business_id"]);
    const requestedInstId = getHeaderOrParamId(req, ["x-institution-id", "institutionId", "institution_id"]);
    const workspaceScopeHeader = req?.headers.get("x-workspace-scope") === "1";
    const fromWorkspace = workspaceScopeHeader || isWorkspaceReferer(req);
    const fromPlatformAdminUi = !workspaceScopeHeader && isPlatformAdminReferer(req);

    if (actor?.id && !isPlatformAdmin) {
      // Non-platform-admin users (Business Owners, Institution Admins, Staff) must ALWAYS stay scoped
      scopedMode = true;
      const candidateId = requestedBizId ?? requestedInstId;

      const allowedIds = new Set<number>(
        toPositiveInts((actor.memberships ?? []).map((m) => m.institution_id)),
      );
      try {
        const [ownedBizRes, ownedInstRes] = await Promise.all([
          db.query<{ id: number; institution_profile_id: number | null }>(
            `SELECT id, institution_profile_id
             FROM business_profiles
             WHERE user_id = $1
             ORDER BY COALESCE(is_active, TRUE) DESC, id ASC`,
            [actor.id],
          ),
          db.query<{ id: number }>(
            `SELECT id FROM institution_profiles WHERE user_id = $1 ORDER BY id ASC`,
            [actor.id],
          ),
        ]);
        const primaryOwnedId =
          toPositiveInt(ownedBizRes.rows[0]?.id) ??
          toPositiveInt(ownedInstRes.rows[0]?.id) ??
          Array.from(allowedIds)[0] ??
          null;

        for (const r of ownedBizRes.rows) {
          const bid = toPositiveInt(r.id);
          const iid = toPositiveInt(r.institution_profile_id);
          if (bid) allowedIds.add(bid);
          if (iid) allowedIds.add(iid);
        }
        for (const r of ownedInstRes.rows) {
          const iid = toPositiveInt(r.id);
          if (iid) allowedIds.add(iid);
        }

        configuredId =
          candidateId && allowedIds.has(candidateId) ? candidateId : primaryOwnedId;
      } catch {
        configuredId =
          candidateId && allowedIds.has(candidateId)
            ? candidateId
            : (Array.from(allowedIds)[0] ?? null);
      }
    } else if (!fromPlatformAdminUi && (fromWorkspace || requestedBizId)) {
      const candidateId = requestedBizId ?? requestedInstId;
      if (candidateId) {
        scopedMode = true;
        configuredId = candidateId;
      }
    }
  }

  if (!scopedMode) {
    return EMPTY_SCOPE;
  }

  if (!configuredId) {
    return { ...EMPTY_SCOPE, isBusinessMode: true };
  }

  let bp: Record<string, unknown> | null = null;
  let allScopeRows: Array<{ id: number; institution_profile_id: number | null }> = [];
  try {
    const bpRes = await db.query(
      `SELECT id, institution_profile_id, slug, name, category_id, subcategory_id,
              category_ids, subcategory_ids, country_code, state, city, locality, branches
       FROM business_profiles
       WHERE id = $1 OR institution_profile_id = $1
       ORDER BY (id = $1) DESC`,
      [configuredId],
    );
    allScopeRows = bpRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      institution_profile_id: r.institution_profile_id ? Number(r.institution_profile_id) : null,
    }));
    bp = bpRes.rows[0] ?? null;
  } catch {
    bp = null;
  }

  let ip: Record<string, unknown> | null = null;
  const instLookupId = bp?.institution_profile_id ? Number(bp.institution_profile_id) : configuredId;
  try {
    const ipRes = await db.query(
      `SELECT id, name, slug, city, state, country
       FROM institution_profiles
       WHERE id = $1
       LIMIT 1`,
      [instLookupId],
    );
    ip = ipRes.rows[0] ?? null;
  } catch {
    ip = null;
  }

  const businessId = Number(bp?.id ?? configuredId);
  const institutionId = bp?.institution_profile_id
    ? Number(bp.institution_profile_id)
    : (ip?.id ? Number(ip.id) : null);
  const scopeIds = Array.from(
    new Set(
      [
        businessId,
        institutionId,
        configuredId,
        ...allScopeRows.flatMap((r) => [r.id, r.institution_profile_id]),
      ].filter((v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0)
    ),
  );

  const businessCategoryIds = toPositiveInts([bp?.category_id, bp?.category_ids]);
  const directCatIds = new Set<number>(
    toPositiveInts([bp?.category_id, bp?.subcategory_id, bp?.category_ids, bp?.subcategory_ids]),
  );

  // Also gather category IDs actually used by this business's listings
  const listingQueries = [
    `SELECT category_id, subcategory_id FROM business_products WHERE business_id = ANY($1::int[]) OR business_profile_id = ANY($1::int[])`,
    `SELECT category_id, subcategory_id FROM business_services WHERE business_id = ANY($1::int[])`,
    `SELECT category_id, subcategory_id FROM business_records WHERE business_id = ANY($1::int[]) OR institution_id = ANY($1::int[])`,
  ];
  for (const sql of listingQueries) {
    try {
      const r = await db.query<{ category_id: number | null; subcategory_id: number | null }>(sql, [scopeIds]);
      for (const row of r.rows) {
        if (row.category_id && row.category_id > 0) directCatIds.add(row.category_id);
        if (row.subcategory_id && row.subcategory_id > 0) directCatIds.add(row.subcategory_id);
      }
    } catch {
      // ignore tables missing columns in older schemas
    }
  }

  const locSet = new Set<string>();
  const countrySet = new Set<string>();
  const addLoc = (val: unknown) => {
    const clean = typeof val === "string" ? val.trim() : "";
    if (clean) locSet.add(clean.toLowerCase());
  };
  const addCountry = (val: unknown) => {
    const clean = typeof val === "string" ? val.trim().toUpperCase() : "";
    if (clean) {
      countrySet.add(clean);
      if (clean === "IN") locSet.add("india");
    }
  };

  addCountry(bp?.country_code ?? ip?.country);
  addLoc(bp?.state ?? ip?.state);
  addLoc(bp?.city ?? ip?.city);
  addLoc(bp?.locality);

  if (Array.isArray(bp?.branches)) {
    for (const br of bp.branches as Array<Record<string, unknown>>) {
      addCountry(br?.country_code);
      addLoc(br?.state);
      addLoc(br?.city);
      addLoc(br?.locality);
    }
  }

  try {
    const brRes = await db.query<{
      country_code: string | null;
      state: string | null;
      city: string | null;
      locality: string | null;
    }>(
      `SELECT country_code, state, city, locality
       FROM platform_branches
       WHERE (business_id = ANY($1::int[]) OR institution_id = ANY($1::int[]))
         AND COALESCE(status, 'active') = 'active'`,
      [scopeIds],
    );
    for (const row of brRes.rows) {
      addCountry(row.country_code);
      addLoc(row.state);
      addLoc(row.city);
      addLoc(row.locality);
    }
  } catch {
    // ignore
  }

  return {
    isBusinessMode: true,
    businessId,
    institutionId,
    scopeIds,
    businessName: typeof bp?.name === "string" ? bp.name : (typeof ip?.name === "string" ? ip.name : null),
    businessSlug: typeof bp?.slug === "string" ? bp.slug : null,
    institutionSlug: typeof ip?.slug === "string" ? ip.slug : null,
    categoryIds: Array.from(directCatIds),
    businessCategoryIds,
    locationNames: Array.from(locSet),
    countryCodes: Array.from(countrySet),
  };
}
