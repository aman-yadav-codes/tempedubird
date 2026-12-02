import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { ensureFeatureSchema } from "@/lib/db/ensure-feature-schema";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { normalizeBusinessBranches } from "@/lib/utils/business-branches";

export async function GET(req: Request) {
  try {
    await ensureFeatureSchema();
    const url = new URL(req.url);
    const paramBizId = url.searchParams.get("businessId") || url.searchParams.get("business_id");
    const paramInstId = url.searchParams.get("institutionId") || url.searchParams.get("institution_id");

    const config = getFrontendConfig();
    const targetId = paramBizId || paramInstId || (config.mode === "business" ? config.businessId : null);

    if (targetId && Number(targetId) > 0) {
      const idNum = Number(targetId);
      const [bizRes, pbRes, ibRes] = await Promise.all([
        db.query(
          `SELECT id, institution_profile_id, name, country_code, address, locality, city, district, state, postal_code, latitude, longitude, phone, whatsapp, email, branches
           FROM business_profiles
           WHERE id = $1 OR institution_profile_id = $1
           ORDER BY (id = $1) DESC
           LIMIT 1`,
          [idNum]
        ),
        db.query(
          `SELECT id, branch_name AS name, address, locality, city, state, pincode AS postal_code,
                  COALESCE(NULLIF(TRIM(country_code), ''), 'IN') AS country_code,
                  latitude, longitude, map_url, phone, email, manager_name, branch_type, is_headquarters AS is_main
           FROM platform_branches
           WHERE (business_id = $1 OR institution_id = $1) AND COALESCE(status, 'active') = 'active'
           ORDER BY is_headquarters DESC, id ASC`,
          [idNum]
        ),
        db.query(
          `SELECT id, branch_name AS name, address, city, state, pincode AS postal_code,
                  phones, emails, is_primary AS is_main
           FROM institution_branches
           WHERE institution_id = $1 AND COALESCE(is_active, TRUE) = TRUE
           ORDER BY is_primary DESC, id ASC`,
          [idNum]
        ),
      ]);

      const bizRow = bizRes.rows[0] || null;
      const merged = normalizeBusinessBranches(bizRow, [...pbRes.rows, ...ibRes.rows]);
      return NextResponse.json({ branches: merged });
    }

    const res = await db.query(
      `SELECT id, branch_name AS name, address, locality, city, state, pincode AS postal_code,
              COALESCE(NULLIF(TRIM(country_code), ''), 'IN') AS country_code,
              latitude, longitude, map_url, phone, email, manager_name, branch_type, is_headquarters AS is_main
       FROM platform_branches
       WHERE business_id IS NULL AND COALESCE(status, 'active') = 'active'
       ORDER BY is_headquarters DESC, id ASC`
    );

    return NextResponse.json({ branches: normalizeBusinessBranches(null, res.rows) });
  } catch (error: unknown) {
    console.error("[Public Branches GET] Error:", error);
    const message = error instanceof Error ? error.message : "Failed to fetch branches";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
