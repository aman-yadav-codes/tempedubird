import type { Pool } from "pg";
import type { BusinessScopeContext } from "./business-scope";

type Queryable = Pick<Pool, "query">;

/**
 * Normalizes a category_type or listing type slug/plural to its canonical singular categoryType key.
 */
export function normalizeCategoryType(raw?: string | null): string {
  const lt = String(raw || "").toLowerCase().trim();
  if (!lt) return "business";
  if (lt === "businesses" || lt === "business") return "business";
  if (lt === "products" || lt === "product") return "product";
  if (lt === "services" || lt === "service") return "service";
  if (lt === "professionals" || lt === "professional") return "professional";
  if (lt === "courses" || lt === "course" || lt === "academic") return "course";
  if (lt === "events" || lt === "event") return "event";
  if (lt === "jobs" || lt === "job") return "job";
  if (lt === "properties" || lt === "property") return "property";
  if (lt === "vehicles" || lt === "vehicle") return "vehicle";
  if (lt === "financial" || lt === "finance") return "finance";
  if (lt === "dishes" || lt === "dish") return "dish";
  if (lt === "rooms" || lt === "room") return "room";
  if (lt === "place" || lt === "places" || lt === "places-to-visit") return "places";
  return lt;
}

const MODULE_LISTING_TYPE_RULES: Array<{
  categoryType: string;
  moduleKeys: string[];
  routePrefixes: string[];
}> = [
  {
    categoryType: "product",
    moduleKeys: ["admin_products", "catalog_products"],
    routePrefixes: ["/admin/marketing/products", "/admin/catalog/products"],
  },
  {
    categoryType: "service",
    moduleKeys: ["admin_services", "catalog_services"],
    routePrefixes: ["/admin/marketing/services", "/admin/catalog/services"],
  },
  {
    categoryType: "course",
    moduleKeys: ["admin_courses", "catalog_courses", "academics_courses"],
    routePrefixes: ["/admin/marketing/courses", "/admin/catalog/courses", "/admin/content/courses"],
  },
  {
    categoryType: "job",
    moduleKeys: ["staff_jobs", "admin_jobs", "catalog_jobs"],
    routePrefixes: ["/admin/staff/jobs", "/admin/catalog/jobs"],
  },
  {
    categoryType: "property",
    moduleKeys: ["admin_properties", "marketing_properties", "catalog_properties"],
    routePrefixes: ["/admin/marketing/properties", "/admin/catalog/properties"],
  },
  {
    categoryType: "vehicle",
    moduleKeys: ["admin_vehicles", "marketing_vehicles", "catalog_vehicles"],
    routePrefixes: ["/admin/marketing/vehicles", "/admin/catalog/vehicles"],
  },
  {
    categoryType: "event",
    moduleKeys: ["admin_events", "marketing_events", "catalog_events"],
    routePrefixes: ["/admin/marketing/events", "/admin/catalog/events"],
  },
  {
    categoryType: "dish",
    moduleKeys: ["admin_dishes", "marketing_dishes", "catalog_dishes"],
    routePrefixes: ["/admin/marketing/dishes", "/admin/catalog/dishes"],
  },
  {
    categoryType: "room",
    moduleKeys: ["admin_rooms", "marketing_rooms", "catalog_rooms"],
    routePrefixes: ["/admin/marketing/rooms", "/admin/catalog/rooms"],
  },
  {
    categoryType: "places",
    moduleKeys: ["admin_places", "marketing_places", "catalog_places"],
    routePrefixes: ["/admin/marketing/places", "/admin/catalog/places"],
  },
  {
    categoryType: "professional",
    moduleKeys: ["admin_professionals", "catalog_professionals"],
    routePrefixes: ["/admin/professionals", "/admin/users/professionals"],
  },
  {
    categoryType: "finance",
    moduleKeys: ["admin_finance", "finance_categories"],
    routePrefixes: ["/admin/finance/categories"],
  },
];

function matchBusinessTypeFromLabel(
  rawText: string,
  instTypes: Array<{ id: number; name: string; slug: string }>
): { id: number; name: string } | null {
  const norm = rawText.toLowerCase();
  if (!norm.trim()) return null;

  const patterns: Array<[RegExp, string[]]> = [
    [/\b(automotive|transport|vehicle|vehicles|car|cars|rental|bike|bikes|dealership|cab|fleet|auto|motor)\b/i, ["automotive-and-transport"]],
    [/\b(real estate|property|properties|builder|construction|housing|realtor|developer|plots|flat|flats)\b/i, ["real-estate-and-construction"]],
    [/\b(hospitality|hotel|hotels|resort|resorts|guest house|homestay|hostel|lodge|events|event|banquet|wedding|venue)\b/i, ["hospitality-and-events"]],
    [/\b(food|dining|cafe|cafes|restaurant|restaurants|bakery|bakeries|catering|eatery|fast food|bar|pub|bistro|dhaba)\b/i, ["food-dining-and-cafes"]],
    [/\b(it|digital|agency|agencies|software|tech|developer|development|cyber)\b/i, ["it-digital-agency", "it-and-digital-agencies"]],
    [/\b(health|healthcare|clinic|medical|doctor|hospital|dental|pharmacy)\b/i, ["healthcare-clinic", "healthcare-and-medical"]],
    [/\b(salon|salons|spa|spas|beauty|parlour|barber)\b/i, ["salons-and-personal-care"]],
    [/\b(fitness|gym|sports|yoga|crossfit)\b/i, ["fitness-and-sports"]],
    [/\b(retail|shopping|commerce|store|mart|market|shop|grocer|boutique|cloth|fashion)\b/i, ["retail-commerce", "retail-and-shopping"]],
    [/\b(professional|financial|finance|tax|legal|law|audit|consult|accounting|advocate|services|maintenance)\b/i, ["professional-services", "professional-and-financial-services"]],
    [/\b(education|coaching|tuition|entrance|competitive|school|college|university|institute|institution|academy|training)\b/i, ["education-and-coaching", "coaching", "institute"]],
  ];

  for (const [regex, slugs] of patterns) {
    if (!regex.test(norm)) continue;
    const match = instTypes.find((t) => slugs.includes(t.slug));
    if (match) return match;
  }
  return null;
}

/**
 * Resolves all category IDs (direct + ancestors) belonging to the active business scope.
 */
export async function resolveScopedCategoryIdsForBusiness(
  db: Queryable,
  scope: BusinessScopeContext
): Promise<number[] | null> {
  if (!scope.isBusinessMode || !scope.businessId) return null;
  if (scope.categoryIds.length === 0 && scope.businessCategoryIds.length === 0) {
    return [];
  }

  const res = await db.query<{ id: number }>(
    `WITH RECURSIVE direct_match AS (
      SELECT id, parent_id
      FROM categories
      WHERE is_deleted = FALSE
        AND (
          id = ANY($1::int[])
          OR parent_id = ANY($1::int[])
          OR business_subcategory_id = ANY($1::int[])
          OR business_category_id = ANY($2::int[])
        )
    ),
    ancestors AS (
      SELECT id, parent_id FROM direct_match
      UNION
      SELECT p.id, p.parent_id
      FROM categories p
      JOIN ancestors a ON a.parent_id = p.id
      WHERE p.is_deleted = FALSE
    )
    SELECT DISTINCT id FROM ancestors`,
    [scope.categoryIds, scope.businessCategoryIds]
  );

  return res.rows.map((r) => Number(r.id));
}

/**
 * Resolves canonical listing categoryTypes that are explicitly disabled for the scoped business's
 * business type via Business Type Access (`business_type_modules`).
 */
export async function resolveBusinessDisabledListingTypes(
  db: Queryable,
  scope: BusinessScopeContext
): Promise<Set<string>> {
  const disabledTypes = new Set<string>();
  if (!scope.isBusinessMode || !scope.businessId || scope.scopeIds.length === 0) {
    return disabledTypes;
  }

  try {
    const [instTypesRes, profileRes] = await Promise.all([
      db.query<{ id: number; name: string; slug: string }>(
        `SELECT id, name, slug FROM institution_types WHERE COALESCE(is_deleted, false) = false ORDER BY id ASC`
      ),
      db.query<{
        institution_type_id: number | null;
        type_name: string | null;
        business_type: string | null;
        category_name: string | null;
        category_slug: string | null;
      }>(
        `SELECT
           ip.institution_type_id,
           it.name AS type_name,
           bp.business_type,
           c.name AS category_name,
           c.slug AS category_slug
         FROM business_profiles bp
         LEFT JOIN institution_profiles ip ON ip.id = bp.institution_profile_id
         LEFT JOIN institution_types it ON it.id = ip.institution_type_id
         LEFT JOIN categories c ON c.id = bp.category_id
         WHERE bp.id = ANY($1::int[]) OR bp.institution_profile_id = ANY($1::int[])
         ORDER BY (bp.institution_profile_id = $2) DESC, (bp.id = $2) DESC
         LIMIT 1`,
        [scope.scopeIds, scope.businessId]
      ),
    ]);

    const row = profileRes.rows[0];
    if (!row) return disabledTypes;

    const allTypes = instTypesRes.rows;
    let businessTypeId: number | null = row.institution_type_id ? Number(row.institution_type_id) : null;
    let businessTypeName: string | null = row.type_name || row.business_type || row.category_name || null;

    if (!businessTypeId) {
      const matched = matchBusinessTypeFromLabel(
        `${row.category_name || ""} ${row.business_type || ""} ${row.category_slug || ""}`,
        allTypes
      );
      if (matched) {
        businessTypeId = matched.id;
        businessTypeName = matched.name;
      }
    }

    if (businessTypeId === 8 || businessTypeId === 9) {
      const modern = allTypes.find((t) => t.slug === "education-and-coaching");
      if (modern) {
        businessTypeId = modern.id;
        businessTypeName = modern.name;
      }
    }

    if (!businessTypeId) return disabledTypes;

    const modRes = await db.query<{
      id: number;
      parent_module_id: number | null;
      module_key: string;
      route: string | null;
      is_enabled: boolean | null;
    }>(
      `SELECT
         sm.id,
         sm.parent_module_id,
         sm.module_key,
         sm.route,
         btm.is_enabled
       FROM system_modules sm
       LEFT JOIN business_type_modules btm
         ON btm.module_id = sm.id AND btm.business_type_id = $1
       WHERE sm.status = 'active'`,
      [businessTypeId]
    );

    const bName = (businessTypeName || "").toLowerCase();
    const rawEnabled = new Map<number, boolean>();
    for (const r of modRes.rows) {
      if (r.is_enabled !== null && r.is_enabled !== undefined) {
        rawEnabled.set(r.id, r.is_enabled === true);
      } else if (r.module_key === "admin_vehicles" || r.module_key === "marketing_vehicles") {
        rawEnabled.set(r.id, /automotive|transport|vehicle|car|fleet|rental/i.test(bName));
      } else if (r.module_key === "admin_properties" || r.module_key === "marketing_properties") {
        rawEnabled.set(r.id, /real estate|property|construction|builder|realtor/i.test(bName));
      } else if (r.module_key === "admin_events" || r.module_key === "marketing_events") {
        rawEnabled.set(r.id, /event|hospitality|banquet|wedding|venue/i.test(bName));
      } else if (r.module_key === "admin_dishes" || r.module_key === "marketing_dishes") {
        rawEnabled.set(r.id, /food|dining|cafe|restaurant|bakery|catering/i.test(bName));
      } else if (r.module_key === "admin_rooms" || r.module_key === "marketing_rooms") {
        rawEnabled.set(r.id, /hotel|resort|hospitality|lodge|stay|hostel|guest house/i.test(bName));
      } else {
        rawEnabled.set(r.id, true);
      }
    }

    const effectiveModules = modRes.rows.map((r) => {
      const parentDisabled = r.parent_module_id ? rawEnabled.get(r.parent_module_id) === false : false;
      const route = (r.route || "").split("?")[0].split("#")[0].toLowerCase();
      return {
        key: r.module_key.toLowerCase(),
        route,
        enabled: rawEnabled.get(r.id) !== false && !parentDisabled,
      };
    });

    for (const rule of MODULE_LISTING_TYPE_RULES) {
      const matching = effectiveModules.filter(
        (m) =>
          rule.moduleKeys.includes(m.key) ||
          rule.routePrefixes.some((prefix) => m.route === prefix || m.route.startsWith(`${prefix}/`))
      );
      if (matching.length > 0 && matching.some((m) => !m.enabled)) {
        disabledTypes.add(rule.categoryType);
      }
    }
  } catch {
    // Fail open if schema tables are unavailable
  }

  return disabledTypes;
}

/**
 * Returns canonical listing categoryTypes activated for the scoped business in Business Mode,
 * or null in Platform Admin mode (where all listing types are visible).
 */
export async function resolveBusinessAllowedListingTypes(
  db: Queryable,
  scope: BusinessScopeContext,
  scopedCategoryIds?: number[] | null
): Promise<string[] | null> {
  if (!scope.isBusinessMode || !scope.businessId) return null;

  const effectiveCategoryIds =
    scopedCategoryIds !== undefined
      ? scopedCategoryIds
      : await resolveScopedCategoryIdsForBusiness(db, scope);

  const disabledTypes = await resolveBusinessDisabledListingTypes(db, scope);
  const allowed = new Set<string>(["business"]);

  if (effectiveCategoryIds && effectiveCategoryIds.length > 0) {
    const typeRes = await db.query<{ category_type: string | null; parent_id: number | null }>(
      `SELECT DISTINCT LOWER(TRIM(category_type)) AS category_type, parent_id
       FROM categories
       WHERE is_deleted = FALSE
         AND id = ANY($1::int[])
         AND (parent_id IS NULL OR (category_type = 'places' AND parent_id = 9652))`,
      [effectiveCategoryIds]
    );

    for (const row of typeRes.rows) {
      const normalized = normalizeCategoryType(
        row.category_type || (row.parent_id === 9652 ? "places" : "business")
      );
      if (!disabledTypes.has(normalized)) {
        allowed.add(normalized);
      }
    }
  }

  return Array.from(allowed);
}
