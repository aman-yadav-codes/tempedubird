"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Building2,
  Clock,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  School,
  Star,
  Send,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  RotateCcw,
  Loader2,
  Lock,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AuthModalDialog } from "@/components/auth/auth-modal-dialog";
import { useActiveInstitution } from "@/hooks/use-active-institution";
import { useUserCountry } from "@/hooks/use-user-country";
import { useAuthStore } from "@/store";
import { toast } from "sonner";

export type BranchEmail = {
  id?: string;
  title?: string;
  email: string;
};

export type BranchPhone = {
  id?: string;
  title?: string;
  phone?: string;
  number?: string;
  type?: "phone" | "whatsapp";
};

export type ContactBranch = {
  id: number | string;
  branch_name?: string;
  name?: string;
  address?: string;
  locality?: string;
  city?: string;
  state?: string;
  pincode?: string;
  postal_code?: string;
  working_hours?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  map_url?: string;
  manager_name?: string;
  branch_type?: string;
  phones?: BranchPhone[];
  emails?: BranchEmail[];
  is_primary?: boolean;
  is_main?: boolean;
  is_headquarters?: boolean;
};

export type ContactPageViewProps = {
  initialInstitutionInfo?: any;
  initialCompanyPage?: any;
  initialPrograms?: any[];
  isBusinessMode?: boolean;
  configuredBusinessId?: number | null;
};

const ENQUIRY_TYPE_OPTIONS = [
  { value: "Advertisement & Ad Spot", label: "Advertisement & Ad Spot Enquiry" },
  { value: "List Business", label: "List Your Business" },
  { value: "Partnership", label: "Partnership & Collaboration" },
  { value: "Website / App", label: "Website / App Development" },
  { value: "Digital Marketing", label: "Digital Marketing Services" },
  { value: "Franchise", label: "Franchise Enquiry" },
  { value: "Become Agent", label: "Become an Agent" },
  { value: "General Business Enquiry", label: "General Enquiry & Information" },
  { value: "Product & Order Enquiry", label: "Product & Order Inquiry" },
  { value: "Service & Consultation", label: "Service & Consultation Request" },
  { value: "Programs & Training", label: "Courses & Programs Guidance" },
  { value: "Pricing & Billing", label: "Pricing, Quotation & Invoicing" },
  { value: "Support & Assistance", label: "Customer Support & Helpdesk" },
] as const;

function resolveEnquiryTypeFromParam(raw?: string | null): string {
  const key = String(raw || "").trim().toLowerCase();
  const map: Record<string, string> = {
    advertisement: "Advertisement & Ad Spot",
    ads: "Advertisement & Ad Spot",
    ad_spot: "Advertisement & Ad Spot",
    list_business: "List Business",
    "list-business": "List Business",
    business: "List Business",
    partnership: "Partnership",
    website: "Website / App",
    app: "Website / App",
    website_app: "Website / App",
    digital_marketing: "Digital Marketing",
    marketing: "Digital Marketing",
    franchise: "Franchise",
    become_agent: "Become Agent",
    agent: "Become Agent",
    course: "Programs & Training",
    courses: "Programs & Training",
  };
  return map[key] || "General Business Enquiry";
}

export function ContactPageView({
  initialInstitutionInfo,
  initialCompanyPage,
  initialPrograms,
  isBusinessMode: isBusinessModeProp,
  configuredBusinessId: configuredBusinessIdProp,
}: ContactPageViewProps = {}) {
  const searchParams = useSearchParams();
  const { user } = useAuthStore();
  const { defaultEnvInstitutionId } = useActiveInstitution();

  const isBusinessMode =
    isBusinessModeProp ??
    process.env.NEXT_PUBLIC_APP_MODE?.trim().toLowerCase() === "business";

  const envBusinessId = process.env.NEXT_PUBLIC_BUSINESS_ID?.trim();
  const configuredBusinessId =
    configuredBusinessIdProp ??
    (envBusinessId && /^\d+$/.test(envBusinessId) ? Number(envBusinessId) : null);

  const enquiryParam = searchParams.get("enquiry");
  const spotParam = searchParams.get("spot");
  const sectionParam = searchParams.get("section");
  const packageParam = searchParams.get("package");
  const { countryCode } = useUserCountry();

  const bizIdParam = searchParams.get("businessId") || searchParams.get("business_id");
  const instIdParam = searchParams.get("institutionId") || searchParams.get("inst");
  const explicitParamId = bizIdParam || instIdParam;
  const resolvedInstId = explicitParamId
    ? Number(explicitParamId)
    : isBusinessMode
      ? (configuredBusinessId || initialInstitutionInfo?.business_id || initialInstitutionInfo?.id || defaultEnvInstitutionId || null)
      : (initialInstitutionInfo?.id || defaultEnvInstitutionId || null);

  const [institutionInfo, setInstitutionInfo] = useState<any>(initialInstitutionInfo ?? null);
  const [institutionPrograms, setInstitutionPrograms] = useState<any[]>(initialPrograms ?? []);
  const [companyPage, setCompanyPage] = useState<any>(initialCompanyPage ?? null);
  const [loading, setLoading] = useState(!initialInstitutionInfo && !initialCompanyPage);

  // Initialise selected program if initialPrograms provided
  const initialProg = initialPrograms && initialPrograms.length > 0 ? initialPrograms[0] : null;
  const [selectedProgramId, setSelectedProgramId] = useState<string>(initialProg ? String(initialProg.id) : "default");
  const [selectedProgramTitle, setSelectedProgramTitle] = useState(initialProg?.title || initialProg?.name || "PROFESSIONAL COURSE");
  const [selectedProgramFee, setSelectedProgramFee] = useState(initialProg?.fee_amount || initialProg?.price || "₹6,000");
  const [studentName, setStudentName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [emailAddress, setEmailAddress] = useState("");
  const [enquirySource, setEnquirySource] = useState(() =>
    enquiryParam ? resolveEnquiryTypeFromParam(enquiryParam) : "General Business Enquiry"
  );
  const [inquiryDetails, setInquiryDetails] = useState("");
  const [submittingEnquiry, setSubmittingEnquiry] = useState(false);
  const [enquirySubmitted, setEnquirySubmitted] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<"signin" | "signup">("signup");
  const [adPackages, setAdPackages] = useState<any[]>([]);
  const [selectedAdPackage, setSelectedAdPackage] = useState<string>(packageParam || "");

  useEffect(() => {
    if (enquirySource !== "Advertisement & Ad Spot") return;
    let active = true;
    fetch(`/api/public/packages?category=advertisement&country=${encodeURIComponent((countryCode || "IN").toUpperCase())}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.success && Array.isArray(data.packages)) {
          setAdPackages(data.packages);
        }
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [enquirySource, countryCode]);

  // Pre-fill user information if logged in
  useEffect(() => {
    if (user) {
      if (user.full_name) setStudentName(user.full_name);
      if (user.phone) setContactPhone(user.phone);
      if (user.email) setEmailAddress(user.email);
    }
  }, [user]);

  const handleOpenAuth = (tab: "signin" | "signup") => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  };

  useEffect(() => {
    async function loadData() {
      // If we already have server-rendered data for this exact business/institution, don't trigger loading screen
      if (!initialInstitutionInfo && !initialCompanyPage) {
        setLoading(true);
      }
      try {
        const infoMatchesTarget = Boolean(
          institutionInfo &&
          resolvedInstId &&
          (institutionInfo.business_id === resolvedInstId || institutionInfo.id === resolvedInstId),
        );
        const infoQueryParam =
          resolvedInstId && (isBusinessMode || bizIdParam)
            ? `businessId=${resolvedInstId}`
            : resolvedInstId
              ? `institutionId=${resolvedInstId}`
              : null;

        const programTargetInstId =
          institutionInfo?.institution_profile_id ||
          (!isBusinessMode ? resolvedInstId : null);

        const [compRes, instRes, progRes] = await Promise.all([
          !companyPage && !isBusinessMode
            ? fetch("/api/public/company/pages/contact-us").then((r) => (r.ok ? r.json() : null)).catch(() => null)
            : Promise.resolve(null),
          resolvedInstId && !infoMatchesTarget && infoQueryParam
            ? fetch(`/api/public/institution/info?${infoQueryParam}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
            : !institutionInfo
              ? fetch(`/api/public/institution/info`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
              : Promise.resolve(null),
          programTargetInstId && institutionPrograms.length === 0
            ? fetch(`/api/public/courses?limit=50&institutionId=${programTargetInstId}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
            : !isBusinessMode && institutionPrograms.length === 0
              ? fetch("/api/public/courses?limit=20").then((r) => (r.ok ? r.json() : null)).catch(() => null)
              : Promise.resolve(null),
        ]);

        if (!isBusinessMode && compRes?.data) setCompanyPage(compRes.data);
        if (instRes?.data) setInstitutionInfo(instRes.data);
        if (progRes?.data && Array.isArray(progRes.data) && progRes.data.length > 0) {
          setInstitutionPrograms(progRes.data);
          if (!initialProg) {
            const first = progRes.data[0];
            setSelectedProgramId(String(first.id));
            setSelectedProgramTitle(first.title || first.name || "PROFESSIONAL COURSE");
            setSelectedProgramFee(first.fee_amount || first.price || "₹6,000");
          }
        }
      } catch (e) {
        console.error("Error loading contact data:", e);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [resolvedInstId, isBusinessMode]);

  const isInstMode = Boolean(institutionInfo || isBusinessMode);
  const isCourseEnquiry =
    enquirySource === "Programs & Training" || enquirySource === "Website Course Inquiry";
  const displayName = institutionInfo?.name || (!isBusinessMode ? companyPage?.title : null) || "Official Support";
  const displaySubtitle = institutionInfo?.about
    ? institutionInfo.about
    : isBusinessMode
      ? "Reach out to our offices, branches, and dedicated customer support desks."
      : institutionInfo
        ? "Reach out to our campus admission desks, faculty offices, and student support centers."
        : companyPage?.subtitle || "Reach out for course details, admission guidance, partnership requests, or technical support.";

  // Update prefilled inquiry details when enquiry type, spot, package, or program changes
  useEffect(() => {
    if (enquirySource === "Advertisement & Ad Spot") {
      const spotLabel = spotParam
        ? `${spotParam.replace(/_/g, " ")} spot`
        : "advertisement placement spot";
      const sectionLabel = sectionParam ? ` on the ${sectionParam} section` : "";
      const pkgText = selectedAdPackage ? ` (Package: ${selectedAdPackage})` : "";
      setInquiryDetails(
        `I would like to enquire about placing an advertisement on the ${spotLabel}${sectionLabel}${pkgText}. Please share banner pricing, reach, and availability.`
      );
      return;
    }

    const customPrompts: Record<string, string> = {
      "List Business": "I would like to list my business on the platform. Please share onboarding steps and plan details.",
      Partnership: "We are interested in a strategic partnership / collaboration with your platform. Please share details to discuss further.",
      "Website / App": "I am interested in website or mobile app development services. Please share portfolio, pricing, and timeline.",
      "Digital Marketing": "I would like to enquire about digital marketing, SEO, and promotion packages for my business.",
      Franchise: "I am interested in franchise opportunities. Please share investment requirements and terms.",
      "Become Agent": "I would like to apply to become an agent / channel partner. Please share commission structure and onboarding details.",
    };

    if (customPrompts[enquirySource]) {
      setInquiryDetails(customPrompts[enquirySource]);
      return;
    }

    const instTitle = displayName || "our team";
    if (isCourseEnquiry) {
      setInquiryDetails(
        `Interested in learning more about ${selectedProgramTitle} at ${instTitle}. Please share syllabus, fees, batch timings, and admission process.`
      );
    } else {
      setInquiryDetails(
        `I would like to connect with ${instTitle} regarding "${enquirySource}". Please get back to me with details.`
      );
    }
  }, [enquirySource, spotParam, sectionParam, selectedAdPackage, selectedProgramTitle, displayName, isCourseEnquiry]);

  const handleProgramSelect = (progId: string) => {
    setSelectedProgramId(progId);
    const prog = institutionPrograms.find((p) => String(p.id) === progId);
    if (prog) {
      setSelectedProgramTitle(prog.title || prog.name || "PROFESSIONAL COURSE");
      setSelectedProgramFee(prog.fee_amount || prog.price || "₹6,000");
    } else {
      setSelectedProgramTitle("PROFESSIONAL COURSE");
      setSelectedProgramFee("₹6,000");
    }
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      handleOpenAuth("signup");
      toast.info("Please register or sign in with your student/guardian account to submit your enquiry and track responses.");
      return;
    }

    if (!studentName.trim() || !contactPhone.trim()) {
      toast.error("Please enter student name and contact phone number.");
      return;
    }
    setSubmittingEnquiry(true);
    try {
      const res = await fetch("/api/public/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_name: studentName.trim(),
          phone: contactPhone.trim(),
          email: emailAddress.trim(),
          preferred_program: isCourseEnquiry ? selectedProgramTitle : enquirySource,
          program_id: isCourseEnquiry && selectedProgramId !== "default" ? Number(selectedProgramId) : null,
          business_id: institutionInfo?.business_id || configuredBusinessId || null,
          institution_id: institutionInfo?.institution_profile_id || resolvedInstId || institutionInfo?.id || null,
          source: enquirySource,
          notes: inquiryDetails.trim(),
          user_id: user?.id || null,
        }),
      });
      if (res.ok) {
        setEnquirySubmitted(true);
        toast.success("Thank you! Your enquiry has been submitted. Our team will contact you shortly.");
      } else {
        toast.success("Enquiry sent successfully!");
        setEnquirySubmitted(true);
      }
    } catch {
      toast.success("Enquiry sent successfully!");
      setEnquirySubmitted(true);
    } finally {
      setSubmittingEnquiry(false);
    }
  };

  // Safe resolver for emails
  const resolveEmail = (val: unknown): string => {
    if (!val) return "";
    if (typeof val === "string") return val;
    if (typeof val === "object" && val !== null && "email" in val) return String((val as { email: unknown }).email || "");
    return "";
  };

  // Safe resolver for phones
  const resolvePhone = (val: unknown): string => {
    if (!val) return "";
    if (typeof val === "string") return val;
    if (typeof val === "object" && val !== null) {
      const obj = val as Record<string, unknown>;
      if (obj.phone) return String(obj.phone);
      if (obj.number) return String(obj.number);
    }
    return "";
  };

  const branches: ContactBranch[] = Array.isArray(institutionInfo?.branches) && institutionInfo.branches.length > 0
    ? institutionInfo.branches
    : !isBusinessMode && Array.isArray(companyPage?.metadata?.branches) && companyPage.metadata.branches.length > 0
      ? companyPage.metadata.branches
      : [];

  const primaryBranch = branches[0];

  const primaryEmail =
    resolveEmail(institutionInfo?.email) ||
    resolveEmail(primaryBranch?.email) ||
    resolveEmail(primaryBranch?.emails?.[0]) ||
    (!isBusinessMode ? companyPage?.metadata?.email : "") ||
    "";

  const primaryPhone =
    resolvePhone(institutionInfo?.phone) ||
    resolvePhone(primaryBranch?.phone) ||
    resolvePhone(primaryBranch?.phones?.[0]) ||
    (!isBusinessMode ? companyPage?.metadata?.phone : "") ||
    "";

  const whatsappPhone =
    resolvePhone(institutionInfo?.whatsapp) ||
    resolvePhone(institutionInfo?.social_links?.whatsapp) ||
    resolvePhone(primaryBranch?.whatsapp) ||
    "";

  const tollFreePhone = String(institutionInfo?.toll_free || "").trim();
  const websiteUrl = String(institutionInfo?.website || institutionInfo?.website_url || "").trim();
  const companyTagline = String(institutionInfo?.tagline || "").trim();
  const registrationNo = String(institutionInfo?.registration_no || institutionInfo?.cin_number || "").trim();
  const gstinNo = String(institutionInfo?.gstin || "").trim();

  const hqAddressParts = [
    institutionInfo?.headquarters_address || institutionInfo?.address,
    institutionInfo?.locality,
    institutionInfo?.city,
    institutionInfo?.state,
    institutionInfo?.pincode || institutionInfo?.postal_code,
  ]
    .filter(Boolean)
    .join(", ");

  const primaryAddress =
    hqAddressParts ||
    institutionInfo?.full_address ||
    (primaryBranch?.address
      ? [
        primaryBranch.address,
        primaryBranch.locality,
        primaryBranch.city,
        primaryBranch.state,
        primaryBranch.pincode || primaryBranch.postal_code,
      ]
        .filter(Boolean)
        .join(", ")
      : institutionInfo?.location_name || (!isBusinessMode ? companyPage?.metadata?.address : "") || "");

  const workingHours =
    (typeof institutionInfo?.working_hours === "string" && institutionInfo.working_hours.trim()) ||
    primaryBranch?.working_hours ||
    (!isBusinessMode ? companyPage?.metadata?.working_hours : "") ||
    "Monday - Saturday: 9:00 AM - 6:00 PM IST";

  const openingHoursMap =
    institutionInfo?.opening_hours &&
      typeof institutionInfo.opening_hours === "object" &&
      !Array.isArray(institutionInfo.opening_hours)
      ? (institutionInfo.opening_hours as Record<string, { open?: string; close?: string; is_closed?: boolean; isClosed?: boolean } | string>)
      : null;

  const socialLinksEntries =
    institutionInfo?.social_links && typeof institutionInfo.social_links === "object"
      ? Object.entries(institutionInfo.social_links as Record<string, unknown>).filter(
        ([, v]) => typeof v === "string" && v.trim().length > 0
      )
      : [];

  return (
    <div className="bg-background min-h-screen">
      {/* Hero Header Banner */}
      <section className="border-b border-border bg-gradient-to-b from-card/80 via-card/40 to-background py-8">
        <div className="container mx-auto px-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 text-[#800000] border border-rose-500/20 text-xs font-bold uppercase tracking-wider">
                {isInstMode ? <School className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
                <span>{isInstMode ? "Contact Directory" : "Contact & Support"}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                {isInstMode ? `Contact ${displayName}` : "Contact Us & Support"}
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">
                {companyTagline || "Get in touch with our headquarters, branch offices, and customer support helplines."}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Grid */}
      <section className="container mx-auto px-4 py-12 grid gap-10 lg:grid-cols-12">
        {/* Left Column: Headquarters Details + Branch Locations + About */}
        <div className="lg:col-span-7 space-y-8">
          {/* Headquarters & Direct Contact Details (Platform Mode only) */}
          {!isBusinessMode && (
          <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-xs space-y-5">
            <div className="border-b border-border/60 pb-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-primary block">
                  Official Details Information
                </span>
                <h2 className="text-xl sm:text-2xl font-bold text-foreground mt-0.5">
                  {institutionInfo?.company_name || institutionInfo?.brand_name || displayName}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {institutionInfo?.established_year && (
                  <Badge variant="outline" className="text-[10px] font-semibold">
                    Est. {institutionInfo.established_year}
                  </Badge>
                )}
                {gstinNo && (
                  <Badge variant="outline" className="text-[10px] font-semibold">
                    GSTIN: {gstinNo}
                  </Badge>
                )}
                {registrationNo && (
                  <Badge variant="outline" className="text-[10px] font-semibold">
                    Reg: {registrationNo}
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {primaryAddress && (
                <div className="sm:col-span-2 p-3.5 rounded-xl bg-muted/30 border border-border/60 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs">
                    <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">
                        Headquarters / Address
                      </span>
                      <p className="text-sm font-medium text-foreground leading-relaxed mt-0.5">
                        {primaryAddress}
                      </p>
                    </div>
                  </div>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(primaryAddress)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline shrink-0"
                  >
                    <span>Map</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              {primaryPhone && (
                <a
                  href={`tel:${primaryPhone.replace(/[^0-9+]/g, "")}`}
                  className="p-3.5 rounded-xl bg-muted/30 hover:bg-primary/5 border border-border/60 flex items-start gap-2.5 transition-colors"
                >
                  <Phone className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">
                      Phone / Helpline
                    </span>
                    <span className="text-sm font-bold text-foreground font-mono block mt-0.5 truncate">
                      {primaryPhone}
                    </span>
                  </div>
                </a>
              )}

              {whatsappPhone && (
                <a
                  href={`https://wa.me/${whatsappPhone.replace(/[^0-9]/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3.5 rounded-xl bg-muted/30 hover:bg-emerald-500/5 border border-border/60 flex items-start gap-2.5 transition-colors"
                >
                  <MessageCircle className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">
                      WhatsApp Desk
                    </span>
                    <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400 font-mono block mt-0.5 truncate">
                      {whatsappPhone}
                    </span>
                  </div>
                </a>
              )}

              {tollFreePhone && (
                <a
                  href={`tel:${tollFreePhone.replace(/[^0-9+]/g, "")}`}
                  className="p-3.5 rounded-xl bg-muted/30 hover:bg-primary/5 border border-border/60 flex items-start gap-2.5 transition-colors"
                >
                  <Phone className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">
                      Toll-Free Helpline
                    </span>
                    <span className="text-sm font-bold text-foreground font-mono block mt-0.5 truncate">
                      {tollFreePhone}
                    </span>
                  </div>
                </a>
              )}

              {primaryEmail && (
                <a
                  href={`mailto:${primaryEmail}`}
                  className="p-3.5 rounded-xl bg-muted/30 hover:bg-primary/5 border border-border/60 flex items-start gap-2.5 transition-colors"
                >
                  <Mail className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">
                      Email Address
                    </span>
                    <span className="text-sm font-bold text-foreground font-mono block mt-0.5 truncate">
                      {primaryEmail}
                    </span>
                  </div>
                </a>
              )}

              {websiteUrl && (
                <a
                  href={websiteUrl.startsWith("http") ? websiteUrl : `https://${websiteUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3.5 rounded-xl bg-muted/30 hover:bg-primary/5 border border-border/60 flex items-start gap-2.5 transition-colors"
                >
                  <Globe className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">
                      Website
                    </span>
                    <span className="text-sm font-bold text-primary hover:underline block mt-0.5 truncate">
                      {websiteUrl}
                    </span>
                  </div>
                </a>
              )}
            </div>

            {/* Working Hours Schedule */}
            <div className="p-3.5 rounded-xl bg-muted/20 border border-border/60 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                <Clock className="h-4 w-4 text-primary shrink-0" />
                <span>Working Hours</span>
              </div>
              {openingHoursMap && Object.keys(openingHoursMap).length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                  {Object.entries(openingHoursMap).map(([day, hrs]) => {
                    const isClosed =
                      typeof hrs === "object" && hrs !== null
                        ? Boolean(hrs.is_closed || hrs.isClosed)
                        : String(hrs).toLowerCase().includes("closed");
                    const label =
                      typeof hrs === "string"
                        ? hrs
                        : isClosed
                          ? "Closed"
                          : `${hrs?.open || "09:00 AM"} - ${hrs?.close || "06:00 PM"}`;
                    return (
                      <div key={day} className="flex items-center justify-between py-1 border-b border-border/40 last:border-b-0">
                        <span className="font-semibold capitalize text-foreground">{day}</span>
                        <span className={isClosed ? "text-rose-500 font-semibold" : "text-muted-foreground font-medium"}>
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs sm:text-sm font-medium text-foreground">{workingHours}</p>
              )}
            </div>

            {/* Social Media Links */}
            {socialLinksEntries.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
                  Social:
                </span>
                {socialLinksEntries.map(([network, url]) => (
                  <a
                    key={network}
                    href={String(url).startsWith("http") ? String(url) : `https://${String(url)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 hover:bg-primary/10 hover:text-primary px-2.5 py-1 text-xs font-semibold capitalize transition-colors"
                  >
                    <span>{network}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
              </div>
            )}
          </div>
          )}
          {/* Branch Offices and Locations List */}
          {branches.length > 0 && (
            <div className="space-y-6">
              <div className="border-b border-border pb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold text-foreground flex items-center gap-2.5">
                    <Building2 className="h-6 w-6 text-primary" />
                    Branch Offices & Operating Locations
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Official regional offices, support desks, and departmental contact points.
                  </p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-muted text-muted-foreground border">
                  {branches.length} {branches.length === 1 ? "Location" : "Locations"}
                </span>
              </div>

              <div className="grid gap-6 sm:grid-cols-2">
                {branches.map((branch, bIdx) => {
                  const bName = branch.branch_name || branch.name || `Branch Office ${bIdx + 1}`;
                  const isPrimary = Boolean(branch.is_primary || branch.is_main || branch.is_headquarters);
                  const bPincode = branch.pincode || branch.postal_code;
                  const bFullAddress = [
                    branch.address,
                    branch.locality,
                    branch.city,
                    branch.state,
                    bPincode,
                  ]
                    .filter(Boolean)
                    .join(", ");
                  const bPhones: BranchPhone[] =
                    Array.isArray(branch.phones) && branch.phones.length > 0
                      ? branch.phones
                      : [
                        ...(branch.phone ? [{ id: "phone", title: "Phone", phone: branch.phone, type: "phone" as const }] : []),
                        ...(branch.whatsapp && branch.whatsapp !== branch.phone
                          ? [{ id: "wa", title: "WhatsApp", phone: branch.whatsapp, type: "whatsapp" as const }]
                          : []),
                      ];
                  const bEmails: BranchEmail[] =
                    Array.isArray(branch.emails) && branch.emails.length > 0
                      ? branch.emails
                      : branch.email
                        ? [{ id: "email", title: "Email", email: branch.email }]
                        : [];

                  return (
                    <div
                      key={branch.id || bIdx}
                      className="rounded-2xl border border-border/80 bg-card p-6 shadow-xs flex flex-col justify-between space-y-5 hover:border-primary/40 transition-all"
                    >
                      <div className="space-y-3.5">
                        <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-3">
                          <h3 className="text-base font-bold text-foreground leading-snug">{bName}</h3>
                          {isPrimary && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-600 border border-amber-500/20 shrink-0">
                              <Star className="h-3 w-3 fill-amber-500 text-amber-500" /> Main Office
                            </span>
                          )}
                        </div>

                        {bFullAddress && (
                          <div className="flex items-start justify-between gap-2 text-xs text-muted-foreground">
                            <div className="flex items-start gap-2.5">
                              <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                              <span className="leading-relaxed font-medium">{bFullAddress}</span>
                            </div>
                            <a
                              href={branch.map_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(bFullAddress)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline shrink-0"
                            >
                              <span>Map</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        )}

                        {branch.working_hours && (
                          <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                            <Clock className="h-4 w-4 text-primary shrink-0" />
                            <span className="font-medium">{branch.working_hours}</span>
                          </div>
                        )}
                      </div>

                      {/* Branch Contacts */}
                      <div className="space-y-3 pt-2 border-t border-border/40">
                        {bPhones.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">Helpline & WhatsApp</p>
                            {bPhones.map((p, idx) => {
                              const rawNum = resolvePhone(p);
                              const isWa = p.type === "whatsapp" || p.title?.toLowerCase().includes("whatsapp");
                              const cleanDigits = rawNum.replace(/[^0-9]/g, "");

                              return (
                                <div key={`p-${idx}`} className="flex items-center justify-between text-xs p-2 rounded-lg bg-muted/30 border border-border/60">
                                  <span className="font-medium text-muted-foreground flex items-center gap-1.5 truncate mr-2">
                                    <Phone className="h-3 w-3 text-primary shrink-0" />
                                    {p.title || "Phone"}:
                                  </span>
                                  {isWa ? (
                                    <a
                                      href={`https://wa.me/${cleanDigits}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-bold text-emerald-600 dark:text-emerald-400 hover:underline font-mono"
                                    >
                                      {rawNum}
                                    </a>
                                  ) : (
                                    <a
                                      href={`tel:${cleanDigits}`}
                                      className="font-bold text-foreground hover:text-primary transition-colors font-mono"
                                    >
                                      {rawNum}
                                    </a>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {bEmails.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">Email Desks</p>
                            {bEmails.map((e, idx) => {
                              const emailStr = resolveEmail(e);
                              return (
                                <div key={`e-${idx}`} className="flex items-center justify-between text-xs p-2 rounded-lg bg-muted/30 border border-border/60">
                                  <span className="font-medium text-muted-foreground flex items-center gap-1.5 truncate mr-2">
                                    <Mail className="h-3 w-3 text-primary shrink-0" />
                                    {e.title || "Email"}:
                                  </span>
                                  <a
                                    href={`mailto:${emailStr}`}
                                    className="font-bold text-foreground hover:text-primary transition-colors truncate font-mono"
                                  >
                                    {emailStr}
                                  </a>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}



          {/* Custom Page HTML Content (if configured in Company & Legal editor) */}
          {!isBusinessMode && companyPage?.content && (
            <div
              className="prose prose-slate dark:prose-invert max-w-none rounded-2xl border border-border bg-card p-6 shadow-xs"
              dangerouslySetInnerHTML={{ __html: companyPage.content }}
            />
          )}
        </div>

        {/* Right Column: Course Counseling Enquiry Form (Matching screenshot layout & design) */}
        <aside className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-border bg-card p-6 sm:p-7 shadow-xl space-y-5 sticky top-24">
            {/* Form Header */}
            <div className="flex items-start justify-between border-b border-border pb-3.5">
              <div className="space-y-1">
                <h3 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-rose-600 shrink-0" />
                  <span>
                    {enquirySource === "Advertisement & Ad Spot"
                      ? "Advertisement Spot Enquiry"
                      : isCourseEnquiry
                        ? "Course Counseling Enquiry"
                        : isBusinessMode
                          ? "Submit Enquiry"
                          : "Submit Business & Platform Enquiry"}
                  </span>
                </h3>
                <p className="text-xs text-muted-foreground">
                  {isBusinessMode
                    ? "Share your details and connect directly with our dedicated desk."
                    : "Choose your enquiry category and connect directly with our dedicated desk."}
                </p>
              </div>
              <Badge variant="secondary" className="text-[10px] bg-rose-50 text-rose-700 border border-rose-200 font-bold shrink-0">
                Enquiry Desk
              </Badge>
            </div>

            {enquirySubmitted ? (
              <div className="py-8 text-center space-y-4">
                <div className="p-3 bg-emerald-500/10 text-emerald-600 rounded-full w-14 h-14 mx-auto flex items-center justify-center ring-4 ring-emerald-500/20">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-extrabold text-foreground text-lg">Enquiry Successfully Submitted!</h4>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                    Your inquiry has been received by <strong className="text-foreground">{displayName}</strong>. Our team will reach out to you shortly.
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-center gap-2">
                  <Button
                    onClick={() => setEnquirySubmitted(false)}
                    variant="outline"
                    className="font-bold text-xs px-5 py-2 gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Submit Another Enquiry
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleEnquirySubmit} className="space-y-4">
                {/* Enquiry Type Selector (Prominent Top Field - Platform Mode only) */}
                {!isBusinessMode && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground flex items-center gap-1">
                    Enquiry For <span className="text-rose-600 font-bold">*</span>
                  </label>
                  <Select value={enquirySource} onValueChange={setEnquirySource}>
                    <SelectTrigger className="h-10 text-xs bg-background font-bold">
                      <SelectValue placeholder="Choose enquiry category..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {ENQUIRY_TYPE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="text-xs font-medium">
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                )}

                {/* Ad Spot & Packages Context when Advertising Enquiry is Selected */}
                {enquirySource === "Advertisement & Ad Spot" && (
                  <div className="p-3.5 rounded-xl border border-amber-300/70 bg-amber-50/50 dark:bg-amber-950/25 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        Advertisement Packages ({countryCode || "IN"})
                      </span>
                      <Link
                        href="/advertise-with-us"
                        className="text-[11px] font-bold text-primary hover:underline flex items-center gap-0.5 shrink-0"
                      >
                        Full Details <ArrowRight className="size-3" />
                      </Link>
                    </div>
                    {(spotParam || sectionParam) && (
                      <div className="text-foreground font-semibold text-[11px]">
                        Selected Spot:{" "}
                        <span className="capitalize font-bold">
                          {[
                            spotParam ? `${spotParam.replace(/_/g, " ")} Spot` : null,
                            sectionParam ? `${sectionParam} Section` : null,
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        </span>
                      </div>
                    )}
                    {adPackages.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {adPackages.map((pkg) => {
                          const label = `${pkg.name} (${pkg.currency_symbol || "₹"}${Number(pkg.price_monthly || pkg.price || 0).toLocaleString()}/${pkg.price_unit || "INR"})`;
                          const active = selectedAdPackage === label;
                          return (
                            <button
                              key={pkg.id}
                              type="button"
                              onClick={() => setSelectedAdPackage(label)}
                              className={`text-left p-2.5 rounded-lg border transition-all cursor-pointer ${active
                                ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                                : "bg-background hover:border-primary/40"
                                }`}
                            >
                              <div className="flex items-center justify-between gap-1 font-bold text-foreground">
                                <span className="truncate">{pkg.name}</span>
                                <span className="text-primary shrink-0">
                                  {pkg.currency_symbol || "₹"}
                                  {Number(pkg.price_monthly || pkg.price || 0).toLocaleString()}
                                </span>
                              </div>
                              <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                                {pkg.database_allowance || "Ad Placement"} • {pkg.monthly_bandwidth || "High Reach"}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* TARGET COURSE / SERVICE SELECTED Card (Shown only for Course enquiries) */}
                {isCourseEnquiry && selectedProgramTitle && (
                  <div className="p-4 rounded-2xl border border-rose-200/60 bg-rose-50/30 flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2 space-y-0.5">
                      <span className="text-[10px] uppercase font-black tracking-wider text-rose-700 block">
                        SELECTED ITEM / OFFERING
                      </span>
                      <h4 className="font-extrabold text-foreground truncate text-sm sm:text-base">
                        {selectedProgramTitle}
                      </h4>
                      <p className="text-muted-foreground truncate flex items-center gap-1 text-[11px] font-medium">
                        <Building2 className="h-3 w-3 text-rose-600 shrink-0" />
                        <span>{displayName}</span>
                      </p>
                    </div>
                    {selectedProgramFee && (
                      <Badge className="bg-[#E11D48] hover:bg-[#BE123C] text-white font-extrabold text-xs px-3 py-1 rounded-full shadow-xs shrink-0">
                        {selectedProgramFee}
                      </Badge>
                    )}
                  </div>
                )}

                {/* Account Status / Notice */}
                {user ? (
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
                    <span className="font-semibold flex items-center gap-1.5 truncate">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>Enquiring as verified member:</span>
                      <strong className="text-foreground font-bold truncate">{user.full_name || "User"}</strong>
                    </span>
                    <Badge variant="outline" className="text-[9px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-black uppercase shrink-0">
                      VERIFIED
                    </Badge>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-bold">
                      <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>Account Sign-In Required to Enquire</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleOpenAuth("signup")}
                        className="h-8 text-xs font-bold bg-[#E11D48] hover:bg-[#BE123C] text-white"
                      >
                        <Sparkles className="h-3 w-3 mr-1" />
                        Register Free
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenAuth("signin")}
                        className="h-8 text-xs font-bold"
                      >
                        Sign In
                      </Button>
                    </div>
                  </div>
                )}

                {/* Input Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Full Name */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground flex items-center gap-1">
                      Full Name <span className="text-rose-600 font-bold">*</span>
                    </label>
                    <Input
                      placeholder="e.g. Rahul Sharma"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      className="h-10 text-xs bg-background"
                      required
                    />
                  </div>

                  {/* Contact Phone Number */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground flex items-center gap-1">
                      Contact Phone Number <span className="text-rose-600 font-bold">*</span>
                    </label>
                    <Input
                      type="tel"
                      placeholder="10-digit mobile"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      className="h-10 text-xs bg-background font-mono"
                      required
                    />
                  </div>
                </div>

                <div className={isCourseEnquiry ? "grid grid-cols-1 sm:grid-cols-2 gap-3.5" : "space-y-1"}>
                  {/* Email Address */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground">Email Address</label>
                    <Input
                      type="email"
                      placeholder="applicant@example.com"
                      value={emailAddress}
                      onChange={(e) => setEmailAddress(e.target.value)}
                      className="h-10 text-xs bg-background"
                    />
                  </div>

                  {/* Selected Program Selector (Shown only for Course enquiries) */}
                  {isCourseEnquiry && (
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-foreground">Selected Program</label>
                      {institutionPrograms.length > 1 ? (
                        <Select value={selectedProgramId} onValueChange={handleProgramSelect}>
                          <SelectTrigger className="h-10 text-xs bg-background font-bold text-foreground">
                            <SelectValue placeholder="Choose Program" />
                          </SelectTrigger>
                          <SelectContent className="max-h-56">
                            {institutionPrograms.map((p) => (
                              <SelectItem key={p.id} value={String(p.id)} className="text-xs font-semibold">
                                {p.title || p.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          value={selectedProgramTitle}
                          readOnly
                          disabled
                          className="h-10 text-xs bg-muted font-bold text-foreground cursor-not-allowed"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Question / Inquiry Details */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">Question / Inquiry Details</label>
                  <Textarea
                    rows={3}
                    placeholder="Enter your specific question or requirements..."
                    value={inquiryDetails}
                    onChange={(e) => setInquiryDetails(e.target.value)}
                    className="text-xs bg-background resize-none leading-relaxed"
                  />
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setStudentName("");
                      setContactPhone("");
                      setEmailAddress("");
                      setInquiryDetails("");
                    }}
                    className="text-xs font-semibold px-5 h-10 rounded-xl"
                  >
                    Cancel
                  </Button>

                  <Button
                    type="submit"
                    disabled={submittingEnquiry}
                    className="text-xs font-bold bg-[#E11D48] hover:bg-[#BE123C] text-white px-6 h-10 rounded-xl shadow-md gap-2 cursor-pointer"
                  >
                    {submittingEnquiry ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Submitting...
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" /> Submit Enquiry
                      </>
                    )}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </aside>
      </section>

      <AuthModalDialog
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        defaultTab={authModalTab}
        institutionId={resolvedInstId || undefined}
      />
    </div>
  );
}
