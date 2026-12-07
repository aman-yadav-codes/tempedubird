import { db } from "@/lib/db/db";

export type PlatformActivityType = "enquiry" | "booking" | "order" | "favorite" | "finance";

let tableEnsured = false;

export async function ensurePlatformActivitiesTable() {
  if (tableEnsured) return;

  await db.query(`
    CREATE TABLE IF NOT EXISTS platform_activities (
      id BIGSERIAL PRIMARY KEY,
      record_type VARCHAR(30) NOT NULL,
      legacy_table VARCHAR(60),
      legacy_id BIGINT,
      reference_code VARCHAR(80),
      user_id INTEGER,
      seller_user_id INTEGER,
      business_id INTEGER,
      institution_id INTEGER,
      professional_id INTEGER,
      product_id INTEGER,
      service_id INTEGER,
      program_id INTEGER,
      target_type VARCHAR(50),
      customer_name VARCHAR(255),
      customer_email VARCHAR(255),
      customer_phone VARCHAR(60),
      title VARCHAR(500),
      message TEXT,
      reply TEXT,
      status VARCHAR(60) DEFAULT 'pending',
      payment_status VARCHAR(60) DEFAULT 'Pending',
      payment_method VARCHAR(80),
      fulfillment_status VARCHAR(60) DEFAULT 'Received',
      amount NUMERIC(12, 2) DEFAULT 0,
      subtotal_amount NUMERIC(12, 2) DEFAULT 0,
      discount_amount NUMERIC(12, 2) DEFAULT 0,
      tax_amount NUMERIC(12, 2) DEFAULT 0,
      currency VARCHAR(16) DEFAULT 'INR',
      scheduled_date DATE,
      scheduled_time VARCHAR(60),
      shipping_address TEXT,
      source_url TEXT,
      items JSONB DEFAULT '[]'::jsonb,
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_pa_record_type ON platform_activities(record_type);
    CREATE INDEX IF NOT EXISTS idx_pa_user_id ON platform_activities(user_id);
    CREATE INDEX IF NOT EXISTS idx_pa_business_id ON platform_activities(business_id);
    CREATE INDEX IF NOT EXISTS idx_pa_institution_id ON platform_activities(institution_id);
    CREATE INDEX IF NOT EXISTS idx_pa_professional_id ON platform_activities(professional_id);
    CREATE INDEX IF NOT EXISTS idx_pa_legacy ON platform_activities(legacy_table, legacy_id);
  `);

  tableEnsured = true;
}
