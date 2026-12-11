import { ensureSystemModulesSynced } from "@/lib/auth/system-modules-catalog";
import { resolveCategoryForBusinessType } from "@/lib/auth/business-type-matcher";

export type AccessLevel = "none" | "view" | "edit";

export type Queryable = {
  query: <T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
  ) => Promise<{ rows: T[] }>;
};

export type RoleModuleItem = {
  id: number;
  module_key: string;
  module_name: string;
  parent_module_id: number | null;
  route: string;
  icon: string;
  display_order: number;
  description: string;
  status: string;
  is_enabled: boolean;
  access_level: AccessLevel;
  business_type_enabled: boolean;
  platform_default: AccessLevel | null;
  category_default: AccessLevel | null;
  subcategory_default: AccessLevel | null;
  institution_override: AccessLevel | null;
  employee_override: AccessLevel | null;
  children_count?: number;
  children?: RoleModuleItem[];
};

const LEVEL_RANK: Record<AccessLevel, number> = {
  none: 0,
  view: 1,
  edit: 2,
};

const ROLE_ACCESS_EXCLUDED_MODULE_KEYS = [
  "categories",
  "master_catalogs",
  "master_data",
  "business_type_access",
  "users_accounts",
] as const;

const ROLE_ACCESS_EXCLUDED_ROUTES = [
  "/admin/business-type-access",
  "/platformadmin/business-type-access",
] as const;

export function normalizeAccessLevel(
  level?: string | null,
  isEnabledFallback?: boolean | null,
): AccessLevel {
  if (level === "edit" || level === "view" || level === "none") return level;
  if (isEnabledFallback === true) return "edit";
  return "none";
}

export function maxAccessLevel(a: AccessLevel, b: AccessLevel): AccessLevel {
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}

let schemaEnsurePromise: Promise<void> | null = null;

/**
 * Ensures the role & employee module/section access tables exist with category/subcategory
 * scoping and 3-tier access levels ('none' | 'view' | 'edit') without altering core CRM tables.
 */
export async function ensureRoleModuleAccessSchema(db: Queryable): Promise<void> {
  if (!schemaEnsurePromise) {
    schemaEnsurePromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS role_module_access (
          category_id INTEGER NOT NULL DEFAULT 0,
          subcategory_id INTEGER NOT NULL DEFAULT 0,
          role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
          module_id INTEGER NOT NULL REFERENCES system_modules(id) ON DELETE CASCADE,
          is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
          access_level TEXT NOT NULL DEFAULT 'none' CHECK (access_level IN ('none', 'view', 'edit')),
          updated_by INTEGER,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          PRIMARY KEY (category_id, subcategory_id, role_id, module_id)
        );

        CREATE TABLE IF NOT EXISTS institution_role_module_access (
          institution_id INTEGER NOT NULL REFERENCES institution_profiles(id) ON DELETE CASCADE,
          role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
          module_id INTEGER NOT NULL REFERENCES system_modules(id) ON DELETE CASCADE,
          is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
          access_level TEXT NOT NULL DEFAULT 'none' CHECK (access_level IN ('none', 'view', 'edit')),
          updated_by INTEGER,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          PRIMARY KEY (institution_id, role_id, module_id)
        );

        CREATE TABLE IF NOT EXISTS institution_user_module_access (
          institution_id INTEGER NOT NULL REFERENCES institution_profiles(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          module_id INTEGER NOT NULL REFERENCES system_modules(id) ON DELETE CASCADE,
          is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
          access_level TEXT NOT NULL DEFAULT 'none' CHECK (access_level IN ('none', 'view', 'edit')),
          updated_by INTEGER,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          PRIMARY KEY (institution_id, user_id, module_id)
        );
      `);

      // Safely upgrade early single-table shape (if created before category_id / access_level existed)
      const colRes = await db.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'role_module_access'`,
      );
      const colNames = new Set(colRes.rows.map((r) => r.column_name));
      if (!colNames.has("category_id") || !colNames.has("subcategory_id") || !colNames.has("access_level")) {
        await db.query(`
          ALTER TABLE role_module_access ADD COLUMN IF NOT EXISTS category_id INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE role_module_access ADD COLUMN IF NOT EXISTS subcategory_id INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE role_module_access ADD COLUMN IF NOT EXISTS access_level TEXT NOT NULL DEFAULT 'none';
          UPDATE role_module_access
          SET access_level = CASE WHEN is_enabled = TRUE THEN 'edit' ELSE 'none' END
          WHERE access_level IS NULL OR access_level NOT IN ('none', 'view', 'edit');
          ALTER TABLE role_module_access DROP CONSTRAINT IF EXISTS role_module_access_pkey;
          ALTER TABLE role_module_access ADD PRIMARY KEY (category_id, subcategory_id, role_id, module_id);
        `);
      }

      await db.query(`
        ALTER TABLE institution_role_module_access
          ADD COLUMN IF NOT EXISTS access_level TEXT NOT NULL DEFAULT 'none';
        UPDATE institution_role_module_access
        SET access_level = CASE WHEN is_enabled = TRUE THEN 'edit' ELSE 'none' END
        WHERE access_level IS NULL OR access_level NOT IN ('none', 'view', 'edit');

        ALTER TABLE institution_user_module_access
          ADD COLUMN IF NOT EXISTS access_level TEXT NOT NULL DEFAULT 'none';
        UPDATE institution_user_module_access
        SET access_level = CASE WHEN is_enabled = TRUE THEN 'edit' ELSE 'none' END
        WHERE access_level IS NULL OR access_level NOT IN ('none', 'view', 'edit');

        CREATE INDEX IF NOT EXISTS idx_role_module_access_role_id
          ON role_module_access(role_id);
        CREATE INDEX IF NOT EXISTS idx_role_module_access_cat_sub_role
          ON role_module_access(category_id, subcategory_id, role_id);
        CREATE INDEX IF NOT EXISTS idx_inst_role_module_access_lookup
          ON institution_role_module_access(institution_id, role_id);
        CREATE INDEX IF NOT EXISTS idx_inst_user_module_access_lookup
          ON institution_user_module_access(institution_id, user_id);
      `);
    })().catch((err) => {
      schemaEnsurePromise = null;
      throw err;
    });
  }
  await schemaEnsurePromise;
}

/**
 * Checks whether a user is allowed to manage module access for a given institution.
 */
export async function canUserManageInstitutionModuleAccess(
  db: Queryable,
  user: { id: number; role_codes?: string[]; is_super_admin?: boolean; permissions?: string[] },
  institutionId: number,
  isPlatformAdmin: boolean,
): Promise<boolean> {
  if (isPlatformAdmin) return true;

  const res = await db.query<{ allowed: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM institution_profiles ip
       WHERE ip.id = $1 AND ip.created_by = $2 AND COALESCE(ip.is_deleted, false) = false
       UNION ALL
       SELECT 1 FROM business_profiles bp
       WHERE bp.institution_profile_id = $1 AND bp.user_id = $2
       UNION ALL
       SELECT 1 FROM institution_memberships im
       JOIN roles r ON r.id = im.role_id
       WHERE im.institution_id = $1
         AND im.user_id = $2
         AND im.is_active = true
         AND LOWER(r.code) IN ('institution_admin', 'business_owner', 'school_owner', 'college_owner', 'university_owner', 'library_owner', 'pg_owner')
     ) AS allowed`,
    [institutionId, user.id],
  );

  return Boolean(res.rows[0]?.allowed);
}

/**
 * Resolves layered access ('none' | 'view' | 'edit') across:
 * Business Type Gate -> Employee Override -> Business Role Override ->
 * Subcategory Role Rule -> Category Role Rule -> Global Role Rule -> Unconfigured ('edit').
 */
export async function computeLayeredModuleAccessMap(
  db: Queryable,
  params: {
    moduleRows: { id: number; parent_module_id: number | null; module_key: string; business_type_enabled: boolean }[];
    roleIds: number[];
    institutionId?: number | null;
    categoryId?: number | null;
    subcategoryId?: number | null;
    userId?: number | null;
    enforceBusinessTypeGate: boolean;
    preserveOwnerAccessControl?: boolean;
  },
): Promise<{
  effectiveMap: Map<number, boolean>;
  effectiveLevelMap: Map<number, AccessLevel>;
  hasPlatformRoleConfig: boolean;
  hasCategoryConfig: boolean;
  hasSubcategoryConfig: boolean;
  hasInstRoleConfig: boolean;
  hasUserOverrides: boolean;
  globalDefaultMap: Map<number, AccessLevel>;
  categoryDefaultMap: Map<number, AccessLevel>;
  subcategoryDefaultMap: Map<number, AccessLevel>;
  instOverrideMap: Map<number, AccessLevel>;
  userOverrideMap: Map<number, AccessLevel>;
}> {
  await ensureRoleModuleAccessSchema(db);

  const uniqueRoleIds = Array.from(new Set(params.roleIds.filter((id) => Number.isFinite(id) && id > 0)));
  const categoryId = params.categoryId && params.categoryId > 0 ? params.categoryId : 0;
  const subcategoryId = params.subcategoryId && params.subcategoryId > 0 ? params.subcategoryId : 0;

  const globalDefaultMap = new Map<number, AccessLevel>();
  const categoryDefaultMap = new Map<number, AccessLevel>();
  const subcategoryDefaultMap = new Map<number, AccessLevel>();
  const instOverrideMap = new Map<number, AccessLevel>();
  const userOverrideMap = new Map<number, AccessLevel>();

  let hasPlatformRoleConfig = false;
  let hasCategoryConfig = false;
  let hasSubcategoryConfig = false;
  let hasInstRoleConfig = false;
  let hasUserOverrides = false;

  if (uniqueRoleIds.length > 0) {
    const platRes = await db.query<{
      category_id: number;
      subcategory_id: number;
      module_id: number;
      access_level: string;
      is_enabled: boolean;
    }>(
      `SELECT category_id, subcategory_id, module_id, access_level, is_enabled
       FROM role_module_access
       WHERE role_id = ANY($1::int[])
         AND (
           (category_id = 0 AND subcategory_id = 0)
           ${categoryId > 0 ? `OR (category_id = $2 AND subcategory_id = 0)` : ""}
           ${categoryId > 0 && subcategoryId > 0 ? `OR (category_id = $2 AND subcategory_id = $3)` : ""}
         )`,
      categoryId > 0
        ? subcategoryId > 0
          ? [uniqueRoleIds, categoryId, subcategoryId]
          : [uniqueRoleIds, categoryId]
        : [uniqueRoleIds],
    );

    for (const row of platRes.rows) {
      const mId = Number(row.module_id);
      const lvl = normalizeAccessLevel(row.access_level, row.is_enabled);
      const rCat = Number(row.category_id);
      const rSub = Number(row.subcategory_id);

      if (rCat === categoryId && rSub === subcategoryId && categoryId > 0 && subcategoryId > 0) {
        hasSubcategoryConfig = true;
        const prev = subcategoryDefaultMap.get(mId);
        subcategoryDefaultMap.set(mId, prev ? maxAccessLevel(prev, lvl) : lvl);
      } else if (rCat === categoryId && rSub === 0 && categoryId > 0) {
        hasCategoryConfig = true;
        const prev = categoryDefaultMap.get(mId);
        categoryDefaultMap.set(mId, prev ? maxAccessLevel(prev, lvl) : lvl);
      } else if (rCat === 0 && rSub === 0) {
        hasPlatformRoleConfig = true;
        const prev = globalDefaultMap.get(mId);
        globalDefaultMap.set(mId, prev ? maxAccessLevel(prev, lvl) : lvl);
      }
    }

    if (params.institutionId) {
      const instRes = await db.query<{
        module_id: number;
        access_level: string;
        is_enabled: boolean;
      }>(
        `SELECT module_id, access_level, is_enabled
         FROM institution_role_module_access
         WHERE institution_id = $1 AND role_id = ANY($2::int[])`,
        [params.institutionId, uniqueRoleIds],
      );
      hasInstRoleConfig = instRes.rows.length > 0;
      for (const row of instRes.rows) {
        const mId = Number(row.module_id);
        const lvl = normalizeAccessLevel(row.access_level, row.is_enabled);
        const prev = instOverrideMap.get(mId);
        instOverrideMap.set(mId, prev ? maxAccessLevel(prev, lvl) : lvl);
      }
    }
  }

  if (params.institutionId && params.userId) {
    const userRes = await db.query<{
      module_id: number;
      access_level: string;
      is_enabled: boolean;
    }>(
      `SELECT module_id, access_level, is_enabled
       FROM institution_user_module_access
       WHERE institution_id = $1 AND user_id = $2`,
      [params.institutionId, params.userId],
    );
    hasUserOverrides = userRes.rows.length > 0;
    for (const row of userRes.rows) {
      userOverrideMap.set(
        Number(row.module_id),
        normalizeAccessLevel(row.access_level, row.is_enabled),
      );
    }
  }

  const hasAnyRule =
    hasUserOverrides ||
    hasInstRoleConfig ||
    hasSubcategoryConfig ||
    hasCategoryConfig ||
    hasPlatformRoleConfig;

  const rawLevelMap = new Map<number, AccessLevel>();
  const parentMap = new Map<number, number | null>();
  const childrenByParent = new Map<number, number[]>();

  for (const mod of params.moduleRows) {
    parentMap.set(mod.id, mod.parent_module_id);
    if (mod.parent_module_id) {
      const arr = childrenByParent.get(mod.parent_module_id) ?? [];
      arr.push(mod.id);
      childrenByParent.set(mod.parent_module_id, arr);
    }

    const hasScopedRuleForMod =
      (hasUserOverrides && userOverrideMap.has(mod.id)) ||
      hasInstRoleConfig ||
      hasSubcategoryConfig ||
      hasCategoryConfig;
    const bizAllowed =
      !params.enforceBusinessTypeGate || hasScopedRuleForMod
        ? true
        : mod.business_type_enabled;

    let level: AccessLevel;
    if (!bizAllowed) {
      level = "none";
    } else if (!hasAnyRule) {
      level = "edit";
    } else if (hasUserOverrides && userOverrideMap.has(mod.id)) {
      level = userOverrideMap.get(mod.id)!;
    } else if (hasInstRoleConfig) {
      level = instOverrideMap.get(mod.id) ?? "none";
    } else if (hasSubcategoryConfig) {
      level = subcategoryDefaultMap.get(mod.id) ?? "none";
    } else if (hasCategoryConfig) {
      level = categoryDefaultMap.get(mod.id) ?? "none";
    } else if (hasPlatformRoleConfig) {
      level = globalDefaultMap.get(mod.id) ?? "none";
    } else {
      level = "edit";
    }

    if (
      params.preserveOwnerAccessControl &&
      bizAllowed &&
      (mod.module_key === "roles_permissions" ||
        mod.module_key === "roles_memberships" ||
        mod.module_key === "roles_inst_permissions" ||
        mod.module_key === "roles_roles_list")
    ) {
      level = "edit";
    }

    rawLevelMap.set(mod.id, level);
  }

  // Hierarchy pass:
  // - If a parent is explicitly 'none', its children are 'none' unless a child itself has explicit view/edit
  //   (in which case parent becomes 'view' so the child tab/section remains reachable in the UI).
  const effectiveLevelMap = new Map<number, AccessLevel>();
  const effectiveMap = new Map<number, boolean>();

  for (const mod of params.moduleRows) {
    if (!mod.parent_module_id) {
      const parentRaw = rawLevelMap.get(mod.id) ?? "none";
      const children = childrenByParent.get(mod.id) ?? [];
      let maxChild: AccessLevel = "none";
      for (const cid of children) {
        maxChild = maxAccessLevel(maxChild, rawLevelMap.get(cid) ?? "none");
      }
      const finalParent =
        parentRaw === "none" && maxChild !== "none" ? "view" : parentRaw;
      effectiveLevelMap.set(mod.id, finalParent);
      effectiveMap.set(mod.id, finalParent !== "none");
    }
  }

  for (const mod of params.moduleRows) {
    if (mod.parent_module_id) {
      const parentFinal = effectiveLevelMap.has(mod.parent_module_id)
        ? effectiveLevelMap.get(mod.parent_module_id)!
        : "edit";
      const childRaw = rawLevelMap.get(mod.id) ?? "none";
      const finalChild = parentFinal === "none" ? "none" : childRaw;
      effectiveLevelMap.set(mod.id, finalChild);
      effectiveMap.set(mod.id, finalChild !== "none");
    }
  }

  return {
    effectiveMap,
    effectiveLevelMap,
    hasPlatformRoleConfig,
    hasCategoryConfig,
    hasSubcategoryConfig,
    hasInstRoleConfig,
    hasUserOverrides,
    globalDefaultMap,
    categoryDefaultMap,
    subcategoryDefaultMap,
    instOverrideMap,
    userOverrideMap,
  };
}

/**
 * Fetches full module/tab/section hierarchy and 3-tier access level ('none' | 'view' | 'edit')
 * for Platform Admin (Category -> Subcategory -> Role) or Seller (Business Mode Role / Employee).
 */
export async function getRoleModuleAccessTree(
  db: Queryable,
  params: {
    roleId?: number | null;
    institutionId?: number | null;
    userId?: number | null;
    categoryId?: number | null;
    subcategoryId?: number | null;
    explicitBusinessTypeId?: number | null;
    parentOnly?: boolean;
    moduleId?: number | null;
  },
): Promise<{
  modules: RoleModuleItem[];
  flatModules: RoleModuleItem[];
  businessTypeId: number | null;
  businessTypeName: string | null;
  effectiveRoleIds: number[];
  hasPlatformRoleConfig: boolean;
  hasCategoryConfig: boolean;
  hasSubcategoryConfig: boolean;
  hasInstRoleConfig: boolean;
  hasUserOverrides: boolean;
  configSource:
    | "employee_override"
    | "institution_role_override"
    | "platform_subcategory"
    | "platform_category"
    | "platform_default"
    | "unconfigured";
  stats: { total: number; enabled: number; disabled: number; edit: number; view: number; none: number };
}> {
  await ensureSystemModulesSynced(db);
  await ensureRoleModuleAccessSchema(db);

  let businessTypeId: number | null = params.explicitBusinessTypeId ?? null;
  let businessTypeName: string | null = null;
  let resolvedCatId = params.categoryId ?? 0;
  let resolvedSubcatId = params.subcategoryId ?? 0;

  if (params.institutionId) {
    const instRes = await db.query<{
      institution_type_id: number | null;
      type_name: string | null;
      category_id: number | null;
      subcategory_id: number | null;
    }>(
      `SELECT ip.institution_type_id, it.name AS type_name, bp.category_id, bp.subcategory_id
       FROM institution_profiles ip
       LEFT JOIN institution_types it ON it.id = ip.institution_type_id
       LEFT JOIN business_profiles bp ON bp.institution_profile_id = ip.id AND COALESCE(bp.is_active, true) = true
       WHERE ip.id = $1
       LIMIT 1`,
      [params.institutionId],
    );
    businessTypeId = instRes.rows[0]?.institution_type_id ? Number(instRes.rows[0].institution_type_id) : businessTypeId;
    businessTypeName = instRes.rows[0]?.type_name ?? null;
    if (!resolvedCatId && instRes.rows[0]?.category_id) {
      resolvedCatId = Number(instRes.rows[0].category_id);
    }
    if (!resolvedSubcatId && instRes.rows[0]?.subcategory_id) {
      resolvedSubcatId = Number(instRes.rows[0].subcategory_id);
    }
  } else if (businessTypeId) {
    const typeRes = await db.query<{ name: string }>(
      `SELECT name FROM institution_types WHERE id = $1 LIMIT 1`,
      [businessTypeId],
    );
    businessTypeName = typeRes.rows[0]?.name ?? null;
  }

  if (params.institutionId && businessTypeId && !resolvedCatId) {
    const [typesRes, rootCatsRes] = await Promise.all([
      db.query<{ id: number; name: string; slug: string }>(
        `SELECT id, name, slug FROM institution_types WHERE COALESCE(is_deleted, false) = false ORDER BY id ASC`,
      ),
      db.query<{ id: number; name: string; slug: string }>(
        `SELECT id, name, slug
         FROM categories
         WHERE parent_id IS NULL AND category_type = 'business'
           AND COALESCE(is_deleted, false) = false AND COALESCE(is_active, true) = true
         ORDER BY name ASC`,
      ),
    ]);
    const allTypes = typesRes.rows.map((t) => ({ id: Number(t.id), name: t.name, slug: t.slug }));
    const targetType = allTypes.find((t) => t.id === Number(businessTypeId));
    const matchedCat = resolveCategoryForBusinessType(
      targetType,
      rootCatsRes.rows.map((c) => ({ id: Number(c.id), name: c.name, slug: c.slug })),
      allTypes,
    );
    if (matchedCat) resolvedCatId = matchedCat.id;
  }

  let effectiveRoleIds: number[] = [];
  if (params.roleId) {
    effectiveRoleIds = [params.roleId];
  } else if (params.institutionId && params.userId) {
    const memRoles = await db.query<{ role_id: number }>(
      `SELECT im.role_id
       FROM institution_memberships im
       JOIN roles r ON r.id = im.role_id AND COALESCE(r.is_deleted, false) = false
       WHERE im.institution_id = $1 AND im.user_id = $2
         AND im.is_active = true AND COALESCE(im.is_deleted, false) = false
       ORDER BY im.id ASC`,
      [params.institutionId, params.userId],
    );
    effectiveRoleIds = memRoles.rows.map((r) => Number(r.role_id));
    if (effectiveRoleIds.length === 0) {
      const globalRoles = await db.query<{ role_id: number }>(
        `SELECT role_id FROM user_roles WHERE user_id = $1`,
        [params.userId],
      );
      effectiveRoleIds = globalRoles.rows.map((r) => Number(r.role_id));
    }
  }

  const scopeFilterSql = params.parentOnly
    ? "AND sm.parent_module_id IS NULL"
    : params.moduleId && params.moduleId > 0
      ? `AND (sm.id = $${businessTypeId ? 2 : 1} OR sm.parent_module_id = $${businessTypeId ? 2 : 1})`
      : "";

  const modQueryParams: unknown[] = [];
  if (businessTypeId) modQueryParams.push(businessTypeId);
  if (!params.parentOnly && params.moduleId && params.moduleId > 0) modQueryParams.push(params.moduleId);

  const modulesRes = await db.query<{
    id: number;
    module_key: string;
    module_name: string;
    parent_module_id: number | null;
    route: string;
    icon: string;
    display_order: number;
    description: string;
    status: string;
    btm_enabled: boolean | null;
    children_count: number;
  }>(
    `SELECT
       sm.id,
       sm.module_key,
       sm.module_name,
       sm.parent_module_id,
       sm.route,
       sm.icon,
       sm.display_order,
       sm.description,
       sm.status,
       ${businessTypeId ? "COALESCE(btm.is_enabled, FALSE)" : "TRUE"} AS btm_enabled,
       (
         SELECT COUNT(*) FROM system_modules ch
         WHERE ch.parent_module_id = sm.id AND COALESCE(ch.status, 'active') <> 'deleted'
       )::int AS children_count
     FROM system_modules sm
     ${
       businessTypeId
         ? `LEFT JOIN business_type_modules btm ON btm.module_id = sm.id AND btm.business_type_id = $1`
         : ""
     }
     WHERE COALESCE(sm.status, 'active') <> 'deleted'
       AND LOWER(sm.module_key) <> ALL($${modQueryParams.length + 1}::text[])
       AND LOWER(COALESCE(sm.route, '')) <> ALL($${modQueryParams.length + 2}::text[])
       AND (
         sm.parent_module_id IS NULL
         OR NOT EXISTS (
           SELECT 1 FROM system_modules excl_p
           WHERE excl_p.id = sm.parent_module_id
             AND (
               LOWER(excl_p.module_key) = ANY($${modQueryParams.length + 1}::text[])
               OR LOWER(COALESCE(excl_p.route, '')) = ANY($${modQueryParams.length + 2}::text[])
             )
         )
       )
       ${scopeFilterSql}
     ORDER BY sm.parent_module_id NULLS FIRST, sm.display_order ASC, sm.id ASC`,
    [...modQueryParams, [...ROLE_ACCESS_EXCLUDED_MODULE_KEYS], [...ROLE_ACCESS_EXCLUDED_ROUTES]],
  );

  const rawRows = modulesRes.rows.map((row) => ({
    ...row,
    id: Number(row.id),
    parent_module_id: row.parent_module_id ? Number(row.parent_module_id) : null,
    display_order: Number(row.display_order || 0),
    business_type_enabled: Boolean(row.btm_enabled),
    children_count: Number(row.children_count || 0),
  }));

  const bizParentDisabled = new Set<number>();
  for (const r of rawRows) {
    if (!r.parent_module_id && !r.business_type_enabled) {
      bizParentDisabled.add(r.id);
    }
  }
  const normalizedRows = rawRows.map((r) => ({
    ...r,
    business_type_enabled:
      r.business_type_enabled && !(r.parent_module_id && bizParentDisabled.has(r.parent_module_id)),
  }));

  const enforceBusinessTypeGate = Boolean(businessTypeId && params.institutionId);

  const layered = await computeLayeredModuleAccessMap(db, {
    moduleRows: normalizedRows,
    roleIds: effectiveRoleIds,
    institutionId: params.institutionId,
    categoryId: resolvedCatId,
    subcategoryId: resolvedSubcatId,
    userId: params.userId,
    enforceBusinessTypeGate,
    preserveOwnerAccessControl: false,
  });

  // Check if the exact Platform Admin scope being edited has a direct saved config
  const hasDirectScopeConfig =
    !params.institutionId &&
    !params.userId &&
    ((resolvedCatId > 0 && resolvedSubcatId > 0 && layered.hasSubcategoryConfig) ||
      (resolvedCatId > 0 && resolvedSubcatId === 0 && layered.hasCategoryConfig) ||
      (resolvedCatId === 0 && resolvedSubcatId === 0 && layered.hasPlatformRoleConfig));

  const isUnconfiguredPlatformScope =
    !params.institutionId &&
    !params.userId &&
    !hasDirectScopeConfig &&
    !layered.hasCategoryConfig &&
    !layered.hasPlatformRoleConfig;

  const flatModules: RoleModuleItem[] = normalizedRows.map((row) => {
    const level: AccessLevel = isUnconfiguredPlatformScope
      ? "none"
      : layered.effectiveLevelMap.get(row.id) ?? "none";

    return {
      id: row.id,
      module_key: row.module_key,
      module_name: row.module_name,
      parent_module_id: row.parent_module_id,
      route: row.route,
      icon: row.icon,
      display_order: row.display_order,
      description: row.description,
      status: row.status,
      is_enabled: level !== "none",
      access_level: level,
      business_type_enabled: row.business_type_enabled,
      platform_default: layered.hasPlatformRoleConfig ? (layered.globalDefaultMap.get(row.id) ?? "none") : null,
      category_default: layered.hasCategoryConfig ? (layered.categoryDefaultMap.get(row.id) ?? "none") : null,
      subcategory_default: layered.hasSubcategoryConfig ? (layered.subcategoryDefaultMap.get(row.id) ?? "none") : null,
      institution_override: layered.hasInstRoleConfig ? (layered.instOverrideMap.get(row.id) ?? "none") : null,
      employee_override: layered.hasUserOverrides ? (layered.userOverrideMap.get(row.id) ?? "none") : null,
      children_count: row.children_count,
    };
  });

  const parents = flatModules.filter((m) => !m.parent_module_id);
  const parentIdSet = new Set(parents.map((p) => p.id));
  const childrenMap: Record<number, RoleModuleItem[]> = {};

  for (const item of flatModules) {
    if (item.parent_module_id && parentIdSet.has(item.parent_module_id)) {
      if (!childrenMap[item.parent_module_id]) {
        childrenMap[item.parent_module_id] = [];
      }
      childrenMap[item.parent_module_id].push(item);
    } else if (item.parent_module_id) {
      parents.push(item);
    }
  }

  const structuredModules: RoleModuleItem[] = parents.map((p) => ({
    ...p,
    children: childrenMap[p.id] || [],
  }));

  let configSource:
    | "employee_override"
    | "institution_role_override"
    | "platform_subcategory"
    | "platform_category"
    | "platform_default"
    | "unconfigured" = "unconfigured";

  if (layered.hasUserOverrides) configSource = "employee_override";
  else if (layered.hasInstRoleConfig) configSource = "institution_role_override";
  else if (resolvedCatId > 0 && resolvedSubcatId > 0 && layered.hasSubcategoryConfig) {
    configSource = "platform_subcategory";
  } else if (resolvedCatId > 0 && layered.hasCategoryConfig) {
    configSource = "platform_category";
  } else if (layered.hasPlatformRoleConfig) {
    configSource = "platform_default";
  }

  const editCount = flatModules.filter((m) => m.access_level === "edit").length;
  const viewCount = flatModules.filter((m) => m.access_level === "view").length;
  const noneCount = flatModules.filter((m) => m.access_level === "none").length;

  return {
    modules: structuredModules,
    flatModules,
    businessTypeId,
    businessTypeName,
    effectiveRoleIds,
    hasPlatformRoleConfig: layered.hasPlatformRoleConfig,
    hasCategoryConfig: layered.hasCategoryConfig,
    hasSubcategoryConfig: layered.hasSubcategoryConfig,
    hasInstRoleConfig: layered.hasInstRoleConfig,
    hasUserOverrides: layered.hasUserOverrides,
    configSource,
    stats: {
      total: flatModules.length,
      enabled: editCount + viewCount,
      disabled: noneCount,
      edit: editCount,
      view: viewCount,
      none: noneCount,
    },
  };
}

/**
 * Persists role or employee 3-tier access levels ('none' | 'view' | 'edit') across all active system_modules.
 */
export async function saveRoleModuleAccess(
  db: Queryable & { connect?: () => Promise<{ query: Queryable["query"]; release: () => void }> },
  params: {
    roleId?: number | null;
    institutionId?: number | null;
    userId?: number | null;
    categoryId?: number | null;
    subcategoryId?: number | null;
    accessLevels?: Record<number, AccessLevel>;
    parentCascadeLevels?: Record<number, AccessLevel>;
    enabledModuleIds?: number[];
    updatedBy: number;
  },
): Promise<{ enabledCount: number; disabledCount: number; editCount: number; viewCount: number }> {
  await ensureSystemModulesSynced(db);
  await ensureRoleModuleAccessSchema(db);

  const categoryId = params.categoryId && params.categoryId > 0 ? params.categoryId : 0;
  const subcategoryId = categoryId > 0 && params.subcategoryId && params.subcategoryId > 0 ? params.subcategoryId : 0;

  const levelEntries = params.accessLevels
    ? Object.entries(params.accessLevels)
        .map(([k, v]) => [Number(k), v] as const)
        .filter(([id, lvl]) => Number.isInteger(id) && id > 0 && (lvl === "none" || lvl === "view" || lvl === "edit"))
    : [];

  const cascadeEntries = params.parentCascadeLevels
    ? Object.entries(params.parentCascadeLevels)
        .map(([k, v]) => [Number(k), v] as const)
        .filter(([id, lvl]) => Number.isInteger(id) && id > 0 && (lvl === "none" || lvl === "view" || lvl === "edit"))
    : [];

  const moduleIds: number[] = [];
  const statuses: boolean[] = [];
  const levels: AccessLevel[] = [];

  if (levelEntries.length > 0 || cascadeEntries.length > 0) {
    // Incremental upsert of configured modules/sections + any collapsed parent cascades (preserves other modules!)
    const levelMapToSave = new Map<number, AccessLevel>();
    for (const [id, lvl] of levelEntries) {
      levelMapToSave.set(id, lvl);
    }

    if (cascadeEntries.length > 0) {
      const cascadeMap = new Map<number, AccessLevel>(cascadeEntries);
      for (const [parentId, lvl] of cascadeMap.entries()) {
        if (!levelMapToSave.has(parentId)) {
          levelMapToSave.set(parentId, lvl);
        }
      }

      let businessTypeId: number | null = null;
      if (params.institutionId) {
        const instRes = await db.query<{ institution_type_id: number | null }>(
          `SELECT institution_type_id FROM institution_profiles WHERE id = $1 LIMIT 1`,
          [params.institutionId],
        );
        businessTypeId = instRes.rows[0]?.institution_type_id
          ? Number(instRes.rows[0].institution_type_id)
          : null;
      }

      const parentIds = Array.from(cascadeMap.keys());
      const childQueryParams: unknown[] = businessTypeId ? [businessTypeId, parentIds] : [parentIds];
      const childrenRes = await db.query<{
        id: number;
        parent_module_id: number;
        btm_enabled: boolean;
      }>(
        `SELECT
           sm.id,
           sm.parent_module_id,
           ${businessTypeId ? "COALESCE(btm.is_enabled, FALSE)" : "TRUE"} AS btm_enabled
         FROM system_modules sm
         ${
           businessTypeId
             ? `LEFT JOIN business_type_modules btm ON btm.module_id = sm.id AND btm.business_type_id = $1`
             : ""
         }
         WHERE sm.parent_module_id = ANY($${businessTypeId ? 2 : 1}::int[])
           AND COALESCE(sm.status, 'active') <> 'deleted'`,
        childQueryParams,
      );

      for (const child of childrenRes.rows) {
        const childId = Number(child.id);
        if (levelMapToSave.has(childId)) continue;
        const cascadeLevel = cascadeMap.get(Number(child.parent_module_id));
        if (!cascadeLevel) continue;
        if (cascadeLevel === "none" || !businessTypeId || Boolean(child.btm_enabled)) {
          levelMapToSave.set(childId, cascadeLevel);
        }
      }
    }

    for (const [id, lvl] of levelMapToSave.entries()) {
      moduleIds.push(id);
      levels.push(lvl);
      statuses.push(lvl !== "none");
    }
  } else {
    const activeModulesRes = await db.query<{ id: number }>(
      `SELECT id FROM system_modules WHERE COALESCE(status, 'active') <> 'deleted' ORDER BY id ASC`,
    );
    const enabledSet = new Set((params.enabledModuleIds || []).map(Number));
    for (const row of activeModulesRes.rows) {
      const id = Number(row.id);
      const lvl: AccessLevel = enabledSet.has(id) ? "edit" : "none";
      moduleIds.push(id);
      levels.push(lvl);
      statuses.push(lvl !== "none");
    }
  }

  const editCount = levels.filter((l) => l === "edit").length;
  const viewCount = levels.filter((l) => l === "view").length;
  const enabledCount = editCount + viewCount;
  const disabledCount = levels.length - enabledCount;

  const client = typeof db.connect === "function" ? await db.connect() : null;
  const exec: Queryable = client ?? db;

  try {
    if (client) await exec.query("BEGIN");

    if (params.institutionId && params.userId) {
      if (moduleIds.length > 0) {
        await exec.query(
          `INSERT INTO institution_user_module_access
             (institution_id, user_id, module_id, is_enabled, access_level, updated_by, updated_at)
           SELECT $1, $2, m_id, m_status, m_level, $6, NOW()
           FROM UNNEST($3::int[], $4::boolean[], $5::text[]) AS t(m_id, m_status, m_level)
           ON CONFLICT (institution_id, user_id, module_id)
           DO UPDATE SET
             is_enabled = EXCLUDED.is_enabled,
             access_level = EXCLUDED.access_level,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [params.institutionId, params.userId, moduleIds, statuses, levels, params.updatedBy],
        );
      }
    } else if (params.institutionId && params.roleId) {
      if (moduleIds.length > 0) {
        await exec.query(
          `INSERT INTO institution_role_module_access
             (institution_id, role_id, module_id, is_enabled, access_level, updated_by, updated_at)
           SELECT $1, $2, m_id, m_status, m_level, $6, NOW()
           FROM UNNEST($3::int[], $4::boolean[], $5::text[]) AS t(m_id, m_status, m_level)
           ON CONFLICT (institution_id, role_id, module_id)
           DO UPDATE SET
             is_enabled = EXCLUDED.is_enabled,
             access_level = EXCLUDED.access_level,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [params.institutionId, params.roleId, moduleIds, statuses, levels, params.updatedBy],
        );
      }
    } else if (params.roleId) {
      if (moduleIds.length > 0) {
        await exec.query(
          `INSERT INTO role_module_access
             (category_id, subcategory_id, role_id, module_id, is_enabled, access_level, updated_by, updated_at)
           SELECT $1, $2, $3, m_id, m_status, m_level, $7, NOW()
           FROM UNNEST($4::int[], $5::boolean[], $6::text[]) AS t(m_id, m_status, m_level)
           ON CONFLICT (category_id, subcategory_id, role_id, module_id)
           DO UPDATE SET
             is_enabled = EXCLUDED.is_enabled,
             access_level = EXCLUDED.access_level,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [categoryId, subcategoryId, params.roleId, moduleIds, statuses, levels, params.updatedBy],
        );
      }
    } else {
      throw new Error("A roleId or (institutionId + userId) must be specified.");
    }

    if (client) await exec.query("COMMIT");
  } catch (err) {
    if (client) await exec.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    if (client) client.release();
  }

  return { enabledCount, disabledCount, editCount, viewCount };
}

/**
 * Deletes saved access rules for the selected target/scope so it inherits parent defaults cleanly.
 */
export async function resetRoleModuleAccess(
  db: Queryable,
  params: {
    roleId?: number | null;
    institutionId?: number | null;
    userId?: number | null;
    categoryId?: number | null;
    subcategoryId?: number | null;
  },
): Promise<void> {
  await ensureRoleModuleAccessSchema(db);

  if (params.institutionId && params.userId) {
    await db.query(
      `DELETE FROM institution_user_module_access WHERE institution_id = $1 AND user_id = $2`,
      [params.institutionId, params.userId],
    );
    return;
  }

  if (params.institutionId && params.roleId) {
    await db.query(
      `DELETE FROM institution_role_module_access WHERE institution_id = $1 AND role_id = $2`,
      [params.institutionId, params.roleId],
    );
    return;
  }

  if (params.roleId) {
    const categoryId = params.categoryId && params.categoryId > 0 ? params.categoryId : 0;
    const subcategoryId = categoryId > 0 && params.subcategoryId && params.subcategoryId > 0 ? params.subcategoryId : 0;
    await db.query(
      `DELETE FROM role_module_access
       WHERE category_id = $1 AND subcategory_id = $2 AND role_id = $3`,
      [categoryId, subcategoryId, params.roleId],
    );
    return;
  }

  throw new Error("A roleId or (institutionId + userId) must be specified.");
}
