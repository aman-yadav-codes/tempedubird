"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Check,
  Copy,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/store";
import type { WorkChatAccessMode, WorkChatAccessRequestRow } from "@/lib/db/work-chat";

interface WorkChatAccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: number;
  taskTitle: string;
  onAccessUpdated?: () => void;
}

const MODE_OPTIONS: Array<{
  value: WorkChatAccessMode;
  title: string;
  desc: string;
  icon: typeof Lock;
}> = [
  {
    value: "assigned_only",
    title: "Assigned Only",
    desc: "Only assigned team members, clients, and business owners can view & chat.",
    icon: Lock,
  },
  {
    value: "approval_required",
    title: "Approval Required",
    desc: "Anyone (including customers) can request access via list or link; leader approval required.",
    icon: ShieldCheck,
  },
  {
    value: "anyone_with_link",
    title: "Anyone with Link",
    desc: "Anyone opening the shareable link can view and participate directly without approval.",
    icon: Globe,
  },
];

export function WorkChatAccessDialog({
  open,
  onOpenChange,
  taskId,
  taskTitle,
  onAccessUpdated,
}: WorkChatAccessDialogProps) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [accessMode, setAccessMode] = useState<WorkChatAccessMode>("assigned_only");
  const [shareToken, setShareToken] = useState<string>("");
  const [requests, setRequests] = useState<WorkChatAccessRequestRow[]>([]);

  const loadSettings = useCallback(async () => {
    if (!open || !accessToken || !taskId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/operations/work-chat/access?taskId=${taskId}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load access settings");
      setAccessMode(json.access_mode || "assigned_only");
      setShareToken(json.share_token || "");
      setRequests(json.requests || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load chat access");
    } finally {
      setLoading(false);
    }
  }, [accessToken, open, taskId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const shareUrl =
    typeof window !== "undefined" && shareToken
      ? `${window.location.origin}/chat/${shareToken}`
      : shareToken
        ? `/chat/${shareToken}`
        : "";

  const updateMode = async (nextMode: WorkChatAccessMode) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/operations/work-chat/access", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ taskId, accessMode: nextMode }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update access mode");
      setAccessMode(json.access_mode);
      if (json.share_token) setShareToken(json.share_token);
      toast.success(`Chat access updated to "${nextMode.replace(/_/g, " ")}"`);
      onAccessUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update mode");
    } finally {
      setSaving(false);
    }
  };

  const regenerateLink = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/operations/work-chat/access", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ taskId, regenerateToken: true }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to regenerate link");
      setShareToken(json.share_token || "");
      toast.success("Shareable chat link regenerated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate link");
    } finally {
      setSaving(false);
    }
  };

  const reviewUser = async (userId: number, status: "approved" | "rejected") => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/operations/work-chat/access", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ taskId, action: "review_request", userId, status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to review request");
      setRequests(json.requests || []);
      toast.success(status === "approved" ? "Participant approved" : "Request rejected");
      onAccessUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update request");
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    toast.success("Chat share link copied to clipboard");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-rose-600" />
            Chat Access &amp; Share Link
          </DialogTitle>
          <DialogDescription className="truncate">{taskTitle}</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>Loading access controls...</span>
          </div>
        ) : (
          <div className="space-y-4 py-1">
            {/* Access Mode Selector */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-foreground">Who can access &amp; participate?</div>
              <div className="space-y-2">
                {MODE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = accessMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={saving}
                      onClick={() => void updateMode(opt.value)}
                      className={`w-full text-left p-3 rounded-xl border transition-all flex items-start gap-2.5 cursor-pointer ${
                        active
                          ? "border-rose-500 bg-rose-50/70 dark:bg-rose-950/30"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <Icon className={`size-4 mt-0.5 shrink-0 ${active ? "text-rose-600" : "text-muted-foreground"}`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{opt.title}</span>
                          {active && <Badge className="bg-rose-600 text-white text-[10px] h-4">Active</Badge>}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">{opt.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Shareable Link */}
            {shareUrl && (
              <div className="space-y-1.5 p-3 rounded-xl border bg-muted/20">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">Shareable Chat Link</span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void regenerateLink()}
                    className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <RefreshCw className="size-3" />
                    Reset Link
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <Input readOnly value={shareUrl} className="h-8 text-xs font-mono bg-background" />
                  <Button type="button" size="sm" variant="outline" className="h-8 shrink-0" onClick={() => void copyLink()}>
                    <Copy className="size-3.5 mr-1" />
                    Copy
                  </Button>
                </div>
              </div>
            )}

            {/* Approval Requests & Approved Users */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <UserCheck className="size-3.5 text-rose-600" />
                  Access Requests &amp; Approved Users ({requests.length})
                </span>
              </div>
              {requests.length === 0 ? (
                <div className="text-xs text-muted-foreground text-center py-5 border rounded-xl">
                  No access requests or external participants yet.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {requests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border bg-card text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{req.user_name || req.user_email}</div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {req.user_email} · <span className="capitalize">{req.user_role || "user"}</span>
                          {req.request_note ? ` · "${req.request_note}"` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {req.status === "pending" ? (
                          <>
                            <Button
                              size="sm"
                              className="h-7 px-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                              disabled={saving}
                              onClick={() => void reviewUser(req.user_id, "approved")}
                            >
                              <Check className="size-3.5 mr-1" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-red-600"
                              disabled={saving}
                              onClick={() => void reviewUser(req.user_id, "rejected")}
                            >
                              <X className="size-3.5" />
                            </Button>
                          </>
                        ) : (
                          <>
                            <Badge variant={req.status === "approved" ? "default" : "destructive"} className="text-[10px] uppercase">
                              {req.status}
                            </Badge>
                            {req.status === "approved" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-[11px] text-red-600"
                                disabled={saving}
                                onClick={() => void reviewUser(req.user_id, "rejected")}
                              >
                                Revoke
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
