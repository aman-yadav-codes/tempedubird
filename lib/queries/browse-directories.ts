import { db } from "@/lib/db/db";

export type VerticalDirectoryMeta = {
  key: string;
  label: string;
  order: number;
};

export const DIRECTORY_VERTICALS: VerticalDirectoryMeta[] = [
  { key: "business", label: "Businesses", order: 1 },
  { key: "product", label: "Products", order: 2 },
  { key: "service", label: "Services", order: 3 },
  { key: "professional", label: "Professionals", order: 4 },
  { key: "course", label: "Courses", order: 5 },
  { key: "job", label: "Jobs", order: 6 },
  { key: "property", label: "Property", order: 7 },
  { key: "vehicle", label: "Vehicles / Cars", order: 8 },
  { key: "event", label: "Events", order: 9 },
  { key: "dish", label: "Dishes & Restaurants", order: 10 },
  { key: "room", label: "Rooms & Stays", order: 11 },
  { key: "financial", label: "Finance", order: 12 },
  { key: "places", label: "Places to Visit", order: 13 },
];

export function normalizeCategoryVertical(rawType?: string | null, parentId?: number | null): string {
  if (Number(parentId) === 9652) return "places";
  const t = String(rawType || "business").trim().toLowerCase();
  if (t === "academic" || t === "course" || t === "courses") return "course";
  if (t === "finance" || t === "financial") return "financial";
  if (t === "places" || t === "place") return "places";
  if (t === "businesses") return "business";
  if (t === "products") return "product";
  if (t === "services") return "service";
  if (t === "professionals") return "professional";
  if (t === "jobs") return "job";
  if (t === "properties") return "property";
  if (t === "vehicles") return "vehicle";
  if (t === "events") return "event";
  if (t === "dishes") return "dish";
  if (t === "rooms") return "room";
  return t || "business";
}

export type DirectorySubcategory = {
  id: number;
  name: string;
  slug: string;
  parentId: number | null;
  vertical: string;
  childCount: number;
};

export type DirectoryCategoryGroup = {
  id: number;
  name: string;
  slug: string;
  vertical: string;
  subcategories: DirectorySubcategory[];
  totalDescendants: number;
};

export type DirectoryVerticalSection = {
  key: string;
  label: string;
  categoryCount: number;
  subcategoryCount: number;
  categories: DirectoryCategoryGroup[];
};

export async function getBrowseCategoriesData(opts?: {
  vertical?: string;
  query?: string;
}): Promise<{
  sections: DirectoryVerticalSection[];
  totalCategories: number;
  totalSubcategories: number;
}> {
  const query = (opts?.query || "").trim().toLowerCase();
  const verticalFilter = (opts?.vertical || "all").trim().toLowerCase();

  // Fetch all active non-deleted categories once; small dataset (~8.9k rows max, <15ms)
  const res = await db.query<{
    id: number;
    name: string;
    slug: string;
    category_type: string | null;
    parent_id: number | null;
  }>(
    `SELECT id, name, slug, category_type, parent_id
     FROM categories
     WHERE COALESCE(is_deleted, FALSE) = FALSE
       AND COALESCE(is_active, TRUE) = TRUE
     ORDER BY name ASC`
  );

  const byId = new Map<
    number,
    { id: number; name: string; slug: string; rawType: string | null; parentId: number | null; vertical: string }
  >();
  const childrenMap = new Map<number, number[]>();

  for (const r of res.rows) {
    const id = Number(r.id);
    const parentId = r.parent_id ? Number(r.parent_id) : null;
    const vertical = normalizeCategoryVertical(r.category_type, parentId);
    byId.set(id, {
      id,
      name: String(r.name || "").trim(),
      slug: String(r.slug || "").trim(),
      rawType: r.category_type,
      parentId,
      vertical,
    });
    if (parentId) {
      const list = childrenMap.get(parentId) || [];
      list.push(id);
      childrenMap.set(parentId, list);
    }
  }

  // Count descendants cleanly with memoization
  const descendantCache = new Map<number, number>();
  const countDescendants = (id: number, depth = 0): number => {
    if (depth > 6) return 0;
    const cached = descendantCache.get(id);
    if (cached !== undefined) return cached;
    const kids = childrenMap.get(id) || [];
    let total = kids.length;
    for (const kId of kids) total += countDescendants(kId, depth + 1);
    descendantCache.set(id, total);
    return total;
  };

  // Top-level roots per vertical (note: parent_id = 9652 holds top-level Places categories)
  const sectionsMap = new Map<string, DirectoryVerticalSection>();
  for (const vm of DIRECTORY_VERTICALS) {
    sectionsMap.set(vm.key, {
      key: vm.key,
      label: vm.label,
      categoryCount: 0,
      subcategoryCount: 0,
      categories: [],
    });
  }

  // Gather subtree matches when searching
  const collectSubtreeIds = (rootId: number, maxDepth = 5): number[] => {
    const out: number[] = [];
    const stack: Array<{ id: number; d: number }> = (childrenMap.get(rootId) || []).map((id) => ({ id, d: 1 }));
    while (stack.length > 0) {
      const cur = stack.shift()!;
      out.push(cur.id);
      if (cur.d < maxDepth) {
        for (const kid of childrenMap.get(cur.id) || []) {
          stack.push({ id: kid, d: cur.d + 1 });
        }
      }
    }
    return out;
  };

  for (const node of byId.values()) {
    // Skip Places container node 9652 itself since its children represent top-level Places categories
    if (node.id === 9652) continue;
    const isRoot = node.parentId === null || node.parentId === 9652;
    if (!isRoot) continue;

    const vKey = node.vertical;
    if (verticalFilter !== "all" && vKey !== verticalFilter) continue;

    if (!sectionsMap.has(vKey)) {
      sectionsMap.set(vKey, {
        key: vKey,
        label: vKey.charAt(0).toUpperCase() + vKey.slice(1),
        categoryCount: 0,
        subcategoryCount: 0,
        categories: [],
      });
    }
    const sec = sectionsMap.get(vKey)!;

    const directKidIds = childrenMap.get(node.id) || [];
    const candidateKidIds = query ? collectSubtreeIds(node.id, 4) : directKidIds;

    const matchedKids: DirectorySubcategory[] = [];
    for (const kidId of candidateKidIds) {
      const k = byId.get(kidId);
      if (!k) continue;
      if (query && !k.name.toLowerCase().includes(query) && !node.name.toLowerCase().includes(query)) {
        continue;
      }
      matchedKids.push({
        id: k.id,
        name: k.name,
        slug: k.slug,
        parentId: k.parentId,
        vertical: k.vertical,
        childCount: (childrenMap.get(k.id) || []).length,
      });
    }

    const parentMatchesQuery = !query || node.name.toLowerCase().includes(query);
    if (query && !parentMatchesQuery && matchedKids.length === 0) {
      continue;
    }

    const totalDesc = countDescendants(node.id);
    sec.categories.push({
      id: node.id,
      name: node.name,
      slug: node.slug,
      vertical: vKey,
      subcategories: matchedKids.sort((a, b) => a.name.localeCompare(b.name)),
      totalDescendants: query ? matchedKids.length : totalDesc,
    });
    sec.categoryCount += 1;
    sec.subcategoryCount += query ? matchedKids.length : totalDesc;
  }

  const orderMap = new Map(DIRECTORY_VERTICALS.map((v) => [v.key, v.order]));
  const sections = Array.from(sectionsMap.values())
    .filter((s) => s.categories.length > 0)
    .sort((a, b) => (orderMap.get(a.key) ?? 99) - (orderMap.get(b.key) ?? 99));

  let totalCategories = 0;
  let totalSubcategories = 0;
  for (const s of sections) {
    totalCategories += s.categoryCount;
    totalSubcategories += s.subcategoryCount;
  }

  return { sections, totalCategories, totalSubcategories };
}

export type BrowseLocationNode = {
  id: number;
  name: string;
  slug: string;
  type: string;
  parentId: number | null;
  countryCode: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  area: string | null;
  canonicalUrl: string | null;
  isSeoActive: boolean;
  childCount: number;
  parentName?: string | null;
};

export async function getLocationOverviewData(): Promise<{
  countries: BrowseLocationNode[];
  statesByCountry: Record<string, BrowseLocationNode[]>;
  stats: {
    countries: number;
    states: number;
    cities: number;
    towns: number;
    areasAndNeighborhoods: number;
    counties: number;
  };
}> {
  const [countriesRes, statesRes, statsRes] = await Promise.all([
    db.query<any>(
      `SELECT l.id, l.name, l.slug, l.type, l.parent_id, l.country_code, l.country, l.state, l.city, l.area,
              l.canonical_url, COALESCE(l.is_seo_active, TRUE) AS is_seo_active,
              (SELECT COUNT(*)::int FROM locations ch WHERE ch.parent_id = l.id AND COALESCE(ch.is_deleted, FALSE) = FALSE) AS child_count
       FROM locations l
       WHERE l.type = 'country' AND COALESCE(l.is_deleted, FALSE) = FALSE
       ORDER BY l.name ASC`
    ),
    db.query<any>(
      `SELECT l.id, l.name, l.slug, l.type, l.parent_id, l.country_code, l.country, l.state, l.city, l.area,
              l.canonical_url, COALESCE(l.is_seo_active, TRUE) AS is_seo_active,
              (SELECT COUNT(*)::int FROM locations ch WHERE ch.parent_id = l.id AND COALESCE(ch.is_deleted, FALSE) = FALSE) AS child_count
       FROM locations l
       WHERE l.type = 'state' AND COALESCE(l.is_deleted, FALSE) = FALSE
       ORDER BY child_count DESC, l.name ASC`
    ),
    db.query<{ type: string; cnt: number }>(
      `SELECT type, COUNT(*)::int AS cnt
       FROM locations
       WHERE COALESCE(is_deleted, FALSE) = FALSE
       GROUP BY type`
    ),
  ]);

  const mapRow = (r: any): BrowseLocationNode => ({
    id: Number(r.id),
    name: String(r.name || "").trim(),
    slug: String(r.slug || "").trim(),
    type: String(r.type || "").trim(),
    parentId: r.parent_id ? Number(r.parent_id) : null,
    countryCode: r.country_code ? String(r.country_code).toUpperCase() : null,
    country: r.country ? String(r.country) : null,
    state: r.state ? String(r.state) : null,
    city: r.city ? String(r.city) : null,
    area: r.area ? String(r.area) : null,
    canonicalUrl: r.canonical_url ? String(r.canonical_url) : null,
    isSeoActive: Boolean(r.is_seo_active),
    childCount: Number(r.child_count || 0),
  });

  const countries = countriesRes.rows.map(mapRow);
  const statesByCountry: Record<string, BrowseLocationNode[]> = {};
  for (const row of statesRes.rows) {
    const mapped = mapRow(row);
    const cc = mapped.countryCode || (mapped.parentId === 1 ? "IN" : mapped.parentId === 66 ? "US" : "OTHER");
    if (!statesByCountry[cc]) statesByCountry[cc] = [];
    statesByCountry[cc].push(mapped);
  }

  const statCounts = new Map<string, number>();
  for (const r of statsRes.rows) statCounts.set(String(r.type || ""), Number(r.cnt || 0));

  return {
    countries,
    statesByCountry,
    stats: {
      countries: statCounts.get("country") || countries.length,
      states: statCounts.get("state") || 0,
      cities: statCounts.get("city") || 0,
      towns: statCounts.get("town") || 0,
      areasAndNeighborhoods: (statCounts.get("area") || 0) + (statCounts.get("neighborhood") || 0),
      counties: statCounts.get("county") || 0,
    },
  };
}

export async function queryBrowseLocations(opts: {
  parentId?: number | null;
  countryCode?: string | null;
  type?: string | null;
  q?: string | null;
  limit?: number;
  offset?: number;
}): Promise<{ items: BrowseLocationNode[]; total: number; hasMore: boolean }> {
  const limit = Math.min(Math.max(Number(opts.limit || 120), 1), 300);
  const offset = Math.max(Number(opts.offset || 0), 0);
  const q = (opts.q || "").trim();
  const cc = (opts.countryCode || "").trim().toUpperCase();
  const type = (opts.type || "").trim().toLowerCase();
  const parentId = opts.parentId && Number.isInteger(opts.parentId) ? opts.parentId : null;

  const where: string[] = [`COALESCE(l.is_deleted, FALSE) = FALSE`];
  const params: unknown[] = [];

  if (parentId) {
    params.push(parentId);
    where.push(`l.parent_id = $${params.length}`);
  }
  if (cc && cc !== "ALL") {
    params.push(cc);
    where.push(`UPPER(COALESCE(l.country_code, '')) = $${params.length}`);
  }
  if (type && type !== "all") {
    if (type === "areas") {
      where.push(`l.type IN ('area', 'neighborhood')`);
    } else if (type === "cities") {
      where.push(`l.type IN ('city', 'town')`);
    } else {
      params.push(type);
      where.push(`l.type = $${params.length}`);
    }
  }
  if (q) {
    params.push(`%${q}%`);
    where.push(`(l.name ILIKE $${params.length} OR COALESCE(l.city, '') ILIKE $${params.length} OR COALESCE(l.state, '') ILIKE $${params.length})`);
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;

  const [countRes, rowsRes] = await Promise.all([
    db.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM locations l ${whereSql}`, params),
    db.query<any>(
      `SELECT l.id, l.name, l.slug, l.type, l.parent_id, l.country_code, l.country, l.state, l.city, l.area,
              l.canonical_url, COALESCE(l.is_seo_active, TRUE) AS is_seo_active,
              p.name AS parent_name,
              (SELECT COUNT(*)::int FROM locations ch WHERE ch.parent_id = l.id AND COALESCE(ch.is_deleted, FALSE) = FALSE) AS child_count
       FROM locations l
       LEFT JOIN locations p ON p.id = l.parent_id
       ${whereSql}
       ORDER BY
         CASE l.type
           WHEN 'country' THEN 1
           WHEN 'state' THEN 2
           WHEN 'city' THEN 3
           WHEN 'county' THEN 4
           WHEN 'area' THEN 5
           WHEN 'neighborhood' THEN 6
           WHEN 'town' THEN 7
           ELSE 8
         END,
         l.name ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);

  const total = Number(countRes.rows[0]?.total || 0);
  const items: BrowseLocationNode[] = rowsRes.rows.map((r: any) => ({
    id: Number(r.id),
    name: String(r.name || "").trim(),
    slug: String(r.slug || "").trim(),
    type: String(r.type || "").trim(),
    parentId: r.parent_id ? Number(r.parent_id) : null,
    countryCode: r.country_code ? String(r.country_code).toUpperCase() : null,
    country: r.country ? String(r.country) : null,
    state: r.state ? String(r.state) : null,
    city: r.city ? String(r.city) : null,
    area: r.area ? String(r.area) : null,
    canonicalUrl: r.canonical_url ? String(r.canonical_url) : null,
    isSeoActive: Boolean(r.is_seo_active),
    childCount: Number(r.child_count || 0),
    parentName: r.parent_name ? String(r.parent_name) : null,
  }));

  return { items, total, hasMore: offset + items.length < total };
}
