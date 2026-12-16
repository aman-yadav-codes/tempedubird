import type { Pool, PoolClient } from "pg";
import { db } from "@/lib/db/db";

type Queryable = Pick<Pool | PoolClient, "query">;

export interface VerificationServiceSettings {
  id: number;
  is_enabled: boolean;
  hero_title: string;
  hero_description: string;
  business_fee_amount: number;
  professional_fee_amount: number;
  currency: string;
  usd_business_fee: number;
  usd_professional_fee: number;
  turnaround_days: string;
  business_features: string[];
  professional_features: string[];
  updated_at?: string | null;
}

const DEFAULT_BUSINESS_FEATURES = [
  "On-site physical premises & signage inspection",
  "Business registration, GST & ownership document check",
  "Official Verified Business Badge with date stamp on hover",
  "Higher customer confidence across store & discovery pages",
];

const DEFAULT_PROFESSIONAL_FEATURES = [
  "Physical workplace / clinic / office address verification",
  "Identity, qualification & certification credential check",
  "Official Verified Expert Badge with date stamp on hover",
  "Verified practitioner status on profile & search results",
];

let schemaReadyPromise: Promise<void> | null = null;

export async function ensureVerificationSchema(): Promise<void> {
  if (schemaReadyPromise) {
    return schemaReadyPromise;
  }

  schemaReadyPromise = (async () => {
    try {
      await db.query(`
        ALTER TABLE business_profiles
          ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
          ADD COLUMN IF NOT EXISTS verified_by INTEGER DEFAULT NULL,
          ADD COLUMN IF NOT EXISTS verification_notes TEXT DEFAULT NULL;

        ALTER TABLE professional_profiles
          ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
          ADD COLUMN IF NOT EXISTS verified_by INTEGER DEFAULT NULL,
          ADD COLUMN IF NOT EXISTS verification_notes TEXT DEFAULT NULL;

        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
          ADD COLUMN IF NOT EXISTS verified_by INTEGER DEFAULT NULL,
          ADD COLUMN IF NOT EXISTS verification_notes TEXT DEFAULT NULL;

        CREATE TABLE IF NOT EXISTS verification_service_settings (
          id SERIAL PRIMARY KEY,
          is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          hero_title TEXT NOT NULL DEFAULT 'Physical Verification Services for Businesses & Professionals',
          hero_description TEXT NOT NULL DEFAULT 'Build instant trust with customers and clients. Our field verification team physically verifies your business premises, storefront signage, or professional practice details—with a one-time fee decided by Platform Admin.',
          business_fee_amount NUMERIC(12, 2) NOT NULL DEFAULT 1999,
          professional_fee_amount NUMERIC(12, 2) NOT NULL DEFAULT 999,
          currency VARCHAR(10) NOT NULL DEFAULT 'INR',
          usd_business_fee NUMERIC(12, 2) NOT NULL DEFAULT 29,
          usd_professional_fee NUMERIC(12, 2) NOT NULL DEFAULT 15,
          turnaround_days VARCHAR(100) NOT NULL DEFAULT '3-5 Business Days',
          business_features JSONB NOT NULL DEFAULT '[]'::jsonb,
          professional_features JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_by INTEGER DEFAULT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS verification_requests (
          id SERIAL PRIMARY KEY,
          profile_type VARCHAR(30) NOT NULL,
          business_id INTEGER DEFAULT NULL,
          professional_id INTEGER DEFAULT NULL,
          target_user_id INTEGER DEFAULT NULL,
          requester_user_id INTEGER DEFAULT NULL,
          contact_name VARCHAR(255) NOT NULL,
          profile_name VARCHAR(255) NOT NULL,
          email VARCHAR(255),
          phone VARCHAR(80) NOT NULL,
          city VARCHAR(120),
          state VARCHAR(120),
          full_address TEXT NOT NULL,
          fee_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
          fee_currency VARCHAR(10) NOT NULL DEFAULT 'INR',
          payment_status VARCHAR(40) NOT NULL DEFAULT 'pending',
          payment_method VARCHAR(80),
          payment_reference VARCHAR(160),
          gateway_order_id VARCHAR(140),
          gateway_payment_id VARCHAR(140),
          verification_status VARCHAR(40) NOT NULL DEFAULT 'pending',
          admin_notes TEXT,
          verified_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
          verified_by INTEGER DEFAULT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Seed default settings row if empty
      const existing = await db.query(`SELECT id FROM verification_service_settings LIMIT 1`);
      if (existing.rows.length === 0) {
        await db.query(
          `INSERT INTO verification_service_settings (
             is_enabled,
             business_fee_amount,
             professional_fee_amount,
             currency,
             usd_business_fee,
             usd_professional_fee,
             turnaround_days,
             business_features,
             professional_features
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
          [
            true,
            1999,
            999,
            "INR",
            29,
            15,
            "3-5 Business Days",
            JSON.stringify(DEFAULT_BUSINESS_FEATURES),
            JSON.stringify(DEFAULT_PROFESSIONAL_FEATURES),
          ]
        );
      }

      // Backfill verified_at for profiles that are already marked is_verified = TRUE
      await db.query(`
        UPDATE business_profiles
        SET verified_at = COALESCE(verified_at, updated_at, created_at, NOW())
        WHERE COALESCE(is_verified, FALSE) = TRUE AND verified_at IS NULL;

        UPDATE professional_profiles
        SET verified_at = COALESCE(verified_at, updated_at, created_at, NOW())
        WHERE COALESCE(is_verified, FALSE) = TRUE AND verified_at IS NULL;

        UPDATE users
        SET verified_at = COALESCE(verified_at, updated_at, created_at, NOW())
        WHERE COALESCE(is_verified, FALSE) = TRUE AND verified_at IS NULL;
      `);
    } catch (err) {
      schemaReadyPromise = null;
      console.error("[ensureVerificationSchema] error:", err);
      throw err;
    }
  })();

  return schemaReadyPromise;
}

export async function getVerificationServiceSettings(
  conn: Queryable = db
): Promise<VerificationServiceSettings> {
  await ensureVerificationSchema();
  const res = await conn.query(
    `SELECT * FROM verification_service_settings ORDER BY id ASC LIMIT 1`
  );
  const row = res.rows[0];
  if (!row) {
    return {
      id: 1,
      is_enabled: true,
      hero_title: "Physical Verification Services for Businesses & Professionals",
      hero_description:
        "Verify your business premises or professional profile physically. Separate one-time verification charge decided by Platform Admin.",
      business_fee_amount: 1999,
      professional_fee_amount: 999,
      currency: "INR",
      usd_business_fee: 29,
      usd_professional_fee: 15,
      turnaround_days: "3-5 Business Days",
      business_features: DEFAULT_BUSINESS_FEATURES,
      professional_features: DEFAULT_PROFESSIONAL_FEATURES,
    };
  }
  const parseList = (raw: unknown, fallback: string[]) => {
    if (Array.isArray(raw) && raw.length > 0) return raw.map((x) => String(x));
    return fallback;
  };
  return {
    id: Number(row.id),
    is_enabled: Boolean(row.is_enabled),
    hero_title: String(row.hero_title || "Physical Verification Services for Businesses & Professionals"),
    hero_description: String(row.hero_description || ""),
    business_fee_amount: Number(row.business_fee_amount ?? 1999),
    professional_fee_amount: Number(row.professional_fee_amount ?? 999),
    currency: String(row.currency || "INR"),
    usd_business_fee: Number(row.usd_business_fee ?? 29),
    usd_professional_fee: Number(row.usd_professional_fee ?? 15),
    turnaround_days: String(row.turnaround_days || "3-5 Business Days"),
    business_features: parseList(row.business_features, DEFAULT_BUSINESS_FEATURES),
    professional_features: parseList(row.professional_features, DEFAULT_PROFESSIONAL_FEATURES),
    updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}
