import { headers } from "next/headers";
import { Copyright } from "lucide-react";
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
  return resolvePageMetadata("/copyright", institutionId ?? undefined, {
    title: `Copyright Policy | ${brandName}`,
    description: `${brandName} intellectual property rights and copyright infringement guidelines.`,
  });
}

export default async function CopyrightPage() {
  const { businessId, brandName } = await getCurrentPublicCompanyScope(await getHost());
  const page = await getCompanyPageBySlug(db, "copyright-policy", businessId);

  return (
    <CompanyPolicyPageView
      page={page}
      brandName={brandName}
      badgeLabel="Intellectual Property"
      fallbackTitle="Copyright Policy"
      emptyMessage="Copyright policy content is currently being updated."
      helpPrefix="Need to report copyright issues?"
      helpLinkText="Contact Copyright Agent"
      icon={Copyright}
      rightFooterText={`© ${new Date().getFullYear()} ${brandName}. All rights reserved.`}
    />
  );
}
