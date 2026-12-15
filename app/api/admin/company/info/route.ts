import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser, isInstitutionAdminUser, isStaffUser, isStudentUser, isParentUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { syncInstitutionAcademicYearsFromTemplates } from "@/lib/queries/academic-sessions";
import { resolveScopedCompanyBusinessContext } from "@/lib/auth/company-business-scope";
import { MAX_BUSINESS_SUBCATEGORIES, normalizeSubcategoryIds, validateSubcategoryLimit } from "@/lib/utils/subcategory-limit";

let companyInfoSchemaReady = false;
let companyInfoSchemaPromise: Promise<void> | null = null;

async function ensureCompanyInfoSchema() {
  if (companyInfoSchemaReady) return;
  if (companyInfoSchemaPromise) return companyInfoSchemaPromise;

  companyInfoSchemaPromise = (async () => {
    try {
      // Check if table already exists first to avoid heavy DDL table locks on every request
      const tableCheck = await db.query(
        `SELECT 1 FROM information_schema.tables WHERE table_name = 'platform_company_info' LIMIT 1`
      );

      if (tableCheck.rows.length === 0) {
        await db.query(`
          CREATE TABLE IF NOT EXISTS platform_company_info (
            id SERIAL PRIMARY KEY,
            company_name TEXT NOT NULL DEFAULT 'EduBird Technologies Pvt. Ltd.',
            brand_name TEXT NOT NULL DEFAULT 'EduBird Platform',
            tagline TEXT DEFAULT 'Next-Gen Education & Institutional Platform',
            logo_url TEXT DEFAULT '/favicon.ico',
            dark_logo_url TEXT,
            favicon_url TEXT DEFAULT '/favicon.ico',
            about TEXT DEFAULT 'EduBird is a unified education management platform providing state-of-the-art tools for institutions, staff, educators, and students.',
            registration_no TEXT DEFAULT 'U72900DL2026PTC123456',
            cin_number TEXT DEFAULT 'U72900DL2026PTC123456',
            gstin VARCHAR(100) DEFAULT '07AAAAA0000A1Z5',
            certified_or_affiliated_with TEXT DEFAULT 'ISO 9001:2015 Certified, UGC Recognized Platform Partner',
            support_email TEXT DEFAULT 'support@edubird.com',
            phone TEXT DEFAULT '+91 98765 43210',
            toll_free TEXT DEFAULT '1800-123-EDUBIRD',
            website_url TEXT DEFAULT 'https://edubird.com',
            headquarters_address TEXT DEFAULT '124, Connaught Place, Central Delhi',
            city TEXT DEFAULT 'New Delhi',
            state TEXT DEFAULT 'Delhi',
            pincode TEXT DEFAULT '110001',
            working_hours TEXT DEFAULT 'Monday - Saturday: 9:00 AM - 6:00 PM IST',
            social_links JSONB DEFAULT '{}'::jsonb,
            updated_at TIMESTAMP DEFAULT timezone('Asia/Kolkata', NOW()),
            updated_by INTEGER,
            business_id INTEGER,
            institution_id INTEGER,
            listing_type VARCHAR(50) DEFAULT 'business',
            category_id INTEGER,
            subcategory_id INTEGER,
            subcategory_ids INTEGER[],
            business_type VARCHAR(255),
            experience_years INTEGER,
            skills TEXT,
            qualifications TEXT,
            banner_url TEXT,
            gallery_images TEXT[],
            founder_name TEXT,
            founder_title TEXT,
            founder_image_url TEXT,
            founder_about TEXT,
            mission TEXT,
            vision TEXT,
            goal TEXT,
            established_year INTEGER,
            opening_hours JSONB
          );

          INSERT INTO platform_company_info (id, company_name, brand_name, tagline, logo_url, support_email, phone, city, state, pincode)
          VALUES (1, 'EduBird Technologies Pvt. Ltd.', 'EduBird Platform', 'Next-Gen Education & Institutional Platform', '/favicon.ico', 'support@edubird.com', '+91 98765 43210', 'New Delhi', 'Delhi', '110001')
          ON CONFLICT (id) DO NOTHING;

          SELECT setval(
            pg_get_serial_sequence('platform_company_info', 'id'),
            GREATEST(COALESCE((SELECT MAX(id) FROM platform_company_info), 1) + 10, 10),
            true
          );

          CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_company_info_business_id ON platform_company_info(business_id) WHERE business_id IS NOT NULL;
        `);
      }

      await db.query(`
        ALTER TABLE platform_company_info
          ADD COLUMN IF NOT EXISTS whatsapp TEXT;
      `);

      await db.query(`
        ALTER TABLE business_profiles
          ADD COLUMN IF NOT EXISTS legal_name TEXT,
          ADD COLUMN IF NOT EXISTS tagline TEXT,
          ADD COLUMN IF NOT EXISTS registration_no TEXT,
          ADD COLUMN IF NOT EXISTS cin_number TEXT,
          ADD COLUMN IF NOT EXISTS gstin TEXT,
          ADD COLUMN IF NOT EXISTS certified_or_affiliated_with TEXT,
          ADD COLUMN IF NOT EXISTS founder_name TEXT,
          ADD COLUMN IF NOT EXISTS founder_title TEXT,
          ADD COLUMN IF NOT EXISTS founder_image_url TEXT,
          ADD COLUMN IF NOT EXISTS founder_about TEXT,
          ADD COLUMN IF NOT EXISTS mission TEXT,
          ADD COLUMN IF NOT EXISTS vision TEXT,
          ADD COLUMN IF NOT EXISTS goal TEXT;
      `);

      companyInfoSchemaReady = true;
    } catch (err: any) {
      console.warn("[ensureCompanyInfoSchema] init:", err?.message || err);
      companyInfoSchemaReady = true;
    } finally {
      companyInfoSchemaPromise = null;
    }
  })();

  return companyInfoSchemaPromise;
}

const EMPTY_COMPANY_DRAFT = {
  listing_type: "business",
  banner_url: "",
  gallery_images: [] as string[],
  category_id: null,
  subcategory_id: null,
  subcategory_ids: [] as number[],
  business_type: "",
  experience_years: "",
  skills: "",
  qualifications: "",
  company_name: "",
  legal_name: "",
  brand_name: "",
  tagline: "",
  logo_url: "",
  favicon_url: "",
  registration_no: "",
  cin_number: "",
  gstin: "",
  certified_or_affiliated_with: "",
  support_email: "",
  support_phone: "",
  phone: "",
  whatsapp: "",
  helpline_toll_free: "",
  website_url: "",
  address_street: "",
  headquarters_address: "",
  city: "",
  address_city: "",
  state: "",
  address_state: "",
  pincode: "",
  address_pincode: "",
  about: "",
  about_text: "",
  founder_name: "",
  founder_title: "",
  founder_image_url: "",
  founder_about: "",
  mission: "",
  vision: "",
  goal: "",
  established_year: "",
  working_hours: "",
  opening_hours: null,
};

export async function GET(req: Request) {
  try {
    await ensureCompanyInfoSchema();
    const url = new URL(req.url);
    const parentIdParam = url.searchParams.get("category_id") || url.searchParams.get("parent_id");
    if (url.searchParams.get("action") === "subcategories" || (parentIdParam && url.searchParams.get("action") !== "info")) {
      const parentId = Number(parentIdParam);
      if (parentId) {
        const parentRes = await db.query(`SELECT category_type FROM categories WHERE id = $1 LIMIT 1`, [parentId]);
        const pType = parentRes.rows[0]?.category_type;
        const subRes = await db.query(
          `SELECT id, name, slug, parent_id, depth, category_type
           FROM categories
           WHERE (parent_id = $1 OR business_category_id = $1)
             AND ($2::text IS NULL OR category_type = $2::text)
             AND COALESCE(is_deleted, false) = false
             AND is_active = true
           ORDER BY name ASC`,
          [parentId, pType || null]
        );
        return NextResponse.json({ subcategories: subRes.rows, data: subRes.rows });
      }
      return NextResponse.json({ subcategories: [], data: [] });
    }

    const user = await getAuthenticatedUser(req).catch(() => null);
    const scopeCtx = await resolveScopedCompanyBusinessContext(req, user);
    const isWorkspaceRequest = scopeCtx.isWorkspaceRequest;
    const activeBizId = scopeCtx.businessId;
    const scopedInstId = scopeCtx.institutionId;
    const scopedBpId = scopeCtx.businessProfileId;

    const [bizCatsRes, profCatsRes] = await Promise.all([
      db.query(
        `SELECT id, name, slug, parent_id, depth, category_type
         FROM categories
         WHERE category_type = 'business' AND (parent_id IS NULL OR depth = 1)
           AND COALESCE(is_deleted, false) = false
           AND is_active = true
         ORDER BY name ASC`
      ),
      db.query(
        `SELECT id, name, slug, parent_id, depth, category_type
         FROM categories
         WHERE category_type = 'professional' AND (parent_id IS NULL OR depth = 1)
           AND COALESCE(is_deleted, false) = false
           AND is_active = true
         ORDER BY name ASC`
      ),
    ]);

    if (isWorkspaceRequest && !activeBizId) {
      return NextResponse.json({
        data: { ...EMPTY_COMPANY_DRAFT },
        businessCategories: bizCatsRes.rows,
        professionalCategories: profCatsRes.rows,
        categories: bizCatsRes.rows,
        subcategories: [],
      });
    }

    let row: any = null;
    let bpRow: any = null;
    let ipRow: any = null;

    if (activeBizId) {
      // 1. Query institution_profiles & business_profiles safely without ID collision
      if (scopedInstId) {
        try {
          const ipDirect = await db.query(
            `SELECT * FROM institution_profiles WHERE id = $1 AND COALESCE(is_deleted, false) = false LIMIT 1`,
            [scopedInstId]
          );
          if (ipDirect.rows.length > 0) {
            ipRow = ipDirect.rows[0];
          }
        } catch (ipErr) {
          console.warn("[Company Info GET] institution_profiles lookup warning:", ipErr);
        }
      }

      try {
        const bpRes = await db.query(
          `SELECT * FROM business_profiles
           WHERE ($1::integer IS NOT NULL AND institution_profile_id = $1)
              OR ($2::integer IS NOT NULL AND id = $2)
           ORDER BY ($1::integer IS NOT NULL AND institution_profile_id = $1) DESC, id DESC
           LIMIT 1`,
          [scopedInstId, scopedBpId]
        );
        if (bpRes.rows.length > 0) {
          bpRow = bpRes.rows[0];
        }
      } catch (bpErr) {
        console.warn("[Company Info GET] business_profiles lookup warning:", bpErr);
      }

      // 2. Query platform_company_info for fallback/secondary
      const res = await db.query(
        `SELECT * FROM platform_company_info
         WHERE ($1::integer IS NOT NULL AND (institution_id = $1 OR business_id = $1))
            OR ($2::integer IS NOT NULL AND business_id = $2)
            OR business_id = $3
            OR institution_id = $3
         ORDER BY ($1::integer IS NOT NULL AND institution_id = $1) DESC,
                  ($2::integer IS NOT NULL AND business_id = $2) DESC,
                  id DESC
         LIMIT 1`,
        [scopedInstId, scopedBpId, activeBizId]
      );
      if (res.rows.length > 0) {
        row = res.rows[0];
      }
    }

    // Merge business_profiles directly as the primary source
    if (bpRow) {
      row = {
        ...(row || {}),
        company_name: bpRow.legal_name || row?.company_name || bpRow.name || "",
        brand_name: bpRow.name || row?.brand_name || "",
        legal_name: bpRow.legal_name || row?.legal_name || bpRow.name || "",
        tagline: bpRow.tagline !== undefined && bpRow.tagline !== null ? bpRow.tagline : (row?.tagline || ""),
        logo_url: bpRow.logo_url || row?.logo_url || (isWorkspaceRequest ? "" : "/favicon.ico"),
        banner_url: bpRow.banner_url || row?.banner_url || "",
        gallery_images: (Array.isArray(bpRow.gallery_images) && bpRow.gallery_images.length > 0)
          ? bpRow.gallery_images
          : (Array.isArray(row?.gallery_images) && row.gallery_images.length > 0 ? row.gallery_images : []),
        about: bpRow.about !== undefined && bpRow.about !== null ? bpRow.about : (row?.about || ""),
        about_text: bpRow.about !== undefined && bpRow.about !== null ? bpRow.about : (row?.about || ""),
        support_email: bpRow.email || row?.support_email || "",
        phone: bpRow.phone || row?.phone || "",
        support_phone: bpRow.phone || row?.support_phone || "",
        whatsapp: bpRow.whatsapp || row?.whatsapp || (row?.social_links && typeof row.social_links === "object" ? row.social_links.whatsapp : "") || "",
        website_url: bpRow.website || row?.website_url || "",
        headquarters_address: bpRow.address || row?.headquarters_address || "",
        city: bpRow.city || row?.city || "",
        state: bpRow.state || row?.state || "",
        pincode: bpRow.postal_code || row?.pincode || "",
        listing_type: bpRow.listing_type || row?.listing_type || "business",
        category_id: bpRow.category_id || row?.category_id || null,
        subcategory_id: bpRow.subcategory_id || row?.subcategory_id || null,
        subcategory_ids: Array.isArray(bpRow.subcategory_ids) ? bpRow.subcategory_ids : (row?.subcategory_ids || []),
        business_type: bpRow.business_type || row?.business_type || "",
        registration_no: bpRow.registration_no || row?.registration_no || "",
        cin_number: bpRow.cin_number || bpRow.registration_no || row?.cin_number || "",
        gstin: bpRow.gstin || row?.gstin || "",
        certified_or_affiliated_with: bpRow.certified_or_affiliated_with || row?.certified_or_affiliated_with || "",
        founder_name: bpRow.founder_name || row?.founder_name || "",
        founder_title: bpRow.founder_title || row?.founder_title || "",
        founder_image_url: bpRow.founder_image_url || row?.founder_image_url || "",
        founder_about: bpRow.founder_about || row?.founder_about || "",
        mission: bpRow.mission || row?.mission || "",
        vision: bpRow.vision || row?.vision || "",
        goal: bpRow.goal || row?.goal || "",
        established_year: bpRow.established_year ? String(bpRow.established_year) : (row?.established_year ? String(row.established_year) : ""),
        opening_hours: bpRow.opening_hours || row?.opening_hours || null,
        social_links: bpRow.social_links || row?.social_links || null,
        business_id: bpRow.id,
        institution_id: bpRow.institution_profile_id || scopedInstId || row?.institution_id,
      };
    }

    if (!row && !isWorkspaceRequest) {
      const res = await db.query(
        `SELECT * FROM platform_company_info WHERE business_id IS NULL ORDER BY id ASC LIMIT 1`
      );
      row = res.rows[0];
    }

    if (!row && !isWorkspaceRequest) {
      const resAny = await db.query(
        `SELECT * FROM platform_company_info ORDER BY id ASC LIMIT 1`
      );
      row = resAny.rows[0];
    }

    // Fallback sync / hydrate from institution_profiles when business_profiles record is absent
    const targetInstId = row?.institution_id || scopedInstId || activeBizId;
    if (!bpRow && (ipRow || targetInstId || row?.brand_name || row?.company_name)) {
      try {
        let ip = ipRow;
        if (!ip) {
          const ipQuery = await db.query(
            `SELECT * FROM institution_profiles
             WHERE (id = $1 OR ($2 <> '' AND LOWER(TRIM(name)) = LOWER(TRIM($2))))
               AND COALESCE(is_deleted, false) = false
             ORDER BY (id = $1) DESC, (founder_name IS NOT NULL) DESC
             LIMIT 1`,
            [targetInstId || 0, row?.brand_name || row?.company_name || ""]
          );
          ip = ipQuery.rows[0] || null;
        }
        if (ip) {
          if (!row) {
            row = {
              ...EMPTY_COMPANY_DRAFT,
              company_name: ip.name || "",
              brand_name: ip.name || "",
              legal_name: ip.name || "",
              logo_url: ip.logo_url || "",
              support_email: ip.email || "",
              phone: ip.phone || "",
              support_phone: ip.phone || "",
              whatsapp: ip.whatsapp || "",
              website_url: ip.website || "",
              about: ip.about || "",
              about_text: ip.about || "",
              founder_name: ip.founder_name || "",
              founder_title: ip.founder_title || "",
              founder_image_url: ip.founder_image_url || "",
              founder_about: ip.founder_about || "",
              mission: ip.mission || "",
              vision: ip.vision || "",
              goal: ip.goal || "",
              established_year: ip.established_year ? String(ip.established_year) : "",
              business_id: scopedBpId || ip.id,
              institution_id: ip.id,
            };
          } else {
            row.company_name = row.company_name || ip.name || "";
            row.brand_name = row.brand_name || ip.name || "";
            row.founder_name = row.founder_name || ip.founder_name || "";
            row.founder_title = row.founder_title || ip.founder_title || "";
            row.founder_image_url = row.founder_image_url || ip.founder_image_url || "";
            row.founder_about = row.founder_about || ip.founder_about || "";
            row.mission = row.mission || ip.mission || "";
            row.vision = row.vision || ip.vision || "";
            row.goal = row.goal || ip.goal || "";
            row.about = row.about || ip.about || "";
            row.established_year = row.established_year || ip.established_year || "";
            if (!row.support_email) row.support_email = ip.email || "";
            if (!row.phone) row.phone = ip.phone || "";
            if (!row.whatsapp) row.whatsapp = ip.whatsapp || "";
            if (!row.website_url) row.website_url = ip.website || "";
            if (!row.logo_url || row.logo_url === "/favicon.ico") row.logo_url = ip.logo_url || row.logo_url;
            row.institution_id = row.institution_id || ip.id;
            row.business_id = row.business_id || scopedBpId || ip.id;
          }
        }
      } catch (e) {
        console.warn("[Company Info GET] Institution profile fallback warning:", e);
      }
    }

    let initialSubcategories: any[] = [];
    if (row?.category_id) {
      const parentRes = await db.query(`SELECT category_type FROM categories WHERE id = $1 LIMIT 1`, [row.category_id]);
      const pType = parentRes.rows[0]?.category_type;
      const subRes = await db.query(
        `SELECT id, name, slug, parent_id, depth, category_type
         FROM categories
         WHERE (parent_id = $1 OR business_category_id = $1)
           AND ($2::text IS NULL OR category_type = $2::text)
           AND COALESCE(is_deleted, false) = false
           AND is_active = true
         ORDER BY name ASC`,
        [row.category_id, pType || null]
      );
      initialSubcategories = subRes.rows;
    }

    const rawSubcatIds = row?.subcategory_ids;
    let resolvedSubcatIds = Array.isArray(rawSubcatIds) && rawSubcatIds.length > 0
      ? rawSubcatIds.map(Number).filter((n: number) => !isNaN(n))
      : (row?.subcategory_id ? [Number(row.subcategory_id)] : []);

    if (resolvedSubcatIds.length === 0 && activeBizId) {
      try {
        const bpCheck = await db.query(
          `SELECT subcategory_ids, subcategory_id FROM business_profiles WHERE id = $1 LIMIT 1`,
          [activeBizId]
        );
        if (bpCheck.rows.length > 0) {
          const bpSubIds = bpCheck.rows[0].subcategory_ids;
          if (Array.isArray(bpSubIds) && bpSubIds.length > 0) {
            resolvedSubcatIds = bpSubIds.map(Number).filter((n: number) => !isNaN(n));
          } else if (bpCheck.rows[0].subcategory_id) {
            resolvedSubcatIds = [Number(bpCheck.rows[0].subcategory_id)];
          }
        }
      } catch { }
    }

    let company = row
      ? {
        ...row,
        listing_type: row.listing_type || "business",
        banner_url: row.banner_url || "",
        gallery_images: Array.isArray(row.gallery_images) ? row.gallery_images : [],
        category_id: row.category_id || null,
        subcategory_id: resolvedSubcatIds[0] || row.subcategory_id || null,
        subcategory_ids: resolvedSubcatIds,
        business_type: row.business_type || "",
        experience_years: row.experience_years !== null && row.experience_years !== undefined ? row.experience_years : "",
        skills: row.skills || "",
        qualifications: row.qualifications || "",
        cin_number: row.registration_no || row.cin_number || "",
        registration_no: row.registration_no || row.cin_number || "",
        certified_or_affiliated_with: row.certified_or_affiliated_with || "",
        address_street: row.headquarters_address || row.address_street || "",
        address_city: row.city || "",
        address_state: row.state || "",
        address_pincode: row.pincode || "",
        support_phone: row.phone || "",
        whatsapp: row.whatsapp || (row.social_links && typeof row.social_links === "object" ? row.social_links.whatsapp : "") || "",
        helpline_toll_free: row.toll_free || "",
        about_text: row.about || "",
        about: row.about || "",
        founder_name: row.founder_name || "",
        founder_title: row.founder_title || "",
        founder_image_url: row.founder_image_url || "",
        founder_about: row.founder_about || "",
        mission: row.mission || "",
        vision: row.vision || "",
        goal: row.goal || "",
        established_year: row.established_year ? String(row.established_year) : "",
      }
      : isWorkspaceRequest
        ? { ...EMPTY_COMPANY_DRAFT }
        : {
          listing_type: "business",
          banner_url: "",
          gallery_images: [],
          category_id: null,
          subcategory_id: null,
          subcategory_ids: [],
          business_type: "",
          experience_years: "",
          skills: "",
          qualifications: "",
          company_name: "EduBird Technologies Pvt. Ltd.",
          brand_name: "EduBird Platform",
          tagline: "Next-Gen Education & Institutional Platform",
          logo_url: "/favicon.ico",
          favicon_url: "/favicon.ico",
          registration_no: "U72900DL2026PTC123456",
          cin_number: "U72900DL2026PTC123456",
          gstin: "07AAAAA0000A1Z5",
          certified_or_affiliated_with: "ISO 9001:2015 Certified",
          support_email: "support@edubird.com",
          support_phone: "+91 98765 43210",
          phone: "+91 98765 43210",
          city: "New Delhi",
          address_city: "New Delhi",
          state: "Delhi",
          address_state: "Delhi",
          about: "EduBird is a unified education management platform providing state-of-the-art tools for institutions, staff, educators, and students.",
          about_text: "EduBird is a unified education management platform providing state-of-the-art tools for institutions, staff, educators, and students.",
          founder_name: "",
          founder_title: "",
          founder_image_url: "",
          founder_about: "",
          mission: "",
          vision: "",
          goal: "",
          established_year: "",
        };

    // New accounts or workspace create flows receive a clean empty draft with zero prefilled values
    if (!bpRow && !row && !activeBizId) {
      return NextResponse.json({
        data: { ...EMPTY_COMPANY_DRAFT },
        businessCategories: bizCatsRes.rows,
        professionalCategories: profCatsRes.rows,
        categories: bizCatsRes.rows,
        subcategories: initialSubcategories,
      });
    }

    if (activeBizId) {
      try {
        if (company.listing_type === "professional") {
          const profRes = await db.query(
            `SELECT country_code, avatar_url, banner_url, portfolio_images, gallery_images, experience_years, skills, qualifications, about, working_hours FROM professional_profiles
             WHERE business_profile_id = $1 OR user_id = $2 OR institution_profile_id = $1
             LIMIT 1`,
            [activeBizId, user?.id || null]
          );
          if (profRes.rows.length > 0) {
            const prof = profRes.rows[0];
            if (prof.country_code) company.country_code = prof.country_code;
            if (!company.logo_url && prof.avatar_url) company.logo_url = prof.avatar_url;
            if (!company.banner_url && prof.banner_url) company.banner_url = prof.banner_url;
            const g = prof.gallery_images || prof.portfolio_images;
            if ((!company.gallery_images || company.gallery_images.length === 0) && g) {
              company.gallery_images = Array.isArray(g) ? g : [];
            }
            if (!company.experience_years && prof.experience_years) company.experience_years = prof.experience_years;
            if (!company.skills && prof.skills) {
              company.skills = Array.isArray(prof.skills) ? prof.skills.join(", ") : String(prof.skills);
            }
            if (!company.qualifications && prof.qualifications) {
              company.qualifications = Array.isArray(prof.qualifications) ? prof.qualifications.join(", ") : String(prof.qualifications);
            }
            if (prof.working_hours && typeof prof.working_hours === "object" && Object.keys(prof.working_hours).length > 0) {
              company.opening_hours = prof.working_hours;
            }
          }
        } else {
          const bizRes = await db.query(
            `SELECT country_code, logo_url, banner_url, gallery_images, opening_hours FROM business_profiles
             WHERE id = $1 OR institution_profile_id = $1 OR user_id = $2
             LIMIT 1`,
            [activeBizId, user?.id || null]
          );
          if (bizRes.rows.length > 0) {
            const b = bizRes.rows[0];
            if (b.country_code) company.country_code = b.country_code;
            if (!company.logo_url && b.logo_url) company.logo_url = b.logo_url;
            if (!company.banner_url && b.banner_url) company.banner_url = b.banner_url;
            if ((!company.gallery_images || company.gallery_images.length === 0) && b.gallery_images) {
              company.gallery_images = Array.isArray(b.gallery_images) ? b.gallery_images : [];
            }
            if (b.opening_hours && typeof b.opening_hours === "object" && Object.keys(b.opening_hours).length > 0) {
              company.opening_hours = b.opening_hours;
            }
          }
        }
      } catch (profErr) {
        console.warn("[Company Info GET] Profile images & credentials check warning:", profErr);
      }
    }

    // Fallback: If gallery_images is still empty, populate from institution_media only for an active business
    const mediaInstId = company.institution_id || activeBizId;
    if (mediaInstId && (!company.gallery_images || company.gallery_images.length === 0)) {
      try {
        const mediaRes = await db.query(
          `SELECT url FROM institution_media
           WHERE (institution_id = $1 OR institution_id IN (SELECT institution_profile_id FROM business_profiles WHERE id = $1))
             AND COALESCE(is_deleted, false) = false
             AND media_type != 'logo'
             AND (title IS NULL OR (title NOT ILIKE '%Banner%' AND title NOT ILIKE '%Cover%'))
           ORDER BY sort_order ASC, id ASC`,
          [mediaInstId]
        );
        if (mediaRes.rows.length > 0) {
          company.gallery_images = Array.from(new Set(mediaRes.rows.map((r: any) => r.url).filter(Boolean)));
        }
      } catch (mediaErr) {
        console.warn("[Company Info GET] Gallery fallback warning:", mediaErr);
      }
    }
    return NextResponse.json({
      data: company,
      businessCategories: bizCatsRes.rows,
      professionalCategories: profCatsRes.rows,
      categories: bizCatsRes.rows,
      subcategories: initialSubcategories,
    });
  } catch (error: any) {
    console.error("[Company Info GET] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch company information" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    await ensureCompanyInfoSchema();
    const user = await getAuthenticatedUser(req);
    const canSelfOnboard =
      Boolean(user?.id) &&
      !isStaffUser(user) &&
      !isStudentUser(user) &&
      !isParentUser(user);
    if (!isPlatformAdminUser(user) && !isInstitutionAdminUser(user) && !canSelfOnboard) {
      return NextResponse.json({ error: "Unauthorized. Admin access required." }, { status: 403 });
    }

    const body = await req.json();
    const reqUrl = new URL(req.url);
    const putScope = body?.scope || reqUrl.searchParams.get("scope");
    const putMode = body?.mode || reqUrl.searchParams.get("mode");
    const putExplicitNew = Boolean(
      body?.new === true ||
      body?.new === "1" ||
      reqUrl.searchParams.get("new") === "1" ||
      (putMode === "create" && isPlatformAdminUser(user))
    );
    const putScopeCtx = putExplicitNew && isPlatformAdminUser(user)
      ? { businessId: null, institutionId: null, businessProfileId: null, isWorkspaceRequest: true }
      : await resolveScopedCompanyBusinessContext(req, user, body);
    let activeBizId = putScopeCtx.businessId;
    let scopedInstId: number | null = putScopeCtx.institutionId;
    let scopedBpId: number | null = putScopeCtx.businessProfileId;
    let createdInstitutionId: number | null = null;
    let createdBusinessProfileId: number | null = null;

    // Enforce single business/professional per account for non-platform admins
    if (!isPlatformAdminUser(user) && user?.id) {
      const existingOwnedCheck = await db.query(
        `SELECT 1 FROM business_profiles WHERE user_id = $1
         UNION ALL
         SELECT 1 FROM professional_profiles WHERE user_id = $1
         UNION ALL
         SELECT 1 FROM institution_profiles WHERE created_by = $1 AND COALESCE(is_deleted, false) = false
         UNION ALL
         SELECT 1 FROM institution_memberships im
           INNER JOIN roles r ON r.id = im.role_id AND COALESCE(r.is_deleted, false) = false
           WHERE im.user_id = $1 AND im.is_active = true AND COALESCE(im.is_deleted, false) = false
             AND LOWER(r.code) IN ('institution_admin', 'business_owner', 'professional_provider')
         LIMIT 1`,
        [user.id]
      );
      if (existingOwnedCheck.rows.length > 0 && (body?.new === true || body?.new === "1" || reqUrl.searchParams.get("new") === "1")) {
        return NextResponse.json(
          { error: "Only 1 account can add 1 business profile or professional profile. You have already registered a profile." },
          { status: 400 }
        );
      }
    }
    const {
      company_name,
      brand_name,
      tagline,
      logo_url,
      dark_logo_url,
      favicon_url,
      listing_type,
      category_id,
      subcategory_id,
      subcategory_ids,
      business_type,
      experience_years,
      skills,
      qualifications,
      about,
      about_text,
      registration_no,
      cin_number,
      certified_or_affiliated_with,
      gstin,
      support_email,
      phone,
      support_phone,
      whatsapp,
      toll_free,
      helpline_toll_free,
      website_url,
      headquarters_address,
      address_street,
      city,
      address_city,
      state,
      address_state,
      pincode,
      address_pincode,
      working_hours,
      opening_hours,
      banner_url,
      gallery_images,
      founder_name,
      founder_title,
      founder_image_url,
      founder_about,
      mission,
      vision,
      goal,
      established_year,
      social_links,
    } = body;

    const finalSocialLinks = (social_links && typeof social_links === "object") ? JSON.stringify(social_links) : null;

    const finalFounderName = founder_name !== undefined ? (founder_name ? String(founder_name).trim() : null) : undefined;
    const finalFounderTitle = founder_title !== undefined ? (founder_title ? String(founder_title).trim() : null) : undefined;
    const finalFounderImageUrl = founder_image_url !== undefined ? (founder_image_url ? String(founder_image_url).trim() : null) : undefined;
    const finalFounderAbout = founder_about !== undefined ? (founder_about ? String(founder_about).trim() : null) : undefined;
    const finalMission = mission !== undefined ? (mission ? String(mission).trim() : null) : undefined;
    const finalVision = vision !== undefined ? (vision ? String(vision).trim() : null) : undefined;
    const finalGoal = goal !== undefined ? (goal ? String(goal).trim() : null) : undefined;
    const finalEstablishedYear = established_year !== undefined && established_year !== "" && !isNaN(Number(established_year))
      ? Number(established_year)
      : null;

    const finalBannerUrl = banner_url || null;
    const finalOpeningHours = (opening_hours && typeof opening_hours === "object" && Object.keys(opening_hours).length > 0)
      ? JSON.stringify(opening_hours)
      : null;
    const finalGalleryImages = Array.isArray(gallery_images)
      ? gallery_images.filter((img: any) => typeof img === "string" && img.trim().length > 0)
      : [];
    const finalRegNo = registration_no || cin_number || null;
    const finalAbout = about !== undefined ? about : (about_text || null);
    const finalPhone = phone || support_phone || null;
    const finalWhatsapp = whatsapp !== undefined ? (whatsapp ? String(whatsapp).trim() : null) : null;
    const finalTollFree = toll_free || helpline_toll_free || null;
    const finalAddress = headquarters_address || address_street || null;
    const finalCity = city || address_city || null;
    const finalState = state || address_state || null;
    const finalPin = pincode || address_pincode || null;
    const finalListingType = listing_type || "business";
    const finalCatId = category_id ? Number(category_id) : null;
    const finalSubcatIds = normalizeSubcategoryIds(subcategory_ids, subcategory_id);
    const subcatLimitCheck = validateSubcategoryLimit(finalSubcatIds, MAX_BUSINESS_SUBCATEGORIES);
    if (!subcatLimitCheck.valid) {
      return NextResponse.json(
        { error: subcatLimitCheck.error },
        { status: 400 }
      );
    }
    const finalSubcatId = finalSubcatIds.length > 0 ? finalSubcatIds[0] : (subcategory_id ? Number(subcategory_id) : null);
    const finalExpYears = experience_years !== undefined && experience_years !== "" && !isNaN(Number(experience_years))
      ? Number(experience_years)
      : null;
    const finalSkills = skills !== undefined
      ? (typeof skills === "string" ? skills : (Array.isArray(skills) ? skills.join(", ") : String(skills)))
      : null;
    const finalQualifications = qualifications !== undefined
      ? (typeof qualifications === "string" ? qualifications : (Array.isArray(qualifications) ? qualifications.join(", ") : String(qualifications)))
      : null;

    let finalBusinessType = business_type || null;
    if (!finalBusinessType && finalCatId) {
      const catRow = await db.query(`SELECT name FROM categories WHERE id = $1 LIMIT 1`, [finalCatId]);
      if (catRow.rows.length > 0) {
        finalBusinessType = catRow.rows[0].name;
      }
    }

    let updatedRow = null;

    if (!activeBizId && (putScope === "workspace" || putMode === "create" || !isPlatformAdminUser(user)) && user?.id) {
      if (!isPlatformAdminUser(user)) {
        const dupOwnedGuard = await db.query(
          `SELECT 1 FROM business_profiles WHERE user_id = $1
           UNION ALL
           SELECT 1 FROM professional_profiles WHERE user_id = $1
           UNION ALL
           SELECT 1 FROM institution_profiles WHERE created_by = $1 AND COALESCE(is_deleted, false) = false
           LIMIT 1`,
          [user.id]
        );
        if (dupOwnedGuard.rows.length > 0) {
          return NextResponse.json(
            { error: "Only 1 account can add 1 business profile or professional profile. You have already registered a profile." },
            { status: 400 }
          );
        }
      }
      const cleanProfileName = String(brand_name || company_name || "").trim();
      if (!cleanProfileName) {
        return NextResponse.json(
          { error: "Please enter your Brand / Business Name in the Identity section before saving." },
          { status: 400 }
        );
      }

      // Create the user's new institution + memberships + roles so all Details Information sections persist cleanly
      let institutionTypeId: number | null = null;
      if (finalCatId) {
        const catRes = await db.query<{ name: string; slug: string }>(
          `SELECT name, slug FROM categories WHERE id = $1 LIMIT 1`,
          [finalCatId]
        );
        if (catRes.rows[0]) {
          const catNorm = `${catRes.rows[0].name} ${catRes.rows[0].slug}`.toLowerCase();
          const allTypesRes = await db.query<{ id: number; name: string; slug: string }>(
            `SELECT id, name, slug FROM institution_types WHERE COALESCE(is_deleted, false) = false ORDER BY id ASC`
          );
          const allTypes = allTypesRes.rows;
          const matchByWord = allTypes.find((t) => catNorm.includes(t.name.toLowerCase()) || t.slug.includes(catRes.rows[0].slug));
          institutionTypeId = matchByWord?.id || allTypes[0]?.id || null;
          if (!finalBusinessType && matchByWord?.name) {
            finalBusinessType = matchByWord.name;
          }
        }
      }
      if (!institutionTypeId) {
        const typeRes = await db.query<{ id: number }>(
          `SELECT id FROM institution_types WHERE COALESCE(is_deleted, false) = false ORDER BY id ASC LIMIT 1`
        );
        institutionTypeId = typeRes.rows[0]?.id || null;
        if (!institutionTypeId) {
          const newType = await db.query<{ id: number }>(
            `INSERT INTO institution_types (name, slug, is_active, created_at, updated_at)
             VALUES ('Business', 'business', true, NOW(), NOW()) RETURNING id`
          );
          institutionTypeId = newType.rows[0]?.id || null;
        }
      }

      const baseSlug =
        cleanProfileName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || "business";
      let uniqueSlug = baseSlug;
      let slugIdx = 1;
      while (true) {
        const chk = await db.query(
          `SELECT 1 FROM institution_profiles WHERE slug = $1 UNION SELECT 1 FROM business_profiles WHERE slug = $1 LIMIT 1`,
          [uniqueSlug]
        );
        if (chk.rows.length === 0) break;
        uniqueSlug = `${baseSlug}-${slugIdx++}`;
      }

      const instInsert = await db.query<{ id: number }>(
        `INSERT INTO institution_profiles (
           name, slug, institution_type_id, phone, email, website, about, established_year,
           is_active, is_marketplace_enabled, is_deleted, created_by, updated_by, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, true, false, $9, $9, NOW(), NOW())
         RETURNING id`,
        [
          cleanProfileName,
          uniqueSlug,
          institutionTypeId,
          finalPhone || null,
          support_email || null,
          website_url || null,
          finalAbout,
          finalEstablishedYear,
          user.id,
        ]
      );
      const newInstId = instInsert.rows[0]?.id;
      if (!newInstId) {
        throw new Error("Failed to initialize institution profile");
      }

      createdInstitutionId = newInstId;
      activeBizId = newInstId;
      scopedInstId = newInstId;
      scopedBpId = null;

      await syncInstitutionAcademicYearsFromTemplates(db, [newInstId], user.id).catch(() => {});

      try {
        const pkgRes = await db.query<{ id: number }>(
          `SELECT id FROM sales_packages WHERE COALESCE(is_deleted, FALSE) = FALSE ORDER BY id ASC LIMIT 1`
        );
        const packageId = pkgRes.rows[0]?.id || 1;
        await db.query(
          `INSERT INTO institution_subscriptions (
             institution_id, package_id, status, starts_at, expires_at, storage_limit_gb,
             price, price_unit, validity_count, validity_unit, created_by, updated_by
           ) VALUES ($1, $2, 'active', CURRENT_DATE, CURRENT_DATE + INTERVAL '1 year', 500, 0, 'year', 1, 'year', $3, $3)
           ON CONFLICT DO NOTHING`,
          [newInstId, packageId, user.id]
        );
      } catch {}

      const adminRoleRes = await db.query<{ id: number }>(
        `SELECT id FROM roles WHERE code = 'institution_admin' AND COALESCE(is_deleted, false) = false LIMIT 1`
      );
      const adminRoleId = adminRoleRes.rows[0]?.id || 7;
      await db.query(
        `INSERT INTO institution_memberships (institution_id, user_id, role_id, is_active, status, join_date, is_current)
         VALUES ($1, $2, $3, true, 'ACTIVE', CURRENT_TIMESTAMP, true)
         ON CONFLICT (institution_id, user_id)
         DO UPDATE SET role_id = EXCLUDED.role_id, is_active = true, status = 'ACTIVE', is_current = true, is_deleted = false, updated_at = NOW()`,
        [newInstId, user.id, adminRoleId]
      );

      await db
        .query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [user.id, adminRoleId])
        .catch(() => {});

      const specCode = finalListingType === "professional" ? "professional_provider" : "business_owner";
      const specRoleRes = await db.query<{ id: number }>(
        `SELECT id FROM roles WHERE code = $1 AND COALESCE(is_deleted, false) = false LIMIT 1`,
        [specCode]
      );
      if (specRoleRes.rows[0]?.id) {
        await db
          .query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [user.id, specRoleRes.rows[0].id])
          .catch(() => {});
      }

      await db
        .query(`UPDATE user_profiles SET under_institution_id = $1, updated_at = NOW() WHERE user_id = $2`, [newInstId, user.id])
        .catch(() => {});
    }

    if (activeBizId) {
      // Find associated institution_id safely without colliding on unowned business_profiles.id
      let instId = scopedInstId;
      if (!instId && scopedBpId) {
        const bpInstCheck = await db.query(
          `SELECT institution_profile_id FROM business_profiles WHERE id = $1 LIMIT 1`,
          [scopedBpId]
        );
        instId = bpInstCheck.rows[0]?.institution_profile_id || null;
      }
      if (!instId) {
        const instCheck = await db.query(
          `SELECT id FROM institution_profiles WHERE id = $1 LIMIT 1`,
          [activeBizId]
        );
        instId = instCheck.rows[0]?.id || activeBizId;
      }

      const targetRecordId = (body?.id && !isNaN(Number(body.id))) ? Number(body.id) : null;
      let existing: any = null;
      if (targetRecordId) {
        existing = await db.query(
          `SELECT id FROM platform_company_info
           WHERE id = $1
             AND (
               business_id = $2
               OR institution_id = $3
               OR ($4::integer IS NOT NULL AND business_id = $4)
             )
           LIMIT 1`,
          [targetRecordId, activeBizId, instId, scopedBpId]
        );
      }
      if (!existing || existing.rows.length === 0) {
        existing = await db.query(
          `SELECT id FROM platform_company_info
           WHERE ($1::integer IS NOT NULL AND (institution_id = $1 OR business_id = $1))
              OR ($2::integer IS NOT NULL AND business_id = $2)
              OR business_id = $3
              OR institution_id = $3
           ORDER BY ($1::integer IS NOT NULL AND institution_id = $1) DESC,
                    ($2::integer IS NOT NULL AND business_id = $2) DESC,
                    id DESC
           LIMIT 1`,
          [instId, scopedBpId, activeBizId]
        );
      }

      let res;
      if (existing.rows.length > 0) {
        res = await db.query(
          `UPDATE platform_company_info SET
             business_id = COALESCE($1::integer, platform_company_info.business_id),
             institution_id = COALESCE($2::integer, platform_company_info.institution_id),
             company_name = COALESCE($3, platform_company_info.company_name),
             brand_name = COALESCE($4, platform_company_info.brand_name),
             tagline = $5,
             logo_url = $6,
             dark_logo_url = $7,
             favicon_url = $8,
             about = $9,
             registration_no = $10,
             cin_number = $10,
             gstin = $11,
             certified_or_affiliated_with = $12,
             support_email = COALESCE($13, platform_company_info.support_email),
             phone = COALESCE($14, platform_company_info.phone),
             toll_free = COALESCE($15, platform_company_info.toll_free),
             website_url = COALESCE($16, platform_company_info.website_url),
             headquarters_address = COALESCE($17, platform_company_info.headquarters_address),
             city = COALESCE($18, platform_company_info.city),
             state = COALESCE($19, platform_company_info.state),
             pincode = COALESCE($20, platform_company_info.pincode),
             working_hours = $21,
             listing_type = COALESCE($22, platform_company_info.listing_type),
             category_id = $23::integer,
             subcategory_id = $24::integer,
             subcategory_ids = $32::integer[],
             business_type = $25,
             experience_years = $26::integer,
             skills = $27,
             qualifications = $28,
             banner_url = $29,
             gallery_images = $30::text[],
             founder_name = COALESCE($34, platform_company_info.founder_name),
             founder_title = COALESCE($35, platform_company_info.founder_title),
             founder_image_url = COALESCE($36, platform_company_info.founder_image_url),
             founder_about = COALESCE($37, platform_company_info.founder_about),
             mission = COALESCE($38, platform_company_info.mission),
             vision = COALESCE($39, platform_company_info.vision),
             goal = COALESCE($40, platform_company_info.goal),
             established_year = COALESCE($41::integer, platform_company_info.established_year),
             opening_hours = CASE WHEN $42::jsonb IS NOT NULL THEN $42::jsonb ELSE platform_company_info.opening_hours END,
             social_links = CASE WHEN $43::jsonb IS NOT NULL THEN $43::jsonb ELSE platform_company_info.social_links END,
             whatsapp = COALESCE($44, platform_company_info.whatsapp),
             updated_at = timezone('Asia/Kolkata', NOW()),
             updated_by = $31::integer
           WHERE id = $33::integer
           RETURNING *`,
          [
            activeBizId,
            instId,
            company_name || null,
            brand_name || null,
            tagline || null,
            logo_url || null,
            dark_logo_url || null,
            favicon_url || null,
            finalAbout,
            finalRegNo,
            gstin || null,
            certified_or_affiliated_with || null,
            support_email || null,
            finalPhone,
            finalTollFree,
            website_url || null,
            finalAddress,
            finalCity,
            finalState,
            finalPin,
            working_hours || null,
            finalListingType,
            finalCatId,
            finalSubcatId,
            finalBusinessType,
            finalExpYears,
            finalSkills,
            finalQualifications,
            finalBannerUrl,
            finalGalleryImages,
            user?.id || null,
            finalSubcatIds.length > 0 ? finalSubcatIds : null,
            existing.rows[0].id,
            finalFounderName !== undefined ? finalFounderName : null,
            finalFounderTitle !== undefined ? finalFounderTitle : null,
            finalFounderImageUrl !== undefined ? finalFounderImageUrl : null,
            finalFounderAbout !== undefined ? finalFounderAbout : null,
            finalMission !== undefined ? finalMission : null,
            finalVision !== undefined ? finalVision : null,
            finalGoal !== undefined ? finalGoal : null,
            finalEstablishedYear !== null ? finalEstablishedYear : null,
            finalOpeningHours,
            finalSocialLinks,
            finalWhatsapp,
          ]
        );
      } else {
        await db.query(`SELECT setval(pg_get_serial_sequence('platform_company_info', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM platform_company_info), 0) + 100, 1000), true)`);
        res = await db.query(
          `INSERT INTO platform_company_info (
             business_id, institution_id, company_name, brand_name, tagline, logo_url, dark_logo_url, favicon_url,
             about, registration_no, cin_number, gstin, certified_or_affiliated_with,
             support_email, phone, toll_free, website_url, headquarters_address,
             city, state, pincode, working_hours, listing_type, category_id, subcategory_id, subcategory_ids, business_type,
             experience_years, skills, qualifications, banner_url, gallery_images,
             founder_name, founder_title, founder_image_url, founder_about, mission, vision, goal, established_year,
             opening_hours, social_links, whatsapp,
             updated_at, updated_by
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21,
             $22, $23, $24, $32::integer[], $25, $26, $27, $28, $29, $30::text[],
             $33, $34, $35, $36, $37, $38, $39, $40::integer,
             $41::jsonb, $42::jsonb, $43,
             timezone('Asia/Kolkata', NOW()), $31
           )
           ON CONFLICT (business_id) WHERE business_id IS NOT NULL
           DO UPDATE SET
             company_name = EXCLUDED.company_name,
             brand_name = EXCLUDED.brand_name,
             tagline = EXCLUDED.tagline,
             logo_url = EXCLUDED.logo_url,
             about = EXCLUDED.about,
             support_email = COALESCE(EXCLUDED.support_email, platform_company_info.support_email),
             phone = COALESCE(EXCLUDED.phone, platform_company_info.phone),
             whatsapp = COALESCE(EXCLUDED.whatsapp, platform_company_info.whatsapp),
             toll_free = COALESCE(EXCLUDED.toll_free, platform_company_info.toll_free),
             website_url = COALESCE(EXCLUDED.website_url, platform_company_info.website_url),
             headquarters_address = COALESCE(EXCLUDED.headquarters_address, platform_company_info.headquarters_address),
             city = COALESCE(EXCLUDED.city, platform_company_info.city),
             state = COALESCE(EXCLUDED.state, platform_company_info.state),
             pincode = COALESCE(EXCLUDED.pincode, platform_company_info.pincode),
             opening_hours = EXCLUDED.opening_hours,
             social_links = EXCLUDED.social_links,
             updated_at = NOW()
           RETURNING *`,
          [
            activeBizId,
            instId,
            company_name || null,
            brand_name || null,
            tagline || null,
            logo_url || null,
            dark_logo_url || null,
            favicon_url || null,
            finalAbout,
            finalRegNo,
            gstin || null,
            certified_or_affiliated_with || null,
            support_email || null,
            finalPhone,
            finalTollFree,
            website_url || null,
            finalAddress,
            finalCity,
            finalState,
            finalPin,
            working_hours || null,
            finalListingType,
            finalCatId,
            finalSubcatId,
            finalBusinessType,
            finalExpYears,
            finalSkills,
            finalQualifications,
            finalBannerUrl,
            finalGalleryImages,
            user?.id || null,
            finalSubcatIds.length > 0 ? finalSubcatIds : null,
            finalFounderName !== undefined ? finalFounderName : null,
            finalFounderTitle !== undefined ? finalFounderTitle : null,
            finalFounderImageUrl !== undefined ? finalFounderImageUrl : null,
            finalFounderAbout !== undefined ? finalFounderAbout : null,
            finalMission !== undefined ? finalMission : null,
            finalVision !== undefined ? finalVision : null,
            finalGoal !== undefined ? finalGoal : null,
            finalEstablishedYear !== null ? finalEstablishedYear : null,
            finalOpeningHours,
            finalSocialLinks,
            finalWhatsapp,
          ]
        );
      }
      updatedRow = res.rows[0];

      // Keep active HQ branch contact details aligned when updated from Identity / Overview
      if (finalAddress || finalCity || finalState || finalPin || finalPhone || support_email) {
        try {
          await db.query(
            `UPDATE platform_branches
             SET address = COALESCE(NULLIF(TRIM($1), ''), address),
                 city = COALESCE(NULLIF(TRIM($2), ''), city),
                 state = COALESCE(NULLIF(TRIM($3), ''), state),
                 pincode = COALESCE(NULLIF(TRIM($4), ''), pincode),
                 phone = COALESCE(NULLIF(TRIM($5), ''), phone),
                 email = COALESCE(NULLIF(TRIM($6), ''), email),
                 updated_at = NOW()
             WHERE (business_id = $7 OR institution_id = $7)
               AND is_headquarters = TRUE`,
            [finalAddress, finalCity, finalState, finalPin, finalPhone, support_email || null, activeBizId]
          );
        } catch (hqSyncErr) {
          console.warn("[Company Info PUT] HQ branch sync warning:", hqSyncErr);
        }
      }

      const candidateSlug = (brand_name || company_name || "listing")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || `listing-${Date.now().toString().slice(-4)}`;
      const hasExplicitNameInput = Boolean((brand_name || company_name || "").trim());

      // Synchronize / Store into business_profiles if listing_type is business
      if (finalListingType === "business") {
        const catIdsArr = finalCatId ? [finalCatId] : [];
        const subcatIdsArr = finalSubcatIds.length > 0 ? finalSubcatIds : (finalSubcatId ? [finalSubcatId] : []);

        let syncedBpSlug: string | null = null;
        if (hasExplicitNameInput && candidateSlug) {
          const curBpSlugRes = await db.query<{ id: number; slug: string | null }>(
            `SELECT id, slug FROM business_profiles
             WHERE ($2::integer IS NOT NULL AND institution_profile_id = $2)
                OR ($1::integer IS NOT NULL AND id = $1 AND (institution_profile_id = $2 OR user_id = $3 OR $4::boolean = TRUE))
             LIMIT 1`,
            [createdInstitutionId ? null : scopedBpId, instId, user?.id || null, isPlatformAdminUser(user)]
          );
          const curBp = curBpSlugRes.rows[0];
          const curSlugClean = String(curBp?.slug || "").toLowerCase().trim();
          const slugMatchesName = Boolean(
            curSlugClean &&
            (curSlugClean === candidateSlug || new RegExp(`^${candidateSlug}-\\d+$`).test(curSlugClean))
          );
          if (curBp && !slugMatchesName) {
            let nextBpSlug = candidateSlug;
            let bpSlugSuffix = 1;
            while (true) {
              const dupChk = await db.query(
                `SELECT 1 FROM business_profiles WHERE LOWER(slug) = LOWER($1) AND id <> $2 LIMIT 1`,
                [nextBpSlug, curBp.id]
              );
              if (dupChk.rows.length === 0) break;
              nextBpSlug = `${candidateSlug}-${bpSlugSuffix++}`;
            }
            syncedBpSlug = nextBpSlug;
          }
        }

        const bpUpdate = await db.query(
          `UPDATE business_profiles
           SET name = COALESCE($1, name),
               slug = COALESCE($38, slug),
               legal_name = COALESCE($23, legal_name),
               tagline = COALESCE($24, tagline),
               logo_url = COALESCE($2, logo_url),
               phone = COALESCE($3, phone),
               whatsapp = COALESCE($36, whatsapp),
               email = COALESCE($4, email),
               website = COALESCE($5, website),
               address = COALESCE($6, address),
               city = COALESCE($7, city),
               state = COALESCE($8, state),
               postal_code = COALESCE($9, postal_code),
               about = COALESCE($10, about),
               custom_description = COALESCE($10, custom_description),
               category_id = COALESCE($11, category_id),
               subcategory_id = COALESCE($12, subcategory_id),
               category_ids = CASE WHEN $11::integer IS NOT NULL THEN ARRAY[$11::integer] ELSE category_ids END,
               subcategory_ids = CASE WHEN $18::integer[] IS NOT NULL THEN $18::integer[] ELSE subcategory_ids END,
               business_type = COALESCE($13, business_type),
               banner_url = COALESCE($16, banner_url),
               gallery_images = CASE WHEN $17::text[] IS NOT NULL THEN $17::text[] ELSE gallery_images END,
               opening_hours = CASE WHEN $19::jsonb IS NOT NULL THEN $19::jsonb ELSE opening_hours END,
               established_year = COALESCE($20::integer, established_year),
               social_links = CASE WHEN $21::jsonb IS NOT NULL THEN $21::jsonb ELSE social_links END,
               registration_no = COALESCE($25, registration_no),
               cin_number = COALESCE($26, cin_number),
               gstin = COALESCE($27, gstin),
               certified_or_affiliated_with = COALESCE($28, certified_or_affiliated_with),
               founder_name = COALESCE($29, founder_name),
               founder_title = COALESCE($30, founder_title),
               founder_image_url = COALESCE($31, founder_image_url),
               founder_about = COALESCE($32, founder_about),
               mission = COALESCE($33, mission),
               vision = COALESCE($34, vision),
               goal = COALESCE($35, goal),
               updated_at = NOW()
          WHERE ($22::integer IS NOT NULL AND institution_profile_id = $22)
             OR ($14::integer IS NOT NULL AND id = $14 AND (institution_profile_id = $22 OR user_id = $15 OR $37::boolean = TRUE))
          RETURNING id`,
          [
            brand_name || company_name || null,
            logo_url || null,
            finalPhone,
            support_email || null,
            website_url || null,
            finalAddress,
            finalCity,
            finalState,
            finalPin,
            finalAbout,
            finalCatId,
            finalSubcatId,
            finalBusinessType,
            createdInstitutionId ? null : scopedBpId,
            user?.id || null,
            finalBannerUrl,
            finalGalleryImages,
            finalSubcatIds.length > 0 ? finalSubcatIds : null,
            finalOpeningHours,
            finalEstablishedYear !== null ? finalEstablishedYear : null,
            finalSocialLinks,
            instId,
            company_name || null,
            tagline || null,
            finalRegNo,
            cin_number || finalRegNo || null,
            gstin || null,
            certified_or_affiliated_with || null,
            finalFounderName !== undefined ? finalFounderName : null,
            finalFounderTitle !== undefined ? finalFounderTitle : null,
            finalFounderImageUrl !== undefined ? finalFounderImageUrl : null,
            finalFounderAbout !== undefined ? finalFounderAbout : null,
            finalMission !== undefined ? finalMission : null,
            finalVision !== undefined ? finalVision : null,
            finalGoal !== undefined ? finalGoal : null,
            finalWhatsapp,
            isPlatformAdminUser(user),
            syncedBpSlug,
          ]
        );

        if (bpUpdate.rowCount && bpUpdate.rows[0]?.id) {
          createdBusinessProfileId = Number(bpUpdate.rows[0].id);
        } else if (user?.id || instId) {
          let bpOwnerUserId = user?.id || null;
          if (!bpOwnerUserId && instId) {
            const ownerRes = await db.query<{ created_by: number | null }>(
              `SELECT created_by FROM institution_profiles WHERE id = $1 LIMIT 1`,
              [instId]
            );
            bpOwnerUserId = ownerRes.rows[0]?.created_by ?? null;
          }

          let bpSlug = candidateSlug;
          let bpSlugIdx = 1;
          while (true) {
            const slugExists = await db.query(
              `SELECT 1 FROM business_profiles WHERE slug = $1 LIMIT 1`,
              [bpSlug]
            );
            if (slugExists.rows.length === 0) break;
            bpSlug = `${candidateSlug}-${bpSlugIdx++}`;
          }

          const bpInserted = await db.query<{ id: number }>(
            `INSERT INTO business_profiles (
               user_id, institution_profile_id, name, legal_name, tagline, slug, business_type,
               category_id, subcategory_id, category_ids, subcategory_ids,
               state, city, postal_code, address,
               phone, whatsapp, email, website,
               logo_url, banner_url, gallery_images, about, custom_description,
               registration_no, cin_number, gstin, certified_or_affiliated_with,
               founder_name, founder_title, founder_image_url, founder_about,
               mission, vision, goal, established_year,
               opening_hours, social_links, is_verified, is_active, created_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, $6, $7,
               $8, $9, $10, $11,
               $12, $13, $14, $15,
               $16, $17, $18, $19,
               $20, $21, $22, $23, $24,
               $25, $26, $27, $28,
               $29, $30, $31, $32,
               $33, $34, $35, $36::integer,
               $37::jsonb, COALESCE($38::jsonb, '{}'::jsonb), true, true, NOW(), NOW()
             ) RETURNING id`,
            [
              bpOwnerUserId,
              instId,
              brand_name || company_name || "New Business",
              company_name || null,
              tagline || null,
              bpSlug,
              finalBusinessType || "Business",
              finalCatId,
              finalSubcatId,
              catIdsArr,
              subcatIdsArr,
              finalState,
              finalCity,
              finalPin,
              finalAddress,
              finalPhone,
              finalWhatsapp,
              support_email || null,
              website_url || null,
              logo_url || null,
              finalBannerUrl,
              finalGalleryImages,
              finalAbout,
              finalAbout,
              finalRegNo,
              cin_number || finalRegNo || null,
              gstin || null,
              certified_or_affiliated_with || null,
              finalFounderName !== undefined ? finalFounderName : null,
              finalFounderTitle !== undefined ? finalFounderTitle : null,
              finalFounderImageUrl !== undefined ? finalFounderImageUrl : null,
              finalFounderAbout !== undefined ? finalFounderAbout : null,
              finalMission !== undefined ? finalMission : null,
              finalVision !== undefined ? finalVision : null,
              finalGoal !== undefined ? finalGoal : null,
              finalEstablishedYear !== null ? finalEstablishedYear : null,
              finalOpeningHours,
              finalSocialLinks,
            ]
          );
          if (bpInserted.rows[0]?.id) {
            createdBusinessProfileId = Number(bpInserted.rows[0].id);
          }
        }
      }

      // Synchronize / Store into professional_profiles if listing_type is professional
      if (finalListingType === "professional") {
        const skillsArray = typeof skills === "string"
          ? skills.split(",").map((s: string) => s.trim()).filter(Boolean)
          : (Array.isArray(skills) ? skills : []);
        const qualArray = typeof qualifications === "string"
          ? qualifications.split(",").map((s: string) => s.trim()).filter(Boolean)
          : (Array.isArray(qualifications) ? qualifications : []);
        const catIdsArr = finalCatId ? [finalCatId] : [];
        const subcatIdsArr = finalSubcatIds.length > 0 ? finalSubcatIds : (finalSubcatId ? [finalSubcatId] : []);

        const profUpdate = await db.query(
          `UPDATE professional_profiles
           SET name = COALESCE($1, name),
               avatar_url = COALESCE($2, avatar_url),
               phone = COALESCE($3, phone),
               email = COALESCE($4, email),
               website = COALESCE($5, website),
               address = COALESCE($6, address),
               city = COALESCE($7, city),
               state = COALESCE($8, state),
               postal_code = COALESCE($9, postal_code),
               about = COALESCE($10, about),
               category_id = COALESCE($11, category_id),
               subcategory_id = COALESCE($12, subcategory_id),
               category_ids = CASE WHEN $11::integer IS NOT NULL THEN ARRAY[$11::integer] ELSE category_ids END,
               subcategory_ids = CASE WHEN $21::integer[] IS NOT NULL THEN $21::integer[] ELSE subcategory_ids END,
               profession_type = COALESCE($13, profession_type),
               designation = COALESCE($13, designation),
               professional_title = COALESCE($13, professional_title),
               experience_years = COALESCE($14, experience_years),
               skills = CASE WHEN $15::text[] IS NOT NULL AND cardinality($15::text[]) > 0 THEN $15::text[] ELSE skills END,
               qualifications = CASE WHEN $16::text[] IS NOT NULL AND cardinality($16::text[]) > 0 THEN $16::text[] ELSE qualifications END,
               banner_url = COALESCE($19, banner_url),
               portfolio_images = CASE WHEN $20::text[] IS NOT NULL THEN $20::text[] ELSE portfolio_images END,
               gallery_images = CASE WHEN $20::text[] IS NOT NULL THEN $20::text[] ELSE gallery_images END,
               working_hours = CASE WHEN $22::jsonb IS NOT NULL THEN $22::jsonb ELSE working_hours END,
               updated_at = NOW()
           WHERE id = $17 OR business_profile_id = $17 OR institution_profile_id = $17 OR user_id = $18
           RETURNING id`,
          [
            brand_name || company_name || null,
            logo_url || null,
            finalPhone,
            support_email || null,
            website_url || null,
            finalAddress,
            finalCity,
            finalState,
            finalPin,
            finalAbout,
            finalCatId,
            finalSubcatId,
            finalBusinessType || "Professional",
            finalExpYears,
            skillsArray.length > 0 ? skillsArray : null,
            qualArray.length > 0 ? qualArray : null,
            activeBizId,
            user?.id || null,
            finalBannerUrl,
            finalGalleryImages,
            finalSubcatIds.length > 0 ? finalSubcatIds : null,
            finalOpeningHours,
          ]
        );

        if (profUpdate.rowCount === 0 && user?.id) {
          await db.query(
            `INSERT INTO professional_profiles (
               user_id, institution_profile_id, business_profile_id, name, slug, profession_type,
               designation, professional_title, skills, qualifications,
               category_id, subcategory_id, category_ids, subcategory_ids,
               state, city, postal_code, address,
               phone, email, website,
               avatar_url, banner_url, portfolio_images, gallery_images, about, experience_years,
               working_hours, is_verified, is_active, created_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, $6,
               $7, $8, $9, $10,
               $11, $12, $13, $14,
               $15, $16, $17, $18,
               $19, $20, $21,
               $22, $23, $24, $25, $26, $27,
               $28::jsonb, true, true, NOW(), NOW()
             ) RETURNING id`,
            [
              user.id,
              instId,
              activeBizId,
              brand_name || company_name || "New Professional",
              candidateSlug,
              finalBusinessType || "Professional",
              finalBusinessType || "Professional",
              finalBusinessType || "Professional",
              skillsArray,
              qualArray,
              finalCatId,
              finalSubcatId,
              catIdsArr,
              subcatIdsArr,
              finalState,
              finalCity,
              finalPin,
              finalAddress,
              finalPhone,
              support_email || null,
              website_url || null,
              logo_url || null,
              finalBannerUrl,
              finalGalleryImages,
              finalGalleryImages,
              finalAbout,
              finalExpYears || 0,
              finalOpeningHours,
            ]
          );
        }
      }

      // Synchronize minimal core anchor fields in institution_profiles (required for FK constraints and views)
      try {
        let syncedInstSlug: string | null = null;
        if (hasExplicitNameInput && candidateSlug && instId) {
          const curInstSlugRes = await db.query<{ slug: string | null }>(
            `SELECT slug FROM institution_profiles WHERE id = $1 LIMIT 1`,
            [instId]
          );
          const curInstSlug = String(curInstSlugRes.rows[0]?.slug || "").toLowerCase().trim();
          const instSlugMatchesName = Boolean(
            curInstSlug &&
            (curInstSlug === candidateSlug || new RegExp(`^${candidateSlug}-\\d+$`).test(curInstSlug))
          );
          if (!instSlugMatchesName) {
            let nextInstSlug = candidateSlug;
            let instSlugSuffix = 1;
            while (true) {
              const dupChk = await db.query(
                `SELECT 1 FROM institution_profiles WHERE LOWER(slug) = LOWER($1) AND id <> $2 LIMIT 1`,
                [nextInstSlug, instId]
              );
              if (dupChk.rows.length === 0) break;
              nextInstSlug = `${candidateSlug}-${instSlugSuffix++}`;
            }
            syncedInstSlug = nextInstSlug;
          }
        }
        await db.query(
          `UPDATE institution_profiles
           SET name = COALESCE($1, name),
               slug = COALESCE($8, slug),
               logo_url = COALESCE($2, logo_url),
               phone = COALESCE($3, phone),
               email = COALESCE($4, email),
               website = COALESCE($5, website),
               about = COALESCE($6, about),
               updated_at = NOW()
           WHERE id = $7`,
          [
            brand_name || company_name || null,
            logo_url || null,
            finalPhone,
            support_email || null,
            website_url || null,
            finalAbout,
            instId,
            syncedInstSlug,
          ]
        );
      } catch (instSyncErr) {
        console.warn("[Company Info PUT] institution_profiles minimal sync warning:", instSyncErr);
      }

      // Synchronize primary address in institution_branches and headquarters in platform_branches
      if (instId && (finalAddress || finalCity || finalState || finalPin || finalPhone || support_email)) {
        try {
          const phonesJson = finalPhone ? JSON.stringify([{ id: "1", title: "Office Phone", phone: finalPhone, type: "phone" }]) : null;
          const emailsJson = support_email ? JSON.stringify([{ id: "1", title: "General Email", email: support_email }]) : null;

          const existingIb = await db.query(
            `SELECT id FROM institution_branches WHERE institution_id = $1 AND is_primary = TRUE LIMIT 1`,
            [instId]
          );
          if (existingIb.rows.length > 0) {
            await db.query(
              `UPDATE institution_branches
               SET address = COALESCE($1, address),
                   city = COALESCE($2, city),
                   state = COALESCE($3, state),
                   pincode = COALESCE($4, pincode),
                   phones = CASE WHEN $5::jsonb IS NOT NULL THEN $5::jsonb ELSE phones END,
                   emails = CASE WHEN $6::jsonb IS NOT NULL THEN $6::jsonb ELSE emails END,
                   working_hours = COALESCE($7, working_hours),
                   updated_at = NOW()
               WHERE id = $8`,
              [finalAddress, finalCity, finalState, finalPin, phonesJson, emailsJson, working_hours || null, existingIb.rows[0].id]
            );
          } else if (finalAddress && finalCity) {
            await db.query(
              `INSERT INTO institution_branches (
                 institution_id, branch_name, address, city, state, pincode, phones, emails, working_hours, is_primary, is_active, created_at, updated_at
               ) VALUES ($1, 'Main Branch', $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, TRUE, TRUE, NOW(), NOW())`,
              [instId, finalAddress, finalCity, finalState, finalPin, phonesJson, emailsJson, working_hours || null]
            );
          }

          const existingPb = await db.query(
            `SELECT id FROM platform_branches WHERE (business_id = $1 OR institution_id = $2 OR institution_id = $1) AND is_headquarters = TRUE LIMIT 1`,
            [activeBizId, instId]
          );
          if (existingPb.rows.length > 0) {
            await db.query(
              `UPDATE platform_branches
               SET address = COALESCE($1, address),
                   city = COALESCE($2, city),
                   state = COALESCE($3, state),
                   pincode = COALESCE($4, pincode),
                   phone = COALESCE($5, phone),
                   email = COALESCE($6, email),
                   status = 'active',
                   updated_at = NOW()
               WHERE id = $7`,
              [finalAddress, finalCity, finalState, finalPin, finalPhone, support_email, existingPb.rows[0].id]
            );
          } else if (finalAddress && finalCity) {
            await db.query(
              `INSERT INTO platform_branches (
                 branch_name, city, state, pincode, address, phone, email, is_headquarters, status, business_id, institution_id, updated_at
               ) VALUES ('Headquarters', $1, $2, $3, $4, $5, $6, TRUE, 'active', $7, $8, NOW())`,
              [finalCity, finalState, finalPin, finalAddress, finalPhone, support_email, activeBizId, instId]
            );
          }
        } catch (branchSyncErr) {
          console.warn("[Company Info PUT] branch sync warning:", branchSyncErr);
        }
      }

      // Synchronize logo and banner in institution_media
      if (instId && (logo_url || finalBannerUrl)) {
        try {
          if (logo_url && logo_url !== "/favicon.ico") {
            const existingLogo = await db.query(
              `SELECT id FROM institution_media WHERE institution_id = $1 AND (media_type = 'logo' OR title = 'Logo') AND COALESCE(is_deleted, false) = false LIMIT 1`,
              [instId]
            );
            if (existingLogo.rows.length > 0) {
              await db.query(`UPDATE institution_media SET url = $1, is_deleted = false WHERE id = $2`, [logo_url, existingLogo.rows[0].id]);
            } else {
              await db.query(
                `INSERT INTO institution_media (institution_id, media_type, title, url, sort_order, is_deleted, created_at)
                 VALUES ($1, 'logo', 'Logo', $2, 0, false, NOW())`,
                [instId, logo_url]
              );
            }
          }
          if (finalBannerUrl) {
            const existingBanner = await db.query(
              `SELECT id FROM institution_media WHERE institution_id = $1 AND (title LIKE '%Banner%' OR title LIKE '%Cover%') AND COALESCE(is_deleted, false) = false LIMIT 1`,
              [instId]
            );
            if (existingBanner.rows.length > 0) {
              await db.query(`UPDATE institution_media SET url = $1, is_deleted = false WHERE id = $2`, [finalBannerUrl, existingBanner.rows[0].id]);
            } else {
              await db.query(
                `INSERT INTO institution_media (institution_id, media_type, title, url, sort_order, is_deleted, created_at)
                 VALUES ($1, 'image', 'Cover Banner', $2, 1, false, NOW())`,
                [instId, finalBannerUrl]
              );
            }
          }

          // Synchronize gallery images in institution_media
          if (Array.isArray(finalGalleryImages) && finalGalleryImages.length > 0) {
            for (let i = 0; i < finalGalleryImages.length; i++) {
              const gUrl = finalGalleryImages[i];
              if (!gUrl) continue;
              const existingItem = await db.query(
                `SELECT id FROM institution_media WHERE institution_id = $1 AND url = $2 LIMIT 1`,
                [instId, gUrl]
              );
              if (existingItem.rows.length > 0) {
                await db.query(`UPDATE institution_media SET is_deleted = false, sort_order = $1 WHERE id = $2`, [i + 2, existingItem.rows[0].id]);
              } else {
                await db.query(
                  `INSERT INTO institution_media (institution_id, media_type, title, url, sort_order, is_deleted, created_at)
                   VALUES ($1, 'gallery', 'Showcase Photo', $2, $3, false, NOW())`,
                  [instId, gUrl, i + 2]
                );
              }
            }
          }
        } catch (mediaSyncErr) {
          console.warn("[Company Info PUT] media sync warning:", mediaSyncErr);
        }
      }
    } else {
      const res = await db.query(
        `UPDATE platform_company_info
         SET company_name = COALESCE($1, company_name),
        brand_name = COALESCE($2, brand_name),
        tagline = $3,
        logo_url = $4,
        dark_logo_url = $5,
        favicon_url = $6,
        about = $7,
        registration_no = $8,
        cin_number = $8,
        gstin = $9,
        certified_or_affiliated_with = $10,
        support_email = $11,
        phone = $12,
        toll_free = $13,
        website_url = $14,
        headquarters_address = $15,
        city = $16,
        state = $17,
        pincode = $18,
        working_hours = $19,
        listing_type = COALESCE($20, listing_type),
        category_id = $21,
        subcategory_id = $22,
        subcategory_ids = $28::integer[],
        business_type = $23,
        experience_years = $24,
        skills = $25,
        qualifications = $26,
        banner_url = $29,
        gallery_images = $30::text[],
        opening_hours = CASE WHEN $31::jsonb IS NOT NULL THEN $31::jsonb ELSE opening_hours END,
        founder_name = COALESCE($32, founder_name),
        founder_title = COALESCE($33, founder_title),
        founder_image_url = COALESCE($34, founder_image_url),
        founder_about = COALESCE($35, founder_about),
        mission = COALESCE($36, mission),
        vision = COALESCE($37, vision),
        goal = COALESCE($38, goal),
        established_year = COALESCE($39::integer, established_year),
        whatsapp = COALESCE($40, whatsapp),
        social_links = CASE WHEN $41::jsonb IS NOT NULL THEN $41::jsonb ELSE social_links END,
        updated_at = timezone('Asia/Kolkata', NOW()),
        updated_by = $27
         WHERE id = COALESCE(
           (SELECT id FROM platform_company_info WHERE business_id IS NULL ORDER BY id ASC LIMIT 1),
           (SELECT id FROM platform_company_info ORDER BY id ASC LIMIT 1)
         )
      RETURNING * `,
        [
          company_name || null,
          brand_name || null,
          tagline || null,
          logo_url || null,
          dark_logo_url || null,
          favicon_url || null,
          finalAbout,
          finalRegNo,
          gstin || null,
          certified_or_affiliated_with || null,
          support_email || null,
          finalPhone,
          finalTollFree,
          website_url || null,
          finalAddress,
          finalCity,
          finalState,
          finalPin,
          working_hours || null,
          finalListingType,
          finalCatId,
          finalSubcatId,
          finalBusinessType,
          finalExpYears,
          finalSkills,
          finalQualifications,
          user?.id || null,
          finalSubcatIds.length > 0 ? finalSubcatIds : null,
          finalBannerUrl,
          finalGalleryImages,
          finalOpeningHours,
          finalFounderName !== undefined ? finalFounderName : null,
          finalFounderTitle !== undefined ? finalFounderTitle : null,
          finalFounderImageUrl !== undefined ? finalFounderImageUrl : null,
          finalFounderAbout !== undefined ? finalFounderAbout : null,
          finalMission !== undefined ? finalMission : null,
          finalVision !== undefined ? finalVision : null,
          finalGoal !== undefined ? finalGoal : null,
          finalEstablishedYear !== null ? finalEstablishedYear : null,
          finalWhatsapp,
          finalSocialLinks,
        ]
      );
      updatedRow = res.rows[0];

      // Keep active HQ branch contact details aligned when updated from Identity / Overview
      if (finalAddress || finalCity || finalState || finalPin || finalPhone || support_email) {
        try {
          await db.query(
            `UPDATE platform_branches
             SET address = COALESCE(NULLIF(TRIM($1), ''), address),
                 city = COALESCE(NULLIF(TRIM($2), ''), city),
                 state = COALESCE(NULLIF(TRIM($3), ''), state),
                 pincode = COALESCE(NULLIF(TRIM($4), ''), pincode),
                 phone = COALESCE(NULLIF(TRIM($5), ''), phone),
                 email = COALESCE(NULLIF(TRIM($6), ''), email),
                 updated_at = NOW()
             WHERE business_id IS NULL
               AND is_headquarters = TRUE`,
            [finalAddress, finalCity, finalState, finalPin, finalPhone, support_email || null]
          );
        } catch (hqSyncErr) {
          console.warn("[Company Info PUT] Platform HQ branch sync warning:", hqSyncErr);
        }
      }
    }

    const data = updatedRow
      ? {
        ...updatedRow,
        institution_id: scopedInstId || updatedRow.institution_id || createdInstitutionId || null,
        business_id: createdBusinessProfileId || scopedBpId || updatedRow.business_id || activeBizId || null,
        subcategory_id: finalSubcatId,
        subcategory_ids: finalSubcatIds,
        experience_years: updatedRow.experience_years !== null && updatedRow.experience_years !== undefined ? updatedRow.experience_years : "",
        skills: updatedRow.skills || "",
        qualifications: updatedRow.qualifications || "",
        cin_number: updatedRow.registration_no || updatedRow.cin_number || "",
        registration_no: updatedRow.registration_no || updatedRow.cin_number || "",
        certified_or_affiliated_with: updatedRow.certified_or_affiliated_with || "",
        address_street: updatedRow.headquarters_address || updatedRow.address_street || "",
        address_city: updatedRow.city || "",
        address_state: updatedRow.state || "",
        address_pincode: updatedRow.pincode || "",
        support_phone: updatedRow.phone || "",
        whatsapp: updatedRow.whatsapp || "",
        helpline_toll_free: updatedRow.toll_free || "",
        about_text: updatedRow.about || "",
        banner_url: updatedRow.banner_url || "",
        gallery_images: Array.isArray(updatedRow.gallery_images) ? updatedRow.gallery_images : [],
      }
      : null;

    return NextResponse.json({
      data,
      created: Boolean(createdInstitutionId),
      createdInstitutionId,
      message: createdInstitutionId
        ? "Business / Professional profile created successfully"
        : "Company profile and brand information updated successfully",
    });
  } catch (error: any) {
    console.error("[Company Info PUT] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to update company information" }, { status: 500 });
  }
}
