import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { requireBusinessOrPlatformAdmin } from "@/lib/auth/auth";
import { ensureLocationHierarchySchema, toLocationSlug } from "@/lib/db/ensure-location-hierarchy";
import {
  buildSeoDefaultsForLocation,
  upsertPostalCodeAndLink,
} from "@/lib/db/location-seo-helpers";

export const dynamic = "force-dynamic";

interface CsvImportRow {
  name?: string;
  slug?: string;
  type?: string;
  country?: string;
  country_code?: string;
  state?: string;
  county?: string;
  city?: string;
  town?: string;
  neighborhood?: string;
  postal_code?: string;
  latitude?: string | number | null;
  longitude?: string | number | null;
  description?: string;
  is_seo_active?: boolean | string;
  seo_title?: string;
  seo_description?: string;
  seo_keywords?: string;
  canonical_url?: string;
}

async function resolveOrInsertNode(params: {
  name: string;
  slug?: string;
  type: string;
  parentId: number | null;
  countryCode?: string | null;
  country?: string | null;
  state?: string | null;
  county?: string | null;
  city?: string | null;
  neighborhood?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  description?: string | null;
  isSeoActive?: boolean;
  seoTitle?: string | null;
  seoDescription?: string | null;
  seoKeywords?: string | null;
  canonicalUrl?: string | null;
  updateIfExists: boolean;
}) {
  const cleanName = params.name.trim();
  const slug = toLocationSlug(params.slug?.trim() || cleanName);
  if (!cleanName || !slug) return { id: null, status: "error" as const };

  const existing = await db.query<{ id: number; type: string }>(
    `SELECT id, type
     FROM locations
     WHERE is_deleted = FALSE
       AND COALESCE(parent_id, 0) = COALESCE($1, 0)
       AND (LOWER(slug) = LOWER($2) OR LOWER(name) = LOWER($3))
     LIMIT 1`,
    [params.parentId, slug, cleanName]
  );

  if (existing.rows.length > 0) {
    const id = existing.rows[0].id;
    if (params.updateIfExists) {
      await db.query(
        `UPDATE locations
         SET country_code = COALESCE($2, country_code),
             country = COALESCE($3, country),
             state = COALESCE($4, state),
             county = COALESCE($5, county),
             city = COALESCE($6, city),
             neighborhood = COALESCE($7, neighborhood),
             area = COALESCE($7, area),
             postal_code = COALESCE($8, postal_code),
             pincode = COALESCE($8, pincode),
             latitude = COALESCE($9, latitude),
             longitude = COALESCE($10, longitude),
             description = COALESCE($11, description),
             is_seo_active = COALESCE($12, is_seo_active),
             seo_title = COALESCE($13, seo_title),
             seo_description = COALESCE($14, seo_description),
             seo_keywords = COALESCE($15, seo_keywords),
             canonical_url = COALESCE($16, canonical_url),
             updated_at = NOW()
         WHERE id = $1`,
        [
          id,
          params.countryCode || null,
          params.country || null,
          params.state || null,
          params.county || null,
          params.city || null,
          params.neighborhood || null,
          params.postalCode || null,
          params.latitude ?? null,
          params.longitude ?? null,
          params.description || null,
          typeof params.isSeoActive === "boolean" ? params.isSeoActive : null,
          params.seoTitle || null,
          params.seoDescription || null,
          params.seoKeywords || null,
          params.canonicalUrl || null,
        ]
      );
      return { id, status: "updated" as const };
    }
    return { id, status: "duplicate" as const };
  }

  const defaults = await buildSeoDefaultsForLocation({
    name: cleanName,
    slug,
    type: params.type,
    parentId: params.parentId,
    country: params.country,
    state: params.state,
    city: params.city,
    seoTitle: params.seoTitle,
    seoDescription: params.seoDescription,
    seoKeywords: params.seoKeywords,
    canonicalUrl: params.canonicalUrl,
  });

  const ins = await db.query<{ id: number }>(
    `INSERT INTO locations (
       name, slug, type, parent_id, country_code, country, state, county, city,
       neighborhood, area, postal_code, pincode, latitude, longitude, description,
       is_active, is_seo_active, seo_title, seo_description, seo_keywords, canonical_url,
       source_name, created_at, updated_at
     )
     VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9,
       $10, $10, $11, $11, $12, $13, $14,
       TRUE, $15, $16, $17, $18, $19,
       'CSV Import', NOW(), NOW()
     )
     RETURNING id`,
    [
      cleanName,
      slug,
      params.type,
      params.parentId,
      params.countryCode || defaults.ancestors.country_code || null,
      params.country || defaults.ancestors.country || null,
      params.state || defaults.ancestors.state || null,
      params.county || defaults.ancestors.county || null,
      params.city || defaults.ancestors.city || null,
      params.neighborhood || defaults.ancestors.neighborhood || null,
      params.postalCode || null,
      params.latitude ?? null,
      params.longitude ?? null,
      params.description || null,
      params.isSeoActive ?? true,
      defaults.seo_title,
      defaults.seo_description,
      defaults.seo_keywords,
      defaults.canonical_url,
    ]
  );

  return { id: ins.rows[0].id, status: "inserted" as const };
}

export async function POST(req: NextRequest) {
  try {
    await requireBusinessOrPlatformAdmin(req);
    await ensureLocationHierarchySchema();

    const body = await req.json();
    const rows: CsvImportRow[] = Array.isArray(body.rows) ? body.rows : [];
    const mode: "preview" | "skip_duplicates" | "update_duplicates" =
      body.mode || "skip_duplicates";
    const defaultParentId: number | null = body.parent_id ? Number(body.parent_id) : null;

    if (rows.length === 0) {
      return NextResponse.json({ error: "No CSV rows provided." }, { status: 400 });
    }
    if (rows.length > 2500) {
      return NextResponse.json(
        { error: "CSV upload limited to 2,500 rows per batch." },
        { status: 400 }
      );
    }

    if (mode === "preview") {
      const previewItems: Array<{
        index: number;
        name: string;
        type: string;
        slug: string;
        status: "new" | "duplicate" | "invalid";
        note?: string;
      }> = [];

      for (let i = 0; i < Math.min(rows.length, 200); i++) {
        const r = rows[i];
        const rawType = String(r.type || "city").toLowerCase().trim();
        const name = String(r.name || r.neighborhood || r.town || r.city || r.county || r.state || r.country || r.postal_code || "").trim();
        const slug = toLocationSlug(r.slug || name);
        if (!name || !slug) {
          previewItems.push({ index: i + 1, name: name || "(empty)", type: rawType, slug: "", status: "invalid", note: "Missing name" });
          continue;
        }
        if (rawType === "postal_code" || (!r.name && r.postal_code)) {
          const code = String(r.postal_code || name).trim();
          const cc = String(r.country_code || (String(r.country || "").toLowerCase().includes("india") ? "IN" : "US")).toUpperCase();
          const exPc = await db.query(
            `SELECT id FROM postal_codes WHERE country_code = $1 AND code = $2 LIMIT 1`,
            [cc, code]
          );
          previewItems.push({
            index: i + 1,
            name: code,
            type: "postal_code",
            slug: code,
            status: exPc.rows.length > 0 ? "duplicate" : "new",
            note: exPc.rows.length > 0 ? "Postal code exists" : "Ready to import",
          });
          continue;
        }
        const dup = await db.query(
          `SELECT id, type FROM locations WHERE is_deleted = FALSE AND LOWER(slug) = LOWER($1) AND LOWER(type) = LOWER($2) LIMIT 1`,
          [slug, rawType]
        );
        previewItems.push({
          index: i + 1,
          name,
          type: rawType,
          slug,
          status: dup.rows.length > 0 ? "duplicate" : "new",
          note: dup.rows.length > 0 ? "Matching location exists" : "Ready to import",
        });
      }

      return NextResponse.json({
        success: true,
        totalRows: rows.length,
        preview: previewItems,
        duplicateCount: previewItems.filter((p) => p.status === "duplicate").length,
        newCount: previewItems.filter((p) => p.status === "new").length,
      });
    }

    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];
    const updateIfExists = mode === "update_duplicates";

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const rawType = String(r.type || "").toLowerCase().trim();
        const isSeoActive =
          typeof r.is_seo_active === "boolean"
            ? r.is_seo_active
            : String(r.is_seo_active ?? "true").toLowerCase() !== "false";
        const lat = r.latitude !== undefined && r.latitude !== null && String(r.latitude).trim() !== "" ? Number(r.latitude) : null;
        const lng = r.longitude !== undefined && r.longitude !== null && String(r.longitude).trim() !== "" ? Number(r.longitude) : null;

        let currentParentId = defaultParentId;
        const countryName = r.country?.trim() || null;
        const countryCode =
          r.country_code?.trim().toUpperCase() ||
          (countryName?.toLowerCase().includes("india")
            ? "IN"
            : countryName?.toLowerCase().includes("usa") || countryName?.toLowerCase().includes("united states")
              ? "US"
              : null);

        if (countryName && rawType !== "country") {
          const cNode = await resolveOrInsertNode({
            name: countryName,
            type: "country",
            parentId: null,
            countryCode,
            country: countryName,
            updateIfExists: false,
          });
          if (cNode.id) currentParentId = cNode.id;
        }

        if (r.state?.trim() && rawType !== "state") {
          const sNode = await resolveOrInsertNode({
            name: r.state.trim(),
            type: "state",
            parentId: currentParentId,
            countryCode,
            country: countryName,
            state: r.state.trim(),
            updateIfExists: false,
          });
          if (sNode.id) currentParentId = sNode.id;
        }

        if (r.county?.trim() && rawType !== "county") {
          const coNode = await resolveOrInsertNode({
            name: r.county.trim(),
            type: "county",
            parentId: currentParentId,
            countryCode,
            country: countryName,
            state: r.state?.trim() || null,
            county: r.county.trim(),
            updateIfExists: false,
          });
          if (coNode.id) currentParentId = coNode.id;
        }

        const cityOrTownName = r.city?.trim() || r.town?.trim() || "";
        if (cityOrTownName && rawType !== "city" && rawType !== "town") {
          const ciNode = await resolveOrInsertNode({
            name: cityOrTownName,
            type: r.town?.trim() && !r.city?.trim() ? "town" : "city",
            parentId: currentParentId,
            countryCode,
            country: countryName,
            state: r.state?.trim() || null,
            county: r.county?.trim() || null,
            city: cityOrTownName,
            updateIfExists: false,
          });
          if (ciNode.id) currentParentId = ciNode.id;
        }

        const leafName = String(
          r.name ||
            r.neighborhood ||
            r.town ||
            r.city ||
            r.county ||
            r.state ||
            r.country ||
            ""
        ).trim();

        let targetLocationId: number | null = currentParentId;

        if (leafName && rawType !== "postal_code") {
          const finalType = rawType || (r.neighborhood ? "neighborhood" : r.town ? "town" : r.city ? "city" : r.county ? "county" : r.state ? "state" : "country");
          const leafRes = await resolveOrInsertNode({
            name: leafName,
            slug: r.slug,
            type: finalType,
            parentId: currentParentId,
            countryCode,
            country: countryName,
            state: r.state?.trim() || null,
            county: r.county?.trim() || null,
            city: cityOrTownName || (finalType === "city" || finalType === "town" ? leafName : null),
            neighborhood: r.neighborhood?.trim() || (finalType === "neighborhood" || finalType === "area" ? leafName : null),
            postalCode: r.postal_code?.trim() || null,
            latitude: Number.isFinite(lat) ? lat : null,
            longitude: Number.isFinite(lng) ? lng : null,
            description: r.description?.trim() || null,
            isSeoActive,
            seoTitle: r.seo_title?.trim() || null,
            seoDescription: r.seo_description?.trim() || null,
            seoKeywords: r.seo_keywords?.trim() || null,
            canonicalUrl: r.canonical_url?.trim() || null,
            updateIfExists,
          });
          targetLocationId = leafRes.id;
          if (leafRes.status === "inserted") inserted++;
          else if (leafRes.status === "updated") updated++;
          else if (leafRes.status === "duplicate") skipped++;
        }

        if (r.postal_code?.trim()) {
          const codes = r.postal_code
            .split(/[\s,;]+/)
            .map((c) => c.trim())
            .filter(Boolean);
          for (const c of codes) {
            await upsertPostalCodeAndLink({
              code: c,
              countryCode: countryCode || "US",
              countryName: countryName || "USA",
              stateName: r.state?.trim() || null,
              countyOrDistrict: r.county?.trim() || null,
              primaryCity: cityOrTownName || leafName || null,
              placeName: r.neighborhood?.trim() || leafName || null,
              latitude: Number.isFinite(lat) ? lat : null,
              longitude: Number.isFinite(lng) ? lng : null,
              isSeoActive,
              sourceName: "CSV Import",
              locationId: targetLocationId,
            });
          }
          if (rawType === "postal_code" || !leafName) inserted++;
        }
      } catch (rowErr: any) {
        errors.push(`Row ${i + 1}: ${rowErr?.message || "Invalid data"}`);
      }
    }

    return NextResponse.json({
      success: true,
      inserted,
      updated,
      skipped,
      errors: errors.slice(0, 20),
    });
  } catch (err: any) {
    const status = err.message === "Forbidden: Admin access required" ? 403 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
