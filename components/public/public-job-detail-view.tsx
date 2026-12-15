"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Building2,
  MapPin,
  Clock,
  ChevronRight,
  CheckCircle2,
  Share2,
  ShieldCheck,
  Phone,
  MessageCircle,
  ArrowRight,
  IndianRupee,
  Calendar,
  Send,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { useAuthStore, checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import { ListingQuickActions } from "@/components/public/listing-quick-actions";
import { PortalBannerAd } from "@/components/public/portal-banner-ad";

interface Props {
  job: any;
  employer?: any;
}

export function PublicJobDetailView({ job, employer }: Props) {
  const { user } = useAuthStore();

  const [applyOpen, setApplyOpen] = useState(false);

  const employerName = employer?.name || job.company_name || job.institution_name || "Maa Sharda Institute PVT LTD";
  const jobLocation = job.location || [employer?.locality, employer?.city, employer?.state].filter(Boolean).join(", ") || "Pandeypur, Varanasi";
  const employerPhone = employer?.phone || "+91 9876543210";
  const employerWhatsapp = employer?.whatsapp || employerPhone.replace(/[^0-9]/g, "");

  const employerUrl = employer
    ? (employer.category_name || employer.category_slug
        ? buildBusinessSeoUrl(employer)
        : `/business/${employer.slug || employer.id}`)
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
      navigator.share({
        title: job.title || job.name,
        text: `Hiring for ${job.title || job.name} at ${employerName} in ${jobLocation}`,
        url: window.location.href,
      }).catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Job opening URL copied to clipboard!");
    }
  };

  return (
    <div className="flex-1 bg-muted/20">
      {/* Breadcrumb Header */}
      <div className="border-b bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <Link href="/" className="hover:text-primary transition-colors">Home</Link>
            <ChevronRight className="size-3" />
            <Link href="/jobs" className="hover:text-primary transition-colors">Jobs</Link>
            {job.department && (
              <>
                <ChevronRight className="size-3" />
                <span className="text-foreground font-medium">{job.department}</span>
              </>
            )}
            <ChevronRight className="size-3" />
            <span className="text-primary font-semibold truncate max-w-[240px]">{job.title || job.name}</span>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4 sm:pt-8">
        <PortalBannerAd
          section="job"
          placement="top"
          pageKind="detail"
          city={job.city || employer?.city || null}
          area={job.locality || employer?.locality || null}
          businessCategoryId={employer?.category_id || job.business_category_id || null}
          categoryId={job.category_id || null}
          subcategoryId={job.subcategory_id || null}
          hideFallback
          className="mb-6"
        />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Job Content (2 Cols) */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="rounded-2xl border shadow-xs overflow-hidden bg-card">
              <div className="p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-blue-500/10 text-blue-700 border-blue-300 font-bold text-xs">
                    {job.department || "Academic & Teaching"}
                  </Badge>
                  {job.employment_type && (
                    <Badge variant="outline" className="text-xs">
                      {job.employment_type}
                    </Badge>
                  )}
                  {job.work_mode && (
                    <Badge variant="secondary" className="text-xs capitalize">
                      {job.work_mode}
                    </Badge>
                  )}
                </div>

                <div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                    {job.title || job.name}
                  </h1>
                  <p className="text-sm text-muted-foreground mt-2 flex items-center gap-2">
                    <Building2 className="size-4 text-primary shrink-0" />
                    <Link
                      href={employerUrl}
                      className="font-semibold text-primary hover:underline transition-colors"
                      title={`View ${employerName} profile`}
                    >
                      {employerName}
                    </Link>
                    <span>•</span>
                    <MapPin className="size-3.5 text-primary shrink-0" />
                    <span>{jobLocation}</span>
                  </p>
                </div>

                {/* Key Metrics Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-muted/40 border">
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">Offered Salary</span>
                    <span className="text-xs font-bold text-emerald-600 flex items-center gap-1 mt-0.5">
                      <IndianRupee className="size-3.5" />
                      {job.salary_range || "Negotiable / Competitive"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">Experience Needed</span>
                    <span className="text-xs font-bold text-foreground flex items-center gap-1 mt-0.5">
                      <Briefcase className="size-3.5 text-primary" />
                      {job.experience_level || "1-3 Years"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">Job Type</span>
                    <span className="text-xs font-bold text-foreground mt-0.5 block">
                      {job.employment_type || "Full-time"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">Hiring Status</span>
                    <span className="text-xs font-bold text-blue-600 flex items-center gap-1 mt-0.5">
                      <Users className="size-3.5" />
                      Actively Hiring
                    </span>
                  </div>
                </div>

                {/* Job Description */}
                <div className="space-y-3">
                  <h3 className="text-base font-bold text-foreground">Role Overview</h3>
                  <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
                    {job.description ||
                      `${employerName} is inviting applications for the position of ${job.title || job.name} in ${jobLocation}. We seek a proactive individual with strong subject expertise and commitment to academic excellence.`}
                  </div>
                </div>

                {/* Responsibilities */}
                <div className="space-y-3 pt-2 border-t">
                  <h3 className="text-base font-bold text-foreground">Key Responsibilities</h3>
                  <div className="space-y-2 text-xs text-muted-foreground">
                    {[
                      "Deliver high-quality lectures and conceptual coaching for enrolled batches.",
                      "Conduct regular doubt-clearing sessions, tests, and monitor student performance.",
                      "Collaborate with academic leadership for curriculum milestones and review meetings.",
                      "Maintain positive communication with students and parents regarding academic progress.",
                    ].map((item, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-foreground/80">
                        <CheckCircle2 className="size-4 text-blue-600 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Qualifications */}
                <div className="space-y-3 pt-2 border-t">
                  <h3 className="text-base font-bold text-foreground">Candidate Requirements</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {[
                      "Relevant degree / qualification in the specialized subject domain",
                      "Strong interpersonal and student mentoring skills",
                      "Prior teaching or academic counseling experience preferred",
                      "Good communication skills in Hindi & English",
                    ].map((item, idx) => (
                      <div key={idx} className="flex items-start gap-2 p-3 rounded-lg border bg-muted/20">
                        <CheckCircle2 className="size-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
            <PortalBannerAd
              section="job"
              placement="middle"
              pageKind="detail"
              city={job.city || employer?.city || null}
              area={job.locality || employer?.locality || null}
              businessCategoryId={employer?.category_id || job.business_category_id || null}
              categoryId={job.category_id || null}
              subcategoryId={job.subcategory_id || null}
              spotIndex={1}
              hideFallback
            />
          </div>

          {/* Right Column: Application Card */}
          <div className="space-y-6 sticky-right-sidebar">
            <Card className="py-0 gap-0 rounded-2xl border shadow-md bg-card overflow-hidden">
              <div className="p-5 space-y-4">
                <div>
                  <span className="text-xs text-muted-foreground font-semibold">Compensation Package</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl sm:text-3xl font-black text-emerald-600">
                      {job.salary_range || "Best in Industry"}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Plus performance incentives, Provident Fund & annual appraisal
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Button
                    onClick={(e) => {
                      if (!checkBuyerActionAllowed("Please sign in to apply for this position", "apply for jobs or submit bookings", e)) return;
                      setApplyOpen(true);
                    }}
                    className="w-full text-xs font-bold py-5 cursor-pointer bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                  >
                    <Send className="size-4 mr-2" /> Apply for this Position
                  </Button>
                </div>

                {/* Direct Contact & Quick Action Buttons */}
                <div className="pt-2 border-t">
                  <ListingQuickActions
                    phone={employerPhone}
                    whatsapp={employerWhatsapp}
                    email={employer?.email || job.email}
                    whatsappText={`Hi, I am interested in applying for the ${job.title || job.name} position at ${employerName}.`}
                    emailSubject={`Job Application Query: ${job.title || job.name}`}
                    onEnquiryEmailFallback={() => setApplyOpen(true)}
                    cartItem={{
                      id: `job_${job.id}`,
                      name: job.title || job.name,
                      price: 0,
                      brand: employerName,
                      unit: "Application",
                      business_id: employer?.id || job.business_id || null,
                      institution_id: job.institution_id || employer?.institution_id || null,
                      business_name: employerName,
                      item_type: "service",
                      vertical_type: "service",
                    }}
                  />
                </div>

                <div className="pt-2 border-t flex items-center justify-between text-xs text-muted-foreground">
                  <span>Share this job opening:</span>
                  <button
                    type="button"
                    onClick={handleShare}
                    className="flex items-center gap-1 hover:text-primary font-semibold transition-colors cursor-pointer"
                  >
                    <Share2 className="size-3.5" /> Share
                  </button>
                </div>

                {/* Employer Profile Section */}
                <div className="pt-4 border-t space-y-3">
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                    Hiring Organization
                  </span>
                  <div className="flex items-start gap-3">
                    {employerUrl !== "#" ? (
                      <Link href={employerUrl} className="block cursor-pointer shrink-0" title={`Visit ${employerName}`}>
                        <div className="size-11 rounded-xl bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 transition-colors flex items-center justify-center font-bold text-base">
                          <Building2 className="size-5" />
                        </div>
                      </Link>
                    ) : (
                      <div className="size-11 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center font-bold text-base shrink-0">
                        <Building2 className="size-5" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      {employerUrl !== "#" ? (
                        <Link href={employerUrl} className="block cursor-pointer group/emp" title={`Visit ${employerName}`}>
                          <h4 className="font-bold text-sm text-foreground group-hover/emp:text-blue-600 group-hover/emp:underline transition-colors truncate">
                            {employerName}
                          </h4>
                        </Link>
                      ) : (
                        <h4 className="font-bold text-sm text-foreground truncate">{employerName}</h4>
                      )}
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <MapPin className="size-3 text-primary shrink-0" />
                        <span className="truncate">{jobLocation}</span>
                      </p>
                      <Badge variant="secondary" className="mt-2 text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                        <ShieldCheck className="size-3 mr-1" /> Verified Employer
                      </Badge>
                    </div>
                  </div>

                  {employer?.about && (
                    <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                      {employer.about}
                    </p>
                  )}

                  {employerUrl !== "#" && (
                    <Button asChild variant="outline" size="sm" className="w-full text-xs font-semibold">
                      <Link href={employerUrl}>
                        View Organization & All Vacancies <ArrowRight className="size-3.5 ml-1" />
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            </Card>
            <PortalBannerAd
              section="job"
              placement="right_sidebar"
              pageKind="detail"
              city={job.city || employer?.city || null}
              area={job.locality || employer?.locality || null}
              businessCategoryId={employer?.category_id || job.business_category_id || null}
              categoryId={job.category_id || null}
              subcategoryId={job.subcategory_id || null}
              spotIndex={2}
              hideFallback
            />
          </div>
        </div>
      </div>

      {/* Unified Job Application Dialog */}
      <UnifiedActionDialog
        open={applyOpen}
        onOpenChange={setApplyOpen}
        item={{
          id: job.id,
          name: job.title || job.name || "Job Position",
          verticalType: "job",
          providerName: employerName,
          providerAddress: jobLocation,
          providerPhone: employerPhone,
          businessId: employer?.id || job.business_id || null,
          institutionId: job.institution_id || employer?.institution_id || null,
          sellerUserId: employer?.user_id || job.created_by || null,
        }}
      />
    </div>
  );
}
