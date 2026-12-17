import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { parseSearchIntent } from "@/lib/utils/search-intent";
import { buildBusinessSeoUrl, buildDiscoverySeoUrl, buildJobSeoUrl, buildProfessionalSeoUrl } from "@/lib/utils/seo-slug";
import { getIntentConfig } from "@/lib/catalog/intent-modes";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { normalizeBusinessBranches, pickBranchForContext } from "@/lib/utils/business-branches";
import { buildStaffProfessionalSlug } from "@/lib/queries/professional-detail";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawQuery = (searchParams.get("q") || searchParams.get("query") || searchParams.get("search") || "").trim();
    const rawMode = (searchParams.get("mode") || searchParams.get("active_mode") || searchParams.get("type") || "").trim();
    const activeIntentCfg = getIntentConfig(rawMode);
    const rawLocation = (searchParams.get("location") || searchParams.get("city") || "").trim();
    const filterLocation = rawLocation && rawLocation.toLowerCase() !== "all locations" && rawLocation.toLowerCase() !== "all" ? rawLocation : "";
    const filterCountry = (searchParams.get("country") || "").trim().toUpperCase();
    const userLat = parseFloat(searchParams.get("lat") || "");
    const userLng = parseFloat(searchParams.get("lng") || "");
    const hasUserCoords = Number.isFinite(userLat) && Number.isFinite(userLng);

    const calcDistanceLabel = (latVal: any, lngVal: any): string => {
      const bLat = Number(latVal);
      const bLng = Number(lngVal);
      if (!hasUserCoords || !Number.isFinite(bLat) || !Number.isFinite(bLng)) return "-- km";
      const R = 6371;
      const dLat = ((bLat - userLat) * Math.PI) / 180;
      const dLng = ((bLng - userLng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((userLat * Math.PI) / 180) *
          Math.cos((bLat * Math.PI) / 180) *
          Math.sin(dLng / 2) *
          Math.sin(dLng / 2);
      const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
    };

    if (!rawQuery) {
      return NextResponse.json({
        success: true,
        active_mode: activeIntentCfg?.id ?? null,
        results: {
          businesses: [],
          professionals: [],
          products: [],
          services: [],
          categories: [],
          courses: [],
          institutes: [],
          teachers: [],
          practice: [],
          notes: [],
          jobs: [],
          properties: [],
          vehicles: [],
          events: [],
          dishes: [],
          rooms: [],
        },
        intent: {
          category: activeIntentCfg?.discoveryType || "all",
          targetRoute: activeIntentCfg?.exploreHref || "/explore",
          cleanQuery: "",
          isIntentDetected: Boolean(activeIntentCfg),
        },
        total: 0,
      });
    }

    const intent = parseSearchIntent(rawQuery);
    const searchQuery = activeIntentCfg ? rawQuery : (intent.cleanQuery || rawQuery);
    const likeQuery = `%${searchQuery}%`;
    const rawLikeQuery = `%${rawQuery}%`;
    const isModeAllowed = (...modes: string[]) =>
      !activeIntentCfg || modes.includes(activeIntentCfg.id);

    const config = getFrontendConfig();
    const envBusinessId = process.env.BUSINESS_ID || process.env.NEXT_PUBLIC_BUSINESS_ID;
    const envInstitutionId = process.env.INSTITUTION_ID || process.env.NEXT_PUBLIC_INSTITUTION_ID;
    const isPlatformMode = (config.mode as string) === "platform_admin" || (config.mode as string) === "platform" || config.mode === "all";
    const scopedBusinessId = !isPlatformMode ? ((config.mode === "business" ? config.businessId : null) || (envBusinessId && /^\d+$/.test(envBusinessId) ? Number(envBusinessId) : null)) : null;
    const scopedInstitutionId = !isPlatformMode ? ((config.mode === "institution" ? config.institutionId : null) || (envInstitutionId && /^\d+$/.test(envInstitutionId) ? Number(envInstitutionId) : null)) : null;

    // 0a. Search Businesses
    const businessesPromise = (async () => {
      try {
        const params: any[] = [likeQuery, rawLikeQuery];
        let locFilter = "";
        if (filterLocation) {
          params.push(`%${filterLocation}%`);
          const locIdx = params.length;
          locFilter += `AND (
            bp.city ILIKE $${locIdx}
            OR bp.state ILIKE $${locIdx}
            OR bp.locality ILIKE $${locIdx}
            OR bp.address ILIKE $${locIdx}
            OR EXISTS (
              SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
              WHERE COALESCE(br->>'city', '') ILIKE $${locIdx}
                 OR COALESCE(br->>'state', '') ILIKE $${locIdx}
                 OR COALESCE(br->>'locality', '') ILIKE $${locIdx}
                 OR COALESCE(br->>'address', '') ILIKE $${locIdx}
                 OR COALESCE(br->>'country_code', '') ILIKE $${locIdx}
            )
            OR EXISTS (
              SELECT 1 FROM platform_branches pb
              WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
                AND COALESCE(pb.status, 'active') = 'active'
                AND (COALESCE(pb.city, '') ILIKE $${locIdx} OR COALESCE(pb.state, '') ILIKE $${locIdx} OR COALESCE(pb.address, '') ILIKE $${locIdx})
            )
          )`;
        }
        if (filterCountry && filterCountry !== "ALL") {
          params.push(filterCountry);
          const cIdx = params.length;
          locFilter += ` AND (
            bp.country_code = $${cIdx}
            OR ($${cIdx} = 'IN' AND bp.country_code IS NULL)
            OR EXISTS (
              SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
              WHERE UPPER(COALESCE(br->>'country_code', '')) = $${cIdx}
            )
            OR EXISTS (
              SELECT 1 FROM platform_branches pb
              WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
                AND COALESCE(pb.status, 'active') = 'active'
                AND UPPER(COALESCE(pb.country_code, '')) = $${cIdx}
            )
          )`;
        }
        const res = await db.query(
          `SELECT
            bp.id,
            bp.name,
            bp.slug,
            bp.business_type,
            bp.city,
            bp.state,
            bp.address,
            bp.country_code,
            bp.branches,
            bp.logo_url,
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'id', pb.id, 'name', pb.branch_name, 'city', pb.city, 'state', pb.state,
                'country_code', pb.country_code, 'address', pb.address, 'is_main', pb.is_headquarters
              ))
              FROM platform_branches pb
              WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
                AND COALESCE(pb.status, 'active') = 'active'
            ), '[]'::jsonb) AS platform_branches_list,
            c.id AS category_id,
            c.name AS category_name,
            c.slug AS category_slug,
            sc.id AS subcategory_id,
            sc.name AS subcategory_name,
            sc.slug AS subcategory_slug
          FROM business_profiles bp
          LEFT JOIN categories c ON c.id = bp.category_id
          LEFT JOIN categories sc ON sc.id = bp.subcategory_id
          WHERE COALESCE(bp.is_active, TRUE) = TRUE
            ${scopedBusinessId ? `AND bp.id = ${scopedBusinessId}` : ''}
            AND (
              bp.name ILIKE $1 OR COALESCE(bp.business_type, '') ILIKE $1 OR COALESCE(bp.about, '') ILIKE $1 OR COALESCE(bp.city, '') ILIKE $1
              OR array_to_string(bp.synonyms, ' ') ILIKE $1
              OR COALESCE(c.name, '') ILIKE $1 OR COALESCE(sc.name, '') ILIKE $1 OR array_to_string(c.synonyms, ' ') ILIKE $1 OR array_to_string(sc.synonyms, ' ') ILIKE $1
              OR bp.name ILIKE $2 OR COALESCE(bp.about, '') ILIKE $2 OR array_to_string(bp.synonyms, ' ') ILIKE $2
              OR EXISTS (
                SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
                WHERE COALESCE(br->>'city', '') ILIKE $1 OR COALESCE(br->>'state', '') ILIKE $1 OR COALESCE(br->>'address', '') ILIKE $1 OR COALESCE(br->>'name', '') ILIKE $1
              )
            )
            ${locFilter}
          ORDER BY bp.is_featured DESC, bp.id DESC
          LIMIT 6`,
          params
        );
        return res.rows.map((r: any) => {
          const allBranches = normalizeBusinessBranches(r, r.platform_branches_list);
          const matchedBranch = pickBranchForContext(allBranches, {
            countryCode: filterCountry && filterCountry !== "ALL" ? filterCountry : null,
            location: filterLocation || null,
          });
          const displayCity = matchedBranch?.city || r.city;
          const displayState = matchedBranch?.state || r.state;
          const branchBadge = allBranches.length > 1 ? `${allBranches.length} Branches` : null;
          const seoHref = buildBusinessSeoUrl({
            id: r.id,
            name: r.name,
            slug: r.slug,
            category_name: r.category_name || r.business_type,
            category_slug: r.category_slug,
            subcategory_name: r.subcategory_name,
            subcategory_slug: r.subcategory_slug,
            city: displayCity,
            state: displayState,
            country_code: r.country_code,
          });
          return {
            id: r.id,
            title: r.name,
            category_name: r.category_name || r.business_type || "Business",
            subcategory_name: r.subcategory_name,
            subtitle: [r.category_name, r.subcategory_name, displayCity, displayState, branchBadge].filter(Boolean).join(" • ") || r.business_type || "Business",
            slug: r.slug,
            href: seoHref,
            profileHref: seoHref,
            listingHref: `/businesses?q=${encodeURIComponent(r.name)}`,
            logo_url: r.logo_url,
            type: "business",
          };
        });
      } catch (err) {
        console.error("Business search query error:", err);
        return [];
      }
    })();

    // 0b. Search Professionals
    const professionalsPromise = (async () => {
      try {
        const params: any[] = [likeQuery, rawLikeQuery];
        let locFilter = "";
        if (filterLocation) {
          params.push(`%${filterLocation}%`);
          locFilter = `AND (pp.city ILIKE $${params.length} OR pp.state ILIKE $${params.length} OR pp.locality ILIKE $${params.length})`;
        }
        const res = await db.query(
          `SELECT
            pp.id,
            pp.name,
            pp.slug,
            pp.profession_type,
            pp.designation,
            pp.city,
            pp.state,
            pp.avatar_url,
            pp.institution_profile_id,
            c.id AS category_id,
            c.name AS category_name,
            c.slug AS category_slug,
            sc.id AS subcategory_id,
            sc.name AS subcategory_name,
            sc.slug AS subcategory_slug
          FROM professional_profiles pp
          LEFT JOIN categories c ON c.id = pp.category_id
          LEFT JOIN categories sc ON sc.id = pp.subcategory_id
          WHERE COALESCE(pp.is_active, TRUE) = TRUE
            ${scopedBusinessId ? `AND (pp.business_profile_id = ${scopedBusinessId} ${scopedInstitutionId ? `OR pp.institution_profile_id = ${scopedInstitutionId}` : ''})` : ''}
            AND (
              pp.name ILIKE $1 OR COALESCE(pp.profession_type, '') ILIKE $1 OR COALESCE(pp.designation, '') ILIKE $1 OR COALESCE(pp.about, '') ILIKE $1 OR array_to_string(pp.skills, ' ') ILIKE $1
              OR array_to_string(pp.synonyms, ' ') ILIKE $1
              OR COALESCE(c.name, '') ILIKE $1 OR COALESCE(sc.name, '') ILIKE $1 OR array_to_string(c.synonyms, ' ') ILIKE $1 OR array_to_string(sc.synonyms, ' ') ILIKE $1
              OR pp.name ILIKE $2 OR COALESCE(pp.about, '') ILIKE $2 OR array_to_string(pp.synonyms, ' ') ILIKE $2
            )
            ${locFilter}
          ORDER BY pp.is_featured DESC, pp.id DESC
          LIMIT 6`,
          params
        );
        const ppRows = res.rows.map((r: any) => {
          const profUrl = buildProfessionalSeoUrl(r);
          return {
            id: r.id,
            title: r.name,
            category_name: r.category_name || "Professional",
            subcategory_name: r.subcategory_name,
            designation: r.designation || r.profession_type || "Professional",
            subtitle: [r.designation || r.profession_type, r.category_name, r.subcategory_name, r.city, r.state].filter(Boolean).join(" • "),
            slug: r.slug,
            href: profUrl,
            profileHref: profUrl,
            listingHref: `/professionals?q=${encodeURIComponent(r.name)}`,
            logo_url: r.avatar_url,
            type: "professional",
          };
        });

        const staffLocFilter = filterLocation
          ? `AND (COALESCE(ul_city.name, bp_assoc.city, '') ILIKE $3 OR COALESCE(ul_state.name, bp_assoc.state, '') ILIKE $3 OR COALESCE(ul_area.name, bp_assoc.locality, '') ILIKE $3)`
          : "";
        const staffSearchRes = await db.query(
          `SELECT DISTINCT ON (u.id)
            u.id,
            up.professional_slug,
            COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) AS name,
            COALESCE(d.name, up.designation, r.name, 'Business Owner') AS designation,
            COALESCE(r.name, 'Professional') AS profession_type,
            COALESCE(NULLIF(ul_city.name, ''), bp_assoc.city) AS city,
            COALESCE(NULLIF(ul_state.name, ''), bp_assoc.state) AS state,
            COALESCE(up.avatar_url, u.avatar_url) AS avatar_url,
            c.name AS category_name,
            sc.name AS subcategory_name
          FROM users u
          LEFT JOIN institution_memberships im ON im.user_id = u.id AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE
          LEFT JOIN roles r ON r.id = im.role_id
          LEFT JOIN user_profiles up ON up.user_id = u.id
          LEFT JOIN designations d ON d.id = up.designation_id
          LEFT JOIN user_locations ul ON ul.user_id = u.id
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
          LEFT JOIN categories c ON c.id = bp_assoc.category_id
          LEFT JOIN categories sc ON sc.id = bp_assoc.subcategory_id
          WHERE COALESCE(u.is_deleted, FALSE) = FALSE
            AND COALESCE(u.is_active, TRUE) = TRUE
            AND COALESCE(r.code, '') NOT IN ('student', 'guardian', 'parent', 'customer', 'client')
            AND NOT EXISTS (SELECT 1 FROM professional_profiles pp2 WHERE pp2.user_id = u.id AND COALESCE(pp2.is_active, TRUE) = TRUE)
            ${scopedBusinessId ? `AND (bp_assoc.id = ${scopedBusinessId} ${scopedInstitutionId ? `OR bp_assoc.institution_profile_id = ${scopedInstitutionId}` : ''})` : ''}
            AND (
              u.full_name ILIKE $1 OR COALESCE(r.name, '') ILIKE $1 OR COALESCE(d.name, '') ILIKE $1 OR COALESCE(up.designation, '') ILIKE $1
              OR COALESCE(c.name, '') ILIKE $1 OR COALESCE(sc.name, '') ILIKE $1
              OR u.full_name ILIKE $2
            )
            ${staffLocFilter}
          ORDER BY u.id DESC
          LIMIT 6`,
          params
        );

        const staffRows = staffSearchRes.rows.map((r: any) => {
          const staffSlug = r.professional_slug || buildStaffProfessionalSlug(r.name, r.id);
          const staffUrl = buildProfessionalSeoUrl({
            id: r.id,
            user_id: r.id,
            name: r.name,
            slug: staffSlug,
            professional_slug: r.professional_slug,
            profession_type: r.profession_type,
            designation: r.designation,
          });
          return {
            id: r.id,
            title: r.name,
            category_name: r.category_name || r.profession_type || "Professional",
            subcategory_name: r.subcategory_name,
            designation: r.designation || r.profession_type || "Professional",
            subtitle: [r.designation || r.profession_type, r.category_name, r.subcategory_name, r.city, r.state].filter(Boolean).join(" • "),
            slug: staffSlug,
            href: staffUrl,
            profileHref: staffUrl,
            listingHref: `/professionals?q=${encodeURIComponent(r.name)}`,
            logo_url: r.avatar_url,
            type: "professional",
          };
        });

        return [...ppRows, ...staffRows].slice(0, 8);
      } catch (err) {
        console.error("Professional search query error:", err);
        return [];
      }
    })();

    // 0c. Search Products
    const productsPromise = (async () => {
      try {
        const res = await db.query(
          `SELECT
            mp.id,
            mp.name,
            mp.slug,
            mp.brand,
            mp.model,
            COALESCE(mp.unit, mp.unit_of_measurement, 'kg') AS unit,
            COALESCE(mp.suggested_price, mp.suggested_price_inr, 0) AS price,
            mp.default_image_url,
            c.id AS category_id,
            c.name AS category_name,
            c.slug AS category_slug,
            sc.id AS subcategory_id,
            sc.name AS subcategory_name,
            sc.slug AS subcategory_slug,
            COALESCE(bp.slug, seller.slug, bp.id::text, seller.id::text) AS business_slug,
            COALESCE(bp.name, seller.business_name, mp.brand) AS business_name,
            COALESCE(bp.latitude, seller.latitude) AS business_latitude,
            COALESCE(bp.longitude, seller.longitude) AS business_longitude
          FROM master_products mp
          LEFT JOIN categories c ON c.id = mp.category_id
          LEFT JOIN categories sc ON sc.id = mp.subcategory_id
          LEFT JOIN business_profiles bp ON bp.id = mp.business_profile_id
          LEFT JOIN LATERAL (
            SELECT bp2.id, bp2.slug, bp2.name AS business_name, bp2.latitude, bp2.longitude
            FROM business_products bprod
            JOIN business_profiles bp2 ON (bp2.id = bprod.business_profile_id OR bp2.id = bprod.business_id)
            WHERE bprod.master_product_id = mp.id
            LIMIT 1
          ) seller ON TRUE
          WHERE COALESCE(mp.is_active, TRUE) = TRUE
            ${scopedBusinessId ? `AND (mp.business_profile_id = ${scopedBusinessId} ${scopedInstitutionId ? `OR mp.institution_id = ${scopedInstitutionId}` : ''} OR mp.id IN (SELECT bprod.master_product_id FROM business_products bprod WHERE (bprod.business_profile_id = ${scopedBusinessId} OR bprod.business_id = ${scopedBusinessId}) AND COALESCE(bprod.is_available, true) = true))` : ''}
            AND (
              mp.name ILIKE $1 OR COALESCE(mp.description, '') ILIKE $1 OR COALESCE(mp.brand, '') ILIKE $1 OR array_to_string(mp.synonyms, ' ') ILIKE $1
              OR COALESCE(c.name, '') ILIKE $1 OR COALESCE(sc.name, '') ILIKE $1 OR array_to_string(c.synonyms, ' ') ILIKE $1 OR array_to_string(sc.synonyms, ' ') ILIKE $1
              OR mp.name ILIKE $2 OR COALESCE(mp.description, '') ILIKE $2 OR array_to_string(mp.synonyms, ' ') ILIKE $2
            )
          ORDER BY mp.id DESC
          LIMIT 6`,
          [likeQuery, rawLikeQuery]
        );
        return res.rows.map((r: any) => {
          const bizSlug = r.business_slug;
          const storeUrl = bizSlug
            ? `/business/${bizSlug}?tab=products&highlight=${r.id}`
            : `/products?q=${encodeURIComponent(r.name)}`;

          const distanceLabel = calcDistanceLabel(r.business_latitude, r.business_longitude);

          return {
            id: r.id,
            title: r.name,
            category_name: r.category_name,
            subcategory_name: r.subcategory_name,
            business_name: r.business_name,
            distance_label: distanceLabel,
            subtitle: [
              r.business_name ? `By ${r.business_name} (${distanceLabel})` : null,
              r.category_name,
              r.subcategory_name,
              r.price && Number(r.price) > 0 ? `₹${r.price} / ${r.unit || "unit"}` : null,
            ].filter(Boolean).join(" • "),
            href: storeUrl,
            listingHref: storeUrl,
            storefrontHref: storeUrl,
            logo_url: r.default_image_url,
            price: r.price,
            unit: r.unit || "unit",
            type: "product",
          };
        });
      } catch (err) {
        console.error("Product search query error:", err);
        return [];
      }
    })();

    // 0d. Search Services
    const servicesPromise = (async () => {
      try {
        const res = await db.query(
          `SELECT
            ms.id,
            ms.name,
            ms.slug,
            ms.pricing_model,
            COALESCE(ms.suggested_price, ms.suggested_price_inr, 0) AS price,
            ms.default_image_url,
            c.id AS category_id,
            c.name AS category_name,
            c.slug AS category_slug,
            sc.id AS subcategory_id,
            sc.name AS subcategory_name,
            sc.slug AS subcategory_slug,
            COALESCE(bp.slug, pp_biz.slug, bp.id::text, pp_biz.id::text) AS business_slug,
            COALESCE(bp.name, pp_biz.name) AS business_name,
            pp.slug AS professional_slug,
            pp.name AS professional_name
          FROM master_services ms
          LEFT JOIN categories c ON c.id = ms.category_id
          LEFT JOIN categories sc ON sc.id = ms.subcategory_id
          LEFT JOIN business_profiles bp ON bp.id = ms.business_profile_id
          LEFT JOIN professional_profiles pp ON pp.id = ms.professional_profile_id
          LEFT JOIN business_profiles pp_biz ON pp_biz.id = pp.business_profile_id
          WHERE COALESCE(ms.is_active, TRUE) = TRUE
            ${scopedBusinessId ? `AND (ms.business_profile_id = ${scopedBusinessId} ${scopedInstitutionId ? `OR ms.institution_id = ${scopedInstitutionId}` : ''} OR ms.id IN (SELECT ps.master_service_id FROM professional_services ps JOIN professional_profiles pp ON pp.id = ps.professional_id WHERE (pp.business_profile_id = ${scopedBusinessId} ${scopedInstitutionId ? `OR pp.institution_profile_id = ${scopedInstitutionId}` : ''}) AND COALESCE(ps.is_active, true) = true))` : ''}
            AND (
              ms.name ILIKE $1 OR COALESCE(ms.description, '') ILIKE $1 OR array_to_string(ms.synonyms, ' ') ILIKE $1
              OR COALESCE(c.name, '') ILIKE $1 OR COALESCE(sc.name, '') ILIKE $1 OR array_to_string(c.synonyms, ' ') ILIKE $1 OR array_to_string(sc.synonyms, ' ') ILIKE $1
              OR ms.name ILIKE $2 OR COALESCE(ms.description, '') ILIKE $2 OR array_to_string(ms.synonyms, ' ') ILIKE $2
            )
          ORDER BY ms.id DESC
          LIMIT 6`,
          [likeQuery, rawLikeQuery]
        );
        return res.rows.map((r: any) => {
          const bizSlug = r.business_slug;
          const profSlug = r.professional_slug;
          const storeUrl = bizSlug
            ? `/business/${bizSlug}?tab=services&highlight=${r.id}`
            : profSlug
              ? `/professional/${profSlug}?tab=services&highlight=${r.id}`
              : `/services?q=${encodeURIComponent(r.name)}`;

          return {
            id: r.id,
            title: r.name,
            category_name: r.category_name,
            subcategory_name: r.subcategory_name,
            business_name: r.business_name || r.professional_name,
            subtitle: [
              r.business_name || r.professional_name ? `By ${r.business_name || r.professional_name}` : null,
              r.category_name,
              r.subcategory_name,
              r.pricing_model,
              r.price && Number(r.price) > 0 ? `₹${r.price}` : null,
            ].filter(Boolean).join(" • "),
            href: storeUrl,
            listingHref: storeUrl,
            storefrontHref: storeUrl,
            logo_url: r.default_image_url,
            price: r.price,
            type: "service",
          };
        });
      } catch (err) {
        console.error("Service search query error:", err);
        return [];
      }
    })();

    // 0e. Search Categories (strictly filtered to active mode when locked)
    const categoriesPromise = (async () => {
      try {
        const catParams: any[] = [likeQuery, rawLikeQuery];
        let typeFilterSql = "";
        if (activeIntentCfg) {
          catParams.push(activeIntentCfg.categoryTableAliases);
          typeFilterSql =
            activeIntentCfg.id === "places"
              ? `AND (c.category_type = ANY($${catParams.length}::text[]) OR c.parent_id = 9652 OR c.business_category_id = 9652)`
              : `AND c.category_type = ANY($${catParams.length}::text[])`;
        }
        const res = await db.query(
          `SELECT
            c.id,
            c.name,
            c.slug,
            c.category_type,
            parent.name AS parent_name
          FROM categories c
          LEFT JOIN categories parent ON parent.id = c.parent_id
          WHERE COALESCE(c.is_deleted, FALSE) = FALSE
            AND COALESCE(c.is_active, TRUE) = TRUE
            ${typeFilterSql}
            AND (
              c.name ILIKE $1 OR c.slug ILIKE $1 OR array_to_string(c.synonyms, ' ') ILIKE $1
              OR c.name ILIKE $2 OR c.slug ILIKE $2 OR array_to_string(c.synonyms, ' ') ILIKE $2
            )
          ORDER BY (CASE WHEN c.name ILIKE $1 THEN 1 ELSE 2 END), c.name ASC
          LIMIT 8`,
          catParams
        );
        return res.rows.map((r: any) => {
          const typeLabel = r.category_type
            ? r.category_type.charAt(0).toUpperCase() + r.category_type.slice(1)
            : "General";
          const catSeoHref = buildDiscoverySeoUrl({
            type: r.category_type || "business",
            category: r.slug || r.name,
          });
          return {
            id: r.id,
            title: r.name,
            category_name: r.name,
            category_type: r.category_type || "all",
            subtitle: [r.parent_name ? `Under ${r.parent_name}` : null, `${typeLabel} Category`].filter(Boolean).join(" • "),
            href: catSeoHref,
            listingHref: catSeoHref,
            type: "category",
          };
        });
      } catch (err) {
        console.error("Category search query error:", err);
        return [];
      }
    })();

    // 1. Search Courses
    const coursesPromise = (async () => {
      try {
        const res = await db.query(
          `SELECT
            p.id,
            p.title,
            COALESCE(p.teaching_method, 'Course') AS degree_level,
            CASE WHEN p.duration_value IS NOT NULL THEN CONCAT(p.duration_value, ' ', COALESCE(p.duration_unit, 'Months')) ELSE 'Flexible' END AS duration,
            p.fee_amount AS annual_fee,
            ip.name AS institution_name,
            p.institution_id
          FROM institution_programs p
          LEFT JOIN institution_profiles ip ON ip.id = p.institution_id
          WHERE COALESCE(p.is_deleted, FALSE) = FALSE
            AND COALESCE(p.is_active, TRUE) = TRUE
            AND (
              p.title ILIKE $1 OR COALESCE(p.about, '') ILIKE $1 OR COALESCE(ip.name, '') ILIKE $1
              OR p.title ILIKE $2 OR COALESCE(p.about, '') ILIKE $2
            )
          ORDER BY p.id DESC
          LIMIT 6`,
          [likeQuery, rawLikeQuery]
        );
        return res.rows.map((r: any) => ({
          id: r.id,
          title: r.title,
          subtitle: [r.degree_level, r.institution_name].filter(Boolean).join(" • "),
          href: `/courses?search=${encodeURIComponent(r.title)}`,
          type: "course",
        }));
      } catch (err) {
        console.error("Course search query error:", err);
        return [];
      }
    })();

    // 2. Search Institutes
    const institutesPromise = (async () => {
      try {
        const res = await db.query(
          `SELECT
            p.id,
            p.name,
            p.slug,
            loc.city AS city,
            COALESCE(loc.name, loc.city) AS location_name,
            it.name AS type_name,
            p.logo_url
          FROM institution_profiles p
          LEFT JOIN locations loc ON loc.id = p.location_id
          LEFT JOIN institution_types it ON it.id = p.institution_type_id
          WHERE COALESCE(p.is_deleted, FALSE) = FALSE
            AND p.is_active = TRUE
            AND (
              p.name ILIKE $1 OR COALESCE(p.about, '') ILIKE $1 OR COALESCE(loc.city, '') ILIKE $1 OR COALESCE(loc.name, '') ILIKE $1 OR COALESCE(it.name, '') ILIKE $1
              OR p.name ILIKE $2 OR COALESCE(p.about, '') ILIKE $2
            )
          ORDER BY p.id DESC
          LIMIT 6`,
          [likeQuery, rawLikeQuery]
        );
        return res.rows.map((r: any) => ({
          id: r.id,
          title: r.name,
          subtitle: [r.type_name, r.city || r.location_name].filter(Boolean).join(" • "),
          href: `/institutes/${r.slug || r.id}`,
          logo_url: r.logo_url,
          type: "institute",
        }));
      } catch (err) {
        console.error("Institute search query error:", err);
        return [];
      }
    })();

    // 3. Search Teachers
    const teachersPromise = (async () => {
      try {
        const res = await db.query(
          `SELECT DISTINCT ON (u.id)
            u.id,
            u.full_name,
            u.avatar_url,
            COALESCE(d.name, 'Faculty Specialist') AS designation,
            COALESCE(ip1.name, ip2.name, 'Partner Institute') AS institution_name
          FROM users u
          LEFT JOIN user_profiles up ON up.user_id = u.id
          LEFT JOIN designations d ON d.id = up.designation_id
          LEFT JOIN user_roles ur ON ur.user_id = u.id
          LEFT JOIN roles r_ur ON r_ur.id = ur.role_id
          LEFT JOIN institution_memberships im ON im.user_id = u.id AND COALESCE(im.is_deleted, FALSE) = FALSE
          LEFT JOIN roles r_im ON r_im.id = im.role_id
          LEFT JOIN institution_profiles ip1 ON ip1.id = im.institution_id
          LEFT JOIN institution_profiles ip2 ON ip2.id = up.under_institution_id
          WHERE u.is_active = TRUE
            AND COALESCE(u.is_deleted, FALSE) = FALSE
            AND (
              u.full_name ILIKE $1 OR COALESCE(d.name, '') ILIKE $1 OR COALESCE(ip1.name, ip2.name, '') ILIKE $1
              OR u.full_name ILIKE $2 OR COALESCE(d.name, '') ILIKE $2
            )
          ORDER BY u.id DESC
          LIMIT 6`,
          [likeQuery, rawLikeQuery]
        );

        let teacherRows = res.rows.map((r: any) => ({
          id: r.id,
          title: r.full_name,
          subtitle: [r.designation, r.institution_name].filter(Boolean).join(" • "),
          avatar_url: r.avatar_url,
          href: `/teachers?search=${encodeURIComponent(r.full_name)}`,
          type: "teacher",
        }));

        // If no DB teachers matched, fallback to known subjects
        if (teacherRows.length === 0 && (intent.category === "teachers" || searchQuery.toLowerCase().includes("math") || searchQuery.toLowerCase().includes("physic") || searchQuery.toLowerCase().includes("chem"))) {
          const mockTeachers = [
            { id: 101, name: "Dr. Arvind Sharma", sub: "Senior Professor - Computer Science", inst: "Delhi Institute of Advanced Studies" },
            { id: 102, name: "Prof. Priya Srivastava", sub: "Mathematics Faculty (Gold Medalist)", inst: "National Science & Research Academy" },
            { id: 103, name: "Dr. Rajesh Kumar Verma", sub: "Senior Physics Faculty & JEE Mentor", inst: "Kota Apex IIT-JEE Institute" },
            { id: 104, name: "Dr. Meenakshi Pandey", sub: "Professor of Chemical Sciences", inst: "Mumbai Central Institute of Science" },
          ];
          const matchedMocks = mockTeachers.filter((t) =>
            t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            t.sub.toLowerCase().includes(searchQuery.toLowerCase()) ||
            searchQuery.toLowerCase().includes("math") && t.sub.toLowerCase().includes("math") ||
            searchQuery.toLowerCase().includes("physic") && t.sub.toLowerCase().includes("physic") ||
            searchQuery.toLowerCase().includes("chem") && t.sub.toLowerCase().includes("chem") ||
            searchQuery.toLowerCase().includes("comp") && t.sub.toLowerCase().includes("comp")
          );

          if (matchedMocks.length > 0) {
            teacherRows = matchedMocks.map((t) => ({
              id: t.id,
              title: t.name,
              subtitle: `${t.sub} • ${t.inst}`,
              avatar_url: null,
              href: `/teachers?search=${encodeURIComponent(searchQuery || t.name)}`,
              type: "teacher",
            }));
          }
        }

        return teacherRows;
      } catch (err) {
        console.error("Teacher search query error:", err);
        return [];
      }
    })();

    // 4. Search Practice & Exams
    const practicePromise = (async () => {
      try {
        const [testsRes, examsRes] = await Promise.all([
          db.query(
            `SELECT
              t.id,
              t.title,
              t.category,
              t.subject,
              COALESCE(ip.name, 'Institute') AS institution_name
            FROM practice_tests t
            LEFT JOIN institution_profiles ip ON ip.id = t.institution_id
            WHERE t.title ILIKE $1 OR COALESCE(t.subject, '') ILIKE $1 OR COALESCE(t.category, '') ILIKE $1
              OR t.title ILIKE $2 OR COALESCE(t.subject, '') ILIKE $2 OR COALESCE(t.category, '') ILIKE $2
            ORDER BY t.id DESC
            LIMIT 4`,
            [likeQuery, rawLikeQuery]
          ).catch(() => ({ rows: [] })),

          db.query(
            `SELECT
              t.id,
              t.title,
              COALESCE(t.exam_category, 'Competitive Exam') AS category,
              COALESCE(t.conducting_body, ip.name, 'Examination Board') AS institution_name
            FROM practice_exam_templates t
            LEFT JOIN institution_profiles ip ON ip.id = t.source_institution_id
            WHERE COALESCE(t.is_active, TRUE) = TRUE
              AND COALESCE(t.is_deleted, FALSE) = FALSE
              AND (COALESCE(t.is_government_exam, FALSE) = TRUE OR COALESCE(t.is_public, FALSE) = TRUE)
              AND (
                t.title ILIKE $1 OR COALESCE(t.exam_category, '') ILIKE $1 OR COALESCE(t.conducting_body, '') ILIKE $1
                OR t.title ILIKE $2 OR COALESCE(t.exam_category, '') ILIKE $2 OR COALESCE(t.conducting_body, '') ILIKE $2
              )
            ORDER BY t.id DESC
            LIMIT 4`,
            [likeQuery, rawLikeQuery]
          ).catch(() => ({ rows: [] })),
        ]);

        const testItems = testsRes.rows.map((r: any) => ({
          id: r.id,
          title: r.title,
          subtitle: [r.subject, r.category, r.institution_name].filter(Boolean).join(" • "),
          href: `/practice?search=${encodeURIComponent(r.title)}`,
          type: "practice",
        }));

        const examItems = examsRes.rows.map((r: any) => ({
          id: r.id,
          title: r.title,
          subtitle: [r.category, r.institution_name].filter(Boolean).join(" • "),
          href: `/exams/${r.id}`,
          type: "exam",
        }));

        return [...examItems, ...testItems].slice(0, 6);
      } catch (err) {
        console.error("Practice search query error:", err);
        return [];
      }
    })();

    // 5. Search Notes
    const notesPromise = (async () => {
      try {
        const res = await db.query(
          `SELECT
            n.id,
            COALESCE(n.title, sub.name, 'Lecture Notes') AS title,
            COALESCE(sub.name, 'General Subject') AS subject,
            COALESCE(ip.name, 'Institution') AS institution_name
          FROM study_notes n
          LEFT JOIN institution_profiles ip ON ip.id = n.institution_id
          LEFT JOIN subjects sub ON sub.id = n.subject_id
          
          WHERE COALESCE(n.is_deleted, FALSE) = FALSE
            AND (
              COALESCE(sub.name, '') ILIKE $1  OR COALESCE(ip.name, '') ILIKE $1
              OR COALESCE(sub.name, '') ILIKE $2 
            )
          ORDER BY n.id DESC
          LIMIT 6`,
          [likeQuery, rawLikeQuery]
        );
        return res.rows.map((r: any) => ({
          id: r.id,
          title: r.title,
          subtitle: [r.subject, r.institution_name].filter(Boolean).join(" • "),
          href: `/notes?search=${encodeURIComponent(r.title)}`,
          type: "notes",
        }));
      } catch (err) {
        console.error("Notes search query error:", err);
        return [];
      }
    })();

    // 6. Search Master Records (scoped to active mode when locked)
    const masterRecordsPromise = (async () => {
      if (activeIntentCfg && !["products", "services", "courses", "jobs"].includes(activeIntentCfg.id)) {
        return [];
      }
      try {
        const mrParams: any[] = [likeQuery, rawLikeQuery];
        let verticalClause = "";
        if (activeIntentCfg?.masterVerticalCodes?.length) {
          mrParams.push(activeIntentCfg.masterVerticalCodes);
          verticalClause = `AND LOWER(COALESCE(mv.code, '')) = ANY($${mrParams.length}::text[])`;
        }
        const res = await db.query(
          `SELECT
            mr.id,
            mr.name,
            mr.slug,
            mr.description,
            mv.code AS vertical_code,
            mv.name AS vertical_name
          FROM master_records mr
          LEFT JOIN master_verticals mv ON mv.id = mr.vertical_id
          WHERE COALESCE(mr.is_deleted, FALSE) = FALSE
            AND COALESCE(mr.is_active, TRUE) = TRUE
            ${verticalClause}
            AND (
              mr.name ILIKE $1
              OR COALESCE(mr.description, '') ILIKE $1
              OR COALESCE(mr.metadata::text, '') ILIKE $1
              OR mr.name ILIKE $2
            )
          ORDER BY mr.id DESC
          LIMIT 8`,
          mrParams
        );
        return res.rows.map((r: any) => ({
          id: r.id,
          title: r.name,
          subtitle: [r.vertical_name || "Master Data", r.description].filter(Boolean).join(" • "),
          href: `${activeIntentCfg?.exploreHref || "/explore"}?q=${encodeURIComponent(r.name)}`,
          type: activeIntentCfg?.discoveryType === "service" ? "service" : "product",
        }));
      } catch (err) {
        console.error("Master records search query error:", err);
        return [];
      }
    })();

    // 7. Search Jobs (master_jobs + staff_job_postings)
    const jobsPromise = (async () => {
      if (!isModeAllowed("jobs")) return [];
      try {
        const [mjRes, sjpRes] = await Promise.all([
          db.query(
            `SELECT mj.id, mj.title, mj.slug, mj.department, mj.employment_type, mj.work_mode, mj.location, mj.salary_range, bc.name AS company_name
             FROM master_jobs mj
             LEFT JOIN categories bc ON bc.id = mj.business_category_id
             WHERE COALESCE(mj.is_active, TRUE) = TRUE AND COALESCE(mj.is_deleted, FALSE) = FALSE
               AND (mj.title ILIKE $1 OR COALESCE(mj.department, '') ILIKE $1 OR COALESCE(mj.role_title, '') ILIKE $1 OR COALESCE(mj.location, '') ILIKE $1 OR mj.title ILIKE $2)
             ORDER BY mj.id DESC LIMIT 6`,
            [likeQuery, rawLikeQuery]
          ).catch(() => ({ rows: [] })),
          db.query(
            `SELECT sjp.id, sjp.title, sjp.slug, sjp.department, sjp.employment_type, sjp.work_mode, sjp.location, sjp.salary_range, ip.name AS company_name
             FROM staff_job_postings sjp
             LEFT JOIN institution_profiles ip ON ip.id = sjp.institution_id
             WHERE LOWER(COALESCE(sjp.status, 'active')) IN ('active', 'open')
               AND (sjp.title ILIKE $1 OR COALESCE(sjp.department, '') ILIKE $1 OR COALESCE(sjp.location, '') ILIKE $1 OR sjp.title ILIKE $2)
             ORDER BY sjp.id DESC LIMIT 6`,
            [likeQuery, rawLikeQuery]
          ).catch(() => ({ rows: [] })),
        ]);
        return [...sjpRes.rows, ...mjRes.rows].slice(0, 8).map((r: any) => ({
          id: r.id,
          title: r.title,
          subtitle: [r.company_name, r.employment_type || r.work_mode, r.location, r.salary_range].filter(Boolean).join(" • "),
          href: buildJobSeoUrl(r),
          listingHref: buildJobSeoUrl(r),
          type: "job",
        }));
      } catch (err) {
        console.error("Jobs search query error:", err);
        return [];
      }
    })();

    // 8. Search Vertical Business Records (property, vehicles, events, dishes, rooms)
    const searchRecordsForType = async (recordType: string, routeBase: string, modeId: string) => {
      if (!isModeAllowed(modeId)) return [];
      try {
        const res = await db.query(
          `SELECT br.id, br.title, br.slug, br.price, br.city, br.locality, br.image_url, bp.name AS business_name
           FROM business_records br
           LEFT JOIN business_profiles bp ON bp.id = br.business_id
           WHERE br.record_type = $3
             AND COALESCE(br.is_deleted, FALSE) = FALSE
             AND COALESCE(br.is_active, TRUE) = TRUE
             AND (br.title ILIKE $1 OR COALESCE(br.description, '') ILIKE $1 OR COALESCE(br.city, '') ILIKE $1 OR br.title ILIKE $2)
           ORDER BY br.id DESC LIMIT 8`,
          [likeQuery, rawLikeQuery, recordType]
        );
        return res.rows.map((r: any) => ({
          id: r.id,
          title: r.title,
          price: r.price,
          subtitle: [r.business_name, r.locality || r.city].filter(Boolean).join(" • "),
          image_url: r.image_url,
          href: `/${routeBase}/${r.slug || r.id}`,
          listingHref: `/${routeBase}/${r.slug || r.id}`,
          type: recordType,
        }));
      } catch (err) {
        console.error(`Search ${recordType} error:`, err);
        return [];
      }
    };

    const [
      businesses,
      professionals,
      products,
      services,
      categories,
      courses,
      institutes,
      teachers,
      practice,
      notes,
      masterRecords,
      jobs,
      properties,
      vehicles,
      events,
      dishes,
      rooms,
    ] = await Promise.all([
      isModeAllowed("places") ? businessesPromise : Promise.resolve([]),
      isModeAllowed("professionals") ? professionalsPromise : Promise.resolve([]),
      isModeAllowed("products") ? productsPromise : Promise.resolve([]),
      isModeAllowed("services", "finance") ? servicesPromise : Promise.resolve([]),
      categoriesPromise,
      isModeAllowed("courses") ? coursesPromise : Promise.resolve([]),
      isModeAllowed("courses") ? institutesPromise : Promise.resolve([]),
      isModeAllowed("courses", "professionals") ? teachersPromise : Promise.resolve([]),
      isModeAllowed("courses") ? practicePromise : Promise.resolve([]),
      isModeAllowed("courses") ? notesPromise : Promise.resolve([]),
      masterRecordsPromise,
      jobsPromise,
      searchRecordsForType("property", "properties", "property"),
      searchRecordsForType("vehicle", "vehicles", "vehicles"),
      searchRecordsForType("event", "events", "events"),
      searchRecordsForType("dish", "dishes", "food"),
      searchRecordsForType("room", "rooms", "accommodation"),
    ]);

    const mergedProducts = isModeAllowed("products")
      ? [...products, ...masterRecords].slice(0, 12)
      : [];
    const mergedServices = isModeAllowed("services", "finance")
      ? [...services, ...(activeIntentCfg?.id === "services" ? masterRecords : [])].slice(0, 12)
      : [];
    const mergedCourses = isModeAllowed("courses")
      ? [...courses, ...(activeIntentCfg?.id === "courses" ? masterRecords : [])].slice(0, 12)
      : [];
    const mergedJobs = isModeAllowed("jobs")
      ? [...jobs, ...(activeIntentCfg?.id === "jobs" ? masterRecords : [])].slice(0, 12)
      : [];

    const totalCount =
      businesses.length +
      professionals.length +
      mergedProducts.length +
      mergedServices.length +
      categories.length +
      mergedCourses.length +
      institutes.length +
      teachers.length +
      practice.length +
      notes.length +
      mergedJobs.length +
      properties.length +
      vehicles.length +
      events.length +
      dishes.length +
      rooms.length;

    return NextResponse.json(
      {
        success: true,
        active_mode: activeIntentCfg?.id ?? null,
        results: {
          businesses,
          professionals,
          products: mergedProducts,
          services: mergedServices,
          categories,
          courses: mergedCourses,
          institutes,
          teachers,
          practice,
          notes,
          jobs: mergedJobs,
          properties,
          vehicles,
          events,
          dishes,
          rooms,
        },
        intent: activeIntentCfg
          ? {
              category: activeIntentCfg.discoveryType,
              targetRoute: activeIntentCfg.exploreHref,
              cleanQuery: rawQuery,
              isIntentDetected: true,
            }
          : intent,
        total: totalCount,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("GET /api/public/search error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to perform universal search" },
      { status: 500 }
    );
  }
}
