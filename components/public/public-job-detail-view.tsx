"use client";

import React, { useState } from "react";
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Send,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import {
  UnifiedListingDetailShell,
  type DetailQuickStat,
} from "@/components/public/unified-listing-detail-shell";

interface Props {
  job: any;
  employer?: any;
}

export function PublicJobDetailView({ job, employer }: Props) {
  const [applyOpen, setApplyOpen] = useState(false);

  const jobTitle = job.title || job.name || "Career Opening";
  const employerName = employer?.name || job.company_name || job.institution_name || "Maa Sharda Institute PVT LTD";
  const jobLocation =
    job.location || [employer?.locality, employer?.city, employer?.state].filter(Boolean).join(", ") || "Pandeypur, Varanasi";
  const employerPhone = employer?.phone || "+91 9876543210";
  const employerWhatsapp = employer?.whatsapp || employerPhone.replace(/[^0-9]/g, "");

  const employerUrl = employer
    ? employer.category_name || employer.category_slug
      ? buildBusinessSeoUrl(employer)
      : `/business/${employer.slug || employer.id}`
    : job.institution_slug
    ? `/institutes/${job.institution_slug}`
    : job.business_slug
    ? `/business/${job.business_slug}`
    : job.institution_id
    ? `/institutes/${job.institution_id}`
    : job.business_id
    ? `/business/${job.business_id}`
    : "#";

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: jobTitle,
          text: `Hiring for ${jobTitle} at ${employerName} in ${jobLocation}`,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Job opening URL copied to clipboard!");
    }
  };

  const quickStats: DetailQuickStat[] = [
    {
      label: "Experience Needed",
      value: job.experience_level || "1-3 Years",
      icon: <Briefcase className="size-4" />,
      iconWrapClassName: "bg-blue-500/10 text-blue-600",
    },
    {
      label: "Job Type",
      value: job.employment_type || "Full-time",
      icon: <Clock className="size-4" />,
      iconWrapClassName: "bg-indigo-500/10 text-indigo-600",
    },
    {
      label: "Work Mode",
      value: <span className="capitalize">{job.work_mode || "On-site"}</span>,
      icon: <Building2 className="size-4" />,
      iconWrapClassName: "bg-amber-500/10 text-amber-600",
    },
    {
      label: "Hiring Status",
      value: job.openings_count ? `${job.openings_count} Openings` : "Actively Hiring",
      icon: <Users className="size-4" />,
      iconWrapClassName: "bg-emerald-500/10 text-emerald-600",
    },
  ];

  return (
    <UnifiedListingDetailShell
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Jobs", href: "/jobs" },
        ...(job.department ? [{ label: job.department }] : []),
        { label: jobTitle, className: "text-blue-600 font-semibold truncate max-w-[240px]" },
      ]}
      adContext={{
        section: "job",
        city: job.city || employer?.city || null,
        area: job.locality || employer?.locality || null,
        businessCategoryId: employer?.category_id || job.business_category_id || null,
        categoryId: job.category_id || null,
        subcategoryId: job.subcategory_id || null,
      }}
      title={jobTitle}
      onShare={handleShare}
      imageUrl={employer?.logo_url || job.image_url || null}
      imageAlt={employerName}
      fallbackVisual={
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-blue-50 via-indigo-50 to-slate-100">
          <div className="size-16 rounded-2xl bg-blue-600/10 text-blue-600 flex items-center justify-center mb-3 shadow-xs">
            <Briefcase className="size-8" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
            {job.department || "Career Opportunity"}
          </span>
          <p className="text-sm font-extrabold text-foreground mt-1 line-clamp-2 max-w-[220px]">{employerName}</p>
        </div>
      }
      imageTopLeftBadges={
        <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
          <Users className="size-3" /> Actively Hiring
        </Badge>
      }
      stats={quickStats}
      topBadges={
        <>
          <Badge variant="outline" className="bg-blue-500/10 text-blue-700 border-blue-200 font-bold text-xs">
            {job.department || "Career Opening"}
          </Badge>
          {job.employment_type && (
            <Badge variant="outline" className="text-xs font-semibold">
              {job.employment_type}
            </Badge>
          )}
        </>
      }
      providerPrefix="Hiring:"
      providerName={employerName}
      providerUrl={employerUrl}
      providerIcon={<Building2 className="size-3.5 text-blue-600 shrink-0" />}
      isVerified={Boolean(employer?.is_verified)}
      verifiedAt={employer?.verified_at}
      verifiedLabel="Verified Employer"
      locationText={jobLocation}
      locationIconClassName="text-blue-600"
      priceLabel="Compensation Package"
      priceValue={job.salary_range || "Best in Industry"}
      priceValueClassName="text-emerald-600 text-2xl sm:text-3xl"
      priceCaption="Plus performance incentives & annual appraisal"
      primaryActions={
        <Button
          size="lg"
          onClick={(e) => {
            if (!checkBuyerActionAllowed("Please sign in to apply for this position", "apply for jobs or submit bookings", e))
              return;
            setApplyOpen(true);
          }}
          className="w-full text-sm font-bold h-11 cursor-pointer bg-blue-600 hover:bg-blue-700 text-white shadow-sm gap-2"
        >
          <Send className="size-4" /> Apply for this Position
        </Button>
      }
      quickActions={{
        phone: employerPhone,
        whatsapp: employerWhatsapp,
        email: employer?.email || job.email,
        whatsappText: `Hi, I am interested in applying for the ${jobTitle} position at ${employerName}.`,
        emailSubject: `Job Application Query: ${jobTitle}`,
        onEnquiryEmailFallback: () => setApplyOpen(true),
        cartItem: {
          id: `job_${job.id}`,
          name: jobTitle,
          price: 0,
          brand: employerName,
          unit: "Application",
          business_id: employer?.id || job.business_id || null,
          institution_id: job.institution_id || employer?.institution_id || null,
          business_name: employerName,
          item_type: "service",
          vertical_type: "service",
        },
      }}
      belowSplitContent={
        <>
          <div className="space-y-3">
            <h3 className="text-base font-bold text-foreground">Role Overview</h3>
            <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
              {job.description ||
                `${employerName} is inviting applications for the position of ${jobTitle} in ${jobLocation}. We seek a proactive individual with strong domain expertise.`}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t">
            <div className="space-y-3">
              <h3 className="text-base font-bold text-foreground">
                {job.benefits ? "Perks, Growth & Benefits" : "Key Responsibilities"}
              </h3>
              {job.benefits ? (
                <div className="prose prose-sm max-w-none text-muted-foreground whitespace-pre-line leading-relaxed text-xs sm:text-sm">
                  {job.benefits}
                </div>
              ) : (
                <div className="space-y-2 text-xs text-muted-foreground">
                  {[
                    "Execute core deliverables with high accuracy and ownership.",
                    "Collaborate closely with cross-functional team leads and stakeholders.",
                    "Maintain clear reporting timelines and quality documentation.",
                    "Contribute proactively to team growth and client satisfaction.",
                  ].map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-foreground/80">
                      <CheckCircle2 className="size-4 text-blue-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-base font-bold text-foreground">Candidate Requirements</h3>
              {job.requirements ? (
                <div className="prose prose-sm max-w-none text-muted-foreground whitespace-pre-line leading-relaxed text-xs sm:text-sm">
                  {job.requirements}
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {[
                    "Relevant qualification / degree in the specialized field",
                    "Strong analytical, problem-solving, and collaboration skills",
                    "Prior hands-on project or industry experience preferred",
                    "Clear verbal and written communication skills",
                  ].map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2 p-2.5 rounded-lg border bg-muted/20">
                      <CheckCircle2 className="size-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      }
      modalContent={
        <UnifiedActionDialog
          open={applyOpen}
          onOpenChange={setApplyOpen}
          item={{
            id: job.id,
            name: jobTitle,
            verticalType: "job",
            price: 0,
            providerName: employerName,
            providerAddress: jobLocation,
            providerPhone: employerPhone,
            institutionId: job.institution_id || employer?.institution_id || null,
            businessId: employer?.id || job.business_id || null,
            sellerUserId: employer?.user_id || job.user_id || null,
            defaultNotes: `Hi, I am interested in applying for the "${jobTitle}" role at ${employerName}.`,
          }}
        />
      }
    />
  );
}
