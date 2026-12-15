import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getInstitutionTenantByHost, getRequestHost } from "@/lib/tenancy/institution-domain";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { getAllCompanyFaqs, getCompanyPaymentMethods } from "@/lib/queries/company";

export type PublicInstitutionProfile = {
  id: number;
  name: string;
  company_name?: string | null;
  brand_name?: string | null;
  legal_name?: string | null;
  tagline?: string | null;
  slug: string | null;
  type_name: string | null;
  subtype_name: string | null;
  phone: string | null;
  toll_free?: string | null;
  email: string | null;
  established_year: number | null;
  website: string | null;
  about: string | null;
  mission: string | null;
  vision: string | null;
  goal: string | null;
  founder_name: string | null;
  founder_title: string | null;
  founder_image_url: string | null;
  founder_about: string | null;
  location_name: string | null;
  full_address: string | null;
  address?: string | null;
  headquarters_address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  locality?: string | null;
  whatsapp?: string | null;
  business_id?: number | null;
  institution_profile_id?: number | null;
  business_type?: string | null;
  is_active?: boolean;
  working_hours?: string | null;
  opening_hours?: Record<string, unknown> | string | null;
  social_links?: Record<string, unknown> | null;
  registration_no?: string | null;
  cin_number?: string | null;
  gstin?: string | null;
  certified_or_affiliated_with?: string | null;
  board_name: string | null;
  parent_university_name: string | null;
  student_count: number;
  course_count: number;
  logo_url: string | null;
  banner_url: string | null;
  image_url: string | null;
  gallery_images?: string[] | null;
  is_platform_company?: boolean;
  branches?: any[];
  payment_methods?: any[];
  faqs?: any[];
};

function getPositiveInt(value: string | null, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export async function handlePublicInstitutionsGet(req: Request) {
  const url = new URL(req.url);
  const page = getPositiveInt(url.searchParams.get("page"), 1);
  const limit = Math.min(getPositiveInt(url.searchParams.get("limit"), 12), 100);
  const offset = (page - 1) * limit;
  const search = url.searchParams.get("search")?.trim() || "";
  const typeFilter = url.searchParams.get("type") || "all";
  const locationFilter = url.searchParams.get("location") || "all";
  const numericSearch = /^\d+$/.test(search) ? Number(search) : null;
  const tenant = await getInstitutionTenantByHost(db, getRequestHost(req));

  const where: string[] = ["COALESCE(p.is_deleted, FALSE) = FALSE", "p.is_active = TRUE"];
  const params: unknown[] = [];

  if (tenant) {
    params.push(tenant.institution_id);
    where.push(`p.id = $${params.length}`);
  }

  if (search) {
    params.push(search, numericSearch);
    where.push(`
      (
        ($${params.length}::int IS NOT NULL AND p.id = $${params.length}::int)
        OR (
          $${params.length}::int IS NULL
          AND (
            p.name ILIKE '%' || $${params.length - 1} || '%'
            OR p.slug ILIKE '%' || $${params.length - 1} || '%'
          )
        )
      )
    `);
  }

  if (typeFilter !== "all") {
    params.push(`%${typeFilter}%`);
    where.push(`(it.name ILIKE $${params.length} OR it.slug ILIKE $${params.length})`);
  }

  if (locationFilter !== "all") {
    params.push(`%${locationFilter}%`);
    where.push(`(l.name ILIKE $${params.length} OR COALESCE(p.city, '') ILIKE $${params.length} OR COALESCE(p.address, '') ILIKE $${params.length})`);
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;

  const [dataResult, countResult] = await Promise.all([
    db.query(
      `
        SELECT
          p.id,
          p.name,
          p.slug,
          p.phone,
          p.email,
          p.established_year,
          p.website,
          p.about,
          it.name AS type_name,
          ist.name AS subtype_name,
          l.name AS location_name,
          COALESCE((
            SELECT COUNT(*)::int
            FROM student_enrollments se
            WHERE se.institution_id = p.id AND COALESCE(se.is_deleted, FALSE) = FALSE
          ), 0) AS student_count,
          COALESCE((
            SELECT COUNT(*)::int
            FROM institution_programs ip
            WHERE ip.institution_id = p.id AND COALESCE(ip.is_deleted, FALSE) = FALSE
          ), 0) AS course_count,
          (
            SELECT media.url
            FROM institution_media media
            WHERE media.institution_id = p.id
              AND COALESCE(media.is_deleted, FALSE) = FALSE
              AND media.url IS NOT NULL AND media.url <> ''
              AND (lower(COALESCE(media.media_type, '')) = 'logo' OR lower(COALESCE(media.title, '')) LIKE '%logo%')
            ORDER BY media.sort_order ASC, media.id ASC
            LIMIT 1
          ) AS logo_url,
          (
            SELECT media.url
            FROM institution_media media
            WHERE media.institution_id = p.id
              AND COALESCE(media.is_deleted, FALSE) = FALSE
              AND media.url IS NOT NULL AND media.url <> ''
              AND lower(COALESCE(media.media_type, '')) IN ('image', 'photo', 'banner', 'cover')
            ORDER BY media.sort_order ASC, media.id ASC
            LIMIT 1
          ) AS image_url,
          COALESCE((
            SELECT ROUND(AVG(er.rating), 1)::numeric(3,1)
            FROM entity_reviews er
            WHERE er.entity_type = 'institution' AND er.entity_id = p.id
          ), 4.8) AS avg_rating,
          COALESCE((
            SELECT COUNT(*)::int
            FROM entity_reviews er
            WHERE er.entity_type = 'institution' AND er.entity_id = p.id
          ), 0) AS reviews_count
        FROM institution_profiles p
        LEFT JOIN institution_types it ON it.id = p.institution_type_id
        LEFT JOIN institution_subtypes ist ON ist.id = p.institution_subtype_id
        LEFT JOIN locations l ON l.id = p.location_id
        ${whereSql}
        ORDER BY p.id DESC
        LIMIT $${params.length + 1}
        OFFSET $${params.length + 2}
      `,
      [...params, limit, offset]
    ),
    db.query<{ count: number }>(
      `
        SELECT COUNT(*)::int AS count
        FROM institution_profiles p
        LEFT JOIN institution_types it ON it.id = p.institution_type_id
        LEFT JOIN locations l ON l.id = p.location_id
        ${whereSql}
      `,
      params
    ),
  ]);

  const total = Number(countResult.rows[0]?.count ?? 0);
  return NextResponse.json({
    data: dataResult.rows,
    pageCount: Math.ceil(total / limit),
    total,
    page,
    limit,
  });
}

export async function getPlatformCompanyPublicProfile(): Promise<PublicInstitutionProfile | null> {
  try {
    let pciRes = await db.query(
      `SELECT * FROM platform_company_info
       WHERE business_id IS NULL
          OR LOWER(COALESCE(website_url, '')) LIKE '%143panda%'
          OR LOWER(COALESCE(company_name, '')) LIKE '%143 panda%'
          OR LOWER(COALESCE(brand_name, '')) LIKE '%143 panda%'
       ORDER BY
         CASE WHEN business_id IS NULL THEN 0 ELSE 1 END,
         CASE WHEN LOWER(COALESCE(website_url, '')) LIKE '%143panda%' THEN 0 ELSE 1 END,
         id ASC
       LIMIT 1`
    );
    if (pciRes.rows.length === 0) {
      pciRes = await db.query(`SELECT * FROM platform_company_info ORDER BY id ASC LIMIT 1`);
    }
    const pci = pciRes.rows[0];
    if (!pci) return null;

    let branchRows: any[] = [];
    try {
      const brRes = await db.query(
        `SELECT id, branch_name, address, locality, city, state, pincode, phone, email, map_url, manager_name, is_headquarters, branch_type
         FROM platform_branches
         WHERE business_id IS NULL AND COALESCE(status, 'active') = 'active'
         ORDER BY is_headquarters DESC, id ASC`
      );
      branchRows = brRes.rows || [];
    } catch {
      branchRows = [];
    }

    let pageMetaSocial: Record<string, string> = {};
    let contactPageMeta: Record<string, any> = {};
    try {
      const cpRes = await db.query(
        `SELECT slug, metadata FROM company_pages WHERE business_id IS NULL AND slug IN ('social-links', 'contact-us')`
      );
      for (const row of cpRes.rows) {
        if (row.slug === "social-links" && row.metadata && typeof row.metadata === "object") {
          for (const [k, v] of Object.entries(row.metadata as Record<string, unknown>)) {
            if (typeof v === "string" && v.trim()) pageMetaSocial[k] = v.trim();
          }
        }
        if (row.slug === "contact-us" && row.metadata && typeof row.metadata === "object") {
          contactPageMeta = row.metadata as Record<string, any>;
        }
      }
    } catch {
      pageMetaSocial = {};
    }

    const mappedBranches = branchRows.map((b: any, idx: number) =>
      mapNormalizedBranchRow(b, idx, pci.working_hours || "Monday - Saturday: 9:00 AM - 6:00 PM IST")
    );
    const primaryHqBranch = mappedBranches.find((b: any) => b.is_primary) || mappedBranches[0] || null;
    const mergedSocialLinks: Record<string, string> = {
      ...pageMetaSocial,
      ...(pci.social_links && typeof pci.social_links === "object" ? pci.social_links : {}),
    };

    const effectiveAddress =
      primaryHqBranch?.address || pci.headquarters_address || contactPageMeta.address || null;
    const effectiveCity = primaryHqBranch?.city || pci.city || null;
    const effectiveState = primaryHqBranch?.state || pci.state || null;
    const effectivePincode = primaryHqBranch?.pincode || pci.pincode || null;
    const effectivePhone =
      primaryHqBranch?.phone || pci.phone || mappedBranches[0]?.phones?.[0]?.phone || contactPageMeta.phone || null;
    const effectiveEmail =
      primaryHqBranch?.email || pci.support_email || mappedBranches[0]?.emails?.[0]?.email || contactPageMeta.email || null;
    const effectiveWhatsapp =
      pci.whatsapp || mergedSocialLinks.whatsapp || contactPageMeta.whatsapp || null;

    const fullAddress =
      [effectiveAddress, primaryHqBranch?.locality, effectiveCity, effectiveState, effectivePincode]
        .filter(Boolean)
        .join(", ") || null;

    const [paymentMethods, faqs] = await Promise.all([
      getCompanyPaymentMethods(db, { businessId: null, institutionId: null, activeOnly: true }).catch(() => []),
      getAllCompanyFaqs(db, true, null).catch(() => []),
    ]);

    return {
      id: 0,
      is_platform_company: true,
      name: pci.brand_name || pci.company_name || "143Panda",
      company_name: pci.company_name || null,
      brand_name: pci.brand_name || null,
      legal_name: pci.company_name || null,
      tagline: pci.tagline || null,
      slug: null,
      type_name: "Platform Company",
      subtype_name: null,
      phone: effectivePhone,
      whatsapp: effectiveWhatsapp,
      toll_free: pci.toll_free || null,
      email: effectiveEmail,
      established_year: pci.established_year ? Number(pci.established_year) : null,
      website: pci.website_url || null,
      about: pci.about || null,
      mission: pci.mission || null,
      vision: pci.vision || null,
      goal: pci.goal || null,
      founder_name: pci.founder_name || null,
      founder_title: pci.founder_title || null,
      founder_image_url: pci.founder_image_url || null,
      founder_about: pci.founder_about || null,
      location_name: [effectiveCity, effectiveState].filter(Boolean).join(", ") || null,
      full_address: fullAddress,
      address: effectiveAddress,
      headquarters_address: effectiveAddress,
      city: effectiveCity,
      state: effectiveState,
      pincode: effectivePincode,
      working_hours: pci.working_hours || contactPageMeta.working_hours || null,
      opening_hours: pci.opening_hours || null,
      social_links: mergedSocialLinks,
      registration_no: pci.registration_no || null,
      cin_number: pci.cin_number || null,
      gstin: pci.gstin || null,
      certified_or_affiliated_with: pci.certified_or_affiliated_with || null,
      board_name: null,
      parent_university_name: null,
      student_count: 0,
      course_count: 0,
      logo_url: pci.logo_url || null,
      banner_url: pci.banner_url || null,
      image_url: pci.banner_url || pci.logo_url || null,
      branches: mappedBranches,
      payment_methods: paymentMethods,
      faqs,
    };
  } catch (err) {
    console.warn("[getPlatformCompanyPublicProfile] fallback:", err);
    return null;
  }
}

function mapNormalizedBranchRow(b: any, idx: number, defaultWorkingHours: string) {
  const isMain = Boolean(b.is_primary ?? b.is_main ?? b.is_headquarters ?? idx === 0);
  const phones =
    Array.isArray(b.phones) && b.phones.length > 0
      ? b.phones
      : [
          ...(b.phone ? [{ id: "1", title: "Office Phone", phone: String(b.phone), type: "phone" }] : []),
          ...(b.whatsapp && b.whatsapp !== b.phone
            ? [{ id: "2", title: "WhatsApp", phone: String(b.whatsapp), type: "whatsapp" }]
            : []),
        ];
  const emails =
    Array.isArray(b.emails) && b.emails.length > 0
      ? b.emails
      : b.email
        ? [{ id: "1", title: "General Email", email: String(b.email) }]
        : [];
  const pincode = b.pincode || b.postal_code || null;

  return {
    id: b.id ?? idx + 1,
    branch_name: b.branch_name || b.name || (isMain ? "Headquarters / Main Office" : `Branch ${idx + 1}`),
    name: b.name || b.branch_name || (isMain ? "Headquarters / Main Office" : `Branch ${idx + 1}`),
    address: b.address || null,
    locality: b.locality || null,
    city: b.city || null,
    state: b.state || null,
    pincode,
    postal_code: pincode,
    phone: b.phone || phones[0]?.phone || null,
    whatsapp: b.whatsapp || null,
    email: b.email || emails[0]?.email || null,
    phones,
    emails,
    map_url: b.map_url || null,
    manager_name: b.manager_name || null,
    branch_type: b.branch_type || (isMain ? "Headquarters" : "Branch Office"),
    is_primary: isMain,
    is_main: isMain,
    is_headquarters: isMain,
    working_hours: b.working_hours || defaultWorkingHours,
  };
}

export type ResolvePublicProfileOptions = {
  businessId?: number | null;
  institutionId?: number | null;
  slug?: string | null;
  preferBusiness?: boolean;
};

export async function resolvePublicBusinessOrInstitutionProfile(
  options: ResolvePublicProfileOptions,
): Promise<PublicInstitutionProfile | null> {
  const { businessId = null, institutionId = null, slug = null, preferBusiness = false } = options;
  const lookupId = preferBusiness ? (businessId ?? institutionId) : (institutionId ?? businessId);
  const cleanSlug = slug?.trim() || "";

  if (!lookupId && !cleanSlug) return null;

  // 1. Check business_profiles first (Primary Source of Truth for businesses)
  let bp: any = null;
  try {
    const bpLookup = await db.query(
      `SELECT * FROM business_profiles
       WHERE (
         ($1::int IS NOT NULL AND (id = $1 OR institution_profile_id = $1))
         OR ($2::text <> '' AND LOWER(slug) = LOWER($2))
       )
       ORDER BY (id = $1) DESC, (COALESCE(is_active, TRUE)) DESC
       LIMIT 1`,
      [lookupId, cleanSlug],
    );
    bp = bpLookup.rows[0] ?? null;
  } catch {
    bp = null;
  }

  const resolvedBizId: number | null = bp?.id ?? businessId ?? (preferBusiness ? lookupId : null);
  const instLookupId: number | null = bp?.institution_profile_id ?? institutionId ?? resolvedBizId;

  // 2. Query institution_profiles (if a matching row exists)
  let profile: PublicInstitutionProfile | null = null;
  try {
    const result = await db.query<PublicInstitutionProfile>(
      `
        SELECT
          p.id,
          p.name,
          p.slug,
          it.name AS type_name,
          ist.name AS subtype_name,
          p.phone,
          p.email,
          p.established_year,
          p.website,
          p.about,
          p.mission,
          p.vision,
          p.goal,
          p.founder_name,
          p.founder_title,
          p.founder_image_url,
          p.founder_about,
          l.name AS location_name,
          l.name AS full_address,
          b.name AS board_name,
          pu.name AS parent_university_name,
          p.is_active,
          (
            SELECT media.url
            FROM institution_media media
            WHERE media.institution_id = p.id
              AND COALESCE(media.is_deleted, FALSE) = FALSE
              AND media.url IS NOT NULL
              AND media.url <> ''
              AND (
                lower(COALESCE(media.media_type, '')) = 'logo'
                OR lower(COALESCE(media.title, '')) LIKE '%logo%'
              )
            ORDER BY media.sort_order ASC, media.id ASC
            LIMIT 1
          ) AS logo_url,
          (
            SELECT media.url
            FROM institution_media media
            WHERE media.institution_id = p.id
              AND COALESCE(media.is_deleted, FALSE) = FALSE
              AND media.url IS NOT NULL
              AND media.url <> ''
              AND lower(COALESCE(media.media_type, '')) IN ('image', 'photo', 'banner', 'cover')
            ORDER BY
              CASE WHEN lower(COALESCE(media.title, '')) LIKE '%banner%' OR lower(COALESCE(media.title, '')) LIKE '%cover%' THEN 0 ELSE 1 END,
              media.sort_order ASC,
              media.id ASC
            LIMIT 1
          ) AS banner_url,
          (
            SELECT json_agg(
              json_build_object(
                'id', ib.id,
                'branch_name', ib.branch_name,
                'address', ib.address,
                'city', ib.city,
                'state', ib.state,
                'pincode', ib.pincode,
                'phones', ib.phones,
                'emails', ib.emails,
                'is_primary', ib.is_primary,
                'working_hours', ib.working_hours
              )
            )
            FROM institution_branches ib
            WHERE ib.institution_id = p.id AND COALESCE(ib.is_active, TRUE) = TRUE
          ) AS branches
        FROM institution_profiles p
        LEFT JOIN institution_types it ON it.id = p.institution_type_id
        LEFT JOIN institution_subtypes ist ON ist.id = p.institution_subtype_id
        LEFT JOIN locations l ON l.id = p.location_id
        LEFT JOIN boards b ON b.id = p.board_id
        LEFT JOIN institution_profiles pu ON pu.id = p.parent_university_id
        WHERE (
          ($1::int IS NOT NULL AND p.id = $1)
          OR ($2::text <> '' AND LOWER(p.slug) = LOWER($2))
          OR ($3::int IS NOT NULL AND p.id = $3)
        )
          AND p.is_active = TRUE
          AND COALESCE(p.is_deleted, FALSE) = FALSE
        ORDER BY ($1::int IS NOT NULL AND p.id = $1) DESC, p.id DESC
        LIMIT 1
      `,
      [instLookupId, cleanSlug, resolvedBizId],
    );
    profile = result.rows[0] ?? null;
  } catch {
    profile = null;
  }

  // 3. Query platform_company_info for this business/institution
  let pci: any = null;
  try {
    const pciRes = await db.query(
      `SELECT brand_name, company_name, tagline, logo_url, support_email, phone, whatsapp, toll_free, website_url, about,
              headquarters_address, city, state, pincode, founder_name, founder_title, founder_image_url, founder_about,
              mission, vision, goal, banner_url, established_year, opening_hours, working_hours, social_links,
              registration_no, cin_number, gstin, certified_or_affiliated_with, business_id, institution_id, business_type
       FROM platform_company_info
       WHERE ($1::int IS NOT NULL AND (business_id = $1 OR institution_id = $1))
          OR ($2::int IS NOT NULL AND (business_id = $2 OR institution_id = $2))
       ORDER BY ($1::int IS NOT NULL AND business_id = $1) DESC, ($2::int IS NOT NULL AND institution_id = $2) DESC
       LIMIT 1`,
      [resolvedBizId, instLookupId],
    );
    pci = pciRes.rows[0] ?? null;
  } catch {
    pci = null;
  }

  let scopedSocialFromPages: Record<string, string> = {};
  if (resolvedBizId || instLookupId) {
    try {
      const cpSocialRes = await db.query(
        `SELECT metadata FROM company_pages
         WHERE slug = 'social-links'
           AND (business_id = $1 OR business_id = $2)
         ORDER BY (business_id = $1) DESC
         LIMIT 1`,
        [resolvedBizId, instLookupId],
      );
      const meta = cpSocialRes.rows[0]?.metadata;
      if (meta && typeof meta === "object") {
        for (const [k, v] of Object.entries(meta as Record<string, unknown>)) {
          if (typeof v === "string" && v.trim()) scopedSocialFromPages[k] = v.trim();
        }
      }
    } catch {
      scopedSocialFromPages = {};
    }
  }

  if (!profile && !bp && !pci) return null;

  if (!profile) {
    profile = {
      id: instLookupId ?? resolvedBizId ?? 0,
      business_id: resolvedBizId,
      institution_profile_id: bp?.institution_profile_id ?? pci?.institution_id ?? null,
      name: bp?.name || pci?.brand_name || pci?.company_name || "Business",
      slug: bp?.slug || cleanSlug || null,
      type_name: bp?.business_type || pci?.business_type || "Business",
      subtype_name: null,
      phone: bp?.phone || pci?.phone || null,
      email: bp?.email || pci?.support_email || null,
      established_year: bp?.established_year ?? pci?.established_year ?? null,
      website: bp?.website || pci?.website_url || null,
      about: bp?.about || pci?.about || null,
      mission: bp?.mission || pci?.mission || null,
      vision: bp?.vision || pci?.vision || null,
      goal: bp?.goal || pci?.goal || null,
      founder_name: bp?.founder_name || pci?.founder_name || null,
      founder_title: bp?.founder_title || pci?.founder_title || null,
      founder_image_url: bp?.founder_image_url || pci?.founder_image_url || null,
      founder_about: bp?.founder_about || pci?.founder_about || null,
      location_name: null,
      full_address: null,
      board_name: null,
      parent_university_name: null,
      student_count: 0,
      course_count: 0,
      logo_url: bp?.logo_url || pci?.logo_url || null,
      banner_url: bp?.banner_url || pci?.banner_url || null,
      image_url: bp?.banner_url || bp?.logo_url || pci?.banner_url || pci?.logo_url || null,
      is_active: bp?.is_active ?? true,
      branches: [],
    };
  }

  profile.business_id = resolvedBizId ?? profile.business_id ?? profile.id;
  profile.institution_profile_id = bp?.institution_profile_id ?? profile.institution_profile_id ?? null;

  // 4. Overlay Primary Source of Truth: business_profiles
  if (bp) {
    if (bp.name) {
      profile.name = bp.name;
      if (!profile.brand_name) profile.brand_name = bp.name;
    }
    if (bp.legal_name || bp.name) {
      profile.company_name = bp.legal_name || bp.name;
    }
    if (bp.tagline) profile.tagline = bp.tagline;
    if (bp.business_type) profile.business_type = bp.business_type;
    if (bp.slug) profile.slug = bp.slug;
    if (bp.phone) profile.phone = bp.phone;
    if (bp.whatsapp) profile.whatsapp = bp.whatsapp;
    if (bp.email) profile.email = bp.email;
    if (bp.website) profile.website = bp.website;
    if (bp.about) profile.about = bp.about;
    if (bp.logo_url) profile.logo_url = bp.logo_url;
    if (bp.address) {
      profile.address = bp.address;
      profile.headquarters_address = bp.address;
    }
    if (bp.locality) profile.locality = bp.locality;
    if (bp.city) profile.city = bp.city;
    if (bp.state) profile.state = bp.state;
    if (bp.postal_code) profile.pincode = bp.postal_code;
    const bpFullAddress = [bp.address, bp.locality, bp.city, bp.state, bp.postal_code]
      .filter(Boolean)
      .join(", ");
    if (bpFullAddress) {
      profile.full_address = bpFullAddress;
    }
    if (bp.city || bp.state) {
      profile.location_name = [bp.city, bp.state].filter(Boolean).join(", ");
    }
    if (bp.founder_name) profile.founder_name = bp.founder_name;
    if (bp.founder_title) profile.founder_title = bp.founder_title;
    if (bp.founder_image_url) profile.founder_image_url = bp.founder_image_url;
    if (bp.founder_about) profile.founder_about = bp.founder_about;
    if (bp.mission) profile.mission = bp.mission;
    if (bp.vision) profile.vision = bp.vision;
    if (bp.goal) profile.goal = bp.goal;
    if (bp.banner_url) profile.banner_url = bp.banner_url;
    if (bp.established_year) profile.established_year = bp.established_year;
    if (bp.opening_hours) profile.opening_hours = bp.opening_hours;
    if (bp.social_links) profile.social_links = bp.social_links;
    if (bp.registration_no || bp.cin_number) profile.registration_no = bp.registration_no || bp.cin_number;
    if (bp.cin_number) profile.cin_number = bp.cin_number;
    if (bp.gstin) profile.gstin = bp.gstin;
    if (bp.certified_or_affiliated_with) profile.certified_or_affiliated_with = bp.certified_or_affiliated_with;
    if (Array.isArray(bp.gallery_images) && bp.gallery_images.length > 0) {
      profile.gallery_images = bp.gallery_images;
    }
  }

  // 5. Secondary / Fallback overlay: platform_company_info + social-links page metadata
  if (pci) {
    if (!profile.name && (pci.brand_name || pci.company_name)) profile.name = pci.brand_name || pci.company_name;
    if (pci.company_name) profile.company_name = pci.company_name;
    if (pci.brand_name) profile.brand_name = pci.brand_name;
    if (pci.tagline) profile.tagline = pci.tagline;
    if (pci.phone) profile.phone = pci.phone;
    if (pci.whatsapp) profile.whatsapp = pci.whatsapp;
    if (pci.toll_free) profile.toll_free = pci.toll_free;
    if (pci.support_email) profile.email = pci.support_email;
    if (pci.website_url) profile.website = pci.website_url;
    if (!profile.about && pci.about) profile.about = pci.about;
    if (!profile.logo_url && pci.logo_url) profile.logo_url = pci.logo_url;
    if (pci.headquarters_address) {
      profile.address = pci.headquarters_address;
      profile.headquarters_address = pci.headquarters_address;
    }
    if (pci.city) profile.city = pci.city;
    if (pci.state) profile.state = pci.state;
    if (pci.pincode) profile.pincode = pci.pincode;
    const pciFullAddress = [
      profile.headquarters_address || profile.address || pci.headquarters_address,
      profile.locality,
      profile.city || pci.city,
      profile.state || pci.state,
      profile.pincode || pci.pincode,
    ]
      .filter(Boolean)
      .join(", ");
    if (pciFullAddress) {
      profile.full_address = pciFullAddress;
    }
    if (profile.city || profile.state || pci.city) {
      profile.location_name = [profile.city || pci.city, profile.state || pci.state].filter(Boolean).join(", ");
    }
    if (!profile.founder_name && pci.founder_name) profile.founder_name = pci.founder_name;
    if (!profile.founder_title && pci.founder_title) profile.founder_title = pci.founder_title;
    if (!profile.founder_image_url && pci.founder_image_url) profile.founder_image_url = pci.founder_image_url;
    if (!profile.founder_about && pci.founder_about) profile.founder_about = pci.founder_about;
    if (!profile.mission && pci.mission) profile.mission = pci.mission;
    if (!profile.vision && pci.vision) profile.vision = pci.vision;
    if (!profile.goal && pci.goal) profile.goal = pci.goal;
    if (!profile.banner_url && pci.banner_url) profile.banner_url = pci.banner_url;
    if (!profile.established_year && pci.established_year) profile.established_year = pci.established_year;
    if (pci.working_hours) profile.working_hours = pci.working_hours;
    if (!profile.opening_hours && (pci.opening_hours || pci.working_hours)) {
      profile.opening_hours = pci.opening_hours || pci.working_hours;
    }
    if (pci.social_links && typeof pci.social_links === "object") {
      profile.social_links = { ...(profile.social_links || {}), ...pci.social_links };
    }
    if (!profile.registration_no && pci.registration_no) profile.registration_no = pci.registration_no;
    if (!profile.cin_number && pci.cin_number) profile.cin_number = pci.cin_number;
    if (!profile.gstin && pci.gstin) profile.gstin = pci.gstin;
    if (!profile.certified_or_affiliated_with && pci.certified_or_affiliated_with) {
      profile.certified_or_affiliated_with = pci.certified_or_affiliated_with;
    }
  }

  if (Object.keys(scopedSocialFromPages).length > 0) {
    profile.social_links = { ...(profile.social_links || {}), ...scopedSocialFromPages };
    if (!profile.whatsapp && scopedSocialFromPages.whatsapp) {
      profile.whatsapp = scopedSocialFromPages.whatsapp;
    }
  }

  if (!profile.founder_image_url) {
    profile.founder_image_url = "/uploads/media/deepak_yadav_founder.jpg";
  }

  // 6. Branches resolution: platform_branches -> business_profiles.branches -> institution_branches
  const defaultWorkingHours =
    (typeof profile.working_hours === "string" && profile.working_hours.trim()) ||
    "Monday - Saturday: 9:00 AM - 6:00 PM IST";

  try {
    const branchRes = await db.query(
      `SELECT id, branch_name, address, locality, city, state, pincode, phone, email, map_url, manager_name, is_headquarters, branch_type
       FROM platform_branches
       WHERE (
         ($1::int IS NOT NULL AND (business_id = $1 OR institution_id = $1))
         OR ($2::int IS NOT NULL AND (business_id = $2 OR institution_id = $2))
       )
         AND COALESCE(status, 'active') = 'active'
       ORDER BY is_headquarters DESC, id ASC`,
      [resolvedBizId, instLookupId],
    );

    if (branchRes.rows.length > 0) {
      profile.branches = branchRes.rows.map((b: any, idx: number) =>
        mapNormalizedBranchRow(b, idx, defaultWorkingHours),
      );
    } else if (Array.isArray(bp?.branches) && bp.branches.length > 0) {
      profile.branches = bp.branches.map((b: any, idx: number) =>
        mapNormalizedBranchRow(b, idx, defaultWorkingHours),
      );
    } else if (Array.isArray(profile.branches) && profile.branches.length > 0) {
      profile.branches = profile.branches.map((b: any, idx: number) =>
        mapNormalizedBranchRow(b, idx, defaultWorkingHours),
      );
    } else if (instLookupId || resolvedBizId) {
      const ibRes = await db.query(
        `SELECT id, branch_name, address, city, state, pincode, phones, emails, working_hours, is_primary
         FROM institution_branches
         WHERE (
           ($1::int IS NOT NULL AND institution_id = $1)
           OR ($2::int IS NOT NULL AND institution_id = $2)
         )
           AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY is_primary DESC, id ASC`,
        [instLookupId, resolvedBizId],
      );
      if (ibRes.rows.length > 0) {
        profile.branches = ibRes.rows.map((b: any, idx: number) =>
          mapNormalizedBranchRow(b, idx, defaultWorkingHours),
        );
      }
    }
  } catch {
    if (Array.isArray(bp?.branches) && bp.branches.length > 0) {
      profile.branches = bp.branches.map((b: any, idx: number) =>
        mapNormalizedBranchRow(b, idx, defaultWorkingHours),
      );
    }
  }

  // 7. Synchronize HQ contact & address fields from primary HQ branch when explicitly configured
  const primaryBranch = profile.branches?.[0];
  if (primaryBranch) {
    if (primaryBranch.is_primary && primaryBranch.phone) profile.phone = primaryBranch.phone;
    else if (!profile.phone && primaryBranch.phone) profile.phone = primaryBranch.phone;

    if (!profile.whatsapp && primaryBranch.whatsapp) profile.whatsapp = primaryBranch.whatsapp;

    if (primaryBranch.is_primary && primaryBranch.email) profile.email = primaryBranch.email;
    else if (!profile.email && primaryBranch.email) profile.email = primaryBranch.email;

    if (primaryBranch.is_primary && primaryBranch.address) {
      profile.address = primaryBranch.address;
      profile.headquarters_address = primaryBranch.address;
    } else {
      if (!profile.address && primaryBranch.address) profile.address = primaryBranch.address;
      if (!profile.headquarters_address && primaryBranch.address) {
        profile.headquarters_address = primaryBranch.address;
      }
    }

    if (primaryBranch.is_primary && primaryBranch.city) profile.city = primaryBranch.city;
    else if (!profile.city && primaryBranch.city) profile.city = primaryBranch.city;

    if (primaryBranch.is_primary && primaryBranch.state) profile.state = primaryBranch.state;
    else if (!profile.state && primaryBranch.state) profile.state = primaryBranch.state;

    const hqPin = primaryBranch.pincode || primaryBranch.postal_code;
    if (primaryBranch.is_primary && hqPin) profile.pincode = hqPin;
    else if (!profile.pincode && hqPin) profile.pincode = hqPin;

    const branchFullAddr = [
      profile.headquarters_address || profile.address || primaryBranch.address,
      primaryBranch.locality || profile.locality,
      profile.city || primaryBranch.city,
      profile.state || primaryBranch.state,
      profile.pincode || hqPin,
    ]
      .filter(Boolean)
      .join(", ");
    if (branchFullAddr) profile.full_address = branchFullAddr;
    if (profile.city || profile.state) {
      profile.location_name = [profile.city, profile.state].filter(Boolean).join(", ");
    }
  }

  const [paymentMethods, faqs] = await Promise.all([
    getCompanyPaymentMethods(db, {
      businessId: resolvedBizId,
      institutionId: instLookupId,
      activeOnly: true,
    }).catch(() => []),
    getAllCompanyFaqs(db, true, resolvedBizId ?? instLookupId).catch(() => []),
  ]);
  profile.payment_methods = paymentMethods;
  profile.faqs = faqs;

  return profile;
}

export async function getCurrentPublicInstitutionProfile(host: string | null | undefined): Promise<PublicInstitutionProfile | null> {
  const frontendConfig = getFrontendConfig();
  const isBusinessMode = frontendConfig.mode === "business";
  const defaultEnvId =
    process.env.BUSINESS_ID ||
    process.env.NEXT_PUBLIC_BUSINESS_ID ||
    process.env.INSTITUTION_ID ||
    process.env.NEXT_PUBLIC_INSTITUTION_ID ||
    process.env.DEFAULT_INSTITUTION_ID ||
    process.env.NEXT_PUBLIC_DEFAULT_INSTITUTION_ID;

  try {
    // Strictly resolve configured BUSINESS_ID in Business Mode
    if (isBusinessMode && frontendConfig.businessId) {
      return await resolvePublicBusinessOrInstitutionProfile({
        businessId: frontendConfig.businessId,
        institutionId: frontendConfig.institutionId,
        preferBusiness: true,
      });
    }

    let tenant = await getInstitutionTenantByHost(db, host);
    if (!tenant && defaultEnvId && /^\d+$/.test(defaultEnvId.trim()) && Number(defaultEnvId.trim()) > 0) {
      tenant = {
        institution_id: Number(defaultEnvId.trim()),
        institution_name: "Institution",
        institution_slug: null,
        domain: host || null,
        is_primary: true,
        config: {},
      };
    }

    // In Platform Admin / Platform Storefront mode (when no tenant or env business ID is bound), serve platform_company_info directly
    if (!tenant && (frontendConfig.mode === "platform_admin" || frontendConfig.mode === "all")) {
      const platformProfile = await getPlatformCompanyPublicProfile();
      if (platformProfile) return platformProfile;
    }

    if (!tenant || tenant.institution_id === 1) {
      try {
        const bpFirst = await db.query(
          `SELECT id, institution_profile_id, name FROM business_profiles WHERE COALESCE(is_active, TRUE) = TRUE ORDER BY id ASC LIMIT 1`
        );
        if (bpFirst.rows.length > 0) {
          tenant = {
            institution_id: Number(bpFirst.rows[0].institution_profile_id || bpFirst.rows[0].id),
            business_id: Number(bpFirst.rows[0].id),
            institution_name: bpFirst.rows[0].name || "Institution",
            institution_slug: null,
            domain: host || null,
            is_primary: true,
            config: {},
          };
        }
      } catch {}
    }
    if (!tenant) return null;

    return await resolvePublicBusinessOrInstitutionProfile({
      businessId: tenant.business_id ?? null,
      institutionId: tenant.institution_id,
      slug: tenant.institution_slug,
      preferBusiness: Boolean(tenant.business_id),
    });
  } catch (error) {
    console.warn("getCurrentPublicInstitutionProfile fallback:", error);
    return null;
  }
}

export async function getCurrentPublicCompanyScope(host: string | null | undefined) {
  const frontendConfig = getFrontendConfig();
  const profile = await getCurrentPublicInstitutionProfile(host);
  const isBusinessMode = frontendConfig.mode === "business";
  const isPlatformCompany = Boolean(
    profile?.is_platform_company || frontendConfig.mode === "platform_admin"
  );
  const businessId = isPlatformCompany
    ? null
    : profile?.business_id ??
      (isBusinessMode ? frontendConfig.businessId : null) ??
      (profile?.id && profile.id > 0 ? profile.id : null);
  const institutionId = isPlatformCompany
    ? null
    : profile?.institution_profile_id ??
      (profile?.id && profile.id > 0 ? profile.id : null) ??
      frontendConfig.institutionId;

  return {
    profile,
    businessId,
    institutionId,
    isBusinessMode,
    isPlatformCompany,
    brandName: profile?.brand_name || profile?.company_name || profile?.name || "143Panda",
  };
}
