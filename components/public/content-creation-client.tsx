"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import type { SerializedEditorState } from "lexical";
import {
  FileText,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Upload,
  Loader2,
  ShieldCheck,
  BookOpen,
  CreditCard,
  Clock,
  ExternalLink,
  AlertCircle,
  Plus,
  X,
  UserCheck,
  Building2,
  HelpCircle,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { AuthModalDialog } from "@/components/auth/auth-modal-dialog";
import { useAuthStore } from "@/store";

export type PromotionPackagePublic = {
  id: number;
  name: string;
  slug: string;
  price: string | number;
  currency: string;
  duration_days: number;
  placement_type: string;
  featured_visibility: boolean;
  description?: string | null;
  features?: string[];
};

export type BlogCategoryPublic = {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
};

interface ContentCreationClientProps {
  initialCms: {
    title?: string;
    subtitle?: string;
    content?: string;
    metadata?: Record<string, any>;
  } | null;
  initialPackages: PromotionPackagePublic[];
  initialCategories: BlogCategoryPublic[];
  paymentMethods: any[];
  platformUpi: { upi_id?: string | null; qr_image_url?: string | null } | null;
  gatewayConfigured: boolean;
}

const DEFAULT_FREE_BENEFITS = [
  "Submit original articles.",
  "Share knowledge and industry expertise.",
  "Build your author profile.",
  "Get considered for publication on the 143GB blog.",
  "Editorial approval required.",
];

const DEFAULT_PAID_BENEFITS = [
  "Promote your business, brand or services.",
  "Publish sponsored articles.",
  "Feature products and services.",
  "Promote company announcements.",
  "Increase brand visibility.",
  "Get promotional placement according to the selected package.",
];

const DEFAULT_GUIDELINES = [
  "Articles must be original.",
  "No plagiarism or copied content.",
  "No spam or keyword stuffing.",
  "No misleading information.",
  "No prohibited or illegal content.",
  "No unauthorised copyrighted images.",
  "Promotional articles must use the paid promotion option.",
  "All articles are subject to editorial approval.",
  "143GB can edit, reject, deactivate or remove content that violates its policies.",
];

export function ContentCreationClient({
  initialCms,
  initialPackages,
  initialCategories,
  paymentMethods,
  platformUpi,
  gatewayConfigured,
}: ContentCreationClientProps) {
  const { user, accessToken, isAuthenticated } = useAuthStore();
  const [authDialogOpen, setAuthDialogOpen] = useState(false);

  const meta = initialCms?.metadata || {};
  const pageHeading = initialCms?.title || "Content Creation & Article Publishing";
  const pageDescription =
    initialCms?.subtitle ||
    "Share your expertise, publish valuable articles and reach a wider audience through 143GB. Submit original content for editorial review or choose paid promotional opportunities to increase your brand visibility.";
  const freeTitle = meta.free_title || "Submit an Article – Free";
  const freeCtaLabel = meta.free_cta_label || "Submit Your Article";
  const freeBenefits: string[] =
    Array.isArray(meta.free_benefits) && meta.free_benefits.length > 0
      ? meta.free_benefits
      : DEFAULT_FREE_BENEFITS;

  const paidTitle = meta.paid_title || "Paid Article Promotion";
  const paidCtaLabel = meta.paid_cta_label || "Explore Paid Promotion";
  const paidBenefits: string[] =
    Array.isArray(meta.paid_benefits) && meta.paid_benefits.length > 0
      ? meta.paid_benefits
      : DEFAULT_PAID_BENEFITS;

  const guidelines: string[] =
    Array.isArray(meta.guidelines) && meta.guidelines.length > 0
      ? meta.guidelines
      : DEFAULT_GUIDELINES;
  const faqs: Array<{ question: string; answer: string }> = Array.isArray(meta.faqs) ? meta.faqs : [];

  const parentCategories = initialCategories.filter((c) => !c.parent_id);

  // View Tab: submit form vs my submissions
  const [activeTab, setActiveTab] = useState<"overview" | "submit" | "my-articles">("overview");

  // Form States
  const [authorName, setAuthorName] = useState("");
  const [userRoleLabel, setUserRoleLabel] = useState("Member");
  const [companyName, setCompanyName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [authorBio, setAuthorBio] = useState("");

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(parentCategories[0]?.name || "Technology & Innovation");
  const [subCategory, setSubCategory] = useState("");
  const [summary, setSummary] = useState("");
  const [editorState, setEditorState] = useState<SerializedEditorState | undefined>(undefined);
  const [fallbackContentHtml, setFallbackContentHtml] = useState("");
  const [usePlainHtmlFallback, setUsePlainHtmlFallback] = useState(false);

  const [coverImage, setCoverImage] = useState("");
  const [additionalImages, setAdditionalImages] = useState<string[]>([]);
  const [tags, setTags] = useState("");
  const [referencesText, setReferencesText] = useState("");

  const [submissionType, setSubmissionType] = useState<"free" | "paid">("free");
  const [selectedPackageId, setSelectedPackageId] = useState<string>(
    initialPackages[0] ? String(initialPackages[0].id) : ""
  );

  // Declarations
  const [declOriginal, setDeclOriginal] = useState(false);
  const [declImages, setDeclImages] = useState(false);
  const [declGuidelines, setDeclGuidelines] = useState(false);
  const [declEditorial, setDeclEditorial] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingExtra, setUploadingExtra] = useState(false);
  const [uploadingProof, setUploadingProof] = useState(false);

  const coverRef = useRef<HTMLInputElement>(null);
  const extraRef = useRef<HTMLInputElement>(null);
  const proofRef = useRef<HTMLInputElement>(null);
  const formSectionRef = useRef<HTMLDivElement>(null);
  const packagesSectionRef = useRef<HTMLDivElement>(null);

  // Contributor Submissions & Pending Payment Flow
  const [mySubmissions, setMySubmissions] = useState<any[]>([]);
  const [loadingMine, setLoadingMine] = useState(false);
  const [pendingPayArticle, setPendingPayArticle] = useState<any | null>(null);
  const [payRefNumber, setPayRefNumber] = useState("");
  const [payProofUrl, setPayProofUrl] = useState("");
  const [payMethod, setPayMethod] = useState("upi_bank_transfer");
  const [payNotes, setPayNotes] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);

  useEffect(() => {
    if (user) {
      if (!authorName && user.full_name) setAuthorName(user.full_name);
      const role =
        user.memberships?.[0]?.role_name ||
        user.primary_role ||
        user.role_codes?.[0] ||
        "Member";
      setUserRoleLabel(
        String(role)
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase())
      );
    }
  }, [user]);

  const fetchMySubmissions = useCallback(async () => {
    if (!accessToken) return;
    setLoadingMine(true);
    try {
      const res = await fetch("/api/articles/submissions", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const json = await res.json();
        setMySubmissions(json.data || []);
        if (json.authorDefaults?.role) setUserRoleLabel(json.authorDefaults.role);
      }
    } catch {
      // ignore
    } finally {
      setLoadingMine(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (isAuthenticated && accessToken) {
      void fetchMySubmissions();
    }
  }, [isAuthenticated, accessToken, fetchMySubmissions]);

  const subCategoryOptions = initialCategories.filter((c) => {
    const p = parentCategories.find((par) => par.name === category);
    return p && Number(c.parent_id) === Number(p.id);
  });

  const jumpToSubmit = (mode: "free" | "paid", pkgId?: number) => {
    setSubmissionType(mode);
    if (pkgId) setSelectedPackageId(String(pkgId));
    setActiveTab("submit");
    setTimeout(() => {
      formSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const handleImageUpload = async (file: File, target: "cover" | "extra" | "proof") => {
    if (!accessToken) {
      setAuthDialogOpen(true);
      return;
    }
    const setBusy =
      target === "cover"
        ? setUploadingCover
        : target === "extra"
        ? setUploadingExtra
        : setUploadingProof;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/articles/upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Image upload failed");
      if (target === "cover") setCoverImage(json.url);
      else if (target === "extra") setAdditionalImages((prev) => [...prev.slice(0, 7), json.url]);
      else setPayProofUrl(json.url);
      toast.success("Image uploaded successfully");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated || !accessToken) {
      setAuthDialogOpen(true);
      return;
    }
    if (!title.trim() || !summary.trim() || !coverImage.trim()) {
      toast.error("Please fill in Title, Short Description, and Featured Image.");
      return;
    }
    if (!declOriginal || !declImages || !declGuidelines || !declEditorial) {
      toast.error("Please accept all four declarations before submitting.");
      return;
    }
    if (submissionType === "paid" && !selectedPackageId) {
      toast.error("Please select an active Paid Promotion package.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/articles/submissions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          author_name: authorName.trim(),
          company_name: companyName.trim(),
          website_url: websiteUrl.trim(),
          author_bio: authorBio.trim(),
          title: title.trim(),
          category,
          sub_category: subCategory.trim() || null,
          summary: summary.trim(),
          content: usePlainHtmlFallback ? {} : editorState || {},
          content_html: usePlainHtmlFallback ? fallbackContentHtml : "",
          cover_image: coverImage.trim(),
          additional_images: additionalImages,
          tags: tags.trim(),
          references_text: referencesText.trim(),
          submission_type: submissionType,
          promotion_package_id: submissionType === "paid" ? Number(selectedPackageId) : null,
          declaration_original: declOriginal,
          declaration_images: declImages,
          declaration_guidelines: declGuidelines,
          declaration_editorial: declEditorial,
          declaration_accepted: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Article submission failed");

      toast.success(
        submissionType === "paid"
          ? "Article submitted! Complete your promotion payment step below."
          : "Article submitted successfully for Platform Admin editorial review!"
      );

      // Reset form fields cleanly
      setTitle("");
      setSummary("");
      setFallbackContentHtml("");
      setEditorState(undefined);
      setCoverImage("");
      setAdditionalImages([]);
      setTags("");
      setReferencesText("");
      setDeclOriginal(false);
      setDeclImages(false);
      setDeclGuidelines(false);
      setDeclEditorial(false);

      await fetchMySubmissions();
      if (submissionType === "paid") {
        setPendingPayArticle({
          ...json.data,
          promotion_package_name: json.package?.name,
          payment_amount: json.package?.price,
          payment_currency: json.package?.currency,
          gateway_order_id: json.payment?.gateway_order_id,
        });
      }
      setActiveTab("my-articles");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to submit article");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePaymentProof = async () => {
    if (!pendingPayArticle || !accessToken) return;
    if (!payRefNumber.trim() && !payProofUrl.trim()) {
      toast.error("Please enter a UTR / Transaction Reference or upload a payment receipt image.");
      return;
    }
    setSavingPayment(true);
    try {
      const res = await fetch("/api/payments/article-promotion", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          article_id: pendingPayArticle.id,
          payment_method: payMethod,
          reference_number: payRefNumber.trim(),
          proof_url: payProofUrl.trim() || undefined,
          notes: payNotes.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to record payment reference");
      toast.success(json.message || "Payment reference saved as Pending Verification.");
      setPendingPayArticle(null);
      setPayRefNumber("");
      setPayProofUrl("");
      setPayNotes("");
      await fetchMySubmissions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save payment details");
    } finally {
      setSavingPayment(false);
    }
  };

  const handleGatewayOrderInit = async (articleId: number) => {
    if (!accessToken) return;
    setSavingPayment(true);
    try {
      const res = await fetch("/api/payments/article-promotion", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          article_id: articleId,
          action: "create_gateway_order",
          payment_method: "razorpay",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not initialize gateway order");
      toast.info(json.message);
      await fetchMySubmissions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gateway initialization failed");
    } finally {
      setSavingPayment(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50/70">
      {/* Hero Banner */}
      <section className="bg-gradient-to-r from-[#061323] via-[#0d2646] to-[#061323] text-white py-12 sm:py-16 px-4 sm:px-6 lg:px-8 border-b">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-bold">
            <Sparkles className="size-3.5" />
            <span>143GB Write for Us &amp; Sponsored Content</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-4">
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-tight">
                {pageHeading}
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-3xl">
                {pageDescription}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  size="lg"
                  onClick={() => jumpToSubmit("free")}
                  className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm rounded-xl cursor-pointer"
                >
                  {freeCtaLabel} <ArrowRight className="size-4 ml-1.5" />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() =>
                    packagesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                  className="bg-white/10 hover:bg-white/20 text-white border-white/25 font-bold text-xs sm:text-sm rounded-xl cursor-pointer"
                >
                  {paidCtaLabel}
                </Button>
                {isAuthenticated && (
                  <Button
                    size="lg"
                    variant="ghost"
                    onClick={() => {
                      setActiveTab("my-articles");
                      formSectionRef.current?.scrollIntoView({ behavior: "smooth" });
                    }}
                    className="text-amber-200 hover:text-white hover:bg-white/10 font-bold text-xs sm:text-sm rounded-xl cursor-pointer"
                  >
                    My Submissions ({mySubmissions.length})
                  </Button>
                )}
              </div>
            </div>

            {meta.hero_image_url && (
              <div className="lg:col-span-4">
                <img
                  src={meta.hero_image_url}
                  alt="143GB Content Creation"
                  className="w-full rounded-2xl border border-white/15 shadow-lg object-cover max-h-60"
                />
              </div>
            )}
          </div>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
        {/* Two Main Options: A. Free Submission vs B. Paid Promotion */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="p-6 sm:p-7 border-border/80 flex flex-col justify-between gap-6 shadow-xs">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-500/30 text-xs font-black">
                  Option A • Editorial
                </Badge>
                <BookOpen className="size-5 text-emerald-600" />
              </div>
              <h2 className="text-xl font-black text-foreground">{freeTitle}</h2>
              <ul className="space-y-2.5 text-sm text-foreground/85">
                {freeBenefits.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <CheckCircle2 className="size-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Button
              size="lg"
              onClick={() => jumpToSubmit("free")}
              className="w-full font-bold text-xs sm:text-sm rounded-xl cursor-pointer"
            >
              {freeCtaLabel} <ArrowRight className="size-4 ml-1.5" />
            </Button>
          </Card>

          <Card className="p-6 sm:p-7 border-amber-400/50 bg-gradient-to-br from-amber-50/40 via-white to-white flex flex-col justify-between gap-6 shadow-sm">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <Badge className="bg-amber-500 text-slate-950 text-xs font-black">
                  Option B • Sponsored Promotion
                </Badge>
                <Sparkles className="size-5 text-amber-600" />
              </div>
              <h2 className="text-xl font-black text-foreground">{paidTitle}</h2>
              <ul className="space-y-2.5 text-sm text-foreground/85">
                {paidBenefits.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <CheckCircle2 className="size-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-muted-foreground border-t pt-2">
                Note: All sponsored articles undergo editorial review by Platform Admin before activation. Promotional packages do not guarantee traffic, search rankings, or backlinks.
              </p>
            </div>
            <Button
              size="lg"
              variant="outline"
              onClick={() =>
                packagesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="w-full font-bold text-xs sm:text-sm rounded-xl border-amber-500/60 hover:bg-amber-50 cursor-pointer"
            >
              {paidCtaLabel} <ArrowRight className="size-4 ml-1.5" />
            </Button>
          </Card>
        </section>

        {/* Promotional Packages Showcase */}
        <section ref={packagesSectionRef} className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black tracking-tight text-foreground">
                Sponsored Article Promotion Packages
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                Packages and placement options configured by 143GB Platform Admin. Choose a package when submitting a promotional article.
              </p>
            </div>
            {initialCms?.content && (
              <Link href="/blogs" className="text-xs font-bold text-primary hover:underline">
                View Published 143GB Blog →
              </Link>
            )}
          </div>

          {initialPackages.length === 0 ? (
            <Card className="p-6 border-dashed text-center space-y-2">
              <p className="text-sm font-bold text-foreground">
                No Active Promotion Packages Configured Right Now
              </p>
              <p className="text-xs text-muted-foreground max-w-lg mx-auto">
                Platform Admin configures Paid Article Promotion packages and pricing in the Blog Admin Studio. Free editorial submissions remain available below!
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {initialPackages.map((pkg) => (
                <Card key={pkg.id} className="p-6 flex flex-col justify-between gap-5 border-border/80 hover:border-primary/40 transition-colors">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-black text-lg text-foreground">{pkg.name}</h3>
                      {pkg.featured_visibility && (
                        <Badge className="bg-amber-500/15 text-amber-700 border-amber-400/40 text-[10px] font-bold shrink-0">
                          Featured
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-primary">
                        {pkg.currency} {Number(pkg.price || 0).toLocaleString()}
                      </span>
                      <span className="text-xs text-muted-foreground">/ {pkg.duration_days} days</span>
                    </div>
                    <p className="text-xs font-semibold text-foreground/80">
                      Placement: {pkg.placement_type}
                    </p>
                    {pkg.description && (
                      <p className="text-xs text-muted-foreground leading-relaxed">{pkg.description}</p>
                    )}
                    {Array.isArray(pkg.features) && pkg.features.length > 0 && (
                      <ul className="space-y-1.5 pt-1">
                        {pkg.features.map((f, idx) => (
                          <li key={idx} className="text-xs flex items-start gap-2">
                            <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <Button
                    onClick={() => jumpToSubmit("paid", pkg.id)}
                    className="w-full font-bold text-xs rounded-xl cursor-pointer"
                  >
                    Select {pkg.name} <ArrowRight className="size-3.5 ml-1" />
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* Submission Studio + Contributor Dashboard */}
        <section ref={formSectionRef} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={activeTab === "submit" || activeTab === "overview" ? "default" : "outline"}
                size="sm"
                onClick={() => setActiveTab("submit")}
                className="text-xs font-bold rounded-xl cursor-pointer"
              >
                <FileText className="size-3.5 mr-1.5" />
                Submit New Article
              </Button>
              <Button
                type="button"
                variant={activeTab === "my-articles" ? "default" : "outline"}
                size="sm"
                onClick={() => setActiveTab("my-articles")}
                className="text-xs font-bold rounded-xl cursor-pointer"
              >
                <UserCheck className="size-3.5 mr-1.5" />
                My Submitted Articles ({mySubmissions.length})
              </Button>
            </div>
            {user && (
              <Badge variant="outline" className="text-xs font-semibold">
                Signed in as {user.full_name} • {userRoleLabel}
              </Badge>
            )}
          </div>

          {!isAuthenticated ? (
            <Card className="p-8 sm:p-10 text-center space-y-4">
              <div className="mx-auto size-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <Lock className="size-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-lg font-black text-foreground">
                  Sign in with Your 143GB Account to Submit
                </h3>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  All existing platform roles (Business Owners, Clients, Partners, Employees, Professionals, Admins, and Members) can submit articles using their existing account.
                </p>
              </div>
              <Button
                size="lg"
                onClick={() => setAuthDialogOpen(true)}
                className="font-bold text-xs sm:text-sm rounded-xl cursor-pointer"
              >
                Sign In / Continue to Submit
              </Button>
            </Card>
          ) : activeTab === "my-articles" ? (
            <div className="space-y-4">
              {pendingPayArticle && (
                <Card className="p-5 sm:p-6 border-amber-400 bg-amber-50/40 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Badge className="bg-amber-500 text-slate-950 text-[10px] font-black mb-1">
                        Paid Promotion Checkout
                      </Badge>
                      <h3 className="text-base font-black text-foreground">
                        Complete Payment for &ldquo;{pendingPayArticle.title}&rdquo;
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Package: <strong>{pendingPayArticle.promotion_package_name || "Selected Package"}</strong> • Amount:{" "}
                        <strong>
                          {pendingPayArticle.payment_currency || "INR"}{" "}
                          {Number(pendingPayArticle.payment_amount || 0).toLocaleString()}
                        </strong>{" "}
                        • Order Ref: <span className="font-mono">{pendingPayArticle.gateway_order_id}</span>
                      </p>
                    </div>
                    <Button size="icon" variant="ghost" onClick={() => setPendingPayArticle(null)}>
                      <X className="size-4" />
                    </Button>
                  </div>

                  {/* Configured Payment Options */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-white border space-y-2 text-xs">
                      <p className="font-bold text-foreground flex items-center gap-1.5">
                        <CreditCard className="size-4 text-primary" /> Platform Payment Instructions
                      </p>
                      {gatewayConfigured && (
                        <div className="space-y-2 pb-2 border-b">
                          <p className="text-muted-foreground">Online Razorpay payment gateway is configured.</p>
                          <Button
                            size="sm"
                            disabled={savingPayment}
                            onClick={() => void handleGatewayOrderInit(pendingPayArticle.id)}
                            className="text-xs font-bold"
                          >
                            Initialize Online Payment Order
                          </Button>
                        </div>
                      )}
                      {platformUpi?.upi_id && (
                        <p>
                          <strong>Official UPI ID:</strong> <span className="font-mono">{platformUpi.upi_id}</span>
                        </p>
                      )}
                      {platformUpi?.qr_image_url && (
                        <img src={platformUpi.qr_image_url} alt="Payment QR" className="h-32 w-32 object-contain border rounded-lg" />
                      )}
                      {paymentMethods.map((pm) => (
                        <div key={pm.id} className="border-t pt-2 space-y-0.5">
                          <p className="font-bold">{pm.display_name || pm.name}</p>
                          {pm.upi_id && <p>UPI: {pm.upi_id}</p>}
                          {pm.bank_name && (
                            <p>
                              Bank: {pm.bank_name} • A/C: {pm.account_number} • IFSC: {pm.ifsc_code}
                            </p>
                          )}
                          {pm.instructions && <p className="text-muted-foreground">{pm.instructions}</p>}
                        </div>
                      ))}
                      {!gatewayConfigured && !platformUpi?.upi_id && paymentMethods.length === 0 && (
                        <p className="text-muted-foreground">
                          Submit your payment transaction reference / proof below. Payment remains Pending until verified by Platform Admin.
                        </p>
                      )}
                    </div>

                    <div className="p-4 rounded-xl bg-white border space-y-3 text-xs">
                      <p className="font-bold text-foreground">Submit Payment Reference / Proof</p>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Payment Method</Label>
                        <Select value={payMethod} onValueChange={setPayMethod}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="upi_bank_transfer">UPI / Bank Transfer</SelectItem>
                            <SelectItem value="online_gateway">Online Gateway</SelectItem>
                            <SelectItem value="card_netbanking">Card / NetBanking</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">UTR / Transaction Reference Number *</Label>
                        <Input
                          value={payRefNumber}
                          onChange={(e) => setPayRefNumber(e.target.value)}
                          placeholder="e.g. UTR1234567890"
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Payment Receipt Screenshot (Optional)</Label>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={uploadingProof}
                            onClick={() => proofRef.current?.click()}
                            className="h-8 text-xs"
                          >
                            {uploadingProof ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Upload className="size-3.5 mr-1" />}
                            Upload Receipt
                          </Button>
                          {payProofUrl && (
                            <span className="text-emerald-700 font-semibold truncate max-w-[180px]">Uploaded ✓</span>
                          )}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Notes (Optional)</Label>
                        <Input
                          value={payNotes}
                          onChange={(e) => setPayNotes(e.target.value)}
                          placeholder="Any payment note for admin review..."
                          className="h-8 text-xs"
                        />
                      </div>
                      <Button
                        type="button"
                        disabled={savingPayment}
                        onClick={() => void handleSavePaymentProof()}
                        className="w-full h-9 text-xs font-bold"
                      >
                        {savingPayment && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
                        Submit Payment Reference for Verification
                      </Button>
                    </div>
                  </div>
                </Card>
              )}

              {loadingMine ? (
                <Card className="p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Loading your submissions...
                </Card>
              ) : mySubmissions.length === 0 ? (
                <Card className="p-8 text-center space-y-2">
                  <p className="text-sm font-bold">You haven&apos;t submitted any articles yet.</p>
                  <Button size="sm" onClick={() => setActiveTab("submit")} className="text-xs mt-1">
                    Write Your First Article
                  </Button>
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {mySubmissions.map((art) => (
                    <Card key={art.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        {art.cover_image && (
                          <img
                            src={art.cover_image}
                            alt={art.title}
                            className="h-14 w-20 rounded-lg object-cover border shrink-0"
                          />
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px] font-bold">
                              {art.submission_type === "paid" ? "Paid Promotion" : "Free"}
                            </Badge>
                            <Badge
                              className={`text-[10px] font-bold ${
                                art.article_status === "active"
                                  ? "bg-emerald-500/15 text-emerald-700"
                                  : art.article_status === "approved"
                                  ? "bg-sky-500/15 text-sky-700"
                                  : art.article_status === "rejected"
                                  ? "bg-rose-500/15 text-rose-700"
                                  : "bg-amber-500/15 text-amber-700"
                              }`}
                            >
                              {String(art.article_status || art.status).replace(/_/g, " ").toUpperCase()}
                            </Badge>
                            <Badge variant="outline" className="text-[10px] font-semibold">
                              Payment: {String(art.payment_status || "not_required").replace(/_/g, " ").toUpperCase()}
                            </Badge>
                            {art.submission_type === "paid" && (
                              <Badge variant="outline" className="text-[10px] font-semibold">
                                Promo: {String(art.promotion_status || "pending_activation").replace(/_/g, " ").toUpperCase()}
                              </Badge>
                            )}
                          </div>
                          <h4 className="font-bold text-sm text-foreground truncate">{art.title}</h4>
                          <p className="text-[11px] text-muted-foreground">
                            {art.category} • Submitted {new Date(art.created_at).toLocaleDateString("en-IN")}
                            {art.promotion_package_name ? ` • ${art.promotion_package_name}` : ""}
                          </p>
                          {art.rejected_reason && (
                            <p className="text-[11px] text-rose-700 bg-rose-50 px-2 py-1 rounded border border-rose-200 mt-1">
                              Rejection Note: {art.rejected_reason}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {art.submission_type === "paid" && art.payment_status === "pending" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setPendingPayArticle(art)}
                            className="text-xs font-bold border-amber-400 text-amber-800 hover:bg-amber-50"
                          >
                            Complete / Update Payment
                          </Button>
                        )}
                        {art.article_status === "active" && (
                          <Button asChild size="sm" variant="outline" className="text-xs font-bold">
                            <Link href={`/blogs/${art.slug || art.id}`} target="_blank">
                              View Live <ExternalLink className="size-3 ml-1" />
                            </Link>
                          </Button>
                        )}
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmitArticle} className="space-y-6">
              {/* 1. Author Information */}
              <Card className="p-6 space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <h3 className="text-base font-black text-foreground flex items-center gap-2">
                    <Building2 className="size-4 text-primary" /> Author Information
                  </h3>
                  <Badge variant="secondary" className="text-xs font-bold">
                    Role Captured: {userRoleLabel}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Author Name *</Label>
                    <Input
                      value={authorName}
                      onChange={(e) => setAuthorName(e.target.value)}
                      placeholder="Your full name"
                      required
                      className="text-xs h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">User Role (Auto-captured)</Label>
                    <Input value={userRoleLabel} disabled className="text-xs h-9 bg-muted font-semibold" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Company / Business Name (Optional)</Label>
                    <Input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Acme Tech Pvt Ltd"
                      className="text-xs h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Website URL (Optional)</Label>
                    <Input
                      value={websiteUrl}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                      placeholder="https://yourcompany.com"
                      className="text-xs h-9"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs font-bold">Author Bio (Optional)</Label>
                    <Input
                      value={authorBio}
                      onChange={(e) => setAuthorBio(e.target.value)}
                      placeholder="Short author bio & areas of expertise..."
                      className="text-xs h-9"
                    />
                  </div>
                </div>
              </Card>

              {/* 2. Article Information */}
              <Card className="p-6 space-y-5">
                <h3 className="text-base font-black text-foreground flex items-center gap-2 border-b pb-3">
                  <FileText className="size-4 text-primary" /> Article Details &amp; Content
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5 sm:col-span-3">
                    <Label className="text-xs font-bold">Article Title *</Label>
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Enter a clear, descriptive article headline..."
                      required
                      className="text-sm h-10 font-semibold"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Article Category *</Label>
                    <Select
                      value={category}
                      onValueChange={(val) => {
                        setCategory(val);
                        setSubCategory("");
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Choose category" />
                      </SelectTrigger>
                      <SelectContent>
                        {parentCategories.map((c) => (
                          <SelectItem key={c.id} value={c.name}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Subcategory (Optional)</Label>
                    {subCategoryOptions.length > 0 ? (
                      <Select value={subCategory || "none"} onValueChange={(v) => setSubCategory(v === "none" ? "" : v)}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Optional subcategory" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None</SelectItem>
                          {subCategoryOptions.map((s) => (
                            <SelectItem key={s.id} value={s.name}>
                              {s.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        value={subCategory}
                        onChange={(e) => setSubCategory(e.target.value)}
                        placeholder="Optional sub-topic"
                        className="h-9 text-xs"
                      />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Article Tags (Comma-separated)</Label>
                    <Input
                      value={tags}
                      onChange={(e) => setTags(e.target.value)}
                      placeholder="Business, Growth, Technology"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Short Description / Summary *</Label>
                  <Textarea
                    rows={2}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Concise summary of the article (minimum 20 characters)..."
                    required
                    className="text-xs"
                  />
                </div>

                {/* Rich Text Editor */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Full Article Content * (min 30 words)</Label>
                    <button
                      type="button"
                      onClick={() => setUsePlainHtmlFallback((v) => !v)}
                      className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                    >
                      {usePlainHtmlFallback ? "Switch to Visual Rich Editor" : "Switch to HTML / Source Editor"}
                    </button>
                  </div>
                  {usePlainHtmlFallback ? (
                    <Textarea
                      rows={12}
                      value={fallbackContentHtml}
                      onChange={(e) => setFallbackContentHtml(e.target.value)}
                      placeholder="<h2>Introduction</h2><p>Write your full original article content...</p>"
                      className="font-mono text-xs"
                    />
                  ) : (
                    <div className="min-h-[380px] border rounded-xl overflow-hidden bg-white">
                      <RichTextEditor
                        defaultValue={editorState}
                        onChange={(val) => setEditorState(val)}
                        placeholder="Write your complete article here..."
                        alwaysEditable
                      />
                    </div>
                  )}
                </div>

                {/* Featured Image & Additional Images */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold">Featured Image * (JPG / PNG / WebP)</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        value={coverImage}
                        onChange={(e) => setCoverImage(e.target.value)}
                        placeholder="Upload below or paste image URL..."
                        className="text-xs h-9 flex-1"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingCover}
                        onClick={() => coverRef.current?.click()}
                        className="h-9 text-xs font-semibold shrink-0"
                      >
                        {uploadingCover ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Upload className="size-3.5 mr-1" />}
                        Upload
                      </Button>
                    </div>
                    {coverImage && (
                      <img src={coverImage} alt="Featured preview" className="h-32 w-full object-cover rounded-xl border" />
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold">Additional Images (Optional)</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingExtra || additionalImages.length >= 8}
                      onClick={() => extraRef.current?.click()}
                      className="h-9 text-xs font-semibold"
                    >
                      {uploadingExtra ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Plus className="size-3.5 mr-1" />}
                      Upload Additional Image
                    </Button>
                    {additionalImages.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {additionalImages.map((u, i) => (
                          <div key={i} className="relative h-16 w-24 rounded-lg border overflow-hidden">
                            <img src={u} alt="" className="h-full w-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setAdditionalImages((prev) => prev.filter((_, idx) => idx !== i))}
                              className="absolute top-1 right-1 bg-black/70 text-white rounded-full p-0.5 cursor-pointer"
                            >
                              <X className="size-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">References / Sources (Optional)</Label>
                  <Textarea
                    rows={2}
                    value={referencesText}
                    onChange={(e) => setReferencesText(e.target.value)}
                    placeholder="List supporting citations, datasets, or source links..."
                    className="text-xs"
                  />
                </div>
              </Card>

              {/* 3. Submission Type & Promotion Package */}
              <Card className="p-6 space-y-4">
                <h3 className="text-base font-black text-foreground flex items-center gap-2 border-b pb-3">
                  <Sparkles className="size-4 text-primary" /> Submission Type
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setSubmissionType("free")}
                    className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                      submissionType === "free"
                        ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                        : "border-border hover:border-primary/40"
                    }`}
                  >
                    <p className="font-black text-sm text-foreground">Free Article Submission</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Submit original editorial knowledge for Platform Admin review at zero cost.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSubmissionType("paid")}
                    className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                      submissionType === "paid"
                        ? "border-amber-500 bg-amber-50/50 ring-2 ring-amber-400/30"
                        : "border-border hover:border-amber-400/50"
                    }`}
                  >
                    <p className="font-black text-sm text-foreground">Paid Article Promotion</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Promote company products, services, or announcements with a configurable sponsored placement package.
                    </p>
                  </button>
                </div>

                {submissionType === "paid" && (
                  <div className="p-4 rounded-xl border bg-amber-50/40 space-y-3">
                    {initialPackages.length === 0 ? (
                      <div className="flex items-center gap-2 text-xs text-amber-800 font-semibold">
                        <AlertCircle className="size-4 shrink-0" />
                        <span>No paid promotion packages are currently active. Choose Free Article Submission or check back once Platform Admin configures packages.</span>
                      </div>
                    ) : (
                      <>
                        <Label className="text-xs font-bold">Select Promotion Package *</Label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {initialPackages.map((pkg) => {
                            const active = String(pkg.id) === selectedPackageId;
                            return (
                              <button
                                key={pkg.id}
                                type="button"
                                onClick={() => setSelectedPackageId(String(pkg.id))}
                                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                                  active
                                    ? "border-amber-500 bg-white ring-2 ring-amber-400/40"
                                    : "border-border bg-white/80 hover:border-amber-400"
                                }`}
                              >
                                <p className="font-black text-xs text-foreground">{pkg.name}</p>
                                <p className="text-lg font-black text-primary mt-0.5">
                                  {pkg.currency} {Number(pkg.price || 0).toLocaleString()}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                  {pkg.duration_days} days • {pkg.placement_type}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </Card>

              {/* 4. Declaration & Submit */}
              <Card className="p-6 space-y-4">
                <h3 className="text-base font-black text-foreground flex items-center gap-2 border-b pb-3">
                  <ShieldCheck className="size-4 text-primary" /> Content Declaration
                </h3>
                <div className="space-y-2.5 text-xs">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={declOriginal} onChange={(e) => setDeclOriginal(e.target.checked)} className="mt-0.5" />
                    <span>I confirm that this article is completely original and not copied or plagiarized.</span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={declImages} onChange={(e) => setDeclImages(e.target.checked)} className="mt-0.5" />
                    <span>I confirm ownership or valid permission/license to use all uploaded images.</span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={declGuidelines} onChange={(e) => setDeclGuidelines(e.target.checked)} className="mt-0.5" />
                    <span>I agree to the 143GB Content Submission Guidelines below.</span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={declEditorial} onChange={(e) => setDeclEditorial(e.target.checked)} className="mt-0.5" />
                    <span>I accept editorial review, approval, and activation requirements before public display.</span>
                  </label>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-muted-foreground">
                    Status updates and payment verification notifications appear directly inside your 143GB dashboard.
                  </p>
                  <Button
                    type="submit"
                    size="lg"
                    disabled={submitting || (submissionType === "paid" && initialPackages.length === 0)}
                    className="font-black text-xs sm:text-sm rounded-xl px-8 cursor-pointer"
                  >
                    {submitting && <Loader2 className="size-4 animate-spin mr-2" />}
                    Submit Article
                  </Button>
                </div>
              </Card>
            </form>
          )}
        </section>

        {/* Content Guidelines & FAQs */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-black text-foreground flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" /> Content Submission Guidelines
            </h2>
            <ul className="space-y-2 text-xs sm:text-sm text-foreground/85">
              {guidelines.map((g, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="size-4 text-primary shrink-0 mt-0.5" />
                  <span>{g}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-black text-foreground flex items-center gap-2">
              <HelpCircle className="size-5 text-primary" /> Frequently Asked Questions
            </h2>
            {faqs.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Have questions? Contact our editorial team via our <Link href="/contact" className="text-primary underline">Contact page</Link>.
              </p>
            ) : (
              <div className="space-y-3">
                {faqs.map((faq, i) => (
                  <div key={i} className="border-b pb-3 last:border-0">
                    <p className="font-bold text-xs sm:text-sm text-foreground">{faq.question}</p>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{faq.answer}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>
      </main>

      {/* Hidden File Inputs */}
      <input
        ref={coverRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImageUpload(f, "cover");
          e.target.value = "";
        }}
        className="hidden"
      />
      <input
        ref={extraRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImageUpload(f, "extra");
          e.target.value = "";
        }}
        className="hidden"
      />
      <input
        ref={proofRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImageUpload(f, "proof");
          e.target.value = "";
        }}
        className="hidden"
      />

      <AuthModalDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} initialTab="signin" />
    </div>
  );
}
