import { cache } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { extractIdFromSlug, buildProfessionalSeoUrl } from "@/lib/utils/seo-slug";
import { PublicProfessionalProfileClient } from "@/components/profile/public-professional-profile-client";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { fetchProfessionalOrStaffDetail } from "@/lib/queries/professional-detail";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }> | { id: string };
}

const fetchProfessionalFullData = cache(async (idOrSlug: string) => {
  try {
    const resolved = await fetchProfessionalOrStaffDetail(idOrSlug);
    if (resolved) return resolved;

    const { id: numId } = extractIdFromSlug(idOrSlug);
    const bizCheck = await db.query(
      `SELECT slug, id FROM business_profiles WHERE (slug = $1 OR id = $2) AND COALESCE(is_active, TRUE) = TRUE LIMIT 1`,
      [idOrSlug, numId || -1]
    );
    if (bizCheck.rows.length > 0) {
      return {
        redirectTo: `/business/${bizCheck.rows[0].slug || bizCheck.rows[0].id}`,
      };
    }
    return null;
  } catch (err: any) {
    console.error("fetchProfessionalFullData error:", err?.message || err);
    return null;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  const data = await fetchProfessionalFullData(resolvedParams.id);

  if (!data || data.redirectTo || !data.professional) {
    return {
      title: "Professional Profile | EduBird Marketplace",
    };
  }

  const p = data.professional;
  const canonicalSeoUrl = buildProfessionalSeoUrl(p);
  const title = `${p.name} - ${p.designation || p.profession_type || "Professional Consultant"}`;
  const description = p.about || p.introduction || `Consult with ${p.name} on EduBird.`;

  return {
    title,
    description: description.slice(0, 160),
    alternates: canonicalSeoUrl ? { canonical: canonicalSeoUrl } : undefined,
    openGraph: {
      title,
      description: description.slice(0, 160),
      images: p.banner_url || p.avatar_url ? [{ url: p.banner_url || p.avatar_url }] : [],
    },
  };
}

export default async function ProfessionalProfilePage({ params }: Props) {
  const resolvedParams = await params;
  const data = await fetchProfessionalFullData(resolvedParams.id);

  if (data?.redirectTo) {
    redirect(data.redirectTo);
  }

  if (!data || !data.professional) {
    notFound();
  }

  // Canonical SEO redirect to /professional/{role}-{name}(-N)?
  const canonicalSeoUrl = buildProfessionalSeoUrl(data.professional);
  const currentPath = `/professional/${resolvedParams.id}`;
  if (canonicalSeoUrl && canonicalSeoUrl.toLowerCase() !== currentPath.toLowerCase()) {
    redirect(canonicalSeoUrl);
  }

  const directPath = `/professional/${data.professional.slug || resolvedParams.id}`;

  return (
    <>
      <PageStructuredData
        payload={{
          pageType: "professional",
          url: canonicalSeoUrl || directPath,
          professional: data.professional,
          associatedBusiness: data.associatedBusiness,
          breadcrumbs: [
            { name: "Professionals", url: "/professionals" },
            { name: data.professional.name, url: canonicalSeoUrl || directPath },
          ],
        }}
      />
      <PublicProfessionalProfileClient
        professional={data.professional}
        services={data.services}
        products={data.products}
        associatedBusiness={data.associatedBusiness}
        reviews={data.reviews}
      />
    </>
  );
}

