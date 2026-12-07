import type { Pool } from "pg";
import { getFrontendConfig } from "@/lib/config/frontend-config";

type Queryable = Pick<Pool, "query">;

export type BusinessScopeContext = {
  isBusinessMode: boolean;
  businessId: number | null;
  institutionId: number | null;
  scopeIds: number[];
  businessName: string | null;
  categoryIds: number[];
  businessCategoryIds: number[];
  locationNames: string[];
  countryCodes: string[];
};

const EMPTY_SCOPE: BusinessScopeContext = {
  isBusinessMode: false,
  businessId: null,
  institutionId: null,
  scopeIds: [],
  businessName: null,
  categoryIds: [],
  businessCategoryIds: [],
  locationNames: [],
  countryCodes: [],
};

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
 * from the active environment configuration (`APP_MODE=business`, `BUSINESS_ID`).
 */
export async function resolveBusinessScopeContext(
  db: Queryable,
): Promise<BusinessScopeContext> {
  const config = getFrontendConfig();
  if (config.mode !== "business") {
    return EMPTY_SCOPE;
  }

  const configuredId = config.businessId ?? config.institutionId;
  if (!configuredId || !Number.isInteger(configuredId) || configuredId <= 0) {
    return { ...EMPTY_SCOPE, isBusinessMode: true };
  }

  let bp: Record<string, unknown> | null = null;
  let allScopeRows: Array<{ id: number; institution_profile_id: number | null }> = [];
  try {
    const bpRes = await db.query(
      `SELECT id, institution_profile_id, name, category_id, subcategory_id,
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

  const businessId = Number(bp?.id ?? configuredId);
  const institutionId = bp?.institution_profile_id ? Number(bp.institution_profile_id) : null;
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

  addCountry(bp?.country_code);
  addLoc(bp?.state);
  addLoc(bp?.city);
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
    businessName: typeof bp?.name === "string" ? bp.name : null,
    categoryIds: Array.from(directCatIds),
    businessCategoryIds,
    locationNames: Array.from(locSet),
    countryCodes: Array.from(countrySet),
  };
}
