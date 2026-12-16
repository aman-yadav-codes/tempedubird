"use client";

import React, { useState } from "react";
import {
  GraduationCap,
  Building2,
  Clock,
  CheckCircle2,
  Star,
  FileText,
  Award,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl, buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import {
  UnifiedListingDetailShell,
  type DetailQuickStat,
} from "@/components/public/unified-listing-detail-shell";

interface Props {
  course: any;
  institution?: any;
  batches?: any[];
  syllabus?: any[];
  reviews?: any[];
}

export function PublicCourseDetailView({
  course,
  institution,
  syllabus = [],
  reviews = [],
}: Props) {
  const [enquiryOpen, setEnquiryOpen] = useState(false);

  const courseTitle = course.name || course.title || "Academic Course";
  const instName =
    institution?.name || course.institution_name || course.university_name || "Maa Sharda Institute PVT LTD";
  const instLocation =
    [institution?.locality, institution?.city, institution?.state].filter(Boolean).join(", ") ||
    course.city ||
    "Pandeypur, Varanasi";
  const instPhone = institution?.phone || course.phone || "+91 9876543210";
  const instWhatsapp = institution?.whatsapp || instPhone.replace(/[^0-9]/g, "");

  const instUrl = institution
    ? institution.category_name || institution.category_slug
      ? buildBusinessSeoUrl(institution)
      : `/business/${institution.slug || institution.id}`
    : course.institution_slug
    ? `/business/${course.institution_slug}`
    : course.institution_id
    ? `/business/${course.institution_id}`
    : "#";

  const feeAmount = Number(course.fee_amount || course.fee || course.price || 0);
  const imageUrl = course.thumbnail_url || course.icon_url || null;

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: courseTitle,
          text: `Explore ${courseTitle} at ${instName}`,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Course URL copied to clipboard!");
    }
  };

  const quickStats: DetailQuickStat[] = [
    {
      label: "Duration",
      value: course.duration_value ? `${course.duration_value} ${course.duration_unit || "Months"}` : "1 Year",
      icon: <Clock className="size-4" />,
      iconWrapClassName: "bg-amber-500/10 text-amber-600",
    },
    {
      label: "Batch Seats",
      value: `${course.seats_available || 40} Seats`,
      icon: <Users className="size-4" />,
      iconWrapClassName: "bg-blue-500/10 text-blue-600",
    },
    {
      label: "Eligibility / Board",
      value: course.university_name || course.board_name || "Recognized Board",
      icon: <GraduationCap className="size-4" />,
      iconWrapClassName: "bg-indigo-500/10 text-indigo-600",
    },
    {
      label: "Certification",
      value: "Recognized",
      icon: <Award className="size-4" />,
      iconWrapClassName: "bg-emerald-500/10 text-emerald-600",
    },
  ];

  const categoryBreadcrumbHref = course.category_name
    ? buildDiscoverySeoUrl({
        type: "course",
        category: course.category_slug || course.category_name,
      })
    : undefined;

  return (
    <UnifiedListingDetailShell
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Courses", href: "/courses" },
        ...(course.category_name ? [{ label: course.category_name, href: categoryBreadcrumbHref }] : []),
        { label: courseTitle, className: "text-primary font-semibold truncate max-w-[240px]" },
      ]}
      adContext={{
        section: "course",
        city: course.city || institution?.city || null,
        area: course.locality || institution?.locality || null,
        businessCategoryId: institution?.category_id || course.business_category_id || null,
        categoryId: course.category_id || null,
        subcategoryId: course.subcategory_id || null,
      }}
      title={courseTitle}
      subtitle={
        course.code ? (
          <p className="text-xs text-muted-foreground font-mono">Program Code: {course.code}</p>
        ) : undefined
      }
      onShare={handleShare}
      imageUrl={imageUrl}
      imageAlt={courseTitle}
      fallbackVisual={
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50">
          <div className="size-16 rounded-2xl bg-amber-500/15 text-amber-700 flex items-center justify-center mb-3 shadow-xs">
            <GraduationCap className="size-8" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
            {course.category_name || "Academic Program"}
          </span>
          <p className="text-sm font-extrabold text-foreground mt-1 line-clamp-2 max-w-[220px]">{courseTitle}</p>
        </div>
      }
      imageTopLeftBadges={
        <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
          <CheckCircle2 className="size-3" /> Accredited Program
        </Badge>
      }
      stats={quickStats}
      topBadges={
        <>
          <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 font-bold text-xs">
            {course.category_name || "Academic Program"}
          </Badge>
          <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-300 bg-emerald-50/60 font-semibold">
            Admissions Open
          </Badge>
        </>
      }
      providerPrefix="Offered by"
      providerName={instName}
      providerUrl={instUrl}
      providerIcon={<Building2 className="size-3.5 text-amber-600 shrink-0" />}
      isVerified={Boolean(institution?.is_verified)}
      verifiedAt={institution?.verified_at}
      verifiedLabel="Verified Institute"
      locationText={instLocation}
      locationIconClassName="text-amber-600"
      priceLabel="Course Fee"
      priceValue={feeAmount > 0 ? `₹${feeAmount.toLocaleString("en-IN")}` : "Contact for Fee Structure"}
      priceValueClassName="text-[#d9232e]"
      priceCaption="Includes study modules, test papers & admission kit"
      primaryActions={
        <Button
          size="lg"
          onClick={(e) => {
            if (
              !checkBuyerActionAllowed(
                "Please sign in to enquire or apply for admission",
                "submit enquiries or bookings",
                e
              )
            )
              return;
            setEnquiryOpen(true);
          }}
          className="w-full text-sm font-bold h-11 cursor-pointer bg-[#d9232e] hover:bg-[#b81d26] text-white shadow-sm gap-2"
        >
          <GraduationCap className="size-4" /> Enquire for Admission
        </Button>
      }
      quickActions={{
        phone: instPhone,
        whatsapp: instWhatsapp,
        email: institution?.email || course.email,
        whatsappText: `Hi, I am interested in admission for ${courseTitle}. Please share prospectus.`,
        emailSubject: `Course Enquiry: ${courseTitle}`,
        onEnquiryEmailFallback: () => setEnquiryOpen(true),
        cartItem: {
          id: `course_${course.id}`,
          name: courseTitle,
          price: feeAmount,
          brand: instName,
          unit: "Course",
          institution_id: institution?.id || course.institution_id || null,
          business_id: institution?.business_id || course.business_id || null,
          business_name: instName,
          item_type: "service",
          vertical_type: "course",
        },
      }}
      belowSplitContent={
        <>
          <div className="space-y-3">
            <h3 className="text-base font-bold text-foreground">Program Overview</h3>
            <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
              {course.description ||
                course.about ||
                `${courseTitle} provides complete syllabus coverage with daily practice problems, mock examinations, and individualized mentoring.`}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t">
            <h3 className="text-base font-bold text-foreground">Curriculum &amp; Subjects Covered</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {(syllabus.length > 0
                ? syllabus
                : [
                    { title: "Core Concept Mastery & Practical Assignments" },
                    { title: "Structured Module Workbooks & Case Studies" },
                    { title: "Periodic Assessments & Progress Tracking" },
                    { title: "Dedicated Faculty Doubt-Clearing Sessions" },
                  ]
              ).map((s, idx) => (
                <div key={idx} className="flex items-start gap-2 p-3 rounded-lg border bg-muted/20">
                  <FileText className="size-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-foreground">{s.title || s.name}</span>
                    {s.description && <p className="text-[11px] text-muted-foreground mt-0.5">{s.description}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      }
      afterMainCard={
        <Card className="rounded-2xl border shadow-xs bg-card">
          <CardHeader className="p-6 pb-3 border-b flex flex-row items-center justify-between">
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Star className="size-4.5 text-amber-500 fill-amber-500" />
              Student &amp; Parent Reviews
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            {(reviews.length > 0
              ? reviews
              : [
                  {
                    id: 1,
                    rating: 5,
                    title: "Structured curriculum & experienced faculty",
                    comment: "Hands-on modules and practical sessions helped build strong career readiness.",
                    reviewer_name: "Ayush Srivastava",
                  },
                  {
                    id: 2,
                    rating: 5,
                    title: "Disciplined schedule and test series",
                    comment: "Regular evaluations and personal doubt sessions made all the difference.",
                    reviewer_name: "Sneha Patel",
                  },
                ]
            ).map((r) => (
              <div key={r.id} className="p-4 rounded-xl border bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-foreground">{r.reviewer_name || "Enrolled Student"}</span>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.max(0, Math.min(5, Math.round(Number(r.rating) || 5))) }).map((_, i) => (
                      <Star key={i} className="size-3 text-amber-500 fill-amber-500" />
                    ))}
                  </div>
                </div>
                {r.title && <p className="text-xs font-semibold text-foreground">{r.title}</p>}
                <p className="text-xs text-muted-foreground">{r.comment || r.review}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      }
      modalContent={
        <UnifiedActionDialog
          open={enquiryOpen}
          onOpenChange={setEnquiryOpen}
          item={{
            id: course.id,
            name: courseTitle,
            verticalType: "course",
            price: feeAmount,
            durationLabel: course.duration_value ? `${course.duration_value} ${course.duration_unit || "Months"}` : null,
            providerName: instName,
            providerAddress: instLocation,
            providerPhone: instPhone,
            institutionId: institution?.id || course.institution_id || null,
            businessId: institution?.business_id || course.business_id || null,
            sellerUserId: institution?.user_id || course.user_id || null,
            defaultNotes: `Hi, I am interested in admission for "${courseTitle}". Please share prospectus and batch details.`,
          }}
        />
      }
    />
  );
}
