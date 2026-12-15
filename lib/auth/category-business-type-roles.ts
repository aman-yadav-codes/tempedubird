import type { QueryResultRow } from "pg";
import { db } from "@/lib/db/db";
import {
  matchCategoryToBusinessTypeId,
  type BusinessTypeRef,
} from "@/lib/auth/business-type-matcher";

export type QueryExecutor = {
  query: <R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[]
  ) => Promise<{ rows: R[] }>;
};

export type CategoryRoleAssignmentRow = {
  id: number;
  name: string;
  code: string;
  scope_code: string;
  scope_name: string;
  is_enabled: boolean;
  source: "subcategory" | "category" | "business_type" | "default";
  updated_at: string | null;
};

export type BusinessCategorySummary = {
  id: number;
  name: string;
  slug: string;
  business_type_id: number | null;
  business_type_name: string | null;
};

export type BusinessSubcategorySummary = {
  id: number;
  name: string;
  slug: string;
  parent_id: number;
};

let schemaEnsurePromise: Promise<void> | null = null;

/**
 * Ensures the `category_business_type_roles` table exists (cached once per runtime).
 */
export async function ensureCategoryBusinessTypeRolesSchema(
  executor: QueryExecutor = db
): Promise<void> {
  if (!schemaEnsurePromise) {
    schemaEnsurePromise = (async () => {
      await executor.query(`
        CREATE TABLE IF NOT EXISTS category_business_type_roles (
          category_id INTEGER NOT NULL,
          subcategory_id INTEGER NOT NULL DEFAULT 0,
          business_type_id INTEGER,
          role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
          is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT NOW(),
          updated_at TIMESTAMP DEFAULT NOW(),
          PRIMARY KEY (category_id, subcategory_id, role_id)
        )
      `);
      await executor.query(`
        CREATE INDEX IF NOT EXISTS idx_cbtr_cat_sub
        ON category_business_type_roles (category_id, subcategory_id)
      `);
      await executor.query(`
        CREATE INDEX IF NOT EXISTS idx_cbtr_bt_role
        ON category_business_type_roles (business_type_id, role_id)
      `);
    })().catch((err) => {
      schemaEnsurePromise = null;
      throw err;
    });
  }
  return schemaEnsurePromise;
}

/**
 * Loads business root categories (mapped to institution_types), subcategories, and business types.
 */
export async function getCategoryAndSubcategoryLists(
  executor: QueryExecutor = db
): Promise<{
  businessTypes: BusinessTypeRef[];
  categories: BusinessCategorySummary[];
  subcategories: BusinessSubcategorySummary[];
}> {
  const [typesRes, catsRes, subcatsRes] = await Promise.all([
    executor.query<BusinessTypeRef>(
      `SELECT id, name, slug FROM institution_types ORDER BY name ASC`
    ),
    executor.query<{ id: number; name: string; slug: string }>(
      `SELECT id, name, slug
       FROM categories
       WHERE category_type = 'business'
         AND parent_id IS NULL
         AND COALESCE(is_active, TRUE) = TRUE
       ORDER BY name ASC`
    ),
    executor.query<BusinessSubcategorySummary>(
      `SELECT id, name, slug, parent_id
       FROM categories
       WHERE category_type = 'business'
         AND parent_id IS NOT NULL
         AND COALESCE(is_active, TRUE) = TRUE
       ORDER BY name ASC`
    ),
  ]);

  const businessTypes = typesRes.rows;
  const categories: BusinessCategorySummary[] = catsRes.rows.map((cat) => {
    const matched = matchCategoryToBusinessTypeId(cat.name, cat.slug, businessTypes);
    return {
      id: Number(cat.id),
      name: cat.name,
      slug: cat.slug,
      business_type_id: matched ? Number(matched.id) : null,
      business_type_name: matched ? matched.name : null,
    };
  });

  const subcategories = subcatsRes.rows.map((s) => ({
    id: Number(s.id),
    name: s.name,
    slug: s.slug,
    parent_id: Number(s.parent_id),
  }));

  return { businessTypes, categories, subcategories };
}

/**
 * Returns a parameterized SQL predicate filtering system roles by:
 * 1) explicit (categoryId, subcategoryId) override when subcategoryId > 0 and rows exist
 * 2) explicit (categoryId, 0) override when categoryId > 0 and rows exist
 * 3) business_type_roles(businessTypeId) when businessTypeId > 0 and rows exist
 * 4) TRUE (all roles enabled by default)
 */
export function buildEffectiveRoleFilterSql(opts: {
  categoryId?: number | null;
  subcategoryId?: number | null;
  businessTypeId?: number | null;
  roleAlias?: string;
  startParamIndex: number;
}): { clause: string; params: number[]; nextParamIndex: number } {
  const catId = opts.categoryId && opts.categoryId > 0 ? Number(opts.categoryId) : 0;
  const subId = opts.subcategoryId && opts.subcategoryId > 0 ? Number(opts.subcategoryId) : 0;
  const btId = opts.businessTypeId && opts.businessTypeId > 0 ? Number(opts.businessTypeId) : 0;
  const alias = opts.roleAlias ?? "r";

  if (catId <= 0 && btId <= 0) {
    return { clause: "TRUE", params: [], nextParamIndex: opts.startParamIndex };
  }

  const pCat = `$${opts.startParamIndex}`;
  const pSub = `$${opts.startParamIndex + 1}`;
  const pBt = `$${opts.startParamIndex + 2}`;

  const clause = `(
    CASE
      WHEN ${pCat}::int > 0 AND ${pSub}::int > 0 AND EXISTS (
        SELECT 1 FROM category_business_type_roles cbtr_s
        WHERE cbtr_s.category_id = ${pCat}::int AND cbtr_s.subcategory_id = ${pSub}::int
      ) THEN EXISTS (
        SELECT 1 FROM category_business_type_roles cbtr_s2
        WHERE cbtr_s2.category_id = ${pCat}::int AND cbtr_s2.subcategory_id = ${pSub}::int
          AND cbtr_s2.role_id = ${alias}.id AND cbtr_s2.is_enabled = TRUE
      )
      WHEN ${pCat}::int > 0 AND EXISTS (
        SELECT 1 FROM category_business_type_roles cbtr_c
        WHERE cbtr_c.category_id = ${pCat}::int AND cbtr_c.subcategory_id = 0
      ) THEN EXISTS (
        SELECT 1 FROM category_business_type_roles cbtr_c2
        WHERE cbtr_c2.category_id = ${pCat}::int AND cbtr_c2.subcategory_id = 0
          AND cbtr_c2.role_id = ${alias}.id AND cbtr_c2.is_enabled = TRUE
      )
      WHEN ${pBt}::int > 0 AND EXISTS (
        SELECT 1 FROM business_type_roles btr_e
        WHERE btr_e.business_type_id = ${pBt}::int
      ) THEN EXISTS (
        SELECT 1 FROM business_type_roles btr_m
        WHERE btr_m.business_type_id = ${pBt}::int
          AND btr_m.role_id = ${alias}.id AND btr_m.is_enabled = TRUE
      )
      ELSE TRUE
    END
  )`;

  return {
    clause,
    params: [catId, subId, btId],
    nextParamIndex: opts.startParamIndex + 3,
  };
}

/**
 * Resolves all active non-platform system roles with their effective `is_enabled` and `source`
 * for the given (categoryId, subcategoryId, businessTypeId).
 */
export async function resolveCategoryRolesWithMeta(opts: {
  categoryId: number;
  subcategoryId: number;
  businessTypeId: number | null;
}): Promise<{
  roles: CategoryRoleAssignmentRow[];
  hasSubcategoryOverride: boolean;
  hasCategoryOverride: boolean;
  hasBusinessTypeConfig: boolean;
}> {
  await ensureCategoryBusinessTypeRolesSchema(db);

  const catId = opts.categoryId > 0 ? opts.categoryId : 0;
  const subId = opts.subcategoryId > 0 ? opts.subcategoryId : 0;
  const btId = opts.businessTypeId && opts.businessTypeId > 0 ? opts.businessTypeId : 0;

  const [countsRes, rolesRes] = await Promise.all([
    db.query<{
      sub_cnt: string;
      cat_cnt: string;
      bt_cnt: string;
    }>(
      `SELECT
         CASE WHEN $1::int > 0 AND $2::int > 0
           THEN (SELECT COUNT(*) FROM category_business_type_roles WHERE category_id = $1 AND subcategory_id = $2)::text
           ELSE '0' END AS sub_cnt,
         CASE WHEN $1::int > 0
           THEN (SELECT COUNT(*) FROM category_business_type_roles WHERE category_id = $1 AND subcategory_id = 0)::text
           ELSE '0' END AS cat_cnt,
         CASE WHEN $3::int > 0
           THEN (SELECT COUNT(*) FROM business_type_roles WHERE business_type_id = $3)::text
           ELSE '0' END AS bt_cnt`,
      [catId, subId, btId]
    ),
    db.query<CategoryRoleAssignmentRow>(
      `SELECT
         r.id,
         r.name,
         r.code,
         CASE WHEN r.scope_id = 1 THEN 'platform' ELSE 'institution' END AS scope_code,
         CASE WHEN r.scope_id = 1 THEN 'Platform' ELSE 'Institution' END AS scope_name,
         CASE
           WHEN $2::int > 0 AND EXISTS (
             SELECT 1 FROM category_business_type_roles WHERE category_id = $1 AND subcategory_id = $2
           ) THEN COALESCE(cbtr_sub.is_enabled, FALSE)
           WHEN $1::int > 0 AND EXISTS (
             SELECT 1 FROM category_business_type_roles WHERE category_id = $1 AND subcategory_id = 0
           ) THEN COALESCE(cbtr_cat.is_enabled, FALSE)
           WHEN $3::int > 0 AND EXISTS (
             SELECT 1 FROM business_type_roles WHERE business_type_id = $3
           ) THEN COALESCE(btr.is_enabled, FALSE)
           ELSE TRUE
         END AS is_enabled,
         CASE
           WHEN $2::int > 0 AND EXISTS (
             SELECT 1 FROM category_business_type_roles WHERE category_id = $1 AND subcategory_id = $2
           ) THEN 'subcategory'
           WHEN $1::int > 0 AND EXISTS (
             SELECT 1 FROM category_business_type_roles WHERE category_id = $1 AND subcategory_id = 0
           ) THEN 'category'
           WHEN $3::int > 0 AND EXISTS (
             SELECT 1 FROM business_type_roles WHERE business_type_id = $3
           ) THEN 'business_type'
           ELSE 'default'
         END AS source,
         COALESCE(cbtr_sub.updated_at, cbtr_cat.updated_at, btr.updated_at)::text AS updated_at
       FROM roles r
       LEFT JOIN category_business_type_roles cbtr_sub
         ON $1::int > 0 AND $2::int > 0
        AND cbtr_sub.category_id = $1 AND cbtr_sub.subcategory_id = $2 AND cbtr_sub.role_id = r.id
       LEFT JOIN category_business_type_roles cbtr_cat
         ON $1::int > 0
        AND cbtr_cat.category_id = $1 AND cbtr_cat.subcategory_id = 0 AND cbtr_cat.role_id = r.id
       LEFT JOIN business_type_roles btr
         ON $3::int > 0
        AND btr.business_type_id = $3 AND btr.role_id = r.id
       WHERE COALESCE(r.is_deleted, FALSE) = FALSE
         AND LOWER(r.code) <> 'platform_admin'
         AND r.institution_id IS NULL
       ORDER BY is_enabled DESC, r.name ASC`,
      [catId, subId, btId]
    ),
  ]);

  const counts = countsRes.rows[0];
  return {
    roles: rolesRes.rows.map((row) => ({
      ...row,
      id: Number(row.id),
      is_enabled: Boolean(row.is_enabled),
    })),
    hasSubcategoryOverride: Number(counts?.sub_cnt || 0) > 0,
    hasCategoryOverride: Number(counts?.cat_cnt || 0) > 0,
    hasBusinessTypeConfig: Number(counts?.bt_cnt || 0) > 0,
  };
}

/**
 * Resolves the effective categoryId, subcategoryId, and businessTypeId for a given institutionId.
 */
export async function resolveInstitutionBusinessCategoryScope(
  executor: QueryExecutor,
  institutionId: number
): Promise<{
  categoryId: number | null;
  subcategoryId: number | null;
  businessTypeId: number | null;
}> {
  if (!institutionId || institutionId <= 0) {
    return { categoryId: null, subcategoryId: null, businessTypeId: null };
  }

  const res = await executor.query<{
    institution_type_id: number | null;
    category_id: number | null;
    subcategory_id: number | null;
    matched_type_id: number | null;
  }>(
    `SELECT
       ip.institution_type_id,
       bp_latest.category_id,
       bp_latest.subcategory_id,
       bp_latest.matched_type_id
     FROM institution_profiles ip
     LEFT JOIN LATERAL (
       SELECT
         bp.category_id,
         bp.subcategory_id,
         (
           SELECT it.id
           FROM institution_types it
           LEFT JOIN categories c ON c.id = bp.category_id
           WHERE COALESCE(it.is_deleted, FALSE) = FALSE
             AND (
               LOWER(TRIM(it.name)) = LOWER(TRIM(COALESCE(NULLIF(bp.business_type, ''), c.name)))
               OR LOWER(TRIM(it.slug)) = LOWER(TRIM(COALESCE(c.slug, '')))
             )
           ORDER BY it.id ASC
           LIMIT 1
         ) AS matched_type_id
       FROM business_profiles bp
       WHERE bp.institution_profile_id = ip.id
         AND COALESCE(bp.is_active, TRUE) = TRUE
       ORDER BY bp.id DESC
       LIMIT 1
     ) bp_latest ON TRUE
     WHERE ip.id = $1
     LIMIT 1`,
    [institutionId]
  );

  const row = res.rows[0];
  if (!row) {
    return { categoryId: null, subcategoryId: null, businessTypeId: null };
  }

  return {
    categoryId: row.category_id ? Number(row.category_id) : null,
    subcategoryId: row.subcategory_id ? Number(row.subcategory_id) : null,
    businessTypeId: row.institution_type_id
      ? Number(row.institution_type_id)
      : row.matched_type_id
        ? Number(row.matched_type_id)
        : null,
  };
}

