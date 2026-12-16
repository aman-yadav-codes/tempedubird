import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { extractIdFromSlug, buildBusinessSeoUrl, slugify } from "@/lib/utils/seo-slug";
import { PublicBusinessProfileClient } from "@/components/profile/public-business-profile-client";
import { filterListingsByBusinessCategory } from "@/lib/utils/business-vertical-filter";
import { getAllCompanyFaqs, getCompanyPaymentMethods } from "@/lib/queries/company";
import { resolveScopedSeoMetaTags } from "@/lib/seo/metadata";
import { findSeoTextContentForUrl } from "@/lib/db/ensure-seo-text-content";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { fetchBusinessTeamMembers } from "@/lib/queries/business-team";
import { fetchNearbySimilarBusinesses } from "@/lib/queries/nearby-businesses";
import { resolveCategoryForBusinessType } from "@/lib/auth/business-type-matcher";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }> | { id: string };
}

export const fetchBusinessFullData = cache(async (idOrSlug: string, preferredCategorySlug?: string) => {
  try {
    const rawParam = String(idOrSlug || "").trim();
    const prefCat = slugify(preferredCategorySlug || "");
    const explicitBpMatch = /^bp:(\d+)$/i.exec(rawParam);
    const explicitIpMatch = /^ip:(\d+)$/i.exec(rawParam);
    const explicitBpId = explicitBpMatch ? Number(explicitBpMatch[1]) : 0;
    const explicitIpId = explicitIpMatch ? Number(explicitIpMatch[1]) : 0;
    const cleanParam = explicitBpMatch || explicitIpMatch ? "" : rawParam;
    const { id: numId } = cleanParam ? extractIdFromSlug(cleanParam) : { id: 0 };
    const isStrictIdLookup = Boolean(
      cleanParam &&
        (/^\d+$/.test(cleanParam) ||
          /^\d+-/.test(cleanParam) ||
          /^business-\d+$/i.test(cleanParam))
    );

    const bpSelectSql = `SELECT
        bp.*,
        c.name AS category_name,
        c.slug AS category_slug,
        sc.name AS subcategory_name,
        sc.slug AS subcategory_slug,
        COALESCE(
          (
            SELECT ARRAY_AGG(sx.name ORDER BY arr.ord)
            FROM unnest(COALESCE(bp.subcategory_ids, '{}'::int[])) WITH ORDINALITY AS arr(sub_id, ord)
            JOIN categories sx ON sx.id = arr.sub_id AND COALESCE(sx.is_deleted, FALSE) = FALSE
          ),
          '{}'::text[]
        ) AS subcategory_names,
        COALESCE(bp.founder_name, ip.founder_name, u.full_name) AS owner_name,
        COALESCE(bp.founder_title, ip.founder_title, 'Founder & Business Owner') AS owner_designation,
        COALESCE(bp.founder_image_url, ip.founder_image_url, u.avatar_url) AS owner_image_url,
        COALESCE(bp.founder_image_url, ip.founder_image_url, u.avatar_url) AS founder_image_url,
        COALESCE(bp.phone, ip.phone, u.phone) AS owner_phone,
        COALESCE(bp.whatsapp, bp.phone, ip.phone, u.phone) AS owner_whatsapp,
        COALESCE(bp.email, ip.email, u.email) AS owner_email,
        COALESCE(bp.founder_about, ip.founder_about) AS owner_about,
        COALESCE(bp.founder_about, ip.founder_about) AS founder_about,
        COALESCE(bp.founder_name, ip.founder_name) AS founder_name,
        COALESCE(bp.founder_title, ip.founder_title) AS founder_title,
        COALESCE(bp.mission, ip.mission) AS mission,
        COALESCE(bp.vision, ip.vision) AS vision,
        COALESCE(bp.goal, ip.goal) AS goal
      FROM business_profiles bp
      LEFT JOIN categories c ON c.id = bp.category_id
      LEFT JOIN categories sc ON sc.id = bp.subcategory_id
      LEFT JOIN institution_profiles ip ON ip.id = bp.institution_profile_id
      LEFT JOIN users u ON u.id = bp.user_id`;

    // 1. Explicit target resolution (bp:<id> or ip:<id>) prevents cross-table PK collisions
    let business: any = null;

    if (explicitBpId > 0) {
      const explicitBpRes = await db.query(
        `${bpSelectSql}
         WHERE bp.id = $1
           AND COALESCE(bp.is_active, TRUE) = TRUE
         LIMIT 1`,
        [explicitBpId]
      );
      business = explicitBpRes.rows[0] ?? null;
    } else if (explicitIpId > 0) {
      const linkedBpRes = await db.query(
        `${bpSelectSql}
         WHERE bp.institution_profile_id = $1
           AND COALESCE(bp.is_active, TRUE) = TRUE
         ORDER BY bp.id DESC
         LIMIT 1`,
        [explicitIpId]
      );
      business = linkedBpRes.rows[0] ?? null;
    }

    // 2. Exact slug lookup across business_profiles, then institution_profiles
    if (!business && cleanParam && !/^\d+$/.test(cleanParam)) {
      const exactBpRes = await db.query(
        `${bpSelectSql}
         WHERE LOWER(bp.slug) = LOWER($1)
           AND COALESCE(bp.is_active, TRUE) = TRUE
         ORDER BY (CASE WHEN $2 <> '' AND (LOWER(COALESCE(c.slug, '')) = $2 OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(c.name, '')), '[^a-z0-9]+', '-', 'g')) = $2) THEN 0 ELSE 1 END),
           (bp.institution_profile_id IS NOT NULL) DESC, (bp.user_id IS NOT NULL) DESC, bp.id DESC
         LIMIT 1`,
        [cleanParam, prefCat]
      );
      business = exactBpRes.rows[0] ?? null;

      if (!business) {
        // Fallback: exact slugified business name match (including stripped trailing -N legacy suffix) or unambiguous legacy token match
        const normParam = slugify(cleanParam);
        const strippedNumParam = normParam.replace(/-\d+$/, "");
        const paramTokens = normParam.split("-").filter((t) => t.length >= 3 && !["and", "the", "for", "pvt", "ltd"].includes(t));
        const nameMatchRes = await db.query(
          `${bpSelectSql}
           WHERE COALESCE(bp.is_active, TRUE) = TRUE
             AND (
               TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(REPLACE(COALESCE(bp.name, ''), '''', ''), '&', '')), '[^a-z0-9]+', '-', 'g')) IN ($1, $3)
               OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(REPLACE(COALESCE(bp.name, ''), '''', ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')) IN ($1, $3)
             )
           ORDER BY (CASE WHEN $2 <> '' AND (LOWER(COALESCE(c.slug, '')) = $2 OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(c.name, '')), '[^a-z0-9]+', '-', 'g')) = $2) THEN 0 ELSE 1 END),
             (bp.institution_profile_id IS NOT NULL) DESC, bp.id ASC
           LIMIT 1`,
          [normParam, prefCat, strippedNumParam || normParam]
        );
        business = nameMatchRes.rows[0] ?? null;

        if (!business && paramTokens.length >= 2) {
          const likeClauses = paramTokens.map((_, idx) => `bp.name ILIKE $${idx + 2}`).join(" AND ");
          const tokenRes = await db.query(
            `${bpSelectSql}
             WHERE COALESCE(bp.is_active, TRUE) = TRUE
               AND ${likeClauses}
             ORDER BY (CASE WHEN $1 <> '' AND (LOWER(COALESCE(c.slug, '')) = $1 OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(c.name, '')), '[^a-z0-9]+', '-', 'g')) = $1) THEN 0 ELSE 1 END),
               LENGTH(bp.name) ASC, bp.id DESC
             LIMIT 2`,
            [prefCat, ...paramTokens.map((t) => `%${t}%`)]
          );
          if (tokenRes.rows.length === 1 || prefCat) {
            business = tokenRes.rows[0] ?? null;
          }
        }
      }

      if (!business) {
        // Check exact institution_profiles slug and prefer its linked business_profiles row if one exists
        const instSlugCheck = await db.query<{ id: number }>(
          `SELECT id FROM institution_profiles
           WHERE LOWER(slug) = LOWER($1)
             AND COALESCE(is_deleted, FALSE) = FALSE
             AND COALESCE(is_active, TRUE) = TRUE
           LIMIT 1`,
          [cleanParam]
        );
        if (instSlugCheck.rows[0]?.id) {
          const matchedInstId = Number(instSlugCheck.rows[0].id);
          const linkedBpRes = await db.query(
            `${bpSelectSql}
             WHERE bp.institution_profile_id = $1
               AND COALESCE(bp.is_active, TRUE) = TRUE
             ORDER BY bp.id DESC
             LIMIT 1`,
            [matchedInstId]
          );
          business = linkedBpRes.rows[0] ?? null;
        }
      }
    }

    // 3. Numeric ID lookup ONLY when strict ID pattern is used (prefer business_profiles.id, then linked institution_profile_id)
    if (!business && !explicitBpId && !explicitIpId && isStrictIdLookup && numId > 0) {
      const idBpRes = await db.query(
        `${bpSelectSql}
         WHERE (bp.id = $1 OR bp.institution_profile_id = $1)
           AND COALESCE(bp.is_active, TRUE) = TRUE
         ORDER BY (bp.id = $1) DESC, (bp.institution_profile_id = $1) DESC, (bp.user_id IS NOT NULL) DESC, bp.id DESC
         LIMIT 1`,
        [numId]
      );
      business = idBpRes.rows[0] ?? null;
    }

    if (!business && !explicitBpId) {
      // Fallback: resolve standalone institution_profiles directly into the unified storefront layout
      const instTargetSlug = explicitIpId > 0 ? "" : cleanParam;
      const instStrictId = explicitIpId > 0 ? true : isStrictIdLookup;
      const instTargetId = explicitIpId > 0 ? explicitIpId : numId || -1;
      const instRes = await db.query(
        `SELECT
          ip.id,
          ip.id AS institution_profile_id,
          ip.created_by AS user_id,
          ip.name,
          ip.slug,
          it.id AS institution_type_id,
          it.name AS institution_type_name,
          it.slug AS institution_type_slug,
          it.name AS business_type,
          ist.name AS subcategory_name,
          ist.slug AS subcategory_slug,
          ip.phone,
          ip.email,
          ip.website,
          ip.about,
          ip.established_year,
          ip.mission,
          ip.vision,
          ip.goal,
          ip.founder_name,
          ip.founder_title,
          ip.founder_image_url,
          ip.founder_about,
          COALESCE(ip.founder_name, u.full_name) AS owner_name,
          COALESCE(ip.founder_title, 'Founder & Director') AS owner_designation,
          COALESCE(ip.founder_image_url, u.avatar_url) AS owner_image_url,
          COALESCE(ip.phone, u.phone) AS owner_phone,
          COALESCE(ip.phone, u.phone) AS whatsapp,
          COALESCE(ip.phone, u.phone) AS owner_whatsapp,
          COALESCE(ip.email, u.email) AS owner_email,
          COALESCE(ip.founder_about, ip.about) AS owner_about,
          l.city,
          COALESCE(l.area, l.name) AS locality,
          l.state,
          l.address,
          l.pincode AS postal_code,
          l.latitude,
          l.longitude,
          'IN'::text AS country_code,
          TRUE AS is_verified,
          COALESCE(ip.updated_at, ip.created_at) AS verified_at,
          ip.is_active,
          COALESCE(
            NULLIF(TRIM(ip.logo_url), ''),
            (SELECT m.url FROM institution_media m
             WHERE m.institution_id = ip.id AND COALESCE(m.is_deleted, FALSE) = FALSE
               AND LOWER(COALESCE(m.media_type, '')) = 'logo' AND m.url IS NOT NULL AND m.url <> ''
             ORDER BY m.sort_order ASC, m.id ASC LIMIT 1)
          ) AS logo_url,
          (SELECT m.url FROM institution_media m
           WHERE m.institution_id = ip.id AND COALESCE(m.is_deleted, FALSE) = FALSE
             AND LOWER(COALESCE(m.media_type, '')) IN ('banner', 'cover', 'hero') AND m.url IS NOT NULL AND m.url <> ''
           ORDER BY m.sort_order ASC, m.id ASC LIMIT 1) AS banner_url
         FROM institution_profiles ip
         LEFT JOIN institution_types it ON it.id = ip.institution_type_id
         LEFT JOIN institution_subtypes ist ON ist.id = ip.institution_subtype_id
         LEFT JOIN locations l ON l.id = ip.location_id
         LEFT JOIN users u ON u.id = ip.created_by
         WHERE (
           ($1 <> '' AND LOWER(ip.slug) = LOWER($1))
           OR ($2::boolean = TRUE AND $3 > 0 AND ip.id = $3)
         )
           AND COALESCE(ip.is_deleted, FALSE) = FALSE
           AND COALESCE(ip.is_active, TRUE) = TRUE
         ORDER BY ($1 <> '' AND LOWER(ip.slug) = LOWER($1)) DESC, ip.id DESC
         LIMIT 1`,
        [instTargetSlug, instStrictId, instTargetId]
      );

      if (instRes.rows.length > 0) {
        const instRow = instRes.rows[0];
        let matchedCat: { id: number; name: string; slug: string } | null = null;
        if (instRow.institution_type_id) {
          const [typesRes, rootCatsRes] = await Promise.all([
            db.query<{ id: number; name: string; slug: string }>(
              `SELECT id, name, slug FROM institution_types WHERE COALESCE(is_deleted, false) = false`,
            ),
            db.query<{ id: number; name: string; slug: string }>(
              `SELECT id, name, slug FROM categories WHERE parent_id IS NULL AND category_type = 'business' AND COALESCE(is_deleted, false) = false AND COALESCE(is_active, true) = true`,
            ),
          ]);
          const allTypes = typesRes.rows.map((t) => ({ id: Number(t.id), name: t.name, slug: t.slug }));
          const targetType = allTypes.find((t) => t.id === Number(instRow.institution_type_id));
          matchedCat = resolveCategoryForBusinessType(
            targetType,
            rootCatsRes.rows.map((c) => ({ id: Number(c.id), name: c.name, slug: c.slug })),
            allTypes,
          );
        }

        business = {
          ...instRow,
          is_institution_only: true,
          category_id: matchedCat?.id ?? null,
          category_name: matchedCat?.name ?? instRow.institution_type_name ?? "Business",
          category_slug: matchedCat?.slug ?? instRow.institution_type_slug ?? null,
          subcategory_id: null,
        };
      } else if (cleanParam) {
        // Check if it's a professional profile by mistake (only allow numeric ID fallback for strict ID lookups)
        const profCheck = await db.query(
          `SELECT slug, id FROM professional_profiles
           WHERE (LOWER(slug) = LOWER($1) OR ($2::boolean = TRUE AND $3 > 0 AND id = $3))
             AND COALESCE(is_active, TRUE) = TRUE
           LIMIT 1`,
          [cleanParam, isStrictIdLookup, numId || -1]
        );
        if (profCheck.rows.length > 0) {
          return {
            redirectTo: `/professional/${profCheck.rows[0].slug || profCheck.rows[0].id}`,
          };
        }
        return null;
      }
    }

    if (!business) {
      return null;
    }

    const isInstOnly = Boolean(business.is_institution_only);
    const bizId = isInstOnly ? -1 : Number(business.id || -1);
    const instId = isInstOnly
      ? Number(business.id || -1)
      : Number(business.institution_profile_id || -1);
    const userId = business.user_id ? Number(business.user_id) : -1;

    // 2. Concurrently fetch products, services, professionals, reviews, courses, jobs, gallery, packages, records
    const [
      productsSettled,
      servicesSettled,
      professionalsSettled,
      reviewsSettled,
      coursesSettled,
      jobsSettled,
      gallerySettled,
      packagesSettled,
      recordsSettled,
      branchesSettled,
      bizProductsSettled,
      bizServicesSettled,
      bizCoursesSettled,
      masterProductsSettled,
      masterServicesSettled,
    ] = await Promise.allSettled([
      // Products: Query store products first, falling back to / unioning master_products
      db.query(
        `SELECT
          p.id,
          p.title AS name,
          p.slug,
          COALESCE(mp.brand, 'Generic') AS brand,
          b.name AS brand_name,
          p.price AS regular_price,
          p.sale_price AS discounted_price,
          COALESCE(p.sale_price, p.price, 0) AS price,
          'INR' AS currency,
          COALESCE(p.image_url, mp.default_image_url) AS default_image_url,
          mp.images,
          p.description,
          COALESCE(p.unit, 'piece') AS unit_of_measurement,
          COALESCE(p.unit, 'piece') AS unit,
          COALESCE(p.unit_quantity, 1) AS unit_quantity,
          COALESCE(pc.name, p.category, c.name, 'General') AS category_name,
          sc.name AS subcategory_name,
          p.stock_quantity,
          p.branch_id,
          p.branch_name
        FROM products p
        LEFT JOIN product_categories pc ON pc.id = p.category_id
        LEFT JOIN master_products mp ON mp.id = p.master_product_id
        LEFT JOIN brands b ON b.id = mp.brand_id
        LEFT JOIN categories c ON c.id = mp.category_id
        LEFT JOIN categories sc ON sc.id = mp.subcategory_id
        WHERE (
          ($1 > 0 AND p.business_profile_id = $1)
          OR ($2 > 0 AND (p.institution_id = $2 OR p.business_profile_id = $2))
          OR ($3 > 0 AND p.created_by IS NOT NULL AND p.created_by = $3 AND p.business_profile_id IS NULL AND p.institution_id IS NULL)
        )
          AND LOWER(COALESCE(p.status, 'active')) IN ('active', 'published', 'available')
        ORDER BY p.id DESC`,
        [bizId, instId, userId]
      ),

      // Services: Query store services
      db.query(
        `SELECT
          s.id,
          s.title AS name,
          s.slug,
          COALESCE(s.pricing_model, 'fixed_price') AS pricing_model,
          s.price AS regular_price,
          s.sale_price AS discounted_price,
          COALESCE(s.sale_price, s.price, 0) AS price,
          'INR' AS currency,
          COALESCE(s.image_url, ms.default_image_url) AS default_image_url,
          ms.images,
          s.description,
          COALESCE(s.duration_minutes || ' mins', ms.estimated_duration, '30 mins') AS estimated_duration,
          COALESCE(s.service_location, ms.service_location, 'At Center') AS service_location,
          COALESCE(sc.name, s.category, c.name, 'General') AS category_name,
          COALESCE(s_cat.category_type, c.category_type) AS service_category_type,
          COALESCE(sc.slug, s_cat.slug, c.slug, '') AS service_category_slug,
          ssc.name AS subcategory_name,
          s.branch_id,
          s.branch_name
        FROM services s
        LEFT JOIN service_categories sc ON sc.id = s.category_id
        LEFT JOIN categories s_cat ON s_cat.id = s.category_id
        LEFT JOIN master_services ms ON ms.id = s.master_service_id
        LEFT JOIN categories c ON c.id = ms.category_id
        LEFT JOIN categories ssc ON ssc.id = ms.subcategory_id
        WHERE (
          ($1 > 0 AND s.business_profile_id = $1)
          OR ($2 > 0 AND (s.institution_id = $2 OR s.business_profile_id = $2))
          OR ($3 > 0 AND s.created_by IS NOT NULL AND s.created_by = $3 AND s.business_profile_id IS NULL AND s.institution_id IS NULL)
        )
          AND LOWER(COALESCE(s.status, 'active')) IN ('active', 'published', 'available')
        ORDER BY s.id DESC`,
        [bizId, instId, userId]
      ),

      // Team resolved dynamically via fetchBusinessTeamMembers below
      Promise.resolve({ rows: [] as any[] }),

      // Reviews: Platform Reviews
      db.query(
        `SELECT
          pr.id,
          pr.title,
          pr.comment AS review,
          pr.rating,
          pr.created_at,
          COALESCE(u.full_name, 'Verified Customer') AS user_name
        FROM platform_reviews pr
        LEFT JOIN users u ON u.id = pr.author_user_id
        WHERE (
          ($1 > 0 AND pr.business_id = $1)
          OR ($2 > 0 AND pr.business_id = $2 AND NOT EXISTS (
            SELECT 1 FROM business_profiles bpx WHERE bpx.id = $2 AND COALESCE(bpx.institution_profile_id, -1) <> $2
          ))
        )
          AND (pr.status = 'approved' OR pr.status = 'active' OR pr.status IS NULL)
        ORDER BY pr.id DESC
        LIMIT 20`,
        [bizId, instId]
      ),

      // Courses: Inherited / Created Institution & Business Courses
      db.query(
        `SELECT
          ic.id,
          COALESCE(ic.course_name, mc.name) AS name,
          COALESCE(ic.slug, mc.slug, 'course-' || ic.id) AS slug,
          COALESCE(ic.code, mc.code) AS code,
          COALESCE(ic.description, mc.description) AS description,
          COALESCE(mc.duration_value, 1) AS duration_value,
          COALESCE(mc.duration_unit, 'Year') AS duration_unit,
          COALESCE(ic.thumbnail_url, mc.thumbnail_url) AS thumbnail_url,
          COALESCE(ic.icon_url, mc.icon_url) AS icon_url,
          COALESCE(ic.board_or_university, mc.university_name) AS university_name,
          COALESCE(mc.authority_type, 'Accredited Program') AS authority_type,
          COALESCE(c.name, mc_cat.name, 'Academic & Certification') AS category_name,
          COALESCE(ic.seats_available, mc.seats_available, 60) AS seats_available,
          COALESCE(ic.fee_amount, 0) AS fee_amount,
          ic.price AS price_text,
          ic.branch_id,
          ic.branch_name
        FROM institution_courses ic
        LEFT JOIN master_courses mc ON mc.id = ic.master_course_id
        LEFT JOIN categories c ON c.id = ic.category_id
        LEFT JOIN categories mc_cat ON mc_cat.id = mc.category_id
        WHERE (
          ($1 > 0 AND ic.business_profile_id = $1)
          OR ($2 > 0 AND (ic.institution_id = $2 OR ic.business_profile_id = $2))
        )
          AND COALESCE(ic.is_active, TRUE) = TRUE
        ORDER BY ic.id DESC
        LIMIT 100`,
        [bizId, instId]
      ),

      // Jobs: Store & Staff Job Postings
      db.query(
        `SELECT
          sjp.id,
          sjp.title,
          COALESCE(sjp.slug, 'job-' || sjp.id) AS slug,
          sjp.department,
          sjp.employment_type,
          sjp.experience_level,
          sjp.work_mode,
          sjp.location,
          sjp.salary_range,
          sjp.openings_count,
          sjp.description,
          sjp.requirements,
          sjp.benefits,
          sjp.status,
          sjp.created_at,
          sjp.branch_id,
          sjp.branch_name,
          COALESCE(sjp.department, 'Store Operations') AS category_name
        FROM staff_job_postings sjp
        WHERE (
          ($1 > 0 AND sjp.business_profile_id = $1)
          OR ($2 > 0 AND (sjp.institution_id = $2 OR sjp.business_profile_id = $2))
          OR ($3 > 0 AND sjp.created_by IS NOT NULL AND sjp.created_by = $3 AND sjp.business_profile_id IS NULL AND sjp.institution_id IS NULL)
        )
          AND LOWER(COALESCE(sjp.status, 'active')) IN ('active', 'published', 'open')
        ORDER BY sjp.id DESC
        LIMIT 50`,
        [bizId, instId, userId]
      ),

      // Gallery Media: Photos & Showcases from institution_media
      db.query(
        `SELECT
          m.id,
          m.url,
          COALESCE(NULLIF(m.title, ''), 'Showcase Photo') AS title,
          COALESCE(m.description, '') AS description,
          COALESCE(gc.name, m.category, 'Photo Gallery') AS category
        FROM institution_media m
        LEFT JOIN institution_gallery_categories gc ON gc.id = m.category_id
        WHERE ($1 > 0 AND m.institution_id = $1)
          AND COALESCE(m.is_deleted, FALSE) = FALSE
          AND m.url IS NOT NULL AND m.url <> ''
          AND m.media_type != 'logo'
        ORDER BY m.sort_order ASC, m.id DESC
        LIMIT 50`,
        [instId]
      ),

      // Packages: Platform Admin Packages from sales_packages
      db.query(
        `SELECT
          id,
          name,
          package_for,
          COALESCE(package_for_types, '[]'::jsonb) AS package_for_types,
          CAST(price AS DOUBLE PRECISION) AS price,
          price_unit,
          CAST(price_monthly AS DOUBLE PRECISION) AS price_monthly,
          CAST(price_yearly AS DOUBLE PRECISION) AS price_yearly,
          CAST(price_once AS DOUBLE PRECISION) AS price_once,
          CAST(storage_limit_gb AS DOUBLE PRECISION) AS storage_limit_gb,
          validity_count,
          validity_unit,
          description,
          is_active,
          created_at
        FROM sales_packages
        WHERE COALESCE(is_deleted, FALSE) = FALSE
          AND is_active = TRUE
        ORDER BY id ASC
        LIMIT 50`
      ),

      // Business Records (Properties, Vehicles, Events, Dishes, Rooms)
      db.query(
        `SELECT 
          br.*,
          cat.name as category_name,
          subcat.name as subcategory_name,
          COALESCE(br.featured_image, (SELECT brm.url FROM business_record_media brm WHERE brm.record_id = br.id LIMIT 1)) as image_url,
          CASE br.vertical_code
            WHEN 'vehicles' THEN row_to_json(vd)
            WHEN 'properties' THEN row_to_json(pd)
            WHEN 'restaurants' THEN row_to_json(d)
            WHEN 'hotels' THEN row_to_json(hr)
            WHEN 'events' THEN row_to_json(ev)
            ELSE NULL
          END as details
        FROM business_records br
        LEFT JOIN master_records cat ON cat.id = br.category_id
        LEFT JOIN master_records subcat ON subcat.id = br.subcategory_id
        LEFT JOIN vehicle_details vd ON vd.record_id = br.id
        LEFT JOIN property_details pd ON pd.record_id = br.id
        LEFT JOIN dishes d ON d.record_id = br.id
        LEFT JOIN hotel_rooms hr ON hr.record_id = br.id
        LEFT JOIN events ev ON ev.record_id = br.id
        WHERE (
          ($1 > 0 AND br.business_id = $1)
          OR ($2 > 0 AND (br.business_id = $2 OR br.institution_id = $2))
          OR ($3 > 0 AND br.created_by = $3 AND br.business_id IS NULL AND br.institution_id IS NULL)
        )
          AND COALESCE(br.is_deleted, FALSE) = FALSE
          AND COALESCE(br.is_active, TRUE) = TRUE
          AND LOWER(COALESCE(br.status, 'published')) IN ('published', 'active', 'available', 'open')
        ORDER BY br.id DESC`,
        [bizId, instId, userId]
      ),

      // Platform / Institution Branches
      db.query(
        `SELECT id, branch_name AS name, city, state, locality, pincode AS postal_code,
                COALESCE(NULLIF(TRIM(country_code), ''), 'IN') AS country_code,
                address, latitude, longitude, map_url, phone, email, manager_name,
                branch_type, is_headquarters AS is_main
         FROM platform_branches
         WHERE (
           ($1 > 0 AND business_id = $1)
           OR ($2 > 0 AND (institution_id = $2 OR business_id = $2))
         )
           AND COALESCE(status, 'active') = 'active'
         ORDER BY is_headquarters DESC, id ASC`,
        [bizId, instId]
      ),

      // Legacy / Vertical business_products
      db.query(
        `SELECT
          bp_item.id,
          COALESCE(NULLIF(TRIM(bp_item.custom_name), ''), mp.name, 'Product #' || bp_item.id) AS name,
          COALESCE(mp.slug, 'product-' || bp_item.id) AS slug,
          COALESCE(mp.brand, 'Generic') AS brand,
          NULL AS brand_name,
          COALESCE(bp_item.price, 0) AS regular_price,
          NULL AS discounted_price,
          COALESCE(bp_item.price, 0) AS price,
          COALESCE(bp_item.currency, 'INR') AS currency,
          COALESCE(bp_item.custom_image_url, mp.default_image_url) AS default_image_url,
          COALESCE(bp_item.additional_images, mp.images) AS images,
          COALESCE(bp_item.custom_description, mp.description) AS description,
          COALESCE(bp_item.unit, 'piece') AS unit_of_measurement,
          COALESCE(bp_item.unit, 'piece') AS unit,
          COALESCE(bp_item.unit_quantity, 1) AS unit_quantity,
          COALESCE(c.name, 'General') AS category_name,
          NULL AS subcategory_name,
          COALESCE(bp_item.inventory_count, 0) AS stock_quantity,
          NULL AS branch_id,
          NULL AS branch_name
         FROM business_products bp_item
         LEFT JOIN master_products mp ON mp.id = bp_item.master_product_id
         LEFT JOIN categories c ON c.id = mp.category_id
         WHERE (
           ($1 > 0 AND (bp_item.business_profile_id = $1 OR bp_item.business_id = $1))
           OR ($2 > 0 AND (bp_item.business_id = $2 OR bp_item.business_profile_id = $2))
         )
           AND COALESCE(bp_item.is_available, TRUE) = TRUE
         ORDER BY bp_item.id DESC
         LIMIT 100`,
        [bizId, instId]
      ),

      // Legacy / Vertical business_services
      db.query(
        `SELECT
          bs.id,
          COALESCE(NULLIF(TRIM(bs.custom_title), ''), ms.name, 'Service #' || bs.id) AS name,
          COALESCE(ms.slug, 'service-' || bs.id) AS slug,
          COALESCE(bs.pricing_model, ms.pricing_model, 'fixed_price') AS pricing_model,
          COALESCE(bs.max_price, bs.price, 0) AS regular_price,
          COALESCE(bs.min_price, bs.price, 0) AS discounted_price,
          COALESCE(bs.price, bs.min_price, 0) AS price,
          COALESCE(bs.currency, 'INR') AS currency,
          COALESCE(bs.custom_image_url, ms.default_image_url) AS default_image_url,
          ms.images,
          COALESCE(bs.custom_description, ms.description) AS description,
          COALESCE(bs.duration_minutes || ' mins', ms.estimated_duration, '30 mins') AS estimated_duration,
          COALESCE(ms.service_location, 'At Center') AS service_location,
          COALESCE(c.name, 'General') AS category_name,
          c.category_type AS service_category_type,
          COALESCE(c.slug, '') AS service_category_slug,
          NULL AS subcategory_name,
          NULL AS branch_id,
          NULL AS branch_name
         FROM business_services bs
         LEFT JOIN master_services ms ON ms.id = bs.master_service_id
         LEFT JOIN categories c ON c.id = ms.category_id
         WHERE (($1 > 0 AND bs.business_id = $1) OR ($2 > 0 AND bs.business_id = $2))
           AND COALESCE(bs.is_active, TRUE) = TRUE
         ORDER BY bs.id DESC
         LIMIT 100`,
        [bizId, instId]
      ),

      // Legacy / Vertical business_courses
      db.query(
        `SELECT
          bc.id,
          bc.course_name AS name,
          'business-course-' || bc.id AS slug,
          NULL AS code,
          bc.description,
          NULL AS duration_value,
          bc.duration AS duration_unit,
          NULL AS thumbnail_url,
          NULL AS icon_url,
          bc.board_or_university AS university_name,
          COALESCE(bc.stream, 'Accredited Program') AS authority_type,
          COALESCE(bc.stream, 'Academic & Certification') AS category_name,
          COALESCE(bc.seats_available, 60) AS seats_available,
          COALESCE(bc.fee_amount, 0) AS fee_amount,
          bc.price AS price_text,
          NULL AS branch_id,
          NULL AS branch_name
         FROM business_courses bc
         WHERE ($2 > 0 AND bc.institution_id = $2)
           AND COALESCE(bc.is_active, TRUE) = TRUE
         ORDER BY bc.id DESC
         LIMIT 100`,
        [bizId, instId]
      ),

      // Master Products directly assigned to this business/institution
      db.query(
        `SELECT
          mp.id,
          mp.name,
          mp.slug,
          COALESCE(mp.brand, 'Generic') AS brand,
          b.name AS brand_name,
          COALESCE(mp.suggested_price, mp.suggested_price_inr, 0) AS regular_price,
          NULL AS discounted_price,
          COALESCE(mp.suggested_price_inr, mp.suggested_price, 0) AS price,
          'INR' AS currency,
          mp.default_image_url,
          COALESCE(mp.additional_images, mp.images) AS images,
          mp.description,
          COALESCE(mp.unit_of_measurement, 'piece') AS unit_of_measurement,
          COALESCE(mp.unit_of_measurement, 'piece') AS unit,
          1 AS unit_quantity,
          COALESCE(c_main.name, c.name, 'General') AS category_name,
          sc.name AS subcategory_name,
          100 AS stock_quantity,
          mp.branch_id,
          mp.branch_name
         FROM master_products mp
         LEFT JOIN brands b ON b.id = mp.brand_id
         LEFT JOIN categories c ON c.id = mp.category_id
         LEFT JOIN categories c_main ON c_main.id = COALESCE(mp.main_category_id, mp.category_id)
         LEFT JOIN categories sc ON sc.id = mp.subcategory_id
         WHERE (
           ($1 > 0 AND mp.business_profile_id = $1)
           OR ($2 > 0 AND (mp.institution_id = $2 OR mp.business_profile_id = $2))
         )
           AND COALESCE(mp.is_active, TRUE) = TRUE
         ORDER BY mp.id DESC
         LIMIT 100`,
        [bizId, instId]
      ),

      // Master Services directly assigned to this business/institution
      db.query(
        `SELECT
          ms.id,
          ms.name,
          ms.slug,
          COALESCE(ms.pricing_model, 'fixed_price') AS pricing_model,
          COALESCE(ms.suggested_price_inr, ms.suggested_min_price, 0) AS regular_price,
          ms.suggested_min_price AS discounted_price,
          COALESCE(ms.suggested_price_inr, ms.suggested_min_price, 0) AS price,
          'INR' AS currency,
          ms.default_image_url,
          ms.images,
          ms.description,
          COALESCE(ms.duration_minutes || ' mins', ms.estimated_duration, '30 mins') AS estimated_duration,
          COALESCE(ms.service_location, 'At Center') AS service_location,
          COALESCE(c_main.name, c.name, 'General') AS category_name,
          c_main.category_type AS service_category_type,
          COALESCE(c_main.slug, c.slug, '') AS service_category_slug,
          ssc.name AS subcategory_name,
          ms.branch_id,
          ms.branch_name
         FROM master_services ms
         LEFT JOIN categories c ON c.id = ms.category_id
         LEFT JOIN categories c_main ON c_main.id = COALESCE(ms.main_category_id, ms.category_id)
         LEFT JOIN categories ssc ON ssc.id = ms.subcategory_id
         WHERE (
           ($1 > 0 AND ms.business_profile_id = $1)
           OR ($2 > 0 AND (ms.institution_id = $2 OR ms.business_profile_id = $2))
         )
           AND COALESCE(ms.is_active, TRUE) = TRUE
         ORDER BY ms.id DESC
         LIMIT 100`,
        [bizId, instId]
      ),
    ]);

    const galleryRows = gallerySettled.status === "fulfilled" ? gallerySettled.value.rows : [];
    business.gallery_media = galleryRows;
    if (galleryRows.length > 0) {
      const mediaUrls = galleryRows.map((r: any) => r.url).filter(Boolean);
      business.gallery_images = Array.from(new Set([...mediaUrls, ...(Array.isArray(business.gallery_images) ? business.gallery_images : [])]));
    }

    // Fallback: only fill fields that are empty or null from legacy platform_company_info
    try {
      const pciRes = await db.query(
        `SELECT * FROM platform_company_info
         WHERE ($2 > 0 AND (institution_id = $2 OR business_id = $2))
            OR ($1 > 0 AND business_id = $1)
         ORDER BY ($2 > 0 AND institution_id = $2) DESC, ($1 > 0 AND business_id = $1) DESC, id DESC
         LIMIT 1`,
        [bizId, instId]
      );
      if (pciRes.rows.length > 0) {
        const pci = pciRes.rows[0];
        if (!business.owner_name && pci.founder_name) business.owner_name = pci.founder_name;
        if (!business.founder_name && pci.founder_name) business.founder_name = pci.founder_name;
        if (!business.owner_designation && pci.founder_title) business.owner_designation = pci.founder_title;
        if (!business.founder_title && pci.founder_title) business.founder_title = pci.founder_title;
        if (!business.owner_about && pci.founder_about) business.owner_about = pci.founder_about;
        if (!business.founder_about && pci.founder_about) business.founder_about = pci.founder_about;
        if (!business.owner_image_url && pci.founder_image_url) business.owner_image_url = pci.founder_image_url;
        if (!business.founder_image_url && pci.founder_image_url) business.founder_image_url = pci.founder_image_url;
        if (!business.name && pci.brand_name) business.name = pci.brand_name;
        if (!business.legal_name && pci.company_name) business.legal_name = pci.company_name;
        if (!business.tagline && pci.tagline) business.tagline = pci.tagline;
        if (!business.registration_no && pci.registration_no) business.registration_no = pci.registration_no;
        if (!business.cin_number && pci.cin_number) business.cin_number = pci.cin_number;
        if (!business.gstin && pci.gstin) business.gstin = pci.gstin;
        if (!business.certified_or_affiliated_with && pci.certified_or_affiliated_with) {
          business.certified_or_affiliated_with = pci.certified_or_affiliated_with;
        }
        if (!business.logo_url && pci.logo_url) business.logo_url = pci.logo_url;
        if (!business.banner_url && pci.banner_url) business.banner_url = pci.banner_url;
        if (!business.about && pci.about) business.about = pci.about;
        if (!business.mission && pci.mission) business.mission = pci.mission;
        if (!business.vision && pci.vision) business.vision = pci.vision;
        if (!business.goal && pci.goal) business.goal = pci.goal;
        if (!business.working_hours && pci.working_hours) business.working_hours = pci.working_hours;
        if (!business.opening_hours && (pci.opening_hours || pci.working_hours)) business.opening_hours = pci.opening_hours || pci.working_hours;
        if (pci.social_links && typeof pci.social_links === "object") {
          business.social_links = { ...pci.social_links, ...(business.social_links || {}) };
        }
        if (!business.established_year && pci.established_year) business.established_year = pci.established_year;
        if (!business.phone && pci.phone) business.phone = pci.phone;
        if (!business.whatsapp && pci.whatsapp) business.whatsapp = pci.whatsapp;
        if (!business.toll_free && pci.toll_free) business.toll_free = pci.toll_free;
        if (!business.email && pci.support_email) business.email = pci.support_email;
        if (!business.website && pci.website_url) business.website = pci.website_url;
        if (!business.address && pci.headquarters_address) business.address = pci.headquarters_address;
        if (!business.city && pci.city) business.city = pci.city;
        if (!business.state && pci.state) business.state = pci.state;
        if (!business.postal_code && pci.pincode) business.postal_code = pci.pincode;
      }
    } catch (e) {
      console.warn("fetchBusinessFullData pci fallback warning:", e);
    }

    // Merge social links saved in company_pages ('social-links') + fetch paymentMethods & faqs
    const faqTargetId = bizId > 0 ? bizId : instId;
    const [socialPageRes, paymentMethods, faqs] = await Promise.all([
      db
        .query(
          `SELECT metadata FROM company_pages
           WHERE slug = 'social-links' AND (($1 > 0 AND business_id = $1) OR ($2 > 0 AND business_id = $2))
           ORDER BY ($1 > 0 AND business_id = $1) DESC LIMIT 1`,
          [bizId, instId]
        )
        .catch(() => ({ rows: [] as any[] })),
      getCompanyPaymentMethods(db, { businessId: bizId, institutionId: instId, activeOnly: true }).catch(() => []),
      getAllCompanyFaqs(db, true, faqTargetId > 0 ? faqTargetId : undefined).catch(() => []),
    ]);
    const socialMeta = socialPageRes.rows[0]?.metadata;
    if (socialMeta && typeof socialMeta === "object") {
      business.social_links = { ...(business.social_links || {}), ...socialMeta };
      if (!business.whatsapp && typeof socialMeta.whatsapp === "string" && socialMeta.whatsapp.trim()) {
        business.whatsapp = socialMeta.whatsapp.trim();
      }
    }



    const baseProducts = productsSettled.status === "fulfilled" ? productsSettled.value.rows : [];
    const extraBizProducts = bizProductsSettled.status === "fulfilled" ? bizProductsSettled.value.rows : [];
    const extraMasterProducts = masterProductsSettled.status === "fulfilled" ? masterProductsSettled.value.rows : [];
    const mergedProducts = [...baseProducts];
    const seenProductNames = new Set(baseProducts.map((p: any) => String(p.name || "").trim().toLowerCase()));
    for (const bpItem of [...extraBizProducts, ...extraMasterProducts]) {
      const k = String(bpItem.name || "").trim().toLowerCase();
      if (k && !seenProductNames.has(k)) {
        seenProductNames.add(k);
        mergedProducts.push(bpItem);
      }
    }

    const baseServices = servicesSettled.status === "fulfilled" ? servicesSettled.value.rows : [];
    const extraBizServices = bizServicesSettled.status === "fulfilled" ? bizServicesSettled.value.rows : [];
    const extraMasterServices = masterServicesSettled.status === "fulfilled" ? masterServicesSettled.value.rows : [];
    const recordsRows = recordsSettled.status === "fulfilled" ? recordsSettled.value.rows : [];
    const mapRecordRow = (r: any) => ({
      ...r,
      ...(r.details || {}),
      image_url: r.image_url || r.featured_image || null,
    });
    const healthcareServices = recordsRows
      .filter((r: any) => r.vertical_code === "healthcare")
      .map((r: any) => {
        const mapped = mapRecordRow(r);
        return {
          ...mapped,
          name: mapped.title || mapped.name || "Medical Service",
          category_name: mapped.category_name || "Healthcare & Medical",
          default_image_url: mapped.image_url || null,
          pricing_model: "fixed_price",
          estimated_duration: "30 mins",
          service_location: "At Clinic",
        };
      });
    const resolvedServices = [...baseServices];
    const seenServiceNames = new Set(baseServices.map((s: any) => String(s.name || "").trim().toLowerCase()));
    for (const srvItem of [...extraBizServices, ...extraMasterServices, ...healthcareServices]) {
      const k = String(srvItem.name || "").trim().toLowerCase();
      if (k && !seenServiceNames.has(k)) {
        seenServiceNames.add(k);
        resolvedServices.push(srvItem);
      }
    }

    const properties = recordsRows.filter((r: any) => ["properties", "property"].includes(String(r.vertical_code || "").toLowerCase())).map(mapRecordRow);
    const vehicles = recordsRows.filter((r: any) => ["vehicles", "vehicle"].includes(String(r.vertical_code || "").toLowerCase())).map(mapRecordRow);
    const events = recordsRows.filter((r: any) => ["events", "event"].includes(String(r.vertical_code || "").toLowerCase())).map(mapRecordRow);
    const dishes = recordsRows.filter((r: any) => ["restaurants", "restaurant", "dishes", "dish"].includes(String(r.vertical_code || "").toLowerCase())).map(mapRecordRow);
    const rooms = recordsRows.filter((r: any) => ["hotels", "hotel", "rooms", "room"].includes(String(r.vertical_code || "").toLowerCase())).map(mapRecordRow);
    const places = recordsRows.filter((r: any) => ["places", "place"].includes(String(r.vertical_code || "").toLowerCase())).map(mapRecordRow);
    const recordFinance = recordsRows.filter((r: any) => ["finance", "financial"].includes(String(r.vertical_code || "").toLowerCase())).map(mapRecordRow);
    const recordCourses = recordsRows
      .filter((r: any) => ["education", "course", "courses"].includes(String(r.vertical_code || "").toLowerCase()))
      .map((r: any) => {
        const mapped = mapRecordRow(r);
        return {
          ...mapped,
          name: mapped.title || mapped.name || "Course",
          category_name: mapped.category_name || "Education",
          thumbnail_url: mapped.image_url || null,
        };
      });
    const baseCourses = coursesSettled.status === "fulfilled" ? coursesSettled.value.rows : [];
    const extraBizCourses = bizCoursesSettled.status === "fulfilled" ? bizCoursesSettled.value.rows : [];
    const mergedCourses = [...baseCourses];
    const seenCourseNames = new Set(baseCourses.map((c: any) => String(c.name || "").trim().toLowerCase()));
    for (const cItem of [...extraBizCourses, ...recordCourses]) {
      const k = String(cItem.name || "").trim().toLowerCase();
      if (k && !seenCourseNames.has(k)) {
        seenCourseNames.add(k);
        mergedCourses.push(cItem);
      }
    }
    const serviceFinance = resolvedServices.filter((s: any) => {
      const cType = String(s.service_category_type || "").toLowerCase();
      const catText = `${s.service_category_slug || ""} ${s.category_name || ""} ${s.name || ""}`.toLowerCase();
      return cType === "finance" || /\b(financ|tax|loan|insurance|audit|account|invest|wealth|bank)\b/.test(catText);
    });
    const finance = [...recordFinance, ...serviceFinance];

    const [resolvedTeamMembers, nearbyBusinesses] = await Promise.all([
      fetchBusinessTeamMembers(business, Number(business.id || -1), instId, userId),
      fetchNearbySimilarBusinesses(business, 8),
    ]);

    const filteredBundle = filterListingsByBusinessCategory(business, {
      products: mergedProducts,
      services: resolvedServices,
      professionals: resolvedTeamMembers,
      courses: mergedCourses,
      jobs: jobsSettled.status === "fulfilled" ? jobsSettled.value.rows : [],
      packages: packagesSettled.status === "fulfilled" ? packagesSettled.value.rows : [],
      properties,
      vehicles,
      events,
      dishes,
      rooms,
      places,
      finance,
    });

    return {
      business,
      products: filteredBundle.products,
      services: filteredBundle.services,
      professionals: filteredBundle.professionals,
      reviews: reviewsSettled.status === "fulfilled" ? reviewsSettled.value.rows : [],
      courses: filteredBundle.courses,
      jobs: filteredBundle.jobs,
      packages: filteredBundle.packages || [],
      properties: filteredBundle.properties,
      vehicles: filteredBundle.vehicles,
      events: filteredBundle.events,
      dishes: filteredBundle.dishes,
      rooms: filteredBundle.rooms,
      places: filteredBundle.places || [],
      finance: filteredBundle.finance || [],
      branches: branchesSettled.status === "fulfilled" ? branchesSettled.value.rows : [],
      paymentMethods,
      faqs,
      nearbyBusinesses,
    };
  } catch (err: any) {
    console.error("fetchBusinessFullData error:", err?.message || err);
    return null;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  const data = await fetchBusinessFullData(resolvedParams.id);

  if (!data || data.redirectTo || !data.business) {
    return {
      title: "Business Profile | EduBird Marketplace",
    };
  }

  const b = data.business;
  const title = `${b.name} - ${b.category_name || b.business_type || "Business Profile"}`;
  const description = b.about?.slice(0, 160) || `Explore products and services from ${b.name}.`;
  const fallbackMeta: Metadata = {
    title,
    description,
    openGraph: {
      title,
      description,
      images: b.banner_url || b.logo_url ? [{ url: b.banner_url || b.logo_url }] : [],
    },
  };

  const scopeIds = [b.id, b.institution_profile_id].filter(
    (v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0
  );
  const candidatePaths = [
    b.slug ? `/business/${b.slug}` : "",
    `/business/${resolvedParams.id}`,
    "/business/[slug]",
  ].filter(Boolean);

  const resolvedSeo = await resolveScopedSeoMetaTags({
    candidatePaths,
    scopeIds,
    context: {
      site_name: b.name,
      institution_name: b.name,
      city: b.city || undefined,
      area: b.locality || undefined,
      state: b.state || undefined,
      country: b.country_code || undefined,
      category: b.category_name || b.business_type || undefined,
      thumbnail: b.banner_url || b.logo_url || undefined,
      institution_banner: b.banner_url || undefined,
      slug: b.slug || resolvedParams.id,
      id: b.id,
    },
    fallback: fallbackMeta,
  });

  return resolvedSeo || fallbackMeta;
}

export default async function BusinessProfilePage({ params }: Props) {
  const resolvedParams = await params;
  const data = await fetchBusinessFullData(resolvedParams.id);

  if (data?.redirectTo) {
    redirect(data.redirectTo);
  }

  if (!data || !data.business) {
    notFound();
  }

  // Canonical SEO redirect to /business/{category}/{business-slug}
  const canonicalSeoUrl = buildBusinessSeoUrl(data.business);
  const currentPath = `/business/${resolvedParams.id}`;
  if (canonicalSeoUrl && canonicalSeoUrl.toLowerCase() !== currentPath.toLowerCase()) {
    redirect(canonicalSeoUrl);
  }

  const bizScopeIds = [data.business.id, data.business.institution_profile_id].filter(
    (v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0
  );
  const catSlug = slugify(data.business.category_slug || data.business.category_name || "");
  const storefrontPath = canonicalSeoUrl || (data.business.slug ? `/business/${data.business.slug}` : `/business/${resolvedParams.id}`);
  const seoTextContent =
    (await findSeoTextContentForUrl(storefrontPath, bizScopeIds).catch(() => null)) ||
    (await findSeoTextContentForUrl("/", bizScopeIds).catch(() => null));

  return (
    <>
      <PageStructuredData
        payload={{
          pageType: "business",
          url: canonicalSeoUrl || storefrontPath,
          business: data.business,
          reviews: data.reviews || [],
          breadcrumbs: [
            ...(data.business.category_name
              ? [{ name: data.business.category_name, url: catSlug ? `/businesses/${catSlug}` : "/businesses" }]
              : [{ name: "Businesses", url: "/businesses" }]),
            { name: data.business.name, url: canonicalSeoUrl || storefrontPath },
          ],
        }}
      />
      <Suspense fallback={<div className="min-h-screen bg-background animate-pulse" />}>
        <PublicBusinessProfileClient
          business={data.business}
          products={data.products}
          services={data.services}
          professionals={data.professionals}
          reviews={data.reviews}
          courses={data.courses}
          jobs={data.jobs}
          packages={data.packages || []}
          properties={data.properties || []}
          vehicles={data.vehicles || []}
          events={data.events || []}
          dishes={data.dishes || []}
          rooms={data.rooms || []}
          places={data.places || []}
          finance={data.finance || []}
          branches={(data as any).branches || []}
          paymentMethods={(data as any).paymentMethods || []}
          faqs={(data as any).faqs || []}
          nearbyBusinesses={(data as any).nearbyBusinesses || []}
          seoTextContent={seoTextContent}
        />
      </Suspense>
    </>
  );
}

