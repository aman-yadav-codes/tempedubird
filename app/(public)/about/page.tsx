import { headers } from "next/headers";
import { getCurrentPublicCompanyScope } from "@/lib/api/public-institutions";
import { db } from "@/lib/db/db";
import { getCompanyPageBySlug } from "@/lib/queries/company";
import { AboutPageView } from "@/components/public/about-page-view";
import { resolvePageMetadata } from "@/lib/seo/metadata";
import { PageStructuredData } from "@/components/seo/structured-data-script";

export const dynamic = "force-dynamic";

async function getHost() {
  const headerList = await headers();
  return headerList.get("x-forwarded-host") ?? headerList.get("host");
}

export async function generateMetadata() {
  const { profile, institutionId, brandName } = await getCurrentPublicCompanyScope(await getHost());

  return resolvePageMetadata("/about", institutionId ?? undefined, {
    title: `About Us | ${brandName}`,
    description: profile?.about?.slice(0, 160) || `Learn more about ${brandName}, our mission, vision, strategic goals, and leadership.`,
  });
}

export default async function AboutPage() {
  const { profile, businessId, brandName } = await getCurrentPublicCompanyScope(await getHost());
  const companyPage = await getCompanyPageBySlug(db, "about-us", businessId);

  return (
    <>
      <PageStructuredData
        payload={{
          pageType: "about",
          url: "/about",
          title: `About ${brandName}`,
          description: profile?.about?.slice(0, 260) || companyPage?.subtitle || null,
          breadcrumbs: [{ name: "About Us", url: "/about" }],
        }}
      />
      <AboutPageView initialProfile={profile} companyPage={companyPage} />
    </>
  );
}
