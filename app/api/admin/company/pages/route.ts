import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { isInstitutionAdminUser, isPlatformAdminUser } from "@/lib/auth/permissions";
import { getAllCompanyPages, getCompanyPageBySlug, updateCompanyPage } from "@/lib/queries/company";
import { getFrontendConfig } from "@/lib/config/frontend-config";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}

function resolvePageBusinessId(req: Request, body?: Record<string, unknown>): number | null {
  const url = new URL(req.url);
  const candidates = [
    url.searchParams.get("businessId"),
    url.searchParams.get("business_id"),
    url.searchParams.get("institutionId"),
    url.searchParams.get("institution_id"),
    req.headers.get("x-business-id"),
    req.headers.get("x-institution-id"),
    body?.business_id !== undefined ? String(body.business_id) : null,
    body?.institution_id !== undefined ? String(body.institution_id) : null,
  ];
  for (const val of candidates) {
    if (val && /^\d+$/.test(val.trim()) && Number(val.trim()) > 0) {
      return Number(val.trim());
    }
  }
  const config = getFrontendConfig();
  if (config.mode === "business" && config.businessId) {
    return config.businessId;
  }
  return null;
}

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user) && !isInstitutionAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const businessId = resolvePageBusinessId(req);
    const { searchParams } = new URL(req.url);
    const slug = searchParams.get("slug");

    if (slug) {
      const page = await getCompanyPageBySlug(db, slug, businessId);
      if (!page) {
        return NextResponse.json({ error: "Company page not found" }, { status: 404 });
      }
      return NextResponse.json({ data: page });
    }

    const pages = await getAllCompanyPages(db, businessId);
    return NextResponse.json({ data: pages });
  } catch (err) {
    console.error("Error in GET /api/admin/company/pages:", err);
    return NextResponse.json({ error: getErrorMessage(err) }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user) && !isInstitutionAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const body = await req.json();
    const { slug, title, subtitle, content, metadata, is_published } = body;
    const businessId = resolvePageBusinessId(req, body);

    if (!slug) {
      return NextResponse.json({ error: "Page slug is required" }, { status: 400 });
    }

    const updated = await updateCompanyPage(
      db,
      slug,
      {
        title,
        subtitle,
        content,
        metadata,
        is_published,
        updated_by: user.id,
      },
      businessId
    );

    if (!updated) {
      return NextResponse.json({ error: "Failed to update company page" }, { status: 404 });
    }

    // Mirror Social Media Links + WhatsApp into platform_company_info and business_profiles
    if (slug === "social-links" && metadata && typeof metadata === "object") {
      try {
        const cleanSocial: Record<string, string> = {};
        for (const key of ["facebook", "twitter", "pinterest", "whatsapp", "instagram", "youtube", "linkedin"]) {
          const val = typeof metadata[key] === "string" ? metadata[key].trim() : "";
          if (val) cleanSocial[key] = val;
        }
        const whatsappVal = cleanSocial.whatsapp || null;
        await db.query(`ALTER TABLE platform_company_info ADD COLUMN IF NOT EXISTS whatsapp TEXT`).catch(() => {});

        if (businessId) {
          await db.query(
            `UPDATE platform_company_info
             SET social_links = $1::jsonb,
                 whatsapp = COALESCE($2, whatsapp),
                 updated_at = timezone('Asia/Kolkata', NOW())
             WHERE business_id = $3 OR institution_id = $3`,
            [JSON.stringify(cleanSocial), whatsappVal, businessId]
          );
          await db.query(
            `UPDATE business_profiles
             SET social_links = $1::jsonb,
                 whatsapp = COALESCE($2, whatsapp),
                 updated_at = NOW()
             WHERE id = $3 OR institution_profile_id = $3`,
            [JSON.stringify(cleanSocial), whatsappVal, businessId]
          );
        } else {
          await db.query(
            `UPDATE platform_company_info
             SET social_links = $1::jsonb,
                 whatsapp = COALESCE($2, whatsapp),
                 updated_at = timezone('Asia/Kolkata', NOW())
             WHERE business_id IS NULL`,
            [JSON.stringify(cleanSocial), whatsappVal]
          );
        }
      } catch (syncErr) {
        console.warn("[Company Pages PUT] Social links sync warning:", syncErr);
      }
    }

    return NextResponse.json({ data: updated, message: "Company page updated successfully" });
  } catch (err) {
    console.error("Error in PUT /api/admin/company/pages:", err);
    return NextResponse.json({ error: getErrorMessage(err) }, { status: 500 });
  }
}
