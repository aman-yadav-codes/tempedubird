import { getFrontendConfig, isPlatformAdminMode } from "@/lib/config/frontend-config";
import type { Pool } from "pg";

export type InstitutionTenant = {
  institution_id: number;
  business_id?: number | null;
  institution_name: string;
  institution_slug: string | null;
  domain: string | null;
  is_primary: boolean;
  config: Record<string, unknown>;
};

type Queryable = Pick<Pool, "query">;

let schemaReady: Promise<void> | null = null;
let lastDomainSchemaFailure = 0;
const DOMAIN_SCHEMA_COOLDOWN_MS = 60_000;

export async function ensureInstitutionDomainSchema(db: Queryable) {
  if (lastDomainSchemaFailure && Date.now() - lastDomainSchemaFailure < DOMAIN_SCHEMA_COOLDOWN_MS) {
    return;
  }

  if (!schemaReady) {
    schemaReady = (async () => {
      try {
        await db.query(`
          CREATE TABLE IF NOT EXISTS institution_domains (
            id SERIAL PRIMARY KEY,
            institution_id INTEGER NOT NULL REFERENCES institution_profiles(id) ON DELETE CASCADE,
            domain VARCHAR(255) NOT NULL,
            is_primary BOOLEAN NOT NULL DEFAULT FALSE,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            config JSONB NOT NULL DEFAULT '{}'::jsonb,
            verified_at TIMESTAMP,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (domain)
          )
        `);
        await db.query(`
          CREATE INDEX IF NOT EXISTS idx_institution_domains_institution
          ON institution_domains (institution_id, is_active)
        `);
        lastDomainSchemaFailure = 0;
      } catch (error) {
        lastDomainSchemaFailure = Date.now();
        schemaReady = null;
        console.warn("ensureInstitutionDomainSchema deferred (cooldown 60s):", (error as any)?.message || error);
      }
    })();
  }

  await schemaReady;
}

export function normalizeTenantHost(host: string | null | undefined) {
  const rawHost = String(host ?? "").trim().toLowerCase();
  if (!rawHost) return "";
  const withoutProtocol = rawHost.replace(/^https?:\/\//, "");
  const hostname = withoutProtocol.split("/")[0]?.split(":")[0] ?? "";
  return hostname.replace(/^www\./, "");
}

function getConfiguredDomainSuffixes() {
  return String(
    process.env.INSTITUTION_DOMAIN_SUFFIXES ??
      process.env.NEXT_PUBLIC_INSTITUTION_DOMAIN_SUFFIXES ??
      "",
  )
    .split(",")
    .map(normalizeTenantHost)
    .filter(Boolean);
}

function getPlatformHosts() {
  return String(
    process.env.PLATFORM_HOSTS ??
      process.env.NEXT_PUBLIC_PLATFORM_HOSTS ??
      "",
  )
    .split(",")
    .map(normalizeTenantHost)
    .filter(Boolean);
}

export function getConfiguredInstitutionId() {
  if (isPlatformAdminMode()) {
    return null; // Platform admin mode must never require or leak an institution ID
  }
  const config = getFrontendConfig();
  if (config.isValid && (config.mode === "institution" || config.mode === "business")) {
    return config.institutionId || config.businessId;
  }
  const rawId = String(
    process.env.BUSINESS_ID ??
      process.env.NEXT_PUBLIC_BUSINESS_ID ??
      process.env.INSTITUTION_ID ??
      process.env.NEXT_PUBLIC_INSTITUTION_ID ??
      process.env.DEFAULT_INSTITUTION_ID ??
      process.env.NEXT_PUBLIC_DEFAULT_INSTITUTION_ID ??
      process.env.TENANT_INSTITUTION_ID ??
      process.env.NEXT_PUBLIC_TENANT_INSTITUTION_ID ??
      process.env.INSTITUTION_PROFILE_ID ??
      process.env.NEXT_PUBLIC_INSTITUTION_PROFILE_ID ??
      ""
  )
    .trim()
    .replace(/^['"]|['"]$/g, "");
  const id = Number(rawId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function hasConfiguredInstitutionId() {
  return Boolean(getConfiguredInstitutionId());
}

export function isPlatformHost(host: string | null | undefined) {
  const hostname = normalizeTenantHost(host);
  return Boolean(hostname && getPlatformHosts().includes(hostname));
}

export function getTenantSlugFromHost(host: string | null | undefined) {
  const hostname = normalizeTenantHost(host);
  if (!hostname || isPlatformHost(hostname)) return null;

  for (const suffix of getConfiguredDomainSuffixes()) {
    if (hostname === suffix || !hostname.endsWith(`.${suffix}`)) continue;
    const subdomain = hostname.slice(0, -suffix.length - 1).split(".")[0];
    return subdomain || null;
  }

  return null;
}

export async function getInstitutionTenantByHost(db: Queryable, host: string | null | undefined): Promise<InstitutionTenant | null> {
  const configuredInstitutionId = getConfiguredInstitutionId();
  const frontendConfig = getFrontendConfig();
  try {
    await ensureInstitutionDomainSchema(db);
    if (configuredInstitutionId) {
      if (frontendConfig.mode === "business") {
        const bizResult = await db.query<{
          id: number;
          institution_profile_id: number | null;
          name: string | null;
          slug: string | null;
        }>(
          `SELECT id, institution_profile_id, name, slug
           FROM business_profiles
           WHERE (id = $1 OR institution_profile_id = $1)
             AND COALESCE(is_active, TRUE) = TRUE
           ORDER BY (id = $1) DESC
           LIMIT 1`,
          [configuredInstitutionId],
        );
        const bp = bizResult.rows[0];
        if (bp) {
          return {
            institution_id: bp.institution_profile_id || bp.id,
            business_id: bp.id,
            institution_name: bp.name || "Business",
            institution_slug: bp.slug ?? null,
            domain: null,
            is_primary: true,
            config: {},
          };
        }
      }

      const institutionResult = await db.query<InstitutionTenant>(`
        SELECT
          ip.id AS institution_id,
          (SELECT bp.id FROM business_profiles bp WHERE bp.institution_profile_id = ip.id OR bp.id = $1 ORDER BY (bp.id = $1) DESC LIMIT 1) AS business_id,
          ip.name AS institution_name,
          ip.slug AS institution_slug,
          NULL::text AS domain,
          TRUE AS is_primary,
          '{}'::jsonb AS config
        FROM institution_profiles ip
        WHERE (ip.id = $1 OR ip.id IN (SELECT institution_profile_id FROM business_profiles WHERE id = $1))
          AND ip.is_active = TRUE
          AND COALESCE(ip.is_deleted, FALSE) = FALSE
        ORDER BY (ip.id = $1) DESC
        LIMIT 1
      `, [configuredInstitutionId]);

      return institutionResult.rows[0] ?? null;
    }

    const hostname = normalizeTenantHost(host);
    if (!hostname || isPlatformHost(hostname)) return null;

    const domainResult = await db.query<InstitutionTenant>(`
      SELECT
        ip.id AS institution_id,
        ip.name AS institution_name,
        ip.slug AS institution_slug,
        domain.domain,
        domain.is_primary,
        domain.config
      FROM institution_domains domain
      INNER JOIN institution_profiles ip
        ON ip.id = domain.institution_id
        AND COALESCE(ip.is_deleted, FALSE) = FALSE
      WHERE domain.domain = $1
        AND domain.is_active = TRUE
      LIMIT 1
    `, [hostname]);

    if (domainResult.rows[0]) return domainResult.rows[0];

    const slug = getTenantSlugFromHost(hostname);
    if (!slug) return null;

    const slugResult = await db.query<InstitutionTenant>(`
      SELECT
        ip.id AS institution_id,
        ip.name AS institution_name,
        ip.slug AS institution_slug,
        NULL::text AS domain,
        TRUE AS is_primary,
        '{}'::jsonb AS config
      FROM institution_profiles ip
      WHERE (
          ip.slug = $1
          OR trim(both '-' from regexp_replace(lower(trim(ip.name)), '[^a-z0-9]+', '-', 'g')) = $1
        )
        AND COALESCE(ip.is_deleted, FALSE) = FALSE
      LIMIT 1
    `, [slug]);

    return slugResult.rows[0] ?? null;
  } catch (error) {
    console.warn("getInstitutionTenantByHost fallback:", (error as any)?.message || error);
    if (configuredInstitutionId) {
      return {
        institution_id: configuredInstitutionId,
        institution_name: "Maa Sharda Institute PVT LTD",
        institution_slug: "maa-sharda-institute",
        domain: host || null,
        is_primary: true,
        config: {},
      };
    }
    return null;
  }
}

export function getRequestHost(req: Request) {
  return (
    req.headers.get("x-forwarded-host") ??
    req.headers.get("host") ??
    ""
  );
}
