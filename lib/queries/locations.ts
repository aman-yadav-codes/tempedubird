import { Pool } from "pg";
import { CreateLocationData, Location, ListLocationsOptions } from "@/lib/types/location";

const LOCATION_SELECT = `
  SELECT
    l.id,
    l.name,
    l.slug,
    l.type,
    l.parent_id,
    p.name AS parent_name,
    l.country_code,
    COALESCE(l.country, CASE WHEN l.type = 'country' THEN l.name WHEN p.type = 'country' THEN p.name WHEN gp.type = 'country' THEN gp.name WHEN ggp.type = 'country' THEN ggp.name WHEN gggp.type = 'country' THEN gggp.name ELSE NULL END) AS country_name,
    COALESCE(l.state, CASE WHEN l.type = 'state' THEN l.name WHEN p.type = 'state' THEN p.name WHEN gp.type = 'state' THEN gp.name WHEN ggp.type = 'state' THEN ggp.name ELSE NULL END) AS state_name,
    l.county,
    COALESCE(l.city, CASE WHEN l.type IN ('city', 'town') THEN l.name WHEN p.type IN ('city', 'town') THEN p.name ELSE NULL END) AS city_name,
    COALESCE(l.neighborhood, l.area, CASE WHEN l.type IN ('area', 'neighborhood') THEN l.name ELSE NULL END) AS area_name,
    l.neighborhood,
    COALESCE(l.postal_code, l.pincode) AS postal_code,
    l.pincode,
    l.latitude,
    l.longitude,
    l.description,
    l.is_active,
    COALESCE(l.is_seo_active, TRUE) AS is_seo_active,
    l.seo_title,
    l.seo_description,
    l.seo_keywords,
    l.canonical_url,
    l.source_name,
    l.source_code,
    l.is_deleted,
    l.created_at,
    l.location_scope
  FROM locations l
  LEFT JOIN locations p ON p.id = l.parent_id
  LEFT JOIN locations gp ON gp.id = p.parent_id
  LEFT JOIN locations ggp ON ggp.id = gp.parent_id
  LEFT JOIN locations gggp ON gggp.id = ggp.parent_id
`;

export async function listLocations(
  db: Pool,
  opts: ListLocationsOptions = {}
) {
  const search = opts.search?.trim() || "";
  const limit = opts.limit ?? 10;
  const offset = opts.offset ?? 0;
  const scopes = opts.scopes;
  const locationType = opts.type?.trim();

  const dataParams: any[] = [search];
  const countParams: any[] = [search];
  let dataParamIndex = 2;
  let countParamIndex = 2;

  let dataScopeCondition = "";
  let countScopeCondition = "";

  if (scopes && scopes.length > 0) {
    dataScopeCondition = `AND l.location_scope = ANY($${dataParamIndex++})`;
    dataParams.push(scopes);

    countScopeCondition = `AND l.location_scope = ANY($${countParamIndex++})`;
    countParams.push(scopes);
  }

  let dataTypeCondition = "";
  let countTypeCondition = "";

  if (locationType && locationType !== "all") {
    if (locationType === "neighborhood") {
      dataTypeCondition = `AND l.type IN ('neighborhood', 'area')`;
      countTypeCondition = `AND l.type IN ('neighborhood', 'area')`;
    } else {
      dataTypeCondition = `AND l.type = $${dataParamIndex++}`;
      dataParams.push(locationType);

      countTypeCondition = `AND l.type = $${countParamIndex++}`;
      countParams.push(locationType);
    }
  }

  const limitParam = dataParamIndex++;
  const offsetParam = dataParamIndex++;
  dataParams.push(limit, offset);

  const searchPredicate = `
    (
      $1 = ''
      OR l.name ILIKE '%' || $1 || '%'
      OR l.slug ILIKE '%' || $1 || '%'
      OR l.type ILIKE '%' || $1 || '%'
      OR COALESCE(l.postal_code, l.pincode, '') ILIKE '%' || $1 || '%'
    )
  `;

  const dataWhereClause = `
    WHERE l.is_deleted = FALSE
    AND ${searchPredicate}
    ${dataScopeCondition}
    ${dataTypeCondition}
  `;

  const countWhereClause = `
    WHERE l.is_deleted = FALSE
    AND ${searchPredicate}
    ${countScopeCondition}
    ${countTypeCondition}
  `;

  const [dataResult, countResult] = await Promise.all([
    db.query(
      `
        ${LOCATION_SELECT}
        ${dataWhereClause}
        ORDER BY CASE l.type 
          WHEN 'country' THEN 1 
          WHEN 'state' THEN 2 
          WHEN 'county' THEN 3
          WHEN 'city' THEN 4
          WHEN 'town' THEN 5
          WHEN 'neighborhood' THEN 6
          WHEN 'area' THEN 6
          WHEN 'postal_code' THEN 7
          ELSE 8
        END ASC, l.name ASC
        LIMIT $${limitParam} OFFSET $${offsetParam}
      `,
      dataParams
    ),
    db.query(
      `
        SELECT COUNT(*)::int AS count
        FROM locations l
        LEFT JOIN locations p ON p.id = l.parent_id
        ${countWhereClause}
      `,
      countParams
    ),
  ]);

  return {
    data: dataResult.rows as Location[],
    total: countResult.rows[0].count as number,
  };
}

export async function createLocation(
  db: Pool,
  data: CreateLocationData
): Promise<Location> {
  const result = await db.query(
    `
      INSERT INTO locations (
        name, slug, type, parent_id, country_code, country, state, county, city,
        neighborhood, area, postal_code, pincode, latitude, longitude, description,
        is_active, is_seo_active, seo_title, seo_description, seo_keywords, canonical_url,
        source_name, source_code, location_scope
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $10, $11, $11, $12, $13, $14,
        $15, $16, $17, $18, $19, $20,
        $21, $22, $23
      )
      RETURNING id
    `,
    [
      data.name,
      data.slug,
      data.type,
      data.parent_id ?? null,
      data.country_code ?? null,
      data.country ?? null,
      data.state ?? null,
      data.county ?? null,
      data.city ?? null,
      data.neighborhood ?? null,
      data.postal_code ?? null,
      data.latitude ?? null,
      data.longitude ?? null,
      data.description ?? null,
      data.is_active ?? true,
      data.is_seo_active ?? true,
      data.seo_title ?? null,
      data.seo_description ?? null,
      data.seo_keywords ?? null,
      data.canonical_url ?? null,
      data.source_name ?? "Manual Admin Entry",
      data.source_code ?? null,
      data.location_scope ?? "global",
    ]
  );

  return getLocationById(db, result.rows[0].id);
}

export async function updateLocation(
  db: Pool,
  id: number,
  data: Partial<CreateLocationData>
): Promise<Location> {
  const updates: string[] = [];
  const values: unknown[] = [id];
  let paramIndex = 2;

  const map: Array<[keyof CreateLocationData, string]> = [
    ["name", "name"],
    ["slug", "slug"],
    ["type", "type"],
    ["parent_id", "parent_id"],
    ["country_code", "country_code"],
    ["country", "country"],
    ["state", "state"],
    ["county", "county"],
    ["city", "city"],
    ["neighborhood", "neighborhood"],
    ["postal_code", "postal_code"],
    ["latitude", "latitude"],
    ["longitude", "longitude"],
    ["description", "description"],
    ["is_active", "is_active"],
    ["is_seo_active", "is_seo_active"],
    ["seo_title", "seo_title"],
    ["seo_description", "seo_description"],
    ["seo_keywords", "seo_keywords"],
    ["canonical_url", "canonical_url"],
    ["location_scope", "location_scope"],
  ];

  for (const [key, col] of map) {
    if (data[key] !== undefined) {
      updates.push(`${col} = $${paramIndex++}`);
      values.push(data[key]);
      if (key === "neighborhood") {
        updates.push(`area = $${paramIndex++}`);
        values.push(data[key]);
      } else if (key === "postal_code") {
        updates.push(`pincode = $${paramIndex++}`);
        values.push(data[key]);
      }
    }
  }

  if (updates.length > 0) {
    await db.query(
      `
        UPDATE locations
        SET ${updates.join(", ")}, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
      `,
      values
    );
  }

  return getLocationById(db, id);
}

export async function deleteLocation(db: Pool, id: number): Promise<void> {
  await db.query(
    `
      UPDATE locations
      SET is_deleted = TRUE, deleted_at = NOW(), updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
    `,
    [id]
  );
}

export async function toggleLocationStatus(
  db: Pool,
  id: number,
  isActive: boolean
): Promise<Location> {
  await db.query(
    `
      UPDATE locations
      SET is_active = $1, is_seo_active = $1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
    `,
    [isActive, id]
  );

  return getLocationById(db, id);
}

export async function getLocationById(db: Pool, id: number): Promise<Location> {
  const result = await db.query(
    `
      ${LOCATION_SELECT}
      WHERE l.id = $1
    `,
    [id]
  );

  return result.rows[0] as Location;
}
