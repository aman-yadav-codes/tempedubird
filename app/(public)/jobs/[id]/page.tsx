import type { Metadata } from "next";
import { resolveUniversalMasterOrSeller } from "@/lib/queries/universal-master";
import { UniversalMasterVerticalView } from "@/components/public/universal-master-vertical-view";
import { redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { getJobById } from "@/lib/queries/jobs";
import {
  buildDiscoverySeoUrl,
  buildJobSeoUrl,
  KNOWN_CATEGORY_SLUG_LABELS,
  parseDiscoverySeoSlug,
} from "@/lib/utils/seo-slug";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import JobDetailClient from "./job-detail-client";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

function isJobDiscoveryAlias(rawId: string): boolean {
  const withoutLoc = rawId && rawId.includes("-in-") ? rawId.split("-in-")[0] : rawId;
  return Boolean(
    rawId &&
      (rawId.startsWith("all-") ||
        rawId.startsWith("in-") ||
        rawId.startsWith("job-") ||
        KNOWN_CATEGORY_SLUG_LABELS[rawId] ||
        (withoutLoc && KNOWN_CATEGORY_SLUG_LABELS[withoutLoc]))
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;

  const uni = await resolveUniversalMasterOrSeller(id, "job");
  if (uni) {
    return {
      title: `${uni.master.title} | Jobs`,
      description: uni.master.description?.slice(0, 160) || `Apply for ${uni.master.title} on 143Panda.`,
      alternates: { canonical: uni.canonicalUrl },
    };
  }

  if (isJobDiscoveryAlias(id)) {
    const { city, categorySlug, categoryName } = parseDiscoverySeoSlug(id);
    const locationText = city ? ` in ${city.charAt(0).toUpperCase() + city.slice(1)}` : "";
    const catText =
      categoryName || (categorySlug ? categorySlug.replace(/-/g, " ") : "Job Openings");
    return {
      title: `${catText}${locationText} | 143Panda`,
      description: `Browse active career openings and job opportunities${locationText}.`,
    };
  }

  const job = await getJobById(id).catch(() => null);
  if (!job) {
    return {
      title: "Job Opening | 143Panda",
      description: "Explore career opportunities and active job vacancies on 143Panda.",
    };
  }

  const canonical = buildJobSeoUrl(job);
  const employerName = job.institution_name || "143Panda Partner Employer";
  const loc = job.location || "India";

  return {
    title: `${job.title} at ${employerName} (${loc}) | Jobs`,
    description:
      job.description?.slice(0, 160) ||
      `Apply for ${job.title} (${job.employment_type || "Full-time"}) at ${employerName} in ${loc}.`,
    alternates: { canonical },
    openGraph: {
      title: `${job.title} | ${employerName}`,
      description: job.description?.slice(0, 160) || `Apply now in ${loc}.`,
      url: canonical,
    },
  };
}

export default async function JobDetailPage({ params }: Props) {
  const { id } = await params;
  const uni = await resolveUniversalMasterOrSeller(id, "job");
  if (uni) {
    return <UniversalMasterVerticalView resolution={uni} baseRoute="/jobs" verticalLabel="Jobs" />;
  }
  const isAlias = isJobDiscoveryAlias(id);
  if (isAlias) {
    const { categorySlug, city } = parseDiscoverySeoSlug(id);
    const canonicalUrl = buildDiscoverySeoUrl({ type: "job", category: categorySlug, location: city });
    if (canonicalUrl) {
      redirect(canonicalUrl);
    }
  }
  const job = isAlias ? null : await getJobById(id).catch(() => null);
  if (!job) {
    const { categorySlug, city } = parseDiscoverySeoSlug(id);
    const catCheck = await db
      .query(
        `SELECT 1 FROM categories WHERE LOWER(slug) = LOWER($1) AND COALESCE(is_active, TRUE) = TRUE LIMIT 1`,
        [categorySlug || id]
      )
      .catch(() => ({ rows: [] }));
    if (catCheck.rows.length > 0 || id.includes("-in-")) {
      const canonicalUrl = buildDiscoverySeoUrl({ type: "job", category: categorySlug, location: city });
      if (canonicalUrl) {
        redirect(canonicalUrl);
      }
    }
  }

  return (
    <>
      {job && (
        <PageStructuredData
          payload={{
            pageType: "job",
            url: buildJobSeoUrl(job),
            job,
            employer: job.institution_name
              ? {
                  name: job.institution_name,
                  slug: job.business_slug || job.institution_slug,
                  city: job.location || undefined,
                }
              : null,
            breadcrumbs: [
              { name: "Jobs", url: "/jobs" },
              { name: job.title, url: buildJobSeoUrl(job) },
            ],
          }}
        />
      )}
      <JobDetailClient params={params} initialJob={job} />
    </>
  );
}
