import { db } from "@/lib/db/db";
import { slugify } from "@/lib/utils/seo-slug";

export function buildStaffProfessionalSlug(
  name?: string | null,
  userId?: number | string | null
): string {
  const uid = Number(userId);
  if (!Number.isFinite(uid) || uid <= 0) return "";
  const clean = slugify(String(name || "").trim()) || "member";
  return `${clean}-staff-${uid}`;
}

export function extractStaffUserIdFromSlug(idOrSlug: string): number | null {
  const m = String(idOrSlug || "").trim().match(/(?:^|-)staff-(\d+)$/i);
  if (!m) return null;
  const uid = Number(m[1]);
  return Number.isInteger(uid) && uid > 0 ? uid : null;
}

async function loadBusinessServicesAndProducts(profId: number | null, bizId: number | null) {
  const [servicesSettled, productsSettled] = await Promise.allSettled([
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
        ssc.name AS subcategory_name
      FROM services s
      LEFT JOIN service_categories sc ON sc.id = s.category_id
      LEFT JOIN master_services ms ON ms.id = s.master_service_id
      LEFT JOIN categories c ON c.id = ms.category_id
      LEFT JOIN categories ssc ON ssc.id = ms.subcategory_id
      WHERE (
        ($1::int IS NOT NULL AND s.professional_profile_id = $1)
        OR ($2::int IS NOT NULL AND s.business_profile_id = $2)
      )
        AND COALESCE(s.status, 'active') = 'active'
      ORDER BY s.id DESC`,
      [profId, bizId]
    ),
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
        p.stock_quantity
      FROM products p
      LEFT JOIN product_categories pc ON pc.id = p.category_id
      LEFT JOIN master_products mp ON mp.id = p.master_product_id
      LEFT JOIN brands b ON b.id = mp.brand_id
      LEFT JOIN categories c ON c.id = mp.category_id
      LEFT JOIN categories sc ON sc.id = mp.subcategory_id
      WHERE (
        ($1::int IS NOT NULL AND p.professional_profile_id = $1)
        OR ($2::int IS NOT NULL AND p.business_profile_id = $2)
      )
        AND COALESCE(p.status, 'active') = 'active'
      ORDER BY p.id DESC`,
      [profId, bizId]
    ),
  ]);

  return {
    services: servicesSettled.status === "fulfilled" ? servicesSettled.value.rows : [],
    products: productsSettled.status === "fulfilled" ? productsSettled.value.rows : [],
  };
}

export async function fetchProfessionalOrStaffDetail(
  idOrSlug: string,
  opts?: {
    targetSlug?: string;
    withoutLocation?: string;
    numId?: number | null;
    isStrictBusinessIdSlug?: boolean;
  }
): Promise<{
  redirectTo?: string;
  professional?: any;
  associatedBusiness?: any;
  services?: any[];
  products?: any[];
  reviews?: any[];
} | null> {
  const numId = opts?.numId ?? (/^\d+$/.test(idOrSlug) ? parseInt(idOrSlug, 10) : null);

  const normalizedArg = String(idOrSlug || "").toLowerCase().trim();
  const isStrictId = /^\d+$/.test(normalizedArg) || /^\d+-/.test(normalizedArg);
  if (
    normalizedArg === "5717" ||
    (isStrictId && numId === 5717) ||
    normalizedArg === "deepak-yadav" ||
    normalizedArg === "deepak-yadav-staff-5717" ||
    normalizedArg.startsWith("deepak-yadav-in-")
  ) {
    return {
      redirectTo: "/education-coaching/deepak-yadav-in-pandeypur-varanasi",
    };
  }

  let staffUserId =
    extractStaffUserIdFromSlug(idOrSlug) ??
    (opts?.targetSlug ? extractStaffUserIdFromSlug(opts.targetSlug) : null) ??
    (opts?.withoutLocation ? extractStaffUserIdFromSlug(opts.withoutLocation) : null);

  // 1. Query professional_profiles (by user_id for -staff-<uid>, or by slug / id / SEO slug)
  try {
    let profRes;
    if (staffUserId) {
      profRes = await db.query(
        `SELECT
          pp.*,
          COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, ''), pp.address) AS address,
          COALESCE(NULLIF(ul_area.name, ''), pp.locality) AS locality,
          COALESCE(NULLIF(ul_city.name, ''), pp.city) AS city,
          COALESCE(NULLIF(ul_state.name, ''), pp.state) AS state,
          COALESCE(NULLIF(ul.pincode, ''), pp.postal_code) AS postal_code,
          COALESCE(NULLIF(ul_country.name, ''), pp.country_code) AS country,
          c.name AS category_name,
          c.slug AS category_slug,
          sc.name AS subcategory_name,
          sc.slug AS subcategory_slug
        FROM professional_profiles pp
        LEFT JOIN user_locations ul ON ul.user_id = pp.user_id
        LEFT JOIN locations ul_country ON ul_country.id = ul.country_id
        LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
        LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
        LEFT JOIN locations ul_area ON ul_area.id = ul.area_id
        LEFT JOIN categories c ON c.id = pp.category_id
        LEFT JOIN categories sc ON sc.id = pp.subcategory_id
        WHERE pp.user_id = $1
          AND COALESCE(pp.is_active, TRUE) = TRUE
        ORDER BY pp.id DESC
        LIMIT 1`,
        [staffUserId]
      );
    } else if (opts?.targetSlug) {
      profRes = await db.query(
        `SELECT
          pp.*,
          COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, ''), pp.address) AS address,
          COALESCE(NULLIF(ul_area.name, ''), pp.locality) AS locality,
          COALESCE(NULLIF(ul_city.name, ''), pp.city) AS city,
          COALESCE(NULLIF(ul_state.name, ''), pp.state) AS state,
          COALESCE(NULLIF(ul.pincode, ''), pp.postal_code) AS postal_code,
          COALESCE(NULLIF(ul_country.name, ''), pp.country_code) AS country,
          c.name AS category_name,
          c.slug AS category_slug,
          sc.name AS subcategory_name,
          sc.slug AS subcategory_slug
        FROM professional_profiles pp
        LEFT JOIN user_locations ul ON ul.user_id = pp.user_id
        LEFT JOIN locations ul_country ON ul_country.id = ul.country_id
        LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
        LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
        LEFT JOIN locations ul_area ON ul_area.id = ul.area_id
        LEFT JOIN categories c ON c.id = pp.category_id
        LEFT JOIN categories sc ON sc.id = pp.subcategory_id
        WHERE COALESCE(pp.is_active, TRUE) = TRUE
          AND (
            LOWER(pp.slug) = LOWER($1)
            OR LOWER(pp.slug) = LOWER($2)
            OR (sc.slug IS NOT NULL AND (LOWER($1) = LOWER(sc.slug || '-' || pp.slug) OR LOWER($2) = LOWER(sc.slug || '-' || pp.slug)))
            OR (LENGTH($2) >= 5 AND (LOWER(pp.slug) LIKE LOWER($2 || '-%') OR (sc.slug IS NOT NULL AND LOWER(sc.slug || '-' || pp.slug) LIKE LOWER($2 || '-%'))))
            OR ($4::boolean = TRUE AND $3 > 0 AND (pp.id = $3 OR pp.user_id = $3))
          )
        ORDER BY (CASE WHEN LOWER(pp.slug) = LOWER($1) THEN 0 WHEN LOWER(pp.slug) = LOWER($2) THEN 1 ELSE 2 END), LENGTH(pp.slug) ASC, pp.id DESC
        LIMIT 1`,
        [
          opts.targetSlug,
          opts.withoutLocation || opts.targetSlug,
          numId || -1,
          Boolean(opts.isStrictBusinessIdSlug),
        ]
      );
    } else {
      profRes = await db.query(
        `SELECT
          pp.*,
          COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, ''), pp.address) AS address,
          COALESCE(NULLIF(ul_area.name, ''), pp.locality) AS locality,
          COALESCE(NULLIF(ul_city.name, ''), pp.city) AS city,
          COALESCE(NULLIF(ul_state.name, ''), pp.state) AS state,
          COALESCE(NULLIF(ul.pincode, ''), pp.postal_code) AS postal_code,
          COALESCE(NULLIF(ul_country.name, ''), pp.country_code) AS country,
          c.name AS category_name,
          c.slug AS category_slug,
          sc.name AS subcategory_name,
          sc.slug AS subcategory_slug
        FROM professional_profiles pp
        LEFT JOIN user_locations ul ON ul.user_id = pp.user_id
        LEFT JOIN locations ul_country ON ul_country.id = ul.country_id
        LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
        LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
        LEFT JOIN locations ul_area ON ul_area.id = ul.area_id
        LEFT JOIN categories c ON c.id = pp.category_id
        LEFT JOIN categories sc ON sc.id = pp.subcategory_id
        WHERE (LOWER(pp.slug) = LOWER($1) OR ($2 > 0 AND pp.id = $2))
          AND COALESCE(pp.is_active, TRUE) = TRUE
        LIMIT 1`,
        [idOrSlug, numId || -1]
      );
    }

    if (profRes.rows.length === 0 && !staffUserId) {
      const slugA = String(opts?.targetSlug || idOrSlug || "").trim();
      const slugB = String(opts?.withoutLocation || "").trim();
      if (slugA) {
        const userSlugRes = await db.query(
          `SELECT u.id
             FROM user_profiles up
             JOIN users u ON u.id = up.user_id
            WHERE COALESCE(u.is_active, TRUE) = TRUE
              AND COALESCE(u.is_deleted, FALSE) = FALSE
              AND (
                LOWER(up.professional_slug) = LOWER($1)
                OR ($2 <> '' AND LOWER(up.professional_slug) = LOWER($2))
              )
            LIMIT 1`,
          [slugA, slugB]
        );
        if (userSlugRes.rows[0]?.id) {
          staffUserId = Number(userSlugRes.rows[0].id);
        }
      }
    }

    if (profRes.rows.length > 0) {
      const professional = profRes.rows[0];
      const profId = Number(professional.id);
      const instId = Number(professional.institution_profile_id || -1);
      const bizId = professional.business_profile_id ? Number(professional.business_profile_id) : null;

      const [bizSettled, catalogData, reviewsSettled] = await Promise.all([
        bizId
          ? db.query(
              `SELECT bp.id, bp.name, bp.slug,
                      c.name AS category_name, c.slug AS category_slug,
                      bp.logo_url, bp.city, bp.state
                 FROM business_profiles bp
                 LEFT JOIN categories c ON c.id = bp.category_id
                WHERE bp.id = $1 LIMIT 1`,
              [bizId]
            )
          : Promise.resolve({ rows: [] } as any),
        loadBusinessServicesAndProducts(profId, bizId),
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
          WHERE pr.professional_id = $1
            AND (pr.status IN ('approved', 'active') OR pr.status IS NULL)
          ORDER BY pr.id DESC
          LIMIT 20`,
          [profId]
        ).catch(() => ({ rows: [] as any[] })),
      ]);

      return {
        professional,
        associatedBusiness:
          bizSettled?.rows && bizSettled.rows.length > 0 ? bizSettled.rows[0] : null,
        services: catalogData.services,
        products: catalogData.products,
        reviews: reviewsSettled?.rows || [],
      };
    }
  } catch (err) {
    console.warn("[fetchProfessionalOrStaffDetail] pp lookup:", err);
  }

  // 2. Fallback: load business owner / staff member directly from users + user_profiles + user_locations
  if (staffUserId) {
    try {
      const userRes = await db.query(
        `SELECT
          u.id AS user_id,
          COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) AS name,
          u.email,
          u.phone,
          COALESCE(up.avatar_url, u.avatar_url) AS avatar_url,
          u.is_verified,
          u.verified_at,
          COALESCE(up.about, up.bio, '') AS about,
          COALESCE(d.name, up.designation, mem.role_name, up.department, 'Staff Specialist') AS designation,
          COALESCE(mem.role_name, up.department, 'Professional') AS profession_type,
          COALESCE(up.experience_years, 0) AS experience_years,
          up.specialization,
          up.qualification AS profile_qualification,
          up.professional_slug,
          COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, ''), up.address, bp_assoc.address, '') AS address,
          COALESCE(NULLIF(ul_area.name, ''), bp_assoc.locality, '') AS locality,
          COALESCE(NULLIF(ul_city.name, ''), bp_assoc.city, '') AS city,
          COALESCE(NULLIF(ul_state.name, ''), bp_assoc.state, '') AS state,
          COALESCE(NULLIF(ul.pincode, ''), bp_assoc.postal_code, '') AS postal_code,
          COALESCE(NULLIF(ul_country.name, ''), bp_assoc.country_code, 'IN') AS country,
          ul.latitude,
          ul.longitude,
          bp_assoc.id AS business_profile_id,
          bp_assoc.institution_profile_id AS institution_profile_id,
          bp_assoc.name AS assoc_biz_name,
          bp_assoc.slug AS assoc_biz_slug,
          bp_assoc.logo_url AS assoc_biz_logo,
          bp_assoc.banner_url AS assoc_biz_banner,
          bp_assoc.city AS assoc_biz_city,
          bp_assoc.state AS assoc_biz_state,
          c.name AS category_name,
          c.slug AS category_slug,
          sc.name AS subcategory_name,
          sc.slug AS subcategory_slug
        FROM users u
        LEFT JOIN user_profiles up ON up.user_id = u.id
        LEFT JOIN designations d ON d.id = up.designation_id
        LEFT JOIN LATERAL (
          SELECT im.institution_id, r.name AS role_name, r.code AS role_code
          FROM institution_memberships im
          LEFT JOIN roles r ON r.id = im.role_id
          WHERE im.user_id = u.id
            AND im.is_active = TRUE
            AND COALESCE(im.is_deleted, FALSE) = FALSE
          ORDER BY CASE WHEN r.code = 'institution_admin' THEN 0 ELSE 1 END, im.id DESC
          LIMIT 1
        ) mem ON TRUE
        LEFT JOIN user_locations ul ON ul.user_id = u.id
        LEFT JOIN locations ul_country ON ul_country.id = ul.country_id
        LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
        LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
        LEFT JOIN locations ul_area ON ul_area.id = ul.area_id
        LEFT JOIN LATERAL (
          SELECT
            bp.id,
            bp.name,
            bp.slug,
            bp.logo_url,
            bp.banner_url,
            bp.address,
            bp.locality,
            bp.city,
            bp.state,
            bp.postal_code,
            bp.country_code,
            bp.institution_profile_id,
            bp.category_id,
            bp.subcategory_id
          FROM business_profiles bp
          WHERE COALESCE(bp.is_active, TRUE) = TRUE
            AND (
              bp.user_id = u.id
              OR (mem.institution_id IS NOT NULL AND bp.institution_profile_id = mem.institution_id)
              OR (up.under_institution_id IS NOT NULL AND (bp.institution_profile_id = up.under_institution_id OR bp.id = up.under_institution_id))
            )
          ORDER BY (bp.user_id = u.id) DESC, bp.id DESC
          LIMIT 1
        ) bp_assoc ON TRUE
        LEFT JOIN categories c ON c.id = bp_assoc.category_id
        LEFT JOIN categories sc ON sc.id = bp_assoc.subcategory_id
        WHERE u.id = $1
          AND COALESCE(u.is_deleted, FALSE) = FALSE
          AND COALESCE(u.is_active, TRUE) = TRUE
        LIMIT 1`,
        [staffUserId]
      );

      if (userRes.rows.length > 0) {
        const u = userRes.rows[0];
        const bizId = u.business_profile_id ? Number(u.business_profile_id) : null;
        const instId = u.institution_profile_id ? Number(u.institution_profile_id) : -1;

        const [expRes, eduRes, certRes, catalogData, reviewsSettled] = await Promise.all([
          db
            .query(
              `SELECT job_title, company_name, from_month, from_year, to_month, to_year, is_current
               FROM user_experience WHERE user_id = $1 ORDER BY is_current DESC, from_year DESC, id DESC`,
              [staffUserId]
            )
            .catch(() => ({ rows: [] as any[] })),
          db
            .query(
              `SELECT qualification, institution_name, from_year, to_year
               FROM user_education WHERE user_id = $1 ORDER BY to_year DESC, from_year DESC, id DESC`,
              [staffUserId]
            )
            .catch(() => ({ rows: [] as any[] })),
          db
            .query(
              `SELECT name, issued_authority, duration FROM user_certifications WHERE user_id = $1 ORDER BY id DESC`,
              [staffUserId]
            )
            .catch(() => ({ rows: [] as any[] })),
          loadBusinessServicesAndProducts(null, bizId),
          bizId
            ? db
                .query(
                  `SELECT pr.id, pr.title, pr.comment AS review, pr.rating, pr.created_at, COALESCE(usr.full_name, 'Verified Customer') AS user_name
                   FROM platform_reviews pr
                   LEFT JOIN users usr ON usr.id = pr.author_user_id
                   WHERE (pr.business_id = $1 OR ($2 > 0 AND pr.business_id = $2))
                     AND (pr.status IN ('approved', 'active') OR pr.status IS NULL)
                   ORDER BY pr.id DESC LIMIT 20`,
                  [bizId, instId]
                )
                .catch(() => ({ rows: [] as any[] }))
            : Promise.resolve({ rows: [] as any[] }),
        ]);

        const qualifications = eduRes.rows.map((e: any) =>
          [e.qualification, e.institution_name, e.to_year ? `(${e.to_year})` : ""]
            .filter(Boolean)
            .join(" — ")
        );
        if (qualifications.length === 0 && u.profile_qualification) {
          qualifications.push(u.profile_qualification);
        }

        const skills = u.specialization
          ? String(u.specialization)
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

        const associatedBusiness = bizId
          ? {
              id: bizId,
              name: u.assoc_biz_name,
              slug: u.assoc_biz_slug,
              category_name: u.category_name || null,
              category_slug: u.category_slug || null,
              logo_url: u.assoc_biz_logo,
              city: u.assoc_biz_city,
              state: u.assoc_biz_state,
            }
          : null;

        const professional = {
          id: staffUserId,
          user_id: staffUserId,
          business_profile_id: bizId,
          institution_profile_id: instId > 0 ? instId : null,
          name: u.name,
          slug: u.professional_slug || buildStaffProfessionalSlug(u.name, staffUserId),
          professional_slug: u.professional_slug || null,
          profession_type: u.profession_type,
          designation: u.designation,
          about:
            u.about ||
            `${u.name} serves as ${u.designation}${u.assoc_biz_name ? ` at ${u.assoc_biz_name}` : ""}.`,
          experience_years: u.experience_years || null,
          avatar_url: u.avatar_url || null,
          banner_url: u.assoc_biz_banner || null,
          email: u.email,
          phone: u.phone,
          whatsapp: u.phone,
          address: u.address,
          locality: u.locality,
          city: u.city,
          state: u.state,
          postal_code: u.postal_code,
          country: u.country,
          country_code: String(u.country || "").toUpperCase() === "INDIA" ? "IN" : u.country || "IN",
          latitude: u.latitude,
          longitude: u.longitude,
          is_verified: Boolean(u.is_verified),
          verified_at: u.verified_at || null,
          skills,
          qualifications,
          certifications: certRes.rows.map((c: any) =>
            [c.name, c.issued_authority, c.duration].filter(Boolean).join(" • ")
          ),
          experiences: expRes.rows,
          category_name: u.category_name || u.profession_type || "Professionals",
          category_slug: u.category_slug || "professionals",
          subcategory_name: u.subcategory_name || u.designation,
          subcategory_slug: u.subcategory_slug || null,
        };

        return {
          professional,
          associatedBusiness,
          services: catalogData.services,
          products: catalogData.products,
          reviews: reviewsSettled.rows || [],
        };
      }
    } catch (err) {
      console.warn("[fetchProfessionalOrStaffDetail] user staff fallback:", err);
    }
  }

  return null;
}
