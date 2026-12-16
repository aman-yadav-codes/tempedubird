import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { fetchBusinessFullData } from "@/app/(public)/business/[id]/page";
import { PublicBusinessProfileClient } from "@/components/profile/public-business-profile-client";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { resolveScopedSeoMetaTags } from "@/lib/seo/metadata";
import { findSeoTextContentForUrl } from "@/lib/db/ensure-seo-text-content";
import { buildBusinessSeoUrl, slugify } from "@/lib/utils/seo-slug";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string; slug: string }> | { id: string; slug: string };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolved = await params;
  const data = await fetchBusinessFullData(resolved.slug, resolved.id);

  if (!data || "redirectTo" in data || !data.business) {
    return {
      title: "Business Profile | 143Panda Marketplace",
    };
  }

  const b = data.business;
  const locationStr = [b.locality, b.city, b.state].filter(Boolean).join(", ") || "India";
  const subcatOrCat = b.subcategory_name || b.category_name || "Services";
  const title = `${b.name} - ${subcatOrCat} in ${locationStr} | Verified Business`;
  const description = b.about?.slice(0, 160) || `Explore products and services from ${b.name} in ${locationStr}.`;
  const canonicalUrl = buildBusinessSeoUrl(b);

  const fallbackMeta: Metadata = {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      images: b.banner_url || b.logo_url ? [{ url: b.banner_url || b.logo_url }] : [],
    },
  };

  const scopeIds = [b.id, b.institution_profile_id].filter(
    (v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0
  );
  const candidatePaths = [
    canonicalUrl,
    b.slug ? `/business/${b.slug}` : "",
    `/business/${resolved.id}/${resolved.slug}`,
    "/business/[slug]",
  ].filter(Boolean);

  const resolvedSeo = await resolveScopedSeoMetaTags({
    candidatePaths,
    scopeIds,
    context: {
      site_name: b.name,
      institution_name: b.name,
      city: b.city || undefined,
      area: b.locality || undefined,
      state: b.state || undefined,
      country: b.country_code || undefined,
      category: b.category_name || b.business_type || undefined,
      thumbnail: b.banner_url || b.logo_url || undefined,
      institution_banner: b.banner_url || undefined,
      slug: b.slug || resolved.slug,
      id: b.id,
    },
    fallback: fallbackMeta,
  });

  return resolvedSeo || fallbackMeta;
}

export default async function BusinessCategorySlugPage({ params }: Props) {
  const resolved = await params;
  const data = await fetchBusinessFullData(resolved.slug, resolved.id);

  if (data && "redirectTo" in data && data.redirectTo) {
    redirect(data.redirectTo);
  }

  if (!data || !("business" in data) || !data.business) {
    notFound();
  }

  const canonicalSeoUrl = buildBusinessSeoUrl(data.business);
  const currentPath = `/business/${resolved.id}/${resolved.slug}`;
  if (canonicalSeoUrl && canonicalSeoUrl.toLowerCase() !== currentPath.toLowerCase()) {
    redirect(canonicalSeoUrl);
  }

  const bizScopeIds = [data.business.id, data.business.institution_profile_id].filter(
    (v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0
  );
  const catSlug = slugify(data.business.category_slug || data.business.category_name || "");
  const storefrontPath = canonicalSeoUrl || currentPath;
  const seoTextContent =
    (await findSeoTextContentForUrl(storefrontPath, bizScopeIds).catch(() => null)) ||
    (await findSeoTextContentForUrl(`/business/${data.business.slug || resolved.slug}`, bizScopeIds).catch(() => null)) ||
    (await findSeoTextContentForUrl("/", bizScopeIds).catch(() => null));

  return (
    <>
      <PageStructuredData
        payload={{
          pageType: "business",
          url: canonicalSeoUrl || storefrontPath,
          business: data.business,
          reviews: data.reviews || [],
          breadcrumbs: [
            ...(data.business.category_name
              ? [{ name: data.business.category_name, url: catSlug ? `/businesses/${catSlug}` : "/businesses" }]
              : [{ name: "Businesses", url: "/businesses" }]),
            { name: data.business.name, url: canonicalSeoUrl || storefrontPath },
          ],
        }}
      />
      <Suspense fallback={<div className="min-h-screen bg-background p-8 text-center text-sm">Loading business profile...</div>}>
        <PublicBusinessProfileClient
          business={data.business}
          products={data.products}
          services={data.services}
          professionals={data.professionals}
          reviews={data.reviews}
          courses={data.courses}
          jobs={data.jobs}
          packages={data.packages || []}
          properties={data.properties || []}
          vehicles={data.vehicles || []}
          events={data.events || []}
          dishes={data.dishes || []}
          rooms={data.rooms || []}
          places={data.places || []}
          finance={data.finance || []}
          branches={data.branches || []}
          paymentMethods={data.paymentMethods || []}
          faqs={data.faqs || []}
          nearbyBusinesses={data.nearbyBusinesses || []}
          seoTextContent={seoTextContent}
        />
      </Suspense>
    </>
  );
}
