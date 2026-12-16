import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";

interface CategoryRow {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  category_type: string;
  business_category_id: number | null;
  business_subcategory_id: number | null;
  icon_url: string | null;
}

function toCategorySlug(value: string): string {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeVerticalAliases(type: string): string[] {
  const t = type.toLowerCase().trim();
  if (t === "course" || t === "courses" || t === "academic") return ["academic", "course", "courses"];
  if (t === "job" || t === "jobs") return ["job", "jobs"];
  if (t === "financial" || t === "finance" || t === "financials") return ["finance", "financial"];
  if (t === "event" || t === "events") return ["event", "events"];
  if (t === "property" || t === "properties") return ["property", "properties"];
  if (t === "vehicle" || t === "vehicles") return ["vehicle", "vehicles"];
  if (t === "dish" || t === "dishes") return ["dish", "dishes"];
  if (t === "room" || t === "rooms") return ["room", "rooms"];
  if (t === "professional" || t === "professionals") return ["professional", "professionals"];
  if (t === "service" || t === "services") return ["service", "services"];
  if (t === "product" || t === "products") return ["product", "products"];
  if (t === "business" || t === "businesses") return ["business", "businesses"];
  if (t === "places" || t === "place" || t === "places-to-visit") return ["places", "place"];
  return [t];
}

async function fetchCategoriesByIds(ids: number[], typeAliases?: string[]): Promise<CategoryRow[]> {
  const cleanIds = Array.from(new Set(ids.filter((id) => Number.isFinite(id) && id > 0)));
  if (cleanIds.length === 0) return [];
  const params: any[] = [cleanIds];
  let typeClause = "";
  if (typeAliases && typeAliases.length > 0) {
    params.push(typeAliases);
    typeClause = ` AND category_type = ANY($2::text[])`;
  }
  const res = await db.query(
    `SELECT id, name, slug, parent_id, category_type, business_category_id, business_subcategory_id, icon_url
     FROM categories
     WHERE id = ANY($1::int[])
       AND is_deleted = FALSE
       AND COALESCE(is_active, TRUE) = TRUE
       ${typeClause}
     ORDER BY name ASC`,
    params
  );
  return res.rows;
}

async function resolveNamesToCategories(
  entries: Array<{ name: string; syntheticId: number }>,
  typeAliases: string[],
  fallbackType: string
): Promise<CategoryRow[]> {
  if (entries.length === 0) return [];
  const results: CategoryRow[] = [];
  const seenSlugs = new Set<string>();

  for (const entry of entries) {
    const cleanName = String(entry.name || "").trim();
    if (!cleanName) continue;
    const cleanSlug = toCategorySlug(cleanName);
    if (!cleanSlug || seenSlugs.has(cleanSlug)) continue;
    seenSlugs.add(cleanSlug);

    try {
      const catRes = await db.query(
        `SELECT id, name, slug, parent_id, category_type, business_category_id, business_subcategory_id, icon_url
         FROM categories
         WHERE is_deleted = FALSE
           AND COALESCE(is_active, TRUE) = TRUE
           AND category_type = ANY($1::text[])
           AND (LOWER(name) = LOWER($2) OR slug = $3)
         ORDER BY CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END, id ASC
         LIMIT 1`,
        [typeAliases, cleanName, cleanSlug]
      );
      if (catRes.rows.length > 0) {
        results.push({ ...catRes.rows[0], parent_id: null });
        continue;
      }
    } catch {
      // Fall back to synthetic listing-backed category item
    }

    results.push({
      id: entry.syntheticId,
      name: cleanName,
      slug: cleanSlug,
      parent_id: null,
      category_type: fallbackType,
      business_category_id: null,
      business_subcategory_id: null,
      icon_url: null,
    });
  }

  return results;
}

async function getUsedCategoriesForBusiness(
  bizId: number,
  type: string,
  limit: number
): Promise<CategoryRow[]> {
  const bpRes = await db.query(
    `SELECT id, institution_profile_id, category_id, subcategory_id, category_ids, subcategory_ids
     FROM business_profiles
     WHERE id = $1
     LIMIT 1`,
    [bizId]
  ).catch(() => ({ rows: [] as any[] }));

  const bpRow = bpRes.rows[0];
  const instRes = await db.query(
    `SELECT id FROM institution_profiles WHERE id = $1 OR id = $2 LIMIT 1`,
    [bizId, bpRow?.institution_profile_id || bizId]
  ).catch(() => ({ rows: [] as any[] }));
  const instId = instRes.rows[0]?.id ? Number(instRes.rows[0].id) : null;

  const scopeIds = Array.from(
    new Set(
      [bizId, bpRow?.institution_profile_id, instId]
        .map((v) => Number(v))
        .filter((v) => Number.isFinite(v) && v > 0)
    )
  );
  if (scopeIds.length === 0) return [];

  const collectForVertical = async (vType: string): Promise<CategoryRow[]> => {
    const norm = vType.toLowerCase().trim();
    const aliases = normalizeVerticalAliases(norm);

    if (norm === "business" || norm === "businesses" || norm === "places" || norm === "place" || norm === "places-to-visit") {
      if (!bpRow) return [];
      const ids: number[] = [];
      if (bpRow.category_id) ids.push(Number(bpRow.category_id));
      if (bpRow.subcategory_id) ids.push(Number(bpRow.subcategory_id));
      if (Array.isArray(bpRow.category_ids)) ids.push(...bpRow.category_ids.map(Number));
      if (Array.isArray(bpRow.subcategory_ids)) ids.push(...bpRow.subcategory_ids.map(Number));
      const rows = await fetchCategoriesByIds(ids);
      if (norm === "places" || norm === "place" || norm === "places-to-visit") {
        return rows.filter(
          (r) =>
            r.category_type === "places" ||
            r.category_type === "place" ||
            Number(r.id) === 9652 ||
            Number(r.parent_id) === 9652 ||
            Number(r.business_category_id) === 9652
        );
      }
      return rows;
    }

    if (norm === "professional" || norm === "professionals") {
      const catIds: number[] = [];
      const roleEntries: Array<{ name: string; syntheticId: number }> = [];

      try {
        const ppRes = await db.query(
          `SELECT DISTINCT category_id, subcategory_id
           FROM professional_profiles
           WHERE (business_profile_id = ANY($1::int[]) OR institution_profile_id = ANY($1::int[]))
             AND COALESCE(is_active, TRUE) = TRUE`,
          [scopeIds]
        );
        for (const row of ppRes.rows) {
          if (row.category_id) catIds.push(Number(row.category_id));
          if (row.subcategory_id) catIds.push(Number(row.subcategory_id));
        }
      } catch {
        // Optional column differences in older schemas
      }

      try {
        const staffRolesRes = await db.query(
          `SELECT DISTINCT r.id, r.name
           FROM institution_memberships im
           JOIN users u ON u.id = im.user_id
           JOIN roles r ON r.id = im.role_id
           WHERE im.institution_id = ANY($1::int[])
             AND im.is_active = TRUE
             AND COALESCE(im.is_deleted, FALSE) = FALSE
             AND COALESCE(u.is_deleted, FALSE) = FALSE
             AND r.code NOT IN ('student', 'guardian', 'parent')
           ORDER BY r.name ASC`,
          [scopeIds]
        );
        for (const r of staffRolesRes.rows) {
          if (r.name) roleEntries.push({ name: String(r.name), syntheticId: -(1000 + Number(r.id)) });
        }
      } catch {
        // Ignore if institution_memberships missing
      }

      const [fromTable, fromRoles] = await Promise.all([
        fetchCategoriesByIds(catIds, aliases),
        resolveNamesToCategories(roleEntries, aliases, "professional"),
      ]);
      const combined = [...fromTable, ...fromRoles];
      const dedup = new Map<string, CategoryRow>();
      for (const item of combined) {
        if (!dedup.has(item.slug)) dedup.set(item.slug, { ...item, parent_id: null });
      }
      return Array.from(dedup.values());
    }

    if (norm === "course" || norm === "courses" || norm === "academic") {
      const typeEntries: Array<{ name: string; syntheticId: number }> = [];
      try {
        const ptRes = await db.query(
          `SELECT DISTINCT COALESCE(pt.id, 0) AS id, COALESCE(pt.name, 'Program') AS name
           FROM institution_programs iprog
           LEFT JOIN program_types pt ON pt.id = iprog.program_type_id
           WHERE iprog.institution_id = ANY($1::int[])
             AND COALESCE(iprog.is_active, TRUE) = TRUE
             AND COALESCE(iprog.is_deleted, FALSE) = FALSE
           ORDER BY name ASC`,
          [scopeIds]
        );
        for (const row of ptRes.rows) {
          if (row.name) typeEntries.push({ name: String(row.name), syntheticId: -(2000 + Number(row.id || 0)) });
        }
      } catch {
        // Ignore if institution_programs missing
      }
      return resolveNamesToCategories(typeEntries, aliases, "course");
    }

    if (norm === "job" || norm === "jobs") {
      const deptEntries: Array<{ name: string; syntheticId: number }> = [];
      try {
        const jRes = await db.query(
          `SELECT DISTINCT COALESCE(NULLIF(TRIM(sjp.department), ''), NULLIF(TRIM(sjp.employment_type), ''), 'General') AS dept
           FROM staff_job_postings sjp
           WHERE sjp.institution_id = ANY($1::int[])
             AND LOWER(COALESCE(sjp.status, 'active')) IN ('active', 'open')
           ORDER BY dept ASC`,
          [scopeIds]
        );
        jRes.rows.forEach((row: any, idx: number) => {
          if (row.dept) deptEntries.push({ name: String(row.dept), syntheticId: -(3000 + idx + 1) });
        });
      } catch {
        // Ignore if staff_job_postings missing
      }
      return resolveNamesToCategories(deptEntries, aliases, "job");
    }

    if (norm === "product" || norm === "products") {
      try {
        const prodRes = await db.query(
          `SELECT DISTINCT mp.category_id, mp.subcategory_id
           FROM master_products mp
           WHERE COALESCE(mp.is_active, TRUE) = TRUE
             AND COALESCE(mp.is_deleted, FALSE) = FALSE
             AND (
               mp.business_profile_id = ANY($1::int[])
               OR mp.id IN (
                 SELECT bprod.master_product_id
                 FROM business_products bprod
                 WHERE (bprod.business_profile_id = ANY($1::int[]) OR bprod.business_id = ANY($1::int[]))
                   AND COALESCE(bprod.is_available, TRUE) = TRUE
               )
             )`,
          [scopeIds]
        );
        const ids: number[] = [];
        for (const r of prodRes.rows) {
          if (r.category_id) ids.push(Number(r.category_id));
          if (r.subcategory_id) ids.push(Number(r.subcategory_id));
        }
        return (await fetchCategoriesByIds(ids, aliases)).map((r) => ({ ...r, parent_id: null }));
      } catch {
        return [];
      }
    }

    if (norm === "service" || norm === "services") {
      try {
        const servRes = await db.query(
          `SELECT DISTINCT ms.category_id, ms.subcategory_id
           FROM master_services ms
           WHERE COALESCE(ms.is_active, TRUE) = TRUE
             AND COALESCE(ms.is_deleted, FALSE) = FALSE
             AND (
               ms.business_profile_id = ANY($1::int[])
               OR ms.id IN (
                 SELECT bserv.master_service_id
                 FROM business_services bserv
                 WHERE bserv.business_id = ANY($1::int[])
                   AND COALESCE(bserv.is_active, TRUE) = TRUE
               )
               OR ms.id IN (
                 SELECT ps.master_service_id
                 FROM professional_services ps
                 JOIN professional_profiles pp ON pp.id = ps.professional_id
                 WHERE (pp.business_profile_id = ANY($1::int[]) OR pp.institution_profile_id = ANY($1::int[]))
                   AND COALESCE(ps.is_active, TRUE) = TRUE
               )
             )`,
          [scopeIds]
        );
        const ids: number[] = [];
        for (const r of servRes.rows) {
          if (r.category_id) ids.push(Number(r.category_id));
          if (r.subcategory_id) ids.push(Number(r.subcategory_id));
        }
        return (await fetchCategoriesByIds(ids, aliases)).map((r) => ({ ...r, parent_id: null }));
      } catch {
        return [];
      }
    }

    const verticalCodeMap: Record<string, string[]> = {
      property: ["properties"],
      properties: ["properties"],
      vehicle: ["vehicles"],
      vehicles: ["vehicles"],
      event: ["events"],
      events: ["events"],
      dish: ["restaurants", "dishes", "dish"],
      dishes: ["restaurants", "dishes", "dish"],
      room: ["hotels"],
      rooms: ["hotels"],
      financial: ["finance", "financial"],
      finance: ["finance", "financial"],
    };

    const verticalCodes = verticalCodeMap[norm];
    if (verticalCodes) {
      const recordEntries: Array<{ name: string; syntheticId: number }> = [];
      try {
        const recRes = await db.query(
          `SELECT DISTINCT
             c.id AS c_id, c.name AS c_name,
             subc.id AS subc_id, subc.name AS subc_name
           FROM business_records br
           LEFT JOIN master_records c ON c.id = br.category_id
           LEFT JOIN master_records subc ON subc.id = br.subcategory_id
           WHERE br.business_id = ANY($1::int[])
             AND br.vertical_code = ANY($2::text[])
             AND (br.is_deleted IS NULL OR br.is_deleted = FALSE)
             AND (br.is_active = TRUE OR br.is_active IS NULL)`,
          [scopeIds, verticalCodes]
        );
        for (const row of recRes.rows) {
          if (row.subc_name && row.subc_id) {
            recordEntries.push({ name: String(row.subc_name), syntheticId: -(100000 + Number(row.subc_id)) });
          } else if (row.c_name && row.c_id) {
            recordEntries.push({ name: String(row.c_name), syntheticId: -(100000 + Number(row.c_id)) });
          }
        }
      } catch {
        // Ignore if business_records missing
      }

      if (norm === "dish" || norm === "dishes") {
        try {
          const mcRes = await db.query(
            `SELECT DISTINCT mc.id, mc.name
             FROM business_records br
             JOIN dishes d ON d.record_id = br.id
             JOIN menu_categories mc ON mc.id = d.menu_category_id
             WHERE br.business_id = ANY($1::int[])
               AND br.vertical_code = ANY($2::text[])
               AND (br.is_deleted IS NULL OR br.is_deleted = FALSE)
               AND (br.is_active = TRUE OR br.is_active IS NULL)
               AND mc.name IS NOT NULL`,
            [scopeIds, verticalCodes]
          );
          for (const row of mcRes.rows) {
            if (row.name) recordEntries.push({ name: String(row.name), syntheticId: -(200000 + Number(row.id)) });
          }
        } catch {
          // Optional dishes join
        }
      }

      return resolveNamesToCategories(recordEntries, aliases, norm);
    }

    return [];
  };

  if (!type || type === "all") {
    const allVerticals = [
      "business",
      "professional",
      "product",
      "service",
      "course",
      "job",
      "property",
      "vehicle",
      "event",
      "dish",
      "room",
    ];
    const nested = await Promise.all(allVerticals.map((v) => collectForVertical(v)));
    const flat = nested.flat();
    const dedup = new Map<string, CategoryRow>();
    for (const item of flat) {
      const key = `${item.category_type}:${item.slug}`;
      if (!dedup.has(key)) dedup.set(key, item);
    }
    return Array.from(dedup.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, limit);
  }

  const items = await collectForVertical(type);
  return items.sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "all";
    const parentIdParam = searchParams.get("parentId") || searchParams.get("parent_id");
    const parentId = parentIdParam ? Number(parentIdParam) : null;
    const onlyRoot = searchParams.get("onlyRoot") === "true";
    const onlyUsed = searchParams.get("onlyUsed") === "true" || searchParams.get("onlyUsedByListings") === "true";
    const limit = Math.max(1, Math.min(500, Number(searchParams.get("limit")) || 300));
    const bizParam = searchParams.get("businessId") || searchParams.get("business_id");
    const bizId = bizParam && /^\d+$/.test(bizParam) ? Number(bizParam) : null;

    if (onlyUsed && bizId) {
      let usedRows = await getUsedCategoriesForBusiness(bizId, type, limit);
      const idParam = searchParams.get("id");
      const slugParam = searchParams.get("slug") || (!/^\d+$/.test(idParam || "") && idParam ? idParam : null);
      if (idParam && /^-?\d+$/.test(idParam)) {
        const targetId = Number(idParam);
        usedRows = usedRows.filter((r) => Number(r.id) === targetId);
      } else if (slugParam) {
        const cleanSlug = toCategorySlug(slugParam);
        usedRows = usedRows.filter((r) => r.slug === cleanSlug || toCategorySlug(r.name) === cleanSlug);
      }
      return NextResponse.json({
        success: true,
        data: usedRows,
        total: usedRows.length,
      });
    }

    const conditions = [
      "is_deleted = FALSE",
      "COALESCE(is_active, TRUE) = TRUE",
      "COALESCE(is_seo_active, TRUE) = TRUE",
    ];
    const params: any[] = [];

    if (bizId) {
      params.push(bizId);
      const bIdx = params.length;
      conditions.push(`(
        EXISTS (
          SELECT 1 FROM business_profiles bp
          WHERE bp.id = $${bIdx}
            AND (
              categories.id = bp.category_id
              OR categories.id = bp.subcategory_id
              OR categories.id = ANY(COALESCE(bp.category_ids, '{}'))
              OR categories.id = ANY(COALESCE(bp.subcategory_ids, '{}'))
              OR categories.id IN (
                SELECT parent_id FROM categories c_child
                WHERE c_child.id = bp.category_id OR c_child.id = bp.subcategory_id OR c_child.id = ANY(COALESCE(bp.category_ids, '{}'))
              )
            )
        )
        OR EXISTS (
          SELECT 1 FROM master_products mp
          WHERE (mp.business_profile_id = $${bIdx} OR mp.id IN (SELECT bprod.master_product_id FROM business_products bprod WHERE bprod.business_id = $${bIdx} OR bprod.business_profile_id = $${bIdx}))
            AND (categories.id = mp.category_id OR categories.id = mp.subcategory_id OR categories.id IN (SELECT parent_id FROM categories c_p WHERE c_p.id = mp.category_id))
        )
        OR EXISTS (
          SELECT 1 FROM master_services ms
          WHERE (ms.business_profile_id = $${bIdx} OR ms.id IN (SELECT bserv.master_service_id FROM business_services bserv WHERE bserv.business_id = $${bIdx}))
            AND (categories.id = ms.category_id OR categories.id = ms.subcategory_id OR categories.id IN (SELECT parent_id FROM categories c_s WHERE c_s.id = ms.category_id))
        )
        OR NOT EXISTS (
          SELECT 1 FROM business_profiles bp
          WHERE bp.id = $${bIdx} AND (bp.category_id IS NOT NULL OR array_length(bp.category_ids, 1) > 0)
        )
      )`);
    }

    const bizCatParam = searchParams.get("businessCategoryId") || searchParams.get("business_category_id");
    const bizCatId = bizCatParam && /^\d+$/.test(bizCatParam) ? Number(bizCatParam) : null;
    if (bizCatId) {
      params.push(bizCatId);
      conditions.push(`(business_category_id = $${params.length} OR id = $${params.length})`);
    }

    if (type && type !== "all") {
      if (type === "course" || type === "courses") {
        conditions.push(`category_type IN ('academic', 'course', 'courses')`);
      } else if (type === "job" || type === "jobs") {
        conditions.push(`category_type IN ('job', 'jobs')`);
      } else if (type === "financial" || type === "finance" || type === "financials") {
        conditions.push(`category_type IN ('finance', 'financial')`);
      } else if (type === "event" || type === "events") {
        conditions.push(`category_type IN ('event', 'events')`);
      } else if (type === "property" || type === "properties") {
        conditions.push(`category_type IN ('property', 'properties')`);
      } else if (type === "vehicle" || type === "vehicles") {
        conditions.push(`category_type IN ('vehicle', 'vehicles')`);
      } else if (type === "dish" || type === "dishes") {
        conditions.push(`category_type IN ('dish', 'dishes')`);
      } else if (type === "room" || type === "rooms") {
        conditions.push(`category_type IN ('room', 'rooms')`);
      } else if (type === "professional" || type === "professionals") {
        conditions.push(`category_type IN ('professional', 'professionals')`);
      } else if (type === "service" || type === "services") {
        conditions.push(`category_type IN ('service', 'services')`);
      } else if (type === "product" || type === "products") {
        conditions.push(`category_type IN ('product', 'products')`);
      } else if (type === "business" || type === "businesses") {
        conditions.push(`category_type IN ('business', 'businesses')`);
      } else if (type === "places" || type === "place" || type === "places-to-visit") {
        conditions.push(`(category_type IN ('places', 'place') OR parent_id = 9652 OR business_category_id = 9652)`);
      } else {
        params.push(type);
        conditions.push(`category_type = $${params.length}`);
      }
    }

    const idParam = searchParams.get("id");
    const slugParam = searchParams.get("slug") || (!/^\d+$/.test(idParam || "") && idParam ? idParam : null);
    const id = idParam && /^\d+$/.test(idParam) ? Number(idParam) : null;
    let exactSlugParam = "";
    if (id) {
      params.push(id);
      conditions.push(`id = $${params.length}`);
    } else if (slugParam) {
      const cleanSlug = slugParam.toLowerCase().trim();
      exactSlugParam = cleanSlug;
      const namePattern1 = `%${cleanSlug.replace(/-/g, " ")}%`;
      const namePattern2 = `%${cleanSlug.replace(/-/g, " ").replace(/\band\b/g, "&")}%`;
      const namePattern3 = `%${cleanSlug.replace(/-/g, " ").replace(/\band\b/g, "%")}%`;
      const tokens = cleanSlug.split("-").filter((t) => t && t !== "and" && t !== "dish" && t !== "vehicle" && t !== "property");
      const wildcardPattern = tokens.length > 0 ? `%${tokens.join("%")}%` : `%${cleanSlug}%`;
      params.push(cleanSlug);
      params.push(`%${cleanSlug}%`);
      params.push(namePattern1);
      params.push(namePattern2);
      params.push(namePattern3);
      params.push(wildcardPattern);
      conditions.push(`(
        slug = $${params.length - 5}
        OR slug LIKE $${params.length - 4}
        OR name ILIKE $${params.length - 3}
        OR name ILIKE $${params.length - 2}
        OR name ILIKE $${params.length - 1}
        OR slug ILIKE $${params.length}
        OR name ILIKE $${params.length}
      )`);
    } else if (parentId !== null && !isNaN(parentId)) {
      params.push(parentId);
      conditions.push(`parent_id = $${params.length}`);
    } else if (onlyRoot && !bizCatId) {
      if (type === "places" || type === "place" || type === "places-to-visit") {
        conditions.push("(parent_id = 9652 OR parent_id IS NULL)");
      } else {
        conditions.push("parent_id IS NULL");
      }
    }

    const isAcademicType = type === "course" || type === "courses" || type === "academic";
    const safeExactSlug = exactSlugParam.replace(/'/g, "''");
    const orderClause = exactSlugParam
      ? `ORDER BY 
          CASE 
            WHEN slug = '${safeExactSlug}' THEN 0
            WHEN slug IN ('dish-${safeExactSlug}', 'property-${safeExactSlug}', 'vehicle-${safeExactSlug}', 'event-${safeExactSlug}', 'finance-${safeExactSlug}', 'room-${safeExactSlug}', 'job-${safeExactSlug}', 'service-${safeExactSlug}', 'product-${safeExactSlug}', 'business-${safeExactSlug}', 'professional-${safeExactSlug}', 'places-${safeExactSlug}') THEN 0
            WHEN parent_id IS NULL AND slug LIKE '${safeExactSlug}%' THEN 1
            WHEN parent_id IS NULL AND LOWER(name) LIKE '${safeExactSlug.replace(/-/g, " ")}%' THEN 2
            WHEN parent_id IS NULL THEN 3
            WHEN slug LIKE '${safeExactSlug}%' THEN 4
            ELSE 5
          END,
          CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END,
          ${isAcademicType ? "" : "CASE WHEN category_type = 'academic' THEN 1 ELSE 0 END,"}
          CASE WHEN name ~ '^[0-9]' THEN 1 ELSE 0 END,
          name ASC`
      : `ORDER BY 
          CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END,
          CASE WHEN name ~ '^[0-9]' THEN 1 ELSE 0 END,
          name ASC`;

    const query = `
      SELECT id, name, slug, parent_id, category_type, business_category_id, business_subcategory_id, icon_url
      FROM categories
      WHERE ${conditions.join(" AND ")}
      ${orderClause}
      LIMIT $${params.length + 1}
    `;

    let res;
    try {
      res = await db.query(query, [...params, limit]);
    } catch (dbErr: any) {
      if (dbErr?.message && dbErr.message.includes("is_seo_active")) {
        // Auto-migrate column on production/staging DB
        await db.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS is_seo_active BOOLEAN DEFAULT TRUE`).catch(() => {});
        // Fallback query without is_seo_active
        const fallbackConditions = conditions.filter((c) => !c.includes("is_seo_active"));
        const fallbackQuery = `
          SELECT id, name, slug, parent_id, category_type, business_category_id, business_subcategory_id, icon_url
          FROM categories
          WHERE ${fallbackConditions.join(" AND ")}
          ${orderClause}
          LIMIT $${params.length + 1}
        `;
        res = await db.query(fallbackQuery, [...params, limit]);
      } else {
        throw dbErr;
      }
    }

    return NextResponse.json({
      success: true,
      data: res.rows,
      total: res.rows.length,
    });
  } catch (err: any) {
    console.error("[public categories GET] error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
