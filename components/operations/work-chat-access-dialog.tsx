"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  Globe,
  History,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { EmailSettingsPanel } from "@/components/settings/email-settings-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/store";
import { cn } from "@/lib/utils";
import type {
  WorkChatAccessMode,
  WorkChatAccessRequestRow,
  WorkChatInviteRow,
  WorkChatShareRole,
} from "@/lib/db/work-chat";

interface WorkChatAccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: number;
  taskTitle: string;
  onAccessUpdated?: () => void;
}

interface TeamAccessMember {
  id: number;
  name: string;
  email: string;
  role: string;
}

const MODE_OPTIONS: Array<{
  value: WorkChatAccessMode;
  title: string;
  desc: string;
  icon: typeof Lock;
  iconBg: string;
}> = [
  {
    value: "assigned_only",
    title: "Restricted",
    desc: "Only people with access can open with the link",
    icon: Lock,
    iconBg: "bg-muted text-foreground/80",
  },
  {
    value: "approval_required",
    title: "Approval Required",
    desc: "Anyone with the link can request access; approval required",
    icon: ShieldCheck,
    iconBg: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  {
    value: "anyone_with_link",
    title: "Anyone with the link",
    desc: "Anyone with the link can view & chat without approval",
    icon: Globe,
    iconBg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
];

const SHARE_ROLE_OPTIONS: Array<{
  value: WorkChatShareRole;
  label: string;
  desc: string;
}> = [
  {
    value: "viewer",
    label: "Viewer",
    desc: "Can view chat messages only (read-only)",
  },
  {
    value: "commenter",
    label: "Commenter",
    desc: "Can send chat messages & comments only (cannot edit tasks)",
  },
  {
    value: "editor",
    label: "Editor",
    desc: "Full access to chat, add/edit tasks, and deliverables",
  },
];

const AVATAR_TONES = [
  "bg-blue-600 text-white",
  "bg-rose-600 text-white",
  "bg-emerald-600 text-white",
  "bg-amber-600 text-white",
  "bg-indigo-600 text-white",
  "bg-teal-600 text-white",
];

function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function getInitial(name: string): string {
  const clean = name.trim();
  return clean ? clean[0].toUpperCase() : "U";
}

function formatRoleLabel(role?: string | null): string {
  const norm = String(role || "").toLowerCase().trim();
  if (norm === "viewer") return "Viewer";
  if (norm === "commenter" || norm === "commentor") return "Commenter";
  return "Editor";
}

function formatAccessTimestamp(value?: string | null): string {
  if (!value) return "";
  try {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return "";
    return dt.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function WorkChatAccessDialog({
  open,
  onOpenChange,
  taskId,
  taskTitle,
  onAccessUpdated,
}: WorkChatAccessDialogProps) {
  const pathname = usePathname();
  const accessToken = useAuthStore((s) => s.accessToken);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [accessMode, setAccessMode] = useState<WorkChatAccessMode>("assigned_only");
  const [shareToken, setShareToken] = useState<string>("");
  const [requests, setRequests] = useState<WorkChatAccessRequestRow[]>([]);
  const [invites, setInvites] = useState<WorkChatInviteRow[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamAccessMember[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(true);
  const [emailSetupNeeded, setEmailSetupNeeded] = useState<{
    emails: string[];
    role: WorkChatShareRole;
    message: string;
  } | null>(null);

  const [peopleQuery, setPeopleQuery] = useState("");
  const [inviteComposeMode, setInviteComposeMode] = useState(false);
  const [pendingEmails, setPendingEmails] = useState<string[]>([]);
  const [chipDraft, setChipDraft] = useState("");
  const [inviteRole, setInviteRole] = useState<WorkChatShareRole>("editor");
  const [notifyPeople, setNotifyPeople] = useState(true);
  const [inviteMessage, setInviteMessage] = useState("");
  const [sendingInvites, setSendingInvites] = useState(false);
  const [activityFilter, setActivityFilter] = useState<"all" | "pending" | "history">("all");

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
      setRequests(Array.isArray(json.requests) ? json.requests : []);
      setInvites(Array.isArray(json.invites) ? json.invites : []);
      setTeamMembers(Array.isArray(json.team_members) ? json.team_members : []);
      setEmailConfigured(json.email_configured !== false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load chat access");
    } finally {
      setLoading(false);
    }
  }, [accessToken, open, taskId]);

  useEffect(() => {
    if (open) {
      setInviteComposeMode(false);
      setEmailSetupNeeded(null);
      setPendingEmails([]);
      setChipDraft("");
      setInviteRole("editor");
      setNotifyPeople(true);
      setInviteMessage("");
      void loadSettings();
    }
  }, [open, loadSettings]);

  const shareUrl =
    typeof window !== "undefined" && shareToken
      ? `${window.location.origin}/chat/${shareToken}`
      : shareToken
        ? `/chat/${shareToken}`
        : "";

  const activeModeMeta =
    MODE_OPTIONS.find((m) => m.value === accessMode) || MODE_OPTIONS[0];
  const ActiveModeIcon = activeModeMeta.icon;

  const updateMode = async (nextMode: WorkChatAccessMode) => {
    if (nextMode === accessMode) return;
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
      const label = MODE_OPTIONS.find((m) => m.value === nextMode)?.title || nextMode;
      toast.success(`General access updated to "${label}"`);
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
      toast.success("Share link reset");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reset link");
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
      setRequests(Array.isArray(json.requests) ? json.requests : []);
      toast.success(status === "approved" ? "Access granted" : "Access removed");
      onAccessUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update access");
    } finally {
      setSaving(false);
    }
  };

  const updateParticipantRole = async (opts: {
    userId?: number | null;
    email?: string | null;
    chatRole?: WorkChatShareRole;
    revoke?: boolean;
  }) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/operations/work-chat/access", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ taskId, action: "update_role", ...opts }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update role");
      setRequests(Array.isArray(json.requests) ? json.requests : []);
      setInvites(Array.isArray(json.invites) ? json.invites : []);
      toast.success(opts.revoke ? "Access removed" : `Updated role to ${formatRoleLabel(opts.chatRole)}`);
      onAccessUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update role");
    } finally {
      setSaving(false);
    }
  };

  const parseEmails = (raw: string): string[] =>
    raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));

  const handleEnterInviteCompose = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const extracted = parseEmails(peopleQuery);
    if (peopleQuery.trim() && extracted.length === 0) {
      toast.error("Please enter a valid email address");
      return;
    }
    setPendingEmails(Array.from(new Set(extracted)));
    setChipDraft("");
    setPeopleQuery("");
    setInviteComposeMode(true);
  };

  const addChipFromDraft = () => {
    const extracted = parseEmails(chipDraft);
    if (extracted.length > 0) {
      setPendingEmails((prev) => Array.from(new Set([...prev, ...extracted])));
      setChipDraft("");
    }
  };

  const sendInviteRequest = async (
    emails: string[],
    role: WorkChatShareRole,
    notify: boolean,
    msg: string,
  ) => {
    setSendingInvites(true);
    try {
      const res = await fetch("/api/admin/operations/work-chat/access", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          taskId,
          action: "send_invites",
          emails,
          chatRole: role,
          notifyPeople: notify,
          message: msg,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send invitations");
      setRequests(Array.isArray(json.requests) ? json.requests : []);
      setInvites(Array.isArray(json.invites) ? json.invites : []);

      const unconfigured = Array.isArray(json.emailResults)
        ? json.emailResults.find((r: { notConfigured?: boolean }) => r.notConfigured)
        : null;
      const failedMail = Array.isArray(json.emailResults)
        ? json.emailResults.find((r: { sent: boolean; error?: string }) => !r.sent)
        : null;

      if (unconfigured) {
        setEmailConfigured(false);
        setEmailSetupNeeded({ emails, role, message: msg });
        toast.info("Please configure Email / SMTP below (also available in Settings) to send the invitation email.");
        onAccessUpdated?.();
        return;
      }

      if (failedMail) {
        toast.warning(`Access saved, but email delivery failed: ${failedMail.error || "SMTP error"}`);
      } else {
        toast.success(
          notify
            ? `Invitation sent to ${emails.join(", ")} (${formatRoleLabel(role)})`
            : `Added ${emails.join(", ")} (${formatRoleLabel(role)})`,
        );
      }
      setInviteComposeMode(false);
      setEmailSetupNeeded(null);
      setPendingEmails([]);
      setChipDraft("");
      setInviteMessage("");
      onAccessUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send invite");
    } finally {
      setSendingInvites(false);
    }
  };

  const handleSendInvites = async () => {
    const draftEmails = parseEmails(chipDraft);
    const allEmails = Array.from(new Set([...pendingEmails, ...draftEmails]));
    if (allEmails.length === 0) {
      toast.error("Enter at least one valid email address");
      return;
    }
    if (notifyPeople && !emailConfigured) {
      // Save access first, then prompt immediately for Email/SMTP details (mentioning Settings tab)
      await sendInviteRequest(allEmails, inviteRole, true, inviteMessage.trim());
      return;
    }
    await sendInviteRequest(allEmails, inviteRole, notifyPeople, inviteMessage.trim());
  };

  const copyLink = async () => {
    if (!shareUrl) {
      toast.error("Share link is unavailable");
      return;
    }
    await navigator.clipboard.writeText(shareUrl);
    toast.success("Link copied");
  };

  const teamIdSet = useMemo(() => new Set(teamMembers.map((m) => m.id)), [teamMembers]);
  const teamEmailSet = useMemo(
    () => new Set(teamMembers.map((m) => m.email.toLowerCase()).filter(Boolean)),
    [teamMembers],
  );

  const filteredTeam = useMemo(() => {
    const q = peopleQuery.trim().toLowerCase();
    if (!q || q.includes("@")) return teamMembers;
    return teamMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q),
    );
  }, [teamMembers, peopleQuery]);

  const externalRequests = useMemo(() => {
    const inviteEmails = new Set(invites.map((i) => i.email.toLowerCase()));
    const filtered = requests.filter(
      (r) =>
        !teamIdSet.has(Number(r.user_id)) &&
        r.status !== "rejected" &&
        !inviteEmails.has((r.user_email || "").toLowerCase()),
    );
    const q = peopleQuery.trim().toLowerCase();
    if (!q || q.includes("@")) return filtered;
    return filtered.filter(
      (r) =>
        (r.user_name || "").toLowerCase().includes(q) ||
        (r.user_email || "").toLowerCase().includes(q),
    );
  }, [requests, invites, teamIdSet, peopleQuery]);

  const filteredInvites = useMemo(() => {
    const filtered = invites.filter((i) => !teamEmailSet.has(i.email.toLowerCase()));
    const q = peopleQuery.trim().toLowerCase();
    if (!q || q.includes("@")) return filtered;
    return filtered.filter((i) => i.email.toLowerCase().includes(q));
  }, [invites, teamEmailSet, peopleQuery]);

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === "pending"),
    [requests],
  );

  const historyItems = useMemo(() => {
    const items: Array<{
      key: string;
      kind: "request" | "invite";
      name: string;
      email: string;
      status: "approved" | "rejected" | "invited" | "accepted" | "revoked";
      roleLabel: string;
      subtitle: string;
      timestamp: string;
      userId?: number | null;
      via?: string;
    }> = [];

    for (const req of requests) {
      if (req.status === "pending") continue;
      items.push({
        key: `hist-req-${req.id}`,
        kind: "request",
        name: req.user_name || req.user_email || `User #${req.user_id}`,
        email: req.user_email || "",
        status: req.status,
        roleLabel: formatRoleLabel(req.chat_role),
        subtitle:
          req.request_note ||
          (req.access_via === "invite" ? "Invited via email" : req.user_role || "Link access request"),
        timestamp: req.reviewed_at || req.created_at,
        userId: req.user_id,
        via: req.access_via,
      });
    }

    for (const inv of invites) {
      items.push({
        key: `hist-inv-${inv.id}`,
        kind: "invite",
        name: inv.email,
        email: inv.email,
        status: inv.status,
        roleLabel: formatRoleLabel(inv.chat_role),
        subtitle: inv.message ? `"${inv.message}"` : "Email invitation",
        timestamp: inv.accepted_at || inv.updated_at || inv.created_at,
        userId: inv.user_id,
        via: "email_invite",
      });
    }

    items.sort((a, b) => {
      const ta = new Date(a.timestamp || 0).getTime();
      const tb = new Date(b.timestamp || 0).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });

    const q = peopleQuery.trim().toLowerCase();
    if (!q || q.includes("@")) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q),
    );
  }, [requests, invites, peopleQuery]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "max-h-[92dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl shadow-2xl border",
          inviteComposeMode || emailSetupNeeded
            ? "w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] sm:max-w-[560px]"
            : "w-[calc(100vw-1rem)] sm:w-[calc(100vw-2rem)] max-w-[calc(100vw-1rem)] sm:max-w-[920px]",
        )}
      >
        {/* Header */}
        <DialogHeader className="px-4 sm:px-6 py-3.5 sm:py-4 border-b bg-card shrink-0">
          <DialogTitle className="flex flex-wrap items-center justify-between gap-2 text-base sm:text-lg font-semibold text-foreground pr-7 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {inviteComposeMode ? (
                <button
                  type="button"
                  onClick={() => setInviteComposeMode(false)}
                  className="p-1.5 -ml-1.5 rounded-full hover:bg-muted cursor-pointer shrink-0"
                  aria-label="Back to Share overview"
                >
                  <ArrowLeft className="size-4" />
                </button>
              ) : (
                <span className="size-8 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0">
                  <KeyRound className="size-4" />
                </span>
              )}
              <div className="min-w-0">
                <div className="truncate font-bold">Share &lsquo;{taskTitle}&rsquo;</div>
                {!inviteComposeMode && !emailSetupNeeded && (
                  <div className="text-[11px] font-normal text-muted-foreground flex items-center gap-2 flex-wrap">
                    <span>
                      {filteredTeam.length + externalRequests.length + filteredInvites.length} with access
                    </span>
                    <span>•</span>
                    <span className={pendingRequests.length > 0 ? "text-amber-600 font-semibold" : ""}>
                      {pendingRequests.length} pending request{pendingRequests.length === 1 ? "" : "s"}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {!inviteComposeMode && !emailSetupNeeded && shareUrl && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void regenerateLink()}
                title="Reset share link"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border/80 bg-muted/40 hover:bg-muted text-[11px] font-medium text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
              >
                <RefreshCw className="size-3" />
                <span>Reset link</span>
              </button>
            )}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>Loading access settings...</span>
          </div>
        ) : emailSetupNeeded ? (
          <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1 min-h-0">
            <div className="rounded-xl border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-800 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>SMTP / Email Setup Required</span>
                </span>
                <Link
                  href={pathname?.startsWith("/workspace") ? "/workspace/settings?tab=email" : "/admin/settings?tab=email"}
                  onClick={() => onOpenChange(false)}
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline shrink-0"
                >
                  <span>Settings → Email / SMTP</span>
                  <ExternalLink className="size-3" />
                </Link>
              </div>
              <p className="text-amber-900/80 dark:text-amber-200/80 leading-relaxed">
                Access was saved for <strong>{emailSetupNeeded.emails.join(", ")}</strong>, but no SMTP / Email credentials are configured yet. Enter your SMTP, Gmail App Password, or Resend API details below to send the invitation now — these settings are saved in the <strong>Settings → Email / SMTP</strong> tab.
              </p>
            </div>

            <EmailSettingsPanel
              compact
              onSaved={() => {
                setEmailConfigured(true);
                const pending = emailSetupNeeded;
                setEmailSetupNeeded(null);
                if (pending) {
                  void sendInviteRequest(pending.emails, pending.role, true, pending.message);
                }
              }}
            />

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEmailSetupNeeded(null);
                  setInviteComposeMode(false);
                }}
                className="text-xs text-muted-foreground cursor-pointer"
              >
                Skip Email &amp; Keep Access
              </Button>
            </div>
          </div>
        ) : inviteComposeMode ? (
          /* Compose Invite View (Add button click) */
          <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1 min-h-0">
            <div className="flex items-start gap-2.5">
              <div className="flex-1 min-w-0 min-h-11 rounded-md border border-input bg-background px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 focus-within:ring-2 focus-within:ring-blue-500/40 focus-within:border-blue-600">
                {pendingEmails.map((em) => (
                  <span
                    key={em}
                    className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-full border bg-muted/60 text-xs font-medium text-foreground"
                  >
                    <span
                      className={cn(
                        "size-5 rounded-full flex items-center justify-center text-[10px] font-bold",
                        getAvatarTone(em),
                      )}
                    >
                      {getInitial(em)}
                    </span>
                    <span className="truncate max-w-[190px]">{em}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingEmails((prev) => prev.filter((item) => item !== em))
                      }
                      className="text-muted-foreground hover:text-foreground cursor-pointer"
                      aria-label={`Remove ${em}`}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  value={chipDraft}
                  onChange={(e) => setChipDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addChipFromDraft();
                    }
                  }}
                  onBlur={addChipFromDraft}
                  placeholder={pendingEmails.length === 0 ? "Enter email address..." : "Add more emails..."}
                  className="flex-1 min-w-[140px] bg-transparent text-sm outline-none h-7"
                />
              </div>

              {/* Role Dropdown: Viewer / Commenter / Editor */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="h-11 px-3 rounded-md border border-input bg-background hover:bg-muted/50 inline-flex items-center gap-2 text-sm font-medium shrink-0 cursor-pointer"
                  >
                    <span>{formatRoleLabel(inviteRole)}</span>
                    <ChevronDown className="size-4 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60 p-1.5 rounded-xl shadow-lg">
                  {SHARE_ROLE_OPTIONS.map((opt) => (
                    <DropdownMenuItem
                      key={opt.value}
                      onClick={() => setInviteRole(opt.value)}
                      className="flex items-start gap-2.5 py-2 px-2.5 rounded-lg cursor-pointer"
                    >
                      <span className="w-4 pt-0.5 shrink-0 text-blue-600">
                        {inviteRole === opt.value && <Check className="size-4" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium">{opt.label}</div>
                        <div className="text-[11px] text-muted-foreground leading-snug">
                          {opt.desc}
                        </div>
                      </div>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <label className="inline-flex items-center gap-2.5 text-sm font-medium text-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyPeople}
                onChange={(e) => setNotifyPeople(e.target.checked)}
                className="size-4 rounded border-input accent-blue-600 cursor-pointer"
              />
              <span>Notify people</span>
            </label>

            <Textarea
              rows={4}
              value={inviteMessage}
              onChange={(e) => setInviteMessage(e.target.value)}
              placeholder="Message"
              className="resize-none rounded-md text-sm bg-background"
            />

            <div className="pt-1 flex items-center justify-between gap-3">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={!shareUrl}
                onClick={() => void copyLink()}
                title="Copy link"
                className="rounded-full text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Link2 className="size-4" />
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={sendingInvites}
                  onClick={() => setInviteComposeMode(false)}
                  className="rounded-full h-9 px-4 text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={sendingInvites}
                  onClick={() => void handleSendInvites()}
                  className="rounded-full h-9 px-6 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  {sendingInvites && <Loader2 className="size-3.5 mr-1.5 animate-spin" />}
                  <span>Send</span>
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="flex flex-col md:grid md:grid-cols-12 flex-1 min-h-0 overflow-y-auto md:overflow-hidden">
              {/* LEFT COLUMN: Add People, People with Access, General Access */}
              <div className="md:col-span-6 lg:col-span-7 flex flex-col md:min-h-0 p-4 sm:p-5 sm:px-6 space-y-4 md:overflow-y-auto shrink-0 md:shrink min-w-0">
                {/* Top Add / Filter Input */}
                <form onSubmit={handleEnterInviteCompose} className="flex items-center gap-2 shrink-0 min-w-0">
                  <Input
                    value={peopleQuery}
                    onChange={(e) => setPeopleQuery(e.target.value)}
                    placeholder="Add people by email or search access..."
                    className="h-10 rounded-xl text-sm min-w-0 flex-1"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    className="h-10 px-3.5 sm:px-4 rounded-xl shrink-0 bg-rose-600 hover:bg-rose-700 text-white cursor-pointer font-semibold"
                  >
                    <UserPlus className="size-3.5 mr-1.5" />
                    <span>Add</span>
                  </Button>
                </form>

                {/* People with access */}
                <div className="space-y-2 md:flex-1 md:min-h-0 flex flex-col min-w-0">
                  <div className="flex items-center justify-between shrink-0 gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 min-w-0">
                      <Users className="size-3.5 text-primary shrink-0" />
                      <span className="truncate">People with access</span>
                    </span>
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {filteredTeam.length + externalRequests.filter((r) => r.status === "approved").length + filteredInvites.length} active
                    </span>
                  </div>

                  <div className="max-h-[220px] md:flex-1 md:min-h-[140px] md:max-h-[290px] overflow-y-auto pr-1 divide-y divide-border/40">
                    {filteredInvites.map((inv) => (
                      <div
                        key={`inv-${inv.id}`}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={cn(
                              "size-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0",
                              getAvatarTone(inv.email),
                            )}
                          >
                            {getInitial(inv.email)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground truncate flex items-center gap-1.5">
                              <span className="truncate">{inv.email}</span>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] h-4 px-1.5 shrink-0",
                                  inv.status === "accepted"
                                    ? "border-emerald-500/40 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/30"
                                    : "border-amber-500/40 text-amber-700 bg-amber-50 dark:bg-amber-950/30",
                                )}
                              >
                                {inv.status === "accepted" ? "Accepted" : "Invited"}
                              </Badge>
                            </div>
                            {inv.message && (
                              <div className="text-xs text-muted-foreground truncate">
                                &ldquo;{inv.message}&rdquo;
                              </div>
                            )}
                          </div>
                        </div>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              disabled={saving}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:bg-muted/80 hover:text-foreground shrink-0 cursor-pointer"
                            >
                              <span>{formatRoleLabel(inv.chat_role)}</span>
                              <ChevronDown className="size-3.5" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            {SHARE_ROLE_OPTIONS.map((opt) => (
                              <DropdownMenuItem
                                key={opt.value}
                                onClick={() =>
                                  void updateParticipantRole({
                                    email: inv.email,
                                    userId: inv.user_id,
                                    chatRole: opt.value,
                                  })
                                }
                                className="justify-between cursor-pointer text-xs"
                              >
                                <span>{opt.label}</span>
                                {inv.chat_role === opt.value && <Check className="size-3.5 text-blue-600" />}
                              </DropdownMenuItem>
                            ))}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() =>
                                void updateParticipantRole({
                                  email: inv.email,
                                  userId: inv.user_id,
                                  revoke: true,
                                })
                              }
                              className="text-rose-600 focus:text-rose-600 cursor-pointer text-xs"
                            >
                              Remove access
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    ))}

                    {externalRequests
                      .filter((req) => req.status === "approved")
                      .map((req) => {
                        const displayName = req.user_name || req.user_email || `User #${req.user_id}`;
                        return (
                          <div
                            key={`req-${req.id}`}
                            className="flex items-center justify-between gap-3 py-2.5"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={cn(
                                  "size-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0",
                                  getAvatarTone(displayName),
                                )}
                              >
                                {getInitial(displayName)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-foreground truncate flex items-center gap-1.5">
                                  <span className="truncate">{displayName}</span>
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] h-4 px-1.5 border-emerald-500/40 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 shrink-0"
                                  >
                                    Approved
                                  </Badge>
                                </div>
                                <div className="text-xs text-muted-foreground truncate">
                                  {req.user_email}
                                  {req.request_note ? ` · "${req.request_note}"` : ""}
                                </div>
                              </div>
                            </div>

                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  disabled={saving}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:bg-muted/80 hover:text-foreground shrink-0 cursor-pointer"
                                >
                                  <span>{formatRoleLabel(req.chat_role)}</span>
                                  <ChevronDown className="size-3.5" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                {SHARE_ROLE_OPTIONS.map((opt) => (
                                  <DropdownMenuItem
                                    key={opt.value}
                                    onClick={() =>
                                      void updateParticipantRole({
                                        userId: req.user_id,
                                        email: req.user_email,
                                        chatRole: opt.value,
                                      })
                                    }
                                    className="justify-between cursor-pointer text-xs"
                                  >
                                    <span>{opt.label}</span>
                                    {formatRoleLabel(req.chat_role) === opt.label && (
                                      <Check className="size-3.5 text-blue-600" />
                                    )}
                                  </DropdownMenuItem>
                                ))}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => void reviewUser(req.user_id, "rejected")}
                                  className="text-rose-600 focus:text-rose-600 cursor-pointer text-xs"
                                >
                                  Remove access
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        );
                      })}

                    {filteredTeam.map((member) => (
                      <div
                        key={`team-${member.id}`}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={cn(
                              "size-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0",
                              getAvatarTone(member.name),
                            )}
                          >
                            {getInitial(member.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground truncate">
                              {member.name}
                            </div>
                            {member.email && (
                              <div className="text-xs text-muted-foreground truncate">
                                {member.email}
                              </div>
                            )}
                          </div>
                        </div>
                        <Badge
                          variant="secondary"
                          className="text-[11px] font-medium text-muted-foreground bg-muted/60 shrink-0"
                        >
                          {member.role}
                        </Badge>
                      </div>
                    ))}

                    {filteredTeam.length === 0 &&
                      externalRequests.filter((r) => r.status === "approved").length === 0 &&
                      filteredInvites.length === 0 && (
                        <div className="py-6 text-center text-xs text-muted-foreground">
                          No matching people with access yet.
                        </div>
                      )}
                  </div>
                </div>

                {/* General access */}
                <div className="space-y-2 pt-1 shrink-0">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    General access
                  </div>
                  <div className="rounded-xl border border-border/70 bg-muted/40 px-3.5 py-3 flex items-center gap-3">
                    <div
                      className={cn(
                        "size-9 rounded-full flex items-center justify-center shrink-0",
                        activeModeMeta.iconBg,
                      )}
                    >
                      <ActiveModeIcon className="size-4" />
                    </div>

                    <div className="flex-1 min-w-0 space-y-0.5">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            disabled={saving}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 -ml-2 rounded-md text-sm font-semibold text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <span>{activeModeMeta.title}</span>
                            <ChevronDown className="size-4 text-muted-foreground" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-64 p-1.5 rounded-xl shadow-lg">
                          {MODE_OPTIONS.map((opt) => {
                            const selected = accessMode === opt.value;
                            return (
                              <DropdownMenuItem
                                key={opt.value}
                                onClick={() => void updateMode(opt.value)}
                                className="flex items-start gap-2.5 py-2 px-2.5 rounded-lg cursor-pointer"
                              >
                                <span className="w-4 pt-0.5 shrink-0 text-primary">
                                  {selected && <Check className="size-4" />}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-sm font-medium leading-tight">
                                    {opt.title}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                                    {opt.desc}
                                  </div>
                                </div>
                              </DropdownMenuItem>
                            );
                          })}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <p className="text-xs text-muted-foreground leading-snug">
                        {activeModeMeta.desc}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: Access Requests & History */}
              <div className="md:col-span-6 lg:col-span-5 border-t md:border-t-0 md:border-l border-border bg-muted/20 flex flex-col md:min-h-0 p-4 sm:p-5 space-y-4 md:overflow-y-auto shrink-0 md:shrink min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <History className="size-4 text-rose-600 shrink-0" />
                    <span className="text-sm font-bold text-foreground truncate">
                      Access Requests &amp; History
                    </span>
                  </div>

                  <div className="inline-flex items-center rounded-lg border bg-background p-0.5 text-[11px] font-semibold shrink-0 max-w-full overflow-x-auto no-scrollbar">
                    {(["all", "pending", "history"] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setActivityFilter(tab)}
                        className={cn(
                          "px-2 py-1 rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap",
                          activityFilter === tab
                            ? "bg-primary text-primary-foreground shadow-2xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {tab === "pending"
                          ? `Pending (${pendingRequests.length})`
                          : tab === "history"
                            ? `History (${historyItems.length})`
                            : "All"}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Pending Requests */}
                {(activityFilter === "all" || activityFilter === "pending") && (
                  <div className="space-y-2 shrink-0">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <UserCheck className="size-3.5 text-amber-600" />
                        <span>Pending Requests ({pendingRequests.length})</span>
                      </span>
                    </div>

                    {pendingRequests.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border bg-background/60 px-3.5 py-4 text-center text-xs text-muted-foreground">
                        No pending access requests right now.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {pendingRequests.map((req) => {
                          const displayName = req.user_name || req.user_email || `User #${req.user_id}`;
                          return (
                            <div
                              key={`pending-${req.id}`}
                              className="rounded-xl border border-amber-300/60 bg-background p-3 shadow-2xs space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className={cn(
                                      "size-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0",
                                      getAvatarTone(displayName),
                                    )}
                                  >
                                    {getInitial(displayName)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-foreground truncate">
                                      {displayName}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground truncate">
                                      {req.user_email || req.user_role}
                                    </div>
                                  </div>
                                </div>
                                <Badge className="text-[9px] bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 shrink-0">
                                  Pending
                                </Badge>
                              </div>

                              {req.request_note && (
                                <p className="text-[11px] text-muted-foreground bg-muted/40 rounded-lg px-2.5 py-1.5 italic">
                                  &ldquo;{req.request_note}&rdquo;
                                </p>
                              )}

                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                                  <Clock className="size-3" />
                                  <span>{formatAccessTimestamp(req.created_at) || "Just now"}</span>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2.5 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50 cursor-pointer"
                                    disabled={saving}
                                    onClick={() => void reviewUser(req.user_id, "rejected")}
                                  >
                                    Decline
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                    disabled={saving}
                                    onClick={() => void reviewUser(req.user_id, "approved")}
                                  >
                                    <Check className="size-3 mr-1" />
                                    Approve
                                  </Button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* History List */}
                {(activityFilter === "all" || activityFilter === "history") && (
                  <div className="space-y-2 md:flex-1 md:min-h-0 flex flex-col">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                      Access History ({historyItems.length})
                    </div>

                    {historyItems.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border bg-background/60 px-3.5 py-5 text-center text-xs text-muted-foreground">
                        Approved, rejected, and invite activity will appear here.
                      </div>
                    ) : (
                      <div className="space-y-2 md:flex-1 overflow-y-auto pr-0.5 max-h-[260px] md:max-h-[300px]">
                        {historyItems.map((item) => (
                          <div
                            key={item.key}
                            className="rounded-xl border border-border/70 bg-background px-3 py-2.5 flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={cn(
                                  "size-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0",
                                  getAvatarTone(item.name),
                                )}
                              >
                                {getInitial(item.name)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-foreground truncate">
                                  {item.name}
                                </div>
                                <div className="text-[10px] text-muted-foreground truncate">
                                  {item.roleLabel} · {item.subtitle}
                                </div>
                                {item.timestamp && (
                                  <div className="text-[10px] text-muted-foreground/80 flex items-center gap-1 mt-0.5">
                                    <Clock className="size-2.5" />
                                    <span>{formatAccessTimestamp(item.timestamp)}</span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <Badge
                                variant={
                                  item.status === "rejected" || item.status === "revoked"
                                    ? "destructive"
                                    : "outline"
                                }
                                className={cn(
                                  "text-[9px] px-1.5 py-0 uppercase",
                                  (item.status === "approved" || item.status === "accepted") &&
                                    "border-emerald-500/40 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/30",
                                  item.status === "invited" &&
                                    "border-amber-500/40 text-amber-700 bg-amber-50 dark:bg-amber-950/30",
                                )}
                              >
                                {item.status}
                              </Badge>

                              {item.kind === "request" && item.userId && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    void reviewUser(
                                      item.userId!,
                                      item.status === "rejected" ? "approved" : "rejected",
                                    )
                                  }
                                  className="text-[10px] font-semibold text-primary hover:underline cursor-pointer disabled:opacity-50"
                                >
                                  {item.status === "rejected" ? "Approve again" : "Revoke"}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t bg-card flex items-center justify-between gap-3 shrink-0">
              <Button
                type="button"
                variant="outline"
                disabled={!shareUrl || saving}
                onClick={() => void copyLink()}
                className="rounded-full h-9 px-4 text-xs font-semibold gap-1.5 border-primary/40 text-primary hover:bg-primary/5 cursor-pointer"
              >
                <Link2 className="size-4" />
                <span>Copy link</span>
              </Button>

              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                className="rounded-full h-9 px-6 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                Done
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
