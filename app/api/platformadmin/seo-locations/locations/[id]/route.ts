import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { ensureLocationHierarchySchema, toLocationSlug } from "@/lib/db/ensure-location-hierarchy";
import { checkDuplicateLocation, upsertPostalCodeAndLink } from "@/lib/db/location-seo-helpers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureLocationHierarchySchema();
    const { id: idStr } = await params;
    const id = Number(idStr);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid location ID" }, { status: 400 });
    }

    const [locRes, postalRes] = await Promise.all([
      db.query(
        `SELECT l.*,
           (SELECT COUNT(*)::int FROM locations c WHERE c.parent_id = l.id AND c.is_deleted = FALSE) AS children_count
         FROM locations l
         WHERE l.id = $1 AND l.is_deleted = FALSE
         LIMIT 1`,
        [id]
      ),
      db.query(
        `SELECT pc.*, lpm.relationship_type
         FROM location_postal_mappings lpm
         JOIN postal_codes pc ON pc.id = lpm.postal_code_id
         WHERE lpm.location_id = $1
         ORDER BY pc.code ASC`,
        [id]
      ),
    ]);

    if (locRes.rows.length === 0) {
      return NextResponse.json({ error: "Location not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: locRes.rows[0],
      postalCodes: postalRes.rows,
    });
  } catch (err: any) {
    const status = err.message === "Forbidden: Admin access required" ? 403 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureLocationHierarchySchema();
    const { id: idStr } = await params;
    const id = Number(idStr);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid location ID" }, { status: 400 });
    }

    const existingRes = await db.query(
      `SELECT * FROM locations WHERE id = $1 AND is_deleted = FALSE LIMIT 1`,
      [id]
    );
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: "Location not found" }, { status: 404 });
    }
    const existing = existingRes.rows[0];
    const body = await req.json();

    const nextName = body.name !== undefined ? String(body.name).trim() : existing.name;
    const nextSlug = toLocationSlug(body.slug !== undefined ? String(body.slug) : nextName);
    const nextParentId =
      body.parent_id !== undefined
        ? body.parent_id
          ? Number(body.parent_id)
          : null
        : existing.parent_id;

    if (!nextName || !nextSlug) {
      return NextResponse.json({ error: "Name and slug cannot be empty" }, { status: 400 });
    }

    const dup = await checkDuplicateLocation({
      name: nextName,
      slug: nextSlug,
      parentId: nextParentId,
      excludeId: id,
    });
    if (dup) {
      return NextResponse.json(
        { error: `Duplicate detected: "${dup.name}" (${dup.slug}) already exists under this parent.` },
        { status: 409 }
      );
    }

    const cleanPostal = body.postal_code !== undefined ? (body.postal_code ? String(body.postal_code).trim() : null) : existing.postal_code;
    const latNum = body.latitude !== undefined ? (body.latitude !== "" && body.latitude !== null ? Number(body.latitude) : null) : existing.latitude;
    const lngNum = body.longitude !== undefined ? (body.longitude !== "" && body.longitude !== null ? Number(body.longitude) : null) : existing.longitude;

    const upd = await db.query(
      `UPDATE locations
       SET name = $2,
           slug = $3,
           type = $4,
           parent_id = $5,
           country_code = $6,
           country = $7,
           state = $8,
           county = $9,
           city = $10,
           neighborhood = $11,
           area = $11,
           postal_code = $12,
           pincode = $12,
           latitude = $13,
           longitude = $14,
           description = $15,
           is_active = $16,
           is_seo_active = $17,
           seo_title = $18,
           seo_description = $19,
           seo_keywords = $20,
           canonical_url = $21,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        nextName,
        nextSlug,
        body.type ?? existing.type,
        nextParentId,
        body.country_code ?? existing.country_code,
        body.country !== undefined ? body.country || null : existing.country,
        body.state !== undefined ? body.state || null : existing.state,
        body.county !== undefined ? body.county || null : existing.county,
        body.city !== undefined ? body.city || null : existing.city,
        body.neighborhood !== undefined ? body.neighborhood || null : existing.neighborhood,
        cleanPostal,
        latNum,
        lngNum,
        body.description !== undefined ? body.description || null : existing.description,
        body.is_active !== undefined ? Boolean(body.is_active) : existing.is_active,
        body.is_seo_active !== undefined ? Boolean(body.is_seo_active) : existing.is_seo_active,
        body.seo_title !== undefined ? body.seo_title || null : existing.seo_title,
        body.seo_description !== undefined ? body.seo_description || null : existing.seo_description,
        body.seo_keywords !== undefined ? body.seo_keywords || null : existing.seo_keywords,
        body.canonical_url !== undefined ? body.canonical_url || null : existing.canonical_url,
      ]
    );

    if (body.postal_code !== undefined && cleanPostal) {
      const codes = cleanPostal
        .split(/[\s,;]+/)
        .map((c) => c.trim())
        .filter(Boolean);
      for (const c of codes) {
        await upsertPostalCodeAndLink({
          code: c,
          countryCode: upd.rows[0].country_code || "US",
          countryName: upd.rows[0].country || "USA",
          stateName: upd.rows[0].state,
          countyOrDistrict: upd.rows[0].county,
          primaryCity: upd.rows[0].city,
          placeName: upd.rows[0].neighborhood || upd.rows[0].name,
          latitude: latNum !== null ? Number(latNum) : null,
          longitude: lngNum !== null ? Number(lngNum) : null,
          isActive: Boolean(upd.rows[0].is_active),
          isSeoActive: Boolean(upd.rows[0].is_seo_active),
          sourceName: "Admin Edit",
          locationId: id,
        });
      }
    }

    return NextResponse.json({ success: true, data: upd.rows[0] });
  } catch (err: any) {
    if (err.code === "23505") {
      return NextResponse.json({ error: "A location with this slug already exists under that parent." }, { status: 409 });
    }
    const status = err.message === "Forbidden: Admin access required" ? 403 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireBusinessOrPlatformAdmin(req);
    await ensureLocationHierarchySchema();
    const { id: idStr } = await params;
    const id = Number(idStr);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid location ID" }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode") || "delete";
    const force = searchParams.get("force") === "true";

    const childRes = await db.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM locations WHERE parent_id = $1 AND is_deleted = FALSE`,
      [id]
    );
    const childCount = Number(childRes.rows[0]?.cnt || 0);

    if (mode === "deactivate") {
      await db.query(
        `WITH RECURSIVE sub AS (
           SELECT id FROM locations WHERE id = $1
           UNION ALL
           SELECT l.id FROM locations l JOIN sub s ON l.parent_id = s.id WHERE l.is_deleted = FALSE
         )
         UPDATE locations SET is_active = FALSE, is_seo_active = FALSE, updated_at = NOW()
         WHERE id IN (SELECT id FROM sub)`,
        [id]
      );
      return NextResponse.json({ success: true, deactivated: true, childrenAffected: childCount });
    }

    if (childCount > 0 && !force) {
      return NextResponse.json(
        {
          error: `This location has ${childCount} smaller location(s). Deactivate it safely or confirm cascade deletion.`,
          hasChildren: true,
          childrenCount: childCount,
        },
        { status: 409 }
      );
    }

    await db.query(
      `WITH RECURSIVE sub AS (
         SELECT id FROM locations WHERE id = $1
         UNION ALL
         SELECT l.id FROM locations l JOIN sub s ON l.parent_id = s.id WHERE l.is_deleted = FALSE
       )
       UPDATE locations
       SET is_deleted = TRUE, is_active = FALSE, is_seo_active = FALSE, deleted_at = NOW(), deleted_by = $2, updated_at = NOW()
       WHERE id IN (SELECT id FROM sub)`,
      [id, user?.id ?? null]
    );

    return NextResponse.json({ success: true, deleted: true, childrenAffected: childCount });
  } catch (err: any) {
    const status = err.message === "Forbidden: Admin access required" ? 403 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
