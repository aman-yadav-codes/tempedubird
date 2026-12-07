"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Lock,
  LogIn,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { useAuthStore } from "@/store";
import { AuthModalDialog } from "@/components/auth/auth-modal-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface SharedChatMessage {
  id: number;
  sender_id: number;
  sender_name: string;
  sender_role: string;
  message: string;
  attachment_url?: string | null;
  attachment_name?: string | null;
  created_at: string;
}

interface SharedChatInfo {
  task_id: number;
  title: string;
  status: string;
  access_mode: "assigned_only" | "approval_required" | "anyone_with_link";
  client_name: string | null;
  project_leader_name: string | null;
}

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

export default function SharedWorkChatPage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token || "");
  const accessToken = useAuthStore((s) => s.accessToken);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [chat, setChat] = useState<SharedChatInfo | null>(null);
  const [canParticipate, setCanParticipate] = useState(false);
  const [approvalStatus, setApprovalStatus] = useState("none");
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ id: number; full_name: string } | null>(null);
  const [messages, setMessages] = useState<SharedChatMessage[]>([]);

  const [guestName, setGuestName] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [msgText, setMsgText] = useState("");
  const [sending, setSending] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);

  const prevCanParticipateRef = useRef<boolean | null>(null);
  const chatLoadedRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const msgCountRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem("work_chat_guest_name");
    if (saved) setGuestName(saved);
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
        const res = await fetch(`/api/public/work-chat/${token}`, {
          headers,
          cache: "no-store",
        });
        const json = await res.json();
        if (res.status === 404) {
          const hadChat = chatLoadedRef.current;
          chatLoadedRef.current = false;
          prevCanParticipateRef.current = null;
          setChat(null);
          setCanParticipate(false);
          setApprovalStatus("none");
          setRequiresLogin(false);
          setMessages([]);
          if (hadChat || manual) {
            toast.error(json.error || "This work chat was deleted or is no longer available");
          }
          return;
        }
        if (!res.ok) throw new Error(json.error || "Chat link unavailable");

        const nextCanParticipate = Boolean(json.can_participate);
        if (prevCanParticipateRef.current === false && nextCanParticipate) {
          toast.success("Your chat access was approved! You can start chatting now.");
        }
        prevCanParticipateRef.current = nextCanParticipate;
        chatLoadedRef.current = Boolean(json.chat);
        setChat(json.chat);
        setCanParticipate(nextCanParticipate);
        setApprovalStatus(json.approval_status || "none");
        setRequiresLogin(Boolean(json.requires_login));
        setCurrentUser(json.user || null);
        setMessages(json.messages || []);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load shared chat");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [accessToken, token],
  );

  useEffect(() => {
    void loadChat();
    const intervalMs = canParticipate ? 5000 : 3000;
    const id = window.setInterval(() => void loadChat(), intervalMs);
    return () => window.clearInterval(id);
  }, [canParticipate, loadChat]);

  useEffect(() => {
    if (messages.length !== msgCountRef.current) {
      msgCountRef.current = messages.length;
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length]);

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

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = msgText.trim();
    if (!trimmed || sending) return;
    if (chat?.access_mode === "anyone_with_link" && !currentUser && !guestName.trim()) {
      toast.error("Please enter your name first to participate");
      return;
    }

    setMsgText("");
    setSending(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(`/api/public/work-chat/${token}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: trimmed,
          guestName: guestName.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send message");
      await loadChat();
    } catch (err) {
      setMsgText(trimmed);
      toast.error(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-slate-50 flex items-center justify-center gap-2 text-sm text-slate-600">
        <Loader2 className="size-5 animate-spin text-rose-600" />
        <span>Loading conversation...</span>
      </div>
    );
  }

  if (!chat) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-slate-50 flex items-center justify-center p-4">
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

  const effectiveSelfName = currentUser?.full_name || guestName.trim();

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-100/80 py-4 sm:py-6 px-3 sm:px-6 text-slate-900">
      <div className="max-w-5xl mx-auto">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden flex flex-col h-[calc(100vh-7.5rem)] min-h-[560px]">
          {/* Chat Header */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <MessageSquare className="size-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-base sm:text-lg font-extrabold text-slate-900 truncate max-w-[220px] sm:max-w-md">
                    {chat.title}
                  </h1>
                  <Badge
                    variant="outline"
                    className="text-[11px] font-semibold gap-1 border-slate-200 bg-slate-50 text-slate-700"
                  >
                    {chat.access_mode === "anyone_with_link" ? (
                      <>
                        <Globe className="size-3 text-emerald-600" />
                        Open Link Chat
                      </>
                    ) : chat.access_mode === "approval_required" ? (
                      <>
                        <ShieldCheck className="size-3 text-amber-600" />
                        Approval Required
                      </>
                    ) : (
                      <>
                        <Lock className="size-3 text-slate-500" />
                        Assigned Only
                      </>
                    )}
                  </Badge>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 truncate">
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                    <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live
                  </span>
                  {chat.project_leader_name && <span>• Leader: {chat.project_leader_name}</span>}
                  {chat.client_name && <span>• {chat.client_name}</span>}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => void loadChat(true)}
                title="Refresh messages"
                className="text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              </Button>
              {currentUser ? (
                <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-50 text-xs px-2.5 py-1">
                  <CheckCircle2 className="size-3.5 mr-1 text-emerald-600" />
                  {currentUser.full_name}
                </Badge>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSignInOpen(true)}
                  className="text-xs font-semibold border-slate-300 cursor-pointer"
                >
                  <LogIn className="size-3.5 mr-1.5" />
                  Sign In
                </Button>
              )}
            </div>
          </div>

          {!canParticipate ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-slate-50/50">
              <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-7 shadow-xs space-y-4">
                {requiresLogin ? (
                  <>
                    <div className="size-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
                      <Lock className="size-6" />
                    </div>
                    <h2 className="text-base font-bold text-slate-900">Sign in Required to Request Access</h2>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      This conversation requires participant approval or assignment. Sign in to check your access or send an approval request.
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
                    <h2 className="text-base font-bold text-slate-900">Assigned Members Only</h2>
                    <p className="text-xs text-slate-500">
                      Only assigned team members or approved participants can access this chat.
                    </p>
                  </>
                ) : approvalStatus === "pending" ? (
                  <>
                    <div className="size-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
                      <Clock className="size-6" />
                    </div>
                    <h2 className="text-base font-bold text-slate-900">Approval Request Pending</h2>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Your request has been sent to the work leader. This screen will unlock automatically as soon as you are approved — no refresh needed.
                    </p>
                  </>
                ) : approvalStatus === "rejected" ? (
                  <>
                    <div className="size-12 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
                      <Lock className="size-6" />
                    </div>
                    <h2 className="text-base font-bold text-slate-900">Access Request Declined</h2>
                    <p className="text-xs text-slate-500">
                      Your previous request was declined. Add a note below if you want to request again.
                    </p>
                    <div className="space-y-2 pt-1">
                      <Input
                        placeholder="Optional note for owner..."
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
                        Request Approval Again
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="size-12 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
                      <ShieldCheck className="size-6" />
                    </div>
                    <h2 className="text-base font-bold text-slate-900">Request Approval to Participate</h2>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Ask the chat leader to approve your access so you can view messages and reply.
                    </p>
                    <div className="space-y-2 pt-1">
                      <Input
                        placeholder="Optional note (e.g. I am the customer / stakeholder)..."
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
              {/* Messages Area */}
              <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 bg-slate-50/70">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 space-y-2 py-12">
                    <Sparkles className="size-8 text-rose-400 opacity-60" />
                    <p className="text-sm font-semibold text-slate-700">No messages yet</p>
                    <p className="text-xs text-slate-500 max-w-xs">
                      Type a message below and press Enter to start the conversation.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = currentUser
                      ? Number(m.sender_id) === Number(currentUser.id)
                      : Boolean(
                          effectiveSelfName &&
                            m.sender_id === 0 &&
                            m.sender_name.toLowerCase() === effectiveSelfName.toLowerCase(),
                        );

                    return (
                      <div
                        key={m.id}
                        className={`flex items-end gap-2.5 max-w-[85%] sm:max-w-[72%] ${
                          isMine ? "ml-auto flex-row-reverse" : "mr-auto"
                        }`}
                      >
                        <div
                          className={`size-8 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                            isMine
                              ? "bg-rose-600 text-white"
                              : "bg-white border border-slate-200 text-slate-700"
                          }`}
                        >
                          {getInitials(m.sender_name)}
                        </div>
                        <div className={`space-y-1 min-w-0 ${isMine ? "items-end text-right" : "items-start"}`}>
                          <div
                            className={`flex items-center gap-1.5 text-[11px] text-slate-500 px-1 ${
                              isMine ? "justify-end" : "justify-start"
                            }`}
                          >
                            <span className="font-semibold text-slate-700">
                              {isMine ? "You" : m.sender_name}
                            </span>
                            {m.sender_role && !isMine && (
                              <span className="capitalize text-slate-400">• {m.sender_role}</span>
                            )}
                            <span className="text-slate-400">
                              • {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          </div>
                          <div
                            className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-2xs inline-block text-left ${
                              isMine
                                ? "bg-rose-600 text-white rounded-br-sm"
                                : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words">{m.message}</p>
                            {m.attachment_url && (
                              <a
                                href={m.attachment_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`mt-1.5 inline-block text-xs underline ${
                                  isMine ? "text-rose-100" : "text-rose-600"
                                }`}
                              >
                                {m.attachment_name || "View attachment"}
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Composer */}
              <form onSubmit={handleSend} className="p-3 sm:p-4 border-t border-slate-200 bg-white space-y-2.5 shrink-0">
                {!currentUser && chat.access_mode === "anyone_with_link" && (
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                    <User className="size-4 text-slate-400 shrink-0" />
                    <Input
                      placeholder="Your name (e.g. Ram Yadav)..."
                      value={guestName}
                      onChange={(e) => handleGuestNameChange(e.target.value)}
                      className="h-7 border-0 bg-transparent shadow-none focus-visible:ring-0 px-0 text-xs font-medium text-slate-800 placeholder:text-slate-400"
                    />
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <Textarea
                    rows={1}
                    placeholder="Type a message and press Enter to send (Shift+Enter for new line)..."
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    className="min-h-11 max-h-32 resize-none text-sm rounded-xl border-slate-200 bg-slate-50/70 focus:bg-white py-2.5 px-3.5"
                  />
                  <Button
                    type="submit"
                    disabled={sending || !msgText.trim()}
                    className="h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white shrink-0 cursor-pointer"
                  >
                    {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      <AuthModalDialog
        open={signInOpen}
        onOpenChange={setSignInOpen}
        defaultTab="signin"
        institutionId={null}
        preventRedirect
        onSuccess={() => {
          void loadChat(true);
        }}
      />
    </div>
  );
}
