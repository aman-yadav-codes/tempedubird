import { headers } from "next/headers";
import { RefreshCw } from "lucide-react";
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
  return resolvePageMetadata("/refund-policy", institutionId ?? undefined, {
    title: `Refund Policy | ${brandName}`,
    description: `${brandName} refund policy, eligibility criteria, and cancellation guidelines.`,
  });
}

export default async function RefundPolicyPage() {
  const { businessId, brandName } = await getCurrentPublicCompanyScope(await getHost());
  const page = await getCompanyPageBySlug(db, "refund-policy", businessId);

  return (
    <CompanyPolicyPageView
      page={page}
      brandName={brandName}
      badgeLabel="Billing & Refunds"
      fallbackTitle="Refund Policy"
      emptyMessage="Refund policy content is currently being updated."
      helpPrefix="Questions about a recent payment?"
      helpLinkText="Contact Billing Support"
      icon={RefreshCw}
    />
  );
}
