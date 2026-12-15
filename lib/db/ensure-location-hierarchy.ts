import { db } from "@/lib/db/db";

let schemaEnsured = false;

export async function ensureLocationHierarchySchema(): Promise<void> {
  if (schemaEnsured) return;

  await db.query(`
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS country_code VARCHAR(8);
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS county VARCHAR(200);
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS neighborhood VARCHAR(200);
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS postal_code VARCHAR(32);
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS description TEXT;
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS seo_title VARCHAR(255);
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS seo_description TEXT;
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS seo_keywords TEXT;
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS canonical_url TEXT;
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS source_name VARCHAR(120);
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS source_code VARCHAR(120);
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS source_url TEXT;
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS geoname_id INTEGER;
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS population BIGINT DEFAULT 0;
    ALTER TABLE locations ADD COLUMN IF NOT EXISTS is_seo_active BOOLEAN DEFAULT TRUE;

    CREATE TABLE IF NOT EXISTS postal_codes (
      id SERIAL PRIMARY KEY,
      code VARCHAR(20) NOT NULL,
      code_type VARCHAR(12) NOT NULL DEFAULT 'zip',
      country_code VARCHAR(8) NOT NULL,
      country_name VARCHAR(100) NOT NULL,
      state_name VARCHAR(150),
      state_code VARCHAR(32),
      county_or_district VARCHAR(180),
      primary_city VARCHAR(180),
      place_name VARCHAR(255),
      latitude NUMERIC(10, 7),
      longitude NUMERIC(10, 7),
      source_name VARCHAR(120),
      source_code VARCHAR(120),
      source_url TEXT,
      description TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      is_seo_active BOOLEAN NOT NULL DEFAULT TRUE,
      seo_title VARCHAR(255),
      seo_description TEXT,
      seo_keywords TEXT,
      canonical_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_postal_codes_country_code UNIQUE (country_code, code)
    );

    CREATE TABLE IF NOT EXISTS location_postal_mappings (
      id SERIAL PRIMARY KEY,
      location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
      postal_code_id INTEGER NOT NULL REFERENCES postal_codes(id) ON DELETE CASCADE,
      is_primary BOOLEAN NOT NULL DEFAULT TRUE,
      relationship_type VARCHAR(40) NOT NULL DEFAULT 'covers',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_location_postal_mapping UNIQUE (location_id, postal_code_id)
    );

    CREATE INDEX IF NOT EXISTS idx_locations_parent_deleted_seo
      ON locations (parent_id, is_deleted, is_seo_active);
    CREATE INDEX IF NOT EXISTS idx_locations_country_type
      ON locations (country_code, type, is_deleted);
    CREATE INDEX IF NOT EXISTS idx_locations_geoname_id
      ON locations (geoname_id) WHERE geoname_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_locations_root_slug_unique
      ON locations (slug) WHERE parent_id IS NULL AND is_deleted = FALSE;

    CREATE INDEX IF NOT EXISTS idx_postal_codes_code ON postal_codes (code);
    CREATE INDEX IF NOT EXISTS idx_postal_codes_country_state ON postal_codes (country_code, state_name);
    CREATE INDEX IF NOT EXISTS idx_postal_codes_city ON postal_codes (primary_city);
    CREATE INDEX IF NOT EXISTS idx_postal_codes_seo ON postal_codes (is_active, is_seo_active);
    CREATE INDEX IF NOT EXISTS idx_lpm_location ON location_postal_mappings (location_id);
    CREATE INDEX IF NOT EXISTS idx_lpm_postal ON location_postal_mappings (postal_code_id);
  `);

  // Safe preservation & data hygiene for existing India/USA root records
  await db.query(`
    UPDATE locations
    SET country_code = 'IN', country = 'India'
    WHERE (slug = 'india' OR country = 'India') AND is_deleted = FALSE AND COALESCE(country_code, '') <> 'IN' AND id <> 66;

    UPDATE locations
    SET country_code = 'US', country = 'USA'
    WHERE slug = 'usa' AND type = 'country' AND is_deleted = FALSE AND (COALESCE(country_code, '') <> 'US' OR COALESCE(country, '') <> 'USA');

    UPDATE locations
    SET slug = 'kaimur'
    WHERE id = 59 AND (slug IS NULL OR TRIM(slug) = '') AND is_deleted = FALSE;
  `);

  schemaEnsured = true;
}

export const ALL_LOCATION_TYPES = [
  "country",
  "state",
  "county",
  "city",
  "town",
  "neighborhood",
  "area",
  "postal_code",
] as const;

export function toLocationSlug(text: string): string {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function formatLocationTypeLabel(type: string): string {
  switch (String(type || "").toLowerCase()) {
    case "country":
      return "Country";
    case "state":
      return "State";
    case "county":
      return "County / District";
    case "city":
      return "City";
    case "town":
      return "Town";
    case "neighborhood":
    case "area":
      return "Neighborhood / Area";
    case "postal_code":
      return "ZIP / Postal Code";
    default:
      return type || "Location";
  }
}
