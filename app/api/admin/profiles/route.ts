import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { ensureVerificationSchema } from "@/lib/db/ensure-verification-schema";

export async function GET(req: Request) {
  try {
    await ensureVerificationSchema();
    const currentUser = await getAuthenticatedUser(req);
    if (!currentUser?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "business";
    const search = searchParams.get("search")?.trim().toLowerCase();
    const country = searchParams.get("country");
    const state = searchParams.get("state");
    const city = searchParams.get("city");
    const categoryId = searchParams.get("categoryId");
    const businessProfileId = searchParams.get("businessProfileId");
    const status = searchParams.get("status");
    const checkDuplicates = searchParams.get("checkDuplicates") === "true";

    // Duplicate Detection Mode (for business profiles)
    if (checkDuplicates) {
      const dups = await db.query(`
        SELECT 
          LOWER(TRIM(name)) as norm_name,
          LOWER(TRIM(COALESCE(city, ''))) as norm_city,
          phone,
          COUNT(*) as count,
          array_agg(id ORDER BY id ASC) as listing_ids,
          array_agg(name ORDER BY id ASC) as listing_names
        FROM business_profiles
        WHERE is_active = TRUE
        GROUP BY norm_name, norm_city, phone
        HAVING COUNT(*) > 1
        ORDER BY count DESC
        LIMIT 50
      `);

      return NextResponse.json({
        success: true,
        duplicates: dups.rows,
      });
    }

    const isPlatformAdmin = isPlatformAdminUser(currentUser);
    const requestedInstParam =
      searchParams.get("institutionId") ||
      searchParams.get("institution_id") ||
      businessProfileId ||
      req.headers.get("x-institution-id") ||
      req.headers.get("x-business-id");
    const parsedRequestedId =
      requestedInstParam && /^\d+$/.test(String(requestedInstParam).trim())
        ? Number(requestedInstParam)
        : null;

    let scopedBizIds: number[] = [];
    let scopedInstIds: number[] = [];
    const scopeToBusiness = !isPlatformAdmin || Boolean(parsedRequestedId);

    if (scopeToBusiness) {
      if (isPlatformAdmin && parsedRequestedId) {
        const bpRes = await db.query(
          `SELECT id, institution_profile_id FROM business_profiles
           WHERE (id = $1 OR institution_profile_id = $1) AND COALESCE(is_deleted, FALSE) = FALSE`,
          [parsedRequestedId]
        );
        scopedBizIds = bpRes.rows.map((r: any) => Number(r.id)).filter((n: number) => Number.isFinite(n));
        scopedInstIds = Array.from(
          new Set(
            [
              parsedRequestedId,
              ...bpRes.rows.map((r: any) => Number(r.institution_profile_id)).filter((n: number) => Number.isFinite(n) && n > 0),
            ]
          )
        );
      } else {
        const bpRes = await db.query(
          `SELECT DISTINCT bp.id, bp.institution_profile_id
           FROM business_profiles bp
           LEFT JOIN institution_memberships im
             ON im.institution_id = bp.institution_profile_id
             AND im.is_active = TRUE
             AND COALESCE(im.is_deleted, FALSE) = FALSE
           WHERE COALESCE(bp.is_deleted, FALSE) = FALSE
             AND (bp.user_id = $1 OR im.user_id = $1)`,
          [currentUser.id]
        );
        const imOnlyRes = await db.query(
          `SELECT DISTINCT institution_id FROM institution_memberships
           WHERE user_id = $1 AND is_active = TRUE AND COALESCE(is_deleted, FALSE) = FALSE`,
          [currentUser.id]
        );
        let candidateRows = bpRes.rows;
        if (parsedRequestedId) {
          const filtered = candidateRows.filter(
            (r: any) => Number(r.id) === parsedRequestedId || Number(r.institution_profile_id) === parsedRequestedId
          );
          if (filtered.length > 0) {
            candidateRows = filtered;
          }
        }
        scopedBizIds = candidateRows.map((r: any) => Number(r.id)).filter((n: number) => Number.isFinite(n));
        scopedInstIds = Array.from(
          new Set([
            ...candidateRows.map((r: any) => Number(r.institution_profile_id)).filter((n: number) => Number.isFinite(n) && n > 0),
            ...(!parsedRequestedId
              ? imOnlyRes.rows.map((r: any) => Number(r.institution_id)).filter((n: number) => Number.isFinite(n) && n > 0)
              : imOnlyRes.rows.some((r: any) => Number(r.institution_id) === parsedRequestedId)
                ? [parsedRequestedId]
                : []),
          ])
        );
      }
    }

    const bizArr = scopedBizIds.length > 0 ? scopedBizIds : [-1];
    const instArr = scopedInstIds.length > 0 ? scopedInstIds : [-1];
    const scopeUserId = currentUser.id;

    // 1. Fetch live counts across all 13 verticals (scoped in business mode)
    const countsRes = scopeToBusiness
      ? await db.query(
          `SELECT
            (SELECT COUNT(*)::int FROM business_profiles WHERE (id = ANY($1::int[]) OR institution_profile_id = ANY($2::int[]) OR user_id = $3) AND COALESCE(is_deleted, FALSE) = FALSE) as business,
            (SELECT COUNT(*)::int FROM professional_profiles WHERE (business_profile_id = ANY($1::int[]) OR institution_profile_id = ANY($2::int[]) OR user_id = $3) AND COALESCE(is_deleted, FALSE) = FALSE) as professional,
            (
              COALESCE((SELECT COUNT(*)::int FROM institution_courses WHERE business_profile_id = ANY($1::int[]) OR institution_id = ANY($2::int[])), 0) +
              COALESCE((SELECT COUNT(*)::int FROM business_courses WHERE institution_id = ANY($2::int[])), 0)
            ) as course,
            (SELECT COUNT(*)::int FROM staff_job_postings WHERE business_profile_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3) as job,
            (
              COALESCE((SELECT COUNT(*)::int FROM products WHERE business_profile_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3), 0) +
              COALESCE((SELECT COUNT(*)::int FROM business_products WHERE business_profile_id = ANY($1::int[]) OR business_id = ANY($1::int[])), 0)
            ) as products,
            (
              COALESCE((SELECT COUNT(*)::int FROM services WHERE business_profile_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3), 0) +
              COALESCE((SELECT COUNT(*)::int FROM business_services WHERE business_id = ANY($1::int[])), 0)
            ) as services,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('hotels', 'rooms', 'room') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) as room,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('vehicles', 'vehicle') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) as vehicle,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('restaurants', 'dishes', 'dish') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) as dish,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('events', 'event') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) as event,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('properties', 'property') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) as property,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('places', 'place') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) as places,
            (
              COALESCE((SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('finance', 'financial') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)), 0) +
              COALESCE((SELECT COUNT(*)::int FROM services s LEFT JOIN categories c ON c.id = s.category_id WHERE (s.business_profile_id = ANY($1::int[]) OR s.institution_id = ANY($2::int[]) OR s.created_by = $3) AND (LOWER(COALESCE(c.category_type, '')) = 'finance' OR LOWER(COALESCE(s.category, '')) LIKE '%financ%' OR LOWER(COALESCE(s.title, '')) LIKE '%financ%')), 0)
            ) as finance`,
          [bizArr, instArr, scopeUserId]
        )
      : await db.query(`
          SELECT
            (SELECT COUNT(*)::int FROM business_profiles) as business,
            (SELECT COUNT(*)::int FROM professional_profiles) as professional,
            (
              COALESCE((SELECT COUNT(*)::int FROM institution_courses), 0) +
              COALESCE((SELECT COUNT(*)::int FROM business_courses), 0)
            ) as course,
            (SELECT COUNT(*)::int FROM staff_job_postings) as job,
            (
              COALESCE((SELECT COUNT(*)::int FROM products), 0) +
              COALESCE((SELECT COUNT(*)::int FROM business_products), 0)
            ) as products,
            (
              COALESCE((SELECT COUNT(*)::int FROM services), 0) +
              COALESCE((SELECT COUNT(*)::int FROM business_services), 0)
            ) as services,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('hotels', 'rooms', 'room') AND (is_deleted IS NULL OR is_deleted = FALSE)) as room,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('vehicles', 'vehicle') AND (is_deleted IS NULL OR is_deleted = FALSE)) as vehicle,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('restaurants', 'dishes', 'dish') AND (is_deleted IS NULL OR is_deleted = FALSE)) as dish,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('events', 'event') AND (is_deleted IS NULL OR is_deleted = FALSE)) as event,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('properties', 'property') AND (is_deleted IS NULL OR is_deleted = FALSE)) as property,
            (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('places', 'place') AND (is_deleted IS NULL OR is_deleted = FALSE)) as places,
            (
              COALESCE((SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('finance', 'financial') AND (is_deleted IS NULL OR is_deleted = FALSE)), 0) +
              COALESCE((SELECT COUNT(*)::int FROM services s LEFT JOIN categories c ON c.id = s.category_id WHERE (LOWER(COALESCE(c.category_type, '')) = 'finance' OR LOWER(COALESCE(s.category, '')) LIKE '%financ%' OR LOWER(COALESCE(s.title, '')) LIKE '%financ%')), 0)
            ) as finance
        `);

    const counts = countsRes.rows[0] || {
      business: 0,
      professional: 0,
      course: 0,
      job: 0,
      products: 0,
      services: 0,
      room: 0,
      vehicle: 0,
      dish: 0,
      event: 0,
      property: 0,
      places: 0,
      finance: 0,
    };

    let items: any[] = [];
    let businessProfiles: any[] = [];
    let professionalProfiles: any[] = [];

    // Helper for adding search conditions
    const where: string[] = ["1=1"];
    const params: any[] = [];
    let idx = 1;

    if (type === "business") {
      if (scopeToBusiness) {
        where.push(`(bp.id = ANY($${idx}::int[]) OR bp.institution_profile_id = ANY($${idx + 1}::int[]) OR bp.user_id = $${idx + 2})`);
        params.push(bizArr, instArr, scopeUserId);
        idx += 3;
      }
      if (search) {
        where.push(`(
          LOWER(bp.name) LIKE $${idx} OR
          LOWER(COALESCE(bp.phone, '')) LIKE $${idx} OR
          LOWER(COALESCE(bp.email, '')) LIKE $${idx} OR
          LOWER(COALESCE(bp.city, '')) LIKE $${idx} OR
          LOWER(COALESCE(u.full_name, '')) LIKE $${idx}
        )`);
        params.push(`%${search}%`);
        idx++;
      }
      if (country && country !== "all") {
        where.push(`bp.country_code = $${idx++}`);
        params.push(country.toUpperCase());
      }
      if (city) {
        where.push(`LOWER(bp.city) = $${idx++}`);
        params.push(city.toLowerCase());
      }
      if (categoryId) {
        where.push(`(bp.category_id = $${idx} OR bp.subcategory_id = $${idx})`);
        params.push(Number(categoryId));
        idx++;
      }
      if (status === "active") where.push(`bp.is_active = TRUE`);
      else if (status === "inactive") where.push(`bp.is_active = FALSE`);
      else if (status === "pending") where.push(`bp.verification_status = 'pending'`);
      else if (status === "verified") where.push(`bp.is_verified = TRUE`);
      else if (status === "featured") where.push(`bp.is_featured = TRUE`);

      await db.query(`ALTER TABLE institution_profiles ADD COLUMN IF NOT EXISTS allow_finance_export BOOLEAN NOT NULL DEFAULT FALSE`).catch(() => {});

      const res = await db.query(`
        SELECT
          bp.id,
          bp.institution_profile_id,
          bp.name,
          bp.slug,
          bp.business_type,
          bp.phone,
          bp.whatsapp,
          bp.email,
          bp.website,
          bp.city,
          bp.district,
          bp.state,
          bp.country_code,
          bp.locality,
          bp.address,
          bp.postal_code,
          bp.latitude,
          bp.longitude,
          bp.category_id,
          bp.subcategory_id,
          bp.subcategory_ids,
          bp.about,
          bp.custom_description,
          bp.established_year,
          bp.is_active,
          bp.is_verified,
          bp.verification_status,
          bp.verified_at,
          bp.is_featured,
          bp.logo_url,
          bp.banner_url,
          bp.gallery_images,
          bp.opening_hours,
          bp.holidays,
          bp.social_links,
          bp.branches,
          bp.created_at,
          bp.updated_at,
          COALESCE(ip.allow_finance_export, FALSE) AS allow_finance_export,
          c.name as category_name,
          subc.name as subcategory_name,
          u.id AS owner_id,
          u.full_name AS owner_name,
          u.email AS owner_email,
          u.phone AS owner_phone,
          COALESCE((SELECT COUNT(*)::int FROM business_products bprod WHERE bprod.business_profile_id = bp.id OR bprod.business_id = bp.id), 0) +
          COALESCE((SELECT COUNT(*)::int FROM products p WHERE p.institution_id = bp.institution_profile_id), 0) as products_count,
          COALESCE((SELECT COUNT(*)::int FROM business_services bserv WHERE bserv.business_id = bp.id), 0) as services_count,
          (SELECT COUNT(*)::int FROM professional_profiles pp WHERE pp.business_profile_id = bp.id) as professionals_count,
          COALESCE((SELECT COUNT(*)::int FROM entity_reviews er WHERE er.institution_id = bp.institution_profile_id OR (er.entity_type = 'business' AND er.entity_id = bp.id)), 0) as reviews_count,
          COALESCE((SELECT AVG(er.rating)::numeric(2,1) FROM entity_reviews er WHERE er.institution_id = bp.institution_profile_id OR (er.entity_type = 'business' AND er.entity_id = bp.id)), 0) as average_rating
        FROM business_profiles bp
        LEFT JOIN institution_profiles ip ON ip.id = COALESCE(
          bp.institution_profile_id,
          (
            SELECT ip2.id FROM institution_profiles ip2
            WHERE (NULLIF(TRIM(bp.slug), '') IS NOT NULL AND LOWER(ip2.slug) = LOWER(bp.slug))
               OR (ip2.created_by = bp.user_id AND LOWER(TRIM(ip2.name)) = LOWER(TRIM(bp.name)))
            ORDER BY ip2.id DESC
            LIMIT 1
          )
        )
        LEFT JOIN users u ON u.id = bp.user_id
        LEFT JOIN categories c ON c.id = bp.category_id
        LEFT JOIN categories subc ON subc.id = bp.subcategory_id
        WHERE ${where.join(" AND ")}
        ORDER BY bp.created_at DESC
        LIMIT 100
      `, params);

      items = res.rows.map(r => ({ ...r, type: "business" }));
      businessProfiles = items;
    } else if (type === "professional") {
      if (scopeToBusiness) {
        where.push(`(pp.business_profile_id = ANY($${idx}::int[]) OR pp.institution_profile_id = ANY($${idx + 1}::int[]) OR pp.user_id = $${idx + 2})`);
        params.push(bizArr, instArr, scopeUserId);
        idx += 3;
      }
      if (search) {
        where.push(`(
          LOWER(pp.name) LIKE $${idx} OR
          LOWER(COALESCE(pp.phone, '')) LIKE $${idx} OR
          LOWER(COALESCE(pp.email, '')) LIKE $${idx} OR
          LOWER(COALESCE(pp.city, '')) LIKE $${idx} OR
          LOWER(COALESCE(pp.professional_title, '')) LIKE $${idx} OR
          LOWER(COALESCE(u.full_name, '')) LIKE $${idx}
        )`);
        params.push(`%${search}%`);
        idx++;
      }
      if (country && country !== "all") {
        where.push(`pp.country_code = $${idx++}`);
        params.push(country.toUpperCase());
      }
      if (city) {
        where.push(`LOWER(pp.city) = $${idx++}`);
        params.push(city.toLowerCase());
      }
      if (status === "active") where.push(`pp.is_active = TRUE`);
      else if (status === "inactive") where.push(`pp.is_active = FALSE`);
      else if (status === "pending") where.push(`pp.verification_status = 'pending'`);
      else if (status === "verified") where.push(`pp.is_verified = TRUE`);
      else if (status === "featured") where.push(`pp.is_featured = TRUE`);

      const res = await db.query(`
        SELECT
          pp.id,
          pp.name,
          pp.slug,
          pp.professional_title,
          pp.profession_type,
          pp.phone,
          pp.whatsapp,
          pp.email,
          pp.website,
          pp.city,
          pp.district,
          pp.state,
          pp.country_code,
          pp.locality,
          pp.address,
          pp.postal_code,
          pp.about,
          pp.introduction,
          pp.experience_years,
          pp.qualifications,
          pp.certifications,
          pp.working_hours,
          pp.is_active,
          pp.is_verified,
          pp.verification_status,
          pp.verified_at,
          pp.is_featured,
          pp.avatar_url,
          pp.banner_url,
          pp.portfolio_images,
          pp.business_profile_id,
          bp.name as business_name,
          bp.slug as business_slug,
          pp.designation,
          pp.skills,
          pp.created_at,
          pp.updated_at,
          c.name as category_name,
          subc.name as subcategory_name,
          u.id AS owner_id,
          u.full_name AS owner_name,
          COALESCE((SELECT COUNT(*)::int FROM professional_services ps WHERE ps.professional_id = pp.id), 0) as services_count,
          COALESCE((SELECT COUNT(*)::int FROM entity_reviews er WHERE er.entity_type = 'professional' AND er.entity_id = pp.id), 0) as reviews_count,
          COALESCE((SELECT AVG(er.rating)::numeric(2,1) FROM entity_reviews er WHERE er.entity_type = 'professional' AND er.entity_id = pp.id), 0) as average_rating
        FROM professional_profiles pp
        LEFT JOIN users u ON u.id = pp.user_id
        LEFT JOIN business_profiles bp ON bp.id = pp.business_profile_id
        LEFT JOIN categories c ON c.id = pp.category_id
        LEFT JOIN categories subc ON subc.id = pp.subcategory_id
        WHERE ${where.join(" AND ")}
        ORDER BY pp.created_at DESC
        LIMIT 100
      `, params);

      items = res.rows.map(r => ({ ...r, type: "professional" }));
      professionalProfiles = items;
    } else if (type === "course") {
      if (scopeToBusiness) {
        where.push(`(ic.business_profile_id = ANY($${idx}::int[]) OR ic.institution_id = ANY($${idx + 1}::int[]))`);
        params.push(bizArr, instArr);
        idx += 2;
      }
      if (search) {
        where.push(`(
          LOWER(COALESCE(ic.course_name, '')) LIKE $${idx} OR
          LOWER(COALESCE(ic.stream, '')) LIKE $${idx} OR
          LOWER(COALESCE(ic.board_or_university, '')) LIKE $${idx} OR
          LOWER(COALESCE(bp.name, ip.name, '')) LIKE $${idx}
        )`);
        params.push(`%${search}%`);
        idx++;
      }
      if (status === "active") where.push(`COALESCE(ic.is_active, TRUE) = TRUE`);
      else if (status === "inactive") where.push(`COALESCE(ic.is_active, TRUE) = FALSE`);

      const res = await db.query(`
        SELECT
          ic.id,
          ic.course_name as name,
          ic.slug,
          ic.stream as category_name,
          ic.board_or_university as subcategory_name,
          ic.duration,
          COALESCE(ic.price, ic.fee_amount::text) as price,
          ic.fee_amount,
          ic.eligibility,
          ic.description,
          ic.thumbnail_url as image_url,
          ic.seats_available,
          ic.is_active,
          ic.created_at,
          COALESCE(bp.name, ip.name) as business_name,
          COALESCE(bp.city, 'India') as city,
          COALESCE(bp.phone, ip.phone) as phone
        FROM institution_courses ic
        LEFT JOIN institution_profiles ip ON ip.id = ic.institution_id
        LEFT JOIN business_profiles bp ON (bp.id = ic.business_profile_id OR bp.institution_profile_id = ic.institution_id)
        WHERE ${where.join(" AND ")}
        ORDER BY ic.created_at DESC
        LIMIT 100
      `, params);

      items = res.rows.map(r => ({ ...r, type: "course" }));
    } else if (type === "job") {
      if (scopeToBusiness) {
        where.push(`(sjp.business_profile_id = ANY($${idx}::int[]) OR sjp.institution_id = ANY($${idx + 1}::int[]) OR sjp.created_by = $${idx + 2})`);
        params.push(bizArr, instArr, scopeUserId);
        idx += 3;
      }
      if (search) {
        where.push(`(
          LOWER(sjp.title) LIKE $${idx} OR
          LOWER(COALESCE(sjp.department, '')) LIKE $${idx} OR
          LOWER(COALESCE(sjp.location, '')) LIKE $${idx} OR
          LOWER(COALESCE(bp.name, ip.name, '')) LIKE $${idx}
        )`);
        params.push(`%${search}%`);
        idx++;
      }
      if (status === "active") where.push(`sjp.status IN ('published', 'active', 'open')`);
      else if (status === "inactive") where.push(`sjp.status NOT IN ('published', 'active', 'open')`);

      const res = await db.query(`
        SELECT
          sjp.id,
          sjp.title as name,
          sjp.slug,
          sjp.department as category_name,
          sjp.employment_type as subcategory_name,
          sjp.experience_level,
          sjp.work_mode,
          sjp.location as city,
          sjp.salary_range as price,
          sjp.openings_count,
          sjp.status,
          (CASE WHEN sjp.status IN ('published', 'active', 'open') THEN TRUE ELSE FALSE END) as is_active,
          sjp.description,
          sjp.created_at,
          COALESCE(bp.name, ip.name) as business_name,
          COALESCE(bp.phone, ip.phone) as phone
        FROM staff_job_postings sjp
        LEFT JOIN institution_profiles ip ON ip.id = sjp.institution_id
        LEFT JOIN business_profiles bp ON bp.institution_profile_id = sjp.institution_id
        WHERE ${where.join(" AND ")}
        ORDER BY sjp.created_at DESC
        LIMIT 100
      `, params);

      items = res.rows.map(r => ({ ...r, type: "job" }));
    } else if (type === "products") {
      const storeWhere = ["1=1"];
      const storeParams: any[] = [];
      let sIdx = 1;
      if (scopeToBusiness) {
        storeWhere.push(`(p.business_profile_id = ANY($${sIdx}::int[]) OR p.institution_id = ANY($${sIdx + 1}::int[]) OR p.created_by = $${sIdx + 2})`);
        storeParams.push(bizArr, instArr, scopeUserId);
        sIdx += 3;
      }
      if (search) {
        storeWhere.push(`(LOWER(COALESCE(p.title, '')) LIKE $${sIdx} OR LOWER(COALESCE(p.sku, '')) LIKE $${sIdx} OR LOWER(COALESCE(bp.name, '')) LIKE $${sIdx})`);
        storeParams.push(`%${search}%`);
        sIdx++;
      }
      if (status === "active") storeWhere.push(`COALESCE(p.status, 'active') = 'active'`);
      else if (status === "inactive") storeWhere.push(`COALESCE(p.status, 'active') != 'active'`);

      const storeRes = await db.query(`
        SELECT
          p.id,
          p.title as name,
          p.slug,
          p.sku as subtitle,
          p.description,
          p.image_url,
          COALESCE(p.sale_price, p.price) as price,
          'INR' as currency,
          p.stock_quantity as stock,
          (COALESCE(p.status, 'active') = 'active') as is_active,
          p.is_featured,
          p.created_at,
          bp.name as business_name,
          bp.city,
          bp.phone,
          COALESCE(pc.name, p.category, c.name, 'General') as category_name
        FROM products p
        LEFT JOIN business_profiles bp ON (bp.id = p.business_profile_id OR bp.institution_profile_id = p.institution_id)
        LEFT JOIN product_categories pc ON pc.id = p.category_id
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${storeWhere.join(" AND ")}
        ORDER BY p.id DESC
        LIMIT 100
      `, storeParams);

      items = storeRes.rows.map(r => ({ ...r, type: "products" }));
    } else if (type === "services") {
      const servWhere = ["1=1"];
      const servParams: any[] = [];
      let svIdx = 1;
      if (scopeToBusiness) {
        servWhere.push(`(s.business_profile_id = ANY($${svIdx}::int[]) OR s.institution_id = ANY($${svIdx + 1}::int[]) OR s.created_by = $${svIdx + 2})`);
        servParams.push(bizArr, instArr, scopeUserId);
        svIdx += 3;
      }
      if (search) {
        servWhere.push(`(LOWER(COALESCE(s.title, '')) LIKE $${svIdx} OR LOWER(COALESCE(bp.name, '')) LIKE $${svIdx})`);
        servParams.push(`%${search}%`);
        svIdx++;
      }
      if (status === "active") servWhere.push(`COALESCE(s.status, 'active') = 'active'`);
      else if (status === "inactive") servWhere.push(`COALESCE(s.status, 'active') != 'active'`);

      const servRes = await db.query(`
        SELECT
          s.id,
          s.title as name,
          s.slug,
          s.description,
          s.image_url,
          COALESCE(s.sale_price, s.price) as price,
          'INR' as currency,
          s.duration_minutes as duration,
          (COALESCE(s.status, 'active') = 'active') as is_active,
          s.is_featured,
          s.created_at,
          bp.name as business_name,
          bp.city,
          bp.phone,
          COALESCE(sc.name, s.category, c.name, 'General') as category_name
        FROM services s
        LEFT JOIN business_profiles bp ON (bp.id = s.business_profile_id OR bp.institution_profile_id = s.institution_id)
        LEFT JOIN service_categories sc ON sc.id = s.category_id
        LEFT JOIN categories c ON c.id = s.category_id
        WHERE ${servWhere.join(" AND ")}
        ORDER BY s.id DESC
        LIMIT 100
      `, servParams);

      items = servRes.rows.map(r => ({ ...r, type: "services" }));
    } else if (type === "finance") {
      const finWhere = [
        `(LOWER(COALESCE(c.category_type, '')) = 'finance' OR LOWER(COALESCE(s.category, '')) LIKE '%financ%' OR LOWER(COALESCE(s.title, '')) LIKE '%financ%')`,
      ];
      const finParams: any[] = [];
      let fIdx = 1;
      if (scopeToBusiness) {
        finWhere.push(`(s.business_profile_id = ANY($${fIdx}::int[]) OR s.institution_id = ANY($${fIdx + 1}::int[]) OR s.created_by = $${fIdx + 2})`);
        finParams.push(bizArr, instArr, scopeUserId);
        fIdx += 3;
      }
      if (search) {
        finWhere.push(`(LOWER(COALESCE(s.title, '')) LIKE $${fIdx} OR LOWER(COALESCE(bp.name, '')) LIKE $${fIdx})`);
        finParams.push(`%${search}%`);
        fIdx++;
      }
      const finServRes = await db.query(`
        SELECT
          s.id,
          s.title as name,
          s.slug,
          s.description,
          s.image_url,
          COALESCE(s.sale_price, s.price) as price,
          'INR' as currency,
          (COALESCE(s.status, 'active') = 'active') as is_active,
          s.is_featured,
          s.created_at,
          bp.name as business_name,
          bp.city,
          bp.phone,
          COALESCE(sc.name, s.category, c.name, 'Finance') as category_name
        FROM services s
        LEFT JOIN business_profiles bp ON (bp.id = s.business_profile_id OR bp.institution_profile_id = s.institution_id)
        LEFT JOIN service_categories sc ON sc.id = s.category_id
        LEFT JOIN categories c ON c.id = s.category_id
        WHERE ${finWhere.join(" AND ")}
        ORDER BY s.id DESC
        LIMIT 100
      `, finParams);

      const recFinWhere = [`br.vertical_code IN ('finance', 'financial')`, `COALESCE(br.is_deleted, FALSE) = FALSE`];
      const recFinParams: any[] = [];
      let rfIdx = 1;
      if (scopeToBusiness) {
        recFinWhere.push(`(br.business_id = ANY($${rfIdx}::int[]) OR br.institution_id = ANY($${rfIdx + 1}::int[]) OR br.created_by = $${rfIdx + 2})`);
        recFinParams.push(bizArr, instArr, scopeUserId);
        rfIdx += 3;
      }
      const recFinRes = await db.query(`
        SELECT
          br.id,
          br.title as name,
          br.slug,
          br.description,
          br.price,
          br.currency,
          br.featured_image as image_url,
          br.status,
          br.is_active,
          br.is_featured,
          br.created_at,
          c.name as category_name,
          bp.name as business_name,
          bp.city,
          bp.phone
        FROM business_records br
        LEFT JOIN business_profiles bp ON bp.id = br.business_id
        LEFT JOIN categories c ON c.id = br.category_id
        WHERE ${recFinWhere.join(" AND ")}
        ORDER BY br.created_at DESC
        LIMIT 100
      `, recFinParams);

      items = [...finServRes.rows, ...recFinRes.rows].map((r) => ({ ...r, type: "finance" }));
    } else if (["room", "vehicle", "dish", "event", "property", "places"].includes(type)) {
      // Map tab type to vertical_code
      const verticalCodeMap: Record<string, string[]> = {
        room: ["hotels", "rooms", "room"],
        vehicle: ["vehicles", "vehicle"],
        dish: ["restaurants", "dishes", "dish"],
        event: ["events", "event"],
        property: ["properties", "property"],
        places: ["places", "place"],
      };
      const vCodes = verticalCodeMap[type];

      where.push(`br.vertical_code = ANY($${idx++}::text[])`);
      params.push(vCodes);
      where.push(`(br.is_deleted IS NULL OR br.is_deleted = FALSE)`);
      if (scopeToBusiness) {
        where.push(`(br.business_id = ANY($${idx}::int[]) OR br.institution_id = ANY($${idx + 1}::int[]) OR br.created_by = $${idx + 2})`);
        params.push(bizArr, instArr, scopeUserId);
        idx += 3;
      }

      if (search) {
        where.push(`(
          LOWER(br.title) LIKE $${idx} OR
          LOWER(COALESCE(br.description, '')) LIKE $${idx} OR
          LOWER(COALESCE(bp.name, '')) LIKE $${idx}
        )`);
        params.push(`%${search}%`);
        idx++;
      }
      if (status === "active") where.push(`br.is_active = TRUE`);
      else if (status === "inactive") where.push(`br.is_active = FALSE`);
      else if (status === "featured") where.push(`br.is_featured = TRUE`);

      let query = "";
      if (type === "room") {
        query = `
          SELECT
            br.id,
            br.title as name,
            hr.room_number as subtitle,
            br.slug,
            br.description,
            COALESCE(hr.price_per_night, br.price) as price,
            br.currency,
            br.featured_image as image_url,
            br.status,
            br.is_active,
            br.is_featured,
            br.metadata,
            br.created_at,
            c.name as category_name,
            subc.name as subcategory_name,
            bp.name as business_name,
            bp.city,
            bp.phone,
            hr.max_adults,
            hr.max_children,
            hr.number_of_beds,
            hr.amenities
          FROM business_records br
          LEFT JOIN hotel_rooms hr ON hr.record_id = br.id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN categories c ON c.id = br.category_id
          LEFT JOIN categories subc ON subc.id = br.subcategory_id
          WHERE ${where.join(" AND ")}
          ORDER BY br.created_at DESC
          LIMIT 100
        `;
      } else if (type === "dish") {
        query = `
          SELECT
            br.id,
            br.title as name,
            d.portion_size as subtitle,
            br.slug,
            br.description,
            br.price,
            d.discounted_price,
            br.currency,
            br.featured_image as image_url,
            br.status,
            br.is_active,
            br.is_featured,
            br.metadata,
            br.created_at,
            c.name as category_name,
            subc.name as subcategory_name,
            bp.name as business_name,
            bp.city,
            bp.phone,
            d.spice_level,
            d.prep_time_minutes,
            d.is_available
          FROM business_records br
          LEFT JOIN dishes d ON d.record_id = br.id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN categories c ON c.id = br.category_id
          LEFT JOIN categories subc ON subc.id = br.subcategory_id
          WHERE ${where.join(" AND ")}
          ORDER BY br.created_at DESC
          LIMIT 100
        `;
      } else if (type === "event") {
        query = `
          SELECT
            br.id,
            br.title as name,
            e.venue_name as subtitle,
            br.slug,
            br.description,
            br.price,
            br.currency,
            br.featured_image as image_url,
            br.status,
            br.is_active,
            br.is_featured,
            br.metadata,
            br.created_at,
            c.name as category_name,
            subc.name as subcategory_name,
            bp.name as business_name,
            COALESCE(e.city, bp.city) as city,
            bp.phone,
            e.start_date,
            e.end_date,
            e.start_time,
            e.end_time,
            e.is_free,
            e.organizer_name
          FROM business_records br
          LEFT JOIN events e ON e.record_id = br.id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN categories c ON c.id = br.category_id
          LEFT JOIN categories subc ON subc.id = br.subcategory_id
          WHERE ${where.join(" AND ")}
          ORDER BY br.created_at DESC
          LIMIT 100
        `;
      } else if (type === "vehicle") {
        query = `
          SELECT
            br.id,
            br.title as name,
            COALESCE(vd.manufacturing_year::text || ' ' || COALESCE(vd.color, ''), br.slug) as subtitle,
            br.slug,
            br.description,
            br.price,
            br.currency,
            br.featured_image as image_url,
            br.status,
            br.is_active,
            br.is_featured,
            br.metadata,
            br.created_at,
            c.name as category_name,
            subc.name as subcategory_name,
            bp.name as business_name,
            COALESCE(bp.city, vd.location, 'Varanasi') as city,
            COALESCE(vd.contact_info, bp.phone) as phone,
            vd.manufacturing_year,
            vd.color,
            vd.mileage,
            vd.kilometers_driven,
            vd.engine_capacity,
            vd.registration_number
          FROM business_records br
          LEFT JOIN vehicle_details vd ON vd.record_id = br.id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN categories c ON c.id = br.category_id
          LEFT JOIN categories subc ON subc.id = br.subcategory_id
          WHERE ${where.join(" AND ")}
          ORDER BY br.created_at DESC
          LIMIT 100
        `;
      } else if (type === "property") {
        query = `
          SELECT
            br.id,
            br.title as name,
            COALESCE(pd.street_address, pd.city, br.slug) as subtitle,
            br.slug,
            br.description,
            COALESCE(pd.rental_amount, br.price) as price,
            br.currency,
            br.featured_image as image_url,
            br.status,
            br.is_active,
            br.is_featured,
            br.metadata,
            br.created_at,
            c.name as category_name,
            subc.name as subcategory_name,
            bp.name as business_name,
            COALESCE(pd.city, bp.city, 'Varanasi') as city,
            bp.phone,
            pd.bedrooms,
            pd.bathrooms,
            pd.built_up_area,
            pd.area_unit,
            pd.street_address,
            pd.availability_status
          FROM business_records br
          LEFT JOIN property_details pd ON pd.record_id = br.id
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN categories c ON c.id = br.category_id
          LEFT JOIN categories subc ON subc.id = br.subcategory_id
          WHERE ${where.join(" AND ")}
          ORDER BY br.created_at DESC
          LIMIT 100
        `;
      } else {
        // Fallback for any other vertical
        query = `
          SELECT
            br.id,
            br.title as name,
            br.slug,
            br.description,
            br.price,
            br.currency,
            br.featured_image as image_url,
            br.status,
            br.is_active,
            br.is_featured,
            br.metadata,
            br.created_at,
            c.name as category_name,
            subc.name as subcategory_name,
            bp.name as business_name,
            bp.city,
            bp.phone
          FROM business_records br
          LEFT JOIN business_profiles bp ON bp.id = br.business_id
          LEFT JOIN categories c ON c.id = br.category_id
          LEFT JOIN categories subc ON subc.id = br.subcategory_id
          WHERE ${where.join(" AND ")}
          ORDER BY br.created_at DESC
          LIMIT 100
        `;
      }

      const res = await db.query(query, params);
      items = res.rows.map(r => ({ ...r, type }));
    }

    return NextResponse.json({
      success: true,
      data: {
        type,
        items,
        counts,
        businessProfiles,
        professionalProfiles,
        totalBusinesses: counts.business,
        totalProfessionals: counts.professional,
      },
    });
  } catch (err: unknown) {
    console.error("[GET /api/admin/profiles] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load listings" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { type, id, action, isVerified, isFeatured, isActive, data } = body;

    if (!type || !id) {
      return NextResponse.json({ error: "type and id are required" }, { status: 400 });
    }

    const targetId = Number(id);

    if (type === "business" || type === "professional") {
      const table = type === "business" ? "business_profiles" : "professional_profiles";

      await ensureVerificationSchema();
      if (action === "verify") {
        const nextVerified = Boolean(isVerified);
        await db.query(
          `UPDATE ${table}
           SET is_verified = $1,
               verification_status = $2,
               verified_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
               verified_by = CASE WHEN $1 THEN $3 ELSE NULL END,
               updated_at = NOW()
           WHERE id = $4`,
          [nextVerified, nextVerified ? "approved" : "rejected", user.id, targetId]
        );
      } else if (action === "feature") {
        await db.query(`UPDATE ${table} SET is_featured = $1, updated_at = NOW() WHERE id = $2`, [
          Boolean(isFeatured),
          targetId,
        ]);
      } else if (action === "toggle_status") {
        await db.query(`UPDATE ${table} SET is_active = $1, updated_at = NOW() WHERE id = $2`, [
          Boolean(isActive),
          targetId,
        ]);
      } else if (action === "approve") {
        await db.query(
          `UPDATE ${table} SET verification_status = 'approved', is_verified = TRUE, verified_at = NOW(), verified_by = $1, updated_at = NOW() WHERE id = $2`,
          [user.id, targetId]
        );
      } else if (action === "reject") {
        await db.query(
          `UPDATE ${table} SET verification_status = 'rejected', is_verified = FALSE, verified_at = NULL, verified_by = NULL, updated_at = NOW() WHERE id = $1`,
          [targetId]
        );
      } else if (action === "toggle_finance_export" && type === "business") {
        if (!isPlatformAdminUser(user)) {
          return NextResponse.json({ error: "Forbidden: Platform Admin access required" }, { status: 403 });
        }
        await db.query(`ALTER TABLE institution_profiles ADD COLUMN IF NOT EXISTS allow_finance_export BOOLEAN NOT NULL DEFAULT FALSE`).catch(() => {});
        const allowExport = Boolean(body.allowFinanceExport);
        const instMatch = await db.query<{ resolved_id: number | null }>(
          `SELECT COALESCE(
            bp.institution_profile_id,
            (
              SELECT ip2.id FROM institution_profiles ip2
              WHERE (NULLIF(TRIM(bp.slug), '') IS NOT NULL AND LOWER(ip2.slug) = LOWER(bp.slug))
                 OR (ip2.created_by = bp.user_id AND LOWER(TRIM(ip2.name)) = LOWER(TRIM(bp.name)))
              ORDER BY ip2.id DESC
              LIMIT 1
            )
          ) AS resolved_id
          FROM business_profiles bp
          WHERE bp.id = $1
          LIMIT 1`,
          [targetId]
        );
        const resolvedInstId = instMatch.rows[0]?.resolved_id ?? null;
        if (!resolvedInstId) {
          return NextResponse.json({ error: "Linked institution profile not found for this business" }, { status: 404 });
        }
        await db.query(
          `UPDATE institution_profiles SET allow_finance_export = $1, updated_at = NOW() WHERE id = $2`,
          [allowExport, resolvedInstId]
        );
        return NextResponse.json({
          success: true,
          message: allowExport ? "Finance CSV Export approved for this business" : "Finance CSV Export revoked for this business",
          allowFinanceExport: allowExport,
        });
      } else if (action === "edit" && data) {
        const allowed = [
          "name", "about", "phone", "email", "city", "district", "state",
          "country_code", "address", "postal_code", "is_active", "is_featured",
          "is_verified", "verification_status", "professional_title", "experience_years"
        ];
        const updates: string[] = ["updated_at = NOW()"];
        const params: any[] = [];
        let idx = 1;

        for (const [k, v] of Object.entries(data)) {
          if (allowed.includes(k) && v !== undefined) {
            updates.push(`${k} = $${idx++}`);
            params.push(v);
          }
        }
        if (updates.length > 1) {
          params.push(targetId);
          await db.query(`UPDATE ${table} SET ${updates.join(", ")} WHERE id = $${idx}`, params);
        }
      }
    } else if (type === "course") {
      if (action === "toggle_status") {
        await db.query(`UPDATE business_courses SET is_active = $1, updated_at = NOW() WHERE id = $2`, [
          Boolean(isActive),
          targetId,
        ]);
      } else if (action === "edit" && data) {
        const updates: string[] = ["updated_at = NOW()"];
        const params: any[] = [];
        let idx = 1;
        const fieldMap: Record<string, string> = {
          name: "course_name",
          course_name: "course_name",
          stream: "stream",
          category_name: "stream",
          board_or_university: "board_or_university",
          subcategory_name: "board_or_university",
          duration: "duration",
          price: "price",
          fee_amount: "fee_amount",
          eligibility: "eligibility",
          description: "description",
          seats_available: "seats_available",
        };
        for (const [k, v] of Object.entries(data)) {
          const col = fieldMap[k];
          if (col && v !== undefined) {
            updates.push(`${col} = $${idx++}`);
            params.push(col === "price" || col === "fee_amount" ? String(v) : v);
          }
        }
        if (data.is_active !== undefined) {
          updates.push(`is_active = $${idx++}`);
          params.push(Boolean(data.is_active));
        }
        if (updates.length > 1) {
          params.push(targetId);
          await db.query(`UPDATE business_courses SET ${updates.join(", ")} WHERE id = $${idx}`, params);
        }
      }
    } else if (type === "job") {
      if (action === "toggle_status") {
        const newStatus = isActive ? "Active" : "Closed";
        await db.query(`UPDATE staff_job_postings SET status = $1, updated_at = NOW() WHERE id = $2`, [
          newStatus,
          targetId,
        ]);
      } else if (action === "edit" && data) {
        const updates: string[] = ["updated_at = NOW()"];
        const params: any[] = [];
        let idx = 1;
        const fieldMap: Record<string, string> = {
          name: "title",
          title: "title",
          department: "department",
          category_name: "department",
          employment_type: "employment_type",
          subcategory_name: "employment_type",
          experience_level: "experience_level",
          work_mode: "work_mode",
          location: "location",
          city: "location",
          salary_range: "salary_range",
          price: "salary_range",
          openings_count: "openings_count",
          description: "description",
        };
        for (const [k, v] of Object.entries(data)) {
          const col = fieldMap[k];
          if (col && v !== undefined) {
            updates.push(`${col} = $${idx++}`);
            params.push(col === "openings_count" ? Number(v) || 1 : v);
          }
        }
        if (data.is_active !== undefined) {
          updates.push(`status = $${idx++}`);
          params.push(data.is_active ? "Active" : "Closed");
        }
        if (updates.length > 1) {
          params.push(targetId);
          await db.query(`UPDATE staff_job_postings SET ${updates.join(", ")} WHERE id = $${idx}`, params);
        }
      }
    } else if (type === "products") {
      if (action === "toggle_status") {
        await db.query(`UPDATE business_products SET is_available = $1, in_stock = $1, updated_at = NOW() WHERE id = $2`, [
          Boolean(isActive),
          targetId,
        ]);
      } else if (action === "edit" && data) {
        const updates: string[] = ["updated_at = NOW()"];
        const params: any[] = [];
        let idx = 1;
        const fieldMap: Record<string, string> = {
          name: "custom_name",
          custom_name: "custom_name",
          description: "custom_description",
          custom_description: "custom_description",
          price: "price",
          currency: "currency",
          stock: "inventory_count",
          inventory_count: "inventory_count",
          unit: "unit",
        };
        for (const [k, v] of Object.entries(data)) {
          const col = fieldMap[k];
          if (col && v !== undefined) {
            updates.push(`${col} = $${idx++}`);
            params.push(col === "price" ? Number(v) || 0 : col === "inventory_count" ? Number(v) || 0 : v);
          }
        }
        if (data.is_active !== undefined) {
          const act = Boolean(data.is_active);
          updates.push(`is_available = $${idx++}`);
          params.push(act);
          updates.push(`in_stock = $${idx++}`);
          params.push(act);
        }
        if (updates.length > 1) {
          params.push(targetId);
          await db.query(`UPDATE business_products SET ${updates.join(", ")} WHERE id = $${idx}`, params);
        }
      }
    } else if (type === "services") {
      if (action === "toggle_status") {
        await db.query(`UPDATE business_services SET is_active = $1, updated_at = NOW() WHERE id = $2`, [
          Boolean(isActive),
          targetId,
        ]);
      } else if (action === "edit" && data) {
        const updates: string[] = ["updated_at = NOW()"];
        const params: any[] = [];
        let idx = 1;
        const fieldMap: Record<string, string> = {
          name: "custom_title",
          custom_title: "custom_title",
          description: "custom_description",
          custom_description: "custom_description",
          price: "price",
          currency: "currency",
          duration: "duration_minutes",
          duration_minutes: "duration_minutes",
        };
        for (const [k, v] of Object.entries(data)) {
          const col = fieldMap[k];
          if (col && v !== undefined) {
            updates.push(`${col} = $${idx++}`);
            params.push(col === "price" ? Number(v) || 0 : col === "duration_minutes" ? Number(v) || 0 : v);
          }
        }
        if (data.is_active !== undefined) {
          updates.push(`is_active = $${idx++}`);
          params.push(Boolean(data.is_active));
        }
        if (updates.length > 1) {
          params.push(targetId);
          await db.query(`UPDATE business_services SET ${updates.join(", ")} WHERE id = $${idx}`, params);
        }
      }
    } else if (["room", "vehicle", "dish", "event", "property", "places", "finance"].includes(type)) {
      if (action === "toggle_status") {
        const act = Boolean(isActive);
        const newStatus = act ? "published" : "draft";
        await db.query(`UPDATE business_records SET is_active = $1, status = $2, updated_at = NOW() WHERE id = $3`, [
          act,
          newStatus,
          targetId,
        ]);
      } else if (action === "feature") {
        await db.query(`UPDATE business_records SET is_featured = $1, updated_at = NOW() WHERE id = $2`, [
          Boolean(isFeatured),
          targetId,
        ]);
      } else if (action === "edit" && data) {
        const updates: string[] = ["updated_at = NOW()"];
        const params: any[] = [];
        let idx = 1;
        const fieldMap: Record<string, string> = {
          name: "title",
          title: "title",
          description: "description",
          price: "price",
          currency: "currency",
        };
        for (const [k, v] of Object.entries(data)) {
          const col = fieldMap[k];
          if (col && v !== undefined) {
            updates.push(`${col} = $${idx++}`);
            params.push(col === "price" ? Number(v) || 0 : v);
          }
        }
        if (data.is_featured !== undefined) {
          updates.push(`is_featured = $${idx++}`);
          params.push(Boolean(data.is_featured));
        }
        if (data.is_active !== undefined) {
          const act = Boolean(data.is_active);
          updates.push(`is_active = $${idx++}`);
          params.push(act);
          updates.push(`status = $${idx++}`);
          params.push(act ? "published" : "draft");
        }
        if (updates.length > 1) {
          params.push(targetId);
          await db.query(`UPDATE business_records SET ${updates.join(", ")} WHERE id = $${idx}`, params);
        }
      }
    }

    return NextResponse.json({ success: true, message: "Listing updated successfully" });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update listing" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { action, primaryListingId, duplicateListingId } = body;

    // Merge Duplicates Safely
    if (action === "merge_duplicates") {
      if (!primaryListingId || !duplicateListingId) {
        return NextResponse.json({ error: "primaryListingId and duplicateListingId are required" }, { status: 400 });
      }

      const pId = Number(primaryListingId);
      const dId = Number(duplicateListingId);

      // Re-link related tables from duplicate to primary
      await db.query(`UPDATE business_products SET business_profile_id = $1 WHERE business_profile_id = $2`, [pId, dId]).catch(() => {});
      await db.query(`UPDATE business_services SET business_id = $1 WHERE business_id = $2`, [pId, dId]).catch(() => {});
      await db.query(`UPDATE platform_activities SET business_id = $1 WHERE business_id = $2`, [pId, dId]).catch(() => {});
      await db.query(`UPDATE platform_reviews SET business_id = $1 WHERE business_id = $2`, [pId, dId]).catch(() => {});
      await db.query(`UPDATE listing_reports SET business_id = $1 WHERE business_id = $2`, [pId, dId]).catch(() => {});

      // Deactivate duplicate listing and mark as merged
      await db.query(
        `UPDATE business_profiles 
         SET is_active = FALSE, name = name || ' [Merged into #' || $1 || ']', updated_at = NOW()
         WHERE id = $2`,
        [pId, dId]
      );

      return NextResponse.json({
        success: true,
        message: `Listing #${dId} successfully merged into primary Listing #${pId}`,
      });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process listing action" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type");
    const id = searchParams.get("id");

    if (!type || !id) {
      return NextResponse.json({ error: "type and id are required" }, { status: 400 });
    }

    const targetId = Number(id);

    if (type === "business") {
      await db.query(`DELETE FROM business_products WHERE business_profile_id = $1`, [targetId]).catch(() => {});
      await db.query(`DELETE FROM business_services WHERE business_id = $1`, [targetId]).catch(() => {});
      await db.query(`DELETE FROM platform_activities WHERE business_id = $1`, [targetId]).catch(() => {});
      await db.query(`DELETE FROM platform_reviews WHERE business_id = $1`, [targetId]).catch(() => {});
      await db.query(`DELETE FROM business_profiles WHERE id = $1`, [targetId]);
    } else if (type === "professional") {
      await db.query(`DELETE FROM professional_services WHERE professional_id = $1`, [targetId]).catch(() => {});
      await db.query(`DELETE FROM platform_reviews WHERE professional_id = $1`, [targetId]).catch(() => {});
      await db.query(`DELETE FROM professional_profiles WHERE id = $1`, [targetId]);
    } else if (type === "course") {
      await db.query(`DELETE FROM business_courses WHERE id = $1`, [targetId]);
    } else if (type === "job") {
      await db.query(`DELETE FROM staff_job_postings WHERE id = $1`, [targetId]);
    } else if (type === "products") {
      await db.query(`DELETE FROM business_products WHERE id = $1`, [targetId]);
    } else if (type === "services") {
      await db.query(`DELETE FROM business_services WHERE id = $1`, [targetId]);
    } else if (["room", "vehicle", "dish", "event", "property", "places", "finance"].includes(type)) {
      if (type === "room") await db.query(`DELETE FROM hotel_rooms WHERE record_id = $1`, [targetId]).catch(() => {});
      if (type === "dish") await db.query(`DELETE FROM dishes WHERE record_id = $1`, [targetId]).catch(() => {});
      if (type === "event") await db.query(`DELETE FROM events WHERE record_id = $1`, [targetId]).catch(() => {});
      await db.query(`DELETE FROM business_records WHERE id = $1`, [targetId]);
    }

    return NextResponse.json({
      success: true,
      message: `Listing #${targetId} deleted successfully`,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete listing" },
      { status: 500 }
    );
  }
}
