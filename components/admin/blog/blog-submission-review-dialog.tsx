"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Globe,
  EyeOff,
  Star,
  Sparkles,
  CreditCard,
  Clock,
  ShieldCheck,
  ExternalLink,
  History,
  Loader2,
  Edit3,
  Building2,
  Link as LinkIcon,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export type PromotionPackageRow = {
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
  is_active: boolean;
};

export type BlogSubmissionReviewDialogProps = {
  articleId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accessToken?: string | null;
  isPlatformAdmin: boolean;
  packages: PromotionPackageRow[];
  onRefresh: () => Promise<void> | void;
  onOpenEdit: (post: any) => void;
};

export function BlogSubmissionReviewDialog({
  articleId,
  open,
  onOpenChange,
  accessToken,
  isPlatformAdmin,
  packages,
  onRefresh,
  onOpenEdit,
}: BlogSubmissionReviewDialogProps) {
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const [post, setPost] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [selectedPkgId, setSelectedPkgId] = useState<string>("");
  const [extendDays, setExtendDays] = useState("30");
  const [paymentNote, setPaymentNote] = useState("");

  const loadDetail = async () => {
    if (!articleId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/content/blog/${articleId}`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load article details");
      setPost(json.data);
      setPayments(json.payments || []);
      setAuditLogs(json.auditLogs || []);
      setSelectedPkgId(json.data?.promotion_package_id ? String(json.data.promotion_package_id) : "");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load article");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && articleId) {
      setShowRejectBox(false);
      setRejectReason("");
      setPaymentNote("");
      void loadDetail();
    }
  }, [open, articleId]);

  const runAction = async (action: string, extra?: Record<string, unknown>) => {
    if (!articleId) return;
    setActing(action);
    try {
      const res = await fetch(`/api/admin/content/blog/${articleId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ action, ...extra }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Action failed");
      toast.success(`Action "${action.replace(/_/g, " ")}" completed`);
      await loadDetail();
      await onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to perform action");
    } finally {
      setActing(null);
    }
  };

  const handleVerifyPayment = async (status: "paid" | "failed" | "refunded" | "pending") => {
    if (!articleId) return;
    setActing(`payment_${status}`);
    try {
      const res = await fetch(`/api/payments/article-promotion/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          article_id: articleId,
          payment_id: payments[0]?.id || undefined,
          status,
          notes: paymentNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update payment status");
      toast.success(`Payment status marked as ${status.toUpperCase()}`);
      setPaymentNote("");
      await loadDetail();
      await onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update payment status");
    } finally {
      setActing(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-black">
            <FileText className="size-5 text-primary" />
            <span>Article Review, Approval &amp; Promotion Controls</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Inspect full contributor submission details, verify payment records, approve/activate publication, and control sponsored placement.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-14 gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>Loading full article dossier...</span>
          </div>
        ) : !post ? (
          <p className="text-sm text-muted-foreground text-center py-8">Article not loaded.</p>
        ) : (
          <div className="space-y-6">
            {/* Status Badges Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-muted/40 border">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-xs font-bold">
                  {post.submission_source === "user_submitted" ? "User Submitted" : "Admin Created"}
                </Badge>
                <Badge variant="secondary" className="text-xs font-bold">
                  Type: {post.submission_type === "paid" ? "Paid Promotion" : "Free Article"}
                </Badge>
                <Badge
                  className={`text-xs font-bold ${
                    post.article_status === "active"
                      ? "bg-emerald-500/15 text-emerald-700 border-emerald-500/30"
                      : post.article_status === "approved"
                      ? "bg-sky-500/15 text-sky-700 border-sky-500/30"
                      : post.article_status === "pending_review"
                      ? "bg-amber-500/15 text-amber-700 border-amber-500/30"
                      : post.article_status === "rejected"
                      ? "bg-rose-500/15 text-rose-700 border-rose-500/30"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  Article: {String(post.article_status || post.status).replace(/_/g, " ").toUpperCase()}
                </Badge>
                <Badge
                  variant="outline"
                  className={`text-xs font-bold ${
                    post.payment_status === "paid"
                      ? "border-emerald-400 text-emerald-700 bg-emerald-50"
                      : post.payment_status === "pending"
                      ? "border-amber-400 text-amber-700 bg-amber-50"
                      : ""
                  }`}
                >
                  Payment: {String(post.payment_status || "not_required").replace(/_/g, " ").toUpperCase()}
                </Badge>
                <Badge
                  variant="outline"
                  className={`text-xs font-bold ${
                    post.promotion_status === "active"
                      ? "border-purple-400 text-purple-700 bg-purple-50"
                      : ""
                  }`}
                >
                  Promotion: {String(post.promotion_status || "not_promoted").replace(/_/g, " ").toUpperCase()}
                </Badge>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenEdit(post);
                  }}
                  className="text-xs h-8 gap-1.5"
                >
                  <Edit3 className="size-3.5" /> Edit Content
                </Button>
                {post.article_status === "active" && (
                  <Button asChild type="button" size="sm" variant="outline" className="text-xs h-8 gap-1">
                    <a href={`/blogs/${post.slug || post.id}`} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-3.5" /> Live View
                    </a>
                  </Button>
                )}
              </div>
            </div>

            {/* Platform Admin Editorial Action Bar */}
            {isPlatformAdmin && (
              <Card className="p-4 border-primary/20 bg-primary/5 space-y-3">
                <p className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <ShieldCheck className="size-4" />
                  <span>Editorial &amp; Publication Actions (Approval &amp; Activation Separate)</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(acting) || post.article_status === "approved" || post.article_status === "active"}
                    onClick={() => void runAction("approve")}
                    className="text-xs h-8 gap-1.5 border-sky-400 text-sky-700 hover:bg-sky-50"
                  >
                    <CheckCircle2 className="size-3.5" /> Approve Only (Stay Hidden Until Activated)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={Boolean(acting) || post.article_status === "rejected" || post.article_status === "active"}
                    onClick={() => void runAction("activate")}
                    className="text-xs h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <Globe className="size-3.5" /> Activate &amp; Publish Live
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(acting) || post.article_status === "inactive"}
                    onClick={() => void runAction("deactivate")}
                    className="text-xs h-8 gap-1.5"
                  >
                    <EyeOff className="size-3.5" /> Deactivate / Unpublish
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(acting)}
                    onClick={() => setShowRejectBox((v) => !v)}
                    className="text-xs h-8 gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-50"
                  >
                    <XCircle className="size-3.5" /> Reject
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(acting)}
                    onClick={() => void runAction("toggle_featured")}
                    className="text-xs h-8 gap-1.5"
                  >
                    <Star className={`size-3.5 ${post.is_featured ? "fill-amber-400 text-amber-500" : ""}`} />
                    {post.is_featured ? "Unmark Featured" : "Mark Featured"}
                  </Button>
                </div>

                {showRejectBox && (
                  <div className="p-3 rounded-lg border border-rose-200 bg-white space-y-2">
                    <Label className="text-xs font-bold text-rose-700">Rejection Reason *</Label>
                    <Textarea
                      rows={2}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Explain why this article was rejected (visible to contributor in their dashboard)..."
                      className="text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <Button type="button" size="sm" variant="ghost" onClick={() => setShowRejectBox(false)} className="text-xs h-7">
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={Boolean(acting)}
                        onClick={() => {
                          void runAction("reject", { reason: rejectReason });
                          setShowRejectBox(false);
                        }}
                        className="text-xs h-7"
                      >
                        Confirm Rejection
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            )}

            {/* Paid Promotion & Payment Verification Section */}
            {isPlatformAdmin && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card className="p-4 space-y-3 border-amber-200/80 bg-amber-50/30">
                  <p className="text-xs font-black uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                    <CreditCard className="size-4" />
                    <span>Payment Verification &amp; Ledger</span>
                  </p>
                  {payments.length > 0 ? (
                    <div className="space-y-1.5 text-xs">
                      <p>
                        <strong>Amount:</strong> {payments[0].currency} {Number(payments[0].amount || 0).toLocaleString()}
                      </p>
                      <p>
                        <strong>Method / Provider:</strong> {payments[0].payment_method} ({payments[0].gateway_provider || "Standard"})
                      </p>
                      {payments[0].gateway_order_id && (
                        <p className="font-mono text-[11px] text-muted-foreground">
                          Order Ref: {payments[0].gateway_order_id}
                        </p>
                      )}
                      {payments[0].reference_number && (
                        <p className="font-semibold text-foreground">
                          UTR / Transaction Ref: {payments[0].reference_number}
                        </p>
                      )}
                      {payments[0].proof_url && (
                        <a
                          href={payments[0].proof_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary underline font-semibold inline-flex items-center gap-1"
                        >
                          View Uploaded Proof <ExternalLink className="size-3" />
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">No paid promotion payment record attached.</p>
                  )}

                  <div className="space-y-2 pt-1 border-t">
                    <Input
                      value={paymentNote}
                      onChange={(e) => setPaymentNote(e.target.value)}
                      placeholder="Verification note / bank reference..."
                      className="text-xs h-8 bg-white"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        disabled={Boolean(acting) || post.payment_status === "paid"}
                        onClick={() => void handleVerifyPayment("paid")}
                        className="text-[11px] h-7 bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        Verify &amp; Mark Paid
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(acting)}
                        onClick={() => void handleVerifyPayment("failed")}
                        className="text-[11px] h-7 text-rose-700 border-rose-300"
                      >
                        Mark Failed
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(acting)}
                        onClick={() => void handleVerifyPayment("refunded")}
                        className="text-[11px] h-7"
                      >
                        Mark Refunded
                      </Button>
                    </div>
                  </div>
                </Card>

                <Card className="p-4 space-y-3 border-purple-200/80 bg-purple-50/30">
                  <p className="text-xs font-black uppercase tracking-wider text-purple-800 flex items-center gap-1.5">
                    <Sparkles className="size-4" />
                    <span>Paid Promotion Controls</span>
                  </p>
                  <div className="space-y-1 text-xs">
                    <p>
                      <strong>Package:</strong> {post.promotion_package_name || "None assigned"}
                    </p>
                    <p>
                      <strong>Placement:</strong> {post.promotion_placement || "Standard"}
                    </p>
                    {post.promotion_expires_at && (
                      <p className="flex items-center gap-1 text-muted-foreground">
                        <Clock className="size-3.5" />
                        <span>
                          Expires: {new Date(post.promotion_expires_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Select value={selectedPkgId} onValueChange={setSelectedPkgId}>
                      <SelectTrigger className="h-8 text-xs bg-white flex-1">
                        <SelectValue placeholder="Choose package..." />
                      </SelectTrigger>
                      <SelectContent>
                        {packages.map((p) => (
                          <SelectItem key={p.id} value={String(p.id)}>
                            {p.name} ({p.currency} {Number(p.price)} / {p.duration_days}d)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!selectedPkgId || Boolean(acting)}
                      onClick={() => void runAction("change_promotion_package", { package_id: Number(selectedPkgId) })}
                      className="text-xs h-8"
                    >
                      Assign
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(acting) || post.article_status === "rejected"}
                      onClick={() =>
                        void runAction("enable_promotion", {
                          package_id: selectedPkgId ? Number(selectedPkgId) : undefined,
                          allow_complimentary: post.payment_status !== "paid",
                        })
                      }
                      className="text-[11px] h-7 bg-purple-600 hover:bg-purple-700 text-white"
                    >
                      {post.payment_status === "paid" ? "Activate Promotion" : "Enable Promotion (Admin Override)"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(acting) || post.promotion_status !== "active"}
                      onClick={() => void runAction("disable_promotion")}
                      className="text-[11px] h-7"
                    >
                      Disable Promotion
                    </Button>
                    <div className="inline-flex items-center gap-1">
                      <Input
                        type="number"
                        value={extendDays}
                        onChange={(e) => setExtendDays(e.target.value)}
                        className="w-16 h-7 text-[11px] bg-white"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(acting)}
                        onClick={() => void runAction("extend_promotion", { extend_days: Number(extendDays) || 30 })}
                        className="text-[11px] h-7"
                      >
                        Extend (d)
                      </Button>
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {/* Author & Contributor Metadata */}
            <Card className="p-4 space-y-2 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Author &amp; Role</span>
                  <span className="font-bold text-foreground">
                    {post.author_name || "Unknown"} ({post.contributor_role || post.author_role || "User"})
                  </span>
                  {post.contributor_email && (
                    <span className="block text-[11px] text-muted-foreground">{post.contributor_email}</span>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Company / Website</span>
                  <span className="font-semibold flex items-center gap-1">
                    <Building2 className="size-3.5 text-primary" />
                    {post.company_name || "Not specified"}
                  </span>
                  {post.website_url && (
                    <a
                      href={post.website_url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-primary hover:underline inline-flex items-center gap-1 mt-0.5"
                    >
                      <LinkIcon className="size-3" /> {post.website_url}
                    </a>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Declaration &amp; Category</span>
                  <span className="font-semibold block">{post.category}{post.sub_category ? ` → ${post.sub_category}` : ""}</span>
                  <span className="text-[11px] text-emerald-700 font-semibold">
                    {post.declaration_accepted ? "✓ Guidelines & Originality Accepted" : "Admin Entry"}
                  </span>
                </div>
              </div>
              {post.author_bio && (
                <p className="text-xs text-muted-foreground pt-2 border-t">
                  <strong>Author Bio:</strong> {post.author_bio}
                </p>
              )}
              {post.rejected_reason && (
                <p className="text-xs text-rose-700 bg-rose-50 p-2 rounded border border-rose-200 mt-1">
                  <strong>Rejection Reason:</strong> {post.rejected_reason}
                </p>
              )}
            </Card>

            {/* Article Full Content Preview */}
            <Card className="p-5 space-y-4">
              {post.cover_image && (
                <img
                  src={post.cover_image}
                  alt={post.title}
                  className="w-full max-h-72 object-cover rounded-xl border"
                />
              )}
              <div>
                <h2 className="text-xl font-black text-foreground">{post.title}</h2>
                {post.summary && (
                  <p className="text-sm text-muted-foreground mt-1 italic">{post.summary}</p>
                )}
              </div>
              <div
                className="prose prose-sm max-w-none border-t pt-4"
                dangerouslySetInnerHTML={{
                  __html: post.content_html || "<p>No HTML body content saved.</p>",
                }}
              />
              {post.references_text && (
                <div className="pt-3 border-t text-xs text-muted-foreground">
                  <strong>References / Sources:</strong>
                  <p className="whitespace-pre-line mt-1">{post.references_text}</p>
                </div>
              )}
            </Card>

            {/* Admin Audit History */}
            <Card className="p-4 space-y-2.5">
              <p className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <History className="size-3.5" />
                <span>Administrative Audit Trail ({auditLogs.length})</span>
              </p>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No audit entries logged yet.</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {auditLogs.map((log: any) => (
                    <div key={log.id} className="text-xs flex items-start justify-between gap-3 border-b pb-2 last:border-0">
                      <div>
                        <span className="font-bold text-foreground">{log.action.replace(/_/g, " ").toUpperCase()}</span>
                        <span className="text-muted-foreground"> by {log.actor_name || "Admin"} ({log.actor_role || "role"})</span>
                        {log.notes && <p className="text-[11px] text-muted-foreground mt-0.5">{log.notes}</p>}
                      </div>
                      <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
