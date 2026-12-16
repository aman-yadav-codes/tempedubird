"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import { ArrowLeft, Briefcase, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StaffJobPosting } from "@/lib/queries/jobs";
import { parseDiscoverySeoSlug, KNOWN_CATEGORY_SLUG_LABELS } from "@/lib/utils/seo-slug";
import CustomerExplorePage from "@/app/(public)/explore/page";
import { PublicJobDetailView } from "@/components/public/public-job-detail-view";

interface JobDetailPageProps {
  params: Promise<{ id: string }>;
  initialJob?: StaffJobPosting | null;
}

export default function JobDetailClient({ params, initialJob = null }: JobDetailPageProps) {
  const { id } = use(params);

  const withoutLoc = id && id.includes("-in-") ? id.split("-in-")[0] : id;
  const isJobCategory =
    id &&
    (id.startsWith("all-") ||
      id.startsWith("in-") ||
      id.startsWith("job-") ||
      Boolean(KNOWN_CATEGORY_SLUG_LABELS[id]) ||
      Boolean(withoutLoc && KNOWN_CATEGORY_SLUG_LABELS[withoutLoc]));

  if (isJobCategory) {
    const { categorySlug, categoryName, city } = parseDiscoverySeoSlug(id);
    return (
      <CustomerExplorePage
        key={`job-${id}`}
        initialType="job"
        initialCategory={categorySlug}
        initialCategoryName={categoryName}
        initialCity={city}
      />
    );
  }

  return <JobDetailContent key={id} jobId={id} initialJob={initialJob} />;
}

function JobDetailContent({
  jobId,
  initialJob,
}: {
  jobId: string;
  initialJob: StaffJobPosting | null;
}) {
  const id = jobId;
  const router = useRouter();
  const [job, setJob] = useState<StaffJobPosting | null>(initialJob);
  const [loading, setLoading] = useState(!initialJob);
  const [notFoundState, setNotFoundState] = useState(false);

  const fetchJob = useCallback(async () => {
    try {
      const res = await fetch(`/api/public/jobs/${id}`);
      const json = await res.json();
      if (!res.ok || !json.data) {
        setNotFoundState(true);
        return;
      }
      setJob(json.data);
      if (json.data.slug && /^\d+$/.test(id) && json.data.slug !== id) {
        router.replace(`/jobs/${json.data.slug}`);
      }
    } catch {
      setNotFoundState(true);
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    if (initialJob) {
      if (initialJob.slug && /^\d+$/.test(id) && initialJob.slug !== id) {
        router.replace(`/jobs/${initialJob.slug}`);
      }
      return;
    }
    const timer = setTimeout(() => {
      void fetchJob();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchJob, id, initialJob, router]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
        <Loader2 className="size-8 animate-spin text-primary mb-3" />
        <p className="text-sm font-medium">Loading job vacancy details...</p>
      </div>
    );
  }

  if (notFoundState || !job) {
    if (typeof window !== "undefined") notFound();
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center">
        <Briefcase className="size-12 text-muted-foreground/30 mb-3" />
        <h2 className="text-lg font-bold">Vacancy Not Found</h2>
        <p className="text-sm text-muted-foreground mt-1 mb-4">This job posting is unavailable or closed.</p>
        <Button asChild variant="outline" size="sm">
          <Link href="/jobs">
            <ArrowLeft className="size-3.5 mr-1.5" /> Back to Jobs
          </Link>
        </Button>
      </div>
    );
  }

  const jAny = job as unknown as Record<string, unknown>;
  const employer = {
    id: (jAny.business_id as number | null) ?? job.institution_id ?? 0,
    name: job.institution_name || "Verified Employer",
    slug: (jAny.business_slug as string | null) || job.institution_slug || "",
    institution_id: job.institution_id ?? null,
    city: (jAny.city as string | null) || job.location || "Varanasi",
    locality: job.location || "Varanasi",
    phone: (jAny.phone as string | null) || "+91 9876543210",
    email: (jAny.email as string | null) || null,
    user_id: job.created_by ?? null,
  };

  return <PublicJobDetailView job={job} employer={employer} />;
}
