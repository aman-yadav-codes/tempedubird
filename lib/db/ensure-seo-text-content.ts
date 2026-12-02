import { db } from "@/lib/db/db";

let ensured = false;
let ensuredLinkStates = false;

export async function ensureSeoTextContentTable() {
  if (ensured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS seo_page_text_contents (
      id SERIAL PRIMARY KEY,
      page_url TEXT NOT NULL,
      normalized_url TEXT NOT NULL UNIQUE,
      heading TEXT,
      content TEXT NOT NULL,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  ensured = true;
}

export async function ensureSeoLinkStatesTable() {
  if (ensuredLinkStates) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS seo_link_states (
      normalized_url TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  ensuredLinkStates = true;
}

export async function getInactiveSeoUrls(): Promise<string[]> {
  await ensureSeoLinkStatesTable();
  const res = await db.query(
    `SELECT normalized_url FROM seo_link_states WHERE is_active = FALSE`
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

export async function findSeoTextContentForUrl(rawPageUrl: string) {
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

  const res = await db.query(
    `SELECT id, page_url, normalized_url, heading, content
     FROM seo_page_text_contents
     WHERE COALESCE(is_active, TRUE) = TRUE
       AND normalized_url = ANY($1::text[])
     ORDER BY array_position($1::text[], normalized_url) ASC
     LIMIT 1`,
    [candidates]
  );

  return res.rows[0] || null;
}
