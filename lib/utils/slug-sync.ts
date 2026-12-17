import type { Pool, PoolClient } from "pg";
import { buildProfessionalSlugBase, slugify } from "@/lib/utils/seo-slug";

type Queryable = Pick<Pool | PoolClient, "query">;

export type UniqueSlugOptions = {
  table: string;
  name: string | null | undefined;
  excludeId?: number | null;
  fallbackPrefix?: string;
  scopeColumn?: string;
  scopeValue?: number | string | null;
  activeFilterSql?: string;
};

/**
 * Generates a clean slug directly from `name` (using `slugify`), appending `-2`, `-3`, ...
 * only when another record in `table` already uses that exact slug.
 */
export async function generateUniqueSlug(
  db: Queryable,
  opts: UniqueSlugOptions
): Promise<string> {
  const base = slugify(opts.name) || `${opts.fallbackPrefix || "item"}-${opts.excludeId || Date.now()}`;
  let candidate = base;
  let suffix = 2;

  while (true) {
    const params: Array<string | number> = [candidate];
    const clauses: string[] = [`LOWER(slug) = LOWER($1)`];

    if (opts.excludeId && Number(opts.excludeId) > 0) {
      params.push(Number(opts.excludeId));
      clauses.push(`id <> $${params.length}`);
    }

    if (opts.scopeColumn && opts.scopeValue !== undefined && opts.scopeValue !== null) {
      params.push(opts.scopeValue);
      clauses.push(`${opts.scopeColumn} = $${params.length}`);
    }

    if (opts.activeFilterSql) {
      clauses.push(opts.activeFilterSql);
    }

    const res = await db.query(
      `SELECT 1 FROM ${opts.table} WHERE ${clauses.join(" AND ")} LIMIT 1`,
      params
    );
    if (res.rows.length === 0) {
      return candidate;
    }

    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

export type UniqueProfessionalSlugOptions = {
  name: string | null | undefined;
  role?: string | null | undefined;
  profession_type?: string | null | undefined;
  designation?: string | null | undefined;
  designation_name?: string | null | undefined;
  role_name?: string | null | undefined;
  title?: string | null | undefined;
  excludeProfId?: number | null;
  excludeUserId?: number | null;
};

/**
 * Generates a unique `/professional/{role}-{name}(-N)?` slug across BOTH
 * `professional_profiles.slug` and `user_profiles.professional_slug` so no
 * two professional/staff profile pages ever share the same URL.
 */
export async function generateUniqueProfessionalSlug(
  db: Queryable,
  opts: UniqueProfessionalSlugOptions
): Promise<string> {
  const base =
    buildProfessionalSlugBase({
      name: opts.name ?? undefined,
      profession_type: (opts.profession_type ?? opts.role) ?? undefined,
      designation: (opts.designation ?? opts.designation_name) ?? undefined,
      professional_title: opts.title ?? undefined,
      role_name: (opts.role_name ?? opts.role) ?? undefined,
    }) || `professional-${opts.excludeProfId || opts.excludeUserId || Date.now()}`;

  let candidate = base;
  let suffix = 2;

  while (true) {
    const excludeProfId = opts.excludeProfId && Number(opts.excludeProfId) > 0 ? Number(opts.excludeProfId) : 0;
    const excludeUserId = opts.excludeUserId && Number(opts.excludeUserId) > 0 ? Number(opts.excludeUserId) : 0;

    const res = await db.query(
      `SELECT 1 FROM (
         SELECT id FROM professional_profiles
          WHERE LOWER(slug) = LOWER($1)
            AND ($2 = 0 OR id <> $2)
         UNION ALL
         SELECT user_id AS id FROM user_profiles
          WHERE LOWER(professional_slug) = LOWER($1)
            AND ($3 = 0 OR user_id <> $3)
       ) dup LIMIT 1`,
      [candidate, excludeProfId, excludeUserId]
    );
    if (res.rows.length === 0) {
      return candidate;
    }

    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

/**
 * Computes and persists `user_profiles.professional_slug` for a user row using their
 * current name and designation/profession/role, ensuring uniqueness across all
 * `professional_profiles` and `user_profiles` records.
 */
export async function syncUserProfessionalSlug(
  db: Queryable,
  userId: number
): Promise<string | null> {
  if (!Number.isFinite(userId) || userId <= 0) return null;

  const userRes = await db.query(
    `SELECT u.id,
            u.full_name,
            COALESCE(d.name, r.name, r_im.name, pp.profession_type) AS role_label,
            pp.id AS prof_id,
            pp.profession_type
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN designations d ON d.id = up.designation_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       LEFT JOIN institution_memberships im ON im.user_id = u.id AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE
       LEFT JOIN roles r_im ON r_im.id = im.role_id
       LEFT JOIN professional_profiles pp ON pp.user_id = u.id
      WHERE u.id = $1
      ORDER BY im.id DESC NULLS LAST
      LIMIT 1`,
    [userId]
  );

  const row = userRes.rows[0] as
    | {
        id: number;
        full_name: string | null;
        role_label: string | null;
        prof_id: number | null;
        profession_type: string | null;
      }
    | undefined;
  if (!row || !row.full_name) return null;

  const uniqueSlug = await generateUniqueProfessionalSlug(db, {
    name: row.full_name,
    profession_type: row.profession_type,
    designation_name: row.role_label,
    excludeProfId: row.prof_id,
    excludeUserId: row.id,
  });

  await db.query(
    `INSERT INTO user_profiles (user_id, professional_slug)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET professional_slug = EXCLUDED.professional_slug`,
    [userId, uniqueSlug]
  );

  return uniqueSlug;
}
