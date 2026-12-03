import { db } from "@/lib/db/db";

let ensuredBusinessAdPrefs = false;

export async function ensureBusinessAdPreferencesTable(): Promise<void> {
  if (ensuredBusinessAdPrefs) return;
  await db.query(`
    ALTER TABLE ads_campaigns ADD COLUMN IF NOT EXISTS is_platform_ad BOOLEAN NOT NULL DEFAULT TRUE;

    CREATE TABLE IF NOT EXISTS business_ad_preferences (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL,
      ad_id INTEGER NOT NULL REFERENCES ads_campaigns(id) ON DELETE CASCADE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      updated_by INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (business_id, ad_id)
    );

    CREATE INDEX IF NOT EXISTS idx_business_ad_prefs_business_ad
      ON business_ad_preferences (business_id, ad_id);
  `);
  ensuredBusinessAdPrefs = true;
}

export async function setBusinessAdActiveState(input: {
  businessId: number;
  adId: number;
  isActive: boolean;
  updatedBy?: number | null;
}): Promise<{ business_id: number; ad_id: number; is_active: boolean }> {
  await ensureBusinessAdPreferencesTable();
  const res = await db.query<{ business_id: number; ad_id: number; is_active: boolean }>(
    `INSERT INTO business_ad_preferences (business_id, ad_id, is_active, updated_by, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (business_id, ad_id) DO UPDATE SET
       is_active = EXCLUDED.is_active,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING business_id, ad_id, is_active`,
    [input.businessId, input.adId, input.isActive, input.updatedBy ?? null],
  );
  return res.rows[0];
}
