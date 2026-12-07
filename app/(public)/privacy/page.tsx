import { headers } from "next/headers";
import { ShieldCheck } from "lucide-react";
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
  return resolvePageMetadata("/privacy", institutionId ?? undefined, {
    title: `Privacy Policy | ${brandName}`,
    description: `Learn how ${brandName} collects, protects, and uses your personal data.`,
  });
}

export default async function PrivacyPage() {
  const { businessId, brandName } = await getCurrentPublicCompanyScope(await getHost());
  const page = await getCompanyPageBySlug(db, "privacy-policy", businessId);

  return (
    <CompanyPolicyPageView
      page={page}
      brandName={brandName}
      badgeLabel="Legal & Privacy"
      fallbackTitle="Privacy Policy"
      emptyMessage="Privacy policy content is currently being updated."
      helpPrefix="Have questions regarding your privacy?"
      helpLinkText="Contact Support"
      icon={ShieldCheck}
    />
  );
}
