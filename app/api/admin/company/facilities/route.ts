import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser, isInstitutionAdminUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import { resolveScopedCompanyBusinessId } from "@/lib/auth/company-business-scope";

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req).catch(() => null);
    const { businessId: targetId } = await resolveScopedCompanyBusinessId(req, user);

    const typesRes = await db.query(
      `SELECT id, name, slug FROM facility_types WHERE COALESCE(is_active, TRUE) = TRUE ORDER BY name ASC`
    );

    if (!targetId) {
      return NextResponse.json({
        success: true,
        institutionId: null,
        facilities: [],
        facilityTypes: typesRes.rows,
      });
    }

    const facilitiesRes = await db.query(
      `SELECT
         f.id,
         f.institution_id,
         f.facility_type_id,
         COALESCE(ft.name, f.title, 'Campus Facility') AS facility_type_name,
         COALESCE(ft.slug, 'facility') AS facility_type_slug,
         f.title,
         f.description,
         f.image_url,
         f.is_active,
         f.display_order,
         f.created_at,
         f.updated_at
       FROM institution_facilities f
       LEFT JOIN facility_types ft ON ft.id = f.facility_type_id
       WHERE (f.institution_id = $1 OR f.institution_id = (SELECT institution_profile_id FROM business_profiles WHERE id = $1 LIMIT 1))
         AND COALESCE(f.is_deleted, FALSE) = FALSE
       ORDER BY f.display_order ASC, f.id ASC`,
      [targetId]
    );

    return NextResponse.json({
      success: true,
      institutionId: targetId,
      facilities: facilitiesRes.rows,
      facilityTypes: typesRes.rows,
    });
  } catch (err: any) {
    console.error("[Company Facilities GET] Error:", err);
    return NextResponse.json({ error: err.message || "Failed to load facilities" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user) && !isInstitutionAdminUser(user)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { businessId: targetId } = await resolveScopedCompanyBusinessId(req, user);
    const body = await req.json();
    const { id, facility_type_id, title, description, image_url, is_active } = body;

    if (!facility_type_id) {
      return NextResponse.json({ error: "facility_type_id is required" }, { status: 400 });
    }

    if (id && Number(id) > 0) {
      // Update existing
      const updated = await db.query(
        `UPDATE institution_facilities
         SET facility_type_id = $1,
             title = $2,
             description = $3,
             image_url = $4,
             is_active = COALESCE($5, is_active),
             updated_at = NOW(),
             updated_by = $6
         WHERE id = $7
         RETURNING *`,
        [
          Number(facility_type_id),
          title || "",
          description || "",
          image_url || null,
          is_active !== undefined ? Boolean(is_active) : true,
          user?.id || null,
          Number(id),
        ]
      );
      return NextResponse.json({ success: true, data: updated.rows[0] });
    }

    // Insert new facility
    const inserted = await db.query(
      `INSERT INTO institution_facilities (
         institution_id, facility_type_id, title, description, image_url, is_active, created_by, updated_by, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7, NOW(), NOW())
       RETURNING *`,
      [
        targetId,
        Number(facility_type_id),
        title || "",
        description || "",
        image_url || null,
        is_active !== undefined ? Boolean(is_active) : true,
        user?.id || null,
      ]
    );

    return NextResponse.json({ success: true, data: inserted.rows[0] }, { status: 201 });
  } catch (err: any) {
    console.error("[Company Facilities POST] Error:", err);
    return NextResponse.json({ error: err.message || "Failed to save facility" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user) && !isInstitutionAdminUser(user)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id || isNaN(Number(id))) {
      return NextResponse.json({ error: "Valid facility id required" }, { status: 400 });
    }

    await db.query(
      `UPDATE institution_facilities
       SET is_deleted = TRUE, is_active = FALSE, deleted_at = NOW(), deleted_by = $1
       WHERE id = $2`,
      [user?.id || null, Number(id)]
    );

    return NextResponse.json({ success: true, message: "Facility removed successfully" });
  } catch (err: any) {
    console.error("[Company Facilities DELETE] Error:", err);
    return NextResponse.json({ error: err.message || "Failed to delete facility" }, { status: 500 });
  }
}
