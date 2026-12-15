import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { ensureLocationHierarchySchema } from "@/lib/db/ensure-location-hierarchy";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureLocationHierarchySchema();
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type"); // country | state | county | city | town | neighborhood | area | postal_code | all
    const parentId = searchParams.get("parentId") || searchParams.get("parent_id");
    const search = searchParams.get("search")?.trim() || "";
    const postalCode = searchParams.get("postal_code")?.trim() || "";
    const limitParam = Number(searchParams.get("limit") || 0);
    const limit = limitParam > 0 ? Math.min(limitParam, 1000) : parentId ? 500 : 250;

    if (type === "postal_code" || postalCode) {
      const pcParams: any[] = [];
      const pcConds = [
        "COALESCE(pc.is_seo_active, TRUE) = TRUE",
        "COALESCE(pc.is_active, TRUE) = TRUE",
      ];
      if (postalCode || search) {
        pcParams.push(`%${postalCode || search}%`);
        const idx = pcParams.length;
        pcConds.push(
          `(pc.code ILIKE $${idx} OR COALESCE(pc.primary_city, '') ILIKE $${idx} OR COALESCE(pc.place_name, '') ILIKE $${idx})`
        );
      }
      if (parentId && /^\d+$/.test(parentId)) {
        pcParams.push(Number(parentId));
        pcConds.push(
          `EXISTS (SELECT 1 FROM location_postal_mappings m WHERE m.postal_code_id = pc.id AND m.location_id = $${pcParams.length})`
        );
      }
      const pcRes = await db.query(
        `SELECT pc.id, pc.code AS name, pc.code AS slug, 'postal_code' AS type,
                pc.code, pc.code_type, pc.country_code, pc.country_name, pc.state_name,
                pc.county_or_district, pc.primary_city, pc.place_name, pc.latitude, pc.longitude
         FROM postal_codes pc
         WHERE ${pcConds.join(" AND ")}
         ORDER BY pc.code ASC
         LIMIT $${pcParams.length + 1}`,
        [...pcParams, limit]
      );
      return NextResponse.json({
        success: true,
        data: pcRes.rows,
        total: pcRes.rows.length,
      });
    }

    const conditions: string[] = [
      "is_deleted = FALSE",
      "COALESCE(is_seo_active, TRUE) = TRUE",
      "COALESCE(is_active, TRUE) = TRUE",
    ];
    const params: any[] = [];

    if (type && type !== "all") {
      if (type.toLowerCase() === "neighborhood" || type.toLowerCase() === "area") {
        conditions.push(`type IN ('neighborhood', 'area')`);
      } else {
        params.push(type.toLowerCase());
        conditions.push(`type = $${params.length}`);
      }
    }

    if (parentId && /^\d+$/.test(parentId)) {
      params.push(Number(parentId));
      conditions.push(`parent_id = $${params.length}`);
    }

    if (search) {
      params.push(`%${search}%`);
      const sIdx = params.length;
      conditions.push(
        `(name ILIKE $${sIdx} OR slug ILIKE $${sIdx} OR COALESCE(postal_code, pincode, '') ILIKE $${sIdx})`
      );
    }

    const query = `
      SELECT 
        id, 
        name, 
        slug, 
        type, 
        parent_id,
        country_code,
        country,
        state,
        county,
        city,
        COALESCE(neighborhood, area) AS neighborhood,
        COALESCE(postal_code, pincode) AS postal_code,
        latitude,
        longitude
      FROM locations
      WHERE ${conditions.join(" AND ")}
      ORDER BY 
        CASE 
          WHEN type = 'country' THEN 1
          WHEN type = 'state' THEN 2
          WHEN type = 'county' THEN 3
          WHEN type = 'city' THEN 4
          WHEN type = 'town' THEN 5
          WHEN type IN ('neighborhood', 'area') THEN 6
          ELSE 7
        END,
        COALESCE(population, 0) DESC,
        name ASC
      LIMIT $${params.length + 1}
    `;

    const res = await db.query(query, [...params, limit]);

    return NextResponse.json({
      success: true,
      data: res.rows,
      total: res.rows.length,
    });
  } catch (err: any) {
    console.error("[public locations GET] error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
