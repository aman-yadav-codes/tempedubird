import { db } from "@/lib/db/db";
import { normalizeIntentMode, type IntentModeId } from "@/lib/catalog/intent-modes";

export interface UserIntentPreferenceRow {
  user_id: number;
  active_mode: IntentModeId | null;
  selected_category_id: number | null;
  selected_subcategory_id: number | null;
  updated_at: string;
}

let tableEnsured = false;

export async function ensureUserIntentPreferencesTable(): Promise<void> {
  if (tableEnsured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS user_intent_preferences (
      user_id INT PRIMARY KEY,
      active_mode VARCHAR(40),
      selected_category_id INT,
      selected_subcategory_id INT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  tableEnsured = true;
}

export async function getUserIntentPreference(
  userId: number
): Promise<UserIntentPreferenceRow | null> {
  await ensureUserIntentPreferencesTable();
  const res = await db.query(
    `SELECT user_id, active_mode, selected_category_id, selected_subcategory_id, updated_at
     FROM user_intent_preferences
     WHERE user_id = $1
     LIMIT 1`,
    [userId]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    user_id: Number(r.user_id),
    active_mode: normalizeIntentMode(r.active_mode),
    selected_category_id: r.selected_category_id ? Number(r.selected_category_id) : null,
    selected_subcategory_id: r.selected_subcategory_id ? Number(r.selected_subcategory_id) : null,
    updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function upsertUserIntentPreference(params: {
  userId: number;
  activeMode: string | null;
  selectedCategoryId?: number | null;
  selectedSubcategoryId?: number | null;
}): Promise<UserIntentPreferenceRow> {
  await ensureUserIntentPreferencesTable();
  const normalizedMode = normalizeIntentMode(params.activeMode);
  const catId =
    normalizedMode && params.selectedCategoryId && Number.isFinite(Number(params.selectedCategoryId))
      ? Number(params.selectedCategoryId)
      : null;
  const subId =
    normalizedMode &&
    catId &&
    params.selectedSubcategoryId &&
    Number.isFinite(Number(params.selectedSubcategoryId))
      ? Number(params.selectedSubcategoryId)
      : null;

  const res = await db.query(
    `INSERT INTO user_intent_preferences (user_id, active_mode, selected_category_id, selected_subcategory_id, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (user_id)
     DO UPDATE SET
       active_mode = EXCLUDED.active_mode,
       selected_category_id = EXCLUDED.selected_category_id,
       selected_subcategory_id = EXCLUDED.selected_subcategory_id,
       updated_at = NOW()
     RETURNING user_id, active_mode, selected_category_id, selected_subcategory_id, updated_at`,
    [params.userId, normalizedMode, catId, subId]
  );
  const r = res.rows[0];
  return {
    user_id: Number(r.user_id),
    active_mode: normalizeIntentMode(r.active_mode),
    selected_category_id: r.selected_category_id ? Number(r.selected_category_id) : null,
    selected_subcategory_id: r.selected_subcategory_id ? Number(r.selected_subcategory_id) : null,
    updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}
