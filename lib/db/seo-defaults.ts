import { db } from "@/lib/db/db";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

export type PreferredDomainMode = "default" | "www" | "non-www";

export interface SeoDefaultSettings {
  scope_key: string;
  business_id: number | null;
  google_analytics_tag: string;
  search_console_tag: string;
  bing_webmaster_tag: string;
  google_business_profile_url: string;
  favicon_url: string;
  sitemap_url: string;
  sitemap_xml: string;
  sitemap_filename: string;
  robots_txt_content: string;
  robots_filename: string;
  force_https: boolean;
  preferred_domain: PreferredDomainMode;
  updated_at?: string | null;
}

export const EMPTY_SEO_DEFAULTS: Omit<SeoDefaultSettings, "scope_key" | "business_id"> = {
  google_analytics_tag: "",
  search_console_tag: "",
  bing_webmaster_tag: "",
  google_business_profile_url: "",
  favicon_url: "",
  sitemap_url: "",
  sitemap_xml: "",
  sitemap_filename: "",
  robots_txt_content: "",
  robots_filename: "",
  force_https: false,
  preferred_domain: "default",
};

let ensuredSeoDefaultsSchema = false;

export async function ensureSeoDefaultsTable(): Promise<void> {
  if (ensuredSeoDefaultsSchema) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS seo_default_settings (
      scope_key VARCHAR(64) PRIMARY KEY,
      business_id INTEGER,
      google_analytics_tag TEXT NOT NULL DEFAULT '',
      search_console_tag TEXT NOT NULL DEFAULT '',
      bing_webmaster_tag TEXT NOT NULL DEFAULT '',
      google_business_profile_url TEXT NOT NULL DEFAULT '',
      favicon_url TEXT NOT NULL DEFAULT '',
      sitemap_url TEXT NOT NULL DEFAULT '',
      sitemap_xml TEXT NOT NULL DEFAULT '',
      sitemap_filename VARCHAR(255) NOT NULL DEFAULT '',
      robots_txt_content TEXT NOT NULL DEFAULT '',
      robots_filename VARCHAR(255) NOT NULL DEFAULT '',
      force_https BOOLEAN NOT NULL DEFAULT FALSE,
      preferred_domain VARCHAR(20) NOT NULL DEFAULT 'default',
      updated_by INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  ensuredSeoDefaultsSchema = true;
}

export function buildScopeKey(businessId: number | null | undefined): string {
  return businessId && Number.isInteger(businessId) && businessId > 0
    ? `business:${businessId}`
    : "platform";
}

export function normalizePreferredDomain(value: unknown): PreferredDomainMode {
  const v = String(value ?? "").trim().toLowerCase();
  if (v === "www") return "www";
  if (v === "non-www" || v === "apex" || v === "root") return "non-www";
  return "default";
}

export function extractMetaContentToken(raw: string | null | undefined): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const contentMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  if (contentMatch?.[1]) return contentMatch[1].trim();
  if (trimmed.startsWith("<")) return "";
  return trimmed;
}

export function extractGaMeasurementId(raw: string | null | undefined): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const idMatch = trimmed.match(/\b(G-[A-Z0-9]+|GT-[A-Z0-9]+|AW-[A-Z0-9]+|UA-\d+-\d+)\b/i);
  if (idMatch?.[1]) return idMatch[1].toUpperCase();
  if (!trimmed.startsWith("<")) return trimmed;
  return "";
}

function mapSeoDefaultsRow(
  row: Record<string, unknown> | undefined,
  scopeKey: string,
  businessId: number | null,
): SeoDefaultSettings {
  if (!row) {
    return {
      scope_key: scopeKey,
      business_id: businessId,
      ...EMPTY_SEO_DEFAULTS,
    };
  }
  return {
    scope_key: String(row.scope_key || scopeKey),
    business_id: row.business_id != null ? Number(row.business_id) : businessId,
    google_analytics_tag: String(row.google_analytics_tag || ""),
    search_console_tag: String(row.search_console_tag || ""),
    bing_webmaster_tag: String(row.bing_webmaster_tag || ""),
    google_business_profile_url: String(row.google_business_profile_url || ""),
    favicon_url: String(row.favicon_url || ""),
    sitemap_url: String(row.sitemap_url || ""),
    sitemap_xml: String(row.sitemap_xml || ""),
    sitemap_filename: String(row.sitemap_filename || ""),
    robots_txt_content: String(row.robots_txt_content || ""),
    robots_filename: String(row.robots_filename || ""),
    force_https: Boolean(row.force_https),
    preferred_domain: normalizePreferredDomain(row.preferred_domain),
    updated_at: row.updated_at ? String(row.updated_at) : null,
  };
}

export async function getSeoDefaultsByBusinessId(
  businessId: number | null,
): Promise<SeoDefaultSettings> {
  await ensureSeoDefaultsTable();
  const scopeKey = buildScopeKey(businessId);
  const res = await db.query(
    `SELECT * FROM seo_default_settings WHERE scope_key = $1 LIMIT 1`,
    [scopeKey],
  );
  return mapSeoDefaultsRow(res.rows[0], scopeKey, businessId);
}

export async function getActiveSeoDefaults(): Promise<SeoDefaultSettings> {
  try {
    const scope = await resolveBusinessScopeContext(db);
    const bizId = scope.isBusinessMode && scope.businessId ? scope.businessId : null;
    return await getSeoDefaultsByBusinessId(bizId);
  } catch {
    return {
      scope_key: "platform",
      business_id: null,
      ...EMPTY_SEO_DEFAULTS,
    };
  }
}

export async function upsertSeoDefaults(
  businessId: number | null,
  input: Partial<SeoDefaultSettings>,
  updatedBy?: number | null,
): Promise<SeoDefaultSettings> {
  await ensureSeoDefaultsTable();
  const scopeKey = buildScopeKey(businessId);
  const preferredDomain = normalizePreferredDomain(input.preferred_domain);

  const res = await db.query(
    `INSERT INTO seo_default_settings (
       scope_key,
       business_id,
       google_analytics_tag,
       search_console_tag,
       bing_webmaster_tag,
       google_business_profile_url,
       favicon_url,
       sitemap_url,
       sitemap_xml,
       sitemap_filename,
       robots_txt_content,
       robots_filename,
       force_https,
       preferred_domain,
       updated_by,
       updated_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW()
     )
     ON CONFLICT (scope_key) DO UPDATE SET
       business_id = EXCLUDED.business_id,
       google_analytics_tag = EXCLUDED.google_analytics_tag,
       search_console_tag = EXCLUDED.search_console_tag,
       bing_webmaster_tag = EXCLUDED.bing_webmaster_tag,
       google_business_profile_url = EXCLUDED.google_business_profile_url,
       favicon_url = EXCLUDED.favicon_url,
       sitemap_url = EXCLUDED.sitemap_url,
       sitemap_xml = EXCLUDED.sitemap_xml,
       sitemap_filename = EXCLUDED.sitemap_filename,
       robots_txt_content = EXCLUDED.robots_txt_content,
       robots_filename = EXCLUDED.robots_filename,
       force_https = EXCLUDED.force_https,
       preferred_domain = EXCLUDED.preferred_domain,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING *`,
    [
      scopeKey,
      businessId,
      String(input.google_analytics_tag ?? "").trim(),
      String(input.search_console_tag ?? "").trim(),
      String(input.bing_webmaster_tag ?? "").trim(),
      String(input.google_business_profile_url ?? "").trim(),
      String(input.favicon_url ?? "").trim(),
      String(input.sitemap_url ?? "").trim(),
      String(input.sitemap_xml ?? "").trim(),
      String(input.sitemap_filename ?? "").trim(),
      String(input.robots_txt_content ?? "").trim(),
      String(input.robots_filename ?? "").trim(),
      Boolean(input.force_https),
      preferredDomain,
      updatedBy ?? null,
    ],
  );

  return mapSeoDefaultsRow(res.rows[0], scopeKey, businessId);
}
