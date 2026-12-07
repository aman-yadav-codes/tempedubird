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
  MessageSquare,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useAuthStore } from "@/store";
import { AuthModalDialog } from "@/components/auth/auth-modal-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface SharedChatMessage {
  id: number;
  sender_id: number;
  sender_name: string;
  sender_role: string;
  message: string;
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

export default function SharedWorkChatPage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token || "");
  const accessToken = useAuthStore((s) => s.accessToken);

  const [loading, setLoading] = useState(true);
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
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadChat = useCallback(async () => {
    if (!token) return;
    try {
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(`/api/public/work-chat/${token}`, {
        headers,
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Chat link unavailable");
      const nextCanParticipate = Boolean(json.can_participate);
      if (prevCanParticipateRef.current === false && nextCanParticipate) {
        toast.success("Your chat access was approved! You can start chatting now.");
      }
      prevCanParticipateRef.current = nextCanParticipate;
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
    }
  }, [accessToken, token]);

  useEffect(() => {
    void loadChat();
    const intervalMs = canParticipate ? 6000 : 3000;
    const id = window.setInterval(() => void loadChat(), intervalMs);
    return () => window.clearInterval(id);
  }, [canParticipate, loadChat]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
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

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim()) return;
    if (chat?.access_mode === "anyone_with_link" && !currentUser && !guestName.trim()) {
      toast.error("Please enter your name before posting");
      return;
    }
    setSending(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(`/api/public/work-chat/${token}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: msgText.trim(),
          guestName: guestName.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send message");
      setMsgText("");
      await loadChat();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-5 animate-spin text-rose-600" />
        <span>Loading shared chat...</span>
      </div>
    );
  }

  if (!chat) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="max-w-md w-full text-center p-6 space-y-3">
          <Lock className="size-10 mx-auto text-muted-foreground opacity-50" />
          <h1 className="text-lg font-bold">Chat Link Not Found</h1>
          <p className="text-xs text-muted-foreground">
            This shareable chat link is invalid or has been revoked by the owner.
          </p>
          <Button asChild variant="outline">
            <Link href="/">Go Home</Link>
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/20 py-6 px-4">
      <div className="max-w-3xl mx-auto space-y-4">
        <Card className="overflow-hidden">
          <CardHeader className="border-b bg-card flex flex-row items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <MessageSquare className="size-5 text-rose-600 shrink-0" />
                <CardTitle className="text-lg truncate">{chat.title}</CardTitle>
                <Badge variant="outline" className="text-[11px] gap-1">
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
                      <Lock className="size-3" />
                      Assigned Only
                    </>
                  )}
                </Badge>
              </div>
              <CardDescription className="text-xs mt-1">
                {chat.project_leader_name ? `Leader: ${chat.project_leader_name}` : "Shared Work Conversation"}
                {chat.client_name ? ` • ${chat.client_name}` : ""}
              </CardDescription>
            </div>
            {currentUser && (
              <Badge variant="secondary" className="text-xs">
                <CheckCircle2 className="size-3 mr-1 text-emerald-600" />
                {currentUser.full_name}
              </Badge>
            )}
          </CardHeader>

          {!canParticipate ? (
            <CardContent className="py-12 text-center space-y-4 max-w-md mx-auto">
              {requiresLogin ? (
                <>
                  <Lock className="size-10 mx-auto text-amber-600" />
                  <h2 className="text-base font-bold">Sign in Required to Request Access</h2>
                  <p className="text-xs text-muted-foreground">
                    This conversation requires participant approval or assignment. Please sign in to view your access or request approval.
                  </p>
                  <Button
                    type="button"
                    onClick={() => setSignInOpen(true)}
                    className="bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                  >
                    Sign In to Continue
                  </Button>
                </>
              ) : chat.access_mode === "assigned_only" ? (
                <>
                  <Lock className="size-10 mx-auto text-muted-foreground" />
                  <h2 className="text-base font-bold">Assigned Members Only</h2>
                  <p className="text-xs text-muted-foreground">
                    Only assigned team members or approved participants can access this chat.
                  </p>
                </>
              ) : approvalStatus === "pending" ? (
                <>
                  <Clock className="size-10 mx-auto text-amber-600" />
                  <h2 className="text-base font-bold">Approval Request Pending</h2>
                  <p className="text-xs text-muted-foreground">
                    Your request to participate in this chat has been sent. You will be able to view and send messages once approved by the owner or leader.
                  </p>
                </>
              ) : approvalStatus === "rejected" ? (
                <>
                  <Lock className="size-10 mx-auto text-red-600" />
                  <h2 className="text-base font-bold">Access Request Declined</h2>
                  <p className="text-xs text-muted-foreground">
                    Your previous request was declined. You can contact the chat owner or submit another note below.
                  </p>
                  <div className="space-y-2 pt-2">
                    <Input
                      placeholder="Optional note for owner..."
                      value={requestNote}
                      onChange={(e) => setRequestNote(e.target.value)}
                    />
                    <Button
                      className="bg-rose-600 hover:bg-rose-700 text-white"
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
                  <ShieldCheck className="size-10 mx-auto text-rose-600" />
                  <h2 className="text-base font-bold">Request Approval to Participate</h2>
                  <p className="text-xs text-muted-foreground">
                    This chat requires approval from the work leader before you can view messages or reply.
                  </p>
                  <div className="space-y-2 pt-2">
                    <Input
                      placeholder="Optional note (e.g., I am a customer / reviewer)..."
                      value={requestNote}
                      onChange={(e) => setRequestNote(e.target.value)}
                    />
                    <Button
                      className="bg-rose-600 hover:bg-rose-700 text-white w-full"
                      disabled={requesting}
                      onClick={() => void handleRequestAccess()}
                    >
                      {requesting && <Loader2 className="size-4 mr-1.5 animate-spin" />}
                      Request Approval to Join Chat
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          ) : (
            <>
              <CardContent className="h-[460px] overflow-y-auto p-4 space-y-3 bg-muted/10">
                {messages.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                    No messages yet. Start the conversation below!
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = currentUser && Number(m.sender_id) === Number(currentUser.id);
                    return (
                      <div key={m.id} className={`flex flex-col max-w-[80%] ${isMine ? "ml-auto items-end" : "mr-auto items-start"}`}>
                        <span className="text-[10px] text-muted-foreground px-1 mb-0.5">
                          <strong className="text-foreground">{isMine ? "You" : m.sender_name}</strong> · {m.sender_role} ·{" "}
                          {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                        <div
                          className={`rounded-2xl px-3.5 py-2 text-xs shadow-2xs ${
                            isMine
                              ? "bg-rose-600 text-white rounded-br-sm"
                              : "bg-card border text-foreground rounded-bl-sm"
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{m.message}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </CardContent>

              <form onSubmit={handleSend} className="p-3 border-t bg-card space-y-2">
                {!currentUser && chat.access_mode === "anyone_with_link" && (
                  <Input
                    placeholder="Enter your name to participate as a guest..."
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="h-8 text-xs"
                  />
                )}
                <div className="flex items-end gap-2">
                  <Textarea
                    rows={2}
                    placeholder="Type a message..."
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    className="min-h-10 resize-none text-xs"
                  />
                  <Button type="submit" disabled={sending || !msgText.trim()} className="bg-rose-600 hover:bg-rose-700 text-white shrink-0">
                    {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  </Button>
                </div>
              </form>
            </>
          )}
        </Card>
      </div>

      <AuthModalDialog
        open={signInOpen}
        onOpenChange={setSignInOpen}
        defaultTab="signin"
        institutionId={null}
        preventRedirect
        onSuccess={() => {
          void loadChat();
        }}
      />
    </div>
  );
}
