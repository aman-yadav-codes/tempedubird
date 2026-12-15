import { headers } from "next/headers";
import { getCurrentPublicCompanyScope } from "@/lib/api/public-institutions";
import { getCompanyPageBySlug } from "@/lib/queries/company";
import { db } from "@/lib/db/db";
import { ContactPageView } from "@/components/public/contact-page-view";
import { resolvePageMetadata } from "@/lib/seo/metadata";
import { PageStructuredData } from "@/components/seo/structured-data-script";

export const dynamic = "force-dynamic";

async function getHost() {
  const headerList = await headers();
  return headerList.get("x-forwarded-host") ?? headerList.get("host");
}

export async function generateMetadata() {
  const { institutionId, brandName } = await getCurrentPublicCompanyScope(await getHost());

  return resolvePageMetadata("/contact", institutionId ?? undefined, {
    title: `Contact ${brandName} | Address, Helplines & Enquiries`,
    description: `Contact ${brandName} for enquiries, business listings, advertisements, support, and office locations.`,
  });
}

export default async function ContactPage() {
  const host = await getHost();
  const { profile, businessId, isBusinessMode, brandName } = await getCurrentPublicCompanyScope(host);
  const configuredBusinessId = businessId;

  const companyPage = await getCompanyPageBySlug(db, "contact-us", businessId);

  let programs: Array<{ id: number; title: string; about: string; fee_amount: string | number | null }> = [];
  const programInstIds = Array.from(
    new Set(
      [profile?.institution_profile_id, profile?.id, profile?.business_id].filter(
        (v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0,
      ),
    ),
  );
  if (programInstIds.length > 0) {
    try {
      const res = await db.query(
        `
        SELECT id, title, COALESCE(about, '') AS about, fee_amount
        FROM institution_programs
        WHERE institution_id = ANY($1::int[])
          AND is_active = TRUE
          AND COALESCE(is_deleted, FALSE) = FALSE
        ORDER BY id ASC
        LIMIT 50
        `,
        [programInstIds],
      );
      programs = res.rows;
    } catch {
      programs = [];
    }
  }

  return (
    <>
      <PageStructuredData
        payload={{
          pageType: "contact",
          url: "/contact",
          title: `Contact ${brandName}`,
          description: `Contact ${brandName} for enquiries, support, and office locations.`,
          breadcrumbs: [{ name: "Contact Us", url: "/contact" }],
        }}
      />
      <ContactPageView
        initialInstitutionInfo={profile}
        initialCompanyPage={companyPage}
        initialPrograms={programs}
        isBusinessMode={isBusinessMode}
        configuredBusinessId={configuredBusinessId}
      />
    </>
  );
}
