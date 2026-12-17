import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { extractCleanCity } from "@/lib/utils/seo-slug";
import { resolveValidListingType } from "@/lib/catalog/listing-types";
import { getIntentConfig } from "@/lib/catalog/intent-modes";
import { normalizeBusinessBranches, pickBranchForContext } from "@/lib/utils/business-branches";
import { buildStaffProfessionalSlug } from "@/lib/queries/professional-detail";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || searchParams.get("query") || "").trim();
    const rawModeParam = (searchParams.get("mode") || searchParams.get("active_mode") || "").trim();
    const activeIntentCfg = getIntentConfig(rawModeParam);
    let type = activeIntentCfg?.discoveryType || searchParams.get("type") || "all"; // 'all' | 'business' | 'professional' | 'product' | 'service'
    const workModeFilter = (searchParams.get("workMode") || searchParams.get("work_mode") || "").trim().toLowerCase();
    const experienceFilter = (searchParams.get("experience") || "").trim().toLowerCase();
    const listingPurposeFilter = (searchParams.get("listingPurpose") || searchParams.get("purpose") || "").trim().toLowerCase();
    const fuelTypeFilter = (searchParams.get("fuelType") || searchParams.get("fuel") || "").trim().toLowerCase();
    const dietaryFilter = (searchParams.get("dietary") || "").trim().toLowerCase();
    let country = (searchParams.get("country") || "").trim();
    const state = (searchParams.get("state") || "").trim();
    let city = (searchParams.get("city") || searchParams.get("location") || "").trim();
    const locality = (searchParams.get("locality") || "").trim();
    const postalCode = (searchParams.get("postalCode") || searchParams.get("zip") || searchParams.get("pincode") || "").trim();

    // Country vs City normalization: country names passed in city filter should set country, not city
    const COUNTRY_CODES: Record<string, string> = {
      india: "IN",
      in: "IN",
      "united states": "US",
      usa: "US",
      us: "US",
      "united kingdom": "GB",
      uk: "GB",
      gb: "GB",
      canada: "CA",
      ca: "CA",
      australia: "AU",
      au: "AU",
      uae: "AE",
      "united arab emirates": "AE",
      ae: "AE",
      singapore: "SG",
      sg: "SG",
      germany: "DE",
      de: "DE",
      france: "FR",
      fr: "FR",
      "saudi arabia": "SA",
      sa: "SA",
      "new zealand": "NZ",
      nz: "NZ",
      "south africa": "ZA",
      "south-africa": "ZA",
      za: "ZA",
      rsa: "ZA",
    };

    const COUNTRY_NAMES: Record<string, string> = {
      IN: "India",
      US: "United States",
      GB: "United Kingdom",
      CA: "Canada",
      AU: "Australia",
      AE: "United Arab Emirates",
      SG: "Singapore",
      DE: "Germany",
      FR: "France",
      SA: "Saudi Arabia",
      NZ: "New Zealand",
      ZA: "South Africa",
    };

    if (city && COUNTRY_CODES[city.toLowerCase().trim()]) {
      if (!country) country = COUNTRY_CODES[city.toLowerCase().trim()];
      city = "";
    } else if (city) {
      const cleanCity = extractCleanCity(city);
      if (cleanCity) {
        city = cleanCity;
      } else {
        const lowerCity = city.toLowerCase().trim();
        if (COUNTRY_CODES[lowerCity]) {
          if (!country) country = COUNTRY_CODES[lowerCity];
          city = "";
        } else if (lowerCity === "all locations" || lowerCity === "all" || lowerCity === "worldwide") {
          city = "";
        }
      }
    }
    const rawCategoryId = searchParams.get("categoryId") ? Number(searchParams.get("categoryId")) : null;
    let categoryId = rawCategoryId && Number.isFinite(rawCategoryId) && rawCategoryId > 0 ? rawCategoryId : null;
    const bizCatParam = searchParams.get("businessCategoryId") || searchParams.get("business_category_id");
    const businessCategoryId = bizCatParam && /^\d+$/.test(bizCatParam) ? Number(bizCatParam) : null;
    if (!categoryId && businessCategoryId) {
      categoryId = businessCategoryId;
    }
    let categoryParam = (searchParams.get("category") || searchParams.get("category_slug") || searchParams.get("categoryName") || "").trim();
    let subcategoryParam = (searchParams.get("subcategory") || searchParams.get("subcategory_slug") || "").trim();

    // If categoryParam or subcategoryParam is "all" or starts with "all-", reset them to return unfiltered vertical records
    if (categoryParam.toLowerCase().startsWith("all-") || categoryParam.toLowerCase() === "all" || categoryParam.toLowerCase().startsWith("all_")) {
      categoryParam = "";
      categoryId = null;
    }
    if (subcategoryParam.toLowerCase().startsWith("all-") || subcategoryParam.toLowerCase() === "all" || subcategoryParam.toLowerCase().startsWith("all_")) {
      subcategoryParam = "";
    }

    // Enforce Listing Type & Business Category dependency validation (Rules 2-6) when intent isn't explicitly locked
    if (!activeIntentCfg && type && type !== "all" && businessCategoryId) {
      const bcRow = await db.query(`SELECT slug FROM categories WHERE id = $1 LIMIT 1`, [businessCategoryId]);
      if (bcRow.rows.length > 0) {
        type = resolveValidListingType(type, bcRow.rows[0].slug);
      }
    } else if (!activeIntentCfg && type && type !== "all" && categoryParam) {
      // Check if categoryParam is explicitly a root business category (e.g. hospitality, automotive, construction)
      const bcRow = await db.query(
        `SELECT slug FROM categories WHERE (slug = $1 OR name ILIKE $1) AND category_type = 'business' AND parent_id IS NULL LIMIT 1`,
        [categoryParam.toLowerCase().trim()]
      );
      if (bcRow.rows.length > 0) {
        type = resolveValidListingType(type, bcRow.rows[0].slug);
      }
    }

    let resolvedCategoryType: string | null = null;
    const masterRecordIds: number[] = [];

    if (!categoryId && (subcategoryParam || categoryParam)) {
      try {
        const targetStr = subcategoryParam || categoryParam;
        const cleanSlug = targetStr.toLowerCase().trim();
        const catLookup = await db.query(
          `SELECT id, name, slug, parent_id, category_type, business_category_id 
           FROM categories 
           WHERE (slug = $1 
              OR slug LIKE $2
              OR name ILIKE $1 
              OR name ILIKE $3)
              ${type && type !== "all" ? `AND (category_type = '${type.replace(/'/g, "''")}' OR category_type IS NULL OR business_category_id IS NOT NULL)` : ""}
           ORDER BY 
              CASE 
                WHEN slug = $1 THEN 0 
                WHEN ${type && type !== "all" ? `category_type = '${type.replace(/'/g, "''")}'` : "false"} AND slug LIKE $2 THEN 1
                WHEN ${type && type !== "all" ? `category_type = '${type.replace(/'/g, "''")}'` : "false"} THEN 2
                WHEN slug LIKE $2 THEN 3
                WHEN parent_id IS NULL THEN 4 
                ELSE 5 
              END, id ASC
           LIMIT 1`,
          [cleanSlug, `${cleanSlug}%`, `%${targetStr.replace(/-/g, " ")}%`]
        );
        if (catLookup.rows.length > 0) {
          categoryId = Number(catLookup.rows[0].id);
          resolvedCategoryType = catLookup.rows[0].category_type || null;
        } else {
          const tokens = cleanSlug.split("-").filter((t) => t && t !== "and");
          const wildcard = tokens.length > 0 ? `%${tokens.join("%")}%` : `%${cleanSlug}%`;
          const mrLookup = await db.query(
            `SELECT id, name FROM master_records
             WHERE TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(name, '&', 'and')), '[^a-z0-9]+', '-', 'g')) = $1
                OR LOWER(name) = LOWER($2)
                OR name ILIKE $3
             LIMIT 15`,
            [cleanSlug, targetStr.replace(/-/g, " "), wildcard]
          );
          if (mrLookup.rows.length > 0) {
            for (const mr of mrLookup.rows) {
              masterRecordIds.push(Number(mr.id));
            }
          }
        }
      } catch (err) {
        console.error("Error resolving string category in discovery:", err);
      }
    }
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.max(1, Math.min(50, Number(searchParams.get("limit")) || 20));
    const offset = (page - 1) * limit;

    // Resolve Business and Institution Scoping
    const config = getFrontendConfig();
    const rawBizParam = searchParams.get("businessId") || searchParams.get("business_id");
    const requestedBizId = rawBizParam && /^\d+$/.test(rawBizParam) ? Number(rawBizParam) : null;

    let scopedBusinessId: number | null = null;
    if (requestedBizId) {
      scopedBusinessId = requestedBizId;
    } else if (config.isValid && config.mode === "business" && config.businessId) {
      scopedBusinessId = config.businessId;
    }

    let scopedInstitutionId: number | null = null;
    if (scopedBusinessId) {
      try {
        const ipLookup = await db.query(
          "SELECT id FROM institution_profiles WHERE id = $1 OR id IN (SELECT institution_profile_id FROM business_profiles WHERE id = $1) LIMIT 1",
          [scopedBusinessId]
        );
        if (ipLookup.rows.length > 0) {
          scopedInstitutionId = ipLookup.rows[0].id;
        }
      } catch (err) {
        console.warn("Could not resolve institution for business:", err);
      }
    }

    const likeQ = q ? `%${q}%` : null;

    let businesses: any[] = [];
    let professionals: any[] = [];
    let products: any[] = [];
    let services: any[] = [];
    let courses: any[] = [];
    let jobs: any[] = [];
    let properties: any[] = [];
    let vehicles: any[] = [];
    let events: any[] = [];
    let dishes: any[] = [];
    let rooms: any[] = [];

    // Resolve Category Family & Linked Businesses if categoryId is provided
    let categoryIds: number[] = categoryId ? [categoryId] : [];
    let matchingBusinessIds: number[] = [];
    let resolvedCategoryName: string = categoryParam || "";

    if (categoryId) {
      try {
        const catRes = await db.query(
          "SELECT id, name, parent_id, slug, category_type, business_category_id FROM categories WHERE id = $1",
          [categoryId]
        );
        if (catRes.rows.length > 0) {
          const cat = catRes.rows[0];
          resolvedCategoryType = cat.category_type || resolvedCategoryType;
          const isPlacesSubcat =
            cat.category_type === "places" ||
            cat.category_type === "place" ||
            Number(cat.parent_id) === 9652 ||
            Number(cat.business_category_id) === 9652;
          const parentId = cat.parent_id;
          const bizCatId = cat.business_category_id;
          const words = (cat.name || "").split(/[\s,&-]+/).filter((w: string) => w.length >= 3);
          const firstWord = words[0];

          const relatedCats = isPlacesSubcat
            ? await db.query(
              `SELECT id FROM categories WHERE id = $1 OR parent_id = $1`,
              [categoryId]
            )
            : await db.query(
              `SELECT id FROM categories
                 WHERE id = $1
                   OR parent_id = $1
                   ${parentId ? "OR id = $2 OR parent_id = $2" : ""}
                   ${bizCatId ? `OR id = ${Number(bizCatId)} OR business_category_id = ${Number(bizCatId)}` : `OR business_category_id = $1`}
                   ${firstWord ? `OR name ILIKE $${parentId ? 3 : 2}` : ""}
                `,
              parentId
                ? (firstWord ? [categoryId, parentId, `%${firstWord}%`] : [categoryId, parentId])
                : (firstWord ? [categoryId, `%${firstWord}%`] : [categoryId])
            );

          categoryIds = Array.from(new Set(relatedCats.rows.map((r: any) => Number(r.id))));

          if (cat.name && !isPlacesSubcat) {
            resolvedCategoryName = cat.name;
            const mrRes = await db.query(
              `SELECT id FROM master_records WHERE name ILIKE $1 OR $2 ILIKE ('%' || name || '%')`,
              [cat.name, cat.name]
            );
            for (const mr of mrRes.rows) {
              categoryIds.push(Number(mr.id));
              masterRecordIds.push(Number(mr.id));
            }
          } else if (cat.name) {
            resolvedCategoryName = cat.name;
          }
        }

        const bizLinkRes = await db.query(
          "SELECT id FROM business_profiles WHERE category_id = ANY($1::int[]) OR subcategory_id = ANY($1::int[]) OR (subcategory_ids IS NOT NULL AND subcategory_ids && $1::int[])",
          [categoryIds]
        );
        matchingBusinessIds = bizLinkRes.rows.map((r: any) => Number(r.id));
      } catch (catErr) {
        console.error("Error resolving category family:", catErr);
      }
    }

    // Multi-token location resolution (supporting "Pandeypur Chauraha, Varanasi" -> matches "Pandeypur" and "Varanasi")
    const cityTokens: string[] = [];
    if (city && city.toLowerCase() !== "all locations" && city.toLowerCase() !== "all") {
      cityTokens.push(`%${city.trim()}%`);
      const commaParts = city.split(",").map((p) => p.trim()).filter(Boolean);
      for (const p of commaParts) {
        if (p.length >= 2) cityTokens.push(`%${p}%`);
        const subWords = p.split(/\s+/).filter((w) => w.length >= 3);
        for (const w of subWords) {
          cityTokens.push(`%${w}%`);
        }
      }
    }
    const uniqueCityTokens = Array.from(new Set(cityTokens));

    const activeCatFilterRaw = (subcategoryParam || resolvedCategoryName || categoryParam || "").trim();
    const activeCatFilterSlug = activeCatFilterRaw
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const activeCatTokens = activeCatFilterSlug.split("-").filter((t) => t && t !== "and");
    const activeCatWildcard = activeCatTokens.length > 0 ? `%${activeCatTokens.join("%")}%` : (activeCatFilterRaw ? `%${activeCatFilterRaw}%` : "");
    const isExplicitSubcatOrVerticalFilter =
      Boolean(activeCatFilterSlug) &&
      !activeCatFilterSlug.startsWith("all-") &&
      activeCatFilterSlug !== "all" &&
      !(resolvedCategoryType === "business" && !subcategoryParam && !(businessCategoryId && businessCategoryId !== categoryId));

    await Promise.all([
      // 1. Search Businesses (and Places to Visit)
      (async () => {
        if (type === "all" || type === "business" || type === "places" || type === "place") {
      const bConditions: string[] = ["COALESCE(bp.is_active, true) = true"];
      const bParams: any[] = [];

      if ((type === "places" || type === "place") && categoryIds.length === 0) {
        bConditions.push(
          `(bp.category_id = 9652 OR bp.subcategory_id IN (SELECT id FROM categories WHERE parent_id = 9652 OR business_category_id = 9652))`
        );
      }

      // Business mode scope: only show the business that matches business_id
      if (scopedBusinessId) {
        bParams.push(scopedBusinessId);
        bConditions.push(`(bp.id = $${bParams.length} OR bp.institution_profile_id = $${bParams.length})`);
      }

      if (likeQ) {
        bParams.push(likeQ);
        const qIdx = bParams.length;
        bConditions.push(`(
          bp.name ILIKE $${qIdx}
          OR bp.business_type ILIKE $${qIdx}
          OR bp.about ILIKE $${qIdx}
          OR bp.city ILIKE $${qIdx}
          OR array_to_string(bp.synonyms, ' ') ILIKE $${qIdx}
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
            WHERE COALESCE(br->>'city', '') ILIKE $${qIdx}
               OR COALESCE(br->>'state', '') ILIKE $${qIdx}
               OR COALESCE(br->>'locality', '') ILIKE $${qIdx}
               OR COALESCE(br->>'address', '') ILIKE $${qIdx}
               OR COALESCE(br->>'name', '') ILIKE $${qIdx}
          )
          OR EXISTS (
            SELECT 1 FROM platform_branches pb
            WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
              AND COALESCE(pb.status, 'active') = 'active'
              AND (COALESCE(pb.city, '') ILIKE $${qIdx} OR COALESCE(pb.state, '') ILIKE $${qIdx} OR COALESCE(pb.address, '') ILIKE $${qIdx} OR COALESCE(pb.branch_name, '') ILIKE $${qIdx})
          )
        )`);
      }
      if (country && country.toUpperCase() !== "ALL") {
        const normCountry = country.toUpperCase();
        const countryFull = COUNTRY_NAMES[normCountry] || normCountry;
        bParams.push(normCountry);
        const cIdx = bParams.length;
        bParams.push(`%${countryFull}%`);
        const cNameIdx = bParams.length;
        const countryAltLike = normCountry === "US" ? "%USA%" : normCountry === "GB" ? "%UK%" : `%${countryFull}%`;
        bParams.push(countryAltLike);
        const cAltIdx = bParams.length;
        bConditions.push(`(
          bp.country_code = $${cIdx}
          OR ($${cIdx} = 'IN' AND bp.country_code IS NULL AND (bp.branches IS NULL OR jsonb_typeof(bp.branches) <> 'array' OR jsonb_array_length(bp.branches) = 0))
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
            WHERE UPPER(COALESCE(br->>'country_code', '')) = $${cIdx}
               OR COALESCE(br->>'address', '') ILIKE $${cNameIdx}
               OR COALESCE(br->>'state', '') ILIKE $${cNameIdx}
               OR COALESCE(br->>'address', '') ILIKE $${cAltIdx}
          )
          OR EXISTS (
            SELECT 1 FROM platform_branches pb
            WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
              AND COALESCE(pb.status, 'active') = 'active'
              AND (
                UPPER(COALESCE(pb.country_code, '')) = $${cIdx}
                OR COALESCE(pb.address, '') ILIKE $${cNameIdx}
                OR COALESCE(pb.state, '') ILIKE $${cNameIdx}
                OR COALESCE(pb.address, '') ILIKE $${cAltIdx}
              )
          )
        )`);
      }
      if (uniqueCityTokens.length > 0) {
        bParams.push(uniqueCityTokens);
        const tIdx = bParams.length;
        bConditions.push(`(
          bp.city ILIKE ANY($${tIdx}::text[])
          OR bp.locality ILIKE ANY($${tIdx}::text[])
          OR bp.address ILIKE ANY($${tIdx}::text[])
          OR bp.state ILIKE ANY($${tIdx}::text[])
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
            WHERE COALESCE(br->>'city', '') ILIKE ANY($${tIdx}::text[])
               OR COALESCE(br->>'locality', '') ILIKE ANY($${tIdx}::text[])
               OR COALESCE(br->>'address', '') ILIKE ANY($${tIdx}::text[])
               OR COALESCE(br->>'state', '') ILIKE ANY($${tIdx}::text[])
               OR COALESCE(br->>'district', '') ILIKE ANY($${tIdx}::text[])
          )
          OR EXISTS (
            SELECT 1 FROM platform_branches pb
            WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
              AND COALESCE(pb.status, 'active') = 'active'
              AND (
                COALESCE(pb.city, '') ILIKE ANY($${tIdx}::text[])
                OR COALESCE(pb.locality, '') ILIKE ANY($${tIdx}::text[])
                OR COALESCE(pb.address, '') ILIKE ANY($${tIdx}::text[])
                OR COALESCE(pb.state, '') ILIKE ANY($${tIdx}::text[])
              )
          )
        )`);
      }
      if (state) {
        bParams.push(`%${state}%`);
        const sIdx = bParams.length;
        bConditions.push(`(
          bp.state ILIKE $${sIdx}
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
            WHERE COALESCE(br->>'state', '') ILIKE $${sIdx}
          )
          OR EXISTS (
            SELECT 1 FROM platform_branches pb
            WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
              AND COALESCE(pb.status, 'active') = 'active'
              AND COALESCE(pb.state, '') ILIKE $${sIdx}
          )
        )`);
      }
      if (locality) {
        bParams.push(`%${locality}%`);
        const lIdx = bParams.length;
        bConditions.push(`(
          bp.locality ILIKE $${lIdx}
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
            WHERE COALESCE(br->>'locality', '') ILIKE $${lIdx} OR COALESCE(br->>'address', '') ILIKE $${lIdx}
          )
          OR EXISTS (
            SELECT 1 FROM platform_branches pb
            WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
              AND COALESCE(pb.status, 'active') = 'active'
              AND (COALESCE(pb.locality, '') ILIKE $${lIdx} OR COALESCE(pb.address, '') ILIKE $${lIdx})
          )
        )`);
      }
      if (postalCode) {
        bParams.push(`%${postalCode}%`);
        const pcIdx = bParams.length;
        bConditions.push(`(
          bp.postal_code ILIKE $${pcIdx}
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
            WHERE COALESCE(br->>'postal_code', '') ILIKE $${pcIdx} OR COALESCE(br->>'pincode', '') ILIKE $${pcIdx}
          )
          OR EXISTS (
            SELECT 1 FROM platform_branches pb
            WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
              AND COALESCE(pb.status, 'active') = 'active'
              AND COALESCE(pb.pincode, '') ILIKE $${pcIdx}
          )
        )`);
      }
      if (categoryIds.length > 0) {
        bParams.push(categoryIds);
        if (matchingBusinessIds.length > 0) {
          bParams.push(matchingBusinessIds);
          bConditions.push(`(bp.category_id = ANY($${bParams.length - 1}::int[]) OR bp.subcategory_id = ANY($${bParams.length - 1}::int[]) OR (bp.subcategory_ids IS NOT NULL AND bp.subcategory_ids && $${bParams.length - 1}::int[]) OR bp.id = ANY($${bParams.length}::int[]))`);
        } else {
          bConditions.push(`(bp.category_id = ANY($${bParams.length}::int[]) OR bp.subcategory_id = ANY($${bParams.length}::int[]) OR (bp.subcategory_ids IS NOT NULL AND bp.subcategory_ids && $${bParams.length}::int[]))`);
        }
      }

      const bQuery = `
        SELECT
          bp.id,
          bp.name,
          bp.slug,
          bp.business_type,
          bp.phone,
          bp.whatsapp,
          bp.email,
          bp.website,
          bp.city,
          bp.state,
          bp.locality,
          bp.address,
          bp.postal_code,
          COALESCE(bp.country_code, 'IN') AS country_code,
          bp.about,
          bp.established_year,
          bp.logo_url,
          bp.banner_url,
          bp.banner_url AS cover_url,
          bp.gallery_images,
          bp.subcategory_id,
          bp.subcategory_ids,
          bp.latitude,
          bp.longitude,
          bp.branches,
          COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', pb.id,
              'name', pb.branch_name,
              'city', pb.city,
              'state', pb.state,
              'locality', pb.locality,
              'postal_code', pb.pincode,
              'country_code', pb.country_code,
              'address', pb.address,
              'latitude', pb.latitude,
              'longitude', pb.longitude,
              'map_url', pb.map_url,
              'phone', pb.phone,
              'email', pb.email,
              'is_main', pb.is_headquarters
            ))
            FROM platform_branches pb
            WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
              AND COALESCE(pb.status, 'active') = 'active'
          ), '[]'::jsonb) AS platform_branches_list,
          bp.is_verified,
          bp.verified_at,
          bp.is_featured,
          c.name AS category_name,
          c.slug AS category_slug,
          sc.name AS subcategory_name,
          sc.slug AS subcategory_slug,
          COALESCE(rev.avg_rating, 0)::numeric(2,1) AS avg_rating,
          COALESCE(rev.review_count, 0)::int AS review_count
        FROM business_profiles bp
        LEFT JOIN categories c ON c.id = bp.category_id
        LEFT JOIN categories sc ON sc.id = bp.subcategory_id
        LEFT JOIN LATERAL (
          SELECT AVG(rating) AS avg_rating, COUNT(*) AS review_count
          FROM platform_reviews r
          WHERE r.business_id = bp.id AND COALESCE(r.status, 'approved') = 'approved'
        ) rev ON TRUE
        WHERE ${bConditions.join(" AND ")}
        ORDER BY bp.is_featured DESC, rev.avg_rating DESC, bp.id DESC
        LIMIT $${bParams.length + 1} OFFSET $${bParams.length + 2}
      `;

      const bRes = await db.query(bQuery, [...bParams, limit, offset]);
      businesses = bRes.rows.map((r) => {
        const allBranches = normalizeBusinessBranches(r, r.platform_branches_list);
        const matchedBranch = pickBranchForContext(allBranches, {
          countryCode: country && country.toUpperCase() !== "ALL" ? country.toUpperCase() : null,
          city: city || null,
          state: state || null,
          location: locality || null,
        });
        return {
          ...r,
          city: matchedBranch?.city || r.city,
          state: matchedBranch?.state || r.state,
          locality: matchedBranch?.locality || r.locality,
          address: matchedBranch?.address || r.address,
          postal_code: matchedBranch?.postal_code || r.postal_code,
          country_code: matchedBranch?.country_code || r.country_code,
          latitude: matchedBranch?.latitude || r.latitude,
          longitude: matchedBranch?.longitude || r.longitude,
          matched_branch_name: matchedBranch?.name || null,
          branches_count: allBranches.length,
          resultType: "business",
        };
      });
    }
      })(),

      // 2. Search Professionals
      (async () => {
        if (type === "all" || type === "professional") {
      const pConditions: string[] = ["COALESCE(pp.is_active, true) = true"];
      const pParams: any[] = [];

      // Business mode scope: only show professionals associated with this business/institution
      if (scopedBusinessId) {
        if (scopedInstitutionId) {
          pParams.push(scopedBusinessId, scopedInstitutionId);
          pConditions.push(`(pp.business_profile_id = $${pParams.length - 1} OR pp.institution_profile_id = $${pParams.length})`);
        } else {
          pParams.push(scopedBusinessId);
          pConditions.push(`pp.business_profile_id = $${pParams.length}`);
        }
      }

      if (likeQ) {
        pParams.push(likeQ);
        pConditions.push(`(
          pp.name ILIKE $${pParams.length} 
          OR pp.profession_type ILIKE $${pParams.length} 
          OR COALESCE(pp.designation, '') ILIKE $${pParams.length}
          OR COALESCE(pp.about, '') ILIKE $${pParams.length} 
          OR COALESCE(pp.city, '') ILIKE $${pParams.length}
          OR array_to_string(pp.skills, ' ') ILIKE $${pParams.length}
          OR array_to_string(pp.synonyms, ' ') ILIKE $${pParams.length}
        )`);
      }
      if (country && country.toUpperCase() !== "ALL") {
        pParams.push(country.toUpperCase());
        pConditions.push(`(pp.country_code = $${pParams.length} OR ($${pParams.length} = 'IN' AND pp.country_code IS NULL))`);
      }
      if (uniqueCityTokens.length > 0) {
        pParams.push(uniqueCityTokens);
        pConditions.push(`(pp.city ILIKE ANY($${pParams.length}::text[]) OR pp.locality ILIKE ANY($${pParams.length}::text[]) OR pp.address ILIKE ANY($${pParams.length}::text[]) OR pp.state ILIKE ANY($${pParams.length}::text[]))`);
      }
      if (state) {
        pParams.push(`%${state}%`);
        pConditions.push(`pp.state ILIKE $${pParams.length}`);
      }
      if (locality) {
        pParams.push(`%${locality}%`);
        pConditions.push(`pp.locality ILIKE $${pParams.length}`);
      }
      if (postalCode) {
        pParams.push(`%${postalCode}%`);
        pConditions.push(`pp.postal_code ILIKE $${pParams.length}`);
      }
      if (categoryIds.length > 0) {
        pParams.push(categoryIds);
        if (matchingBusinessIds.length > 0) {
          pParams.push(matchingBusinessIds);
          pConditions.push(`(pp.category_id = ANY($${pParams.length - 1}::int[]) OR pp.subcategory_id = ANY($${pParams.length - 1}::int[]) OR pp.business_profile_id = ANY($${pParams.length}::int[]))`);
        } else {
          pConditions.push(`(pp.category_id = ANY($${pParams.length}::int[]) OR pp.subcategory_id = ANY($${pParams.length}::int[]))`);
        }
      } else if (isExplicitSubcatOrVerticalFilter && activeCatFilterSlug !== "professionals" && activeCatFilterSlug !== "professional") {
        pParams.push(activeCatFilterSlug, activeCatWildcard);
        pConditions.push(`(
          TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(pp.profession_type, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')) = $${pParams.length - 1}
          OR COALESCE(pp.profession_type, '') ILIKE $${pParams.length}
          OR COALESCE(pp.designation, '') ILIKE $${pParams.length}
        )`);
      }

      const pQuery = `
        SELECT
          pp.id,
          pp.name,
          pp.slug,
          pp.profession_type,
          pp.phone,
          pp.whatsapp,
          pp.email,
          pp.website,
          pp.city AS raw_city,
          COALESCE(NULLIF(ul_city.name, ''), pp.city) AS city,
          COALESCE(NULLIF(ul_state.name, ''), pp.state) AS state,
          COALESCE(NULLIF(ul_area.name, ''), pp.locality) AS locality,
          COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, ''), pp.address) AS address,
          COALESCE(NULLIF(ul.pincode, ''), pp.postal_code) AS postal_code,
          COALESCE(ul_country.name, COALESCE(pp.country_code, 'IN')) AS country,
          COALESCE(pp.country_code, 'IN') AS country_code,
          pp.about,
          pp.experience_years,
          pp.avatar_url,
          pp.banner_url,
          pp.latitude,
          pp.longitude,
          pp.is_verified,
          pp.verified_at,
          pp.is_featured,
          c.name AS category_name,
          COALESCE(rev.avg_rating, 0)::numeric(2,1) AS avg_rating,
          COALESCE(rev.review_count, 0)::int AS review_count
        FROM professional_profiles pp
        LEFT JOIN user_locations ul ON ul.user_id = pp.user_id
        LEFT JOIN locations ul_country ON ul_country.id = ul.country_id
        LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
        LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
        LEFT JOIN locations ul_area ON ul_area.id = ul.area_id
        LEFT JOIN categories c ON c.id = pp.category_id
        LEFT JOIN LATERAL (
          SELECT AVG(rating) AS avg_rating, COUNT(*) AS review_count
          FROM platform_reviews r
          WHERE r.professional_id = pp.id AND COALESCE(r.status, 'approved') = 'approved'
        ) rev ON TRUE
        WHERE ${pConditions.join(" AND ")}
        ORDER BY pp.is_featured DESC, rev.avg_rating DESC, pp.id DESC
        LIMIT $${pParams.length + 1} OFFSET $${pParams.length + 2}
      `;

      const pRes = await db.query(pQuery, [...pParams, limit, offset]);

      let institutionStaffRows: any[] = [];
      {
        const staffParams: any[] = [];
        let staffScopeSql = "";
        let staffFilterSql = "";

        if (scopedBusinessId || scopedInstitutionId) {
          const instTargetId = scopedInstitutionId || scopedBusinessId;
          const bizTargetId = scopedBusinessId || scopedInstitutionId;
          staffParams.push(instTargetId, bizTargetId);
          staffScopeSql = `AND (im.institution_id = $1 OR im.institution_id = $2 OR up.under_institution_id = $1 OR bp_assoc.id = $2)`;
        }

        if (likeQ) {
          staffParams.push(likeQ);
          staffFilterSql += ` AND (
            u.full_name ILIKE $${staffParams.length}
            OR u.email ILIKE $${staffParams.length}
            OR COALESCE(r.name, '') ILIKE $${staffParams.length}
            OR COALESCE(d.name, '') ILIKE $${staffParams.length}
            OR COALESCE(up.designation, '') ILIKE $${staffParams.length}
            OR COALESCE(ul_city.name, bp_assoc.city, '') ILIKE $${staffParams.length}
            OR COALESCE(ul_area.name, bp_assoc.locality, '') ILIKE $${staffParams.length}
          )`;
        }

        if (country && country.toUpperCase() !== "ALL") {
          const cUpper = country.toUpperCase();
          staffParams.push(cUpper);
          const expectedCountryName =
            cUpper === "IN" ? "India" : cUpper === "US" ? "United States" : cUpper === "ZA" ? "South Africa" : cUpper;
          staffParams.push(`%${expectedCountryName}%`);
          staffFilterSql += ` AND (
            UPPER(COALESCE(bp_assoc.country_code, 'IN')) = $${staffParams.length - 1}
            OR COALESCE(ul_country.name, '') ILIKE $${staffParams.length}
          )`;
        }

        if (uniqueCityTokens.length > 0) {
          staffParams.push(uniqueCityTokens);
          staffFilterSql += ` AND (
            COALESCE(ul_city.name, bp_assoc.city, '') ILIKE ANY($${staffParams.length}::text[])
            OR COALESCE(ul_area.name, bp_assoc.locality, '') ILIKE ANY($${staffParams.length}::text[])
            OR COALESCE(ul.full_address, bp_assoc.address, '') ILIKE ANY($${staffParams.length}::text[])
            OR COALESCE(ul_state.name, bp_assoc.state, '') ILIKE ANY($${staffParams.length}::text[])
          )`;
        }

        if (state) {
          staffParams.push(`%${state}%`);
          staffFilterSql += ` AND COALESCE(ul_state.name, bp_assoc.state, '') ILIKE $${staffParams.length}`;
        }

        if (locality) {
          staffParams.push(`%${locality}%`);
          staffFilterSql += ` AND COALESCE(ul_area.name, bp_assoc.locality, '') ILIKE $${staffParams.length}`;
        }

        if (postalCode) {
          staffParams.push(`%${postalCode}%`);
          staffFilterSql += ` AND COALESCE(ul.pincode, bp_assoc.postal_code, '') ILIKE $${staffParams.length}`;
        }

        if (categoryIds.length > 0) {
          staffParams.push(categoryIds);
          staffFilterSql += ` AND (bp_assoc.category_id = ANY($${staffParams.length}::int[]) OR bp_assoc.subcategory_id = ANY($${staffParams.length}::int[]))`;
          if (isExplicitSubcatOrVerticalFilter && activeCatFilterSlug !== "professionals" && activeCatFilterSlug !== "professional" && activeCatFilterSlug !== "all-professionals") {
            staffParams.push(activeCatWildcard);
            staffFilterSql += ` AND (
              COALESCE(r.name, '') ILIKE $${staffParams.length}
              OR COALESCE(d.name, '') ILIKE $${staffParams.length}
              OR COALESCE(up.designation, '') ILIKE $${staffParams.length}
              OR EXISTS (SELECT 1 FROM categories cx WHERE cx.id = bp_assoc.subcategory_id AND cx.slug = $${staffParams.length - 1}::text)
            )`;
          }
        } else if (isExplicitSubcatOrVerticalFilter && activeCatFilterSlug !== "professionals" && activeCatFilterSlug !== "professional") {
          staffParams.push(activeCatFilterSlug, activeCatWildcard);
          staffFilterSql += ` AND (
            TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(r.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')) = $${staffParams.length - 1}
            OR COALESCE(r.name, '') ILIKE $${staffParams.length}
            OR COALESCE(d.name, '') ILIKE $${staffParams.length}
            OR COALESCE(up.designation, '') ILIKE $${staffParams.length}
          )`;
        }

        const staffQuery = `
          SELECT DISTINCT ON (u.id)
            u.id,
            u.id AS user_id,
            up.professional_slug,
            COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) AS name,
            COALESCE(d.name, up.designation, r.name, 'Business Owner') AS profession_type,
            COALESCE(d.name, up.designation, r.name, 'Business Owner') AS designation,
            u.phone,
            u.phone AS whatsapp,
            u.email,
            '' AS website,
            COALESCE(NULLIF(ul_city.name, ''), bp_assoc.city, '') AS city,
            COALESCE(NULLIF(ul_state.name, ''), bp_assoc.state, '') AS state,
            COALESCE(NULLIF(ul_area.name, ''), bp_assoc.locality, '') AS locality,
            COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, ''), bp_assoc.address, '') AS address,
            COALESCE(NULLIF(ul.pincode, ''), bp_assoc.postal_code, '') AS postal_code,
            COALESCE(NULLIF(ul_country.name, ''), COALESCE(bp_assoc.country_code, 'IN')) AS country,
            COALESCE(bp_assoc.country_code, 'IN') AS country_code,
            COALESCE(up.bio, up.about, '') AS about,
            COALESCE(up.experience_years, 0) AS experience_years,
            COALESCE(up.avatar_url, u.avatar_url) AS avatar_url,
            bp_assoc.banner_url AS banner_url,
            ul.latitude,
            ul.longitude,
            u.is_verified,
            u.verified_at,
            false AS is_featured,
            COALESCE(bc.name, r.name, 'Professionals') AS category_name,
            bsc.name AS subcategory_name,
            0::numeric(2,1) AS avg_rating,
            0::int AS review_count
          FROM users u
          LEFT JOIN institution_memberships im
            ON im.user_id = u.id
           AND im.is_active = TRUE
           AND COALESCE(im.is_deleted, FALSE) = FALSE
          LEFT JOIN roles r ON r.id = im.role_id
          LEFT JOIN user_profiles up ON up.user_id = u.id
          LEFT JOIN designations d ON d.id = up.designation_id
          LEFT JOIN user_locations ul ON ul.user_id = u.id
          LEFT JOIN locations ul_country ON ul_country.id = ul.country_id
          LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
          LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
          LEFT JOIN locations ul_area ON ul_area.id = ul.area_id
          JOIN business_profiles bp_assoc
            ON COALESCE(bp_assoc.is_active, TRUE) = TRUE
           AND (
             bp_assoc.user_id = u.id
             OR (im.institution_id IS NOT NULL AND bp_assoc.institution_profile_id = im.institution_id)
             OR (up.under_institution_id IS NOT NULL AND (bp_assoc.institution_profile_id = up.under_institution_id OR bp_assoc.id = up.under_institution_id))
           )
          LEFT JOIN categories bc ON bc.id = bp_assoc.category_id
          LEFT JOIN categories bsc ON bsc.id = bp_assoc.subcategory_id
          WHERE COALESCE(u.is_deleted, FALSE) = FALSE
            AND COALESCE(u.is_active, TRUE) = TRUE
            AND COALESCE(r.code, '') NOT IN ('student', 'guardian', 'parent', 'customer', 'client')
            AND NOT EXISTS (
              SELECT 1 FROM professional_profiles pp2
              WHERE pp2.user_id = u.id AND COALESCE(pp2.is_active, TRUE) = TRUE
            )
            ${staffScopeSql}
            ${staffFilterSql}
          ORDER BY u.id DESC, CASE WHEN r.code = 'institution_admin' THEN 0 ELSE 1 END
          LIMIT $${staffParams.length + 1} OFFSET $${staffParams.length + 2}
        `;
        try {
          const sRes = await db.query(staffQuery, [...staffParams, limit, offset]);
          institutionStaffRows = sRes.rows.map((row: any) => ({
            ...row,
            slug: row.professional_slug || buildStaffProfessionalSlug(row.name, row.user_id || row.id),
          }));
        } catch (sErr) {
          console.error("Error querying institution staff in discovery:", sErr);
        }
      }

      const combined = [...pRes.rows, ...institutionStaffRows];
      const seenKeys = new Set<string>();
      const dedupedProfessionals: any[] = [];
      for (const p of combined) {
        const key = `${p.slug || p.id}-${String(p.name || "").trim().toLowerCase()}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          dedupedProfessionals.push({ ...p, resultType: "professional" });
        }
      }
      professionals = dedupedProfessionals;
    }
      })(),

      // 3. Search Products
      (async () => {
        if (type === "all" || type === "product") {
      const prodConditions: string[] = ["COALESCE(mp.is_active, true) = true"];
      const prodParams: any[] = [];

      // Business mode scope: only show products added by / assigned to this business
      if (scopedBusinessId) {
        if (scopedInstitutionId) {
          prodParams.push(scopedBusinessId, scopedInstitutionId);
          prodConditions.push(`(
            mp.business_profile_id = $${prodParams.length - 1}
            OR mp.institution_id = $${prodParams.length}
            OR mp.id IN (
              SELECT bprod.master_product_id FROM business_products bprod
              WHERE (bprod.business_profile_id = $${prodParams.length - 1} OR bprod.business_id = $${prodParams.length - 1})
                AND COALESCE(bprod.is_available, true) = true
            )
          )`);
        } else {
          prodParams.push(scopedBusinessId);
          prodConditions.push(`(
            mp.business_profile_id = $${prodParams.length}
            OR mp.id IN (
              SELECT bprod.master_product_id FROM business_products bprod
              WHERE (bprod.business_profile_id = $${prodParams.length} OR bprod.business_id = $${prodParams.length})
                AND COALESCE(bprod.is_available, true) = true
            )
          )`);
        }
      }

      if (likeQ) {
        prodParams.push(likeQ);
        prodConditions.push(`(
          mp.name ILIKE $${prodParams.length} 
          OR COALESCE(mp.description, '') ILIKE $${prodParams.length} 
          OR COALESCE(mp.brand, '') ILIKE $${prodParams.length}
          OR COALESCE(mp.model, '') ILIKE $${prodParams.length}
          OR array_to_string(mp.synonyms, ' ') ILIKE $${prodParams.length}
        )`);
      }
      if (country && country.toUpperCase() !== "ALL") {
        prodParams.push(country.toUpperCase());
        prodConditions.push(`(
          $${prodParams.length} = ANY(COALESCE(mp.countries, '{"IN", "US"}'))
          OR mp.business_profile_id IN (
            SELECT bp.id FROM business_profiles bp
            WHERE bp.country_code = $${prodParams.length} OR ($${prodParams.length} = 'IN' AND bp.country_code IS NULL)
          )
          OR mp.id IN (
            SELECT bprod.master_product_id FROM business_products bprod
            JOIN business_profiles bp ON (bp.id = bprod.business_profile_id OR bp.id = bprod.business_id)
            WHERE bp.country_code = $${prodParams.length} OR ($${prodParams.length} = 'IN' AND bp.country_code IS NULL)
          )
        )`);
      }
      if (categoryIds.length > 0) {
        prodParams.push(categoryIds);
        if (matchingBusinessIds.length > 0) {
          prodParams.push(matchingBusinessIds);
          prodConditions.push(`(mp.category_id = ANY($${prodParams.length - 1}::int[]) OR mp.subcategory_id = ANY($${prodParams.length - 1}::int[]) OR mp.business_profile_id = ANY($${prodParams.length}::int[]))`);
        } else {
          prodConditions.push(`(mp.category_id = ANY($${prodParams.length}::int[]) OR mp.subcategory_id = ANY($${prodParams.length}::int[]))`);
        }
      }

      if (uniqueCityTokens.length > 0) {
        prodParams.push(uniqueCityTokens);
        prodConditions.push(`(
          mp.id IN (
            SELECT bprod.master_product_id FROM business_products bprod
            JOIN business_profiles bp ON (bp.id = bprod.business_profile_id OR bp.id = bprod.business_id)
            WHERE (bp.city ILIKE ANY($${prodParams.length}::text[]) OR bp.locality ILIKE ANY($${prodParams.length}::text[]) OR bp.address ILIKE ANY($${prodParams.length}::text[]) OR bp.state ILIKE ANY($${prodParams.length}::text[]))
              AND COALESCE(bprod.is_available, true) = true
          )
          OR mp.business_profile_id IN (
            SELECT bp2.id FROM business_profiles bp2
            WHERE (bp2.city ILIKE ANY($${prodParams.length}::text[]) OR bp2.locality ILIKE ANY($${prodParams.length}::text[]) OR bp2.address ILIKE ANY($${prodParams.length}::text[]) OR bp2.state ILIKE ANY($${prodParams.length}::text[]))
          )
        )`);
      }

      const sellerCityFilter =
        uniqueCityTokens.length > 0
          ? (() => {
              prodParams.push(uniqueCityTokens);
              return `AND (bp.city ILIKE ANY($${prodParams.length}::text[]) OR bp.locality ILIKE ANY($${prodParams.length}::text[]) OR bp.address ILIKE ANY($${prodParams.length}::text[]) OR bp.state ILIKE ANY($${prodParams.length}::text[]))`;
            })()
          : "";

      const sellerScopeClause = scopedBusinessId
        ? `AND (bp.id = ${scopedBusinessId})`
        : "";

      const prodQuery = `
        SELECT
          COALESCE(bprod.id, mp.id) AS id,
          mp.id AS master_product_id,
          COALESCE(NULLIF(bprod.custom_name, ''), mp.name) AS name,
          COALESCE(bprod.inherited_slug, mp.slug) AS slug,
          mp.slug AS master_slug,
          bprod.inheritance_code,
          COALESCE(NULLIF(bprod.custom_description, ''), mp.description) AS description,
          NULL AS sku,
          mp.brand,
          mp.model,
          COALESCE(NULLIF(bprod.custom_image_url, ''), mp.default_image_url) AS default_image_url,
          COALESCE(bprod.price, mp.suggested_price, mp.suggested_price_inr, 0) AS price,
          COALESCE(bprod.price, mp.suggested_price, mp.suggested_price_inr, 0) AS sale_price,
          COALESCE(mp.suggested_price, mp.suggested_price_inr, 0) AS suggested_price_inr,
          0::numeric AS suggested_price_usd,
          mp.regular_price,
          COALESCE(bprod.unit, mp.unit) AS unit,
          COALESCE(bprod.inventory_count, mp.stock_quantity) AS stock_quantity,
          mp.is_active,
          c.name AS category_name,
          bp.id AS business_id,
          bp.name AS business_name,
          bp.slug AS business_slug,
          bp.city AS city,
          bp.locality AS locality,
          bp.state AS state,
          bp.latitude AS latitude,
          bp.longitude AS longitude,
          bp.phone AS business_phone,
          CASE WHEN bp.id IS NOT NULL THEN
            json_build_object(
              'business_id', bp.id,
              'business_name', bp.name,
              'business_slug', bp.slug,
              'price', COALESCE(bprod.price, mp.suggested_price, mp.suggested_price_inr, 0),
              'currency', COALESCE(bprod.currency, 'INR'),
              'in_stock', COALESCE(bprod.in_stock, true),
              'city', bp.city,
              'locality', bp.locality,
              'state', bp.state,
              'phone', bp.phone,
              'latitude', bp.latitude,
              'longitude', bp.longitude
            )
          ELSE NULL END AS seller_info
        FROM master_products mp
        LEFT JOIN categories c ON c.id = mp.category_id
        LEFT JOIN business_products bprod
          ON bprod.master_product_id = mp.id
          AND COALESCE(bprod.is_available, true) = true
          ${scopedBusinessId ? `AND (bprod.business_profile_id = ${scopedBusinessId} OR bprod.business_id = ${scopedBusinessId})` : ""}
        LEFT JOIN business_profiles bp
          ON bp.id = COALESCE(bprod.business_profile_id, bprod.business_id, mp.business_profile_id)
        WHERE ${prodConditions.join(" AND ")}
          AND (bp.id IS NULL OR (TRUE ${sellerScopeClause} ${sellerCityFilter}))
        ORDER BY bprod.sequence_no ASC NULLS LAST, mp.id DESC, bprod.id ASC
        LIMIT $${prodParams.length + 1} OFFSET $${prodParams.length + 2}
      `;

      const prodRes = await db.query(prodQuery, [...prodParams, limit, offset]);
      products = prodRes.rows.map((r) => ({ ...r, resultType: "product" }));
    }
      })(),

      // 4. Search Services
      (async () => {
        if (type === "all" || type === "service" || type === "financial" || type === "finance") {
      const sConditions: string[] = ["COALESCE(ms.is_active, true) = true"];
      const sParams: any[] = [];

      if ((type === "financial" || type === "finance") && categoryIds.length === 0) {
        sConditions.push(`(
          ms.category_id IN (
            SELECT c.id FROM categories c 
            LEFT JOIN business_categories bc ON bc.id = c.business_category_id
            WHERE bc.slug IN ('financial-services', 'professional-and-financial-services') 
               OR c.slug ILIKE '%financ%' 
               OR c.name ILIKE '%financ%'
               OR c.slug ILIKE '%tax%'
               OR c.slug ILIKE '%account%'
               OR c.slug ILIKE '%bank%'
               OR c.slug ILIKE '%loan%'
               OR c.slug ILIKE '%invest%'
               OR c.slug ILIKE '%insurance%'
               OR c.slug ILIKE '%audit%'
          )
          OR ms.name ILIKE '%financ%'
          OR ms.name ILIKE '%tax%'
          OR ms.name ILIKE '%account%'
          OR ms.name ILIKE '%loan%'
          OR ms.name ILIKE '%audit%'
          OR ms.name ILIKE '%insurance%'
          OR ms.name ILIKE '%invest%'
          OR ms.description ILIKE '%finance%'
        )`);
      }

      // Business mode scope: only show services added by / assigned to this business
      if (scopedBusinessId) {
        if (scopedInstitutionId) {
          sParams.push(scopedBusinessId, scopedInstitutionId);
          sConditions.push(`(
            ms.business_profile_id = $${sParams.length - 1}
            OR ms.institution_id = $${sParams.length}
            OR ms.id IN (
              SELECT bserv.master_service_id FROM business_services bserv
              WHERE (bserv.business_id = $${sParams.length - 1} OR bserv.business_id = $${sParams.length})
                AND COALESCE(bserv.is_active, true) = true
            )
            OR ms.id IN (
              SELECT ps.master_service_id FROM professional_services ps
              JOIN professional_profiles pp ON pp.id = ps.professional_id
              WHERE (pp.business_profile_id = $${sParams.length - 1} OR pp.institution_profile_id = $${sParams.length})
                AND COALESCE(ps.is_active, true) = true
            )
          )`);
        } else {
          sParams.push(scopedBusinessId);
          sConditions.push(`(
            ms.business_profile_id = $${sParams.length}
            OR ms.id IN (
              SELECT bserv.master_service_id FROM business_services bserv
              WHERE bserv.business_id = $${sParams.length}
                AND COALESCE(bserv.is_active, true) = true
            )
            OR ms.id IN (
              SELECT ps.master_service_id FROM professional_services ps
              JOIN professional_profiles pp ON pp.id = ps.professional_id
              WHERE pp.business_profile_id = $${sParams.length}
                AND COALESCE(ps.is_active, true) = true
            )
          )`);
        }
      }

      if (likeQ) {
        sParams.push(likeQ);
        sConditions.push(`(
          ms.name ILIKE $${sParams.length} 
          OR COALESCE(ms.description, '') ILIKE $${sParams.length} 
          OR array_to_string(ms.synonyms, ' ') ILIKE $${sParams.length}
          OR COALESCE(ms.pricing_model, '') ILIKE $${sParams.length}
        )`);
      }
      if (country && country.toUpperCase() !== "ALL") {
        sParams.push(country.toUpperCase());
        sConditions.push(`(
          $${sParams.length} = ANY(COALESCE(ms.countries, '{"IN", "US"}'))
          OR ms.business_profile_id IN (
            SELECT bp.id FROM business_profiles bp
            WHERE bp.country_code = $${sParams.length} OR ($${sParams.length} = 'IN' AND bp.country_code IS NULL)
          )
          OR ms.id IN (
            SELECT bserv.master_service_id FROM business_services bserv
            JOIN business_profiles bp ON bp.id = bserv.business_id
            WHERE bp.country_code = $${sParams.length} OR ($${sParams.length} = 'IN' AND bp.country_code IS NULL)
          )
          OR ms.id IN (
            SELECT ps.master_service_id FROM professional_services ps
            JOIN professional_profiles pp ON pp.id = ps.professional_id
            WHERE pp.country_code = $${sParams.length} OR ($${sParams.length} = 'IN' AND pp.country_code IS NULL)
          )
        )`);
      }
      if (categoryIds.length > 0) {
        sParams.push(categoryIds);
        if (matchingBusinessIds.length > 0) {
          sParams.push(matchingBusinessIds);
          sConditions.push(`(ms.category_id = ANY($${sParams.length - 1}::int[]) OR ms.subcategory_id = ANY($${sParams.length - 1}::int[]) OR ms.business_profile_id = ANY($${sParams.length}::int[]))`);
        } else {
          sConditions.push(`(ms.category_id = ANY($${sParams.length}::int[]) OR ms.subcategory_id = ANY($${sParams.length}::int[]))`);
        }
      }

      if (uniqueCityTokens.length > 0) {
        sParams.push(uniqueCityTokens);
        sConditions.push(`(
          ms.id IN (
            SELECT bserv.master_service_id FROM business_services bserv
            JOIN business_profiles bp ON bp.id = bserv.business_id
            WHERE (bp.city ILIKE ANY($${sParams.length}::text[]) OR bp.locality ILIKE ANY($${sParams.length}::text[]) OR bp.address ILIKE ANY($${sParams.length}::text[]) OR bp.state ILIKE ANY($${sParams.length}::text[]))
              AND COALESCE(bserv.is_active, true) = true
          )
          OR ms.id IN (
            SELECT ps.master_service_id FROM professional_services ps
            JOIN professional_profiles pp ON pp.id = ps.professional_id
            WHERE (pp.city ILIKE ANY($${sParams.length}::text[]) OR pp.locality ILIKE ANY($${sParams.length}::text[]) OR pp.address ILIKE ANY($${sParams.length}::text[]) OR pp.state ILIKE ANY($${sParams.length}::text[]))
              AND COALESCE(ps.is_active, true) = true
          )
          OR ms.business_profile_id IN (
            SELECT bp2.id FROM business_profiles bp2
            WHERE (bp2.city ILIKE ANY($${sParams.length}::text[]) OR bp2.locality ILIKE ANY($${sParams.length}::text[]) OR bp2.address ILIKE ANY($${sParams.length}::text[]) OR bp2.state ILIKE ANY($${sParams.length}::text[]))
          )
        )`);
      }

      const srvCityFilter =
        uniqueCityTokens.length > 0
          ? (() => {
              sParams.push(uniqueCityTokens);
              return `AND (bp.city ILIKE ANY($${sParams.length}::text[]) OR bp.locality ILIKE ANY($${sParams.length}::text[]) OR bp.address ILIKE ANY($${sParams.length}::text[]) OR bp.state ILIKE ANY($${sParams.length}::text[]))`;
            })()
          : "";

      const srvBizScopeClause = scopedBusinessId
        ? `AND (bp.id = ${scopedBusinessId})`
        : "";

      const providerScopeClause = scopedBusinessId
        ? `AND (pp.business_profile_id = ${scopedBusinessId} ${scopedInstitutionId ? `OR pp.institution_profile_id = ${scopedInstitutionId}` : ""})`
        : "";

      const sQuery = `
        SELECT
          COALESCE(bserv.id, ms.id) AS id,
          ms.id AS master_service_id,
          COALESCE(NULLIF(bserv.custom_title, ''), ms.name) AS name,
          COALESCE(bserv.inherited_slug, ms.slug) AS slug,
          ms.slug AS master_slug,
          bserv.inheritance_code,
          COALESCE(NULLIF(bserv.custom_description, ''), ms.description) AS description,
          COALESCE(ms.estimated_duration, 'Flexible') AS estimated_duration,
          NULL::int AS duration_minutes,
          COALESCE(bserv.pricing_model, ms.pricing_model) AS pricing_model,
          COALESCE(NULLIF(bserv.custom_image_url, ''), ms.default_image_url) AS default_image_url,
          COALESCE(bserv.price, ms.suggested_price, ms.suggested_price_inr, 0) AS price,
          COALESCE(bserv.price, ms.suggested_price, ms.suggested_price_inr, 0) AS suggested_price_inr,
          0::numeric AS suggested_price_usd,
          ms.is_active,
          c.name AS category_name,
          subc.name AS subcategory_name,
          bp.id AS business_id,
          bp.name AS business_name,
          bp.slug AS business_slug,
          bp.city AS city,
          bp.locality AS locality,
          bp.latitude AS latitude,
          bp.longitude AS longitude,
          CASE
            WHEN bp.id IS NOT NULL THEN json_build_object(
              'business_id', bp.id,
              'provider_name', bp.name,
              'business_name', bp.name,
              'business_slug', bp.slug,
              'price', COALESCE(bserv.price, ms.suggested_price, ms.suggested_price_inr, 0),
              'pricing_model', COALESCE(bserv.pricing_model, ms.pricing_model),
              'currency', COALESCE(bserv.currency, 'INR'),
              'city', bp.city,
              'locality', bp.locality,
              'phone', bp.phone,
              'latitude', bp.latitude,
              'longitude', bp.longitude
            )
            ELSE (
              SELECT json_build_object(
                'provider_name', pp.name,
                'price', ps.price,
                'pricing_model', ps.pricing_model,
                'currency', ps.currency,
                'city', pp.city,
                'phone', pp.phone
              )
              FROM professional_services ps
              JOIN professional_profiles pp ON pp.id = ps.professional_id
              WHERE ps.master_service_id = ms.id AND COALESCE(ps.is_active, true) = true
              ${providerScopeClause}
              ${city && city.toLowerCase() !== "all locations" && city.toLowerCase() !== "all" ? `AND pp.city ILIKE '%${city.replace(/'/g, "''")}%'` : ""}
              LIMIT 1
            )
          END AS provider_info
        FROM master_services ms
        LEFT JOIN categories c ON c.id = ms.category_id
        LEFT JOIN categories subc ON subc.id = ms.subcategory_id
        LEFT JOIN business_services bserv
          ON bserv.master_service_id = ms.id
          AND COALESCE(bserv.is_active, true) = true
          ${scopedBusinessId ? `AND bserv.business_id = ${scopedBusinessId}` : ""}
        LEFT JOIN business_profiles bp
          ON bp.id = COALESCE(bserv.business_id, ms.business_profile_id)
        WHERE ${sConditions.join(" AND ")}
          AND (bp.id IS NULL OR (TRUE ${srvBizScopeClause} ${srvCityFilter}))
        ORDER BY bserv.sequence_no ASC NULLS LAST, ms.id DESC, bserv.id ASC
        LIMIT $${sParams.length + 1} OFFSET $${sParams.length + 2}
      `;

      const sRes = await db.query(sQuery, [...sParams, limit, offset]);
      services = sRes.rows.map((r) => ({ ...r, resultType: "service" }));
    }
      })(),

      // 5. Search Courses
      (async () => {
        if (type === "all" || type === "course" || type === "courses") {
      if (scopedBusinessId) {
        // Business mode scope: only show courses offered by this business / institution
        if (scopedInstitutionId) {
          try {
            const cParams: any[] = [scopedInstitutionId];
            let cWhere = "iprog.institution_id = $1 AND COALESCE(iprog.is_active, true) = true AND COALESCE(iprog.is_deleted, false) = false";
            if (likeQ) {
              cParams.push(likeQ);
              cWhere += ` AND (iprog.title ILIKE $${cParams.length} OR COALESCE(iprog.about, '') ILIKE $${cParams.length})`;
            }
            if (isExplicitSubcatOrVerticalFilter && activeCatFilterSlug !== "courses") {
              cParams.push(activeCatFilterSlug, activeCatWildcard);
              cWhere += ` AND (
                TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(pt.name, 'Program'), '&', 'and')), '[^a-z0-9]+', '-', 'g')) = $${cParams.length - 1}
                OR COALESCE(pt.name, 'Program') ILIKE $${cParams.length}
              )`;
            }

            const cQuery = `
              SELECT
                iprog.id,
                iprog.title AS name,
                iprog.slug,
                NULL AS code,
                iprog.about AS description,
                iprog.duration_value,
                iprog.duration_unit,
                NULL AS thumbnail_url,
                NULL AS icon_url,
                COALESCE(u.name, b.name, 'Institution') AS university_name,
                'institution' AS authority_type,
                COALESCE(pt.name, 'Program') AS category_name,
                COALESCE(iprog.seats_available, 60) AS seats_available
              FROM institution_programs iprog
              LEFT JOIN program_types pt ON pt.id = iprog.program_type_id
              LEFT JOIN universities u ON u.id = iprog.university_id
              LEFT JOIN boards b ON b.id = iprog.board_id
              WHERE ${cWhere}
              ORDER BY iprog.id DESC
              LIMIT $${cParams.length + 1} OFFSET $${cParams.length + 2}
            `;
            const cRes = await db.query(cQuery, [...cParams, limit, offset]);
            courses = cRes.rows.map((r) => ({ ...r, resultType: "course" }));
          } catch (cErr) {
            console.warn("Could not query institution courses:", cErr);
            courses = [];
          }
        } else {
          courses = [];
        }
      } else {
        // Platform Admin / Global discovery
        const cConditions: string[] = ["COALESCE(mc.is_active, true) = true", "COALESCE(mc.is_deleted, false) = false"];
        const cParams: any[] = [];

        if (likeQ) {
          cParams.push(likeQ);
          cConditions.push(`(
            mc.name ILIKE $${cParams.length}
            OR COALESCE(mc.description, '') ILIKE $${cParams.length}
            OR COALESCE(mc.code, '') ILIKE $${cParams.length}
            OR COALESCE(mc.university_name, '') ILIKE $${cParams.length}
          )`);
        }

        if (categoryIds.length > 0) {
          cParams.push(categoryIds);
          cConditions.push(`(mc.category_id = ANY($${cParams.length}::int[]) OR mc.category_id IN (SELECT id FROM categories WHERE parent_id = ANY($${cParams.length}::int[])))`);
        }

        const cQuery = `
          SELECT
            mc.id,
            mc.name,
            mc.slug,
            mc.code,
            mc.description,
            mc.duration_value,
            mc.duration_unit,
            mc.thumbnail_url,
            mc.icon_url,
            mc.university_name,
            mc.authority_type,
            c.name AS category_name,
            COALESCE(mc.seats_available, 60) AS seats_available
          FROM master_courses mc
          LEFT JOIN categories c ON c.id = mc.category_id
          WHERE ${cConditions.join(" AND ")}
          ORDER BY mc.id DESC
          LIMIT $${cParams.length + 1} OFFSET $${cParams.length + 2}
        `;

        let masterCoursesRows: any[] = [];
        try {
          const cRes = await db.query(cQuery, [...cParams, limit, offset]);
          masterCoursesRows = cRes.rows.map((r) => ({ ...r, resultType: "course" }));
        } catch (mcErr) {
          console.warn("Could not query master_courses:", mcErr);
        }

        let instCoursesRows: any[] = [];
        try {
          const ipConditions: string[] = [
            "COALESCE(iprog.is_active, true) = true",
            "COALESCE(iprog.is_deleted, false) = false",
          ];
          const ipParams: any[] = [];

          if (likeQ) {
            ipParams.push(likeQ);
            ipConditions.push(`(
              iprog.title ILIKE $${ipParams.length}
              OR COALESCE(iprog.about, '') ILIKE $${ipParams.length}
            )`);
          }

          if (uniqueCityTokens.length > 0) {
            ipParams.push(uniqueCityTokens);
            ipConditions.push(`(
              loc.city ILIKE ANY($${ipParams.length}::text[])
              OR ip.city ILIKE ANY($${ipParams.length}::text[])
              OR ip.address ILIKE ANY($${ipParams.length}::text[])
              OR loc.address ILIKE ANY($${ipParams.length}::text[])
            )`);
          }

          if (categoryIds.length > 0) {
            ipParams.push(categoryIds);
            ipConditions.push(`(
              iprog.institution_id IN (
                SELECT COALESCE(institution_profile_id, id)
                FROM business_profiles
                WHERE category_id = ANY($${ipParams.length}::int[])
                   OR subcategory_id = ANY($${ipParams.length}::int[])
              )
              OR EXISTS (
                SELECT 1 FROM categories c
                WHERE c.id = ANY($${ipParams.length}::int[])
                  AND (
                    iprog.title ILIKE '%' || c.name || '%'
                    OR COALESCE(iprog.about, '') ILIKE '%' || c.name || '%'
                  )
              )
            )`);
          }

          const ipQuery = `
            SELECT
              iprog.id,
              iprog.title AS name,
              iprog.slug,
              NULL AS code,
              iprog.about AS description,
              iprog.duration_value,
              iprog.duration_unit,
              NULL AS thumbnail_url,
              NULL AS icon_url,
              COALESCE(u.name, b.name, ip.name, 'Institution') AS university_name,
              'institution' AS authority_type,
              COALESCE(pt.name, 'Academic & Competitive Program') AS category_name,
              COALESCE(iprog.seats_available, 60) AS seats_available,
              iprog.institution_id,
              ip.phone,
              ip.email,
              ip.phone AS whatsapp
            FROM institution_programs iprog
            LEFT JOIN program_types pt ON pt.id = iprog.program_type_id
            LEFT JOIN universities u ON u.id = iprog.university_id
            LEFT JOIN boards b ON b.id = iprog.board_id
            LEFT JOIN institution_profiles ip ON ip.id = iprog.institution_id
            LEFT JOIN locations loc ON loc.id = ip.location_id
            WHERE ${ipConditions.join(" AND ")}
            ORDER BY iprog.id DESC
            LIMIT $${ipParams.length + 1} OFFSET $${ipParams.length + 2}
          `;
          const ipRes = await db.query(ipQuery, [...ipParams, limit, offset]);
          instCoursesRows = ipRes.rows.map((r) => ({ ...r, resultType: "course" }));
        } catch (ipErr) {
          console.warn("Could not query institution_programs in discovery:", ipErr);
        }

        let bizCoursesRows: any[] = [];
        try {
          const bcConditions: string[] = ["COALESCE(bc.is_active, true) = true"];
          const bcParams: any[] = [];
          if (likeQ) {
            bcParams.push(likeQ);
            bcConditions.push(`(
              bc.course_name ILIKE $${bcParams.length}
              OR COALESCE(bc.stream, '') ILIKE $${bcParams.length}
              OR COALESCE(bc.description, '') ILIKE $${bcParams.length}
            )`);
          }
          if (uniqueCityTokens.length > 0) {
            bcParams.push(uniqueCityTokens);
            bcConditions.push(`(
              bp.city ILIKE ANY($${bcParams.length}::text[])
              OR bp.address ILIKE ANY($${bcParams.length}::text[])
            )`);
          }
          const bcRes = await db.query(`
            SELECT
              bc.id,
              bc.course_name AS name,
              NULL AS slug,
              NULL AS code,
              bc.description,
              bc.duration AS duration_value,
              NULL AS duration_unit,
              NULL AS thumbnail_url,
              NULL AS icon_url,
              COALESCE(bp.name, ip.name, 'Institution') AS university_name,
              'institution' AS authority_type,
              COALESCE(bc.stream, 'Academic & Competitive Program') AS category_name,
              COALESCE(bc.seats_available, 60) AS seats_available,
              bc.institution_id,
              bp.id AS business_id,
              bp.slug AS business_slug,
              COALESCE(bp.phone, ip.phone) AS phone,
              bp.whatsapp,
              COALESCE(bp.email, ip.email) AS email
            FROM business_courses bc
            LEFT JOIN institution_profiles ip ON ip.id = bc.institution_id
            LEFT JOIN business_profiles bp ON bp.institution_profile_id = bc.institution_id
            WHERE ${bcConditions.join(" AND ")}
            ORDER BY bc.id DESC
            LIMIT $${bcParams.length + 1} OFFSET $${bcParams.length + 2}
          `, [...bcParams, limit, offset]);
          bizCoursesRows = bcRes.rows.map((r) => ({ ...r, resultType: "course" }));
        } catch (bcErr) {
          console.warn("Could not query business_courses in discovery:", bcErr);
        }

        courses = [...masterCoursesRows, ...instCoursesRows, ...bizCoursesRows];
      }
    }
      })(),

      // 6. Search Jobs
      (async () => {
        if (type === "all" || type === "job" || type === "jobs") {
      if (scopedBusinessId) {
        // Business mode scope: only show jobs posted by this business / institution
        if (scopedInstitutionId) {
          try {
            const jParams: any[] = [scopedInstitutionId];
            let jWhere = "sjp.institution_id = $1 AND LOWER(COALESCE(sjp.status, 'active')) IN ('active', 'open')";
            if (likeQ) {
              jParams.push(likeQ);
              jWhere += ` AND (sjp.title ILIKE $${jParams.length} OR COALESCE(sjp.description, '') ILIKE $${jParams.length})`;
            }
            if (isExplicitSubcatOrVerticalFilter && activeCatFilterSlug !== "jobs" && activeCatFilterSlug !== "job") {
              jParams.push(activeCatFilterSlug, activeCatWildcard);
              jWhere += ` AND (
                TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(NULLIF(TRIM(sjp.department), ''), NULLIF(TRIM(sjp.employment_type), ''), 'General'), '&', 'and')), '[^a-z0-9]+', '-', 'g')) = $${jParams.length - 1}
                OR COALESCE(sjp.department, '') ILIKE $${jParams.length}
                OR COALESCE(sjp.employment_type, '') ILIKE $${jParams.length}
              )`;
            }

            const jQuery = `
              SELECT
                sjp.id,
                sjp.title AS name,
                sjp.title,
                sjp.slug,
                sjp.department,
                sjp.employment_type,
                sjp.experience_level,
                sjp.work_mode,
                sjp.location,
                sjp.salary_range,
                sjp.openings_count,
                sjp.description,
                sjp.status,
                sjp.created_at,
                ip.name AS company_name,
                ip.logo_url AS company_logo
              FROM staff_job_postings sjp
              LEFT JOIN institution_profiles ip ON ip.id = sjp.institution_id
              WHERE ${jWhere}
              ORDER BY sjp.id DESC
              LIMIT $${jParams.length + 1} OFFSET $${jParams.length + 2}
            `;
            const jRes = await db.query(jQuery, [...jParams, limit, offset]);
            jobs = jRes.rows.map((r) => ({ ...r, resultType: "job" }));
          } catch (jErr) {
            console.warn("Could not query institution jobs:", jErr);
            jobs = [];
          }
        } else {
          jobs = [];
        }
      } else {
        // Platform Admin / Global discovery
        let masterJobsRows: any[] = [];
        try {
          const mjConditions: string[] = ["COALESCE(mj.is_active, true) = true", "COALESCE(mj.is_deleted, false) = false"];
          const mjParams: any[] = [];
          if (likeQ) {
            mjParams.push(likeQ);
            mjConditions.push(`(
              mj.title ILIKE $${mjParams.length}
              OR COALESCE(mj.department, '') ILIKE $${mjParams.length}
              OR COALESCE(mj.role_title, '') ILIKE $${mjParams.length}
              OR COALESCE(mj.location, '') ILIKE $${mjParams.length}
              OR COALESCE(mj.description, '') ILIKE $${mjParams.length}
            )`);
          }
          if (country && country.toUpperCase() !== "ALL") {
            const cUpper = country.toUpperCase();
            const cName = COUNTRY_NAMES[cUpper] || (cUpper === "ZA" ? "South Africa" : cUpper === "IN" ? "India" : "");
            if (cUpper === "IN") {
              mjConditions.push(`(
                mj.location ILIKE '%India%'
                OR mj.location ILIKE '%Varanasi%'
                OR mj.location ILIKE '%Delhi%'
                OR mj.location ILIKE '%Bangalore%'
                OR mj.location ILIKE '%Kota%'
                OR mj.location ILIKE '%Remote%'
              )`);
            } else if (cUpper === "ZA") {
              mjConditions.push(`(
                mj.location ILIKE '%South Africa%'
                OR mj.location ILIKE '%ZA%'
                OR mj.location ILIKE '%Cape Town%'
                OR mj.location ILIKE '%Johannesburg%'
                OR mj.location ILIKE '%Sandton%'
              )`);
            } else if (cName) {
              mjParams.push(`%${cName}%`);
              mjConditions.push(`mj.location ILIKE $${mjParams.length}`);
            }
          }
          if (uniqueCityTokens.length > 0) {
            mjParams.push(uniqueCityTokens);
            mjConditions.push(`mj.location ILIKE ANY($${mjParams.length}::text[])`);
          } else if (city && city.toLowerCase() !== "all locations" && city.toLowerCase() !== "all") {
            mjParams.push(`%${city}%`);
            mjConditions.push(`mj.location ILIKE $${mjParams.length}`);
          }
          if (categoryIds.length > 0) {
            mjParams.push(categoryIds);
            mjConditions.push(`(
              mj.business_category_id = ANY($${mjParams.length}::int[])
              OR mj.professional_category_id = ANY($${mjParams.length}::int[])
            )`);
          }
          const mjRes = await db.query(`
            SELECT
              mj.id,
              mj.title AS name,
              mj.title,
              mj.slug,
              mj.department,
              mj.employment_type,
              mj.experience_level,
              mj.work_mode,
              mj.location,
              mj.salary_range,
              mj.openings_count,
              mj.description,
              'Active' AS status,
              mj.created_at,
              bc.id AS business_id,
              bc.slug AS business_slug,
              bc.name AS company_name,
              NULL AS company_logo
            FROM master_jobs mj
            LEFT JOIN categories bc ON bc.id = mj.business_category_id
            WHERE ${mjConditions.join(" AND ")}
            ORDER BY mj.id DESC
            LIMIT 20
          `, mjParams);
          masterJobsRows = mjRes.rows;
        } catch (mjErr) {
          console.warn("Could not query master_jobs:", mjErr);
        }

        const jConditions: string[] = ["LOWER(COALESCE(sjp.status, 'active')) IN ('active', 'open')"];
        const jParams: any[] = [];

        if (likeQ) {
          jParams.push(likeQ);
          jConditions.push(`(
            sjp.title ILIKE $${jParams.length}
            OR COALESCE(sjp.description, '') ILIKE $${jParams.length}
            OR COALESCE(sjp.department, '') ILIKE $${jParams.length}
            OR COALESCE(sjp.location, '') ILIKE $${jParams.length}
          )`);
        }

        if (country && country.toUpperCase() !== "ALL") {
          const cUpper = country.toUpperCase();
          const cName = COUNTRY_NAMES[cUpper] || (cUpper === "ZA" ? "South Africa" : cUpper === "IN" ? "India" : "");
          if (cUpper === "IN") {
            jConditions.push(`(
              sjp.location ILIKE '%India%'
              OR sjp.location ILIKE '%Varanasi%'
              OR sjp.location ILIKE '%Remote%'
              OR sjp.location ILIKE '%Delhi%'
              OR sjp.location ILIKE '%Kota%'
              OR sjp.location IS NULL
              OR sjp.location = ''
            )`);
          } else if (cUpper === "ZA") {
            jConditions.push(`(
              sjp.location ILIKE '%South Africa%'
              OR sjp.location ILIKE '%Cape Town%'
              OR sjp.location ILIKE '%Johannesburg%'
              OR sjp.location ILIKE '%Sandton%'
              OR sjp.location ILIKE '%ZA%'
            )`);
          } else if (cName) {
            jParams.push(`%${cName}%`);
            jConditions.push(`sjp.location ILIKE $${jParams.length}`);
          }
        }

        if (uniqueCityTokens.length > 0) {
          jParams.push(uniqueCityTokens);
          jConditions.push(`(
            sjp.location ILIKE ANY($${jParams.length}::text[])
            OR COALESCE(sjp.description, '') ILIKE ANY($${jParams.length}::text[])
          )`);
        }

        if (categoryIds.length > 0) {
          jParams.push(categoryIds);
          jConditions.push(`EXISTS (
            SELECT 1 FROM categories c WHERE c.id = ANY($${jParams.length}::int[])
            AND (
              sjp.department ILIKE '%' || c.name || '%'
              OR sjp.title ILIKE '%' || c.name || '%'
              OR c.name ILIKE '%' || COALESCE(sjp.department, '') || '%'
            )
          )`);
        }

        const jQuery = `
          SELECT
            sjp.id,
            sjp.title AS name,
            sjp.title,
            sjp.slug,
            sjp.department,
            sjp.employment_type,
            sjp.experience_level,
            sjp.work_mode,
            sjp.location,
            sjp.salary_range,
            sjp.openings_count,
            sjp.description,
            sjp.status,
            sjp.created_at,
            sjp.institution_id,
            ip.slug AS institution_slug,
            bp.id AS business_id,
            bp.slug AS business_slug,
            ip.name AS company_name,
            ip.logo_url AS company_logo
          FROM staff_job_postings sjp
          LEFT JOIN institution_profiles ip ON ip.id = sjp.institution_id
          LEFT JOIN business_profiles bp ON (
            bp.institution_profile_id = sjp.institution_id
            OR (bp.institution_profile_id IS NULL AND bp.id = sjp.institution_id)
          )
          WHERE ${jConditions.join(" AND ")}
          ORDER BY sjp.id DESC
          LIMIT $${jParams.length + 1} OFFSET $${jParams.length + 2}
        `;

        const jRes = await db.query(jQuery, [...jParams, limit, offset]);
        jobs = [...masterJobsRows, ...jRes.rows].map((r) => ({ ...r, resultType: "job" }));
      }
    }
      })(),

      // 7. Search Properties
      (async () => {
        if (type === "all" || type === "property" || type === "properties") {
      try {
        const pConditions: string[] = [
          "br.vertical_code = 'properties'",
          "(br.is_deleted IS NULL OR br.is_deleted = FALSE)",
          "(br.is_active = TRUE OR br.is_active IS NULL)"
        ];
        const pParams: any[] = [];

        if (scopedBusinessId) {
          pParams.push(scopedBusinessId);
          pConditions.push(`br.business_id = $${pParams.length}`);
        }

        if (likeQ) {
          pParams.push(likeQ);
          pConditions.push(`(
            br.title ILIKE $${pParams.length}
            OR COALESCE(br.description, '') ILIKE $${pParams.length}
            OR COALESCE(pd.street_address, '') ILIKE $${pParams.length}
            OR COALESCE(pd.city, '') ILIKE $${pParams.length}
            OR COALESCE(bp.name, '') ILIKE $${pParams.length}
          )`);
        }

        if (country && country.toUpperCase() !== "ALL") {
          pParams.push(country.toUpperCase());
          pConditions.push(`(bp.country_code = $${pParams.length} OR ($${pParams.length} = 'IN' AND bp.country_code IS NULL))`);
        }

        if (categoryParam || resolvedCategoryName || categoryIds.length > 0 || masterRecordIds.length > 0) {
          const catSearch = `${subcategoryParam || ""} ${categoryParam} ${resolvedCategoryName}`.toLowerCase();
          const words = catSearch.split(/[^a-z0-9]+/);
          const isRes = words.includes("residential") || words.includes("apartment") || words.includes("apartments") || words.includes("flat") || words.includes("flats") || words.includes("villa") || words.includes("villas");
          const isMainRealEstate = !isRes && (catSearch.includes("real-estate-and-construction") || catSearch.includes("real estate & construction") || catSearch.includes("real-estate") || catSearch.includes("real estate"));
          const isComm = !isMainRealEstate && (words.includes("commercial") || words.includes("showroom") || words.includes("office"));
          const isPlot = !isMainRealEstate && (words.includes("plot") || words.includes("plots") || words.includes("land") || words.includes("lands"));
          const isInd = !isMainRealEstate && (words.includes("industrial") || words.includes("warehouse") || words.includes("warehousing"));

          if (isComm) {
            pConditions.push(`(br.category_id = 50 OR br.title ILIKE '%commercial%' OR br.title ILIKE '%retail%' OR br.title ILIKE '%showroom%' OR br.title ILIKE '%office%' OR br.title ILIKE '%suite%')`);
          } else if (isRes) {
            pConditions.push(`(br.category_id = 49 OR br.title ILIKE '%apartment%' OR br.title ILIKE '%flat%' OR br.title ILIKE '%villa%' OR br.title ILIKE '%penthouse%' OR br.title ILIKE '%haveli%')`);
          } else if (isPlot) {
            pConditions.push(`(br.category_id = 51 OR br.title ILIKE '%plot%' OR br.title ILIKE '%land%')`);
          } else if (isInd) {
            pConditions.push(`(br.category_id = 52 OR br.title ILIKE '%industrial%' OR br.title ILIKE '%warehouse%')`);
          } else if (!isMainRealEstate && (masterRecordIds.length > 0 || categoryIds.length > 0 || isExplicitSubcatOrVerticalFilter)) {
            const combinedRecIds = Array.from(new Set([...categoryIds, ...masterRecordIds]));
            if (combinedRecIds.length > 0) {
              pParams.push(combinedRecIds);
              pConditions.push(`(
                br.category_id = ANY($${pParams.length}::int[])
                OR br.subcategory_id = ANY($${pParams.length}::int[])
                ${categoryIds.length > 0 ? `OR (br.business_id IS NOT NULL AND br.business_id IN (
                  SELECT id FROM business_profiles
                  WHERE category_id = ANY($${pParams.length}::int[])
                     OR subcategory_id = ANY($${pParams.length}::int[])
                     OR (subcategory_ids IS NOT NULL AND subcategory_ids && $${pParams.length}::int[])
                ))` : ""}
              )`);
            } else if (activeCatWildcard) {
              pParams.push(activeCatWildcard);
              pConditions.push(`(COALESCE(c.name, '') ILIKE $${pParams.length} OR COALESCE(subc.name, '') ILIKE $${pParams.length})`);
            }
          }
        }

        if (uniqueCityTokens.length > 0) {
          pParams.push(uniqueCityTokens);
          pConditions.push(`(
            pd.city ILIKE ANY($${pParams.length}::text[])
            OR bp.city ILIKE ANY($${pParams.length}::text[])
            OR COALESCE(pd.street_address, '') ILIKE ANY($${pParams.length}::text[])
          )`);
        }

        const pQuery = `
          SELECT
            br.id,
            br.title AS name,
            br.title,
            br.slug,
            br.description,
            COALESCE(pd.rental_amount, br.price) AS price,
            br.currency,
            br.featured_image AS default_image_url,
            br.featured_image AS image_url,
            br.is_active,
            br.is_featured,
            br.created_at,
            bp.id AS business_id,
            bp.name AS business_name,
            bp.slug AS business_slug,
            COALESCE(pd.city, bp.city, 'Varanasi') AS city,
            COALESCE(pd.state, bp.state, 'Uttar Pradesh') AS state,
            COALESCE(pd.street_address, bp.address) AS address,
            COALESCE(bp.phone, '+91 94152 20303') AS phone,
            bp.whatsapp,
            bp.email,
            c.name AS category_name,
            subc.name AS subcategory_name,
            pd.bedrooms,
            pd.bathrooms,
            pd.built_up_area,
            pd.area_unit,
            pd.rental_amount,
            pd.availability_status
          FROM business_records br
          LEFT JOIN property_details pd ON pd.record_id = br.id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN master_records c ON c.id = br.category_id
          LEFT JOIN master_records subc ON subc.id = br.subcategory_id
          WHERE ${pConditions.join(" AND ")}
          ORDER BY br.id DESC
          LIMIT $${pParams.length + 1} OFFSET $${pParams.length + 2}
        `;
        const pRes = await db.query(pQuery, [...pParams, limit, offset]);
        properties = pRes.rows.map((r) => ({ ...r, resultType: "property" }));
      } catch (pErr) {
        console.warn("Could not query properties in discovery:", pErr);
      }
    }
      })(),

      // 8. Search Vehicles
      (async () => {
        if (type === "all" || type === "vehicle" || type === "vehicles") {
      try {
        const vConditions: string[] = [
          "br.vertical_code = 'vehicles'",
          "(br.is_deleted IS NULL OR br.is_deleted = FALSE)",
          "(br.is_active = TRUE OR br.is_active IS NULL)"
        ];
        const vParams: any[] = [];

        if (scopedBusinessId) {
          vParams.push(scopedBusinessId);
          vConditions.push(`br.business_id = $${vParams.length}`);
        }

        if (likeQ) {
          vParams.push(likeQ);
          vConditions.push(`(
            br.title ILIKE $${vParams.length}
            OR COALESCE(br.description, '') ILIKE $${vParams.length}
            OR COALESCE(vd.location, '') ILIKE $${vParams.length}
            OR COALESCE(bp.name, '') ILIKE $${vParams.length}
          )`);
        }

        if (country && country.toUpperCase() !== "ALL") {
          vParams.push(country.toUpperCase());
          vConditions.push(`(bp.country_code = $${vParams.length} OR ($${vParams.length} = 'IN' AND bp.country_code IS NULL))`);
        }

        if (categoryParam || resolvedCategoryName || categoryIds.length > 0 || masterRecordIds.length > 0) {
          const catSearch = `${subcategoryParam || ""} ${categoryParam} ${resolvedCategoryName}`.toLowerCase();
          const words = catSearch.split(/[^a-z0-9]+/);
          const isPass = words.includes("passenger") || words.includes("car") || words.includes("cars") || words.includes("suv") || words.includes("sedan");
          const isComm = words.includes("commercial") || words.includes("truck") || words.includes("trucks") || words.includes("bus") || words.includes("buses") || words.includes("van") || words.includes("pickup");
          const isBike = words.includes("bike") || words.includes("bikes") || words.includes("motorcycle") || words.includes("motorcycles") || words.includes("scooter") || words.includes("scooters") || words.includes("two-wheeler");
          const isLux = words.includes("luxury") || words.includes("exotic");
          const isMainAuto = !isPass && !isComm && !isBike && !isLux && (catSearch.includes("automotive-and-transport") || catSearch.includes("automotive & transport") || catSearch.includes("automotive") || catSearch.includes("transport"));

          if (isPass) {
            vConditions.push(`(br.category_id IN (2, 4) OR br.title ILIKE '%scorpio%' OR br.title ILIKE '%thar%' OR br.title ILIKE '%xuv%' OR br.title ILIKE '%fortuner%' OR br.title ILIKE '%creta%' OR br.title ILIKE '%seltos%' OR br.title ILIKE '%city%' OR br.title ILIKE '%safari%' OR br.title ILIKE '%nexon%' OR br.title ILIKE '%vitara%')`);
          } else if (isComm) {
            vConditions.push(`(br.category_id = 6 OR br.title ILIKE '%innova%' OR br.title ILIKE '%truck%' OR br.title ILIKE '%bus%' OR br.title ILIKE '%transport%')`);
          } else if (isBike) {
            vConditions.push(`(br.category_id = 5 OR br.title ILIKE '%classic 350%' OR br.title ILIKE '%hunter%' OR br.title ILIKE '%ola%' OR br.title ILIKE '%ather%' OR br.title ILIKE '%enfield%' OR br.title ILIKE '%scooter%')`);
          } else if (isLux) {
            vConditions.push(`(br.category_id = 4 OR br.title ILIKE '%luxury%' OR br.title ILIKE '%exotic%' OR br.title ILIKE '%fortuner%' OR br.title ILIKE '%safari%')`);
          } else if (!isMainAuto && (masterRecordIds.length > 0 || categoryIds.length > 0 || isExplicitSubcatOrVerticalFilter)) {
            const combinedRecIds = Array.from(new Set([...categoryIds, ...masterRecordIds]));
            if (combinedRecIds.length > 0) {
              vParams.push(combinedRecIds);
              vConditions.push(`(
                br.category_id = ANY($${vParams.length}::int[])
                OR br.subcategory_id = ANY($${vParams.length}::int[])
                ${categoryIds.length > 0 ? `OR (br.business_id IS NOT NULL AND br.business_id IN (
                  SELECT id FROM business_profiles
                  WHERE category_id = ANY($${vParams.length}::int[])
                     OR subcategory_id = ANY($${vParams.length}::int[])
                     OR (subcategory_ids IS NOT NULL AND subcategory_ids && $${vParams.length}::int[])
                ))` : ""}
              )`);
            } else if (activeCatWildcard) {
              vParams.push(activeCatWildcard);
              vConditions.push(`(COALESCE(c.name, '') ILIKE $${vParams.length} OR COALESCE(subc.name, '') ILIKE $${vParams.length})`);
            }
          }
        }

        if (uniqueCityTokens.length > 0) {
          vParams.push(uniqueCityTokens);
          vConditions.push(`(
            bp.city ILIKE ANY($${vParams.length}::text[])
            OR COALESCE(vd.location, '') ILIKE ANY($${vParams.length}::text[])
          )`);
        }

        const vQuery = `
          SELECT
            br.id,
            br.title AS name,
            br.title,
            br.slug,
            br.description,
            br.price,
            br.currency,
            br.featured_image AS default_image_url,
            br.featured_image AS image_url,
            br.is_active,
            br.is_featured,
            br.created_at,
            bp.id AS business_id,
            bp.name AS business_name,
            bp.slug AS business_slug,
            COALESCE(bp.city, vd.location, 'Varanasi') AS city,
            COALESCE(bp.state, 'Uttar Pradesh') AS state,
            COALESCE(vd.location, bp.address) AS address,
            COALESCE(vd.contact_info, bp.phone, '+91 94152 20302') AS phone,
            bp.whatsapp,
            bp.email,
            c.name AS category_name,
            subc.name AS subcategory_name,
            vd.manufacturing_year,
            vd.color,
            vd.mileage,
            vd.kilometers_driven,
            vd.engine_capacity,
            vd.registration_number
          FROM business_records br
          LEFT JOIN vehicle_details vd ON vd.record_id = br.id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN master_records c ON c.id = br.category_id
          LEFT JOIN master_records subc ON subc.id = br.subcategory_id
          WHERE ${vConditions.join(" AND ")}
          ORDER BY br.id DESC
          LIMIT $${vParams.length + 1} OFFSET $${vParams.length + 2}
        `;
        const vRes = await db.query(vQuery, [...vParams, limit, offset]);
        vehicles = vRes.rows.map((r) => ({ ...r, resultType: "vehicle" }));
      } catch (vErr) {
        console.warn("Could not query vehicles in discovery:", vErr);
      }
    }
      })(),

      // 9. Search Events
      (async () => {
        if (type === "all" || type === "event" || type === "events") {
      try {
        const eConditions: string[] = [
          "br.vertical_code = 'events'",
          "(br.is_deleted IS NULL OR br.is_deleted = FALSE)",
          "(br.is_active = TRUE OR br.is_active IS NULL)"
        ];
        const eParams: any[] = [];

        if (scopedBusinessId) {
          eParams.push(scopedBusinessId);
          eConditions.push(`br.business_id = $${eParams.length}`);
        }

        if (likeQ) {
          eParams.push(likeQ);
          eConditions.push(`(
            br.title ILIKE $${eParams.length}
            OR COALESCE(br.description, '') ILIKE $${eParams.length}
            OR COALESCE(e.venue_name, '') ILIKE $${eParams.length}
            OR COALESCE(e.city, '') ILIKE $${eParams.length}
            OR COALESCE(bp.name, '') ILIKE $${eParams.length}
          )`);
        }

        if (country && country.toUpperCase() !== "ALL") {
          eParams.push(country.toUpperCase());
          eConditions.push(`(bp.country_code = $${eParams.length} OR ($${eParams.length} = 'IN' AND bp.country_code IS NULL))`);
        }

        if (categoryParam || resolvedCategoryName || categoryIds.length > 0 || masterRecordIds.length > 0) {
          const catSearch = `${subcategoryParam || ""} ${categoryParam} ${resolvedCategoryName}`.toLowerCase();
          const words = catSearch.split(/[^a-z0-9]+/);
          const isCorp = words.includes("corporate") || words.includes("business") || words.includes("industry");
          const isWed = words.includes("wedding") || words.includes("weddings") || words.includes("social") || words.includes("gala") || words.includes("galas") || words.includes("celebration");
          const isEnt = words.includes("entertainment") || words.includes("cultural") || words.includes("music") || words.includes("concert") || words.includes("show") || words.includes("shows");
          const isSports = words.includes("sports") || words.includes("fitness") || words.includes("tournament") || words.includes("tournaments") || words.includes("marathon");
          const isMainHosp = !isCorp && !isWed && !isEnt && !isSports && (catSearch.includes("hospitality-and-events") || catSearch.includes("hospitality & events") || catSearch.includes("hospitality") || catSearch.includes("events"));

          if (isCorp) {
            eConditions.push(`(br.category_id = 350 OR br.title ILIKE '%tech%' OR br.title ILIKE '%summit%' OR br.title ILIKE '%conclave%' OR br.title ILIKE '%expo%' OR br.title ILIKE '%agritech%' OR br.title ILIKE '%handloom%')`);
          } else if (isWed) {
            eConditions.push(`(br.category_id = 352 OR br.title ILIKE '%wedding%' OR br.title ILIKE '%deepawali%' OR br.title ILIKE '%gala%' OR br.title ILIKE '%celebration%' OR br.title ILIKE '%fashion%')`);
          } else if (isEnt) {
            eConditions.push(`(br.category_id = 351 OR br.title ILIKE '%mahotsav%' OR br.title ILIKE '%music%' OR br.title ILIKE '%litfest%' OR br.title ILIKE '%food%' OR br.title ILIKE '%carnival%' OR br.title ILIKE '%dhrupad%')`);
          } else if (isSports) {
            eConditions.push(`(br.category_id = 354 OR br.title ILIKE '%marathon%' OR br.title ILIKE '%sports%' OR br.title ILIKE '%cricket%' OR br.title ILIKE '%run%')`);
          } else if (!isMainHosp && (masterRecordIds.length > 0 || categoryIds.length > 0 || isExplicitSubcatOrVerticalFilter)) {
            const combinedRecIds = Array.from(new Set([...categoryIds, ...masterRecordIds]));
            if (combinedRecIds.length > 0) {
              eParams.push(combinedRecIds);
              eConditions.push(`(
                br.category_id = ANY($${eParams.length}::int[])
                OR br.subcategory_id = ANY($${eParams.length}::int[])
                ${categoryIds.length > 0 ? `OR (br.business_id IS NOT NULL AND br.business_id IN (
                  SELECT id FROM business_profiles
                  WHERE category_id = ANY($${eParams.length}::int[])
                     OR subcategory_id = ANY($${eParams.length}::int[])
                     OR (subcategory_ids IS NOT NULL AND subcategory_ids && $${eParams.length}::int[])
                ))` : ""}
              )`);
            } else if (activeCatWildcard) {
              eParams.push(activeCatWildcard);
              eConditions.push(`(COALESCE(c.name, '') ILIKE $${eParams.length} OR COALESCE(subc.name, '') ILIKE $${eParams.length})`);
            }
          }
        }

        if (uniqueCityTokens.length > 0) {
          eParams.push(uniqueCityTokens);
          eConditions.push(`(
            e.city ILIKE ANY($${eParams.length}::text[])
            OR bp.city ILIKE ANY($${eParams.length}::text[])
            OR COALESCE(e.complete_address, '') ILIKE ANY($${eParams.length}::text[])
          )`);
        }

        const eQuery = `
          SELECT
            br.id,
            br.title AS name,
            br.title,
            br.slug,
            br.description,
            br.price,
            br.currency,
            br.featured_image AS default_image_url,
            br.featured_image AS image_url,
            br.is_active,
            br.is_featured,
            br.created_at,
            bp.id AS business_id,
            bp.name AS business_name,
            bp.slug AS business_slug,
            COALESCE(e.city, bp.city, 'Varanasi') AS city,
            COALESCE(e.state, bp.state, 'Uttar Pradesh') AS state,
            COALESCE(e.venue_name, e.complete_address, bp.address) AS address,
            COALESCE(bp.phone, '+91 94152 20304') AS phone,
            bp.whatsapp,
            bp.email,
            c.name AS category_name,
            subc.name AS subcategory_name,
            e.venue_name,
            e.start_date,
            e.end_date,
            e.start_time,
            e.end_time,
            e.is_free,
            e.organizer_name
          FROM business_records br
          LEFT JOIN events e ON e.record_id = br.id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN master_records c ON c.id = br.category_id
          LEFT JOIN master_records subc ON subc.id = br.subcategory_id
          WHERE ${eConditions.join(" AND ")}
          ORDER BY br.id DESC
          LIMIT $${eParams.length + 1} OFFSET $${eParams.length + 2}
        `;
        const eRes = await db.query(eQuery, [...eParams, limit, offset]);
        events = eRes.rows.map((r) => ({ ...r, resultType: "event" }));
      } catch (eErr) {
        console.warn("Could not query events in discovery:", eErr);
      }
    }
      })(),

      // 10. Search Dishes / Restaurant Menus
      (async () => {
        if (type === "all" || type === "dish" || type === "dishes") {
      try {
        const dConditions: string[] = [
          "br.vertical_code IN ('restaurants', 'dishes', 'dish')",
          "(br.is_deleted IS NULL OR br.is_deleted = FALSE)",
          "(br.is_active = TRUE OR br.is_active IS NULL)"
        ];
        const dParams: any[] = [];

        if (scopedBusinessId) {
          dParams.push(scopedBusinessId);
          dConditions.push(`br.business_id = $${dParams.length}`);
        }

        if (likeQ) {
          dParams.push(likeQ);
          dConditions.push(`(
            br.title ILIKE $${dParams.length}
            OR COALESCE(br.description, '') ILIKE $${dParams.length}
            OR COALESCE(bp.name, '') ILIKE $${dParams.length}
          )`);
        }

        if (country && country.toUpperCase() !== "ALL") {
          dParams.push(country.toUpperCase());
          dConditions.push(`(bp.country_code = $${dParams.length} OR ($${dParams.length} = 'IN' AND bp.country_code IS NULL))`);
        }

        const dishCatSlugLower = (subcategoryParam || categoryParam || "").toLowerCase().trim();
        const isAllDishesSelection =
          !subcategoryParam &&
          (
            !categoryParam ||
            dishCatSlugLower === "all-dishes" ||
            dishCatSlugLower === "dishes" ||
            dishCatSlugLower === "dish" ||
            dishCatSlugLower === "food-dining-and-cafes" ||
            (Boolean(businessCategoryId) && categoryId === businessCategoryId)
          );

        if (!isAllDishesSelection && (categoryParam || resolvedCategoryName || categoryIds.length > 0 || masterRecordIds.length > 0)) {
          const catSearch = `${subcategoryParam || ""} ${categoryParam} ${resolvedCategoryName}`.toLowerCase();
          const words = catSearch.split(/[^a-z0-9]+/);
          const isMainFood =
            catSearch.includes("food-dining-and-cafes") ||
            catSearch.includes("food, dining") ||
            catSearch.includes("food & dining");

          if (!isMainFood) {
            const isBakery = words.includes("bakery") || words.includes("dessert") || words.includes("desserts") || words.includes("confectionery") || words.includes("cake") || words.includes("cakes") || words.includes("pastry") || words.includes("pastries") || words.includes("sweet") || words.includes("sweets") || words.includes("halwa") || words.includes("waffle") || words.includes("waffles") || words.includes("gelato") || words.includes("sundae") || words.includes("sundaes");
            const isBev = words.includes("beverage") || words.includes("beverages") || words.includes("brew") || words.includes("brews") || words.includes("mocktail") || words.includes("mocktails") || words.includes("drink") || words.includes("espresso") || words.includes("shake") || words.includes("shakes") || words.includes("smoothie") || words.includes("smoothies");
            const isMain = words.includes("main") || words.includes("course") || words.includes("curry") || words.includes("curries") || words.includes("bread") || words.includes("breads") || words.includes("dal") || words.includes("paneer") || words.includes("gravy") || words.includes("gravies") || words.includes("biryani") || words.includes("biryanis") || words.includes("pulao") || words.includes("naan") || words.includes("naans") || words.includes("kulcha") || words.includes("kulchas") || words.includes("pasta") || words.includes("pastas") || words.includes("pizza") || words.includes("pizzas");
            const isStarter = words.includes("starter") || words.includes("starters") || words.includes("appetizer") || words.includes("appetizers") || words.includes("tikka") || words.includes("snack") || words.includes("tandoori") || words.includes("grill") || words.includes("grills") || words.includes("soup") || words.includes("soups") || words.includes("momo") || words.includes("momos") || words.includes("dim");

            if (isBakery) {
              dConditions.push(`(br.title ILIKE '%bakery%' OR br.title ILIKE '%dessert%' OR br.title ILIKE '%cake%' OR br.title ILIKE '%sweet%' OR br.title ILIKE '%kulfi%' OR br.title ILIKE '%falooda%' OR br.title ILIKE '%halwa%' OR br.title ILIKE '%waffle%' OR br.title ILIKE '%gelato%' OR COALESCE(mc.name, '') ILIKE '%dessert%' OR COALESCE(c.name, '') ILIKE '%bakery%')`);
            } else if (isBev) {
              dConditions.push(`(br.title ILIKE '%beverage%' OR br.title ILIKE '%brew%' OR br.title ILIKE '%mocktail%' OR br.title ILIKE '%drink%' OR br.title ILIKE '%coffee%' OR br.title ILIKE '%tea%' OR br.title ILIKE '%shake%' OR br.title ILIKE '%smoothie%' OR br.title ILIKE '%espresso%' OR COALESCE(mc.name, '') ILIKE '%beverage%' OR COALESCE(mc.name, '') ILIKE '%shake%' OR COALESCE(c.name, '') ILIKE '%beverage%')`);
            } else if (isMain) {
              dConditions.push(`(br.title ILIKE '%curry%' OR br.title ILIKE '%bread%' OR br.title ILIKE '%dal%' OR br.title ILIKE '%roti%' OR br.title ILIKE '%naan%' OR br.title ILIKE '%makhani%' OR br.title ILIKE '%rice%' OR br.title ILIKE '%biryani%' OR br.title ILIKE '%pulao%' OR br.title ILIKE '%paneer%' OR br.title ILIKE '%pasta%' OR br.title ILIKE '%pizza%' OR COALESCE(mc.name, '') ILIKE '%main course%' OR COALESCE(c.name, '') ILIKE '%main course%')`);
            } else if (isStarter) {
              dConditions.push(`(br.title ILIKE '%starter%' OR br.title ILIKE '%tikka%' OR br.title ILIKE '%kebab%' OR br.title ILIKE '%angara%' OR br.title ILIKE '%snack%' OR br.title ILIKE '%soup%' OR br.title ILIKE '%momo%' OR br.title ILIKE '%dim sum%' OR COALESCE(mc.name, '') ILIKE '%starter%' OR COALESCE(c.name, '') ILIKE '%starter%')`);
            } else if (masterRecordIds.length > 0 || categoryIds.length > 0 || isExplicitSubcatOrVerticalFilter) {
              const combinedRecIds = Array.from(new Set([...categoryIds, ...masterRecordIds]));
              if (combinedRecIds.length > 0) {
                dParams.push(combinedRecIds);
                dConditions.push(`(
                  br.category_id = ANY($${dParams.length}::int[])
                  OR br.subcategory_id = ANY($${dParams.length}::int[])
                )`);
              } else if (activeCatWildcard) {
                dParams.push(activeCatWildcard);
                dConditions.push(`(COALESCE(c.name, '') ILIKE $${dParams.length} OR COALESCE(subc.name, '') ILIKE $${dParams.length} OR COALESCE(mc.name, '') ILIKE $${dParams.length})`);
              }
            }
          }
        }

        if (uniqueCityTokens.length > 0) {
          dParams.push(uniqueCityTokens);
          dConditions.push(`(
            bp.city ILIKE ANY($${dParams.length}::text[])
            OR COALESCE(bp.address, '') ILIKE ANY($${dParams.length}::text[])
          )`);
        }

        const dQuery = `
          SELECT
            br.id,
            br.title AS name,
            br.title,
            br.slug,
            br.description,
            COALESCE(d.discounted_price, br.price) AS price,
            br.currency,
            br.featured_image AS default_image_url,
            br.featured_image AS image_url,
            br.is_active,
            br.is_featured,
            br.created_at,
            bp.id AS business_id,
            bp.name AS business_name,
            bp.slug AS business_slug,
            COALESCE(bp.city, 'Varanasi') AS city,
            COALESCE(bp.state, 'Uttar Pradesh') AS state,
            COALESCE(bp.address, '') AS address,
            COALESCE(bp.phone, '+91 94152 20303') AS phone,
            bp.whatsapp,
            bp.email,
            COALESCE(c.name, mc.name) AS category_name,
            subc.name AS subcategory_name,
            d.spice_level,
            d.prep_time_minutes,
            d.is_available
          FROM business_records br
          LEFT JOIN dishes d ON d.record_id = br.id
          LEFT JOIN menu_categories mc ON mc.id = d.menu_category_id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN master_records c ON c.id = br.category_id
          LEFT JOIN master_records subc ON subc.id = br.subcategory_id
          WHERE ${dConditions.join(" AND ")}
          ORDER BY br.id DESC
          LIMIT $${dParams.length + 1} OFFSET $${dParams.length + 2}
        `;
        const dRes = await db.query(dQuery, [...dParams, limit, offset]);
        dishes = dRes.rows.map((r) => ({ ...r, resultType: "dish" }));
      } catch (dErr) {
        console.warn("Could not query dishes in discovery:", dErr);
      }
    }
      })(),

      // 11. Search Hotel Rooms & Stays
      (async () => {
        if (type === "all" || type === "room" || type === "rooms") {
      try {
        const rConditions: string[] = [
          "br.vertical_code = 'hotels'",
          "(br.is_deleted IS NULL OR br.is_deleted = FALSE)",
          "(br.is_active = TRUE OR br.is_active IS NULL)"
        ];
        const rParams: any[] = [];

        if (scopedBusinessId) {
          rParams.push(scopedBusinessId);
          rConditions.push(`br.business_id = $${rParams.length}`);
        }

        if (likeQ) {
          rParams.push(likeQ);
          rConditions.push(`(
            br.title ILIKE $${rParams.length}
            OR COALESCE(br.description, '') ILIKE $${rParams.length}
            OR COALESCE(bp.name, '') ILIKE $${rParams.length}
          )`);
        }

        if (country && country.toUpperCase() !== "ALL") {
          rParams.push(country.toUpperCase());
          rConditions.push(`(bp.country_code = $${rParams.length} OR ($${rParams.length} = 'IN' AND bp.country_code IS NULL))`);
        }

        if (categoryParam || resolvedCategoryName || categoryIds.length > 0 || masterRecordIds.length > 0) {
          const catSearch = `${subcategoryParam || ""} ${categoryParam} ${resolvedCategoryName}`.toLowerCase();
          const words = catSearch.split(/[^a-z0-9]+/);
          const isBudget = words.includes("budget") || words.includes("dormitory") || words.includes("dorm") || words.includes("economy") || words.includes("hostel") || words.includes("backpacker") || words.includes("bunk");
          const isHotel = words.includes("guest") || words.includes("deluxe") || words.includes("hotel") || words.includes("king") || words.includes("room") || words.includes("executive");
          const isLuxury = words.includes("luxury") || words.includes("suite") || words.includes("suites") || words.includes("penthouse") || words.includes("presidential") || words.includes("grand") || words.includes("palace");
          const isResort = words.includes("resort") || words.includes("cottage") || words.includes("cottages") || words.includes("heritage") || words.includes("chalet") || words.includes("chalets") || words.includes("retreat");
          const isBackpacker = words.includes("backpacker") || words.includes("backpackers") || words.includes("bunk") || words.includes("hostel");

          if (isBackpacker) {
            rConditions.push(`(br.title ILIKE '%backpacker%' OR br.title ILIKE '%bunk%' OR br.title ILIKE '%hostel%')`);
          } else if (isBudget) {
            rConditions.push(`(br.title ILIKE '%budget%' OR br.title ILIKE '%dormitory%' OR br.title ILIKE '%dorm%' OR br.title ILIKE '%economy%' OR br.title ILIKE '%hostel%' OR br.title ILIKE '%backpacker%' OR br.title ILIKE '%guest house%' OR br.title ILIKE '%homestay%')`);
          } else if (isLuxury) {
            rConditions.push(`(br.title ILIKE '%luxury%' OR br.title ILIKE '%suite%' OR br.title ILIKE '%penthouse%' OR br.title ILIKE '%presidential%' OR br.title ILIKE '%grand%' OR br.title ILIKE '%palace%')`);
          } else if (isResort) {
            rConditions.push(`(br.title ILIKE '%resort%' OR br.title ILIKE '%cottage%' OR br.title ILIKE '%heritage%' OR br.title ILIKE '%chalet%' OR br.title ILIKE '%retreat%')`);
          } else if (isHotel) {
            rConditions.push(`(br.title ILIKE '%deluxe%' OR br.title ILIKE '%king%' OR br.title ILIKE '%room%' OR br.title ILIKE '%hotel%' OR br.title ILIKE '%residency%' OR br.title ILIKE '%haveli%' OR br.title ILIKE '%stay%')`);
          } else if (masterRecordIds.length > 0 || categoryIds.length > 0 || isExplicitSubcatOrVerticalFilter) {
            const combinedRecIds = Array.from(new Set([...categoryIds, ...masterRecordIds]));
            if (combinedRecIds.length > 0) {
              rParams.push(combinedRecIds);
              rConditions.push(`(
                br.category_id = ANY($${rParams.length}::int[])
                OR br.subcategory_id = ANY($${rParams.length}::int[])
              )`);
            } else if (activeCatWildcard) {
              rParams.push(activeCatWildcard);
              rConditions.push(`(COALESCE(c.name, '') ILIKE $${rParams.length} OR COALESCE(subc.name, '') ILIKE $${rParams.length})`);
            }
          }
        }

        if (uniqueCityTokens.length > 0) {
          rParams.push(uniqueCityTokens);
          rConditions.push(`(
            bp.city ILIKE ANY($${rParams.length}::text[])
            OR COALESCE(bp.address, '') ILIKE ANY($${rParams.length}::text[])
          )`);
        }

        const rQuery = `
          SELECT
            br.id,
            br.title AS name,
            br.title,
            br.slug,
            br.description,
            COALESCE(hr.price_per_night, br.price) AS price,
            br.currency,
            br.featured_image AS default_image_url,
            br.featured_image AS image_url,
            br.is_active,
            br.is_featured,
            br.created_at,
            bp.id AS business_id,
            bp.name AS business_name,
            bp.slug AS business_slug,
            COALESCE(bp.city, 'Varanasi') AS city,
            COALESCE(bp.state, 'Uttar Pradesh') AS state,
            COALESCE(bp.address, '') AS address,
            COALESCE(bp.phone, '+91 94152 20303') AS phone,
            bp.whatsapp,
            bp.email,
            c.name AS category_name,
            subc.name AS subcategory_name,
            hr.room_number,
            hr.price_per_night,
            hr.max_adults
          FROM business_records br
          LEFT JOIN hotel_rooms hr ON hr.record_id = br.id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN master_records c ON c.id = br.category_id
          LEFT JOIN master_records subc ON subc.id = br.subcategory_id
          WHERE ${rConditions.join(" AND ")}
          ORDER BY br.id DESC
          LIMIT $${rParams.length + 1} OFFSET $${rParams.length + 2}
        `;
        const rRes = await db.query(rQuery, [...rParams, limit, offset]);
        rooms = rRes.rows.map((r) => ({ ...r, resultType: "room" }));
      } catch (rErr) {
        console.warn("Could not query rooms in discovery:", rErr);
      }
    }
      })(),
    ]);

    if (workModeFilter && workModeFilter !== "all") {
      jobs = jobs.filter((j: any) => {
        const wm = String(j.work_mode || "").toLowerCase();
        const emp = String(j.employment_type || "").toLowerCase();
        return wm.includes(workModeFilter) || emp.includes(workModeFilter);
      });
    }
    if (experienceFilter && experienceFilter !== "all") {
      jobs = jobs.filter((j: any) => {
        const exp = String(j.experience_level || "").toLowerCase();
        return exp.includes(experienceFilter);
      });
    }
    if (listingPurposeFilter && listingPurposeFilter !== "all") {
      properties = properties.filter((p: any) => {
        const blob = `${p.listing_purpose || ""} ${p.title || ""} ${p.description || ""}`.toLowerCase();
        return blob.includes(listingPurposeFilter);
      });
    }
    if (fuelTypeFilter && fuelTypeFilter !== "all") {
      vehicles = vehicles.filter((v: any) =>
        String(v.fuel_type || v.details?.fuel_type || "").toLowerCase().includes(fuelTypeFilter)
      );
    }
    if (dietaryFilter && dietaryFilter !== "all") {
      dishes = dishes.filter((d: any) => {
        const isVeg = d.is_veg !== false;
        return dietaryFilter === "veg" ? isVeg : !isVeg;
      });
    }

    const total = businesses.length + professionals.length + products.length + services.length + courses.length + jobs.length + properties.length + vehicles.length + events.length + dishes.length + rooms.length;

    return NextResponse.json(
      {
        success: true,
        data: {
          businesses,
          professionals,
          products,
          services,
          courses,
          jobs,
          properties,
          vehicles,
          events,
          dishes,
          rooms,
          meta: {
            total,
            page,
            limit,
            query: q,
            type,
            active_mode: activeIntentCfg?.id ?? null,
            businessId: scopedBusinessId,
            institutionId: scopedInstitutionId,
            filters: { country, state, city, locality, postalCode, categoryId },
          },
        },
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: unknown) {
    console.error("[discovery GET] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Discovery search failed" },
      { status: 500 }
    );
  }
}
