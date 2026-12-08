import { db } from "@/lib/db/db";

let ensured = false;

export type BusinessSeoPreferenceEntityType = "category" | "location";

export async function ensureBusinessSeoPreferencesTable() {
  if (ensured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS business_seo_preferences (
      business_id INTEGER NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      is_seo_active BOOLEAN NOT NULL DEFAULT TRUE,
      updated_by INTEGER,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (business_id, entity_type, entity_id)
    );
  `);
  ensured = true;
}

export async function getBusinessSeoPreferenceMap(
  scopeIds: number[],
  primaryBusinessId: number | null,
  entityType: BusinessSeoPreferenceEntityType,
): Promise<Map<number, boolean>> {
  const map = new Map<number, boolean>();
  if (!scopeIds.length) return map;
  await ensureBusinessSeoPreferencesTable();

  const res = await db.query<{ entity_id: number; is_seo_active: boolean }>(
    `SELECT DISTINCT ON (entity_id) entity_id, is_seo_active
     FROM business_seo_preferences
     WHERE business_id = ANY($1::int[])
       AND entity_type = $2
     ORDER BY entity_id, (business_id = $3) DESC, updated_at DESC`,
    [scopeIds, entityType, primaryBusinessId ?? scopeIds[0]],
  );

  for (const row of res.rows) {
    map.set(Number(row.entity_id), Boolean(row.is_seo_active));
  }
  return map;
}

export async function upsertBusinessSeoPreferences(params: {
  businessId: number;
  entityType: BusinessSeoPreferenceEntityType;
  entityIds: number[];
  isSeoActive: boolean;
  updatedBy?: number | null;
}) {
  const cleanIds = Array.from(
    new Set(params.entityIds.filter((id) => Number.isInteger(id) && id > 0)),
  );
  if (!cleanIds.length) return 0;

  await ensureBusinessSeoPreferencesTable();
  const res = await db.query(
    `INSERT INTO business_seo_preferences (business_id, entity_type, entity_id, is_seo_active, updated_by, updated_at)
     SELECT $1, $2, UNNEST($3::int[]), $4, $5, NOW()
     ON CONFLICT (business_id, entity_type, entity_id)
     DO UPDATE SET
       is_seo_active = EXCLUDED.is_seo_active,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()`,
    [
      params.businessId,
      params.entityType,
      cleanIds,
      params.isSeoActive,
      params.updatedBy ?? null,
    ],
  );
  return res.rowCount || cleanIds.length;
}
