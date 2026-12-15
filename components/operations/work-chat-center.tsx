"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  AtSign,
  Briefcase,
  Check,
  CheckSquare,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Globe,
  History,
  Image as ImageIcon,
  KeyRound,
  Languages,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  PanelLeftClose,
  PanelRightClose,
  Paperclip,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { io, type Socket } from "socket.io-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";
import { isWorkChatAllowed } from "@/lib/auth/work-chat-access";
import { toRoleRoutePath } from "@/lib/auth/role-routes";
import { formatIndianRelativeTime } from "@/lib/format-time";
import {
  formatSessionTimeLabel,
  getActiveRunningSessions,
  getSubtaskIndividualHoursList,
  isSubtaskRunningForUser,
} from "@/lib/operations/work-for-helpers";
import type {
  WorkChatAccessRequestRow,
  WorkChatMessageRow,
  WorkSubTaskItem,
  WorkTeamMember,
  WorkThreadSummary,
} from "@/lib/db/work-chat";
import type { SalesChatSourceType, SalesSourceDetails } from "@/lib/db/sales-work-chat";
import type { WorkChatRealtimeEvent } from "@/lib/realtime/work-chat-bus";
import { WorkChatAccessDialog } from "@/components/operations/work-chat-access-dialog";

interface SelectedTaskMeta {
  id: number;
  title: string;
  status: string;
  urgency: string;
  institution_id: number | null;
  client_name: string | null;
  assigned_employee_name: string | null;
  project_leader_name: string | null;
  cost?: number;
  price?: number;
  currency?: string;
  sub_tasks?: WorkSubTaskItem[];
  team_members?: WorkTeamMember[];
  can_add_subtask?: boolean;
  can_edit_subtasks?: boolean;
  can_send_message?: boolean;
  chat_role?: "viewer" | "commenter" | "editor" | null;
  pending_invite_token?: string | null;
  pending_invite_message?: string | null;
  can_manage_all_deliverables?: boolean;
  can_delete_work_subtasks?: boolean;
  can_manage_chat_access?: boolean;
  can_participate?: boolean;
  access_mode?: "assigned_only" | "approval_required" | "anyone_with_link";
  approval_status?: "assigned" | "approved" | "pending" | "rejected" | "invited" | "none";
  pending_requests_count?: number;
  source_type?: SalesChatSourceType | null;
  source_id?: string | null;
  source_details?: SalesSourceDetails | null;
}

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      }) => void)
    | null;
  onend: (() => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
};

const SALES_SOURCE_BADGE_MAP: Record<string, { label: string; className: string }> = {
  enquiry: {
    label: "Enquiry",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  booking: {
    label: "Booking",
    className: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
  },
  order: {
    label: "Order",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
};

const DELIVERABLE_STATUS_CLASS_MAP: Record<string, string> = {
  completed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40",
  passed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40",
  failed: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40",
  stuck: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/40",
  in_progress: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/40",
  ready_for_testing: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/40",
  awaiting_confirmation: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/40",
  pending: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
};

const STATUS_STYLE_MAP: Record<string, string> = {
  pending: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300",
  in_progress: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300",
  under_review: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300",
  rework: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300",
  recheck: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300",
  on_hold: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300",
  cancelled: "bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400",
  failed: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300",
};

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatCreatedOnDate(value: string | null | undefined): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isImageAttachment(url: string | null | undefined, type: string | null | undefined): boolean {
  if (type && (type.startsWith("image/") || /^(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(type.trim()))) {
    return true;
  }
  if (!url) return false;
  return /\.(png|jpe?g|webp|gif|svg|avif|bmp)(\?|$)/i.test(url);
}

function extractClipboardImageFiles(clipboardData: DataTransfer | null): File[] {
  if (!clipboardData) return [];
  const collected: File[] = [];
  const stamp = Date.now();
  const items = Array.from(clipboardData.items || []);
  items.forEach((item) => {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const raw = item.getAsFile();
      if (raw) collected.push(raw);
    }
  });
  if (collected.length === 0) {
    const files = Array.from(clipboardData.files || []);
    files.forEach((f) => {
      if (f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(f.name)) {
        collected.push(f);
      }
    });
  }
  return collected.map((rawFile, idx) => {
    const isGenericName = !rawFile.name || /^image\.(png|jpe?g|webp|gif|bmp)$/i.test(rawFile.name);
    if (!isGenericName) return rawFile;
    const mimeExt = rawFile.type.split("/")[1]?.replace("jpeg", "jpg").replace("+xml", "") || "png";
    return new File([rawFile], `pasted-image-${stamp}-${idx + 1}.${mimeExt}`, {
      type: rawFile.type || `image/${mimeExt}`,
    });
  });
}

function extractClipboardImageFile(clipboardData: DataTransfer | null): File | null {
  return extractClipboardImageFiles(clipboardData)[0] ?? null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function detectActiveMention(
  text: string,
  cursorPos: number,
): { query: string; startIndex: number; endIndex: number } | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const beforeCursor = text.slice(0, safeCursor);
  const match = beforeCursor.match(/(?:^|[\s\n])@([^@\n]{0,40})$/);
  if (!match) return null;
  const query = match[1] ?? "";
  const atPos = beforeCursor.lastIndexOf("@");
  if (atPos < 0) return null;
  return {
    query,
    startIndex: atPos,
    endIndex: safeCursor,
  };
}

function extractMentionedUserIds(text: string, members: WorkTeamMember[]): number[] {
  if (!text.includes("@") || members.length === 0) return [];
  const lower = text.toLowerCase();
  const ids = new Set<number>();
  for (const m of members) {
    if (!Number.isInteger(m.id) || m.id <= 0 || !m.name.trim()) continue;
    const token = `@${m.name.trim().toLowerCase()}`;
    if (lower.includes(token)) {
      ids.add(m.id);
    }
  }
  return Array.from(ids);
}

function renderMessageWithMentions(
  text: string,
  members: WorkTeamMember[],
  isMine: boolean,
): React.ReactNode {
  if (!text.includes("@") || members.length === 0) return text;
  const uniqueNames = Array.from(
    new Set(members.map((m) => m.name.trim()).filter(Boolean)),
  ).sort((a, b) => b.length - a.length);
  if (uniqueNames.length === 0) return text;

  const pattern = new RegExp(`(@(?:${uniqueNames.map(escapeRegExp).join("|")}))(?=$|\\s|[.,!?;:)])`, "gi");
  const segments = text.split(pattern);
  if (segments.length <= 1) return text;

  return segments.map((part, idx) => {
    if (part.startsWith("@") && uniqueNames.some((n) => `@${n}`.toLowerCase() === part.toLowerCase())) {
      return (
        <span
          key={idx}
          className={cn(
            "inline-block font-bold rounded px-1 py-0.25",
            isMine
              ? "bg-rose-200/80 text-rose-900 dark:bg-rose-800/70 dark:text-rose-100"
              : "bg-primary/15 text-primary",
          )}
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function WorkChatCenter({
  className,
  iconClassName,
}: {
  className?: string;
  iconClassName?: string;
} = {}) {
  const { accessToken, user } = useAuthStore();
  const pathname = usePathname();
  const router = useRouter();
  const allowed = isWorkChatAllowed(user, pathname);
  const [totalUnread, setTotalUnread] = useState(0);

  const workChatHref = useMemo(
    () => toRoleRoutePath("/admin/operations/work-chat", user),
    [user],
  );

  const fetchUnreadSummary = useCallback(async () => {
    if (!accessToken || !allowed) return;
    try {
      const res = await fetch("/api/admin/operations/work-chat?summary=unread", {
        headers: { Authorization: `Bearer ${accessToken}` },
        credentials: "include",
      });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success) {
        setTotalUnread(Number(json.totalUnread || 0));
      }
    } catch {
      // Non-fatal background unread sync
    }
  }, [accessToken, allowed]);

  useEffect(() => {
    if (!accessToken || !allowed) return;
    const t = window.setTimeout(() => {
      void fetchUnreadSummary();
    }, 0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchUnreadSummary();
      }
    }, 45000);

    const handleCustomOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ taskId?: number }>).detail;
      const target =
        detail?.taskId && Number.isInteger(detail.taskId)
          ? `${workChatHref}?taskId=${detail.taskId}`
          : workChatHref;
      router.push(target);
    };
    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        void fetchUnreadSummary();
      }
    };
    const handleWorkChatRefresh = () => {
      void fetchUnreadSummary();
    };

    window.addEventListener("open-work-chat", handleCustomOpen);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("work-chat-refresh", handleWorkChatRefresh);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(intervalId);
      window.removeEventListener("open-work-chat", handleCustomOpen);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("work-chat-refresh", handleWorkChatRefresh);
    };
  }, [accessToken, allowed, fetchUnreadSummary, router, workChatHref]);

  if (!accessToken || !allowed) {
    return null;
  }

  return (
    <Link
      href={workChatHref}
      title="Work Chat (Real-Time Messages)"
      aria-label={`Work Chat${totalUnread > 0 ? `, ${totalUnread} unread` : ""}`}
      className={
        className ||
        "relative inline-flex items-center justify-center p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
      }
    >
      <MessageSquare className={iconClassName || "size-4"} />
      {totalUnread > 0 && (
        <span className="absolute -top-1 -right-1 bg-rose-600 text-white text-[10px] font-bold min-w-4 h-4 px-1 rounded-full flex items-center justify-center animate-in zoom-in-50">
          {totalUnread > 99 ? "99+" : totalUnread}
        </span>
      )}
    </Link>
  );
}

export function WorkChatPageView({ initialTaskId = null }: { initialTaskId?: number | null }) {
  const { accessToken, user } = useAuthStore();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAllowed = isWorkChatAllowed(user, pathname);
  const isStudentOrParent = !isAllowed;

  const queryTaskId = useMemo(() => {
    const raw = searchParams?.get("taskId");
    const parsed = raw ? Number(raw) : Number(initialTaskId);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }, [initialTaskId, searchParams]);

  const open = true;
  const setOpen = useCallback((_next?: boolean) => {}, []);
  const [threads, setThreads] = useState<WorkThreadSummary[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [hasMoreThreads, setHasMoreThreads] = useState(false);
  const [loadingMoreThreads, setLoadingMoreThreads] = useState(false);

  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [selectedTaskMeta, setSelectedTaskMeta] = useState<SelectedTaskMeta | null>(null);
  const [messages, setMessages] = useState<WorkChatMessageRow[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [visibleDeliverablesBySubTask, setVisibleDeliverablesBySubTask] = useState<Record<string, number>>({});

  const [selectedSubTaskId, setSelectedSubTaskId] = useState<string | null>(null);
  const [filterBySubTask, setFilterBySubTask] = useState(false);
  const [showMobileTasks, setShowMobileTasks] = useState(false);
  const [showWorksPane, setShowWorksPane] = useState(true);
  const [showTasksPane, setShowTasksPane] = useState(true);
  const [salesDetailsExpanded, setSalesDetailsExpanded] = useState(true);
  const [accessDialogOpen, setAccessDialogOpen] = useState(false);
  const [requestingChatAccess, setRequestingChatAccess] = useState(false);
  const [panelAccessRequests, setPanelAccessRequests] = useState<WorkChatAccessRequestRow[]>([]);
  const prevParticipationByTaskRef = useRef<Map<number, boolean>>(new Map());

  const [showAddSubTask, setShowAddSubTask] = useState(false);
  const [subTaskTitle, setSubTaskTitle] = useState("");
  const [subTaskAssigneeIds, setSubTaskAssigneeIds] = useState<number[]>([]);
  const [showSubTaskAssigneeDropdown, setShowSubTaskAssigneeDropdown] = useState(false);
  const [subTaskCost, setSubTaskCost] = useState("");
  const [subTaskUrgency, setSubTaskUrgency] = useState("medium");
  const [subTaskDueDate, setSubTaskDueDate] = useState("");
  const [addingSubTask, setAddingSubTask] = useState(false);

  const [showDeliverableFormForId, setShowDeliverableFormForId] = useState<string | null>(null);
  const [deliverableTitleInput, setDeliverableTitleInput] = useState("");
  const [deliverableNotesInput, setDeliverableNotesInput] = useState("");
  const [deliverableFiles, setDeliverableFiles] = useState<File[]>([]);
  const [deliverablePreviews, setDeliverablePreviews] = useState<
    Array<{ url: string | null; name: string; isImage: boolean; size: number }>
  >([]);
  const [deliverableDragActive, setDeliverableDragActive] = useState(false);
  const [savingDeliverable, setSavingDeliverable] = useState(false);

  const appendDeliverableFiles = useCallback((incoming: File[]) => {
    if (!incoming || incoming.length === 0) return;
    setDeliverableFiles((prev) => {
      const next = [...prev];
      for (const f of incoming) {
        const dup = next.some(
          (x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified,
        );
        if (!dup) next.push(f);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (deliverableFiles.length === 0) {
      setDeliverablePreviews([]);
      return;
    }
    const createdUrls: string[] = [];
    const entries = deliverableFiles.map((file) => {
      const looksLikeImage =
        file.type.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(file.name);
      if (!looksLikeImage) {
        return { url: null, name: file.name, isImage: false, size: file.size || 0 };
      }
      const objectUrl = URL.createObjectURL(file);
      createdUrls.push(objectUrl);
      return { url: objectUrl, name: file.name, isImage: true, size: file.size || 0 };
    });
    setDeliverablePreviews(entries);
    return () => {
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [deliverableFiles]);

  const [activeDeliverablePanel, setActiveDeliverablePanel] = useState<{
    deliverableId: string;
    tab: "comments" | "history";
  } | null>(null);
  const [deliverableCommentInput, setDeliverableCommentInput] = useState<Record<string, string>>({});
  const [busyDeliverableId, setBusyDeliverableId] = useState<string | null>(null);

  const [openCommentsSubTaskId, setOpenCommentsSubTaskId] = useState<string | null>(null);
  const [subTaskCommentInput, setSubTaskCommentInput] = useState<Record<string, string>>({});
  const [busySubTaskId, setBusySubTaskId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");
  const [composerText, setComposerText] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<{
    url: string;
    name: string;
    type: string;
  } | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [listeningVoice, setListeningVoice] = useState(false);
  const [holdingVoice, setHoldingVoice] = useState(false);
  const [replyingTo, setReplyingTo] = useState<WorkChatMessageRow | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<number | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string } | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<number | null>(null);
  const [translateMenuMessageId, setTranslateMenuMessageId] = useState<number | null>(null);
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const [messageTranslations, setMessageTranslations] = useState<
    Record<
      number,
      {
        hi?: string;
        en?: string;
        de?: string;
        fr?: string;
        it?: string;
        activeLang: "original" | "hi" | "en" | "de" | "fr" | "it";
      }
    >
  >({});
  const [nowMs, setNowMs] = useState<number>(0);
  const [timerNowMs, setTimerNowMs] = useState<number>(() => Date.now());
  const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
  const [editingMessageText, setEditingMessageText] = useState("");
  const [savingEditMessage, setSavingEditMessage] = useState(false);
  const [deletingMessageId, setDeletingMessageId] = useState<number | null>(null);
  const [mentionState, setMentionState] = useState<{
    query: string;
    startIndex: number;
    endIndex: number;
  } | null>(null);
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  const selectedTaskIdRef = useRef(selectedTaskId);
  const latestRequestTaskIdRef = useRef<number | null>(null);
  const threadsRef = useRef(threads);
  const messagesRef = useRef(messages);
  const loadingMoreThreadsRef = useRef(false);
  const lastThreadsFetchRef = useRef<{ at: number; key: string }>({ at: 0, key: "" });
  const threadsInFlightRef = useRef<Promise<void> | null>(null);
  const loadingOlderMessagesRef = useRef(false);
  const composerTextRef = useRef(composerText);
  const replyingToRef = useRef(replyingTo);
  const highlightTimeoutRef = useRef<number | null>(null);
  const speechUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speechRecognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceBaseTextRef = useRef("");
  const voiceTranscriptRef = useRef("");
  const voiceAutoSendRef = useRef(false);
  const voiceCancelledRef = useRef(false);
  const voiceHoldStartRef = useRef<number | null>(null);
  const voiceIgnorePointerUpRef = useRef(false);

  useEffect(() => {
    composerTextRef.current = composerText;
  }, [composerText]);

  useEffect(() => {
    replyingToRef.current = replyingTo;
  }, [replyingTo]);

  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    selectedTaskIdRef.current = selectedTaskId;
  }, [selectedTaskId]);

  const authHeaders = useMemo(
    () => (accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined),
    [accessToken],
  );

  const tasksBoardHref = useMemo(
    () => toRoleRoutePath("/admin/operations/work", user),
    [user],
  );

  const scrollToBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    });
  }, []);

  const removeDeletedWorkFromView = useCallback(
    (taskId: number) => {
      prevParticipationByTaskRef.current.delete(taskId);
      setThreads((prev) => {
        const next = prev.filter((t) => t.task_id !== taskId);
        if (next.length !== prev.length) {
          setTotalUnread(next.reduce((acc, item) => acc + item.unread_count, 0));
        }
        return next;
      });
      if (selectedTaskIdRef.current === taskId) {
        latestRequestTaskIdRef.current = null;
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
        speechUtteranceRef.current = null;
        setSpeakingMessageId(null);
        setSelectedTaskId(null);
        setSelectedTaskMeta(null);
        setMessages([]);
        setSelectedSubTaskId(null);
        setFilterBySubTask(false);
        setShowMobileTasks(false);
        setShowAddSubTask(false);
        setShowDeliverableFormForId(null);
        setActiveDeliverablePanel(null);
        setOpenCommentsSubTaskId(null);
        setReplyingTo(null);
        setMentionState(null);
        setPreviewImage(null);
        setTranslateMenuMessageId(null);
        setEditingMessageId(null);
        setEditingMessageText("");
        setPanelAccessRequests([]);
        setAccessDialogOpen(false);
        if (searchParams?.get("taskId") === String(taskId) && pathname) {
          router.replace(pathname);
        }
      }
    },
    [pathname, router, searchParams],
  );

  const fetchThreads = useCallback(
    async (opts?: { showLoader?: boolean; append?: boolean; offset?: number; search?: string; onlyUnread?: boolean; force?: boolean }) => {
      if (!accessToken || isStudentOrParent) return;
      const isAppend = Boolean(opts?.append);
      const offset = isAppend ? (opts?.offset ?? threadsRef.current.length) : 0;
      const activeSearch = (opts?.search ?? searchQuery).trim();
      const activeOnlyUnread = opts?.onlyUnread ?? (filterMode === "unread");
      const reqKey = `${offset}:${activeSearch}:${activeOnlyUnread ? 1 : 0}`;
      if (!isAppend && !opts?.force) {
        if (threadsInFlightRef.current && lastThreadsFetchRef.current.key === reqKey) {
          return threadsInFlightRef.current;
        }
        if (lastThreadsFetchRef.current.key === reqKey && Date.now() - lastThreadsFetchRef.current.at < 2500) {
          return;
        }
      }
      if (isAppend) {
        if (loadingMoreThreadsRef.current) return;
        loadingMoreThreadsRef.current = true;
        setLoadingMoreThreads(true);
      } else if (opts?.showLoader) {
        setLoadingThreads(true);
      }
      lastThreadsFetchRef.current = { at: Date.now(), key: reqKey };
      const runFetch = (async () => {
        try {
          const qs = new URLSearchParams({
            limit: "30",
            offset: String(offset),
          });
          if (activeSearch) qs.set("search", activeSearch);
          if (activeOnlyUnread) qs.set("onlyUnread", "true");

          const res = await fetch(`/api/admin/operations/work-chat?${qs.toString()}`, {
            headers: authHeaders,
            credentials: "include",
          });
        if (!res.ok) return;
        const json = await res.json();
        if (json?.success) {
          const nextThreads = Array.isArray(json.threads) ? (json.threads as WorkThreadSummary[]) : [];
          if (isAppend) {
            setThreads((prev) => {
              const seen = new Set(prev.map((t) => t.task_id));
              const merged = [...prev];
              for (const item of nextThreads) {
                if (!seen.has(item.task_id)) {
                  seen.add(item.task_id);
                  merged.push(item);
                }
              }
              return merged;
            });
            setHasMoreThreads(Boolean(json.hasMore));
          } else {
            if (threadsRef.current.length > 30 && !activeSearch && !activeOnlyUnread) {
              setThreads((prev) => {
                const topIds = new Set(nextThreads.map((t) => t.task_id));
                const rest = prev.filter((t) => !topIds.has(t.task_id));
                return [...nextThreads, ...rest];
              });
            } else {
              setThreads(nextThreads);
              setHasMoreThreads(Boolean(json.hasMore));
            }
            const currentId = selectedTaskIdRef.current;
            if (
              currentId &&
              !json.hasMore &&
              !activeSearch &&
              !activeOnlyUnread &&
              !nextThreads.some((t) => t.task_id === currentId)
            ) {
              removeDeletedWorkFromView(currentId);
            }
          }
          setTotalUnread(Number(json.totalUnread || 0));
        }
      } catch {
        // Non-fatal background fetch failure
      } finally {
        if (isAppend) {
          loadingMoreThreadsRef.current = false;
          setLoadingMoreThreads(false);
        } else {
          threadsInFlightRef.current = null;
        }
        setLoadingThreads(false);
      }
      })();
      if (!isAppend) {
        threadsInFlightRef.current = runFetch;
      }
      return runFetch;
    },
    [accessToken, authHeaders, filterMode, isStudentOrParent, removeDeletedWorkFromView, searchQuery],
  );

  const fetchMessagesForTask = useCallback(
    async (taskId: number) => {
      if (!accessToken) return;
      latestRequestTaskIdRef.current = taskId;
      setLoadingMessages(true);
      try {
        const res = await fetch(
          `/api/admin/operations/work-chat?taskId=${taskId}&limit=30&markRead=true`,
          {
            headers: authHeaders,
            credentials: "include",
          },
        );
        const json = await res.json();
        if (res.status === 404) {
          if (latestRequestTaskIdRef.current === taskId) {
            removeDeletedWorkFromView(taskId);
            toast.error("This work has been deleted or is no longer available.");
          }
          return;
        }
        if (!res.ok) {
          throw new Error(json?.error || "Failed to load work conversation");
        }
        if (latestRequestTaskIdRef.current !== taskId) return;
        const nextTaskMeta = (json.task || null) as SelectedTaskMeta | null;
        if (nextTaskMeta) {
          const prevCan = prevParticipationByTaskRef.current.get(taskId);
          const nextCan = nextTaskMeta.can_participate !== false;
          if (prevCan === false && nextCan) {
            toast.success(`Your request for "${nextTaskMeta.title}" was approved! You can start chatting now.`);
          }
          prevParticipationByTaskRef.current.set(taskId, nextCan);
        }
        setSelectedTaskMeta(nextTaskMeta);
        setMessages(Array.isArray(json.messages) ? json.messages : []);
        setHasMoreMessages(Boolean(json.hasMore));
        setThreads((prev) => {
          const cleared = prev.find((t) => t.task_id === taskId)?.unread_count || 0;
          if (cleared > 0) {
            setTotalUnread((u) => Math.max(0, u - cleared));
          }
          return prev.map((t) => (t.task_id === taskId ? { ...t, unread_count: 0 } : t));
        });
        scrollToBottom();
      } catch (err: unknown) {
        if (latestRequestTaskIdRef.current === taskId) {
          toast.error(err instanceof Error ? err.message : "Failed to load work chat");
        }
      } finally {
        if (latestRequestTaskIdRef.current === taskId) {
          setLoadingMessages(false);
        }
      }
    },
    [accessToken, authHeaders, removeDeletedWorkFromView, scrollToBottom],
  );

  const fetchOlderMessages = useCallback(async () => {
    const taskId = selectedTaskIdRef.current;
    const currentMsgs = messagesRef.current;
    if (!accessToken || !taskId || currentMsgs.length === 0) return;
    if (loadingOlderMessagesRef.current || !hasMoreMessages) return;
    const oldestId = currentMsgs[0]?.id;
    if (!oldestId) return;

    loadingOlderMessagesRef.current = true;
    setLoadingOlderMessages(true);
    const container = messagesContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;

    try {
      const res = await fetch(
        `/api/admin/operations/work-chat?taskId=${taskId}&beforeId=${oldestId}&limit=30&markRead=false`,
        {
          headers: authHeaders,
          credentials: "include",
        },
      );
      if (!res.ok) return;
      const json = await res.json();
      if (latestRequestTaskIdRef.current !== taskId) return;
      const older = Array.isArray(json.messages) ? (json.messages as WorkChatMessageRow[]) : [];
      setHasMoreMessages(Boolean(json.hasMore));
      if (older.length > 0) {
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const uniqueOlder = older.filter((m) => !seen.has(m.id));
          return uniqueOlder.length > 0 ? [...uniqueOlder, ...prev] : prev;
        });
        window.requestAnimationFrame(() => {
          if (container) {
            const delta = container.scrollHeight - prevScrollHeight;
            container.scrollTop = prevScrollTop + delta;
          }
        });
      }
    } catch {
      // Non-fatal pagination error
    } finally {
      loadingOlderMessagesRef.current = false;
      setLoadingOlderMessages(false);
    }
  }, [accessToken, authHeaders, hasMoreMessages]);

  const handleAcceptInvitation = useCallback(
    async (taskId: number, inviteToken: string) => {
      if (!accessToken || !inviteToken) return;
      setRequestingChatAccess(true);
      try {
        const res = await fetch("/api/admin/operations/work-chat/access", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...authHeaders,
          },
          body: JSON.stringify({ taskId, action: "accept_invite", inviteToken }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to accept invitation");
        toast.success(json.message || "Invitation accepted!");
        await Promise.all([fetchThreads(), fetchMessagesForTask(taskId)]);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to accept invitation");
      } finally {
        setRequestingChatAccess(false);
      }
    },
    [accessToken, authHeaders, fetchMessagesForTask, fetchThreads],
  );

  const handleRequestChatParticipation = useCallback(
    async (taskId: number, token?: string | null) => {
      if (!accessToken) return;
      setRequestingChatAccess(true);
      try {
        const res = await fetch("/api/admin/operations/work-chat/access", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...authHeaders,
          },
          body: JSON.stringify({ taskId, ...(token ? { token } : {}) }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to request access");
        toast.success(json.message || "Request updated");
        await Promise.all([fetchThreads(), fetchMessagesForTask(taskId)]);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to request access");
      } finally {
        setRequestingChatAccess(false);
      }
    },
    [accessToken, authHeaders, fetchMessagesForTask, fetchThreads],
  );

  const fetchPanelAccessRequests = useCallback(
    async (taskId: number) => {
      if (!accessToken || !taskId) return;
      try {
        const res = await fetch(`/api/admin/operations/work-chat/access?taskId=${taskId}`, {
          headers: authHeaders,
          cache: "no-store",
        });
        const json = await res.json();
        if (res.ok && json?.can_manage) {
          setPanelAccessRequests(Array.isArray(json.requests) ? json.requests : []);
        } else {
          setPanelAccessRequests([]);
        }
      } catch {
        // Non-fatal
      }
    },
    [accessToken, authHeaders],
  );

  useEffect(() => {
    if (selectedTaskId && selectedTaskMeta?.can_manage_chat_access) {
      void fetchPanelAccessRequests(selectedTaskId);
    } else {
      setPanelAccessRequests([]);
    }
  }, [fetchPanelAccessRequests, selectedTaskId, selectedTaskMeta?.can_manage_chat_access]);

  // Live poll fallback while waiting for approval so user unlocks immediately without refresh
  useEffect(() => {
    if (!accessToken || !selectedTaskId || selectedTaskMeta?.can_participate !== false) return;
    const id = window.setInterval(() => {
      void fetchMessagesForTask(selectedTaskId);
      void fetchThreads();
    }, 3000);
    return () => window.clearInterval(id);
  }, [accessToken, fetchMessagesForTask, fetchThreads, selectedTaskId, selectedTaskMeta?.can_participate]);

  const stopAudioPlayback = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    speechUtteranceRef.current = null;
    setSpeakingMessageId(null);
  }, []);

  const handleSelectWork = useCallback(
    (taskId: number) => {
      if (speechRecognitionRef.current) {
        voiceCancelledRef.current = true;
        voiceAutoSendRef.current = false;
        try {
          speechRecognitionRef.current.abort();
        } catch {
          // Ignore abort errors on inactive recognition
        }
        speechRecognitionRef.current = null;
        setListeningVoice(false);
        setHoldingVoice(false);
      }
      setSelectedTaskId(taskId);
      setSelectedSubTaskId(null);
      setFilterBySubTask(false);
      setShowMobileTasks(false);
      setShowAddSubTask(false);
      setShowDeliverableFormForId(null);
      setActiveDeliverablePanel(null);
      setOpenCommentsSubTaskId(null);
      setReplyingTo(null);
      setMentionState(null);
      setPreviewImage(null);
      setTranslateMenuMessageId(null);
      setEditingMessageId(null);
      setEditingMessageText("");
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      speechUtteranceRef.current = null;
      setSpeakingMessageId(null);
      setSubTaskTitle("");
      setSubTaskAssigneeIds([]);
      setShowSubTaskAssigneeDropdown(false);
      setSubTaskCost("");
      setDeliverableTitleInput("");
      setDeliverableNotesInput("");
      setDeliverableFiles([]);
      setDeliverableDragActive(false);
      setMessages([]);
      setHasMoreMessages(false);
      setVisibleDeliverablesBySubTask({});
      const thread = threadsRef.current.find((item) => item.task_id === taskId);
      setSalesDetailsExpanded(true);
      if (thread) {
        setSelectedTaskMeta({
          id: thread.task_id,
          title: thread.title,
          status: thread.status,
          urgency: thread.urgency,
          institution_id: thread.institution_id,
          client_name: thread.client_name,
          assigned_employee_name: thread.assigned_employee_name,
          project_leader_name: thread.project_leader_name,
          cost: thread.cost,
          price: thread.price,
          currency: thread.currency,
          sub_tasks: thread.sub_tasks || [],
          source_type: (thread.source_type as SalesChatSourceType | null | undefined) ?? null,
          source_id: thread.source_id ?? null,
          source_details: (thread.source_details as unknown as SalesSourceDetails | null | undefined) ?? null,
        });
      } else {
        setSelectedTaskMeta(null);
      }
    },
    [],
  );

  const handleBackToWorksList = useCallback(() => {
    if (speechRecognitionRef.current) {
      voiceCancelledRef.current = true;
      voiceAutoSendRef.current = false;
      try {
        speechRecognitionRef.current.abort();
      } catch {
        // Ignore abort errors on inactive recognition
      }
      speechRecognitionRef.current = null;
      setListeningVoice(false);
      setHoldingVoice(false);
    }
    stopAudioPlayback();
    setSelectedTaskId(null);
    setSelectedSubTaskId(null);
    setFilterBySubTask(false);
    setShowMobileTasks(false);
    setShowAddSubTask(false);
    setShowDeliverableFormForId(null);
    setActiveDeliverablePanel(null);
    setOpenCommentsSubTaskId(null);
    setReplyingTo(null);
    setMentionState(null);
    setPreviewImage(null);
    setTranslateMenuMessageId(null);
    setEditingMessageId(null);
    setEditingMessageText("");
    setShowSubTaskAssigneeDropdown(false);
  }, [stopAudioPlayback]);

  // Initial load, background sync & listen for global open-work-chat triggers
  useEffect(() => {
    if (!accessToken || isStudentOrParent) return;
    const t = window.setTimeout(() => {
      void fetchThreads();
    }, 0);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchThreads({ force: true });
      }
    }, 45000);

    let lastFocusRefreshAt = 0;
    const handleFocusRefresh = () => {
      if (Date.now() - lastFocusRefreshAt < 15000) return;
      lastFocusRefreshAt = Date.now();
      void fetchThreads();
    };
    const handleVisibilityRefresh = () => {
      if (document.visibilityState === "visible") {
        handleFocusRefresh();
      }
    };

    const handleCustomOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ taskId?: number }>).detail;
      setOpen(true);
      if (detail?.taskId && Number.isInteger(detail.taskId)) {
        handleSelectWork(detail.taskId);
      }
    };
    window.addEventListener("open-work-chat", handleCustomOpen);
    window.addEventListener("focus", handleFocusRefresh);
    document.addEventListener("visibilitychange", handleVisibilityRefresh);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(intervalId);
      window.removeEventListener("open-work-chat", handleCustomOpen);
      window.removeEventListener("focus", handleFocusRefresh);
      document.removeEventListener("visibilitychange", handleVisibilityRefresh);
    };
  }, [accessToken, isStudentOrParent, fetchThreads, handleSelectWork]);

  // Refresh threads when opening dialog or when search/filter changes
  useEffect(() => {
    if (!open || !accessToken || isStudentOrParent) return;
    const timer = window.setTimeout(() => {
      void fetchThreads({ showLoader: threadsRef.current.length === 0 });
    }, searchQuery.trim() ? 220 : 0);
    return () => window.clearTimeout(timer);
  }, [open, accessToken, isStudentOrParent, fetchThreads, searchQuery, filterMode]);

  // Apply explicit taskId query parameter when opening Work Chat page
  useEffect(() => {
    if (!queryTaskId) return;
    handleSelectWork(queryTaskId);
  }, [queryTaskId, handleSelectWork]);

  // Auto-select first work thread on desktop/tablet when none is selected yet.
  // On mobile (< 768px), keep the user on the All Works list until they tap a work.
  useEffect(() => {
    if (!open || selectedTaskId || threads.length === 0) return;
    if (typeof window !== "undefined" && window.innerWidth < 768) return;
    const timer = window.setTimeout(() => {
      handleSelectWork(threads[0].task_id);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, selectedTaskId, threads, handleSelectWork]);

  // Load messages when selectedTaskId changes while open
  useEffect(() => {
    if (!open || !selectedTaskId || !accessToken) return;
    const timer = window.setTimeout(() => {
      void fetchMessagesForTask(selectedTaskId);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, selectedTaskId, accessToken, fetchMessagesForTask]);

  const handleIncomingRealtimeEvent = useCallback(
    (ev: WorkChatRealtimeEvent) => {
      if (ev.type === "work_deleted") {
        const wasViewing = selectedTaskIdRef.current === ev.taskId;
        const deletedTitle = typeof ev.payload?.title === "string" ? ev.payload.title : "";
        removeDeletedWorkFromView(ev.taskId);
        if (wasViewing) {
          toast.info(deletedTitle ? `Work "${deletedTitle}" was deleted.` : "This work was deleted.");
        }
        return;
      }

      if (ev.type === "subtask_added" || ev.type === "subtask_updated") {
        const subTasks = Array.isArray(ev.payload?.subTasks)
          ? (ev.payload.subTasks as WorkSubTaskItem[])
          : null;
        if (subTasks) {
          setThreads((prev) =>
            prev.map((t) => (t.task_id === ev.taskId ? { ...t, sub_tasks: subTasks } : t)),
          );
          if (selectedTaskIdRef.current === ev.taskId) {
            setSelectedTaskMeta((prev) => (prev ? { ...prev, sub_tasks: subTasks } : prev));
          }
        }
        return;
      }

      if (ev.type === "message_edited") {
        const editedMsg = ev.payload?.message as WorkChatMessageRow | undefined;
        if (!editedMsg?.id) return;
        const previewText =
          editedMsg.message?.trim() ||
          (editedMsg.attachment_name ? `[Attachment] ${editedMsg.attachment_name}` : "");
        const replyPreview =
          previewText.length > 240 ? `${previewText.slice(0, 237)}...` : previewText;

        if (selectedTaskIdRef.current === ev.taskId) {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id === editedMsg.id) return editedMsg;
              if (m.reply_to_message_id === editedMsg.id) {
                return { ...m, reply_to_message: replyPreview };
              }
              return m;
            }),
          );
          setMessageTranslations((prev) => {
            if (!prev[editedMsg.id]) return prev;
            const copy = { ...prev };
            delete copy[editedMsg.id];
            return copy;
          });
        }
        setThreads((prev) =>
          prev.map((t) =>
            t.task_id === ev.taskId && t.last_message_id === editedMsg.id
              ? { ...t, last_message: previewText }
              : t,
          ),
        );
        return;
      }

      if (ev.type === "message_deleted") {
        const deletedId = Number(ev.payload?.deletedMessageId);
        const latestMsg = (ev.payload?.latestMessage as WorkChatMessageRow | null | undefined) || null;
        if (!Number.isInteger(deletedId) || deletedId <= 0) return;

        if (selectedTaskIdRef.current === ev.taskId) {
          setMessages((prev) =>
            prev
              .filter((m) => m.id !== deletedId)
              .map((m) =>
                m.reply_to_message_id === deletedId
                  ? { ...m, reply_to_message: "[Message deleted]" }
                  : m,
              ),
          );
          setEditingMessageId((curr) => (curr === deletedId ? null : curr));
          setReplyingTo((curr) => (curr?.id === deletedId ? null : curr));
        }
        setThreads((prev) =>
          prev.map((t) => {
            if (t.task_id !== ev.taskId) return t;
            const nextCount = Math.max(0, t.message_count - 1);
            if (t.last_message_id !== deletedId) {
              return { ...t, message_count: nextCount };
            }
            const nextPreview = latestMsg?.message?.trim()
              ? latestMsg.message.trim()
              : latestMsg?.attachment_name
                ? `[Attachment] ${latestMsg.attachment_name}`
                : null;
            return {
              ...t,
              last_message_id: latestMsg?.id ?? null,
              last_message: nextPreview,
              last_sender_name: latestMsg?.sender_name ?? null,
              last_message_at: latestMsg?.created_at ?? null,
              message_count: nextCount,
            };
          }),
        );
        return;
      }

      if (ev.type === "access_updated") {
        const payload = ev.payload as {
          action?: string;
          targetUserId?: number;
          status?: string;
          taskTitle?: string;
        };
        if (payload?.action === "reviewed" && Number(payload.targetUserId) === Number(user?.id)) {
          if (payload.status === "approved") {
            toast.success(`Access Approved for "${payload.taskTitle || `Work #${ev.taskId}`}"!`, {
              description: "You can start chatting now.",
            });
          } else if (payload.status === "rejected") {
            toast.error(`Access request for "${payload.taskTitle || `Work #${ev.taskId}`}" was declined.`);
          }
        }
        void fetchThreads();
        if (selectedTaskIdRef.current === ev.taskId) {
          void fetchMessagesForTask(ev.taskId);
          void fetchPanelAccessRequests(ev.taskId);
        }
        return;
      }

      if (ev.type !== "message") return;
      const incoming = ev.payload?.message as WorkChatMessageRow | undefined;
      if (!incoming || !incoming.id) return;

      const isSelf = Number(incoming.sender_id) === Number(user?.id);
      const isViewingThisTask = openRef.current && selectedTaskIdRef.current === incoming.task_id;

      if (isViewingThisTask) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          return [...prev, incoming];
        });
        scrollToBottom();
        if (!isSelf) {
          void fetch("/api/admin/operations/work-chat", {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              ...(authHeaders || {}),
            },
            credentials: "include",
            body: JSON.stringify({ taskId: incoming.task_id, lastReadMessageId: incoming.id }),
          }).catch(() => {});
        }
      }

      setThreads((prev) => {
        const exists = prev.some((t) => t.task_id === incoming.task_id);
        if (!exists) {
          void fetchThreads();
          return prev;
        }
        const preview = incoming.message?.trim()
          ? incoming.message.trim()
          : incoming.attachment_name
            ? `[Attachment] ${incoming.attachment_name}`
            : "";

        const updated = prev.map((t) => {
          if (t.task_id !== incoming.task_id) return t;
          const alreadyCounted = t.last_message_id === incoming.id;
          const incUnread = !isSelf && !isViewingThisTask && !alreadyCounted ? 1 : 0;
          return {
            ...t,
            last_message_id: incoming.id,
            last_message: preview,
            last_sender_name: incoming.sender_name,
            last_message_at: incoming.created_at,
            message_count: alreadyCounted ? t.message_count : t.message_count + 1,
            unread_count: isViewingThisTask ? 0 : t.unread_count + incUnread,
          };
        });

        updated.sort((a, b) => {
          const aTime = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
          const bTime = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
          return bTime - aTime;
        });
        const newTotal = updated.reduce((acc, item) => acc + item.unread_count, 0);
        setTotalUnread(newTotal);
        return updated;
      });

      if (!isSelf && !isViewingThisTask) {
        const taskTitle = String(ev.payload?.taskTitle || `Work #${incoming.task_id}`);
        toast.info(`${incoming.sender_name} on "${taskTitle}"`, {
          description: incoming.message || `[Attachment] ${incoming.attachment_name || "File"}`,
          action: {
            label: "Open",
            onClick: () => {
              setOpen(true);
              handleSelectWork(incoming.task_id);
            },
          },
        });
      }
    },
    [authHeaders, fetchThreads, handleSelectWork, removeDeletedWorkFromView, scrollToBottom, user?.id],
  );

  // Real-time SSE connection via fetch ReadableStream (supports Bearer auth cleanly)
  useEffect(() => {
    if (!accessToken || isStudentOrParent) return;
    let aborted = false;
    let reconnectTimer: number | null = null;
    let currentController: AbortController | null = null;
    let retryMs = 1500;

    const connectStream = async () => {
      if (aborted) return;
      currentController = new AbortController();
      try {
        const res = await fetch("/api/admin/operations/work-chat/stream", {
          headers: authHeaders,
          credentials: "include",
          signal: currentController.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error("Stream unavailable");
        }
        setStreamConnected(true);
        retryMs = 1500;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() || "";

          for (const block of blocks) {
            if (!block.trim() || block.startsWith(":")) continue;
            let eventType = "message";
            const dataLines: string[] = [];
            for (const line of block.split("\n")) {
              if (line.startsWith("event:")) {
                eventType = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (
              (eventType === "message" ||
                eventType === "message_edited" ||
                eventType === "message_deleted" ||
                eventType === "subtask_added" ||
                eventType === "subtask_updated" ||
                eventType === "access_updated" ||
                eventType === "work_deleted") &&
              dataLines.length > 0
            ) {
              try {
                const parsed = JSON.parse(dataLines.join("\n")) as WorkChatRealtimeEvent;
                handleIncomingRealtimeEvent(parsed);
              } catch {
                // Ignore malformed SSE payload
              }
            }
          }
        }
      } catch {
        // Reconnect below unless unmounted/aborted
      } finally {
        setStreamConnected(false);
        if (!aborted) {
          reconnectTimer = window.setTimeout(() => {
            retryMs = Math.min(10000, retryMs * 1.5);
            void connectStream();
          }, retryMs);
        }
      }
    };

    void connectStream();

    return () => {
      aborted = true;
      currentController?.abort();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
    };
  }, [accessToken, authHeaders, handleIncomingRealtimeEvent, isStudentOrParent]);

  // Also listen on Socket.IO when configured for immediate multi-node wakeups
  useEffect(() => {
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL;
    if (!socketUrl || !accessToken || isStudentOrParent) return;

    const socket: Socket = io(socketUrl, {
      path: process.env.NEXT_PUBLIC_SOCKET_PATH || "/socket.io",
      auth: { token: accessToken },
      transports: ["websocket", "polling"],
    });

    socket.on("notification:new", (payload: { notification?: { type?: string; title?: string; message?: string } }) => {
      const nType = payload?.notification?.type;
      if (nType === "work_chat.message" || nType === "work_chat.access_request" || nType === "work_chat.access_reviewed") {
        if (nType === "work_chat.access_reviewed" && payload.notification?.title) {
          toast.success(payload.notification.title, {
            description: payload.notification.message,
          });
        } else if (nType === "work_chat.access_request" && payload.notification?.title) {
          toast.info(payload.notification.title, {
            description: payload.notification.message,
          });
        }
        void fetchThreads();
        if (openRef.current && selectedTaskIdRef.current) {
          void fetchMessagesForTask(selectedTaskIdRef.current);
          void fetchPanelAccessRequests(selectedTaskIdRef.current);
        }
      }
    });

    socket.on("connect_error", () => {
      socket.disconnect();
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, isStudentOrParent, fetchThreads, fetchMessagesForTask]);

  const handleAttachmentUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast.error("File size must be under 15MB");
      return;
    }

    setUploadingAttachment(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "work-chat");

      const res = await fetch("/api/admin/uploads/image", {
        method: "POST",
        headers: authHeaders,
        credentials: "include",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Failed to upload attachment");
      }
      const url = json?.data?.url || json?.url || "";
      if (!url) throw new Error("Upload succeeded without file URL");
      setPendingAttachment({
        url,
        name: file.name,
        type: file.type || "application/octet-stream",
      });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const activeSubTasks = useMemo<WorkSubTaskItem[]>(() => {
    if (Array.isArray(selectedTaskMeta?.sub_tasks) && selectedTaskMeta.sub_tasks.length > 0) {
      return selectedTaskMeta.sub_tasks;
    }
    const thread = threads.find((t) => t.task_id === selectedTaskId);
    return Array.isArray(thread?.sub_tasks) ? thread.sub_tasks : [];
  }, [selectedTaskMeta?.sub_tasks, selectedTaskId, threads]);

  const hasActiveSubTaskTimers = useMemo(
    () => activeSubTasks.some((st) => getActiveRunningSessions(st).length > 0),
    [activeSubTasks],
  );

  useEffect(() => {
    if (!hasActiveSubTaskTimers) return;
    setTimerNowMs(Date.now());
    const id = window.setInterval(() => setTimerNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasActiveSubTaskTimers]);

  const selectedSubTask = useMemo(
    () => activeSubTasks.find((st) => st.id === selectedSubTaskId) || null,
    [activeSubTasks, selectedSubTaskId],
  );

  const subTaskMessageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of messages) {
      if (m.sub_task_id) {
        counts.set(m.sub_task_id, (counts.get(m.sub_task_id) || 0) + 1);
      }
    }
    return counts;
  }, [messages]);

  const displayedMessages = useMemo(() => {
    if (!filterBySubTask || !selectedSubTaskId) return messages;
    return messages.filter((m) => m.sub_task_id === selectedSubTaskId);
  }, [filterBySubTask, messages, selectedSubTaskId]);

  const groupMentionMembers = useMemo<WorkTeamMember[]>(() => {
    const byName = new Map<string, WorkTeamMember>();
    const addMember = (idVal: unknown, nameVal: unknown, roleVal?: unknown, emailVal?: unknown) => {
      const cleanName = typeof nameVal === "string" ? nameVal.trim() : "";
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      const id = Number(idVal);
      const normalizedId = Number.isInteger(id) && id > 0 ? id : 0;
      const existing = byName.get(key);
      if (!existing) {
        byName.set(key, {
          id: normalizedId,
          name: cleanName,
          role: typeof roleVal === "string" && roleVal.trim() ? roleVal.trim() : null,
          email: typeof emailVal === "string" && emailVal.trim() ? emailVal.trim() : null,
        });
      } else if (existing.id === 0 && normalizedId > 0) {
        byName.set(key, {
          ...existing,
          id: normalizedId,
          role: existing.role || (typeof roleVal === "string" && roleVal.trim() ? roleVal.trim() : null),
          email: existing.email || (typeof emailVal === "string" && emailVal.trim() ? emailVal.trim() : null),
        });
      }
    };

    if (Array.isArray(selectedTaskMeta?.team_members)) {
      for (const m of selectedTaskMeta.team_members) {
        addMember(m.id, m.name, m.role, m.email);
      }
    }
    for (const st of activeSubTasks) {
      addMember(st.assigned_employee_id, st.assigned_employee_name, "Task Assignee");
    }
    if (selectedTaskMeta?.project_leader_name) {
      addMember(0, selectedTaskMeta.project_leader_name, "Project Leader");
    }
    if (selectedTaskMeta?.assigned_employee_name) {
      for (const part of selectedTaskMeta.assigned_employee_name.split(",")) {
        addMember(0, part, "Team Member");
      }
    }
    for (const msg of messages) {
      addMember(msg.sender_id, msg.sender_name, msg.sender_role);
    }

    return Array.from(byName.values());
  }, [activeSubTasks, messages, selectedTaskMeta]);

  const filteredMentionMembers = useMemo(() => {
    if (!mentionState) return [];
    const q = mentionState.query.trim().toLowerCase();
    const matches = q
      ? groupMentionMembers.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            (m.role || "").toLowerCase().includes(q),
        )
      : groupMentionMembers;
    if (matches.length === 0 && mentionState.query.includes(" ")) {
      return [];
    }
    return matches.slice(0, 8);
  }, [groupMentionMembers, mentionState]);

  const updateMentionStateFromInput = useCallback((value: string, cursorPos: number | null) => {
    const detected = detectActiveMention(value, cursorPos ?? value.length);
    setMentionState(detected);
    setActiveMentionIndex(0);
  }, []);

  const insertMention = useCallback(
    (member: WorkTeamMember) => {
      if (!mentionState) return;
      const before = composerTextRef.current.slice(0, mentionState.startIndex);
      const after = composerTextRef.current.slice(mentionState.endIndex);
      const spacerAfter = after.startsWith(" ") ? "" : " ";
      const inserted = `@${member.name}${spacerAfter}`;
      const nextText = `${before}${inserted}${after}`;
      const nextCursor = before.length + inserted.length;

      composerTextRef.current = nextText;
      setComposerText(nextText);
      setMentionState(null);
      setActiveMentionIndex(0);

      window.requestAnimationFrame(() => {
        const el = composerTextareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextCursor, nextCursor);
        }
      });
    },
    [mentionState],
  );

  const handleReplyToMessage = useCallback((msg: WorkChatMessageRow) => {
    setReplyingTo(msg);
    window.requestAnimationFrame(() => {
      composerTextareaRef.current?.focus();
    });
  }, []);

  const jumpToMessage = useCallback((messageId: number | null | undefined) => {
    if (!messageId) return;
    const targetEl = document.getElementById(`work-msg-${messageId}`);
    if (!targetEl) {
      toast.info("Original message is outside the loaded chat view");
      return;
    }
    targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(messageId);
    if (highlightTimeoutRef.current) {
      window.clearTimeout(highlightTimeoutRef.current);
    }
    highlightTimeoutRef.current = window.setTimeout(() => {
      setHighlightedMessageId((curr) => (curr === messageId ? null : curr));
    }, 1800);
  }, []);

  const syncChatThreadAndSubTasks = useCallback(
    (args: {
      taskId: number;
      subTasks?: WorkSubTaskItem[];
      chatMessage?: WorkChatMessageRow | null;
    }) => {
      if (args.subTasks) {
        setSelectedTaskMeta((prev) =>
          prev && prev.id === args.taskId ? { ...prev, sub_tasks: args.subTasks } : prev,
        );
      }

      const createdMessage = args.chatMessage;
      if (createdMessage?.id) {
        if (selectedTaskIdRef.current === args.taskId) {
          setMessages((prev) =>
            prev.some((m) => m.id === createdMessage.id) ? prev : [...prev, createdMessage],
          );
          scrollToBottom();
        }
      }

      setThreads((prev) => {
        const next = prev.map((t) => {
          if (t.task_id !== args.taskId) return t;
          const updatedSubs = args.subTasks ? { sub_tasks: args.subTasks } : {};
          if (!createdMessage?.id) {
            return { ...t, ...updatedSubs };
          }
          const alreadyCounted = t.last_message_id === createdMessage.id;
          const preview = createdMessage.message?.trim()
            ? createdMessage.message.trim()
            : createdMessage.attachment_name
              ? `[Attachment] ${createdMessage.attachment_name}`
              : "";
          return {
            ...t,
            ...updatedSubs,
            last_message_id: createdMessage.id,
            last_message: preview,
            last_sender_name: createdMessage.sender_name,
            last_message_at: createdMessage.created_at,
            message_count: alreadyCounted ? t.message_count : t.message_count + 1,
            unread_count: 0,
          };
        });
        if (createdMessage?.id) {
          next.sort((a, b) => {
            const aTime = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
            const bTime = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
            return bTime - aTime;
          });
        }
        return next;
      });
    },
    [scrollToBottom],
  );

  const sendWorkChatMessage = useCallback(
    async (textOverride?: string) => {
      if (!selectedTaskId || sending) return;
      const trimmed = (textOverride ?? composerTextRef.current).trim();
      if (!trimmed && !pendingAttachment) return;

      const replyTargetId = replyingToRef.current?.id || null;
      const mentionedUserIds = extractMentionedUserIds(trimmed, groupMentionMembers);

      // Clear active voice recognition & composer immediately so spoken/typed text never lingers
      if (speechRecognitionRef.current) {
        voiceCancelledRef.current = true;
        voiceAutoSendRef.current = false;
        try {
          speechRecognitionRef.current.abort();
        } catch {
          // Ignore abort errors
        }
        speechRecognitionRef.current = null;
        setListeningVoice(false);
        setHoldingVoice(false);
      }
      voiceBaseTextRef.current = "";
      voiceTranscriptRef.current = "";

      const previousText = composerTextRef.current;
      composerTextRef.current = "";
      setComposerText("");
      setMentionState(null);

      setSending(true);
      try {
        const res = await fetch("/api/admin/operations/work-chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authHeaders || {}),
          },
          credentials: "include",
          body: JSON.stringify({
            taskId: selectedTaskId,
            message: trimmed,
            attachmentUrl: pendingAttachment?.url || "",
            attachmentName: pendingAttachment?.name || "",
            attachmentType: pendingAttachment?.type || "",
            subTaskId: selectedSubTask?.id || "",
            subTaskTitle: selectedSubTask?.title || "",
            replyToMessageId: replyTargetId,
            mentionedUserIds,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || "Failed to send message");
        }

        const created = json.data as WorkChatMessageRow;
        composerTextRef.current = "";
        setComposerText("");
        setPendingAttachment(null);
        setReplyingTo(null);
        setMentionState(null);
        syncChatThreadAndSubTasks({ taskId: selectedTaskId, chatMessage: created });
      } catch (err: unknown) {
        if (!composerTextRef.current && !textOverride && previousText) {
          composerTextRef.current = previousText;
          setComposerText(previousText);
        }
        toast.error(err instanceof Error ? err.message : "Failed to send message");
      } finally {
        setSending(false);
      }
    },
    [
      authHeaders,
      groupMentionMembers,
      pendingAttachment,
      selectedSubTask,
      selectedTaskId,
      sending,
      syncChatThreadAndSubTasks,
    ],
  );

  const stopVoiceCapture = useCallback((autoSend: boolean) => {
    const recognition = speechRecognitionRef.current;
    if (!recognition) {
      setListeningVoice(false);
      setHoldingVoice(false);
      return;
    }
    voiceCancelledRef.current = false;
    voiceAutoSendRef.current = autoSend;
    try {
      recognition.stop();
    } catch {
      speechRecognitionRef.current = null;
      setListeningVoice(false);
      setHoldingVoice(false);
      const fallbackText = composerTextRef.current.trim();
      if (autoSend && fallbackText) {
        void sendWorkChatMessage(fallbackText);
      }
    }
  }, [sendWorkChatMessage]);

  const cancelVoiceCapture = useCallback(() => {
    voiceCancelledRef.current = true;
    voiceAutoSendRef.current = false;
    voiceHoldStartRef.current = null;
    setHoldingVoice(false);
    setListeningVoice(false);
    if (speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      speechRecognitionRef.current = null;
    }
    const restored = voiceBaseTextRef.current;
    composerTextRef.current = restored;
    setComposerText(restored);
  }, []);

  const startVoiceCapture = useCallback((): boolean => {
    const speechWindow = window as Window & {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRecognitionCtor =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      toast.error("Voice-to-text is not supported in this browser. Please use Chrome or Edge.");
      return false;
    }

    if (speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.abort();
      } catch {
        // Ignore
      }
      speechRecognitionRef.current = null;
    }

    voiceBaseTextRef.current = composerTextRef.current;
    voiceTranscriptRef.current = "";
    voiceAutoSendRef.current = false;
    voiceCancelledRef.current = false;

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-IN";

    recognition.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i++) {
        const piece = event.results[i]?.[0]?.transcript?.trim();
        if (piece) parts.push(piece);
      }
      const spoken = parts.join(" ").trim();
      voiceTranscriptRef.current = spoken;
      const base = voiceBaseTextRef.current.trim();
      const combined = base && spoken ? `${base} ${spoken}` : spoken || base;
      composerTextRef.current = combined;
      setComposerText(combined);
    };

    recognition.onend = () => {
      speechRecognitionRef.current = null;
      setListeningVoice(false);
      setHoldingVoice(false);
      const shouldAutoSend = voiceAutoSendRef.current;
      const wasCancelled = voiceCancelledRef.current;
      voiceAutoSendRef.current = false;
      voiceCancelledRef.current = false;

      if (wasCancelled) return;
      const finalText = composerTextRef.current.trim();
      if (shouldAutoSend) {
        if (finalText) {
          void sendWorkChatMessage(finalText);
        } else {
          toast.info("No speech detected — hold the mic and speak clearly");
        }
      }
    };

    recognition.onerror = (event) => {
      const errCode = event?.error;
      speechRecognitionRef.current = null;
      setListeningVoice(false);
      setHoldingVoice(false);
      voiceAutoSendRef.current = false;
      if (voiceCancelledRef.current || errCode === "aborted") {
        voiceCancelledRef.current = false;
        return;
      }
      if (errCode === "not-allowed" || errCode === "service-not-allowed") {
        toast.error("Microphone permission denied. Please allow microphone access.");
      } else if (errCode === "no-speech") {
        if (!voiceTranscriptRef.current.trim()) {
          toast.info("No speech detected — try speaking closer to the mic");
        }
      } else if (errCode === "network") {
        toast.error("Speech recognition requires an internet connection in this browser");
      } else {
        toast.error("Could not start voice-to-text recognition");
      }
    };

    try {
      speechRecognitionRef.current = recognition;
      setListeningVoice(true);
      recognition.start();
      return true;
    } catch {
      speechRecognitionRef.current = null;
      setListeningVoice(false);
      toast.error("Unable to access microphone");
      return false;
    }
  }, [sendWorkChatMessage]);

  useEffect(() => {
    if (!open && speechRecognitionRef.current) {
      voiceCancelledRef.current = true;
      voiceAutoSendRef.current = false;
      try {
        speechRecognitionRef.current.abort();
      } catch {
        // Ignore
      }
      speechRecognitionRef.current = null;
      setListeningVoice(false);
      setHoldingVoice(false);
    }
    if (!open && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      speechUtteranceRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (translateMenuMessageId === null) return;
    const handleOutsideClick = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-translate-menu]")) return;
      setTranslateMenuMessageId(null);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTranslateMenuMessageId(null);
    };
    document.addEventListener("pointerdown", handleOutsideClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [translateMenuMessageId]);

  useEffect(() => {
    if (!showSubTaskAssigneeDropdown) return;
    const handleOutsideClick = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-subtask-assignees-menu]")) return;
      setShowSubTaskAssigneeDropdown(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowSubTaskAssigneeDropdown(false);
    };
    document.addEventListener("pointerdown", handleOutsideClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [showSubTaskAssigneeDropdown]);

  useEffect(() => {
    return () => {
      if (speechRecognitionRef.current) {
        voiceCancelledRef.current = true;
        try {
          speechRecognitionRef.current.abort();
        } catch {
          // Ignore
        }
        speechRecognitionRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      speechUtteranceRef.current = null;
    };
  }, []);

  const handleSpeakMessage = useCallback(
    (msgId: number, textToSpeak: string, activeLang: "original" | "hi" | "en" | "de" | "fr" | "it") => {
      const cleaned = textToSpeak.trim();
      if (!cleaned) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        toast.error("Audio playback is not supported in this browser");
        return;
      }

      if (speakingMessageId === msgId) {
        stopAudioPlayback();
        return;
      }

      window.speechSynthesis.cancel();
      const hasDevanagari = /[\u0900-\u097F]/.test(cleaned);
      const speechLangMap: Record<string, string> = {
        hi: "hi-IN",
        en: "en-IN",
        de: "de-DE",
        fr: "fr-FR",
        it: "it-IT",
      };
      const targetLangCode =
        activeLang === "original"
          ? hasDevanagari
            ? "hi-IN"
            : "en-IN"
          : speechLangMap[activeLang] || "en-IN";

      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.lang = targetLangCode;
      utterance.rate = 1;

      const voices = window.speechSynthesis.getVoices();
      const preferredVoice =
        voices.find((v) => v.lang.toLowerCase() === targetLangCode.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(targetLangCode.slice(0, 2)));
      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }

      utterance.onend = () => {
        if (speechUtteranceRef.current === utterance) {
          speechUtteranceRef.current = null;
          setSpeakingMessageId((curr) => (curr === msgId ? null : curr));
        }
      };
      utterance.onerror = () => {
        if (speechUtteranceRef.current === utterance) {
          speechUtteranceRef.current = null;
          setSpeakingMessageId((curr) => (curr === msgId ? null : curr));
        }
      };

      speechUtteranceRef.current = utterance;
      setSpeakingMessageId(msgId);
      window.speechSynthesis.speak(utterance);
    },
    [speakingMessageId, stopAudioPlayback],
  );

  const handleTranslateMessage = useCallback(
    async (msg: WorkChatMessageRow, targetLang: "hi" | "en" | "de" | "fr" | "it") => {
      const sourceText = msg.message?.trim();
      if (!sourceText) return;
      setTranslateMenuMessageId(null);
      if (speakingMessageId === msg.id) {
        stopAudioPlayback();
      }

      const existing = messageTranslations[msg.id];
      if (existing?.[targetLang]) {
        setMessageTranslations((prev) => ({
          ...prev,
          [msg.id]: {
            ...prev[msg.id],
            activeLang: targetLang,
          },
        }));
        return;
      }

      const reqKey = `${msg.id}:${targetLang}`;
      setTranslatingKey(reqKey);
      try {
        const res = await fetch("/api/admin/operations/work-chat/translate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authHeaders || {}),
          },
          credentials: "include",
          body: JSON.stringify({
            text: sourceText,
            targetLang,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json?.success || typeof json?.translatedText !== "string") {
          throw new Error(json?.error || "Failed to translate message");
        }

        setMessageTranslations((prev) => ({
          ...prev,
          [msg.id]: {
            ...(prev[msg.id] || {}),
            [targetLang]: json.translatedText,
            activeLang: targetLang,
          },
        }));
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Translation failed");
      } finally {
        setTranslatingKey((curr) => (curr === reqKey ? null : curr));
      }
    },
    [authHeaders, messageTranslations, speakingMessageId, stopAudioPlayback],
  );

  useEffect(() => {
    if (!open || !user?.id) return;
    const hasRecentOwnMessage = (referenceNow: number) =>
      messages.some(
        (m) =>
          Number(m.sender_id) === Number(user.id) &&
          referenceNow - new Date(m.created_at).getTime() <= 62_000,
      );

    const immediate = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);

    if (!hasRecentOwnMessage(Date.now())) {
      return () => {
        window.clearTimeout(immediate);
      };
    }

    const interval = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (!hasRecentOwnMessage(now)) {
        window.clearInterval(interval);
      }
    }, 1000);

    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(interval);
    };
  }, [messages, open, user?.id]);

  const handleStartEditMessage = useCallback(
    (msg: WorkChatMessageRow) => {
      if (speakingMessageId === msg.id) stopAudioPlayback();
      setTranslateMenuMessageId(null);
      setEditingMessageId(msg.id);
      setEditingMessageText(msg.message || "");
    },
    [speakingMessageId, stopAudioPlayback],
  );

  const handleCancelEditMessage = useCallback(() => {
    setEditingMessageId(null);
    setEditingMessageText("");
  }, []);

  const handleSaveEditMessage = useCallback(
    async (msg: WorkChatMessageRow) => {
      if (!selectedTaskId || savingEditMessage) return;
      const trimmed = editingMessageText.trim();
      if (!trimmed) {
        toast.error("Message text cannot be empty");
        return;
      }

      setSavingEditMessage(true);
      try {
        const res = await fetch("/api/admin/operations/work-chat", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(authHeaders || {}),
          },
          credentials: "include",
          body: JSON.stringify({
            taskId: selectedTaskId,
            messageId: msg.id,
            message: trimmed,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json?.success || !json?.data) {
          throw new Error(json?.error || "Failed to edit message");
        }

        const updatedMsg = json.data as WorkChatMessageRow;
        const replyPreview =
          updatedMsg.message.length > 240
            ? `${updatedMsg.message.slice(0, 237)}...`
            : updatedMsg.message;

        setMessages((prev) =>
          prev.map((item) => {
            if (item.id === updatedMsg.id) return updatedMsg;
            if (item.reply_to_message_id === updatedMsg.id) {
              return { ...item, reply_to_message: replyPreview };
            }
            return item;
          }),
        );
        setMessageTranslations((prev) => {
          if (!prev[updatedMsg.id]) return prev;
          const copy = { ...prev };
          delete copy[updatedMsg.id];
          return copy;
        });
        setThreads((prev) =>
          prev.map((t) =>
            t.task_id === selectedTaskId && t.last_message_id === updatedMsg.id
              ? { ...t, last_message: updatedMsg.message }
              : t,
          ),
        );
        setEditingMessageId(null);
        setEditingMessageText("");
        toast.success("Message updated");
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to edit message");
      } finally {
        setSavingEditMessage(false);
      }
    },
    [authHeaders, editingMessageText, savingEditMessage, selectedTaskId],
  );

  const handleDeleteMessage = useCallback(
    async (msg: WorkChatMessageRow) => {
      if (!selectedTaskId || deletingMessageId) return;
      if (!window.confirm("Delete this message?")) return;

      if (speakingMessageId === msg.id) stopAudioPlayback();
      setDeletingMessageId(msg.id);
      try {
        const res = await fetch(
          `/api/admin/operations/work-chat?taskId=${selectedTaskId}&messageId=${msg.id}`,
          {
            method: "DELETE",
            headers: authHeaders,
            credentials: "include",
          },
        );
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || "Failed to delete message");
        }

        const latestMsg = (json.latestMessage as WorkChatMessageRow | null | undefined) || null;
        setMessages((prev) =>
          prev
            .filter((item) => item.id !== msg.id)
            .map((item) =>
              item.reply_to_message_id === msg.id
                ? { ...item, reply_to_message: "[Message deleted]" }
                : item,
            ),
        );
        setThreads((prev) =>
          prev.map((t) => {
            if (t.task_id !== selectedTaskId) return t;
            const nextCount = Math.max(0, t.message_count - 1);
            if (t.last_message_id !== msg.id) {
              return { ...t, message_count: nextCount };
            }
            const nextPreview = latestMsg?.message?.trim()
              ? latestMsg.message.trim()
              : latestMsg?.attachment_name
                ? `[Attachment] ${latestMsg.attachment_name}`
                : null;
            return {
              ...t,
              last_message_id: latestMsg?.id ?? null,
              last_message: nextPreview,
              last_sender_name: latestMsg?.sender_name ?? null,
              last_message_at: latestMsg?.created_at ?? null,
              message_count: nextCount,
            };
          }),
        );
        if (editingMessageId === msg.id) {
          setEditingMessageId(null);
          setEditingMessageText("");
        }
        if (replyingToRef.current?.id === msg.id) {
          setReplyingTo(null);
        }
        toast.success("Message deleted");
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to delete message");
      } finally {
        setDeletingMessageId(null);
      }
    },
    [authHeaders, deletingMessageId, editingMessageId, selectedTaskId, speakingMessageId, stopAudioPlayback],
  );

  const handleVoicePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (sending || !selectedTaskId) return;

    if (listeningVoice) {
      voiceIgnorePointerUpRef.current = true;
      stopVoiceCapture(false);
      return;
    }

    voiceIgnorePointerUpRef.current = false;
    voiceHoldStartRef.current = Date.now();
    const started = startVoiceCapture();
    if (started) {
      setHoldingVoice(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
    } else {
      voiceHoldStartRef.current = null;
    }
  };

  const handleVoicePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (voiceIgnorePointerUpRef.current) {
      voiceIgnorePointerUpRef.current = false;
      return;
    }

    const startedAt = voiceHoldStartRef.current;
    voiceHoldStartRef.current = null;
    setHoldingVoice(false);
    if (!startedAt || !speechRecognitionRef.current) return;

    const heldMs = Date.now() - startedAt;
    if (heldMs >= 300) {
      // Held to talk -> release to send transcribed text automatically
      stopVoiceCapture(true);
    }
  };

  const handleVoicePointerCancel = () => {
    voiceHoldStartRef.current = null;
    setHoldingVoice(false);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (listeningVoice) {
      stopVoiceCapture(false);
    }
    await sendWorkChatMessage();
  };

  const handleCreateSubTask = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedTaskId || addingSubTask) return;
    const trimmed = subTaskTitle.trim();
    if (!trimmed) {
      toast.error("Please enter a sub-task title");
      return;
    }

    const parsedCostVal = subTaskCost.trim() ? Math.max(0, parseFloat(subTaskCost) || 0) : 0;

    setAddingSubTask(true);
    try {
      const res = await fetch("/api/admin/operations/work-chat/subtasks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authHeaders || {}),
        },
        credentials: "include",
        body: JSON.stringify({
          taskId: selectedTaskId,
          title: trimmed,
          assignedEmployeeIds: subTaskAssigneeIds,
          cost: parsedCostVal,
          urgency: subTaskUrgency,
          deadlineDate: subTaskDueDate || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Failed to add sub-task");
      }

      const updatedSubTasks = Array.isArray(json.subTasks)
        ? (json.subTasks as WorkSubTaskItem[])
        : [];
      const createdSub = json.subTask as WorkSubTaskItem | undefined;
      const createdMessage = json.chatMessage as WorkChatMessageRow | undefined;

      syncChatThreadAndSubTasks({
        taskId: selectedTaskId,
        subTasks: updatedSubTasks,
        chatMessage: createdMessage,
      });
      if (createdSub?.id) {
        setSelectedSubTaskId(createdSub.id);
      }
      setSubTaskTitle("");
      setSubTaskAssigneeIds([]);
      setShowSubTaskAssigneeDropdown(false);
      setSubTaskCost("");
      setSubTaskUrgency("medium");
      setSubTaskDueDate("");
      setShowAddSubTask(false);
      toast.success("Sub-task added");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add sub-task");
    } finally {
      setAddingSubTask(false);
    }
  };

  const handleCreateDeliverable = async (subTaskId: string, e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedTaskId || !subTaskId || savingDeliverable) return;
    const trimmedTitle = deliverableTitleInput.trim();
    if (!trimmedTitle && deliverableFiles.length === 0) {
      toast.error("Enter a deliverable name or attach image(s)/file(s)");
      return;
    }

    setSavingDeliverable(true);
    try {
      const uploadedFiles: Array<{
        fileName: string;
        fileUrl: string;
        fileType: string;
        fileSize: number;
      }> = [];

      if (deliverableFiles.length > 0) {
        const results = await Promise.all(
          deliverableFiles.map(async (file) => {
            const fd = new FormData();
            fd.append("file", file);
            fd.append("documentType", "task_deliverable");
            const uploadRes = await fetch("/api/admin/uploads/documents", {
              method: "POST",
              headers: authHeaders,
              credentials: "include",
              body: fd,
            });
            const uploadJson = await uploadRes.json();
            if (!uploadRes.ok) {
              throw new Error(uploadJson?.error || `Failed to upload ${file.name}`);
            }
            const url = uploadJson?.data?.url || uploadJson?.url || "";
            if (!url) throw new Error(`Upload returned empty URL for ${file.name}`);
            return {
              fileName: file.name,
              fileUrl: url,
              fileType: file.name.split(".").pop()?.toLowerCase() || file.type || "file",
              fileSize: file.size || 0,
            };
          }),
        );
        uploadedFiles.push(...results);
      }

      const res = await fetch("/api/admin/operations/work-chat/subtasks", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(authHeaders || {}),
        },
        credentials: "include",
        body: JSON.stringify({
          action: "add_deliverable",
          taskId: selectedTaskId,
          subTaskId,
          deliverableName: trimmedTitle || (uploadedFiles.length === 1 ? uploadedFiles[0].fileName : ""),
          files: uploadedFiles.length > 0 ? uploadedFiles : undefined,
          notes: deliverableNotesInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Failed to save deliverable");
      }

      const updatedSubTasks = Array.isArray(json.subTasks)
        ? (json.subTasks as WorkSubTaskItem[])
        : [];
      const createdMessage = json.chatMessage as WorkChatMessageRow | undefined;

      syncChatThreadAndSubTasks({
        taskId: selectedTaskId,
        subTasks: updatedSubTasks,
        chatMessage: createdMessage,
      });
      setDeliverableTitleInput("");
      setDeliverableNotesInput("");
      setDeliverableFiles([]);
      setDeliverableDragActive(false);
      setShowDeliverableFormForId(null);
      toast.success(
        uploadedFiles.length > 1
          ? `${uploadedFiles.length} deliverables added`
          : "Deliverable added",
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add deliverable");
    } finally {
      setSavingDeliverable(false);
    }
  };

  const handleDeliverableMutation = async (args: {
    action: "deliverable_status" | "delete_deliverable" | "comment_deliverable";
    subTaskId: string;
    deliverableId: string;
    status?: string;
    comment?: string;
  }) => {
    if (!selectedTaskId || busyDeliverableId) return;
    if (
      args.action === "delete_deliverable" &&
      !window.confirm("Are you sure you want to delete this deliverable?")
    ) {
      return;
    }

    setBusyDeliverableId(args.deliverableId);
    try {
      const res = await fetch("/api/admin/operations/work-chat/subtasks", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(authHeaders || {}),
        },
        credentials: "include",
        body: JSON.stringify({
          taskId: selectedTaskId,
          ...args,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Failed to update deliverable");
      }

      const updatedSubTasks = Array.isArray(json.subTasks)
        ? (json.subTasks as WorkSubTaskItem[])
        : [];
      const createdMessage = json.chatMessage as WorkChatMessageRow | undefined;

      syncChatThreadAndSubTasks({
        taskId: selectedTaskId,
        subTasks: updatedSubTasks,
        chatMessage: createdMessage,
      });

      if (args.action === "delete_deliverable") {
        if (activeDeliverablePanel?.deliverableId === args.deliverableId) {
          setActiveDeliverablePanel(null);
        }
        toast.success("Deliverable deleted");
      } else if (args.action === "comment_deliverable") {
        setDeliverableCommentInput((prev) => ({ ...prev, [args.deliverableId]: "" }));
        toast.success("Comment posted");
      } else {
        toast.success("Deliverable status updated");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyDeliverableId(null);
    }
  };

  const handleSubTaskMutation = async (args: {
    action: "update" | "delete_subtask";
    subTaskId: string;
    status?: string;
    notes?: string;
  }) => {
    if (!selectedTaskId || busySubTaskId) return;
    if (
      args.action === "delete_subtask" &&
      !window.confirm("Are you sure you want to delete this task?")
    ) {
      return;
    }

    setBusySubTaskId(args.subTaskId);
    try {
      const res = await fetch("/api/admin/operations/work-chat/subtasks", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(authHeaders || {}),
        },
        credentials: "include",
        body: JSON.stringify({
          taskId: selectedTaskId,
          ...args,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Failed to update task");
      }

      const updatedSubTasks = Array.isArray(json.subTasks)
        ? (json.subTasks as WorkSubTaskItem[])
        : [];
      const createdMessage = json.chatMessage as WorkChatMessageRow | undefined;

      syncChatThreadAndSubTasks({
        taskId: selectedTaskId,
        subTasks: updatedSubTasks,
        chatMessage: createdMessage,
      });

      if (args.action === "delete_subtask") {
        if (selectedSubTaskId === args.subTaskId) {
          setSelectedSubTaskId(null);
          setFilterBySubTask(false);
        }
        if (openCommentsSubTaskId === args.subTaskId) {
          setOpenCommentsSubTaskId(null);
        }
        toast.success("Task deleted");
      } else if (args.notes?.trim()) {
        setSubTaskCommentInput((prev) => ({ ...prev, [args.subTaskId]: "" }));
        toast.success("Comment posted");
      } else {
        toast.success("Task status updated");
      }

      if (args.status) {
        window.dispatchEvent(
          new CustomEvent("task-status-updated", {
            detail: { taskId: selectedTaskId, subtaskId: args.subTaskId, status: args.status },
          }),
        );
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update task");
    } finally {
      setBusySubTaskId(null);
    }
  };

  const visibleThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      if (filterMode === "unread" && t.unread_count === 0) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.client_name || "").toLowerCase().includes(q) ||
        (t.assigned_employee_name || "").toLowerCase().includes(q) ||
        (t.last_message || "").toLowerCase().includes(q)
      );
    });
  }, [threads, searchQuery, filterMode]);

  if (!isAllowed) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 rounded-2xl border border-border bg-card text-center space-y-2 shadow-xs">
        <div className="size-11 rounded-xl bg-muted text-muted-foreground flex items-center justify-center mx-auto">
          <MessageSquare className="size-5" />
        </div>
        <h2 className="text-lg font-bold text-foreground">Work Chat Unavailable</h2>
        <p className="text-sm text-muted-foreground">
          Work Chat is only available in Business Mode and is not enabled in the Platform Admin panel.
        </p>
      </div>
    );
  }

  if (!accessToken) {
    return null;
  }

  return (
    <>
      <div className="flex flex-col flex-1 w-full h-full min-h-0 bg-background overflow-hidden">
          <div className="flex flex-1 min-h-0 overflow-hidden bg-background relative">
            {/* LEFT PANE: WORK / TASK THREAD LIST */}
            <aside
              className={cn(
                "w-full md:w-60 lg:w-64 xl:w-72 border-r border-border flex flex-col min-h-0 min-w-0 bg-muted/15 shrink-0",
                selectedTaskId
                  ? showWorksPane
                    ? "hidden md:flex"
                    : "hidden"
                  : "flex",
              )}
            >
              <div className="p-4 border-b border-border space-y-3 bg-card shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                      <Briefcase className="size-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-extrabold text-foreground leading-tight">
                        Work Chat
                      </h2>
                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            streamConnected ? "bg-emerald-500 animate-pulse" : "bg-amber-500",
                          )}
                        />
                        <span>{streamConnected ? "Real-time connected" : "Connecting..."}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => void fetchThreads({ showLoader: true })}
                      title="Refresh work threads"
                      className="cursor-pointer"
                    >
                      <RefreshCw className={cn("size-3.5", loadingThreads && "animate-spin")} />
                    </Button>
                    {selectedTaskId && (
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        onClick={() => setShowWorksPane(false)}
                        title="Hide works panel"
                        aria-label="Hide works panel"
                        className="hidden md:inline-flex cursor-pointer text-muted-foreground hover:text-foreground"
                      >
                        <PanelLeftClose className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="relative">
                  <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search work, client, assignee..."
                    className="h-8 pl-8 text-xs rounded-xl bg-background"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilterMode("all")}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer",
                      filterMode === "all"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    All Works ({threads.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode("unread")}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer",
                      filterMode === "unread"
                        ? "bg-rose-600 text-white"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Unread ({totalUnread})
                  </button>
                </div>
              </div>

              <div
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (
                    el.scrollHeight - el.scrollTop - el.clientHeight < 120 &&
                    hasMoreThreads &&
                    !loadingMoreThreadsRef.current &&
                    !loadingThreads
                  ) {
                    void fetchThreads({ append: true, offset: threads.length });
                  }
                }}
                className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5"
              >
                {loadingThreads && threads.length === 0 ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="size-5 animate-spin text-primary" />
                    <span>Loading works...</span>
                  </div>
                ) : visibleThreads.length === 0 ? (
                  <div className="py-12 px-4 text-center text-xs text-muted-foreground space-y-2">
                    <Briefcase className="size-7 mx-auto opacity-30" />
                    <p className="font-semibold text-foreground">No matching work found</p>
                    <p>Works from Task &amp; Operations Board appear here for team &amp; client chat.</p>
                  </div>
                ) : (
                  visibleThreads.map((t) => {
                    const isSelected = selectedTaskId === t.task_id;
                    const statusStyle = STATUS_STYLE_MAP[t.status] || STATUS_STYLE_MAP.pending;
                    return (
                      <button
                        key={t.task_id}
                        type="button"
                        onClick={() => handleSelectWork(t.task_id)}
                        className={cn(
                          "w-full text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1.5",
                          isSelected
                            ? "bg-primary/10 border-primary/40 shadow-2xs"
                            : "bg-card border-border/60 hover:border-primary/30 hover:bg-muted/40",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-foreground line-clamp-1">
                            {t.title}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {t.can_participate === false && (
                              <span
                                title={
                                  t.approval_status === "pending"
                                    ? "Pending approval"
                                    : "Requires approval or assignment"
                                }
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 text-[9px] font-bold"
                              >
                                <Lock className="size-2.5" />
                                {t.approval_status === "pending" ? "Pending" : "Locked"}
                              </span>
                            )}
                            {t.unread_count > 0 && (
                              <span className="shrink-0 bg-rose-600 text-white text-[10px] font-extrabold min-w-5 h-4 px-1.5 rounded-full flex items-center justify-center">
                                {t.unread_count}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {t.source_type && SALES_SOURCE_BADGE_MAP[t.source_type] && (
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[9px] font-bold px-1.5 py-0",
                                SALES_SOURCE_BADGE_MAP[t.source_type].className,
                              )}
                            >
                              {SALES_SOURCE_BADGE_MAP[t.source_type].label}
                            </Badge>
                          )}
                          <Badge variant="outline" className={cn("text-[9px] font-bold px-1.5 py-0", statusStyle)}>
                            {formatStatusLabel(t.status)}
                          </Badge>
                          {t.sub_tasks?.length > 0 && (
                            <span className="text-[10px] font-semibold text-primary/90">
                              • {t.sub_tasks.length} {t.sub_tasks.length === 1 ? "task" : "tasks"}
                            </span>
                          )}
                          {t.client_name && t.client_name !== "EduBird" && (
                            <span className="text-[10px] text-muted-foreground truncate max-w-[130px]">
                              • {t.client_name}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="truncate">
                            {t.last_message ? (
                              <>
                                <strong className="text-foreground/80 font-semibold">
                                  {t.last_sender_name?.split(" ")[0]}:
                                </strong>{" "}
                                {t.last_message}
                              </>
                            ) : (
                              <span className="italic opacity-75">
                                {t.assigned_employee_name || "No messages yet — start chat"}
                              </span>
                            )}
                          </span>
                          {t.last_message_at && (
                            <span className="text-[10px] shrink-0">
                              {formatIndianRelativeTime(t.last_message_at)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
                {visibleThreads.length > 0 && loadingMoreThreads && (
                  <div className="py-2.5 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                    <span>Loading more works...</span>
                  </div>
                )}
                {visibleThreads.length > 0 && !loadingMoreThreads && hasMoreThreads && (
                  <button
                    type="button"
                    onClick={() => void fetchThreads({ append: true, offset: threads.length })}
                    className="w-full py-2 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Scroll or click to load 30 more works
                  </button>
                )}
              </div>
            </aside>

            {!selectedTaskId ? (
              <section className="flex-1 hidden md:flex flex-col items-center justify-center p-8 text-center space-y-3 text-muted-foreground min-w-0 min-h-0 bg-background">
                <div className="size-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                  <MessageSquare className="size-7" />
                </div>
                <div className="space-y-1 max-w-sm">
                  <h3 className="text-base font-bold text-foreground">
                    Select a Work to Chat
                  </h3>
                  <p className="text-xs leading-relaxed">
                    Every conversation is scoped to a specific Work from Operations &amp; Task Management so staff, owners, and clients collaborate in context in real time.
                  </p>
                </div>
              </section>
            ) : (
              <>
                {/* CENTER COLUMN: HEADER + MESSAGES + COMPOSER */}
                <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-background">
                  {/* Conversation Header */}
                  <div className="p-3 sm:px-4 border-b border-border bg-card flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        onClick={handleBackToWorksList}
                        className="md:hidden shrink-0 -ml-1 cursor-pointer"
                        aria-label="Back to works list"
                      >
                        <ArrowLeft className="size-4" />
                      </Button>
                      {!showWorksPane && (
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          onClick={() => setShowWorksPane(true)}
                          className="hidden md:inline-flex h-7 w-7 shrink-0 cursor-pointer"
                          title="Show works list"
                          aria-label="Show works list"
                        >
                          <Briefcase className="size-3.5 text-primary" />
                        </Button>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-extrabold text-foreground truncate max-w-[260px] sm:max-w-md">
                            {selectedTaskMeta?.title || `Work #${selectedTaskId}`}
                          </h3>
                          {selectedTaskMeta?.source_type && SALES_SOURCE_BADGE_MAP[selectedTaskMeta.source_type] && (
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] font-bold px-2 py-0",
                                SALES_SOURCE_BADGE_MAP[selectedTaskMeta.source_type].className,
                              )}
                            >
                              {SALES_SOURCE_BADGE_MAP[selectedTaskMeta.source_type].label}
                            </Badge>
                          )}
                          {selectedTaskMeta?.status && (
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] font-bold px-2 py-0",
                                STATUS_STYLE_MAP[selectedTaskMeta.status] || STATUS_STYLE_MAP.pending,
                              )}
                            >
                              {formatStatusLabel(selectedTaskMeta.status)}
                            </Badge>
                          )}
                          {(() => {
                            const workBaseCost =
                              parseFloat(String(selectedTaskMeta?.cost ?? selectedTaskMeta?.price ?? 0)) || 0;
                            const tasksAddedCost = activeSubTasks.reduce(
                              (sum, st) => sum + (Number(st.price) || 0),
                              0,
                            );
                            const combinedCost = workBaseCost + tasksAddedCost;
                            if (combinedCost <= 0) return null;
                            const sym =
                              (selectedTaskMeta?.currency || "INR").toUpperCase() === "USD" ? "$" : "₹";
                            return (
                              <Badge
                                variant="outline"
                                title={
                                  tasksAddedCost > 0
                                    ? `Original work: ${sym}${workBaseCost.toLocaleString("en-IN")} + Tasks: ${sym}${tasksAddedCost.toLocaleString("en-IN")}`
                                    : `Work cost: ${sym}${workBaseCost.toLocaleString("en-IN")}`
                                }
                                className="text-[10px] font-bold px-2 py-0 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-mono"
                              >
                                {sym}
                                {combinedCost.toLocaleString("en-IN")}
                                {workBaseCost > 0 && tasksAddedCost > 0
                                  ? ` (${sym}${workBaseCost.toLocaleString("en-IN")} + ${sym}${tasksAddedCost.toLocaleString("en-IN")})`
                                  : ""}
                              </Badge>
                            );
                          })()}
                        </div>
                        <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 truncate mt-0.5">
                          <Users className="size-3 shrink-0" />
                          <span className="truncate">
                            {[
                              selectedTaskMeta?.client_name && selectedTaskMeta.client_name !== "EduBird"
                                ? `Work for: ${selectedTaskMeta.client_name}`
                                : "Work for: Not assigned",
                              selectedTaskMeta?.assigned_employee_name
                                ? `Team: ${selectedTaskMeta.assigned_employee_name}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" • ") || `Work #${selectedTaskId}`}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {selectedTaskMeta?.chat_role && selectedTaskMeta.chat_role !== "editor" && (
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-bold uppercase px-2 py-0.5",
                            selectedTaskMeta.chat_role === "viewer"
                              ? "border-slate-300 bg-slate-100 text-slate-700"
                              : "border-blue-300 bg-blue-50 text-blue-700",
                          )}
                        >
                          {selectedTaskMeta.chat_role === "viewer" ? "Viewer (Read-only)" : "Commenter"}
                        </Badge>
                      )}
                      {selectedTaskMeta?.can_manage_chat_access && (
                        <button
                          type="button"
                          onClick={() => setAccessDialogOpen(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50/70 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                          title="Manage Shareable Link & Approval Requests"
                        >
                          <KeyRound className="size-3.5" />
                          <span className="hidden sm:inline">Share &amp; Access</span>
                          {(() => {
                            const pendingCount =
                              panelAccessRequests.filter((r) => r.status === "pending").length ||
                              Number(selectedTaskMeta.pending_requests_count || 0);
                            return pendingCount > 0 ? (
                              <span className="ml-0.5 bg-rose-600 text-white text-[9px] px-1.5 rounded-full">
                                {pendingCount}
                              </span>
                            ) : null;
                          })()}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowMobileTasks((v) => !v)}
                        className="lg:hidden inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-muted/50 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                      >
                        <CheckSquare className="size-3.5 text-primary" />
                        <span>Tasks ({activeSubTasks.length})</span>
                      </button>
                      {!showTasksPane && (
                        <button
                          type="button"
                          onClick={() => setShowTasksPane(true)}
                          className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-muted/50 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                          title="Show tasks panel"
                          aria-label="Show tasks panel"
                        >
                          <CheckSquare className="size-3.5 text-primary" />
                          <span>({activeSubTasks.length})</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Linked Enquiry / Booking / Order Summary Card */}
                  {selectedTaskMeta?.source_details &&
                    selectedTaskMeta.can_participate !== false &&
                    (() => {
                      const sd = selectedTaskMeta.source_details;
                      const badgeMeta =
                        SALES_SOURCE_BADGE_MAP[sd.source_type] || SALES_SOURCE_BADGE_MAP.enquiry;
                      const sym = (sd.currency || "INR").toUpperCase() === "USD" ? "$" : "₹";
                      return (
                        <div className="border-b border-border/70 bg-muted/25 px-4 py-2.5 shrink-0">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <Badge variant="outline" className={cn("text-[10px] font-bold", badgeMeta.className)}>
                                {badgeMeta.label} Details
                              </Badge>
                              {sd.reference_code && (
                                <span className="text-[11px] font-mono font-bold text-foreground">
                                  #{sd.reference_code}
                                </span>
                              )}
                              <Badge variant="outline" className="text-[10px] font-semibold capitalize">
                                {formatStatusLabel(sd.status || "pending")}
                              </Badge>
                              {sd.payment_status && (
                                <Badge variant="outline" className="text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                  Pay: {sd.payment_status}
                                </Badge>
                              )}
                              {sd.fulfillment_status && (
                                <Badge variant="outline" className="text-[10px] font-semibold bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                  {sd.fulfillment_status}
                                </Badge>
                              )}
                              {typeof sd.amount === "number" && sd.amount > 0 && (
                                <span className="text-xs font-extrabold font-mono text-emerald-700 dark:text-emerald-300">
                                  {sym}
                                  {sd.amount.toLocaleString("en-IN")}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {sd.source_url && (
                                <a
                                  href={sd.source_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                                >
                                  <span>View Listing</span>
                                  <ExternalLink className="size-3" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => setSalesDetailsExpanded((v) => !v)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <span>{salesDetailsExpanded ? "Hide details" : "Show details"}</span>
                                <ChevronDown
                                  className={cn(
                                    "size-3.5 transition-transform",
                                    salesDetailsExpanded ? "rotate-180" : "",
                                  )}
                                />
                              </button>
                            </div>
                          </div>

                          {salesDetailsExpanded && (
                            <div className="mt-2 pt-2 border-t border-border/50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5 text-[11px]">
                              <div className="min-w-0">
                                <span className="text-muted-foreground font-semibold">Subject / Item: </span>
                                <span className="text-foreground font-medium">
                                  {sd.title}
                                  {sd.vertical_type ? ` (${sd.vertical_type})` : ""}
                                </span>
                              </div>
                              {(sd.customer_name || sd.customer_phone || sd.customer_email) && (
                                <div className="min-w-0 truncate">
                                  <span className="text-muted-foreground font-semibold">Customer: </span>
                                  <span className="text-foreground">
                                    {[sd.customer_name, sd.customer_phone, sd.customer_email]
                                      .filter(Boolean)
                                      .join(" • ")}
                                  </span>
                                </div>
                              )}
                              {(sd.store_name || sd.seller_name) && (
                                <div className="min-w-0 truncate">
                                  <span className="text-muted-foreground font-semibold">Business / Seller: </span>
                                  <span className="text-foreground">
                                    {[sd.store_name, sd.seller_name].filter(Boolean).join(" • ")}
                                  </span>
                                </div>
                              )}
                              {(sd.scheduled_date || sd.scheduled_time || sd.check_out_date || sd.booking_mode) && (
                                <div className="min-w-0">
                                  <span className="text-muted-foreground font-semibold">Schedule: </span>
                                  <span className="text-foreground">
                                    {[
                                      sd.scheduled_date
                                        ? sd.check_out_date
                                          ? `${sd.scheduled_date} → ${sd.check_out_date}`
                                          : sd.scheduled_date
                                        : null,
                                      sd.scheduled_time || null,
                                      sd.booking_mode || null,
                                      sd.guests_or_attendees ? `${sd.guests_or_attendees} guest(s)` : null,
                                    ]
                                      .filter(Boolean)
                                      .join(" • ")}
                                  </span>
                                </div>
                              )}
                              {sd.shipping_address && (
                                <div className="min-w-0 sm:col-span-2">
                                  <span className="text-muted-foreground font-semibold">Address: </span>
                                  <span className="text-foreground">{sd.shipping_address}</span>
                                </div>
                              )}
                              {sd.payment_method && (
                                <div className="min-w-0">
                                  <span className="text-muted-foreground font-semibold">Payment Method: </span>
                                  <span className="text-foreground">{sd.payment_method}</span>
                                </div>
                              )}
                              {Array.isArray(sd.items) && sd.items.length > 0 && (
                                <div className="col-span-full flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <span className="text-muted-foreground font-semibold">Items:</span>
                                  {sd.items.map((it, idx) => (
                                    <Badge
                                      key={idx}
                                      variant="secondary"
                                      className="text-[10px] font-medium px-2 py-0.5"
                                    >
                                      {it.product_name} × {it.quantity} ({sym}
                                      {Number(it.total_price || 0).toLocaleString("en-IN")})
                                    </Badge>
                                  ))}
                                </div>
                              )}
                              {sd.notes && (
                                <div className="col-span-full text-muted-foreground">
                                  <span className="font-semibold">Notes: </span>
                                  <span className="text-foreground/90">{sd.notes}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                  {/* Messages Feed */}
                  {selectedTaskMeta && selectedTaskMeta.can_participate === false ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-muted/10">
                      {selectedTaskMeta.approval_status === "invited" && selectedTaskMeta.pending_invite_token ? (
                        <>
                          <UserCheck className="size-10 text-blue-600" />
                          <h4 className="text-sm font-bold text-foreground">
                            You&apos;ve been invited ({selectedTaskMeta.chat_role || "editor"})
                          </h4>
                          <p className="text-xs text-muted-foreground max-w-sm">
                            {selectedTaskMeta.pending_invite_message
                              ? `"${selectedTaskMeta.pending_invite_message}"`
                              : "Accept this invitation to access the work chat."}
                          </p>
                          <Button
                            type="button"
                            disabled={requestingChatAccess}
                            onClick={() =>
                              selectedTaskId &&
                              selectedTaskMeta.pending_invite_token &&
                              void handleAcceptInvitation(selectedTaskId, selectedTaskMeta.pending_invite_token)
                            }
                            className="bg-blue-600 hover:bg-blue-700 text-white"
                          >
                            {requestingChatAccess && <Loader2 className="size-4 mr-1.5 animate-spin" />}
                            Accept Invitation &amp; Open Chat
                          </Button>
                        </>
                      ) : selectedTaskMeta.approval_status === "pending" ? (
                        <>
                          <Clock className="size-10 text-amber-600" />
                          <h4 className="text-sm font-bold text-foreground">Approval Request Pending</h4>
                          <p className="text-xs text-muted-foreground max-w-sm">
                            Your request to join this chat has been sent to the work leader / business owner. You can view and send messages as soon as it is approved.
                          </p>
                        </>
                      ) : selectedTaskMeta.access_mode === "anyone_with_link" ? (
                        <>
                          <Globe className="size-10 text-emerald-600" />
                          <h4 className="text-sm font-bold text-foreground">Open Chat Available</h4>
                          <p className="text-xs text-muted-foreground max-w-sm">
                            Anyone with access can participate in this conversation. Click below to join immediately.
                          </p>
                          <Button
                            type="button"
                            disabled={requestingChatAccess}
                            onClick={() => selectedTaskId && void handleRequestChatParticipation(selectedTaskId)}
                            className="bg-rose-600 hover:bg-rose-700 text-white"
                          >
                            {requestingChatAccess && <Loader2 className="size-4 mr-1.5 animate-spin" />}
                            Join Chat Now
                          </Button>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="size-10 text-rose-600" />
                          <h4 className="text-sm font-bold text-foreground">Assignment or Approval Required</h4>
                          <p className="text-xs text-muted-foreground max-w-sm">
                            Assignment or approval is required before you can view messages and reply in this chat.
                          </p>
                          {selectedTaskMeta.access_mode === "approval_required" && (
                            <Button
                              type="button"
                              disabled={requestingChatAccess}
                              onClick={() => selectedTaskId && void handleRequestChatParticipation(selectedTaskId)}
                              className="bg-rose-600 hover:bg-rose-700 text-white"
                            >
                              {requestingChatAccess && <Loader2 className="size-4 mr-1.5 animate-spin" />}
                              Request Approval to Participate
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                  <>
                  <div
                    ref={messagesContainerRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      if (
                        el.scrollTop < 80 &&
                        hasMoreMessages &&
                        !loadingOlderMessagesRef.current &&
                        !loadingMessages
                      ) {
                        void fetchOlderMessages();
                      }
                    }}
                    className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5 bg-muted/10"
                  >
                      {!loadingMessages && (loadingOlderMessages || hasMoreMessages) && displayedMessages.length > 0 && (
                        <div className="flex justify-center pb-1">
                          {loadingOlderMessages ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-background border border-border text-[11px] text-muted-foreground shadow-2xs">
                              <Loader2 className="size-3 animate-spin text-primary" />
                              Loading older 30 messages...
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void fetchOlderMessages()}
                              className="px-3 py-1 rounded-full bg-background border border-border hover:border-primary/40 text-[11px] font-semibold text-primary shadow-2xs cursor-pointer"
                            >
                              Load older 30 messages
                            </button>
                          )}
                        </div>
                      )}
                      {loadingMessages ? (
                        <div className="h-full flex items-center justify-center text-xs text-muted-foreground gap-2">
                          <Loader2 className="size-4 animate-spin text-primary" />
                          <span>Loading conversation...</span>
                        </div>
                      ) : displayedMessages.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center text-xs text-muted-foreground space-y-2 py-12">
                          <MessageSquare className="size-8 opacity-25" />
                          <p className="font-semibold text-foreground">
                            {filterBySubTask && selectedSubTask
                              ? `No messages tagged for "${selectedSubTask.title}" yet`
                              : "No messages on this work yet"}
                          </p>
                          <p className="max-w-xs">
                            {filterBySubTask && selectedSubTask
                              ? "Send a message below while this task is selected, or switch back to view all work messages."
                              : "Send the first update, question, or deliverable file to notify everyone assigned to this work."}
                          </p>
                          {filterBySubTask && (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => setFilterBySubTask(false)}
                              className="cursor-pointer"
                            >
                              Show all work messages
                            </Button>
                          )}
                        </div>
                      ) : (
                        displayedMessages.map((m) => {
                          const isMine = Number(m.sender_id) === Number(user?.id);
                          const hasImage = isImageAttachment(m.attachment_url, m.attachment_type);
                          const isHighlighted = highlightedMessageId === m.id;
                          const translationEntry = messageTranslations[m.id];
                          const activeLang = translationEntry?.activeLang || "original";
                          const displayedText =
                            activeLang === "original"
                              ? m.message
                              : translationEntry?.[activeLang] || m.message;
                          const isSpeaking = speakingMessageId === m.id;
                          const isTranslatingThis = Boolean(
                            translatingKey && translatingKey.startsWith(`${m.id}:`),
                          );
                          const isMenuOpen = translateMenuMessageId === m.id;
                          const createdMs = new Date(m.created_at).getTime();
                          const elapsedMs = nowMs > 0 && Number.isFinite(createdMs) ? nowMs - createdMs : Number.POSITIVE_INFINITY;
                          const remainingEditSec =
                            isMine && elapsedMs >= -5000 && elapsedMs <= 60_000
                              ? Math.max(1, Math.min(60, Math.ceil((60_000 - Math.max(0, elapsedMs)) / 1000)))
                              : 0;
                          const canModifyWithinWindow = remainingEditSec > 0;
                          const isEditingThis = editingMessageId === m.id;
                          const isDeletingThis = deletingMessageId === m.id;

                          return (
                            <div
                              key={m.id}
                              id={`work-msg-${m.id}`}
                              className={cn(
                                "group flex items-end gap-2 max-w-[88%] transition-all rounded-2xl",
                                isMine ? "ml-auto flex-row-reverse" : "mr-auto",
                                isHighlighted && "ring-2 ring-primary/60 bg-primary/5 p-1 -m-1",
                              )}
                            >
                              {!isMine && (
                                <div className="size-7 rounded-full bg-primary/15 text-primary text-[10px] font-black flex items-center justify-center shrink-0">
                                  {getInitials(m.sender_name)}
                                </div>
                              )}

                              <div className={cn("space-y-1 min-w-0", isMine ? "items-end" : "items-start")}>
                                <div
                                  className={cn(
                                    "flex items-center gap-1.5 text-[10px] text-muted-foreground px-1",
                                    isMine ? "justify-end" : "justify-start",
                                  )}
                                >
                                  <span className="font-bold text-foreground/80">
                                    {isMine ? "You" : m.sender_name}
                                  </span>
                                  {m.sender_role && !isMine && (
                                    <span className="capitalize opacity-75">• {m.sender_role}</span>
                                  )}
                                  <span>• {formatIndianRelativeTime(m.created_at)}</span>
                                  {m.edited_at && (
                                    <span className="italic opacity-75">(edited)</span>
                                  )}
                                  {canModifyWithinWindow && !isEditingThis && (
                                    <>
                                      {m.message?.trim() && (
                                        <button
                                          type="button"
                                          onClick={() => handleStartEditMessage(m)}
                                          title={`Edit message (${remainingEditSec}s left)`}
                                          aria-label="Edit message"
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                                        >
                                          <Pencil className="size-2.5" />
                                          <span className="hidden sm:inline">Edit</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={isDeletingThis}
                                        onClick={() => void handleDeleteMessage(m)}
                                        title={`Delete message (${remainingEditSec}s left)`}
                                        aria-label="Delete message"
                                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                                      >
                                        {isDeletingThis ? (
                                          <Loader2 className="size-2.5 animate-spin" />
                                        ) : (
                                          <Trash2 className="size-2.5" />
                                        )}
                                        <span className="hidden sm:inline">
                                          Delete ({remainingEditSec}s)
                                        </span>
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleReplyToMessage(m)}
                                    title="Reply to message"
                                    aria-label="Reply to message"
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold text-muted-foreground hover:text-primary hover:bg-primary/10 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                                  >
                                    <Reply className="size-3" />
                                    <span className="hidden sm:inline">Reply</span>
                                  </button>
                                </div>

                                <div
                                  className={cn(
                                    "flex items-center gap-1.5",
                                    isMine ? "flex-row-reverse" : "flex-row",
                                  )}
                                >
                                  <div
                                    className={cn(
                                      "rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs space-y-2 min-w-0",
                                      isMine
                                        ? "bg-rose-50 border border-rose-200/90 text-slate-900 dark:bg-rose-950/40 dark:border-rose-900/60 dark:text-slate-100 rounded-br-sm"
                                        : "bg-card border border-border text-foreground rounded-bl-sm",
                                    )}
                                  >
                                    {(m.reply_to_message_id || m.reply_to_message) && (
                                      <button
                                        type="button"
                                        onClick={() => jumpToMessage(m.reply_to_message_id)}
                                        className={cn(
                                          "w-full text-left border-l-2 pl-2 pr-2.5 py-1 rounded-r-lg transition-colors cursor-pointer block",
                                          isMine
                                            ? "border-rose-500 bg-white/80 hover:bg-white dark:bg-rose-900/40 dark:hover:bg-rose-900/60"
                                            : "border-primary bg-muted/60 hover:bg-muted",
                                        )}
                                      >
                                        <span className="block text-[10px] font-bold text-primary truncate">
                                          {m.reply_to_sender_name || "Original message"}
                                        </span>
                                        <span className="block text-[11px] text-muted-foreground line-clamp-2 break-words">
                                          {m.reply_to_message || "Message"}
                                        </span>
                                      </button>
                                    )}

                                    {m.sub_task_title && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (m.sub_task_id) {
                                            setSelectedSubTaskId(m.sub_task_id);
                                          }
                                        }}
                                        className={cn(
                                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer",
                                          isMine
                                            ? "bg-white text-rose-700 border border-rose-200 hover:bg-rose-100/60 dark:bg-rose-900/50 dark:text-rose-200 dark:border-rose-800"
                                            : "bg-primary/10 text-primary hover:bg-primary/15",
                                        )}
                                      >
                                        <CheckSquare className="size-2.5 shrink-0" />
                                        <span className="truncate max-w-[200px]">{m.sub_task_title}</span>
                                      </button>
                                    )}

                                    {isEditingThis ? (
                                      <div className="space-y-1.5 min-w-[210px]">
                                        <Textarea
                                          rows={2}
                                          value={editingMessageText}
                                          onChange={(e) => setEditingMessageText(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter" && !e.shiftKey) {
                                              e.preventDefault();
                                              void handleSaveEditMessage(m);
                                            } else if (e.key === "Escape") {
                                              e.preventDefault();
                                              handleCancelEditMessage();
                                            }
                                          }}
                                          autoFocus
                                          className="min-h-14 text-xs rounded-lg bg-background py-1.5 px-2 resize-none"
                                        />
                                        <div className="flex items-center justify-end gap-1.5">
                                          <button
                                            type="button"
                                            disabled={savingEditMessage}
                                            onClick={handleCancelEditMessage}
                                            className="px-2 py-0.5 rounded border border-border bg-background text-[10px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            type="button"
                                            disabled={savingEditMessage || !editingMessageText.trim()}
                                            onClick={() => void handleSaveEditMessage(m)}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary text-primary-foreground text-[10px] font-bold hover:bg-primary/90 cursor-pointer disabled:opacity-50"
                                          >
                                            {savingEditMessage ? (
                                              <Loader2 className="size-2.5 animate-spin" />
                                            ) : (
                                              <Check className="size-2.5" />
                                            )}
                                            <span>Save</span>
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      displayedText && (
                                        <div className="space-y-1">
                                          <p
                                            className={cn(
                                              "whitespace-pre-wrap break-words text-xs leading-relaxed",
                                              isMine ? "text-slate-900 dark:text-slate-100" : "text-foreground",
                                            )}
                                          >
                                            {renderMessageWithMentions(displayedText, groupMentionMembers, isMine)}
                                          </p>
                                          {activeLang !== "original" && (
                                            <div className="flex items-center gap-2 text-[10px] text-muted-foreground pt-0.5">
                                              <span>
                                                Translated to{" "}
                                                {activeLang === "hi"
                                                  ? "Hindi"
                                                  : activeLang === "de"
                                                    ? "German"
                                                    : activeLang === "fr"
                                                      ? "French"
                                                      : activeLang === "it"
                                                        ? "Italian"
                                                        : "English"}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  if (speakingMessageId === m.id) stopAudioPlayback();
                                                  setMessageTranslations((prev) => ({
                                                    ...prev,
                                                    [m.id]: {
                                                      ...prev[m.id],
                                                      activeLang: "original",
                                                    },
                                                  }));
                                                }}
                                                className="font-semibold text-primary hover:underline cursor-pointer"
                                              >
                                                Show original
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      )
                                    )}

                                    {m.attachment_url && (
                                      <div className="pt-1">
                                        {hasImage ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setPreviewImage({
                                                url: m.attachment_url!,
                                                name: m.attachment_name || "Image Attachment",
                                              })
                                            }
                                            title="Click to preview image"
                                            className="block rounded-lg overflow-hidden border border-black/10 max-w-xs cursor-zoom-in hover:opacity-95 transition-opacity"
                                          >
                                            <img
                                              src={m.attachment_url}
                                              alt={m.attachment_name || "Attachment"}
                                              className="max-h-48 w-auto object-cover"
                                            />
                                          </button>
                                        ) : (
                                          <a
                                            href={m.attachment_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={cn(
                                              "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold underline",
                                              isMine
                                                ? "bg-white text-slate-900 border border-rose-200 dark:bg-rose-900/40 dark:text-slate-100 dark:border-rose-800"
                                                : "bg-muted text-foreground",
                                            )}
                                          >
                                            <FileText className="size-3.5 shrink-0" />
                                            <span className="truncate max-w-[200px]">
                                              {m.attachment_name || "Download Attachment"}
                                            </span>
                                          </a>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {m.message?.trim() && (
                                    <div
                                      data-translate-menu={m.id}
                                      className="relative flex items-center gap-1 shrink-0"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSpeakMessage(m.id, displayedText || m.message, activeLang)
                                        }
                                        title={isSpeaking ? "Stop audio" : "Listen to message"}
                                        aria-label={isSpeaking ? "Stop audio" : "Listen to message"}
                                        className={cn(
                                          "size-7 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer",
                                          isSpeaking
                                            ? "bg-primary text-primary-foreground border-primary animate-pulse"
                                            : "bg-background border-border text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary/5",
                                        )}
                                      >
                                        {isSpeaking ? (
                                          <Square className="size-3 fill-current" />
                                        ) : (
                                          <Volume2 className="size-3.5" />
                                        )}
                                      </button>

                                      <button
                                        type="button"
                                        disabled={isTranslatingThis}
                                        onClick={() =>
                                          setTranslateMenuMessageId((curr) => (curr === m.id ? null : m.id))
                                        }
                                        title="Translate message"
                                        aria-label="Translate message"
                                        className={cn(
                                          "size-7 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60",
                                          activeLang !== "original" || isMenuOpen
                                            ? "bg-primary/10 text-primary border-primary/40"
                                            : "bg-background border-border text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary/5",
                                        )}
                                      >
                                        {isTranslatingThis ? (
                                          <Loader2 className="size-3.5 animate-spin" />
                                        ) : (
                                          <Languages className="size-3.5" />
                                        )}
                                      </button>

                                      {isMenuOpen && (
                                        <div
                                          className={cn(
                                            "absolute bottom-full mb-1.5 z-30 min-w-[132px] rounded-xl border border-border bg-popover p-1 shadow-lg space-y-0.5",
                                            isMine ? "left-0" : "right-0",
                                          )}
                                        >
                                            {[
                                              { code: "hi" as const, label: "हिंदी (Hindi)" },
                                              { code: "en" as const, label: "English" },
                                              { code: "de" as const, label: "Deutsch (German)" },
                                              { code: "fr" as const, label: "Français (French)" },
                                              { code: "it" as const, label: "Italiano (Italian)" },
                                            ].map((lang) => (
                                              <button
                                                key={lang.code}
                                                type="button"
                                                onClick={() => void handleTranslateMessage(m, lang.code)}
                                                className={cn(
                                                  "w-full px-2.5 py-1.5 rounded-lg text-left text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors",
                                                  activeLang === lang.code
                                                    ? "bg-primary/10 text-primary"
                                                    : "hover:bg-muted text-foreground",
                                                )}
                                              >
                                                <span>{lang.label}</span>
                                                {activeLang === lang.code && <span className="text-[10px]">✓</span>}
                                              </button>
                                            ))}
                                          {activeLang !== "original" && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setTranslateMenuMessageId(null);
                                                if (speakingMessageId === m.id) stopAudioPlayback();
                                                setMessageTranslations((prev) => ({
                                                  ...prev,
                                                  [m.id]: {
                                                    ...prev[m.id],
                                                    activeLang: "original",
                                                  },
                                                }));
                                              }}
                                              className="w-full px-2.5 py-1.5 rounded-lg text-left text-[11px] font-medium text-muted-foreground hover:bg-muted cursor-pointer transition-colors border-t border-border/60 mt-0.5 pt-1.5"
                                            >
                                              Show Original
                                            </button>
                                          )}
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
                      <div ref={messagesEndRef} />
                    </div>

                  {/* Message Composer (hidden/locked for Viewer role) */}
                  {selectedTaskMeta?.chat_role === "viewer" || selectedTaskMeta?.can_send_message === false ? (
                    <div className="px-4 py-3 border-t border-border bg-muted/30 text-center text-xs text-muted-foreground flex items-center justify-center gap-2 shrink-0">
                      <Lock className="size-3.5 text-muted-foreground" />
                      <span>
                        <strong>Viewer access (Read-only):</strong> You can read chat messages and view tasks, but cannot send messages or modify anything.
                      </span>
                    </div>
                  ) : (
                  <form
                    onSubmit={handleSendMessage}
                    className="relative p-3 sm:p-4 border-t border-border bg-card space-y-2 shrink-0"
                  >
                    {mentionState && filteredMentionMembers.length > 0 && (
                      <div className="absolute bottom-full left-3 right-3 sm:left-4 sm:right-4 mb-1.5 z-30 rounded-xl border border-border bg-popover shadow-xl overflow-hidden">
                        <div className="px-3 py-1.5 border-b border-border bg-muted/40 flex items-center justify-between text-[10px] font-bold text-muted-foreground">
                          <span className="inline-flex items-center gap-1 text-foreground">
                            <AtSign className="size-3 text-primary" />
                            <span>Mention group member</span>
                          </span>
                          <span>↑↓ navigate • Enter select • Esc close</span>
                        </div>
                        <div className="max-h-48 overflow-y-auto divide-y divide-border/50">
                          {filteredMentionMembers.map((member, idx) => {
                            const isActive = idx === activeMentionIndex;
                            return (
                              <button
                                key={`${member.id}-${member.name}`}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  insertMention(member);
                                }}
                                onMouseEnter={() => setActiveMentionIndex(idx)}
                                className={cn(
                                  "w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer",
                                  isActive ? "bg-primary/10 text-primary" : "hover:bg-muted/60 text-foreground",
                                )}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="size-6 rounded-full bg-primary/15 text-primary text-[10px] font-black inline-flex items-center justify-center shrink-0">
                                    {getInitials(member.name)}
                                  </span>
                                  <span className="font-semibold truncate">{member.name}</span>
                                </div>
                                {member.role && (
                                  <span className="text-[10px] text-muted-foreground capitalize shrink-0">
                                    {member.role}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {replyingTo && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border-l-2 border-primary bg-muted/60 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[10px] font-bold text-primary">
                            <Reply className="size-3 shrink-0" />
                            <span className="truncate">
                              Replying to{" "}
                              {Number(replyingTo.sender_id) === Number(user?.id)
                                ? "yourself"
                                : replyingTo.sender_name}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {replyingTo.message?.trim() ||
                              (replyingTo.attachment_name
                                ? `[Attachment] ${replyingTo.attachment_name}`
                                : "Message")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReplyingTo(null)}
                          aria-label="Cancel reply"
                          className="p-1 text-muted-foreground hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    )}

                    {(selectedSubTask || pendingAttachment || listeningVoice) && (
                      <div className="flex items-center gap-2 flex-wrap">
                        {listeningVoice && (
                          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                            <span className="size-2 rounded-full bg-rose-500 animate-ping shrink-0" />
                            <span>
                              {holdingVoice
                                ? "Listening... release to send as text"
                                : "Listening... speak now (voice → text)"}
                            </span>
                            {!holdingVoice && (
                              <>
                                {composerText.trim() && (
                                  <button
                                    type="button"
                                    onClick={() => stopVoiceCapture(true)}
                                    className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 cursor-pointer"
                                  >
                                    Send
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={cancelVoiceCapture}
                                  aria-label="Cancel voice input"
                                  className="hover:text-rose-800 cursor-pointer"
                                >
                                  <X className="size-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                        {selectedSubTask && (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/10 border border-primary/25 text-[11px] font-semibold text-primary">
                            <CheckSquare className="size-3 shrink-0" />
                            <span className="truncate max-w-[240px]">
                              Task: {selectedSubTask.title}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSubTaskId(null);
                                setFilterBySubTask(false);
                              }}
                              aria-label="Clear selected task"
                              className="hover:text-rose-600 cursor-pointer"
                            >
                              <X className="size-3" />
                            </button>
                          </div>
                        )}

                        {pendingAttachment && (
                          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-muted border border-border text-xs">
                            {isImageAttachment(pendingAttachment.url, pendingAttachment.type) ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewImage({
                                    url: pendingAttachment.url,
                                    name: pendingAttachment.name,
                                  })
                                }
                                className="shrink-0 cursor-zoom-in"
                                title="Preview image"
                              >
                                <img
                                  src={pendingAttachment.url}
                                  alt={pendingAttachment.name}
                                  className="size-8 rounded object-cover border border-border/70"
                                />
                              </button>
                            ) : (
                              <FileText className="size-3.5 text-primary shrink-0" />
                            )}
                            <span className="truncate max-w-[240px] font-medium">
                              {pendingAttachment.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPendingAttachment(null)}
                              className="text-muted-foreground hover:text-rose-600 cursor-pointer"
                            >
                              <X className="size-3.5" />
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
                        onChange={(e) => void handleAttachmentUpload(e.target.files?.[0])}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        disabled={uploadingAttachment}
                        onClick={() => fileInputRef.current?.click()}
                        title="Attach image, PDF, JSON, or file"
                        className="h-10 w-10 rounded-xl shrink-0 cursor-pointer"
                      >
                        {uploadingAttachment ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Paperclip className="size-4" />
                        )}
                      </Button>

                      <div className="relative flex-1 min-w-0">
                        <Textarea
                          ref={composerTextareaRef}
                          rows={1}
                          value={composerText}
                          onChange={(e) => {
                            composerTextRef.current = e.target.value;
                            setComposerText(e.target.value);
                            updateMentionStateFromInput(e.target.value, e.target.selectionStart);
                          }}
                          onPaste={(e) => {
                            const pastedImg = extractClipboardImageFile(e.clipboardData);
                            if (pastedImg) {
                              e.preventDefault();
                              void handleAttachmentUpload(pastedImg);
                            }
                          }}
                          onClick={(e) => {
                            const target = e.currentTarget;
                            updateMentionStateFromInput(target.value, target.selectionStart);
                          }}
                          onKeyUp={(e) => {
                            if (
                              ["ArrowUp", "ArrowDown", "Enter", "Tab", "Escape"].includes(e.key)
                            ) {
                              return;
                            }
                            const target = e.currentTarget;
                            updateMentionStateFromInput(target.value, target.selectionStart);
                          }}
                          onKeyDown={(e) => {
                            if (mentionState && filteredMentionMembers.length > 0) {
                              if (e.key === "ArrowDown") {
                                e.preventDefault();
                                setActiveMentionIndex((prev) =>
                                  (prev + 1) % filteredMentionMembers.length,
                                );
                                return;
                              }
                              if (e.key === "ArrowUp") {
                                e.preventDefault();
                                setActiveMentionIndex((prev) =>
                                  (prev - 1 + filteredMentionMembers.length) %
                                  filteredMentionMembers.length,
                                );
                                return;
                              }
                              if (e.key === "Enter" || e.key === "Tab") {
                                e.preventDefault();
                                const chosen =
                                  filteredMentionMembers[activeMentionIndex] ||
                                  filteredMentionMembers[0];
                                if (chosen) insertMention(chosen);
                                return;
                              }
                              if (e.key === "Escape") {
                                e.preventDefault();
                                setMentionState(null);
                                return;
                              }
                            }
                            if (e.key === "Escape" && replyingTo) {
                              e.preventDefault();
                              setReplyingTo(null);
                              return;
                            }
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              void handleSendMessage();
                            }
                          }}
                          placeholder="Write a message..."
                          className="min-h-10 max-h-28 resize-none text-xs rounded-xl bg-background py-2.5 pr-10"
                        />
                        <button
                          type="button"
                          disabled={sending || !selectedTaskId}
                          onPointerDown={handleVoicePointerDown}
                          onPointerUp={handleVoicePointerUp}
                          onPointerCancel={handleVoicePointerCancel}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              if (listeningVoice) {
                                stopVoiceCapture(true);
                              } else {
                                startVoiceCapture();
                              }
                            }
                          }}
                          aria-label={
                            listeningVoice
                              ? "Stop voice message"
                              : "Hold to speak and release to send text, or click to dictate"
                          }
                          title={
                            listeningVoice
                              ? "Release or click to stop"
                              : "Hold to speak & send as text (or click for voice typing)"
                          }
                          className={cn(
                            "absolute right-1.5 bottom-1.5 h-7 w-7 rounded-lg inline-flex items-center justify-center transition-colors select-none touch-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
                            listeningVoice
                              ? "bg-rose-500 text-white shadow-sm animate-pulse hover:bg-rose-600"
                              : "text-muted-foreground hover:text-primary hover:bg-primary/10",
                          )}
                        >
                          {listeningVoice ? (
                            <Square className="size-3.5 fill-current" />
                          ) : (
                            <Mic className="size-4" />
                          )}
                        </button>
                      </div>

                      <Button
                        type="submit"
                        size="icon"
                        disabled={sending || (!composerText.trim() && !pendingAttachment)}
                        aria-label="Send message"
                        title="Send message"
                        className="h-10 w-10 rounded-xl shrink-0 cursor-pointer"
                      >
                        {sending ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Send className="size-4" />
                        )}
                      </Button>
                    </div>
                  </form>
                  )}
                  </>
                  )}
                </section>

                {/* RIGHT COLUMN (Full Height): Task Board + Tasks & Deliverables */}
                {selectedTaskMeta?.can_participate !== false && (
                <aside
                  className={cn(
                    "border-l border-border bg-card/60 flex flex-col min-h-0 min-w-0 shrink-0 overflow-hidden",
                    showMobileTasks
                      ? "flex absolute inset-y-0 right-0 z-20 w-76 max-w-[85vw] shadow-xl bg-card lg:static lg:shadow-none lg:w-72 xl:w-80"
                      : showTasksPane
                        ? "hidden lg:flex lg:w-72 xl:w-80"
                        : "hidden",
                  )}
                >
                  <div className="px-3.5 py-3 border-b border-border bg-card flex items-center justify-between gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowMobileTasks(false)}
                      aria-label="Close tasks panel"
                      className="lg:hidden inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="size-3.5" />
                      <span>Close</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowTasksPane(false)}
                      title="Hide tasks panel"
                      aria-label="Hide tasks panel"
                      className="hidden lg:inline-flex items-center justify-center p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                    >
                      <PanelRightClose className="size-4" />
                    </button>

                    <Link
                      href={tasksBoardHref}
                      onClick={() => setOpen(false)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline shrink-0"
                    >
                      <span>Task Board</span>
                      <ExternalLink className="size-3.5" />
                    </Link>
                  </div>

                  <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2 bg-card shrink-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <CheckSquare className="size-3.5 text-primary shrink-0" />
                        <h4 className="text-xs font-extrabold text-foreground truncate">
                          Tasks ({activeSubTasks.length})
                        </h4>
                      </div>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {selectedSubTask ? "Click again to clear" : "Select task to tag reply"}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {selectedTaskMeta?.can_add_subtask !== false && (
                        <button
                          type="button"
                          onClick={() => setShowAddSubTask((v) => !v)}
                          title="Add sub-task"
                          aria-label="Add sub-task"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-primary/30 bg-primary/10 text-primary hover:bg-primary/15 text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="size-3 shrink-0" />
                          <span>Add Sub Task</span>
                        </button>
                      )}
                    </div>
                  </div>

                      {selectedSubTask && (
                        <div className="px-3 py-1.5 border-b border-border bg-primary/5 flex items-center justify-between gap-2 shrink-0">
                          <span className="text-[10px] font-semibold text-primary truncate">
                            Selected: {selectedSubTask.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => setFilterBySubTask((v) => !v)}
                            className={cn(
                              "px-1.5 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 border cursor-pointer transition-colors shrink-0",
                              filterBySubTask
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-background text-muted-foreground border-border hover:text-foreground",
                            )}
                          >
                            <Filter className="size-2.5" />
                            <span>{filterBySubTask ? "Filtered" : "Filter"}</span>
                          </button>
                        </div>
                      )}

                      {showAddSubTask && (
                        <form
                          onSubmit={handleCreateSubTask}
                          className="p-2.5 border-b border-border bg-muted/35 space-y-2 shrink-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-foreground">
                              New Sub-Task
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowAddSubTask(false)}
                              className="text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>

                          <Input
                            value={subTaskTitle}
                            onChange={(e) => setSubTaskTitle(e.target.value)}
                            placeholder="Sub-task title..."
                            autoFocus
                            className="h-7 text-xs bg-background rounded-lg"
                          />

                          <div className="grid grid-cols-2 gap-1.5">
                            <div className="relative" data-subtask-assignees-menu>
                              <button
                                type="button"
                                onClick={() => setShowSubTaskAssigneeDropdown((v) => !v)}
                                className="w-full h-7 px-2 rounded-lg border border-input bg-background text-[11px] text-foreground flex items-center justify-between gap-1 cursor-pointer focus:outline-none focus:ring-1 focus:ring-primary"
                              >
                                <span className="truncate">
                                  {subTaskAssigneeIds.length === 0
                                    ? "Assign employees"
                                    : (selectedTaskMeta?.team_members || [])
                                        .filter((m) => subTaskAssigneeIds.includes(m.id))
                                        .map((m) => m.name)
                                        .join(", ") || `${subTaskAssigneeIds.length} selected`}
                                </span>
                                <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
                              </button>

                              {showSubTaskAssigneeDropdown && (
                                <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-lg border border-border bg-popover shadow-lg overflow-hidden">
                                  <div className="px-2 py-1 border-b border-border bg-muted/40 flex items-center justify-between text-[10px] font-semibold text-muted-foreground">
                                    <span>Select employees ({subTaskAssigneeIds.length})</span>
                                    <div className="flex items-center gap-1.5">
                                      {subTaskAssigneeIds.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => setSubTaskAssigneeIds([])}
                                          className="text-rose-600 hover:underline cursor-pointer"
                                        >
                                          Clear
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setShowSubTaskAssigneeDropdown(false)}
                                        className="text-primary hover:underline cursor-pointer"
                                      >
                                        Done
                                      </button>
                                    </div>
                                  </div>
                                  <div className="max-h-40 overflow-y-auto divide-y divide-border/50">
                                    {(selectedTaskMeta?.team_members || []).length === 0 ? (
                                      <p className="p-2 text-[10px] text-muted-foreground italic">
                                        No team members available
                                      </p>
                                    ) : (
                                      (selectedTaskMeta?.team_members || []).map((member) => {
                                        const isChecked = subTaskAssigneeIds.includes(member.id);
                                        return (
                                          <button
                                            key={member.id}
                                            type="button"
                                            onClick={() => {
                                                setSubTaskAssigneeIds((prev) => {
                                                if (prev.includes(member.id)) {
                                                  return prev.filter((id) => id !== member.id);
                                                }
                                                return [...prev, member.id];
                                              });
                                            }}
                                            className={cn(
                                              "w-full px-2 py-1.5 flex items-center gap-1.5 text-left text-[11px] transition-colors cursor-pointer",
                                              isChecked
                                                ? "bg-primary/10 text-primary font-semibold"
                                                : "hover:bg-muted/60 text-foreground",
                                            )}
                                          >
                                            <span
                                              className={cn(
                                                "size-3.5 rounded border inline-flex items-center justify-center shrink-0",
                                                isChecked
                                                  ? "bg-primary border-primary text-primary-foreground"
                                                  : "border-muted-foreground/40 bg-background",
                                              )}
                                            >
                                              {isChecked && <Check className="size-2.5" />}
                                            </span>
                                            <span className="truncate">
                                              {member.name}
                                              {member.role ? ` (${member.role})` : ""}
                                            </span>
                                          </button>
                                        );
                                      })
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="relative">
                              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-muted-foreground pointer-events-none">
                                {(selectedTaskMeta?.currency || "INR").toUpperCase() === "USD"
                                  ? "$"
                                  : "₹"}
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={subTaskCost}
                                onChange={(e) => setSubTaskCost(e.target.value)}
                                placeholder="Cost of task"
                                aria-label="Cost of task"
                                className="w-full h-7 pl-5 pr-2 rounded-lg border border-input bg-background text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              value={subTaskUrgency}
                              onChange={(e) => setSubTaskUrgency(e.target.value)}
                              className="h-7 px-2 rounded-lg border border-input bg-background text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                            >
                              <option value="low">Low</option>
                              <option value="medium">Medium</option>
                              <option value="high">High</option>
                              <option value="urgent">Urgent</option>
                            </select>
                            <input
                              type="date"
                              value={subTaskDueDate}
                              onChange={(e) => setSubTaskDueDate(e.target.value)}
                              aria-label="Sub-task due date"
                              className="h-7 px-1.5 rounded-lg border border-input bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                          </div>

                          <div className="flex items-center justify-end gap-1.5 pt-0.5">
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              onClick={() => {
                                setShowAddSubTask(false);
                                setShowSubTaskAssigneeDropdown(false);
                              }}
                              className="h-6 px-2 text-[11px] cursor-pointer"
                            >
                              Cancel
                            </Button>
                            <Button
                              type="submit"
                              size="xs"
                              disabled={addingSubTask || !subTaskTitle.trim()}
                              className="h-6 px-2.5 text-[11px] font-bold gap-1 cursor-pointer"
                            >
                              {addingSubTask ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Plus className="size-3" />
                              )}
                              <span>Save</span>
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
                              for (const stItem of activeSubTasks) {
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
                        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden min-w-0 p-2.5 space-y-2"
                      >
                        {activeSubTasks.length === 0 ? (
                          <div className="py-10 px-3 text-center text-[11px] text-muted-foreground space-y-2.5">
                            <CheckSquare className="size-6 mx-auto opacity-25" />
                            <p className="font-semibold text-foreground">No sub-tasks yet</p>
                            <p className="leading-relaxed">
                              Add a sub-task for this work or manage deliverables from the Task Board.
                            </p>
                            {selectedTaskMeta?.can_add_subtask !== false && !showAddSubTask && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                onClick={() => setShowAddSubTask(true)}
                                className="gap-1 text-[11px] cursor-pointer"
                              >
                                <Plus className="size-3" />
                                <span>Add Sub Task</span>
                              </Button>
                            )}
                          </div>
                        ) : (
                          activeSubTasks.map((st, idx) => {
                            const isTaskSelected = selectedSubTaskId === st.id;
                            const stStyle = STATUS_STYLE_MAP[st.status] || STATUS_STYLE_MAP.pending;
                            const tagCount = subTaskMessageCounts.get(st.id) || 0;
                            const deliverables = Array.isArray(st.deliverables) ? st.deliverables : [];
                            const updates = Array.isArray(st.work_updates) ? st.work_updates : [];
                            const isAddingDeliverable = showDeliverableFormForId === st.id;
                            const isCommentsOpen = openCommentsSubTaskId === st.id;
                            const isTaskBusy = busySubTaskId === st.id;
                            const taskCommentDraft = subTaskCommentInput[st.id] || "";
                            const canDeleteTask = Boolean(
                              selectedTaskMeta?.can_delete_work_subtasks ||
                                (user?.id != null && Number(st.created_by_id) === Number(user.id)),
                            );
                            const canSetAdminStatus = Boolean(
                              selectedTaskMeta?.can_manage_all_deliverables,
                            );
                            const toggleSelectTask = () => {
                              if (isTaskSelected) {
                                setSelectedSubTaskId(null);
                                setFilterBySubTask(false);
                                setShowDeliverableFormForId(null);
                              } else {
                                setSelectedSubTaskId(st.id);
                              }
                            };
                            return (
                              <div
                                key={`${st.id}-${idx}`}
                                className={cn(
                                  "w-full rounded-xl border transition-all overflow-hidden",
                                  isTaskSelected
                                    ? "bg-primary/10 border-primary/40 shadow-2xs"
                                    : "bg-card border-border/70 hover:border-primary/30 hover:bg-muted/40",
                                )}
                              >
                                <div className="p-2.5 space-y-1.5">
                                  <button
                                    type="button"
                                    onClick={toggleSelectTask}
                                    className="w-full text-left flex items-start justify-between gap-1.5 cursor-pointer"
                                  >
                                    <span className="text-xs font-bold text-foreground leading-snug line-clamp-2">
                                      {st.title}
                                    </span>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {Number(st.price) > 0 && (
                                        <span
                                          title="Task cost (added to work total)"
                                          className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono"
                                        >
                                          {(selectedTaskMeta?.currency || "INR").toUpperCase() === "USD"
                                            ? "$"
                                            : "₹"}
                                          {Number(st.price).toLocaleString("en-IN")}
                                        </span>
                                      )}
                                      {deliverables.length > 0 && (
                                        <span
                                          title={`${deliverables.length} deliverable(s)`}
                                          className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                                        >
                                          {deliverables.length} deliv
                                        </span>
                                      )}
                                      {tagCount > 0 && (
                                        <span
                                          title={`${tagCount} chat message(s)`}
                                          className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary/15 text-primary"
                                        >
                                          {tagCount}
                                        </span>
                                      )}
                                    </div>
                                  </button>

                                  {/* Task Toolbar: Status Update, Delete, Comment */}
                                  <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                      {(() => {
                                        const stAssignedIds = new Set<number>();
                                        if (st.assigned_employee_id && Number(st.assigned_employee_id) > 0) {
                                          stAssignedIds.add(Number(st.assigned_employee_id));
                                        }
                                        if (Array.isArray(st.assigned_employees)) {
                                          for (const emp of st.assigned_employees) {
                                            if (emp?.id && Number(emp.id) > 0) stAssignedIds.add(Number(emp.id));
                                          }
                                        }
                                        const isReadOnlyTaskRole =
                                          selectedTaskMeta?.chat_role === "viewer" ||
                                          selectedTaskMeta?.chat_role === "commenter" ||
                                          selectedTaskMeta?.can_edit_subtasks === false;
                                        const isAssignedToCurrentUser =
                                          stAssignedIds.size === 0 ||
                                          (Boolean(user?.id) && stAssignedIds.has(Number(user?.id)));
                                        const isStartedByMe = Boolean(
                                          user?.id && isSubtaskRunningForUser(st, user.id),
                                        );
                                        const activeSessions = getActiveRunningSessions(st);
                                        const canStartThisTask =
                                          !isReadOnlyTaskRole &&
                                          !isStartedByMe &&
                                          isAssignedToCurrentUser;
                                        const isTaskTerminal =
                                          st.status === "completed" || st.status === "cancelled";

                                        if (isReadOnlyTaskRole) {
                                          return (
                                            <Badge
                                              variant="outline"
                                              className={cn("text-[10px] font-bold h-6 px-2", stStyle)}
                                            >
                                              {formatStatusLabel(st.status || "pending")}
                                            </Badge>
                                          );
                                        }

                                        return (
                                          <>
                                            <select
                                              value={st.status || "pending"}
                                              disabled={isTaskBusy}
                                              onChange={(e) => {
                                                const nextVal = e.target.value;
                                                if (
                                                  nextVal === "pending" &&
                                                  activeSessions.length > 0 &&
                                                  !isStartedByMe
                                                ) {
                                                  toast.error("Only the person who started a session can stop it on their side.");
                                                  return;
                                                }
                                                void handleSubTaskMutation({
                                                  action: "update",
                                                  subTaskId: st.id,
                                                  status: nextVal,
                                                });
                                              }}
                                              title="Update task status"
                                              className={cn(
                                                "h-6 text-[10px] font-bold rounded-md border px-1.5 outline-none cursor-pointer transition-colors",
                                                stStyle,
                                              )}
                                            >
                                              <option
                                                value="pending"
                                                disabled={activeSessions.length > 0 && !isStartedByMe}
                                              >
                                                Pending
                                              </option>
                                              <option value="in_progress" disabled hidden>
                                                In Progress
                                              </option>
                                              <option value="under_review">Under Review</option>
                                              <option value="completed">Completed</option>
                                              {(canSetAdminStatus || st.status === "recheck") && (
                                                <option value="recheck">Needs Recheck</option>
                                              )}
                                              {(canSetAdminStatus || st.status === "rework") && (
                                                <option value="rework">Rework</option>
                                              )}
                                              {(canSetAdminStatus || st.status === "on_hold") && (
                                                <option value="on_hold">On Hold</option>
                                              )}
                                              {(canSetAdminStatus || st.status === "cancelled") && (
                                                <option value="cancelled">Cancelled</option>
                                              )}
                                            </select>

                                            {isStartedByMe ? (
                                              <button
                                                type="button"
                                                disabled={isTaskBusy}
                                                onClick={() =>
                                                  void handleSubTaskMutation({
                                                    action: "update",
                                                    subTaskId: st.id,
                                                    status: "pending",
                                                  })
                                                }
                                                title="Stop my timer on this task"
                                                className="h-6 px-2 text-[10px] font-bold rounded-md border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                              >
                                                <Square className="size-2.5 fill-current" />
                                                <span>Stop</span>
                                              </button>
                                            ) : !isTaskTerminal ? (
                                              <button
                                                type="button"
                                                disabled={isTaskBusy || !canStartThisTask}
                                                onClick={() =>
                                                  void handleSubTaskMutation({
                                                    action: "update",
                                                    subTaskId: st.id,
                                                    status: "in_progress",
                                                  })
                                                }
                                                title={
                                                  canStartThisTask
                                                    ? "Start my timer on this task (In Progress)"
                                                    : "Only assigned person can start this task"
                                                }
                                                className="h-6 px-2 text-[10px] font-bold rounded-md bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                              >
                                                <Play className="size-2.5 fill-current" />
                                                <span>Start</span>
                                              </button>
                                            ) : null}
                                          </>
                                        );
                                      })()}

                                      {st.deadline_date && (
                                        <span className="text-[10px] text-muted-foreground">
                                          Due {st.deadline_date}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                      {canDeleteTask &&
                                        selectedTaskMeta?.chat_role !== "viewer" &&
                                        selectedTaskMeta?.chat_role !== "commenter" && (
                                        <button
                                          type="button"
                                          disabled={isTaskBusy}
                                          onClick={() =>
                                            void handleSubTaskMutation({
                                              action: "delete_subtask",
                                              subTaskId: st.id,
                                            })
                                          }
                                          title="Delete task"
                                          aria-label="Delete task"
                                          className="h-6 w-6 rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive/10 cursor-pointer"
                                        >
                                          <Trash2 className="size-3" />
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() =>
                                          setOpenCommentsSubTaskId((prev) =>
                                            prev === st.id ? null : st.id,
                                          )
                                        }
                                        title={`Task comments (${updates.length})`}
                                        className={cn(
                                          "h-6 px-1.5 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors",
                                          isCommentsOpen
                                            ? "bg-blue-600 text-white border-blue-600"
                                            : updates.length > 0
                                              ? "text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/30 hover:bg-blue-500/20"
                                              : "text-muted-foreground border-border bg-background hover:text-foreground",
                                        )}
                                      >
                                        <MessageSquare className="size-3" />
                                        <span>{updates.length}</span>
                                      </button>
                                    </div>
                                  </div>

                                  {(() => {
                                    const individualHours = getSubtaskIndividualHoursList(st, timerNowMs);
                                    const visibleTimers = individualHours.filter(
                                      (entry) => entry.is_running || entry.total_seconds > 0,
                                    );
                                    if (visibleTimers.length === 0) return null;
                                    return (
                                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                        {visibleTimers.map((entry) => {
                                          const startLabel = entry.is_running
                                            ? formatSessionTimeLabel(entry.started_at)
                                            : "";
                                          return (
                                            <span
                                              key={entry.key}
                                              className={cn(
                                                "inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px]",
                                                entry.is_running
                                                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-semibold"
                                                  : "bg-muted/50 text-muted-foreground border-border/70 font-medium",
                                              )}
                                              title={
                                                entry.is_running && startLabel
                                                  ? `Started by ${entry.name} at ${startLabel} • Tracked: ${entry.formatted}`
                                                  : `${entry.name} worked: ${entry.formatted}`
                                              }
                                            >
                                              {entry.is_running && (
                                                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                                              )}
                                              <span className="truncate max-w-[115px]">
                                                {entry.is_running ? `Started by ${entry.name}` : entry.name}
                                              </span>
                                              {startLabel && (
                                                <span className="text-[9px] opacity-85">
                                                  • {startLabel}
                                                </span>
                                              )}
                                              <span className="font-mono font-bold">
                                                ({entry.formatted})
                                              </span>
                                            </span>
                                          );
                                        })}
                                      </div>
                                    );
                                  })()}

                                  {(st.assigned_employee_name || st.created_at) && (
                                    <button
                                      type="button"
                                      onClick={toggleSelectTask}
                                      className="w-full text-left flex items-center justify-between gap-2 text-[10px] text-muted-foreground cursor-pointer"
                                    >
                                      <span className="inline-flex items-center gap-1 min-w-0 truncate">
                                        {st.assigned_employee_name && (
                                          <>
                                            <User className="size-2.5 shrink-0" />
                                            <span className="truncate">{st.assigned_employee_name}</span>
                                          </>
                                        )}
                                      </span>
                                      {st.created_at && formatCreatedOnDate(st.created_at) && (
                                        <span
                                          title={`Created on ${new Date(st.created_at).toLocaleString("en-IN")}`}
                                          className="shrink-0"
                                        >
                                          Created on {formatCreatedOnDate(st.created_at)}
                                        </span>
                                      )}
                                    </button>
                                  )}

                                  {isCommentsOpen && (
                                    <div className="pt-2 border-t border-border/60 space-y-1.5">
                                      {updates.length === 0 ? (
                                        <p className="text-[10px] text-muted-foreground italic">
                                          No comments on this task yet
                                        </p>
                                      ) : (
                                        <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
                                          {updates.map((upd, uIdx) => (
                                            <div
                                              key={`${upd.id}-${uIdx}`}
                                              className="p-1.5 rounded bg-background border border-border/60 space-y-0.5"
                                            >
                                              <div className="flex items-center justify-between gap-1 text-[9px] text-muted-foreground">
                                                <span className="font-bold text-foreground truncate">
                                                  {upd.created_by_name}
                                                </span>
                                                <span className="shrink-0">
                                                  {formatIndianRelativeTime(upd.created_at)}
                                                </span>
                                              </div>
                                              {upd.notes && (
                                                <p className="text-[10px] text-foreground leading-snug whitespace-pre-wrap break-words">
                                                  {upd.notes}
                                                </p>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      )}

                                      {selectedTaskMeta?.chat_role !== "viewer" && (
                                      <div className="flex items-center gap-1">
                                        <Input
                                          value={taskCommentDraft}
                                          onChange={(e) =>
                                            setSubTaskCommentInput((prev) => ({
                                              ...prev,
                                              [st.id]: e.target.value,
                                            }))
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter" && !e.shiftKey) {
                                              e.preventDefault();
                                              if (taskCommentDraft.trim()) {
                                                void handleSubTaskMutation({
                                                  action: "update",
                                                  subTaskId: st.id,
                                                  notes: taskCommentDraft.trim(),
                                                });
                                              }
                                            }
                                          }}
                                          placeholder="Add task comment..."
                                          className="h-6 text-[10px] bg-background rounded-md px-2"
                                        />
                                        <Button
                                          type="button"
                                          size="icon-xs"
                                          disabled={isTaskBusy || !taskCommentDraft.trim()}
                                          onClick={() =>
                                            void handleSubTaskMutation({
                                              action: "update",
                                              subTaskId: st.id,
                                              notes: taskCommentDraft.trim(),
                                            })
                                          }
                                          className="h-6 w-6 shrink-0 cursor-pointer"
                                        >
                                          {isTaskBusy ? (
                                            <Loader2 className="size-2.5 animate-spin" />
                                          ) : (
                                            <Send className="size-2.5" />
                                          )}
                                        </Button>
                                      </div>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {isTaskSelected && (
                                  <div className="px-2.5 pb-2.5 pt-2 border-t border-primary/20 bg-card/90 space-y-2.5">
                                    {(st.deliverable || st.notes) && (
                                      <div className="text-[10px] text-muted-foreground bg-muted/50 rounded-lg px-2 py-1.5 leading-relaxed">
                                        <span className="font-bold text-foreground/80">Brief: </span>
                                        {st.deliverable || st.notes}
                                      </div>
                                    )}

                                    {selectedTaskMeta?.can_add_subtask !== false &&
                                      selectedTaskMeta?.chat_role !== "viewer" &&
                                      selectedTaskMeta?.chat_role !== "commenter" && (
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (isAddingDeliverable) {
                                              setShowDeliverableFormForId(null);
                                            } else {
                                              setShowDeliverableFormForId(st.id);
                                              setDeliverableTitleInput("");
                                              setDeliverableNotesInput("");
                                              setDeliverableFiles([]);
                                              setDeliverableDragActive(false);
                                            }
                                          }}
                                          className={cn(
                                            "inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold cursor-pointer transition-colors",
                                            isAddingDeliverable
                                              ? "bg-primary text-primary-foreground border-primary"
                                              : "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15",
                                          )}
                                        >
                                          <Upload className="size-2.5" />
                                          <span>{isAddingDeliverable ? "Close" : "Add Deliverable"}</span>
                                        </button>
                                      </div>
                                    )}

                                    {isAddingDeliverable && (
                                      <form
                                        onSubmit={(e) => void handleCreateDeliverable(st.id, e)}
                                        onPaste={(e) => {
                                          const pastedImgs = extractClipboardImageFiles(e.clipboardData);
                                          if (pastedImgs.length > 0) {
                                            e.preventDefault();
                                            appendDeliverableFiles(pastedImgs);
                                            toast.success(
                                              pastedImgs.length > 1
                                                ? `${pastedImgs.length} images pasted for deliverable`
                                                : "Image pasted for deliverable",
                                            );
                                          }
                                        }}
                                        className="space-y-1.5 p-2 rounded-lg bg-muted/40 border border-border"
                                      >
                                        <span className="text-[10px] font-bold text-foreground block">
                                          New Deliverable
                                        </span>

                                        <Input
                                          value={deliverableTitleInput}
                                          onChange={(e) => setDeliverableTitleInput(e.target.value)}
                                          placeholder="Deliverable name or item..."
                                          className="h-7 text-[11px] rounded-md bg-background"
                                        />

                                        <div
                                          className="space-y-1.5"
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
                                            const droppedFiles = Array.from(e.dataTransfer?.files || []);
                                            if (droppedFiles.length > 0) {
                                              appendDeliverableFiles(droppedFiles);
                                              toast.success(
                                                droppedFiles.length > 1
                                                  ? `${droppedFiles.length} files added to deliverable`
                                                  : "File added to deliverable",
                                              );
                                            }
                                          }}
                                        >
                                          <div className="flex items-center gap-1.5">
                                            <label
                                              className={cn(
                                                "flex-1 inline-flex items-center gap-1.5 px-2 min-h-8 py-1 rounded-md border border-dashed text-[10px] cursor-pointer transition-colors",
                                                deliverableDragActive
                                                  ? "border-primary bg-primary/10 text-primary font-semibold"
                                                  : "border-input bg-background text-muted-foreground hover:text-foreground hover:border-primary/50",
                                              )}
                                            >
                                              <Paperclip className="size-3 shrink-0 text-primary" />
                                              <span className="truncate">
                                                {deliverableFiles.length > 0
                                                  ? `${deliverableFiles.length} file${deliverableFiles.length > 1 ? "s" : ""} selected — click or drop more`
                                                  : "Upload, drag & drop multiple images/files, or paste (Ctrl+V)"}
                                              </span>
                                              <input
                                                type="file"
                                                multiple
                                                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.json,.mp4,.mov,.webm"
                                                className="hidden"
                                                onChange={(e) => {
                                                  const picked = Array.from(e.target.files || []);
                                                  if (picked.length > 0) {
                                                    appendDeliverableFiles(picked);
                                                  }
                                                  e.currentTarget.value = "";
                                                }}
                                              />
                                            </label>
                                            {deliverableFiles.length > 0 && (
                                              <button
                                                type="button"
                                                onClick={() => setDeliverableFiles([])}
                                                aria-label="Remove all deliverable files"
                                                title="Clear all files"
                                                className="p-1 text-muted-foreground hover:text-rose-600 cursor-pointer shrink-0"
                                              >
                                                <X className="size-3.5" />
                                              </button>
                                            )}
                                          </div>

                                          {deliverablePreviews.length > 0 && (
                                            <div className="grid grid-cols-3 gap-1.5">
                                              {deliverablePreviews.map((prev, idx) => (
                                                <div
                                                  key={`${prev.name}-${prev.size}-${idx}`}
                                                  className="relative group rounded-md overflow-hidden border border-border bg-background/80 p-1 flex flex-col items-center justify-center min-h-16"
                                                >
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setDeliverableFiles((list) =>
                                                        list.filter((_, itemIdx) => itemIdx !== idx),
                                                      )
                                                    }
                                                    aria-label={`Remove ${prev.name}`}
                                                    className="absolute top-0.5 right-0.5 z-10 size-4 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                                                  >
                                                    <X className="size-2.5" />
                                                  </button>
                                                  {prev.isImage && prev.url ? (
                                                    <img
                                                      src={prev.url}
                                                      alt={prev.name}
                                                      onClick={() =>
                                                        setPreviewImage({
                                                          url: prev.url!,
                                                          name: prev.name,
                                                        })
                                                      }
                                                      className="h-16 w-full object-cover rounded cursor-zoom-in"
                                                    />
                                                  ) : (
                                                    <div className="flex flex-col items-center justify-center px-1 py-1 text-center">
                                                      <FileText className="size-4 text-primary mb-0.5" />
                                                      <span className="text-[9px] text-foreground truncate max-w-[68px]">
                                                        {prev.name}
                                                      </span>
                                                    </div>
                                                  )}
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </div>

                                        <Textarea
                                          rows={2}
                                          value={deliverableNotesInput}
                                          onChange={(e) => setDeliverableNotesInput(e.target.value)}
                                          placeholder="Deliverable notes (optional)... You can also paste images here (Ctrl+V)"
                                          className="min-h-11 text-[11px] rounded-md bg-background resize-none py-1.5"
                                        />

                                        <div className="flex items-center justify-end gap-1">
                                          <Button
                                            type="button"
                                            size="xs"
                                            variant="ghost"
                                            onClick={() => {
                                              setShowDeliverableFormForId(null);
                                              setDeliverableFiles([]);
                                              setDeliverableDragActive(false);
                                            }}
                                            className="h-6 px-2 text-[10px] cursor-pointer"
                                          >
                                            Cancel
                                          </Button>
                                          <Button
                                            type="submit"
                                            size="xs"
                                            disabled={
                                              savingDeliverable ||
                                              (!deliverableTitleInput.trim() && deliverableFiles.length === 0)
                                            }
                                            className="h-6 px-2 text-[10px] font-bold gap-1 cursor-pointer"
                                          >
                                            {savingDeliverable && (
                                              <Loader2 className="size-2.5 animate-spin" />
                                            )}
                                            <span>
                                              {deliverableFiles.length > 1
                                                ? `Save ${deliverableFiles.length} Deliverables`
                                                : "Save Deliverable"}
                                            </span>
                                          </Button>
                                        </div>
                                      </form>
                                    )}

                                    <div className="space-y-1">
                                      <span className="text-[10px] font-extrabold uppercase tracking-wide text-foreground/80 block">
                                        Deliverables ({deliverables.length})
                                      </span>
                                      {deliverables.length === 0 ? (
                                        <p className="text-[10px] text-muted-foreground italic">
                                          No deliverables added yet
                                        </p>
                                      ) : (
                                        <div className="space-y-1.5">
                                          {deliverables
                                            .slice(0, visibleDeliverablesBySubTask[st.id] ?? 30)
                                            .map((deliv, dIdx) => {
                                            const delivStatus = deliv.status || "pending";
                                            const delivStatusClass =
                                              DELIVERABLE_STATUS_CLASS_MAP[delivStatus] ||
                                              DELIVERABLE_STATUS_CLASS_MAP.pending;
                                            const canDeleteDeliv = Boolean(
                                              selectedTaskMeta?.can_manage_all_deliverables ||
                                                (user?.id != null &&
                                                  String(deliv.uploaded_by_id) === String(user.id)),
                                            );
                                            const comments = Array.isArray(deliv.comments)
                                              ? deliv.comments
                                              : [];
                                            const historyEntries = Array.isArray(deliv.status_history)
                                              ? deliv.status_history
                                              : [];
                                            const isCommentsOpen =
                                              activeDeliverablePanel?.deliverableId === deliv.id &&
                                              activeDeliverablePanel.tab === "comments";
                                            const isHistoryOpen =
                                              activeDeliverablePanel?.deliverableId === deliv.id &&
                                              activeDeliverablePanel.tab === "history";
                                            const isBusy = busyDeliverableId === deliv.id;
                                            const commentDraft = deliverableCommentInput[deliv.id] || "";

                                            return (
                                              <div
                                                key={`${deliv.id}-${dIdx}`}
                                                className="p-2 rounded-lg bg-muted/40 border border-border/60 space-y-1.5"
                                              >
                                                <div className="space-y-0.5">
                                                  {deliv.file_url ? (
                                                    isImageAttachment(deliv.file_url, deliv.file_type) ||
                                                    isImageAttachment(deliv.file_name, deliv.file_type) ? (
                                                      <div className="space-y-1">
                                                        <button
                                                          type="button"
                                                          onClick={() =>
                                                            setPreviewImage({
                                                              url: deliv.file_url!,
                                                              name: deliv.file_name || "Deliverable Image",
                                                            })
                                                          }
                                                          className="block w-full rounded-md overflow-hidden border border-border/70 bg-background/60 cursor-zoom-in"
                                                        >
                                                          <img
                                                            src={deliv.file_url}
                                                            alt={deliv.file_name || "Deliverable image"}
                                                            className="max-h-36 w-full object-contain"
                                                          />
                                                        </button>
                                                        <button
                                                          type="button"
                                                          onClick={() =>
                                                            setPreviewImage({
                                                              url: deliv.file_url!,
                                                              name: deliv.file_name || "Deliverable Image",
                                                            })
                                                          }
                                                          className="text-[10px] font-bold text-primary hover:underline leading-snug inline-flex items-center gap-1 break-words text-left cursor-zoom-in"
                                                        >
                                                          <ImageIcon className="size-2.5 shrink-0" />
                                                          <span>{deliv.file_name}</span>
                                                        </button>
                                                      </div>
                                                    ) : (
                                                      <a
                                                        href={deliv.file_url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-[10px] font-bold text-primary hover:underline leading-snug inline-flex items-center gap-1 break-words"
                                                      >
                                                        <FileText className="size-2.5 shrink-0" />
                                                        <span>{deliv.file_name}</span>
                                                      </a>
                                                    )
                                                  ) : (
                                                    <span className="text-[10px] font-bold text-foreground leading-snug break-words block">
                                                      {deliv.file_name}
                                                    </span>
                                                  )}

                                                  {deliv.notes && (
                                                    <p className="text-[10px] text-muted-foreground leading-snug whitespace-pre-wrap break-words">
                                                      {deliv.notes}
                                                    </p>
                                                  )}

                                                  <div className="text-[9px] text-muted-foreground flex items-center justify-between gap-1">
                                                    <span className="truncate">{deliv.uploaded_by_name}</span>
                                                    <span className="shrink-0">
                                                      {formatIndianRelativeTime(deliv.uploaded_at)}
                                                    </span>
                                                  </div>
                                                </div>

                                                {/* Deliverable Actions Toolbar: Done Checkmark, Delete, Comments, History */}
                                                <div className="flex items-center justify-between gap-1 pt-1 border-t border-border/50">
                                                  {(() => {
                                                    const isDone = delivStatus === "completed" || delivStatus === "passed";
                                                    const doneByName =
                                                      deliv.status_modified_by_name ||
                                                      deliv.status_history
                                                        ?.slice()
                                                        .reverse()
                                                        .find(
                                                          (h) =>
                                                            h.action === "status_changed" &&
                                                            (h.status === "completed" || h.status === "passed"),
                                                        )?.changed_by_name ||
                                                      null;
                                                    const canModifyDeliv =
                                                      selectedTaskMeta?.chat_role !== "viewer" &&
                                                      selectedTaskMeta?.chat_role !== "commenter" &&
                                                      selectedTaskMeta?.can_edit_subtasks !== false;
                                                    if (!canModifyDeliv) {
                                                      return (
                                                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                                          <Badge
                                                            variant="outline"
                                                            className={cn("text-[10px] font-bold h-6 px-2 shrink-0", delivStatusClass)}
                                                          >
                                                            {isDone ? "Done" : formatStatusLabel(delivStatus)}
                                                          </Badge>
                                                          {isDone && doneByName && (
                                                            <span
                                                              className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 truncate"
                                                              title={`Marked done by ${doneByName}`}
                                                            >
                                                              by {doneByName}
                                                            </span>
                                                          )}
                                                        </div>
                                                      );
                                                    }
                                                    return (
                                                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                                        <button
                                                          type="button"
                                                          disabled={isBusy}
                                                          onClick={() =>
                                                            void handleDeliverableMutation({
                                                              action: "deliverable_status",
                                                              subTaskId: st.id,
                                                              deliverableId: deliv.id,
                                                              status: isDone ? "pending" : "completed",
                                                            })
                                                          }
                                                          title={
                                                            isDone
                                                              ? `Marked Done${doneByName ? ` by ${doneByName}` : ""} (click to undo)`
                                                              : "Mark deliverable as Done"
                                                          }
                                                          className={cn(
                                                            "h-6 px-2 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 shrink-0",
                                                            isDone
                                                              ? "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                                                              : "bg-background text-muted-foreground border-border hover:border-emerald-500 hover:text-emerald-700",
                                                          )}
                                                        >
                                                          {isBusy ? (
                                                            <Loader2 className="size-3 animate-spin" />
                                                          ) : (
                                                            <Check className="size-3" />
                                                          )}
                                                          <span>{isDone ? "Done" : "Mark Done"}</span>
                                                        </button>
                                                        {isDone && doneByName && (
                                                          <span
                                                            className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 truncate"
                                                            title={`Marked done by ${doneByName}`}
                                                          >
                                                            by {doneByName}
                                                          </span>
                                                        )}
                                                      </div>
                                                    );
                                                  })()}

                                                  <div className="flex items-center gap-1 shrink-0">
                                                    {canDeleteDeliv &&
                                                      selectedTaskMeta?.chat_role !== "viewer" &&
                                                      selectedTaskMeta?.chat_role !== "commenter" && (
                                                      <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() =>
                                                          void handleDeliverableMutation({
                                                            action: "delete_deliverable",
                                                            subTaskId: st.id,
                                                            deliverableId: deliv.id,
                                                          })
                                                        }
                                                        title="Delete deliverable"
                                                        aria-label="Delete deliverable"
                                                        className="h-6 w-6 rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive/10 cursor-pointer"
                                                      >
                                                        <Trash2 className="size-3" />
                                                      </button>
                                                    )}

                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setActiveDeliverablePanel((prev) =>
                                                          prev?.deliverableId === deliv.id &&
                                                          prev.tab === "comments"
                                                            ? null
                                                            : { deliverableId: deliv.id, tab: "comments" },
                                                        )
                                                      }
                                                      title={`Comments (${comments.length})`}
                                                      className={cn(
                                                        "h-6 px-1.5 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors",
                                                        isCommentsOpen
                                                          ? "bg-blue-600 text-white border-blue-600"
                                                          : comments.length > 0
                                                            ? "text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/30 hover:bg-blue-500/20"
                                                            : "text-muted-foreground border-border bg-background hover:text-foreground",
                                                      )}
                                                    >
                                                      <MessageSquare className="size-3" />
                                                      <span>{comments.length}</span>
                                                    </button>

                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setActiveDeliverablePanel((prev) =>
                                                          prev?.deliverableId === deliv.id &&
                                                          prev.tab === "history"
                                                            ? null
                                                            : { deliverableId: deliv.id, tab: "history" },
                                                        )
                                                      }
                                                      title="Status & audit history"
                                                      aria-label="Status history"
                                                      className={cn(
                                                        "h-6 w-6 rounded-md border inline-flex items-center justify-center cursor-pointer transition-colors",
                                                        isHistoryOpen
                                                          ? "bg-primary text-primary-foreground border-primary"
                                                          : "text-muted-foreground border-border bg-background hover:text-foreground",
                                                      )}
                                                    >
                                                      <History className="size-3" />
                                                    </button>
                                                  </div>
                                                </div>

                                                {isCommentsOpen && (
                                                  <div className="pt-1.5 border-t border-border/60 space-y-1.5">
                                                    {comments.length === 0 ? (
                                                      <p className="text-[10px] text-muted-foreground italic">
                                                        No comments yet
                                                      </p>
                                                    ) : (
                                                      <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                                                        {comments.map((c, cIdx) => (
                                                          <div
                                                            key={`${c.id}-${cIdx}`}
                                                            className="p-1.5 rounded bg-background border border-border/60 space-y-0.5"
                                                          >
                                                            <div className="flex items-center justify-between gap-1 text-[9px] text-muted-foreground">
                                                              <span className="font-bold text-foreground truncate">
                                                                {c.user_name}
                                                              </span>
                                                              <span className="shrink-0">
                                                                {formatIndianRelativeTime(c.created_at)}
                                                              </span>
                                                            </div>
                                                            <p className="text-[10px] text-foreground leading-snug whitespace-pre-wrap break-words">
                                                              {c.comment}
                                                            </p>
                                                          </div>
                                                        ))}
                                                      </div>
                                                    )}

                                                    {selectedTaskMeta?.chat_role !== "viewer" && (
                                                    <div className="flex items-center gap-1">
                                                      <Input
                                                        value={commentDraft}
                                                        onChange={(e) =>
                                                          setDeliverableCommentInput((prev) => ({
                                                            ...prev,
                                                            [deliv.id]: e.target.value,
                                                          }))
                                                        }
                                                        onKeyDown={(e) => {
                                                          if (e.key === "Enter" && !e.shiftKey) {
                                                            e.preventDefault();
                                                            if (commentDraft.trim()) {
                                                              void handleDeliverableMutation({
                                                                action: "comment_deliverable",
                                                                subTaskId: st.id,
                                                                deliverableId: deliv.id,
                                                                comment: commentDraft.trim(),
                                                              });
                                                            }
                                                          }
                                                        }}
                                                        placeholder="Add comment..."
                                                        className="h-6 text-[10px] bg-background rounded-md px-2"
                                                      />
                                                      <Button
                                                        type="button"
                                                        size="icon-xs"
                                                        disabled={isBusy || !commentDraft.trim()}
                                                        onClick={() =>
                                                          void handleDeliverableMutation({
                                                            action: "comment_deliverable",
                                                            subTaskId: st.id,
                                                            deliverableId: deliv.id,
                                                            comment: commentDraft.trim(),
                                                          })
                                                        }
                                                        className="h-6 w-6 shrink-0 cursor-pointer"
                                                      >
                                                        {isBusy ? (
                                                          <Loader2 className="size-2.5 animate-spin" />
                                                        ) : (
                                                          <Send className="size-2.5" />
                                                        )}
                                                      </Button>
                                                    </div>
                                                    )}
                                                  </div>
                                                )}

                                                {isHistoryOpen && (
                                                  <div className="pt-1.5 border-t border-border/60 space-y-1 max-h-28 overflow-y-auto pr-0.5">
                                                    {historyEntries.length === 0 ? (
                                                      <p className="text-[10px] text-muted-foreground italic">
                                                        Created {formatIndianRelativeTime(deliv.uploaded_at)} by{" "}
                                                        {deliv.uploaded_by_name}
                                                      </p>
                                                    ) : (
                                                      historyEntries
                                                        .slice()
                                                        .reverse()
                                                        .map((h, hIdx) => (
                                                          <div
                                                            key={`${h.id || "h"}-${hIdx}`}
                                                            className="p-1.5 rounded bg-background border border-border/60 text-[9px] space-y-0.5"
                                                          >
                                                            <div className="flex items-center justify-between gap-1 text-muted-foreground">
                                                              <span className="font-bold text-foreground truncate">
                                                                {h.changed_by_name}
                                                              </span>
                                                              <span className="shrink-0">
                                                                {formatIndianRelativeTime(h.changed_at)}
                                                              </span>
                                                            </div>
                                                            <div className="text-foreground/90">
                                                              {h.action === "status_changed" && h.status
                                                                ? `Status: ${formatStatusLabel(h.previous_status || "pending")} -> ${formatStatusLabel(h.status)}`
                                                                : h.notes || formatStatusLabel(h.action)}
                                                            </div>
                                                          </div>
                                                        ))
                                                    )}
                                                  </div>
                                                )}
                                              </div>
                                            );
                                          })}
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
                                              className="w-full py-1.5 rounded-lg border border-dashed border-primary/30 text-[10px] font-semibold text-primary hover:bg-primary/5 cursor-pointer"
                                            >
                                              Showing {Math.min(visibleDeliverablesBySubTask[st.id] ?? 30, deliverables.length)} of{" "}
                                              {deliverables.length} — Scroll or click to load 30 more
                                            </button>
                                          )}
                                        </div>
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
                )}
                  </>
                )}
          </div>
      </div>

      <Dialog
        open={Boolean(previewImage)}
        onOpenChange={(next) => {
          if (!next) setPreviewImage(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-4xl w-[94vw] max-h-[90vh] p-0 overflow-hidden bg-zinc-950/95 border border-white/15 text-white flex flex-col gap-0"
        >
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <DialogTitle className="text-xs sm:text-sm font-semibold text-white truncate">
              {previewImage?.name || "Image Preview"}
            </DialogTitle>
            <div className="flex items-center gap-2 shrink-0">
              {previewImage?.url && (
                <a
                  href={previewImage.url}
                  download={previewImage.name || "image"}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
                >
                  <Download className="size-3.5" />
                  <span>Download</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Close image preview"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 p-4 flex items-center justify-center overflow-auto">
            {previewImage?.url && (
              <img
                src={previewImage.url}
                alt={previewImage.name || "Preview"}
                className="max-h-[76vh] w-auto max-w-full object-contain rounded-lg shadow-2xl"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {selectedTaskId && (
        <WorkChatAccessDialog
          open={accessDialogOpen}
          onOpenChange={setAccessDialogOpen}
          taskId={selectedTaskId}
          taskTitle={selectedTaskMeta?.title || `Work #${selectedTaskId}`}
          onAccessUpdated={() => {
            if (selectedTaskId) {
              void fetchMessagesForTask(selectedTaskId);
              void fetchPanelAccessRequests(selectedTaskId);
            }
            void fetchThreads();
          }}
        />
      )}
    </>
  );
}
