"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Building2,
  UserCheck,
  CheckCircle2,
  MapPin,
  Clock,
  CreditCard,
  Send,
  Loader2,
  BadgeCheck,
  FileCheck2,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/store";
import { toast } from "sonner";
import type { VerificationServiceSettings } from "@/lib/db/ensure-verification-schema";

interface PaymentMethodItem {
  id: number;
  method_type?: string;
  label?: string;
  bank_name?: string;
  account_holder_name?: string;
  account_number?: string;
  ifsc_code?: string;
  upi_id?: string;
  qr_image_url?: string;
}

interface OwnedProfileOption {
  id: number;
  name: string;
  city?: string | null;
  state?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  is_verified?: boolean;
}

interface VerificationRequestSummary {
  id: number;
  profile_type: string;
  profile_name: string;
  fee_amount: number | string;
  fee_currency: string;
  payment_status: string;
  verification_status: string;
}

interface VerificationServicesClientProps {
  initialSettings: VerificationServiceSettings;
  paymentMethods: PaymentMethodItem[];
  platformUpi?: { upi_id?: string | null; qr_image_url?: string | null } | null;
  gatewayConfigured?: boolean;
}

export function VerificationServicesClient({
  initialSettings,
  paymentMethods,
  platformUpi,
  gatewayConfigured = false,
}: VerificationServicesClientProps) {
  const { user, accessToken } = useAuthStore();
  const [settings, setSettings] = useState<VerificationServiceSettings>(initialSettings);

  const [profileType, setProfileType] = useState<"business" | "professional">("business");
  const [myBusinesses, setMyBusinesses] = useState<OwnedProfileOption[]>([]);
  const [myProfessionals, setMyProfessionals] = useState<OwnedProfileOption[]>([]);
  const [myRequests, setMyRequests] = useState<VerificationRequestSummary[]>([]);

  const [selectedBusinessId, setSelectedBusinessId] = useState<string>("");
  const [selectedProfessionalId, setSelectedProfessionalId] = useState<string>("");
  const [contactName, setContactName] = useState<string>(user?.full_name || "");
  const [profileName, setProfileName] = useState<string>("");
  const [email, setEmail] = useState<string>(user?.email || "");
  const [phone, setPhone] = useState<string>(user?.phone || "");
  const [city, setCity] = useState<string>("");
  const [stateVal, setStateVal] = useState<string>("");
  const [fullAddress, setFullAddress] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<string>(
    gatewayConfigured ? "razorpay" : "bank_upi_transfer"
  );
  const [paymentReference, setPaymentReference] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submittedRequest, setSubmittedRequest] = useState<VerificationRequestSummary | null>(null);

  useEffect(() => {
    let ignore = false;
    fetch("/api/public/verification-services", {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((json) => {
        if (ignore || !json?.success) return;
        if (json.settings) setSettings(json.settings);
        if (json.myProfiles) {
          setMyBusinesses(json.myProfiles.businesses || []);
          setMyProfessionals(json.myProfiles.professionals || []);
          setMyRequests(json.myProfiles.requests || []);
        }
        if (user) {
          setContactName((prev) => prev || user.full_name || "");
          setEmail((prev) => prev || user.email || "");
          setPhone((prev) => prev || user.phone || "");
        }
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [accessToken, user]);

  const activeCurrency = settings.currency || "INR";
  const currencySymbol = activeCurrency === "USD" ? "$" : "₹";
  const businessFeeFormatted = `${currencySymbol}${Number(settings.business_fee_amount || 0).toLocaleString("en-IN")}`;
  const professionalFeeFormatted = `${currencySymbol}${Number(settings.professional_fee_amount || 0).toLocaleString("en-IN")}`;
  const selectedFee =
    profileType === "professional"
      ? Number(settings.professional_fee_amount || 0)
      : Number(settings.business_fee_amount || 0);

  const handleSelectOwnedProfile = (val: string, kind: "business" | "professional") => {
    if (kind === "business") {
      setSelectedBusinessId(val);
      const found = myBusinesses.find((b) => String(b.id) === val);
      if (found) {
        setProfileName(found.name || "");
        setCity(found.city || "");
        setStateVal(found.state || "");
        setFullAddress(found.address || [found.city, found.state].filter(Boolean).join(", "));
        if (found.phone) setPhone(found.phone);
        if (found.email) setEmail(found.email);
      }
    } else {
      setSelectedProfessionalId(val);
      const found = myProfessionals.find((p) => String(p.id) === val);
      if (found) {
        setProfileName(found.name || "");
        setCity(found.city || "");
        setStateVal(found.state || "");
        setFullAddress(found.address || [found.city, found.state].filter(Boolean).join(", "));
        if (found.phone) setPhone(found.phone);
        if (found.email) setEmail(found.email);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !profileName.trim() || !phone.trim() || !fullAddress.trim()) {
      toast.error("Please fill contact name, profile name, phone, and physical address.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/verification-services", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          action: paymentMethod === "razorpay" && gatewayConfigured ? "create_gateway_order" : "submit",
          profile_type: profileType,
          business_id: profileType === "business" && selectedBusinessId ? Number(selectedBusinessId) : null,
          professional_id: profileType === "professional" && selectedProfessionalId ? Number(selectedProfessionalId) : null,
          contact_name: contactName.trim(),
          profile_name: profileName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          city: city.trim(),
          state: stateVal.trim(),
          full_address: fullAddress.trim(),
          payment_method: paymentMethod,
          payment_reference: paymentReference.trim(),
          currency: activeCurrency,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to submit verification request");

      setSubmittedRequest(json.request);
      if (json.request) {
        setMyRequests((prev) => [json.request, ...prev]);
      }
      toast.success(json.message || "Verification request submitted!");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not submit verification request");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-background pb-16">
      {/* Top Breadcrumb + Hero */}
      <section className="bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Link href="/" className="hover:text-white transition-colors">
              Home
            </Link>
            <span>/</span>
            <span className="text-emerald-300 font-semibold">Verification Services</span>
          </div>

          <div className="max-w-3xl space-y-3">
            <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 gap-1.5 px-3 py-1 text-xs font-bold">
              <ShieldCheck className="size-3.5" />
              <span>143Panda Physical Verification</span>
            </Badge>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white leading-tight">
              {settings.hero_title}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {settings.hero_description}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-emerald-200 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-emerald-400" />
                Physical Premises &amp; Identity Visit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CreditCard className="size-4 text-emerald-400" />
                Separate One-Time Fee Only
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-4 text-emerald-400" />
                Turnaround: {settings.turnaround_days}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 space-y-10">
        {/* Two Verification Options */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Business Physical Verification Card */}
          <Card
            className={`rounded-2xl border-2 transition-all ${
              profileType === "business"
                ? "border-emerald-600 shadow-lg bg-white dark:bg-card"
                : "border-border/80 bg-white dark:bg-card"
            }`}
          >
            <CardHeader className="pb-4">
              <div className="flex items-start justify-between gap-3">
                <div className="size-11 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                  <Building2 className="size-6" />
                </div>
                <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 font-bold text-xs">
                  One-Time Charge
                </Badge>
              </div>
              <CardTitle className="text-xl font-black mt-3">
                Business Profile Physical Verification
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Our verification team physically visits and verifies your store, office, institute, clinic, or business location.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl bg-slate-50 dark:bg-muted/40 border p-4 flex items-baseline justify-between">
                <div>
                  <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-foreground">
                    {businessFeeFormatted}
                  </span>
                  <span className="text-xs text-muted-foreground ml-1.5 font-semibold">
                    one-time fee
                  </span>
                </div>
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full">
                  Platform Admin Rate
                </span>
              </div>

              <ul className="space-y-2.5">
                {settings.business_features.map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="size-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <Button
                type="button"
                onClick={() => {
                  setProfileType("business");
                  document.getElementById("verification-request-form")?.scrollIntoView({ behavior: "smooth" });
                }}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-2 cursor-pointer"
              >
                <span>Verify Business Profile</span>
                <ArrowRight className="size-4" />
              </Button>
            </CardContent>
          </Card>

          {/* Professional Physical Verification Card */}
          <Card
            className={`rounded-2xl border-2 transition-all ${
              profileType === "professional"
                ? "border-sky-600 shadow-lg bg-white dark:bg-card"
                : "border-border/80 bg-white dark:bg-card"
            }`}
          >
            <CardHeader className="pb-4">
              <div className="flex items-start justify-between gap-3">
                <div className="size-11 rounded-xl bg-sky-500/10 text-sky-600 flex items-center justify-center shrink-0">
                  <UserCheck className="size-6" />
                </div>
                <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-200 font-bold text-xs">
                  One-Time Charge
                </Badge>
              </div>
              <CardTitle className="text-xl font-black mt-3">
                Professional Profile Physical Verification
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Physical verification of practitioner identity, practice location, and credentials for doctors, tutors, engineers, and consultants.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl bg-slate-50 dark:bg-muted/40 border p-4 flex items-baseline justify-between">
                <div>
                  <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-foreground">
                    {professionalFeeFormatted}
                  </span>
                  <span className="text-xs text-muted-foreground ml-1.5 font-semibold">
                    one-time fee
                  </span>
                </div>
                <span className="text-[11px] font-bold text-sky-700 bg-sky-100 px-2.5 py-1 rounded-full">
                  Platform Admin Rate
                </span>
              </div>

              <ul className="space-y-2.5">
                {settings.professional_features.map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="size-4 text-sky-600 shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <Button
                type="button"
                variant={profileType === "professional" ? "default" : "outline"}
                onClick={() => {
                  setProfileType("professional");
                  document.getElementById("verification-request-form")?.scrollIntoView({ behavior: "smooth" });
                }}
                className="w-full font-bold gap-2 cursor-pointer"
              >
                <span>Verify Professional Profile</span>
                <ArrowRight className="size-4" />
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* How Badge & Hover Verification Date Works */}
        <Card className="rounded-2xl border bg-white dark:bg-card">
          <CardHeader>
            <CardTitle className="text-lg font-extrabold flex items-center gap-2">
              <BadgeCheck className="size-5 text-emerald-600" />
              <span>How Physical Verification Works</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Once verified by Platform Admin, your profile displays a Verified Badge showing your exact verification date on hover.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl border bg-slate-50/70 dark:bg-muted/30 space-y-1.5">
                <div className="size-7 rounded-lg bg-emerald-600 text-white font-black text-xs flex items-center justify-center">
                  1
                </div>
                <h3 className="text-sm font-bold">Submit Verification Request</h3>
                <p className="text-xs text-muted-foreground">
                  Choose Business or Professional verification, provide your physical address, and pay the separate one-time fee.
                </p>
              </div>
              <div className="p-4 rounded-xl border bg-slate-50/70 dark:bg-muted/30 space-y-1.5">
                <div className="size-7 rounded-lg bg-emerald-600 text-white font-black text-xs flex items-center justify-center">
                  2
                </div>
                <h3 className="text-sm font-bold">Physical Inspection &amp; Check</h3>
                <p className="text-xs text-muted-foreground">
                  Our field team physically checks your location signage, premises, identity, and registration documents within {settings.turnaround_days}.
                </p>
              </div>
              <div className="p-4 rounded-xl border bg-slate-50/70 dark:bg-muted/30 space-y-1.5">
                <div className="size-7 rounded-lg bg-emerald-600 text-white font-black text-xs flex items-center justify-center">
                  3
                </div>
                <h3 className="text-sm font-bold">Badge + Date Stamp Activated</h3>
                <p className="text-xs text-muted-foreground">
                  Platform Admin marks your profile Verified. Visitors hovering over the Verified Badge immediately see your verification date.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Request Form */}
        <Card id="verification-request-form" className="rounded-2xl border shadow-xs bg-white dark:bg-card">
          <CardHeader>
            <CardTitle className="text-xl font-black flex items-center gap-2">
              <FileCheck2 className="size-5 text-emerald-600" />
              <span>Request Physical Verification</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Selected Service:{" "}
              <span className="font-bold text-foreground">
                {profileType === "business" ? "Business Profile Verification" : "Professional Profile Verification"}
              </span>{" "}
              • Separate One-Time Charge:{" "}
              <span className="font-bold text-emerald-600">
                {currencySymbol}{selectedFee.toLocaleString("en-IN")}
              </span>
            </CardDescription>
          </CardHeader>
          <CardContent>
            {submittedRequest ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/20 p-6 space-y-3">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-extrabold text-base">
                  <CheckCircle2 className="size-5" />
                  <span>Verification Request Submitted (#VER-{submittedRequest.id})</span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  Your request for <strong>{submittedRequest.profile_name}</strong> ({submittedRequest.profile_type}) has been logged with one-time charge{" "}
                  <strong>{submittedRequest.fee_currency} {Number(submittedRequest.fee_amount).toLocaleString("en-IN")}</strong>. Platform Admin will review and complete physical verification.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSubmittedRequest(null)}
                  className="cursor-pointer"
                >
                  Submit Another Request
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Profile Type Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setProfileType("business")}
                    className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                      profileType === "business"
                        ? "border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/20"
                        : "border-border hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold flex items-center gap-2">
                        <Building2 className="size-4 text-emerald-600" />
                        Business Profile
                      </span>
                      <span className="text-sm font-black text-emerald-700">{businessFeeFormatted}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Physical storefront, office, or branch check
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProfileType("professional")}
                    className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                      profileType === "professional"
                        ? "border-sky-600 bg-sky-50/60 dark:bg-sky-950/20"
                        : "border-border hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold flex items-center gap-2">
                        <UserCheck className="size-4 text-sky-600" />
                        Professional Profile
                      </span>
                      <span className="text-sm font-black text-sky-700">{professionalFeeFormatted}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Physical practice &amp; credential verification
                    </p>
                  </button>
                </div>

                {/* Pick existing owned profile if logged in */}
                {profileType === "business" && myBusinesses.length > 0 && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Select Your Existing Business Profile (Optional)</Label>
                    <select
                      value={selectedBusinessId}
                      onChange={(e) => handleSelectOwnedProfile(e.target.value, "business")}
                      className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                    >
                      <option value="">-- Enter Business Manually or Pick Existing --</option>
                      {myBusinesses.map((b) => (
                        <option key={b.id} value={String(b.id)}>
                          {b.name} {b.city ? `(${b.city})` : ""} {b.is_verified ? "✓ Already Verified" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {profileType === "professional" && myProfessionals.length > 0 && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Select Your Existing Professional Profile (Optional)</Label>
                    <select
                      value={selectedProfessionalId}
                      onChange={(e) => handleSelectOwnedProfile(e.target.value, "professional")}
                      className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                    >
                      <option value="">-- Enter Profile Manually or Pick Existing --</option>
                      {myProfessionals.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.name} {p.city ? `(${p.city})` : ""} {p.is_verified ? "✓ Already Verified" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">
                      {profileType === "business" ? "Business Name *" : "Professional Name *"}
                    </Label>
                    <Input
                      required
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      placeholder={profileType === "business" ? "e.g. 143GB Tech Solutions" : "e.g. Dr. Rajesh Sharma"}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Contact Person Name *</Label>
                    <Input
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Full name"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Phone / WhatsApp *</Label>
                    <Input
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Email Address</Label>
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="email@company.com"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">City</Label>
                    <Input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Varanasi / New Delhi"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">State</Label>
                    <Input
                      value={stateVal}
                      onChange={(e) => setStateVal(e.target.value)}
                      placeholder="e.g. Uttar Pradesh"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold flex items-center gap-1.5">
                    <MapPin className="size-3.5 text-emerald-600" />
                    <span>Complete Physical Address for Visit *</span>
                  </Label>
                  <Textarea
                    required
                    rows={3}
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    placeholder="House / Shop / Plot no., Building, Street, Landmark, City, PIN Code"
                  />
                </div>

                {/* One-Time Payment Details */}
                <div className="rounded-xl border bg-slate-50/70 dark:bg-muted/30 p-4 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Separate One-Time Verification Fee
                    </span>
                    <span className="text-base font-black text-emerald-600">
                      {currencySymbol}{selectedFee.toLocaleString("en-IN")} ({activeCurrency})
                    </span>
                  </div>

                  {(platformUpi?.upi_id || paymentMethods.length > 0) && (
                    <div className="text-xs text-muted-foreground space-y-1">
                      {platformUpi?.upi_id && (
                        <div>
                          UPI ID: <span className="font-bold text-foreground">{platformUpi.upi_id}</span>
                        </div>
                      )}
                      {paymentMethods.slice(0, 2).map((pm) => (
                        <div key={pm.id}>
                          {pm.label || pm.method_type}:{" "}
                          <span className="font-semibold text-foreground">
                            {pm.upi_id || [pm.bank_name, pm.account_number, pm.ifsc_code].filter(Boolean).join(" / ")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Payment Mode</Label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full h-9 rounded-lg border border-input bg-background px-3 text-xs"
                      >
                        {gatewayConfigured && <option value="razorpay">Online Payment (Razorpay)</option>}
                        <option value="bank_upi_transfer">UPI / Bank Transfer</option>
                        <option value="pay_during_visit">Pay Verification Fee on Admin Invoice / Visit</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Transaction / UTR Reference (Optional)</Label>
                      <Input
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder="Enter UTR / Payment Reference if already paid"
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto px-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-2 cursor-pointer"
                >
                  {submitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  <span>Submit Physical Verification Request</span>
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        {/* User's Recent Verification Requests */}
        {myRequests.length > 0 && (
          <Card className="rounded-2xl border bg-white dark:bg-card">
            <CardHeader>
              <CardTitle className="text-base font-extrabold">Your Verification Requests</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {myRequests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-foreground">
                      {r.profile_name}{" "}
                      <span className="text-muted-foreground font-normal">({r.profile_type})</span>
                    </div>
                    <div className="text-muted-foreground mt-0.5">
                      Fee: {r.fee_currency} {Number(r.fee_amount).toLocaleString("en-IN")} • Payment:{" "}
                      <span className="font-semibold">{r.payment_status}</span>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      r.verification_status === "verified"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    }
                  >
                    {r.verification_status}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
