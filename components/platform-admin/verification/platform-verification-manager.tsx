"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Building2,
  UserCheck,
  FileCheck2,
  Settings,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Calendar,
  CreditCard,
  Loader2,
  Save,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VerifiedBadge, formatVerificationDate } from "@/components/shared/verified-badge";
import { buildBusinessSeoUrl, buildProfessionalSeoUrl } from "@/lib/utils/seo-slug";
import { useAuthStore } from "@/store";
import { toast } from "sonner";
import type { VerificationServiceSettings } from "@/lib/db/ensure-verification-schema";

interface AdminBusinessVerificationRow {
  id: number;
  name: string;
  slug?: string | null;
  category_name?: string | null;
  category_slug?: string | null;
  city?: string | null;
  state?: string | null;
  phone?: string | null;
  email?: string | null;
  owner_name?: string | null;
  is_verified: boolean;
  verified_at?: string | null;
  verified_by_name?: string | null;
  verification_notes?: string | null;
}

interface AdminProfessionalVerificationRow {
  id: number;
  user_id?: number | null;
  source_table: string;
  name: string;
  slug?: string | null;
  designation?: string | null;
  business_name?: string | null;
  city?: string | null;
  state?: string | null;
  phone?: string | null;
  email?: string | null;
  is_verified: boolean;
  verified_at?: string | null;
  verified_by_name?: string | null;
  verification_notes?: string | null;
}

interface AdminVerificationRequestRow {
  id: number;
  profile_type: string;
  profile_name: string;
  contact_name: string;
  phone: string;
  full_address: string;
  city?: string | null;
  state?: string | null;
  fee_amount: number | string;
  fee_currency: string;
  payment_status: string;
  payment_reference?: string | null;
  verification_status: string;
  verified_at?: string | null;
}

export function PlatformVerificationManager() {
  const { accessToken } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"businesses" | "professionals" | "requests" | "pricing">("businesses");

  const [businesses, setBusinesses] = useState<AdminBusinessVerificationRow[]>([]);
  const [professionals, setProfessionals] = useState<AdminProfessionalVerificationRow[]>([]);
  const [requests, setRequests] = useState<AdminVerificationRequestRow[]>([]);
  const [counts, setCounts] = useState({
    verifiedBusinesses: 0,
    totalBusinesses: 0,
    verifiedProfessionals: 0,
    totalProfessionals: 0,
    pendingRequests: 0,
    totalRequests: 0,
  });

  // Pricing & service settings state
  const [settings, setSettings] = useState<VerificationServiceSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Verify Modal state (allows setting custom date or today + physical inspection notes)
  const [verifyTarget, setVerifyTarget] = useState<{
    targetType: "business" | "professional";
    sourceTable?: string;
    id: number;
    name: string;
    currentlyVerified: boolean;
    verifiedAt?: string | null;
    notes?: string | null;
  } | null>(null);
  const [verifyDateInput, setVerifyDateInput] = useState<string>("");
  const [verifyNotesInput, setVerifyNotesInput] = useState<string>("");
  const [submittingVerify, setSubmittingVerify] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const res = await fetch(`/api/platformadmin/verification${qs}`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load verification workspace");
      setBusinesses(json.businesses || []);
      setProfessionals(json.professionals || []);
      setRequests(json.requests || []);
      if (json.counts) setCounts(json.counts);
      if (json.settings) setSettings(json.settings);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load verification data");
    } finally {
      setLoading(false);
    }
  }, [accessToken, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const openVerifyModal = (item: {
    targetType: "business" | "professional";
    sourceTable?: string;
    id: number;
    name: string;
    is_verified: boolean;
    verified_at?: string | null;
    verification_notes?: string | null;
  }) => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const existingDate = item.verified_at ? new Date(item.verified_at).toISOString().slice(0, 10) : todayStr;
    setVerifyTarget({
      targetType: item.targetType,
      sourceTable: item.sourceTable,
      id: item.id,
      name: item.name,
      currentlyVerified: Boolean(item.is_verified),
      verifiedAt: item.verified_at,
      notes: item.verification_notes,
    });
    setVerifyDateInput(existingDate);
    setVerifyNotesInput(item.verification_notes || "");
  };

  const submitVerifyAction = async (shouldVerify: boolean) => {
    if (!verifyTarget) return;
    setSubmittingVerify(true);
    try {
      const res = await fetch("/api/platformadmin/verification", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          action: shouldVerify ? "verify_profile" : "revoke_profile",
          targetType: verifyTarget.targetType,
          sourceTable: verifyTarget.sourceTable,
          targetId: verifyTarget.id,
          isVerified: shouldVerify,
          verifiedAt: shouldVerify && verifyDateInput ? new Date(`${verifyDateInput}T10:00:00+05:30`).toISOString() : null,
          verificationNotes: verifyNotesInput,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update verification status");
      toast.success(json.message || "Verification status updated");
      setVerifyTarget(null);
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update verification");
    } finally {
      setSubmittingVerify(false);
    }
  };

  const updateRequest = async (
    reqItem: AdminVerificationRequestRow,
    updates: { verificationStatus?: string; paymentStatus?: string }
  ) => {
    try {
      const res = await fetch("/api/platformadmin/verification", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          action: "update_request",
          requestId: reqItem.id,
          ...updates,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update request");
      toast.success(json.message || "Request updated");
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  };

  const savePricingSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      const res = await fetch("/api/platformadmin/verification", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save settings");
      if (json.settings) setSettings(json.settings);
      toast.success(json.message || "One-time verification fees saved");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight flex items-center gap-2.5">
            <ShieldCheck className="size-6 text-emerald-600" />
            <span>Physical Verification Services &amp; Charges</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Physically verify business &amp; professional profiles, stamp verification dates shown on badge hover, and set separate one-time verification fees.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/verification-services" target="_blank">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs cursor-pointer">
              <ExternalLink className="size-3.5" />
              <span>View Public Page</span>
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading} className="gap-1.5 text-xs cursor-pointer">
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-muted-foreground uppercase">Verified Businesses</p>
              <p className="text-2xl font-black mt-0.5">
                {counts.verifiedBusinesses}{" "}
                <span className="text-xs font-normal text-muted-foreground">/ {counts.totalBusinesses}</span>
              </p>
            </div>
            <Building2 className="size-8 text-emerald-600/80" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-muted-foreground uppercase">Verified Professionals</p>
              <p className="text-2xl font-black mt-0.5">
                {counts.verifiedProfessionals}{" "}
                <span className="text-xs font-normal text-muted-foreground">/ {counts.totalProfessionals}</span>
              </p>
            </div>
            <UserCheck className="size-8 text-sky-600/80" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-muted-foreground uppercase">Pending Requests</p>
              <p className="text-2xl font-black mt-0.5">
                {counts.pendingRequests}{" "}
                <span className="text-xs font-normal text-muted-foreground">/ {counts.totalRequests}</span>
              </p>
            </div>
            <FileCheck2 className="size-8 text-amber-600/80" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-muted-foreground uppercase">One-Time Fees</p>
              <p className="text-sm font-black mt-1">
                Biz: {settings?.currency || "INR"} {settings?.business_fee_amount ?? 1999}
                <br />
                Pro: {settings?.currency || "INR"} {settings?.professional_fee_amount ?? 999}
              </p>
            </div>
            <CreditCard className="size-8 text-violet-600/80" />
          </CardContent>
        </Card>
      </div>

      {/* Search + Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "businesses" | "professionals" | "requests" | "pricing")} className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="businesses" className="gap-1.5 text-xs cursor-pointer">
              <Building2 className="size-3.5" />
              <span>Businesses ({counts.totalBusinesses})</span>
            </TabsTrigger>
            <TabsTrigger value="professionals" className="gap-1.5 text-xs cursor-pointer">
              <UserCheck className="size-3.5" />
              <span>Professionals ({counts.totalProfessionals})</span>
            </TabsTrigger>
            <TabsTrigger value="requests" className="gap-1.5 text-xs cursor-pointer">
              <FileCheck2 className="size-3.5" />
              <span>Verification Requests ({counts.totalRequests})</span>
            </TabsTrigger>
            <TabsTrigger value="pricing" className="gap-1.5 text-xs cursor-pointer">
              <Settings className="size-3.5" />
              <span>One-Time Charge Settings</span>
            </TabsTrigger>
          </TabsList>

          {activeTab !== "pricing" && (
            <div className="relative w-full md:w-72">
              <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search profile, owner, city..."
                className="pl-8 h-9 text-xs"
              />
            </div>
          )}
        </div>

        {/* Tab 1: Business Verification */}
        <TabsContent value="businesses">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-extrabold">Business Profile Verification</CardTitle>
              <CardDescription className="text-xs">
                Verify physical business premises. Hovering over the Verified badge on the storefront shows the verified date.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Business</TableHead>
                    <TableHead>Location &amp; Owner</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Verified Date</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {businesses.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                        {loading ? "Loading businesses..." : "No businesses found."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    businesses.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell>
                          <div className="font-bold text-xs">{b.name}</div>
                          <div className="text-[11px] text-muted-foreground">{b.category_name || "Business"}</div>
                          <Link
                            href={buildBusinessSeoUrl(b)}
                            target="_blank"
                            className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline mt-0.5"
                          >
                            <span>View Public Profile</span>
                            <ExternalLink className="size-2.5" />
                          </Link>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{[b.city, b.state].filter(Boolean).join(", ") || "—"}</div>
                          <div className="text-[11px] text-muted-foreground">{b.owner_name || b.phone || b.email || ""}</div>
                        </TableCell>
                        <TableCell>
                          {b.is_verified ? (
                            <VerifiedBadge verifiedAt={b.verified_at} label="Verified Business" variant="solid" />
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300 bg-amber-50">
                              Unverified
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          {b.is_verified && b.verified_at ? (
                            <div className="space-y-0.5">
                              <span className="font-semibold text-emerald-700 block">
                                {formatVerificationDate(b.verified_at)}
                              </span>
                              {b.verified_by_name && (
                                <span className="text-[10px] text-muted-foreground">By {b.verified_by_name}</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant={b.is_verified ? "outline" : "default"}
                            onClick={() => openVerifyModal({ ...b, targetType: "business" })}
                            className={`h-8 text-xs gap-1.5 cursor-pointer ${
                              b.is_verified ? "" : "bg-emerald-600 hover:bg-emerald-700 text-white"
                            }`}
                          >
                            <ShieldCheck className="size-3.5" />
                            <span>{b.is_verified ? "Manage / Update" : "Verify Now"}</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Professional Verification */}
        <TabsContent value="professionals">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-extrabold">Professional Profile Verification</CardTitle>
              <CardDescription className="text-xs">
                Verify physical practice &amp; credentials for standalone professionals and business staff profiles.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Professional</TableHead>
                    <TableHead>Role &amp; Location</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Verified Date</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {professionals.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                        {loading ? "Loading professionals..." : "No professional profiles found."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    professionals.map((p) => (
                      <TableRow key={`${p.source_table}-${p.id}`}>
                        <TableCell>
                          <div className="font-bold text-xs">{p.name}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {p.business_name ? `Staff at ${p.business_name}` : "Independent Professional"}
                          </div>
                          {p.slug && (
                            <Link
                              href={buildProfessionalSeoUrl(p)}
                              target="_blank"
                              className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline mt-0.5"
                            >
                              <span>View Profile</span>
                              <ExternalLink className="size-2.5" />
                            </Link>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{p.designation || "Professional"}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {[p.city, p.state].filter(Boolean).join(", ") || p.email || p.phone || "—"}
                          </div>
                        </TableCell>
                        <TableCell>
                          {p.is_verified ? (
                            <VerifiedBadge verifiedAt={p.verified_at} label="Verified Expert" variant="solid" />
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300 bg-amber-50">
                              Unverified
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          {p.is_verified && p.verified_at ? (
                            <div className="space-y-0.5">
                              <span className="font-semibold text-emerald-700 block">
                                {formatVerificationDate(p.verified_at)}
                              </span>
                              {p.verified_by_name && (
                                <span className="text-[10px] text-muted-foreground">By {p.verified_by_name}</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant={p.is_verified ? "outline" : "default"}
                            onClick={() => openVerifyModal({ ...p, targetType: "professional", sourceTable: p.source_table })}
                            className={`h-8 text-xs gap-1.5 cursor-pointer ${
                              p.is_verified ? "" : "bg-emerald-600 hover:bg-emerald-700 text-white"
                            }`}
                          >
                            <ShieldCheck className="size-3.5" />
                            <span>{p.is_verified ? "Manage / Update" : "Verify Now"}</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Verification Requests */}
        <TabsContent value="requests">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-extrabold">Physical Verification Requests &amp; Payments</CardTitle>
              <CardDescription className="text-xs">
                Manage requests submitted from the Verification Services page, track one-time verification fee payments, and approve physical verification.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Request</TableHead>
                    <TableHead>Address &amp; Contact</TableHead>
                    <TableHead>One-Time Fee &amp; Payment</TableHead>
                    <TableHead>Status &amp; Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                        {loading ? "Loading requests..." : "No verification requests yet."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    requests.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          <div className="font-bold text-xs">
                            #VER-{r.id} • {r.profile_name}
                          </div>
                          <Badge variant="outline" className="text-[10px] mt-1 capitalize">
                            {r.profile_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs max-w-xs">
                          <div className="font-medium">{r.contact_name} • {r.phone}</div>
                          <div className="text-[11px] text-muted-foreground line-clamp-2">
                            {r.full_address} {[r.city, r.state].filter(Boolean).join(", ")}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-bold">
                            {r.fee_currency} {Number(r.fee_amount || 0).toLocaleString("en-IN")}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Payment:{" "}
                            <span className={r.payment_status === "paid" ? "text-emerald-600 font-bold" : "font-semibold"}>
                              {r.payment_status}
                            </span>
                            {r.payment_reference ? ` (${r.payment_reference})` : ""}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          {r.verification_status === "verified" ? (
                            <VerifiedBadge verifiedAt={r.verified_at} label="Verified" variant="solid" />
                          ) : (
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {r.verification_status}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right space-x-1.5 whitespace-nowrap">
                          {r.payment_status !== "paid" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => updateRequest(r, { paymentStatus: "paid" })}
                              className="h-7 text-[11px] cursor-pointer"
                            >
                              Mark Paid
                            </Button>
                          )}
                          {r.verification_status !== "verified" && (
                            <Button
                              size="sm"
                              onClick={() => updateRequest(r, { verificationStatus: "verified" })}
                              className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                            >
                              Approve &amp; Verify
                            </Button>
                          )}
                          {r.verification_status !== "rejected" && r.verification_status !== "verified" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => updateRequest(r, { verificationStatus: "rejected" })}
                              className="h-7 text-[11px] text-destructive cursor-pointer"
                            >
                              Reject
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: One-Time Charge Settings */}
        <TabsContent value="pricing">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-extrabold">One-Time Verification Charge &amp; Page Settings</CardTitle>
              <CardDescription className="text-xs">
                Decide the separate one-time fee charged for physical Business Profile verification and Professional Profile verification.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {settings ? (
                <form onSubmit={savePricingSettings} className="space-y-5 max-w-3xl">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Business Physical Verification Fee (One-Time)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        value={settings.business_fee_amount}
                        onChange={(e) =>
                          setSettings({ ...settings, business_fee_amount: Number(e.target.value || 0) })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Professional Physical Verification Fee (One-Time)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        value={settings.professional_fee_amount}
                        onChange={(e) =>
                          setSettings({ ...settings, professional_fee_amount: Number(e.target.value || 0) })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Currency Code</Label>
                      <select
                        value={settings.currency}
                        onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                        className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                      >
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Estimated Turnaround</Label>
                      <Input
                        value={settings.turnaround_days}
                        onChange={(e) => setSettings({ ...settings, turnaround_days: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">USD Business Fee (International)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        value={settings.usd_business_fee}
                        onChange={(e) =>
                          setSettings({ ...settings, usd_business_fee: Number(e.target.value || 0) })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">USD Professional Fee (International)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        value={settings.usd_professional_fee}
                        onChange={(e) =>
                          setSettings({ ...settings, usd_professional_fee: Number(e.target.value || 0) })
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Service Page Heading</Label>
                    <Input
                      value={settings.hero_title}
                      onChange={(e) => setSettings({ ...settings, hero_title: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Service Page Description</Label>
                    <Textarea
                      rows={3}
                      value={settings.hero_description}
                      onChange={(e) => setSettings({ ...settings, hero_description: e.target.value })}
                    />
                  </div>

                  <Button type="submit" disabled={savingSettings} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer">
                    {savingSettings ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    <span>Save Verification Fee &amp; Settings</span>
                  </Button>
                </form>
              ) : (
                <div className="text-xs text-muted-foreground py-6">Loading settings...</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Verify / Revoke Dialog with Date Selection */}
      <Dialog open={Boolean(verifyTarget)} onOpenChange={(open) => !open && setVerifyTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-emerald-600" />
              <span>Verify Profile: {verifyTarget?.name}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              This sets the physical verification status and records the verification date shown when visitors hover over the badge on the profile.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold flex items-center gap-1.5">
                <Calendar className="size-3.5 text-emerald-600" />
                <span>Date of Verification</span>
              </Label>
              <Input
                type="date"
                value={verifyDateInput}
                onChange={(e) => setVerifyDateInput(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Physical Inspection / Admin Notes (Optional)</Label>
              <Textarea
                rows={3}
                value={verifyNotesInput}
                onChange={(e) => setVerifyNotesInput(e.target.value)}
                placeholder="e.g. Premises signage & documents physically verified by field officer"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            {verifyTarget?.currentlyVerified ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={submittingVerify}
                onClick={() => submitVerifyAction(false)}
                className="gap-1.5 cursor-pointer"
              >
                <XCircle className="size-3.5" />
                <span>Revoke Verification</span>
              </Button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setVerifyTarget(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={submittingVerify}
                onClick={() => submitVerifyAction(true)}
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                {submittingVerify ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                <span>{verifyTarget?.currentlyVerified ? "Update Verification Date" : "Mark Physically Verified"}</span>
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
