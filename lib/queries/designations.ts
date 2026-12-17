import { Pool } from "pg";
import { Designation, ListDesignationsOptions, CreateDesignationData } from "@/lib/types/designation";
import {
  ensureCategoryBusinessTypeRolesSchema,
  resolveCategoryRolesWithMeta,
  resolveInstitutionBusinessCategoryScope,
} from "@/lib/auth/category-business-type-roles";

export async function listDesignations(
  db: Pool,
  opts: ListDesignationsOptions = {}
) {
  const search = opts.search?.trim() || "";
  const limit = opts.limit ?? 10;
  const offset = opts.offset ?? 0;
  const numericSearch = /^\d+$/.test(search) ? Number(search) : null;
  const institutionId = Number(opts.institutionId || 0);

  await ensureCategoryBusinessTypeRolesSchema(db).catch(() => {});

  // Resolve activated role names for the specific business type (if institutionId given)
  // or across all business types (`business_type_roles` / `category_business_type_roles`)
  let activatedRoleRows: { id: number; name: string; slug: string; created_at: string }[] = [];
  try {
    if (institutionId > 0) {
      const scope = await resolveInstitutionBusinessCategoryScope(db, institutionId);
      const resolved = await resolveCategoryRolesWithMeta({
        categoryId: scope.categoryId || 0,
        subcategoryId: scope.subcategoryId || 0,
        businessTypeId: scope.businessTypeId,
      });
      activatedRoleRows = resolved.roles
        .filter((r) => r.is_enabled && r.name)
        .map((r) => ({
          id: 1000000 + Number(r.id),
          name: r.name,
          slug: r.code || r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          created_at: r.updated_at || new Date(0).toISOString(),
        }));
    } else {
      const rRes = await db.query<{ id: number; name: string; code: string; created_at: string }>(
        `SELECT r.id, r.name, r.code, COALESCE(r.created_at, NOW())::text AS created_at
         FROM roles r
         WHERE COALESCE(r.is_deleted, FALSE) = FALSE
           AND LOWER(r.code) <> 'platform_admin'
           AND r.institution_id IS NULL
           AND (
             EXISTS (
               SELECT 1 FROM category_business_type_roles cbtr
               WHERE cbtr.role_id = r.id AND cbtr.is_enabled = TRUE
             )
             OR EXISTS (
               SELECT 1 FROM business_type_roles btr
               WHERE btr.role_id = r.id AND btr.is_enabled = TRUE
             )
           )
         ORDER BY r.name ASC`
      );
      activatedRoleRows = rRes.rows.map((r) => ({
        id: 1000000 + Number(r.id),
        name: r.name,
        slug: r.code || r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        created_at: r.created_at,
      }));
    }
  } catch {
    activatedRoleRows = [];
  }

  const desigRes = await db.query<Designation>(
    `SELECT id, name, slug, is_active, is_deleted, created_at
     FROM designations
     WHERE is_deleted = FALSE AND is_active = TRUE
     ORDER BY id ASC, name ASC`
  );

  // Merge designations + activated business-type roles deduplicated case-insensitively
  const mergedMap = new Map<string, Designation>();
  for (const r of activatedRoleRows) {
    const key = r.name.trim().toLowerCase();
    if (!key || mergedMap.has(key)) continue;
    mergedMap.set(key, {
      id: r.id,
      name: r.name.trim(),
      slug: r.slug,
      is_active: true,
      is_deleted: false,
      created_at: r.created_at,
    });
  }
  for (const d of desigRes.rows) {
    const key = (d.name || "").trim().toLowerCase();
    if (!key) continue;
    if (!mergedMap.has(key)) {
      mergedMap.set(key, d);
    }
  }

  const allItems = Array.from(mergedMap.values()).filter((item) => {
    if (!search) return true;
    if (numericSearch !== null) return item.id === numericSearch;
    const s = search.toLowerCase();
    return item.name.toLowerCase().includes(s) || (item.slug || "").toLowerCase().includes(s);
  });

  allItems.sort((a, b) => a.name.localeCompare(b.name));

  return {
    data: allItems.slice(offset, offset + limit),
    total: allItems.length,
  };
}

export async function getDesignationStats(db: Pool) {
  const result = await db.query<{
    total: number;
    active: number;
    disabled: number;
    deleted: number;
  }>(`
    SELECT
      COUNT(*) FILTER (WHERE is_deleted = FALSE)::int AS total,
      COUNT(*) FILTER (
        WHERE is_deleted = FALSE AND is_active = TRUE
      )::int AS active,
      COUNT(*) FILTER (
        WHERE is_deleted = FALSE AND is_active = FALSE
      )::int AS disabled,
      COUNT(*) FILTER (WHERE is_deleted = TRUE)::int AS deleted
    FROM designations
  `);

  return result.rows[0] ?? {
    total: 0,
    active: 0,
    disabled: 0,
    deleted: 0,
  };
}

export async function createDesignation(
  db: Pool,
  data: CreateDesignationData
): Promise<Designation> {
  const result = await db.query(
    `
      INSERT INTO designations (name, slug)
      VALUES ($1, $2)
      RETURNING id, name, slug, is_active, is_deleted, created_at
    `,
    [data.name, data.slug]
  );

  return result.rows[0];
}

export async function updateDesignation(
  db: Pool,
  id: number,
  data: Partial<CreateDesignationData>
): Promise<Designation> {
  const updates: string[] = [];
  const values: Array<number | string> = [id];
  let paramIndex = 2;

  if (data.name !== undefined) {
    updates.push(`name = $${paramIndex++}`);
    values.push(data.name);
  }
  if (data.slug !== undefined) {
    updates.push(`slug = $${paramIndex++}`);
    values.push(data.slug);
  }

  if (updates.length === 0) {
    const result = await db.query(
      "SELECT id, name, slug, is_active, is_deleted, created_at FROM designations WHERE id = $1",
      [id]
    );
    return result.rows[0];
  }

  const result = await db.query(
    `
      UPDATE designations
      SET ${updates.join(", ")}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id, name, slug, is_active, is_deleted, created_at
    `,
    values
  );

  return result.rows[0];
}

export async function deleteDesignation(db: Pool, id: number): Promise<void> {
  await db.query(
    `
      UPDATE designations
      SET is_deleted = TRUE, deleted_at = CURRENT_TIMESTAMP
      WHERE id = $1
    `,
    [id]
  );
}

export async function toggleDesignationStatus(
  db: Pool,
  id: number,
  isActive: boolean
): Promise<Designation> {
  const result = await db.query(
    `
      UPDATE designations
      SET is_active = $1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING id, name, slug, is_active, is_deleted, created_at
    `,
    [isActive, id]
  );

  return result.rows[0];
}
