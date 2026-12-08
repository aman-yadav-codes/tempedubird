import { db } from "@/lib/db/db";
import { getFrontendConfig } from "@/lib/config/frontend-config";

let ensured = false;
let ensuredLinkStates = false;

export async function ensureSeoTextContentTable() {
  if (ensured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS seo_page_text_contents (
      id SERIAL PRIMARY KEY,
      business_id INTEGER,
      page_url TEXT NOT NULL,
      normalized_url TEXT NOT NULL,
      heading TEXT,
      content TEXT NOT NULL,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  await db.query(`ALTER TABLE seo_page_text_contents ADD COLUMN IF NOT EXISTS business_id INTEGER`);
  await db.query(`ALTER TABLE seo_page_text_contents DROP CONSTRAINT IF EXISTS seo_page_text_contents_normalized_url_key`);
  await db.query(`DROP INDEX IF EXISTS seo_page_text_contents_normalized_url_key`);
  await db.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_seo_page_text_contents_scope_url ON seo_page_text_contents ((COALESCE(business_id, 0)), normalized_url)`
  );
  ensured = true;
}

export async function ensureSeoLinkStatesTable() {
  if (ensuredLinkStates) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS seo_link_states (
      business_id INTEGER NOT NULL DEFAULT 0,
      normalized_url TEXT NOT NULL,
      url TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (business_id, normalized_url)
    );
  `);
  await db.query(`ALTER TABLE seo_link_states ADD COLUMN IF NOT EXISTS business_id INTEGER NOT NULL DEFAULT 0`);
  await db.query(`
    DO $$
    DECLARE
      pk_cols INTEGER;
    BEGIN
      SELECT array_length(conkey, 1) INTO pk_cols
      FROM pg_constraint
      WHERE conrelid = 'seo_link_states'::regclass
        AND contype = 'p';
      IF pk_cols = 1 THEN
        ALTER TABLE seo_link_states DROP CONSTRAINT seo_link_states_pkey;
        ALTER TABLE seo_link_states ADD PRIMARY KEY (business_id, normalized_url);
      END IF;
    END $$;
  `);
  ensuredLinkStates = true;
}

export async function getInactiveSeoUrls(explicitBusinessId?: number | null): Promise<string[]> {
  await ensureSeoLinkStatesTable();
  const cfg = getFrontendConfig();
  const resolvedId =
    explicitBusinessId && Number.isInteger(explicitBusinessId) && explicitBusinessId > 0
      ? explicitBusinessId
      : cfg.mode === "business" && (cfg.businessId ?? cfg.institutionId)
        ? Number(cfg.businessId ?? cfg.institutionId)
        : 0;
  const res = await db.query(
    `SELECT normalized_url FROM seo_link_states WHERE business_id = $1 AND is_active = FALSE`,
    [resolvedId]
  );
  return res.rows.map((r) => String(r.normalized_url || "").toLowerCase()).filter(Boolean);
}

/**
 * Normalize any user-entered URL (full http/https URL or relative path+query)
 * into a canonical lowercase path + sorted non-empty query string.
 * Examples:
 * - "http://localhost:3000/explore?type=course" -> "/explore?type=course"
 * - "https://143panda.com/courses/in-varanasi/" -> "/courses/in-varanasi"
 * - "explore?type=course" -> "/explore?type=course"
 */
export function normalizeSeoPageUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";

  try {
    const withLeadingSlash =
      /^https?:\/\//i.test(trimmed) || trimmed.startsWith("//")
        ? trimmed.startsWith("//")
          ? `https:${trimmed}`
          : trimmed
        : `http://localhost${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;

    const parsed = new URL(withLeadingSlash);
    let pathname = parsed.pathname.toLowerCase().replace(/\/+$/, "");
    if (!pathname) pathname = "/";

    const entries: Array<[string, string]> = [];
    parsed.searchParams.forEach((value, key) => {
      const k = key.trim().toLowerCase();
      const v = value.trim();
      if (k && v) entries.push([k, v.toLowerCase()]);
    });
    entries.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

    if (entries.length === 0) return pathname;
    const sp = new URLSearchParams(entries);
    return `${pathname}?${sp.toString()}`;
  } catch {
    const cleaned = trimmed.replace(/^https?:\/\/[^/]+/i, "").toLowerCase();
    const withSlash = cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
    return withSlash.length > 1 ? withSlash.replace(/\/+$/, "") : withSlash;
  }
}

export async function findSeoTextContentForUrl(
  rawPageUrl: string,
  explicitBusinessIds?: number | number[] | null
) {
  await ensureSeoTextContentTable();
  const normalized = normalizeSeoPageUrl(rawPageUrl);
  if (!normalized) return null;

  const [pathOnly, queryPart] = normalized.split("?");
  const candidates: string[] = [normalized];

  // If URL is /explore?type=course&country=IN, also allow matching /explore?type=course
  if (queryPart) {
    const sp = new URLSearchParams(queryPart);
    const typeParam = sp.get("type");
    const catParam = sp.get("category");
    const subParam = sp.get("subcategory");
    const cityParam = sp.get("city");
    const essential = new URLSearchParams();
    if (catParam) essential.set("category", catParam);
    if (cityParam) essential.set("city", cityParam);
    if (subParam) essential.set("subcategory", subParam);
    if (typeParam) essential.set("type", typeParam);
    const essStr = essential.toString();
    if (essStr) {
      const essUrl = `${pathOnly}?${essStr}`;
      if (!candidates.includes(essUrl)) candidates.push(essUrl);
    }
    if (pathOnly === "/explore" && typeParam) {
      const typeOnlyUrl = `/explore?type=${typeParam}`;
      if (!candidates.includes(typeOnlyUrl)) candidates.push(typeOnlyUrl);
    }
  }

  // Allow matching path-only for clean SEO routes (e.g. /courses/in-varanasi)
  if (pathOnly && pathOnly !== "/explore" && !candidates.includes(pathOnly)) {
    candidates.push(pathOnly);
  }

  const cfg = getFrontendConfig();
  const envBizId =
    cfg.mode === "business" && (cfg.businessId ?? cfg.institutionId)
      ? Number(cfg.businessId ?? cfg.institutionId)
      : null;

  const scopedIds = (
    Array.isArray(explicitBusinessIds)
      ? explicitBusinessIds
      : explicitBusinessIds
        ? [explicitBusinessIds]
        : envBizId
          ? [envBizId]
          : []
  ).filter((id): id is number => typeof id === "number" && Number.isInteger(id) && id > 0);

  const res = await db.query(
    scopedIds.length > 0
      ? `SELECT id, page_url, normalized_url, heading, content
         FROM seo_page_text_contents
         WHERE COALESCE(is_active, TRUE) = TRUE
           AND business_id = ANY($2::int[])
           AND normalized_url = ANY($1::text[])
         ORDER BY array_position($1::text[], normalized_url) ASC,
                  array_position($2::int[], business_id) ASC
         LIMIT 1`
      : `SELECT id, page_url, normalized_url, heading, content
         FROM seo_page_text_contents
         WHERE COALESCE(is_active, TRUE) = TRUE
           AND business_id IS NULL
           AND normalized_url = ANY($1::text[])
         ORDER BY array_position($1::text[], normalized_url) ASC
         LIMIT 1`,
    scopedIds.length > 0 ? [candidates, scopedIds] : [candidates]
  );

  return res.rows[0] || null;
}
