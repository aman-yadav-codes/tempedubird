import { headers } from "next/headers";
import { FileText } from "lucide-react";
import { db } from "@/lib/db/db";
import { getCompanyPageBySlug } from "@/lib/queries/company";
import { getCurrentPublicCompanyScope } from "@/lib/api/public-institutions";
import { resolvePageMetadata } from "@/lib/seo/metadata";
import { CompanyPolicyPageView } from "@/components/public/company-policy-page-view";

export const dynamic = "force-dynamic";

async function getHost() {
  const headerList = await headers();
  return headerList.get("x-forwarded-host") ?? headerList.get("host");
}

export async function generateMetadata() {
  const { institutionId, brandName } = await getCurrentPublicCompanyScope(await getHost());
  return resolvePageMetadata("/terms", institutionId ?? undefined, {
    title: `Terms & Conditions | ${brandName}`,
    description: `Read the terms and conditions governing the use of ${brandName} services.`,
  });
}

export default async function TermsPage() {
  const { businessId, brandName } = await getCurrentPublicCompanyScope(await getHost());
  const page = await getCompanyPageBySlug(db, "terms-and-conditions", businessId);

  return (
    <CompanyPolicyPageView
      page={page}
      brandName={brandName}
      badgeLabel="Terms of Service"
      fallbackTitle="Terms & Conditions"
      emptyMessage="Terms and conditions content is currently being updated."
      helpPrefix="Questions about our terms?"
      helpLinkText="Contact Us"
      icon={FileText}
    />
  );
}
