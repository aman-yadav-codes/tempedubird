import { headers } from "next/headers";
import { getCurrentPublicInstitutionProfile } from "@/lib/api/public-institutions";
import { getCompanyPageBySlug } from "@/lib/queries/company";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { db } from "@/lib/db/db";
import { ContactPageView } from "@/components/public/contact-page-view";

import { resolvePageMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

async function getHost() {
  const headerList = await headers();
  return headerList.get("x-forwarded-host") ?? headerList.get("host");
}

export async function generateMetadata() {
  const profile = await getCurrentPublicInstitutionProfile(await getHost());
  const name = profile?.name ?? "143Panda";

  return resolvePageMetadata("/contact", profile?.id && profile.id > 0 ? profile.id : undefined, {
    title: `Contact ${name} | Address, Helplines & Enquiries`,
    description: `Contact ${name} for enquiries, business listings, advertisements, support, and office locations.`,
  });
}

export default async function ContactPage() {
  const host = await getHost();
  const frontendConfig = getFrontendConfig();
  const isBusinessMode = frontendConfig.mode === "business";
  const configuredBusinessId = isBusinessMode ? frontendConfig.businessId : null;

  const profile = await getCurrentPublicInstitutionProfile(host);
  const companyPage = isBusinessMode ? null : await getCompanyPageBySlug(db, "contact-us");

  let programs: any[] = [];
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
    <ContactPageView
      initialInstitutionInfo={profile}
      initialCompanyPage={companyPage}
      initialPrograms={programs}
      isBusinessMode={isBusinessMode}
      configuredBusinessId={configuredBusinessId}
    />
  );
}
