"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  Briefcase,
  Building2,
  Check,
  CheckSquare,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  Globe,
  Image as ImageIcon,
  Languages,
  LayoutDashboard,
  Loader2,
  Lock,
  LogIn,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Square,
  Store,
  Trash2,
  TrendingUp,
  Upload,
  User,
  UserCheck,
  Users,
  UsersRound,
  Volume2,
  X,
} from "lucide-react";
import { useAuthStore, useUIStore } from "@/store";
import { AppSidebar } from "@/components/app-sidebar";
import { AdminActiveTaskWidget } from "@/components/admin-active-task-widget";
import { AdminUserProfileMenu } from "@/components/admin-user-profile-menu";
import { AuthModalDialog } from "@/components/auth/auth-modal-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatIndianRelativeTime } from "@/lib/format-time";
import { toRoleRoutePath } from "@/lib/auth/role-routes";
import type { WorkChatShareRole, WorkSubTaskItem } from "@/lib/db/work-chat";

interface SharedChatMessage {
  id: number;
  sender_id: number;
  sender_name: string;
  sender_role: string;
  message: string;
  sub_task_id?: string | null;
  sub_task_title?: string | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
  created_at: string;
}

interface SharedChatInfo {
  task_id: number;
  title: string;
  status: string;
  urgency?: string;
  access_mode: "assigned_only" | "approval_required" | "anyone_with_link";
  client_name: string | null;
  assigned_employee_name?: string | null;
  project_leader_name: string | null;
  currency?: string | null;
}

interface PendingInviteInfo {
  email: string;
  chat_role: WorkChatShareRole;
  message: string | null;
}

const TRANSLATE_LANGUAGES = [
  { code: "hi", label: "Hindi", speechLang: "hi-IN" },
  { code: "de", label: "German", speechLang: "de-DE" },
  { code: "fr", label: "French", speechLang: "fr-FR" },
  { code: "it", label: "Italian", speechLang: "it-IT" },
  { code: "en", label: "English", speechLang: "en-IN" },
] as const;

const STATUS_STYLE_MAP: Record<string, string> = {
  pending: "bg-slate-100 text-slate-700 border-slate-200",
  in_progress: "bg-blue-50 text-blue-700 border-blue-200",
  under_review: "bg-amber-50 text-amber-700 border-amber-200",
  rework: "bg-rose-50 text-rose-700 border-rose-200",
  recheck: "bg-rose-50 text-rose-700 border-rose-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  on_hold: "bg-orange-50 text-orange-700 border-orange-200",
  cancelled: "bg-neutral-100 text-neutral-500 border-neutral-200",
};

const RESTRICTED_SIDEBAR_ITEMS = [
  { title: "Dashboard", icon: LayoutDashboard },
  { title: "My Profile", icon: UserCheck },
  { title: "SEO & Marketing", icon: TrendingUp },
  { title: "Roles & Permissions", icon: Shield },
  { title: "Manage Staff", icon: UsersRound },
  { title: "Finance", icon: CreditCard },
  { title: "Sales", icon: FolderKanban },
  { title: "Details Information", icon: Building2 },
  { title: "Settings", icon: Settings },
] as const;

function getInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("") || "G"
  );
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatCreatedOnDate(value: string | null | undefined): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function isImageAttachment(url?: string | null, type?: string | null): boolean {
  if (type && (type.startsWith("image/") || /^(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(type.trim()))) {
    return true;
  }
  if (!url) return false;
  return /\.(png|jpe?g|webp|gif|svg|avif|bmp)(\?|$)/i.test(url);
}

function extractClipboardImageFile(clipboardData: DataTransfer | null): File | null {
  if (!clipboardData) return null;
  let rawFile: File | null = null;
  for (const item of Array.from(clipboardData.items || [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      rawFile = item.getAsFile();
      if (rawFile) break;
    }
  }
  if (!rawFile) {
    rawFile =
      Array.from(clipboardData.files || []).find(
        (f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(f.name),
      ) || null;
  }
  if (!rawFile) return null;
  if (!rawFile.name || /^image\.(png|jpe?g|webp|gif|bmp)$/i.test(rawFile.name)) {
    const ext = rawFile.type.split("/")[1]?.replace("jpeg", "jpg").replace("+xml", "") || "png";
    return new File([rawFile], `pasted-image-${Date.now()}.${ext}`, {
      type: rawFile.type || `image/${ext}`,
    });
  }
  return rawFile;
}

function GuestRestrictedSidebar({
  chatTitle,
  onRequireSignIn,
}: {
  chatTitle?: string | null;
  onRequireSignIn: () => void;
}) {
  return (
    <Sidebar collapsible="icon" className="border-r border-slate-200 bg-white">
      <SidebarHeader className="p-3 border-b border-slate-100 space-y-2">
        <div className="flex items-center gap-2.5 px-1.5 py-1">
          <div className="size-8 rounded-lg bg-rose-600 text-white font-black text-xs flex items-center justify-center shrink-0">
            1
          </div>
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <p className="text-xs font-extrabold text-slate-900 truncate">Shared Workspace</p>
            <p className="text-[10px] text-slate-500 truncate">Guest Session • Limited</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRequireSignIn}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-700 text-xs font-bold hover:bg-rose-100/70 transition-colors cursor-pointer group-data-[collapsible=icon]:hidden"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Store className="size-3.5 shrink-0" />
            <span>Store Front</span>
          </span>
          <Lock className="size-3 shrink-0 opacity-75" />
        </button>
      </SidebarHeader>

      <SidebarContent className="py-2">
        <SidebarGroup>
          <SidebarGroupLabel className="text-[11px] font-semibold text-slate-400">
            Workspace
          </SidebarGroupLabel>
          <SidebarMenu>
            {/* Operations -> Shared Work Chat unlocked, other operations locked */}
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive
                tooltip="Operations — Shared Work Chat"
                className="bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100/70"
              >
                <Briefcase className="size-4 text-rose-600 shrink-0" />
                <span className="flex-1 truncate">Operations</span>
                <ChevronRight className="size-3.5 rotate-90 text-rose-500" />
              </SidebarMenuButton>
              <SidebarMenuSub>
                <SidebarMenuSubItem>
                  <SidebarMenuSubButton isActive className="bg-rose-100/80 text-rose-700 font-bold">
                    <MessageSquare className="size-3.5 text-rose-600 shrink-0" />
                    <span className="truncate">{chatTitle || "Shared Work Chat"}</span>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
                <SidebarMenuSubItem>
                  <SidebarMenuSubButton
                    asChild
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <button type="button" onClick={onRequireSignIn} className="w-full flex items-center gap-2">
                      <CheckSquare className="size-3.5 shrink-0" />
                      <span className="flex-1 text-left truncate">Task Management</span>
                      <Lock className="size-3 shrink-0 opacity-70" />
                    </button>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              </SidebarMenuSub>
            </SidebarMenuItem>

            {/* All other protected workspace modules are restricted until login */}
            {RESTRICTED_SIDEBAR_ITEMS.map((item) => (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  tooltip={`${item.title} (Sign in required)`}
                  onClick={onRequireSignIn}
                  className="text-slate-400 hover:text-slate-700 hover:bg-slate-100/70 cursor-pointer"
                >
                  <item.icon className="size-4 shrink-0" />
                  <span className="flex-1 truncate">{item.title}</span>
                  <Lock className="size-3 shrink-0 opacity-75" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-3 border-t border-slate-100 group-data-[collapsible=icon]:hidden">
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
            <Lock className="size-3.5 shrink-0" />
            <span>Login Required</span>
          </div>
          <p className="text-[10px] text-amber-800/90 leading-relaxed">
            Workspace menus, tasks board, and other chats are restricted until you sign in.
          </p>
          <Button
            type="button"
            size="sm"
            onClick={onRequireSignIn}
            className="w-full h-7 text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
          >
            <LogIn className="size-3 mr-1" />
            Sign In to Unlock
          </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}

function SharedWorkChatContent() {
  const params = useParams<{ token: string }>();
  const searchParams = useSearchParams();
  const token = String(params?.token || "");
  const inviteToken = searchParams.get("invite")?.trim() || "";
  const accessToken = useAuthStore((s) => s.accessToken);
  const storeUser = useAuthStore((s) => s.user);
  const { sidebarOpen, setSidebarOpen } = useUIStore();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [chat, setChat] = useState<SharedChatInfo | null>(null);
  const [canParticipate, setCanParticipate] = useState(false);
  const [approvalStatus, setApprovalStatus] = useState("none");
  const [chatRole, setChatRole] = useState<WorkChatShareRole>("editor");
  const [pendingInvite, setPendingInvite] = useState<PendingInviteInfo | null>(null);
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ id: number; full_name: string; email?: string } | null>(null);
  const [messages, setMessages] = useState<SharedChatMessage[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [subTasks, setSubTasks] = useState<WorkSubTaskItem[]>([]);
  const [visibleDeliverablesBySubTask, setVisibleDeliverablesBySubTask] = useState<Record<string, number>>({});

  const [leftThreadPanelOpen, setLeftThreadPanelOpen] = useState(true);
  const [threadSearch, setThreadSearch] = useState("");
  const [guestName, setGuestName] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const [msgText, setMsgText] = useState("");
  const [sending, setSending] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string } | null>(null);

  // Tasks & Deliverables UI state
  const [selectedSubTaskId, setSelectedSubTaskId] = useState<string | null>(null);
  const [showMobileTasks, setShowMobileTasks] = useState(false);
  const [showAddSubTask, setShowAddSubTask] = useState(false);
  const [subTaskTitleInput, setSubTaskTitleInput] = useState("");
  const [addingSubTask, setAddingSubTask] = useState(false);
  const [busySubTaskId, setBusySubTaskId] = useState<string | null>(null);

  const [showDeliverableFormForId, setShowDeliverableFormForId] = useState<string | null>(null);
  const [deliverableTitle, setDeliverableTitle] = useState("");
  const [deliverableNotes, setDeliverableNotes] = useState("");
  const [deliverableFiles, setDeliverableFiles] = useState<File[]>([]);
  const [deliverablePreviews, setDeliverablePreviews] = useState<
    Array<{ url: string | null; name: string; isImage: boolean }>
  >([]);
  const [deliverableDragActive, setDeliverableDragActive] = useState(false);
  const [savingDeliverable, setSavingDeliverable] = useState(false);
  const [busyDeliverableId, setBusyDeliverableId] = useState<string | null>(null);
  const [openCommentsDelivId, setOpenCommentsDelivId] = useState<string | null>(null);
  const [delivCommentDrafts, setDelivCommentDrafts] = useState<Record<string, string>>({});

  // Translation & TTS state
  const [speakingMessageId, setSpeakingMessageId] = useState<number | null>(null);
  const [translateMenuMessageId, setTranslateMenuMessageId] = useState<number | null>(null);
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const [messageTranslations, setMessageTranslations] = useState<
    Record<number, { activeLang: string; hi?: string; de?: string; fr?: string; it?: string; en?: string }>
  >({});

  // Attachment upload for chat
  const [pendingAttachment, setPendingAttachment] = useState<{ url: string; name: string; type: string } | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const prevCanParticipateRef = useRef<boolean | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const msgCountRef = useRef(0);
  const messagesRef = useRef<SharedChatMessage[]>([]);
  const loadingOlderMessagesRef = useRef(false);
  const skipNextAutoScrollRef = useRef(false);
  const initialMessagesLoadedRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const isAuthenticated = Boolean(accessToken && (storeUser || currentUser));

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem("work_chat_guest_name");
    if (saved) setGuestName(saved);
  }, []);

  useEffect(() => {
    if (deliverableFiles.length === 0) {
      setDeliverablePreviews([]);
      return;
    }
    const urls: string[] = [];
    const list = deliverableFiles.map((file) => {
      const isImg =
        file.type.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(file.name);
      if (!isImg) return { url: null, name: file.name, isImage: false };
      const url = URL.createObjectURL(file);
      urls.push(url);
      return { url, name: file.name, isImage: true };
    });
    setDeliverablePreviews(list);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [deliverableFiles]);

  const promptRestrictedSignIn = useCallback((customMsg?: string) => {
    toast.info(customMsg || "Please sign in to access Workspace features.");
    setSignInOpen(true);
  }, []);

  const handleGuestNameChange = (val: string) => {
    setGuestName(val);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("work_chat_guest_name", val);
    }
  };

  const loadChat = useCallback(
    async (manual = false) => {
      if (!token) return;
      if (manual) setRefreshing(true);
      try {
        const headers: Record<string, string> = {};
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        const qsParams = new URLSearchParams({ limit: "30" });
        if (inviteToken) qsParams.set("invite", inviteToken);
        const res = await fetch(`/api/public/work-chat/${token}?${qsParams.toString()}`, {
          headers,
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          setChat(null);
          return;
        }
        setChat(json.chat);
        const nextCanParticipate = Boolean(json.can_participate);
        if (prevCanParticipateRef.current === false && nextCanParticipate === true) {
          toast.success("Access unlocked! You can now collaborate in this chat.");
        }
        prevCanParticipateRef.current = nextCanParticipate;
        setCanParticipate(nextCanParticipate);
        setApprovalStatus(json.approval_status || "none");
        if (json.chat_role) setChatRole(json.chat_role as WorkChatShareRole);
        setPendingInvite(json.pending_invite || null);
        setRequiresLogin(Boolean(json.requires_login));
        setCurrentUser(json.user || null);
        const nextMsgs = Array.isArray(json.messages) ? (json.messages as SharedChatMessage[]) : [];
        if (!initialMessagesLoadedRef.current) {
          setMessages(nextMsgs);
          setHasMoreMessages(Boolean(json.hasMoreMessages));
          initialMessagesLoadedRef.current = true;
        } else {
          setMessages((prev) => {
            if (prev.length === 0) return nextMsgs;
            const oldestNewId = nextMsgs[0]?.id ?? Number.MAX_SAFE_INTEGER;
            const olderKept = prev.filter((m) => m.id < oldestNewId);
            if (olderKept.length > 0) {
              skipNextAutoScrollRef.current = true;
            }
            return [...olderKept, ...nextMsgs];
          });
        }
        setSubTasks(Array.isArray(json.sub_tasks) ? json.sub_tasks : []);
      } catch {
        // ignore transient refresh failure
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, inviteToken, accessToken],
  );

  const loadOlderMessages = useCallback(async () => {
    if (!token || !hasMoreMessages || loadingOlderMessagesRef.current) return;
    const currentMsgs = messagesRef.current;
    const oldestId = currentMsgs[0]?.id;
    if (!oldestId) return;

    loadingOlderMessagesRef.current = true;
    setLoadingOlderMessages(true);
    const container = messagesContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;

    try {
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const qsParams = new URLSearchParams({
        beforeId: String(oldestId),
        limit: "30",
      });
      if (inviteToken) qsParams.set("invite", inviteToken);
      const res = await fetch(`/api/public/work-chat/${token}?${qsParams.toString()}`, {
        headers,
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = await res.json();
      const older = Array.isArray(json.messages) ? (json.messages as SharedChatMessage[]) : [];
      setHasMoreMessages(Boolean(json.hasMoreMessages));
      if (older.length > 0) {
        skipNextAutoScrollRef.current = true;
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const uniqueOlder = older.filter((m) => !seen.has(m.id));
          return uniqueOlder.length > 0 ? [...uniqueOlder, ...prev] : prev;
        });
        window.requestAnimationFrame(() => {
          if (container) {
            container.scrollTop = prevScrollTop + (container.scrollHeight - prevScrollHeight);
          }
        });
      }
    } catch {
      // ignore transient failure
    } finally {
      loadingOlderMessagesRef.current = false;
      setLoadingOlderMessages(false);
    }
  }, [accessToken, hasMoreMessages, inviteToken, token]);

  useEffect(() => {
    void loadChat();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadChat();
      }
    }, 6000);
    return () => window.clearInterval(id);
  }, [loadChat]);

  useEffect(() => {
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false;
      msgCountRef.current = messages.length;
      return;
    }
    if (messages.length > msgCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    msgCountRef.current = messages.length;
  }, [messages.length]);

  const handleAcceptInvite = async () => {
    if (!inviteToken) return;
    setAcceptingInvite(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(`/api/public/work-chat/${token}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ action: "accept_invite", inviteToken }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to accept invitation");
      toast.success("Invitation accepted!");
      await loadChat();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to accept invitation");
    } finally {
      setAcceptingInvite(false);
    }
  };

  const handleRequestAccess = async () => {
    setRequesting(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(`/api/public/work-chat/${token}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ action: "request_access", note: requestNote }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to request access");
      toast.success(json.message || "Request submitted");
      await loadChat();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to request access");
    } finally {
      setRequesting(false);
    }
  };

  const uploadFile = async (file: File): Promise<{ url: string; name: string; type: string } | null> => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("documentType", "task_deliverable");
    const headers: Record<string, string> = {};
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const res = await fetch("/api/admin/uploads/documents", {
      method: "POST",
      headers,
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json?.error || "File upload requires sign in or valid format");
      return null;
    }
    const url = json?.data?.url || json?.url || "";
    return url ? { url, name: file.name, type: file.type || "file" } : null;
  };

  const handleAttachmentPick = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAttachment(true);
    try {
      const uploaded = await uploadFile(file);
      if (uploaded) setPendingAttachment(uploaded);
    } finally {
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (chatRole === "viewer") return;
    const trimmed = msgText.trim();
    if ((!trimmed && !pendingAttachment) || sending) return;
    if (chat?.access_mode === "anyone_with_link" && !inviteToken && !currentUser && !guestName.trim()) {
      toast.error("Please enter your name first to participate");
      return;
    }

    const att = pendingAttachment;
    setMsgText("");
    setPendingAttachment(null);
    setSending(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const selectedSub = subTasks.find((s) => s.id === selectedSubTaskId);
      const res = await fetch(`/api/public/work-chat/${token}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: trimmed,
          guestName: guestName.trim(),
          inviteToken: inviteToken || undefined,
          attachmentUrl: att?.url || "",
          attachmentName: att?.name || "",
          attachmentType: att?.type || "",
          subTaskId: selectedSub?.id || "",
          subTaskTitle: selectedSub?.title || "",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send message");
      await loadChat();
    } catch (err) {
      setMsgText(trimmed);
      setPendingAttachment(att);
      toast.error(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  const handleCreateSubTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (chatRole !== "editor" || !subTaskTitleInput.trim() || addingSubTask) return;
    setAddingSubTask(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(`/api/public/work-chat/${token}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "add_subtask",
          inviteToken: inviteToken || undefined,
          guestName: guestName.trim(),
          title: subTaskTitleInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add task");
      if (Array.isArray(json.subTasks)) setSubTasks(json.subTasks);
      setSubTaskTitleInput("");
      setShowAddSubTask(false);
      await loadChat();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add task");
    } finally {
      setAddingSubTask(false);
    }
  };

  const handleSubTaskMutation = async (payload: {
    subTaskId: string;
    mutationAction: string;
    status?: string;
    deliverableId?: string;
    comment?: string;
  }) => {
    setBusySubTaskId(payload.subTaskId);
    if (payload.deliverableId) setBusyDeliverableId(payload.deliverableId);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(`/api/public/work-chat/${token}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "subtask_mutation",
          inviteToken: inviteToken || undefined,
          guestName: guestName.trim(),
          ...payload,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update task");
      if (Array.isArray(json.subTasks)) setSubTasks(json.subTasks);
      if (payload.mutationAction === "comment_deliverable" && payload.deliverableId) {
        setDelivCommentDrafts((prev) => ({ ...prev, [payload.deliverableId!]: "" }));
      }
      await loadChat();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusySubTaskId(null);
      setBusyDeliverableId(null);
    }
  };

  const handleCreateDeliverable = async (subTaskId: string, e: React.FormEvent) => {
    e.preventDefault();
    if (chatRole !== "editor" || savingDeliverable) return;
    if (!deliverableTitle.trim() && deliverableFiles.length === 0) {
      toast.error("Enter a deliverable name or attach image(s)/file(s)");
      return;
    }
    setSavingDeliverable(true);
    try {
      const uploadedFiles: Array<{ fileName: string; fileUrl: string; fileType: string; fileSize: number }> = [];
      if (deliverableFiles.length > 0) {
        for (const file of deliverableFiles) {
          const up = await uploadFile(file);
          if (!up) {
            setSavingDeliverable(false);
            return;
          }
          uploadedFiles.push({
            fileName: file.name,
            fileUrl: up.url,
            fileType: file.name.split(".").pop()?.toLowerCase() || file.type || "file",
            fileSize: file.size || 0,
          });
        }
      }
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(`/api/public/work-chat/${token}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "subtask_mutation",
          mutationAction: "add_deliverable",
          inviteToken: inviteToken || undefined,
          guestName: guestName.trim(),
          subTaskId,
          deliverableName:
            deliverableTitle.trim() ||
            (uploadedFiles.length === 1 ? uploadedFiles[0].fileName : ""),
          files: uploadedFiles.length > 0 ? uploadedFiles : undefined,
          notes: deliverableNotes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add deliverable");
      if (Array.isArray(json.subTasks)) setSubTasks(json.subTasks);
      setDeliverableTitle("");
      setDeliverableNotes("");
      setDeliverableFiles([]);
      setDeliverableDragActive(false);
      setShowDeliverableFormForId(null);
      toast.success(
        uploadedFiles.length > 1 ? `${uploadedFiles.length} deliverables added` : "Deliverable added",
      );
      await loadChat();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save deliverable");
    } finally {
      setSavingDeliverable(false);
    }
  };

  const handleTranslateMessage = async (msgId: number, text: string, targetLang: string) => {
    const key = `${msgId}:${targetLang}`;
    setTranslatingKey(key);
    setTranslateMenuMessageId(null);
    try {
      const res = await fetch("/api/admin/operations/work-chat/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, targetLang }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Translation failed");
      setMessageTranslations((prev) => ({
        ...prev,
        [msgId]: { ...prev[msgId], [targetLang]: json.translatedText, activeLang: targetLang },
      }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Translation failed");
    } finally {
      setTranslatingKey(null);
    }
  };

  const handleToggleSpeak = (msgId: number, text: string, lang: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingMessageId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const meta = TRANSLATE_LANGUAGES.find((l) => l.code === lang);
    utter.lang = meta?.speechLang || "en-IN";
    utter.onend = () => setSpeakingMessageId(null);
    utter.onerror = () => setSpeakingMessageId(null);
    setSpeakingMessageId(msgId);
    window.speechSynthesis.speak(utter);
  };

  const canSendMessages = canParticipate && chatRole !== "viewer";
  const canEditTasks = canParticipate && chatRole === "editor";
  const effectiveSelfName = currentUser?.full_name || guestName.trim();
  const displayedMessages = useMemo(() => {
    if (!selectedSubTaskId) return messages;
    return messages.filter((m) => m.sub_task_id === selectedSubTaskId);
  }, [messages, selectedSubTaskId]);

  const latestMessage = messages[messages.length - 1] || null;
  const workChatHomeHref = storeUser
    ? toRoleRoutePath("/admin/operations/work-chat", storeUser as Parameters<typeof toRoleRoutePath>[1])
    : "/workspace/operations/work-chat";
  const taskBoardHref = storeUser
    ? toRoleRoutePath("/admin/operations/tasks", storeUser as Parameters<typeof toRoleRoutePath>[1])
    : "/workspace/operations/tasks";

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center gap-2 text-sm text-slate-600">
        <Loader2 className="size-5 animate-spin text-rose-600" />
        <span>Loading work chat...</span>
      </div>
    );
  }

  if (!chat) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-3">
          <div className="size-12 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Lock className="size-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Chat Link Not Found</h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            This shareable chat link is invalid or has been reset by the owner.
          </p>
          <Button asChild variant="outline" className="mt-2">
            <Link href="/">Go Home</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-full bg-slate-50 text-slate-900 overflow-hidden">
      <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen}>
        {isAuthenticated ? (
          <AppSidebar />
        ) : (
          <GuestRestrictedSidebar
            chatTitle={canParticipate ? chat.title : "Shared Work Chat"}
            onRequireSignIn={() => promptRestrictedSignIn("Sign in required to access Workspace modules.")}
          />
        )}

        <div className="flex flex-1 flex-col h-screen min-w-0 overflow-hidden bg-white">
          {/* Workspace-style Top Header Bar */}
          <header className="h-14 sm:h-16 border-b border-slate-200/90 bg-white/95 backdrop-blur-md px-3 sm:px-4 flex items-center gap-3 shrink-0 z-30">
            <SidebarTrigger className="-ml-1 text-slate-500 hover:text-slate-900" />

            {isAuthenticated ? (
              <div className="hidden md:flex items-center min-w-0 flex-1">
                <AdminActiveTaskWidget />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => promptRestrictedSignIn("Sign in to track active tasks and timers.")}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-500 cursor-pointer transition-colors"
              >
                <Lock className="size-3.5 text-slate-400" />
                <span className="truncate">Active Task Timer (Sign In Required)</span>
              </button>
            )}

            <div className="ml-auto flex items-center gap-2 shrink-0">
              {isAuthenticated ? (
                <>
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="hidden sm:inline-flex h-8 text-xs font-semibold border-slate-200"
                  >
                    <Link href={workChatHomeHref}>All Work Chats</Link>
                  </Button>
                  <AdminUserProfileMenu />
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => promptRestrictedSignIn("Sign in to search across Workspace.")}
                    title="Search (Sign in required)"
                    className="hidden sm:inline-flex p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Search className="size-4" />
                  </button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setSignInOpen(true)}
                    className="h-8 px-3 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
                  >
                    <LogIn className="size-3.5 mr-1.5" />
                    Sign In
                  </Button>
                </>
              )}
            </div>
          </header>

          {/* Main 3-Pane Work Chat Workspace */}
          <main className="flex-1 min-h-0 flex overflow-hidden relative">
            {/* LEFT COLUMN: Work Chat Thread List Panel */}
            {leftThreadPanelOpen && (
              <aside className="hidden md:flex w-64 lg:w-72 border-r border-slate-200 bg-white flex-col min-h-0 shrink-0">
                <div className="p-3.5 border-b border-slate-100 space-y-3 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="size-8 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                        <Briefcase className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-black text-slate-900 leading-tight truncate">Work Chat</h2>
                        <p className="text-[10px] font-medium text-slate-500 flex items-center gap-1">
                          <span
                            className={cn(
                              "size-1.5 rounded-full shrink-0",
                              canParticipate ? "bg-emerald-500" : "bg-amber-500",
                            )}
                          />
                          <span className="truncate">
                            {canParticipate
                              ? isAuthenticated
                                ? "Real-time connected"
                                : "Shared link connected"
                              : "Restricted (Sign in)"}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void loadChat(true)}
                        disabled={refreshing}
                        title="Refresh chat"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLeftThreadPanelOpen(false)}
                        title="Collapse Work Chat panel"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <PanelLeftClose className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Search Input — restricted for non-logged-in users */}
                  <div
                    className="relative"
                    onClick={() => {
                      if (!isAuthenticated) {
                        promptRestrictedSignIn("Sign in to search across Workspace threads.");
                      }
                    }}
                  >
                    <Search className="size-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      readOnly={!isAuthenticated}
                      value={threadSearch}
                      onChange={(e) => {
                        if (isAuthenticated) setThreadSearch(e.target.value);
                      }}
                      placeholder={
                        isAuthenticated
                          ? "Search work, client, assignee..."
                          : "Search restricted (Sign in)"
                      }
                      className={cn(
                        "w-full h-8 pl-8 pr-7 rounded-full border border-slate-200 bg-slate-50 text-xs outline-none",
                        !isAuthenticated
                          ? "cursor-pointer text-slate-400"
                          : "focus:border-rose-400 focus:bg-white",
                      )}
                    />
                    {!isAuthenticated && (
                      <Lock className="size-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    )}
                  </div>

                  {/* Filter Tabs */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      className="h-7 px-3 rounded-full bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      All Works (1)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isAuthenticated) {
                          promptRestrictedSignIn("Sign in to view all workspace unread threads.");
                        }
                      }}
                      className="h-7 px-3 rounded-full border border-slate-200 bg-white text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-slate-50 cursor-pointer"
                    >
                      {!isAuthenticated && <Lock className="size-2.5 text-slate-400" />}
                      <span>Unread (0)</span>
                    </button>
                  </div>
                </div>

                {/* Shared Thread Card */}
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
                  {(!threadSearch.trim() || chat.title.toLowerCase().includes(threadSearch.trim().toLowerCase())) && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-1.5 shadow-2xs">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xs font-extrabold text-slate-900 truncate">
                          {canParticipate || !requiresLogin ? chat.title : "Restricted Work Chat"}
                        </h3>
                        {!canParticipate && <Lock className="size-3 text-amber-600 shrink-0 mt-0.5" />}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={cn(
                            "text-[10px] font-bold px-2 py-0.5 rounded-full border",
                            STATUS_STYLE_MAP[chat.status] || STATUS_STYLE_MAP.pending,
                          )}
                        >
                          {formatStatusLabel(chat.status || "pending")}
                        </span>
                        {canParticipate && (
                          <span className="text-[10px] font-bold text-rose-600">
                            • {subTasks.length} tasks
                          </span>
                        )}
                      </div>

                      {canParticipate && latestMessage ? (
                        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-600">
                          <span className="truncate">
                            <strong className="text-slate-700">{latestMessage.sender_name}:</strong>{" "}
                            {latestMessage.message || latestMessage.attachment_name || "Attachment"}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {formatIndianRelativeTime(latestMessage.created_at)}
                          </span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500 truncate">
                          {canParticipate ? "No messages yet" : "Sign in to view thread"}
                        </p>
                      )}
                    </div>
                  )}

                  {!isAuthenticated && (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 p-3 text-center space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-600 flex items-center justify-center gap-1">
                        <Lock className="size-3 text-slate-400" />
                        <span>Other chats restricted</span>
                      </p>
                      <p className="text-[10px] text-slate-400 leading-relaxed">
                        Sign in to see all workspace conversations and unread notifications.
                      </p>
                    </div>
                  )}
                </div>
              </aside>
            )}

            {/* CENTER COLUMN: Chat Header, Feed & Composer */}
            <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-white">
              {/* Header */}
              <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  {!leftThreadPanelOpen && (
                    <button
                      type="button"
                      onClick={() => setLeftThreadPanelOpen(true)}
                      title="Show Work Chat threads panel"
                      className="hidden md:inline-flex p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 cursor-pointer shrink-0"
                    >
                      <PanelLeftOpen className="size-4" />
                    </button>
                  )}
                  <div className="size-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <MessageSquare className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h1 className="text-sm font-black truncate">{chat.title}</h1>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {formatStatusLabel(chat.status || "pending")}
                      </Badge>
                      {canParticipate && (
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-bold uppercase",
                            chatRole === "viewer"
                              ? "border-slate-300 bg-slate-100 text-slate-700"
                              : chatRole === "commenter"
                                ? "border-blue-300 bg-blue-50 text-blue-700"
                                : "border-emerald-300 bg-emerald-50 text-emerald-700",
                          )}
                        >
                          {chatRole === "viewer" ? "Viewer" : chatRole === "commenter" ? "Commenter" : "Editor"}
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate mt-0.5">
                      <Users className="size-3 shrink-0" />
                      <span className="truncate">
                        {[
                          chat.client_name && chat.client_name !== "EduBird"
                            ? `Work for: ${chat.client_name}`
                            : "Work for: Not assigned",
                          chat.project_leader_name ? `Leader: ${chat.project_leader_name}` : null,
                        ]
                          .filter(Boolean)
                          .join(" • ")}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void loadChat(true)}
                    disabled={refreshing}
                    className="h-8 px-2.5 text-xs cursor-pointer"
                  >
                    <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
                  </Button>
                  {canParticipate && (
                    <button
                      type="button"
                      onClick={() => setShowMobileTasks((v) => !v)}
                      className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold cursor-pointer"
                    >
                      <CheckSquare className="size-3.5 text-rose-600" />
                      <span>Tasks ({subTasks.length})</span>
                    </button>
                  )}
                  {!isAuthenticated && (
                    <Badge variant="outline" className="hidden sm:inline-flex text-[10px] text-amber-700 border-amber-200 bg-amber-50 gap-1">
                      <Globe className="size-3" />
                      Shared Link
                    </Badge>
                  )}
                </div>
              </div>

              {!canParticipate ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-slate-50/50">
                  <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-7 shadow-xs space-y-4">
                    {approvalStatus === "invited" && pendingInvite ? (
                      <>
                        <div className="size-12 rounded-2xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center mx-auto">
                          <UserCheck className="size-6" />
                        </div>
                        <h2 className="text-base font-bold text-slate-900">
                          Invitation to &ldquo;{chat.title}&rdquo;
                        </h2>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          <strong>{pendingInvite.email}</strong> has been invited with{" "}
                          <strong className="capitalize">{pendingInvite.chat_role}</strong> access.
                          {pendingInvite.chat_role === "viewer"
                            ? " You can view chat messages (read-only)."
                            : pendingInvite.chat_role === "commenter"
                              ? " You can view chat and post messages or comments."
                              : " You have full Editor access."}
                        </p>
                        {pendingInvite.message && (
                          <div className="text-xs text-slate-700 bg-blue-50/70 border border-blue-200 rounded-xl p-3 text-left">
                            &ldquo;{pendingInvite.message}&rdquo;
                          </div>
                        )}
                        <Button
                          type="button"
                          disabled={acceptingInvite}
                          onClick={() => void handleAcceptInvite()}
                          className="bg-blue-600 hover:bg-blue-700 text-white w-full rounded-full cursor-pointer"
                        >
                          {acceptingInvite && <Loader2 className="size-4 mr-1.5 animate-spin" />}
                          Accept Invitation &amp; Open Chat
                        </Button>
                      </>
                    ) : requiresLogin ? (
                      <>
                        <div className="size-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
                          <Lock className="size-6" />
                        </div>
                        <h2 className="text-base font-bold text-slate-900">Sign in Required to Request Access</h2>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          This conversation requires participant approval or assignment. Sign in to continue.
                        </p>
                        <Button
                          type="button"
                          onClick={() => setSignInOpen(true)}
                          className="bg-rose-600 hover:bg-rose-700 text-white w-full cursor-pointer"
                        >
                          <LogIn className="size-4 mr-1.5" />
                          Sign In to Continue
                        </Button>
                      </>
                    ) : chat.access_mode === "assigned_only" ? (
                      <>
                        <div className="size-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                          <Lock className="size-6" />
                        </div>
                        <h2 className="text-base font-bold text-slate-900">Restricted Access</h2>
                        <p className="text-xs text-slate-500">
                          Only invited or assigned members can open this work chat.
                        </p>
                      </>
                    ) : approvalStatus === "pending" ? (
                      <>
                        <div className="size-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
                          <Clock className="size-6" />
                        </div>
                        <h2 className="text-base font-bold text-slate-900">Approval Request Pending</h2>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          Your request has been sent to the work leader and will unlock automatically once approved.
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="size-12 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
                          <ShieldCheck className="size-6" />
                        </div>
                        <h2 className="text-base font-bold text-slate-900">Request Approval to Participate</h2>
                        <div className="space-y-2 pt-1">
                          <Input
                            placeholder="Optional note..."
                            value={requestNote}
                            onChange={(e) => setRequestNote(e.target.value)}
                            className="bg-white text-xs"
                          />
                          <Button
                            className="bg-rose-600 hover:bg-rose-700 text-white w-full cursor-pointer"
                            disabled={requesting}
                            onClick={() => void handleRequestAccess()}
                          >
                            {requesting && <Loader2 className="size-4 mr-1.5 animate-spin" />}
                            Request Approval to Join Chat
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Messages Stream */}
                  <div
                    ref={messagesContainerRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      if (el.scrollTop < 80 && hasMoreMessages && !loadingOlderMessagesRef.current) {
                        void loadOlderMessages();
                      }
                    }}
                    className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5 bg-slate-50/60"
                  >
                    {(loadingOlderMessages || hasMoreMessages) && displayedMessages.length > 0 && (
                      <div className="flex justify-center pb-1">
                        {loadingOlderMessages ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200 text-[11px] text-slate-600 shadow-2xs">
                            <Loader2 className="size-3 animate-spin text-rose-600" />
                            Loading older 30 messages...
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void loadOlderMessages()}
                            className="px-3 py-1 rounded-full bg-white border border-slate-200 hover:border-rose-300 text-[11px] font-semibold text-rose-600 shadow-2xs cursor-pointer"
                          >
                            Load older 30 messages
                          </button>
                        )}
                      </div>
                    )}
                    {displayedMessages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-500 py-14 space-y-2">
                        <MessageSquare className="size-8 opacity-30" />
                        <p className="font-semibold text-slate-700">No messages yet</p>
                      </div>
                    ) : (
                      displayedMessages.map((m) => {
                        const isMine = currentUser
                          ? Number(m.sender_id) === Number(currentUser.id)
                          : Boolean(effectiveSelfName && m.sender_name === effectiveSelfName);
                        const hasImage = isImageAttachment(m.attachment_url, m.attachment_type);
                        const transEntry = messageTranslations[m.id];
                        const activeLang = transEntry?.activeLang || "original";
                        const shownText =
                          activeLang === "original"
                            ? m.message
                            : ((transEntry as Record<string, string | undefined>)?.[activeLang] || m.message);

                        return (
                          <div
                            key={m.id}
                            className={cn("group flex items-end gap-2 max-w-[88%]", isMine ? "ml-auto flex-row-reverse" : "mr-auto")}
                          >
                            {!isMine && (
                              <div className="size-7 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black flex items-center justify-center shrink-0">
                                {getInitials(m.sender_name)}
                              </div>
                            )}
                            <div className={cn("space-y-1 min-w-0", isMine ? "items-end" : "items-start")}>
                              <div className={cn("flex items-center gap-1.5 text-[10px] text-slate-500 px-1", isMine ? "justify-end" : "justify-start")}>
                                <span className="font-bold text-slate-700">{isMine ? "You" : m.sender_name}</span>
                                {m.sender_role && !isMine && <span className="capitalize">• {m.sender_role}</span>}
                                <span>• {formatIndianRelativeTime(m.created_at)}</span>
                              </div>

                              <div className={cn("flex items-center gap-1.5", isMine ? "flex-row-reverse" : "flex-row")}>
                                <div
                                  className={cn(
                                    "rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs space-y-1.5 max-w-full",
                                    isMine ? "bg-rose-600 text-white rounded-br-sm" : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm",
                                  )}
                                >
                                  {m.sub_task_title && (
                                    <div className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold", isMine ? "bg-white/20 text-white" : "bg-rose-50 text-rose-700 border border-rose-200")}>
                                      <CheckSquare className="size-2.5" />
                                      <span>{m.sub_task_title}</span>
                                    </div>
                                  )}
                                  {shownText && <p className="whitespace-pre-wrap break-words leading-relaxed">{shownText}</p>}
                                  {m.attachment_url && (
                                    hasImage ? (
                                      <button
                                        type="button"
                                        onClick={() => setPreviewImage({ url: m.attachment_url!, name: m.attachment_name || "Image" })}
                                        className="block rounded-lg overflow-hidden border border-black/10 max-w-xs cursor-zoom-in"
                                      >
                                        <img src={m.attachment_url} alt={m.attachment_name || "Attachment"} className="max-h-48 w-auto object-cover" />
                                      </button>
                                    ) : (
                                      <a
                                        href={m.attachment_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-100 text-slate-800 text-[11px] font-semibold underline"
                                      >
                                        <FileText className="size-3.5" />
                                        <span>{m.attachment_name || "Attachment"}</span>
                                        <Download className="size-3" />
                                      </a>
                                    )
                                  )}
                                </div>

                                {shownText?.trim() && (
                                  <div className="relative flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleSpeak(m.id, shownText, activeLang)}
                                      title="Listen"
                                      className={cn(
                                        "h-7 w-7 rounded-full border inline-flex items-center justify-center cursor-pointer",
                                        speakingMessageId === m.id ? "bg-rose-600 text-white border-rose-600" : "bg-white border-slate-200 text-slate-500 hover:text-rose-600",
                                      )}
                                    >
                                      <Volume2 className="size-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setTranslateMenuMessageId((p) => (p === m.id ? null : m.id))}
                                      title="Translate"
                                      className="h-7 w-7 rounded-full border bg-white border-slate-200 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                                    >
                                      {translatingKey?.startsWith(`${m.id}:`) ? <Loader2 className="size-3.5 animate-spin" /> : <Languages className="size-3.5" />}
                                    </button>
                                    {translateMenuMessageId === m.id && (
                                      <div className="absolute top-8 right-0 z-30 w-32 rounded-xl border border-slate-200 bg-white shadow-xl p-1 text-slate-800">
                                        {TRANSLATE_LANGUAGES.map((lang) => (
                                          <button
                                            key={lang.code}
                                            type="button"
                                            onClick={() => void handleTranslateMessage(m.id, m.message, lang.code)}
                                            className="w-full px-2.5 py-1.5 rounded-lg text-left text-[11px] font-semibold hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                                          >
                                            {lang.label}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={bottomRef} />
                  </div>

                  {/* Composer / Viewer Banner */}
                  {!canSendMessages ? (
                    <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 text-center text-xs text-slate-600 flex items-center justify-center gap-2 shrink-0">
                      <Lock className="size-3.5" />
                      <span>
                        <strong>Viewer access (Read-only):</strong> You can see the chat and tasks, but cannot send messages or modify anything.
                      </span>
                    </div>
                  ) : (
                    <form onSubmit={handleSend} className="p-3 sm:p-4 border-t border-slate-200 bg-white space-y-2 shrink-0">
                      {chat.access_mode === "anyone_with_link" && !inviteToken && !currentUser && (
                        <Input
                          placeholder="Enter your name to participate as a guest..."
                          value={guestName}
                          onChange={(e) => handleGuestNameChange(e.target.value)}
                          className="h-8 text-xs bg-slate-50 border-slate-200"
                        />
                      )}
                      {(selectedSubTaskId || pendingAttachment) && (
                        <div className="flex items-center gap-2 flex-wrap">
                          {selectedSubTaskId && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
                              <CheckSquare className="size-3" />
                              <span>{subTasks.find((s) => s.id === selectedSubTaskId)?.title || "Task"}</span>
                              <button type="button" onClick={() => setSelectedSubTaskId(null)} className="cursor-pointer">
                                <X className="size-3" />
                              </button>
                            </span>
                          )}
                          {pendingAttachment && (
                            <div className="inline-flex items-center gap-2 px-2 py-1 rounded-md bg-slate-100 border text-xs">
                              <span className="truncate max-w-[200px]">{pendingAttachment.name}</span>
                              <button type="button" onClick={() => setPendingAttachment(null)} className="cursor-pointer">
                                <X className="size-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                      <div className="flex items-end gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          className="hidden"
                          onChange={(e) => void handleAttachmentPick(e.target.files?.[0])}
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          disabled={uploadingAttachment}
                          onClick={() => fileInputRef.current?.click()}
                          className="h-10 w-10 rounded-xl shrink-0 cursor-pointer"
                        >
                          {uploadingAttachment ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />}
                        </Button>
                        <Textarea
                          rows={1}
                          value={msgText}
                          onChange={(e) => setMsgText(e.target.value)}
                          onPaste={(e) => {
                            const pasted = extractClipboardImageFile(e.clipboardData);
                            if (pasted) {
                              e.preventDefault();
                              void handleAttachmentPick(pasted);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              void handleSend();
                            }
                          }}
                          placeholder="Write a message..."
                          className="flex-1 min-h-10 max-h-28 resize-none text-xs rounded-xl bg-white py-2.5"
                        />
                        <Button
                          type="submit"
                          size="icon"
                          disabled={sending || (!msgText.trim() && !pendingAttachment)}
                          className="h-10 w-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white shrink-0 cursor-pointer"
                        >
                          {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                        </Button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </section>

            {/* RIGHT COLUMN: Tasks & Deliverables Panel (restricted until access unlocked) */}
            {canParticipate ? (
              <aside
                className={cn(
                  "border-l border-slate-200 bg-slate-50/70 flex flex-col min-h-0 shrink-0 overflow-hidden",
                  showMobileTasks
                    ? "flex absolute inset-y-0 right-0 z-20 w-80 bg-white shadow-xl md:static md:shadow-none"
                    : "hidden md:flex md:w-80 lg:w-96",
                )}
              >
                <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <CheckSquare className="size-4 text-rose-600" />
                    <span>Tasks ({subTasks.length})</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isAuthenticated ? (
                      <Link
                        href={taskBoardHref}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline mr-1"
                      >
                        <span>Task Board</span>
                        <ExternalLink className="size-3" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => promptRestrictedSignIn("Sign in to open the full Task Board.")}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-slate-600 mr-1 cursor-pointer"
                      >
                        <Lock className="size-3" />
                        <span>Task Board</span>
                      </button>
                    )}
                    {canEditTasks && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowAddSubTask((v) => !v)}
                        className="h-7 px-2 text-[11px] font-bold border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        <Plus className="size-3 mr-1" />
                        Add Sub Task
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowMobileTasks(false)}
                      className="md:hidden p-1 text-slate-500 cursor-pointer"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>

                {showAddSubTask && canEditTasks && (
                  <form onSubmit={handleCreateSubTask} className="p-3 border-b border-slate-200 bg-white space-y-2 shrink-0">
                    <Input
                      value={subTaskTitleInput}
                      onChange={(e) => setSubTaskTitleInput(e.target.value)}
                      placeholder="Sub-task title..."
                      className="h-8 text-xs"
                    />
                    <div className="flex justify-end gap-1.5">
                      <Button type="button" size="sm" variant="ghost" onClick={() => setShowAddSubTask(false)} className="h-7 text-xs">
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" disabled={addingSubTask || !subTaskTitleInput.trim()} className="h-7 text-xs bg-rose-600 hover:bg-rose-700 text-white">
                        {addingSubTask && <Loader2 className="size-3 mr-1 animate-spin" />}
                        Create
                      </Button>
                    </div>
                  </form>
                )}

                <div
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    if (el.scrollHeight - el.scrollTop - el.clientHeight < 140) {
                      setVisibleDeliverablesBySubTask((prev) => {
                        let changed = false;
                        const next = { ...prev };
                        for (const stItem of subTasks) {
                          const total = Array.isArray(stItem.deliverables) ? stItem.deliverables.length : 0;
                          const current = prev[stItem.id] ?? 30;
                          if (total > current) {
                            next[stItem.id] = Math.min(total, current + 30);
                            changed = true;
                          }
                        }
                        return changed ? next : prev;
                      });
                    }
                  }}
                  className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5"
                >
                  {subTasks.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-8">No tasks added yet.</p>
                  ) : (
                    subTasks.map((st, idx) => {
                      const isSelected = selectedSubTaskId === st.id;
                      const stStyle = STATUS_STYLE_MAP[st.status] || STATUS_STYLE_MAP.pending;
                      const deliverables = Array.isArray(st.deliverables) ? st.deliverables : [];
                      const isBusy = busySubTaskId === st.id;
                      const isRunning = st.status === "in_progress";
                      const isTerminal = st.status === "completed" || st.status === "cancelled";

                      return (
                        <div
                          key={`${st.id}-${idx}`}
                          className={cn(
                            "rounded-xl border bg-white transition-all overflow-hidden",
                            isSelected ? "border-rose-300 ring-1 ring-rose-200" : "border-slate-200",
                          )}
                        >
                          <div className="p-2.5 space-y-2">
                            <button
                              type="button"
                              onClick={() => setSelectedSubTaskId((p) => (p === st.id ? null : st.id))}
                              className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                            >
                              <span className="text-xs font-bold text-slate-900 leading-snug">{st.title}</span>
                              {deliverables.length > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 shrink-0">
                                  {deliverables.length} deliv
                                </span>
                              )}
                            </button>

                            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                              <div className="flex items-center gap-1.5">
                                {canEditTasks ? (
                                  <>
                                    <select
                                      value={st.status || "pending"}
                                      disabled={isBusy}
                                      onChange={(e) =>
                                        void handleSubTaskMutation({
                                          subTaskId: st.id,
                                          mutationAction: "update",
                                          status: e.target.value,
                                        })
                                      }
                                      className={cn("h-6 text-[10px] font-bold rounded-md border px-1.5 outline-none cursor-pointer", stStyle)}
                                    >
                                      <option value="pending">Pending</option>
                                      <option value="in_progress" disabled hidden>In Progress</option>
                                      <option value="under_review">Under Review</option>
                                      <option value="completed">Completed</option>
                                      <option value="on_hold">On Hold</option>
                                    </select>
                                    {isRunning ? (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          void handleSubTaskMutation({
                                            subTaskId: st.id,
                                            mutationAction: "update",
                                            status: "pending",
                                          })
                                        }
                                        className="h-6 px-2 text-[10px] font-bold rounded-md border border-rose-300 bg-rose-50 text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Square className="size-2.5 fill-current" />
                                        <span>Stop</span>
                                      </button>
                                    ) : !isTerminal ? (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          void handleSubTaskMutation({
                                            subTaskId: st.id,
                                            mutationAction: "update",
                                            status: "in_progress",
                                          })
                                        }
                                        className="h-6 px-2 text-[10px] font-bold rounded-md bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Play className="size-2.5 fill-current" />
                                        <span>Start</span>
                                      </button>
                                    ) : null}
                                  </>
                                ) : (
                                  <Badge variant="outline" className={cn("text-[10px] font-bold h-6", stStyle)}>
                                    {formatStatusLabel(st.status || "pending")}
                                  </Badge>
                                )}
                              </div>

                              {canEditTasks && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    if (window.confirm(`Delete task "${st.title}"?`)) {
                                      void handleSubTaskMutation({ subTaskId: st.id, mutationAction: "delete_subtask" });
                                    }
                                  }}
                                  className="h-6 w-6 rounded text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="size-3" />
                                </button>
                              )}
                            </div>

                            {(st.assigned_employee_name || st.created_at) && (
                              <div className="flex items-center justify-between text-[10px] text-slate-500">
                                <span className="truncate">{st.assigned_employee_name || ""}</span>
                                {st.created_at && <span>Created on {formatCreatedOnDate(st.created_at)}</span>}
                              </div>
                            )}
                          </div>

                          {isSelected && (
                            <div className="px-2.5 pb-2.5 pt-2 border-t border-slate-100 bg-slate-50/70 space-y-2">
                              {canEditTasks && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowDeliverableFormForId((p) => (p === st.id ? null : st.id))
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-200 bg-rose-50 text-rose-700 text-[10px] font-bold cursor-pointer"
                                >
                                  <Upload className="size-2.5" />
                                  <span>{showDeliverableFormForId === st.id ? "Close" : "Add Deliverable"}</span>
                                </button>
                              )}

                              {showDeliverableFormForId === st.id && canEditTasks && (
                                <form
                                  onSubmit={(e) => void handleCreateDeliverable(st.id, e)}
                                  onPaste={(e) => {
                                    const img = extractClipboardImageFile(e.clipboardData);
                                    if (img) {
                                      e.preventDefault();
                                      setDeliverableFiles((prev) => [...prev, img]);
                                      toast.success("Image pasted for deliverable");
                                    }
                                  }}
                                  className="p-2 rounded-lg bg-white border border-slate-200 space-y-1.5"
                                >
                                  <Input
                                    value={deliverableTitle}
                                    onChange={(e) => setDeliverableTitle(e.target.value)}
                                    placeholder="Deliverable name..."
                                    className="h-7 text-[11px]"
                                  />
                                  <div
                                    onDragEnter={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setDeliverableDragActive(true);
                                    }}
                                    onDragOver={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setDeliverableDragActive(true);
                                    }}
                                    onDragLeave={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setDeliverableDragActive(false);
                                    }}
                                    onDrop={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setDeliverableDragActive(false);
                                      const dropped = Array.from(e.dataTransfer?.files || []);
                                      if (dropped.length > 0) {
                                        setDeliverableFiles((prev) => [...prev, ...dropped]);
                                      }
                                    }}
                                    className="space-y-1.5"
                                  >
                                    <label
                                      className={`flex items-center gap-1.5 px-2 h-8 rounded-md border border-dashed text-[10px] cursor-pointer truncate ${
                                        deliverableDragActive
                                          ? "border-rose-500 bg-rose-50 text-rose-700 font-semibold"
                                          : "text-slate-500 border-slate-300"
                                      }`}
                                    >
                                      <Paperclip className="size-3 text-rose-600 shrink-0" />
                                      <span className="truncate">
                                        {deliverableFiles.length > 0
                                          ? `${deliverableFiles.length} file${deliverableFiles.length > 1 ? "s" : ""} selected — click or drop more`
                                          : "Upload, drop multiple images/files, or paste (Ctrl+V)"}
                                      </span>
                                      <input
                                        type="file"
                                        multiple
                                        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.json,.mp4,.mov,.webm"
                                        className="hidden"
                                        onChange={(e) => {
                                          const picked = Array.from(e.target.files || []);
                                          if (picked.length > 0) {
                                            setDeliverableFiles((prev) => [...prev, ...picked]);
                                          }
                                          e.currentTarget.value = "";
                                        }}
                                      />
                                    </label>
                                    {deliverablePreviews.length > 0 && (
                                      <div className="grid grid-cols-3 gap-1.5">
                                        {deliverablePreviews.map((prev, idx) => (
                                          <div key={`${prev.name}-${idx}`} className="relative rounded border bg-slate-50 p-1">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setDeliverableFiles((list) =>
                                                  list.filter((_, itemIdx) => itemIdx !== idx),
                                                )
                                              }
                                              className="absolute top-0.5 right-0.5 size-4 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                                            >
                                              <X className="size-2.5" />
                                            </button>
                                            {prev.isImage && prev.url ? (
                                              <img src={prev.url} alt={prev.name} className="h-14 w-full object-cover rounded" />
                                            ) : (
                                              <div className="text-[9px] text-slate-600 truncate px-1 py-2 text-center">
                                                {prev.name}
                                              </div>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  <Textarea
                                    rows={2}
                                    value={deliverableNotes}
                                    onChange={(e) => setDeliverableNotes(e.target.value)}
                                    placeholder="Notes (optional)..."
                                    className="text-[11px] min-h-10 resize-none"
                                  />
                                  <Button type="submit" size="sm" disabled={savingDeliverable} className="h-7 w-full text-[11px] bg-rose-600 hover:bg-rose-700 text-white">
                                    {savingDeliverable && <Loader2 className="size-3 mr-1 animate-spin" />}
                                    {deliverableFiles.length > 1
                                      ? `Save ${deliverableFiles.length} Deliverables`
                                      : "Save Deliverable"}
                                  </Button>
                                </form>
                              )}

                              <div className="space-y-1.5">
                                <span className="text-[10px] font-bold uppercase text-slate-500">
                                  Deliverables ({deliverables.length})
                                </span>
                                {deliverables.length === 0 ? (
                                  <p className="text-[10px] text-slate-400 italic">No deliverables yet</p>
                                ) : (
                                  deliverables
                                    .slice(0, visibleDeliverablesBySubTask[st.id] ?? 30)
                                    .map((deliv) => {
                                    const isDone = deliv.status === "completed" || deliv.status === "passed";
                                    const isDelivImg = isImageAttachment(deliv.file_url, deliv.file_type);
                                    const isCommentsOpen = openCommentsDelivId === deliv.id;
                                    const comments = Array.isArray(deliv.comments) ? deliv.comments : [];
                                    return (
                                      <div key={deliv.id} className="p-2 rounded-lg bg-white border border-slate-200 space-y-1.5">
                                        {deliv.file_url && isDelivImg ? (
                                          <button
                                            type="button"
                                            onClick={() => setPreviewImage({ url: deliv.file_url!, name: deliv.file_name })}
                                            className="block w-full rounded overflow-hidden border cursor-zoom-in"
                                          >
                                            <img src={deliv.file_url} alt={deliv.file_name} className="max-h-28 w-full object-contain" />
                                          </button>
                                        ) : null}
                                        <div className="text-[10px] font-bold text-slate-800 break-words flex items-center gap-1">
                                          {isDelivImg ? <ImageIcon className="size-3 text-rose-600 shrink-0" /> : <FileText className="size-3 text-slate-500 shrink-0" />}
                                          <span>{deliv.file_name}</span>
                                        </div>
                                        {deliv.notes && <p className="text-[10px] text-slate-500">{deliv.notes}</p>}
                                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100">
                                          {canEditTasks ? (
                                            <button
                                              type="button"
                                              disabled={busyDeliverableId === deliv.id}
                                              onClick={() =>
                                                void handleSubTaskMutation({
                                                  subTaskId: st.id,
                                                  deliverableId: deliv.id,
                                                  mutationAction: "deliverable_status",
                                                  status: isDone ? "pending" : "completed",
                                                })
                                              }
                                              className={cn(
                                                "h-6 px-2 rounded border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer",
                                                isDone ? "bg-emerald-600 text-white border-emerald-600" : "bg-white text-slate-600 border-slate-200",
                                              )}
                                            >
                                              <Check className="size-3" />
                                              <span>{isDone ? "Done" : "Mark Done"}</span>
                                            </button>
                                          ) : (
                                            <Badge variant="outline" className="text-[10px] h-6">
                                              {isDone ? "Done" : "Pending"}
                                            </Badge>
                                          )}

                                          <div className="flex items-center gap-1">
                                            {canEditTasks && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  void handleSubTaskMutation({
                                                    subTaskId: st.id,
                                                    deliverableId: deliv.id,
                                                    mutationAction: "delete_deliverable",
                                                  })
                                                }
                                                className="h-6 w-6 rounded text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer"
                                              >
                                                <Trash2 className="size-3" />
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => setOpenCommentsDelivId((p) => (p === deliv.id ? null : deliv.id))}
                                              className="h-6 px-1.5 rounded border border-slate-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                            >
                                              <MessageSquare className="size-3" />
                                              <span>{comments.length}</span>
                                            </button>
                                          </div>
                                        </div>

                                        {isCommentsOpen && (
                                          <div className="pt-1.5 border-t border-slate-100 space-y-1.5">
                                            {comments.map((c) => (
                                              <div key={c.id} className="p-1.5 rounded bg-slate-50 border text-[10px]">
                                                <span className="font-bold text-slate-800">{c.user_name}: </span>
                                                <span>{c.comment}</span>
                                              </div>
                                            ))}
                                            {canSendMessages && (
                                              <div className="flex items-center gap-1">
                                                <Input
                                                  value={delivCommentDrafts[deliv.id] || ""}
                                                  onChange={(e) =>
                                                    setDelivCommentDrafts((p) => ({ ...p, [deliv.id]: e.target.value }))
                                                  }
                                                  placeholder="Add comment..."
                                                  className="h-6 text-[10px]"
                                                />
                                                <Button
                                                  type="button"
                                                  size="sm"
                                                  disabled={!(delivCommentDrafts[deliv.id] || "").trim()}
                                                  onClick={() =>
                                                    void handleSubTaskMutation({
                                                      subTaskId: st.id,
                                                      deliverableId: deliv.id,
                                                      mutationAction: "comment_deliverable",
                                                      comment: (delivCommentDrafts[deliv.id] || "").trim(),
                                                    })
                                                  }
                                                  className="h-6 px-2 text-[10px]"
                                                >
                                                  Send
                                                </Button>
                                              </div>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })
                                )}
                                {deliverables.length > (visibleDeliverablesBySubTask[st.id] ?? 30) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setVisibleDeliverablesBySubTask((prev) => ({
                                        ...prev,
                                        [st.id]: Math.min(
                                          deliverables.length,
                                          (prev[st.id] ?? 30) + 30,
                                        ),
                                      }))
                                    }
                                    className="w-full py-1.5 rounded-lg border border-dashed border-rose-300 text-[10px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  >
                                    Showing {Math.min(visibleDeliverablesBySubTask[st.id] ?? 30, deliverables.length)} of{" "}
                                    {deliverables.length} — Scroll or click to load 30 more
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </aside>
            ) : (
              <aside className="hidden lg:flex w-72 border-l border-slate-200 bg-slate-50/70 flex-col items-center justify-center p-6 text-center shrink-0">
                <div className="size-10 rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mb-2">
                  <Lock className="size-4" />
                </div>
                <p className="text-xs font-bold text-slate-700">Tasks &amp; Deliverables Restricted</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Unlock chat access or sign in to view tasks and deliverables.
                </p>
              </aside>
            )}
          </main>
        </div>
      </SidebarProvider>

      {/* Image Preview Modal */}
      <Dialog open={Boolean(previewImage)} onOpenChange={(o) => !o && setPreviewImage(null)}>
        <DialogContent className="max-w-3xl p-4">
          <DialogTitle className="text-sm font-bold truncate">{previewImage?.name || "Image Preview"}</DialogTitle>
          {previewImage && (
            <img src={previewImage.url} alt={previewImage.name} className="max-h-[75vh] w-full object-contain rounded-lg" />
          )}
        </DialogContent>
      </Dialog>

      <AuthModalDialog
        open={signInOpen}
        onOpenChange={setSignInOpen}
        preventRedirect
        onSuccess={() => {
          void loadChat(true);
        }}
      />
    </div>
  );
}

export default function SharedWorkChatPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center gap-2 text-sm text-slate-600">
          <Loader2 className="size-5 animate-spin text-rose-600" />
          <span>Loading work chat...</span>
        </div>
      }
    >
      <SharedWorkChatContent />
    </Suspense>
  );
}
