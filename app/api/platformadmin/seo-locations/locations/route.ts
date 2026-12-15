import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { resolveBusinessScopeContext, type BusinessScopeContext } from "@/lib/tenancy/business-scope";
import {
  getBusinessSeoPreferenceMap,
  upsertBusinessSeoPreferences,
} from "@/lib/db/business-seo-preferences";
import {
  ensureLocationHierarchySchema,
  toLocationSlug,
} from "@/lib/db/ensure-location-hierarchy";
import {
  buildSeoDefaultsForLocation,
  checkDuplicateLocation,
  upsertPostalCodeAndLink,
} from "@/lib/db/location-seo-helpers";

export const dynamic = "force-dynamic";

async function resolveScopedLocationIds(scope: BusinessScopeContext): Promise<number[] | null> {
  if (!scope.isBusinessMode || !scope.businessId) return null;
  if (scope.locationNames.length === 0) return [];

  const terms = Array.from(
    new Set(
      scope.locationNames.flatMap((name) => {
        const clean = name.trim().toLowerCase();
        const slug = toLocationSlug(clean);
        return slug && slug !== clean ? [clean, slug] : [clean];
      })
    )
  ).filter(Boolean);

  if (terms.length === 0) return [];

  const res = await db.query<{ id: number }>(
    `WITH RECURSIVE matched AS (
      SELECT id, parent_id
      FROM locations
      WHERE is_deleted = FALSE
        AND (LOWER(name) = ANY($1::text[]) OR LOWER(slug) = ANY($1::text[]))
    ),
    ancestors AS (
      SELECT id, parent_id FROM matched
      UNION
      SELECT p.id, p.parent_id
      FROM locations p
      JOIN ancestors a ON a.parent_id = p.id
      WHERE p.is_deleted = FALSE
    )
    SELECT DISTINCT id FROM ancestors`,
    [terms]
  );

  return res.rows.map((r) => Number(r.id));
}

async function computeSummary(
  scopedLocationIds: number[] | null,
  isBusinessMode: boolean,
  businessId: number | null | undefined,
  scopeIds: number[]
) {
  const [summaryRes, postalRes] = await Promise.all([
    db.query(
      scopedLocationIds !== null
        ? `SELECT id, COALESCE(is_seo_active, TRUE) AS is_seo_active
           FROM locations
           WHERE is_deleted = FALSE AND id = ANY($1::int[])`
        : `SELECT 
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = TRUE AND is_deleted = FALSE) AS active_count,
            COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = FALSE AND is_deleted = FALSE) AS inactive_count,
            COUNT(*) FILTER (WHERE is_deleted = FALSE) AS total_count
          FROM locations`,
      scopedLocationIds !== null ? [scopedLocationIds] : []
    ),
    db.query(
      `SELECT
         COUNT(*)::int AS total_postal,
         COUNT(*) FILTER (WHERE COALESCE(is_seo_active, TRUE) = TRUE)::int AS active_postal
       FROM postal_codes`
    ),
  ]);

  const totalPostalCodes = Number(postalRes.rows[0]?.total_postal || 0);
  const seoActivePostalCodes = Number(postalRes.rows[0]?.active_postal || 0);

  if (scopedLocationIds !== null) {
    const prefMap = isBusinessMode
      ? await getBusinessSeoPreferenceMap(scopeIds, businessId ?? null, "location")
      : new Map<number, boolean>();
    let active = 0;
    let inactive = 0;
    for (const row of summaryRes.rows as Array<{ id: number; is_seo_active: boolean }>) {
      const eff = prefMap.has(Number(row.id))
        ? prefMap.get(Number(row.id))!
        : row.is_seo_active !== false;
      if (eff) active += 1;
      else inactive += 1;
    }
    return {
      seoActive: active,
      inactive,
      total: summaryRes.rows.length,
      totalPostalCodes,
      seoActivePostalCodes,
    };
  }

  return {
    seoActive: Number(summaryRes.rows[0]?.active_count || 0),
    inactive: Number(summaryRes.rows[0]?.inactive_count || 0),
    total: Number(summaryRes.rows[0]?.total_count || 0),
    totalPostalCodes,
    seoActivePostalCodes,
  };
}

export async function GET(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureLocationHierarchySchema();

    const { searchParams } = new URL(req.url);
    const parentIdParam = searchParams.get("parent_id");
    const parentId = parentIdParam && /^\d+$/.test(parentIdParam) ? Number(parentIdParam) : null;
    const search = searchParams.get("search")?.trim() || "";
    const typeFilter = (searchParams.get("type") || "all").trim().toLowerCase();
    const page = Math.max(1, Number(searchParams.get("page") || 1) || 1);
    const limit = Math.min(200, Math.max(10, Number(searchParams.get("limit") || 50) || 50));
    const offset = (page - 1) * limit;

    const scope = await resolveBusinessScopeContext(db, { req });
    const isBusinessMode = Boolean(scope.isBusinessMode && scope.businessId);
    const scopedLocationIds = await resolveScopedLocationIds(scope);
    const prefMap = isBusinessMode
      ? await getBusinessSeoPreferenceMap(scope.scopeIds, scope.businessId, "location")
      : new Map<number, boolean>();

    const summary = await computeSummary(
      scopedLocationIds,
      isBusinessMode,
      scope.businessId,
      scope.scopeIds
    );

    const breadcrumbs: Array<{ id: number | null; name: string; type: string; slug?: string }> = [
      { id: null, name: "All locations", type: "root" },
    ];

    let currentParent: any = null;

    if (parentId !== null) {
      const ancestorRes = await db.query(
        `WITH RECURSIVE ancestors AS (
          SELECT id, name, slug, type, parent_id, country_code, country, state, county, city, neighborhood, postal_code, pincode, 1 as depth
          FROM locations
          WHERE id = $1 AND is_deleted = FALSE
          UNION ALL
          SELECT p.id, p.name, p.slug, p.type, p.parent_id, p.country_code, p.country, p.state, p.county, p.city, p.neighborhood, p.postal_code, p.pincode, a.depth + 1
          FROM locations p
          JOIN ancestors a ON a.parent_id = p.id
          WHERE p.is_deleted = FALSE
        )
        SELECT * FROM ancestors ORDER BY depth DESC`,
        [parentId]
      );

      for (const row of ancestorRes.rows) {
        breadcrumbs.push({
          id: row.id,
          name: row.name,
          type: row.type,
          slug: row.slug,
        });
      }

      if (ancestorRes.rows.length > 0) {
        currentParent = ancestorRes.rows[ancestorRes.rows.length - 1];
      }
    }

    // Special mode: viewing ZIP / PIN Codes directly
    if (typeFilter === "postal_code") {
      const pcConds: string[] = ["1=1"];
      const pcParams: any[] = [];
      let joinSql = "";

      if (parentId !== null) {
        pcParams.push(parentId);
        const pIdx = pcParams.length;
        joinSql = `LEFT JOIN location_postal_mappings lpm_filter ON lpm_filter.postal_code_id = pc.id AND lpm_filter.location_id = $${pIdx}`;
        const parentType = String(currentParent?.type || "").toLowerCase();
        if (parentType === "country") {
          const cc = currentParent?.country_code || (currentParent?.slug === "india" ? "IN" : "US");
          pcParams.push(cc);
          pcConds.push(`(lpm_filter.id IS NOT NULL OR pc.country_code = $${pcParams.length})`);
        } else if (parentType === "state") {
          pcParams.push(currentParent?.name || "");
          pcConds.push(`(lpm_filter.id IS NOT NULL OR LOWER(COALESCE(pc.state_name, '')) = LOWER($${pcParams.length}))`);
        } else {
          pcConds.push(`lpm_filter.id IS NOT NULL`);
        }
      }

      if (search) {
        pcParams.push(`%${search}%`);
        const sIdx = pcParams.length;
        pcConds.push(
          `(pc.code ILIKE $${sIdx} OR COALESCE(pc.primary_city, '') ILIKE $${sIdx} OR COALESCE(pc.place_name, '') ILIKE $${sIdx} OR COALESCE(pc.county_or_district, '') ILIKE $${sIdx} OR COALESCE(pc.state_name, '') ILIKE $${sIdx})`
        );
      }

      const whereSql = `WHERE ${pcConds.join(" AND ")}`;
      const [pcCountRes, pcRowsRes] = await Promise.all([
        db.query(
          `SELECT COUNT(DISTINCT pc.id)::int AS cnt FROM postal_codes pc ${joinSql} ${whereSql}`,
          pcParams
        ),
        db.query(
          `SELECT DISTINCT pc.*,
             (SELECT COUNT(*)::int FROM location_postal_mappings m WHERE m.postal_code_id = pc.id) AS linked_locations_count
           FROM postal_codes pc
           ${joinSql}
           ${whereSql}
           ORDER BY pc.code ASC
           LIMIT $${pcParams.length + 1} OFFSET $${pcParams.length + 2}`,
          [...pcParams, limit, offset]
        ),
      ]);

      const totalCount = Number(pcCountRes.rows[0]?.cnt || 0);
      return NextResponse.json({
        success: true,
        summary,
        breadcrumbs,
        currentParent,
        locations: [],
        postalCodes: pcRowsRes.rows,
        totalCount,
        pagination: {
          page,
          limit,
          totalCount,
          totalPages: Math.max(1, Math.ceil(totalCount / limit)),
        },
      });
    }

    // Standard Geographic Hierarchy Query
    const conditions: string[] = ["l.is_deleted = FALSE"];
    const params: any[] = [];
    let childCountScopeSql = "";

    if (scopedLocationIds !== null) {
      params.push(scopedLocationIds);
      const scopeIdx = params.length;
      conditions.push(`l.id = ANY($${scopeIdx}::int[])`);
      childCountScopeSql = ` AND child.id = ANY($${scopeIdx}::int[])`;
    }

    if (parentId !== null) {
      params.push(parentId);
      conditions.push(`l.parent_id = $${params.length}`);
    } else if (typeFilter !== "all" && search) {
      // Allow global filtered search across a specific type when at root with search
    } else if (typeFilter === "all") {
      conditions.push(`(l.parent_id IS NULL OR l.type = 'country')`);
    } else if (typeFilter === "country") {
      conditions.push(`(l.parent_id IS NULL OR l.type = 'country')`);
    }

    if (typeFilter !== "all") {
      if (typeFilter === "neighborhood") {
        conditions.push(`l.type IN ('neighborhood', 'area')`);
      } else {
        params.push(typeFilter);
        conditions.push(`l.type = $${params.length}`);
      }
    }

    if (search) {
      params.push(`%${search}%`);
      const sIdx = params.length;
      conditions.push(
        `(l.name ILIKE $${sIdx} OR l.slug ILIKE $${sIdx} OR COALESCE(l.postal_code, l.pincode, '') ILIKE $${sIdx} OR COALESCE(l.county, '') ILIKE $${sIdx})`
      );
    }

    const whereStr = `WHERE ${conditions.join(" AND ")}`;

    const [countRes, locRes, linkedPostalRes] = await Promise.all([
      db.query(`SELECT COUNT(*)::int AS total FROM locations l ${whereStr}`, params),
      db.query(
        `SELECT 
          l.id,
          l.name,
          l.slug,
          l.type,
          l.parent_id,
          l.country_code,
          l.country,
          l.state,
          l.county,
          l.city,
          COALESCE(l.neighborhood, l.area) AS neighborhood,
          l.area,
          COALESCE(l.postal_code, l.pincode) AS postal_code,
          l.pincode,
          l.latitude,
          l.longitude,
          l.description,
          COALESCE(l.is_active, TRUE) AS is_active,
          COALESCE(l.is_seo_active, TRUE) AS is_seo_active,
          l.seo_title,
          l.seo_description,
          l.seo_keywords,
          l.canonical_url,
          l.source_name,
          l.population,
          (
            SELECT COUNT(*)::INT 
            FROM locations child 
            WHERE child.parent_id = l.id AND child.is_deleted = FALSE${childCountScopeSql}
          ) AS children_count,
          (
            SELECT COUNT(*)::INT
            FROM locations child
            WHERE child.parent_id = l.id
              AND child.is_deleted = FALSE
              AND COALESCE(child.is_seo_active, TRUE) = TRUE
              ${childCountScopeSql}
          ) AS active_children_count,
          (
            SELECT COUNT(*)::INT
            FROM location_postal_mappings lpm
            WHERE lpm.location_id = l.id
          ) AS postal_codes_count
        FROM locations l
        ${whereStr}
        ORDER BY 
          CASE 
            WHEN l.type = 'country' THEN 1 
            WHEN l.type = 'state' THEN 2 
            WHEN l.type = 'county' THEN 3
            WHEN l.type = 'city' THEN 4
            WHEN l.type = 'town' THEN 5
            WHEN l.type IN ('neighborhood', 'area') THEN 6
            ELSE 7 
          END,
          l.name ASC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      parentId !== null
        ? db.query(
            `SELECT pc.*,
               lpm.relationship_type,
               lpm.is_primary,
               (SELECT COUNT(*)::int FROM location_postal_mappings m WHERE m.postal_code_id = pc.id) AS linked_locations_count
             FROM location_postal_mappings lpm
             JOIN postal_codes pc ON pc.id = lpm.postal_code_id
             WHERE lpm.location_id = $1
             ORDER BY pc.code ASC
             LIMIT 100`,
            [parentId]
          )
        : Promise.resolve({ rows: [] }),
    ]);

    const totalCount = Number(countRes.rows[0]?.total || 0);
    const locations = isBusinessMode
      ? locRes.rows.map((loc: any) => ({
          ...loc,
          is_seo_active: prefMap.has(Number(loc.id))
            ? prefMap.get(Number(loc.id))!
            : loc.is_seo_active,
        }))
      : locRes.rows;

    return NextResponse.json({
      success: true,
      summary,
      breadcrumbs,
      currentParent,
      locations,
      postalCodes: linkedPostalRes.rows,
      totalCount,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      },
    });
  } catch (err: any) {
    console.error("[SEO Locations GET] error:", err);
    const msg = err?.message || "Failed to load locations";
    const status = msg === "Unauthorized" || msg === "User not found" ? 401 : msg.includes("Forbidden") ? 403 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireBusinessOrPlatformAdmin(req);
    await ensureLocationHierarchySchema();
    const body = await req.json();
    const { id, ids, postal_code_id, is_seo_active, cascade } = body;

    if (typeof is_seo_active !== "boolean") {
      return NextResponse.json({ error: "is_seo_active (boolean) is required." }, { status: 400 });
    }

    const scope = await resolveBusinessScopeContext(db, { req });
    const isBusinessMode = Boolean(scope.isBusinessMode && scope.businessId);
    const scopedLocationIds = await resolveScopedLocationIds(scope);

    // 1. Toggle SEO Active on a postal_codes row directly
    if (postal_code_id) {
      const pcId = Number(postal_code_id);
      const upd = await db.query(
        `UPDATE postal_codes
         SET is_seo_active = $1, is_active = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [is_seo_active, pcId]
      );
      if (upd.rows.length === 0) {
        return NextResponse.json({ error: "Postal code not found." }, { status: 404 });
      }
      const summary = await computeSummary(scopedLocationIds, isBusinessMode, scope.businessId, scope.scopeIds);
      return NextResponse.json({ success: true, postalCode: upd.rows[0], summary });
    }

    // 2. Bulk toggle array of location IDs
    if (Array.isArray(ids) && ids.length > 0 && !isBusinessMode) {
      const numIds = ids.map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0);
      await db.query(
        `UPDATE locations
         SET is_seo_active = $1, is_active = $1, updated_at = NOW()
         WHERE id = ANY($2::int[]) AND is_deleted = FALSE`,
        [is_seo_active, numIds]
      );
      const summary = await computeSummary(scopedLocationIds, isBusinessMode, scope.businessId, scope.scopeIds);
      return NextResponse.json({ success: true, updatedCount: numIds.length, summary });
    }

    if (!id) {
      return NextResponse.json({ error: "id is required." }, { status: 400 });
    }

    const numId = Number(id);
    if (scopedLocationIds !== null && !scopedLocationIds.includes(numId)) {
      return NextResponse.json(
        { error: "Forbidden: Location is outside your business scope." },
        { status: 403 }
      );
    }

    let updated: any;
    let childrenUpdated = 0;

    if (isBusinessMode && scope.businessId) {
      const locRes = await db.query(
        `SELECT id, name, slug, type, parent_id, COALESCE(is_active, TRUE) AS is_active, COALESCE(is_seo_active, TRUE) AS is_seo_active
         FROM locations WHERE id = $1 AND is_deleted = FALSE LIMIT 1`,
        [numId]
      );
      if (locRes.rows.length === 0) {
        return NextResponse.json({ error: "Location not found." }, { status: 404 });
      }
      updated = { ...locRes.rows[0], is_seo_active };

      const targetIds = [numId];
      if (cascade) {
        const childRes = await db.query<{ id: number }>(
          scopedLocationIds !== null
            ? `SELECT id FROM locations WHERE parent_id = $1 AND is_deleted = FALSE AND id = ANY($2::int[])`
            : `SELECT id FROM locations WHERE parent_id = $1 AND is_deleted = FALSE`,
          scopedLocationIds !== null ? [numId, scopedLocationIds] : [numId]
        );
        for (const r of childRes.rows) targetIds.push(Number(r.id));
        childrenUpdated = childRes.rows.length;
      }

      await upsertBusinessSeoPreferences({
        businessId: scope.businessId,
        entityType: "location",
        entityIds: targetIds,
        isSeoActive: is_seo_active,
        updatedBy: user?.id ?? null,
      });
    } else {
      const updateRes = await db.query(
        `UPDATE locations
         SET is_seo_active = $1, is_active = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, name, slug, type, parent_id, is_active, is_seo_active`,
        [is_seo_active, numId]
      );
      if (updateRes.rows.length === 0) {
        return NextResponse.json({ error: "Location not found." }, { status: 404 });
      }
      updated = updateRes.rows[0];

      if (cascade) {
        const cascadeRes = await db.query(
          `WITH RECURSIVE sub AS (
             SELECT id FROM locations WHERE parent_id = $2 AND is_deleted = FALSE
             UNION ALL
             SELECT l.id FROM locations l JOIN sub s ON l.parent_id = s.id WHERE l.is_deleted = FALSE
           )
           UPDATE locations
           SET is_seo_active = $1, is_active = $1, updated_at = NOW()
           WHERE id IN (SELECT id FROM sub)
           RETURNING id`,
          [is_seo_active, numId]
        );
        childrenUpdated = cascadeRes.rowCount || 0;
      }
    }

    const summary = await computeSummary(scopedLocationIds, isBusinessMode, scope.businessId, scope.scopeIds);

    return NextResponse.json({
      success: true,
      data: updated,
      childrenUpdated,
      summary,
    });
  } catch (err: any) {
    const status = err.message === "Forbidden: Admin access required" ? 403 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureLocationHierarchySchema();
    const scope = await resolveBusinessScopeContext(db, { req });

    const body = await req.json();
    const {
      name,
      slug: rawSlug,
      type,
      parent_id,
      country,
      country_code,
      state,
      county,
      city,
      neighborhood,
      postal_code,
      latitude,
      longitude,
      description,
      is_active = true,
      is_seo_active = true,
      seo_title,
      seo_description,
      seo_keywords,
      canonical_url,
    } = body;

    const cleanType = String(type || "city").toLowerCase().trim();
    const parentId = parent_id ? Number(parent_id) : null;

    // Adding a ZIP / PIN Code directly into postal_codes & mapping to parent location
    if (cleanType === "postal_code") {
      const code = String(postal_code || name || "").trim();
      if (!code) {
        return NextResponse.json({ error: "Postal / ZIP / PIN code is required." }, { status: 400 });
      }
      const seoDefaults = await buildSeoDefaultsForLocation({
        name: name?.trim() || code,
        slug: toLocationSlug(code),
        type: "postal_code",
        parentId,
        country,
        state,
        city,
        seoTitle: seo_title,
        seoDescription: seo_description,
        seoKeywords: seo_keywords,
        canonicalUrl: canonical_url,
        businessId: scope.businessId,
      });

      const resolvedCountry = country || seoDefaults.ancestors.country || "USA";
      const resolvedCountryCode =
        country_code ||
        seoDefaults.ancestors.country_code ||
        (resolvedCountry.toLowerCase().includes("india") ? "IN" : "US");

      const postalRecord = await upsertPostalCodeAndLink({
        code,
        countryCode: resolvedCountryCode,
        countryName: resolvedCountry,
        stateName: state || seoDefaults.ancestors.state,
        countyOrDistrict: county || seoDefaults.ancestors.county,
        primaryCity: city || seoDefaults.ancestors.city,
        placeName: name?.trim() && name.trim() !== code ? name.trim() : seoDefaults.ancestors.neighborhood || city || null,
        latitude: latitude !== undefined && latitude !== "" && latitude !== null ? Number(latitude) : null,
        longitude: longitude !== undefined && longitude !== "" && longitude !== null ? Number(longitude) : null,
        description: description || null,
        isActive: Boolean(is_active),
        isSeoActive: Boolean(is_seo_active),
        seoTitle: seo_title || seoDefaults.seo_title,
        seoDescription: seo_description || seoDefaults.seo_description,
        seoKeywords: seo_keywords || seoDefaults.seo_keywords,
        canonicalUrl: canonical_url || seoDefaults.canonical_url,
        sourceName: "Manual Admin Entry",
        locationId: parentId,
        relationshipType: "covers",
      });

      return NextResponse.json({ success: true, postalCode: postalRecord });
    }

    if (!name?.trim()) {
      return NextResponse.json({ error: "Location name is required." }, { status: 400 });
    }

    const cleanName = name.trim();
    const slug = toLocationSlug(rawSlug?.trim() || cleanName);
    if (!slug) {
      return NextResponse.json({ error: "A valid URL slug is required." }, { status: 400 });
    }

    // Duplicate detection
    const dup = await checkDuplicateLocation({ name: cleanName, slug, parentId });
    if (dup) {
      return NextResponse.json(
        {
          error: `Duplicate detected: "${dup.name}" (${dup.type}, slug: ${dup.slug}) already exists under this parent.`,
          duplicate: dup,
        },
        { status: 409 }
      );
    }

    const seoDefaults = await buildSeoDefaultsForLocation({
      name: cleanName,
      slug,
      type: cleanType,
      parentId,
      country,
      state,
      city,
      seoTitle: seo_title,
      seoDescription: seo_description,
      seoKeywords: seo_keywords,
      canonicalUrl: canonical_url,
      businessId: scope.businessId,
    });

    const resolvedCountry =
      cleanType === "country" ? cleanName : country || seoDefaults.ancestors.country || null;
    const resolvedCountryCode =
      country_code ||
      seoDefaults.ancestors.country_code ||
      (resolvedCountry?.toLowerCase().includes("india")
        ? "IN"
        : resolvedCountry?.toLowerCase().includes("usa") || resolvedCountry?.toLowerCase().includes("united states")
          ? "US"
          : null);
    const resolvedState = cleanType === "state" ? cleanName : state || seoDefaults.ancestors.state || null;
    const resolvedCounty = cleanType === "county" ? cleanName : county || seoDefaults.ancestors.county || null;
    const resolvedCity =
      cleanType === "city" || cleanType === "town" ? cleanName : city || seoDefaults.ancestors.city || null;
    const resolvedNeighborhood =
      cleanType === "neighborhood" || cleanType === "area"
        ? cleanName
        : neighborhood || seoDefaults.ancestors.neighborhood || null;

    const cleanPostal = postal_code ? String(postal_code).trim() : null;
    const latNum = latitude !== undefined && latitude !== "" && latitude !== null ? Number(latitude) : null;
    const lngNum = longitude !== undefined && longitude !== "" && longitude !== null ? Number(longitude) : null;

    const insertRes = await db.query(
      `INSERT INTO locations (
         name, slug, type, parent_id, country_code, country, state, county, city,
         neighborhood, area, postal_code, pincode, latitude, longitude, description,
         is_active, is_seo_active, seo_title, seo_description, seo_keywords, canonical_url,
         source_name, created_at, updated_at
       )
       VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9,
         $10, $10, $11, $11, $12, $13, $14,
         $15, $16, $17, $18, $19, $20,
         'Manual Admin Entry', NOW(), NOW()
       )
       RETURNING *`,
      [
        cleanName,
        slug,
        cleanType,
        parentId,
        resolvedCountryCode,
        resolvedCountry,
        resolvedState,
        resolvedCounty,
        resolvedCity,
        resolvedNeighborhood,
        cleanPostal,
        latNum,
        lngNum,
        description?.trim() || null,
        Boolean(is_active),
        Boolean(is_seo_active),
        seoDefaults.seo_title,
        seoDefaults.seo_description,
        seoDefaults.seo_keywords,
        seoDefaults.canonical_url,
      ]
    );

    const createdLocation = insertRes.rows[0];

    // If postal codes were provided (supports comma-separated list e.g. "90028, 90038"), map them via location_postal_mappings
    if (cleanPostal && createdLocation?.id) {
      const codes = cleanPostal
        .split(/[\s,;]+/)
        .map((c) => c.trim())
        .filter(Boolean);
      for (const c of codes) {
        await upsertPostalCodeAndLink({
          code: c,
          countryCode: resolvedCountryCode || "US",
          countryName: resolvedCountry || "USA",
          stateName: resolvedState,
          countyOrDistrict: resolvedCounty,
          primaryCity: resolvedCity,
          placeName: resolvedNeighborhood || cleanName,
          latitude: latNum,
          longitude: lngNum,
          isActive: Boolean(is_active),
          isSeoActive: Boolean(is_seo_active),
          sourceName: "Manual Admin Entry",
          locationId: createdLocation.id,
          relationshipType: "covers",
        });
      }
    }

    return NextResponse.json({
      success: true,
      data: createdLocation,
    });
  } catch (err: any) {
    if (err.code === "23505") {
      return NextResponse.json({ error: "A location with this slug already exists at this level." }, { status: 409 });
    }
    const status = err.message === "Forbidden: Admin access required" ? 403 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
