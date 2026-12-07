import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import {
  dispatchWorkChatAccessNotification,
  getAccessibleWorkById,
  getWorkAccessManagerIds,
  getWorkByShareToken,
  getWorkMessages,
  insertWorkChatMessage,
  requestOrJoinChatByTaskId,
} from "@/lib/db/work-chat";
import { emitWorkChatEvent } from "@/lib/realtime/work-chat-bus";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const chatInfo = await getWorkByShareToken(token);
    if (!chatInfo) {
      return NextResponse.json({ error: "Chat link not found or expired" }, { status: 404 });
    }

    const user = await getAuthenticatedUser(req).catch(() => null);

    // 1. Public link: anyone with link can view and participate immediately
    if (chatInfo.access_mode === "anyone_with_link") {
      if (user?.id) {
        await requestOrJoinChatByTaskId({
          taskId: chatInfo.task_id,
          user,
          via: "link",
        }).catch(() => {});
      }
      const messages = await getWorkMessages(chatInfo.task_id, { limit: 150 });
      return NextResponse.json({
        success: true,
        chat: chatInfo,
        can_participate: true,
        approval_status: "approved",
        requires_login: false,
        user: user ? { id: user.id, full_name: user.full_name, email: user.email } : null,
        messages,
      });
    }

    // 2. Approval Required or Assigned Only: check authenticated user status
    if (!user?.id) {
      return NextResponse.json({
        success: true,
        chat: chatInfo,
        can_participate: false,
        approval_status: "none",
        requires_login: true,
        user: null,
        messages: [],
      });
    }

    const accessible = await getAccessibleWorkById(user, chatInfo.task_id);
    const canParticipate = Boolean(accessible?.can_participate);
    const approvalStatus = accessible?.approval_status || "none";

    const messages = canParticipate ? await getWorkMessages(chatInfo.task_id, { limit: 150 }) : [];

    return NextResponse.json({
      success: true,
      chat: chatInfo,
      can_participate: canParticipate,
      approval_status: approvalStatus,
      requires_login: false,
      user: { id: user.id, full_name: user.full_name, email: user.email },
      messages,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load shared chat" },
      { status: 500 },
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const chatInfo = await getWorkByShareToken(token);
    if (!chatInfo) {
      return NextResponse.json({ error: "Chat link not found" }, { status: 404 });
    }

    const body = await req.json();
    const user = await getAuthenticatedUser(req).catch(() => null);

    // Handle access request action
    if (body?.action === "request_access") {
      if (!user?.id) {
        return NextResponse.json({ error: "Please log in first to request chat approval" }, { status: 401 });
      }
      if (chatInfo.access_mode === "assigned_only") {
        return NextResponse.json(
          { error: "This chat only allows assigned members" },
          { status: 403 },
        );
      }
      const { request } = await requestOrJoinChatByTaskId({
        taskId: chatInfo.task_id,
        user,
        via: "link",
        note: typeof body?.note === "string" ? body.note.trim() : null,
      });
      const mgr = await getWorkAccessManagerIds(chatInfo.task_id);
      emitWorkChatEvent({
        type: "access_updated",
        taskId: chatInfo.task_id,
        institutionId: mgr.institutionId,
        participantIds: Array.from(new Set([...mgr.managerIds, user.id])),
        payload: {
          action: "requested",
          userId: user.id,
          status: request.status,
          taskTitle: mgr.taskTitle,
        },
        emittedAt: new Date().toISOString(),
      });
      if (request.status === "pending" && mgr.managerIds.length > 0) {
        const requesterName = user.full_name || user.email || `User #${user.id}`;
        await dispatchWorkChatAccessNotification({
          recipientIds: mgr.managerIds.filter((id) => id !== user.id),
          type: "work_chat.access_request",
          title: "New Chat Access Request",
          message: `${requesterName} requested approval via share link to join "${mgr.taskTitle}".`,
          taskId: chatInfo.task_id,
          createdBy: user.id,
          payload: { taskId: chatInfo.task_id, requesterId: user.id, requesterName },
        });
      }
      return NextResponse.json({
        success: true,
        status: request.status,
        message:
          request.status === "approved"
            ? "You have been added to the chat"
            : "Approval request sent to the chat owner",
      });
    }

    // Handle posting a message
    const rawMessage = typeof body?.message === "string" ? body.message.trim() : "";
    if (!rawMessage) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    if (chatInfo.access_mode === "anyone_with_link") {
      const senderName = user?.full_name || String(body?.guestName || "").trim() || "Guest Visitor";
      const created = await insertWorkChatMessage({
        taskId: chatInfo.task_id,
        institutionId: chatInfo.institution_id ?? null,
        senderId: user?.id ? Number(user.id) : 0,
        senderName,
        senderRole: user?.id ? user.primary_role || "Member" : "Link Guest",
        message: rawMessage,
      });
      return NextResponse.json({ success: true, message: created });
    }

    if (!user?.id) {
      return NextResponse.json({ error: "Authentication required to participate" }, { status: 401 });
    }

    const accessible = await getAccessibleWorkById(user, chatInfo.task_id);
    if (!accessible?.can_participate) {
      return NextResponse.json(
        { error: "You need assignment or approval before posting in this chat" },
        { status: 403 },
      );
    }

    const created = await insertWorkChatMessage({
      taskId: chatInfo.task_id,
      institutionId: chatInfo.institution_id ?? null,
      senderId: user.id,
      senderName: user.full_name || user.email || `User #${user.id}`,
      senderRole: user.primary_role || user.role_codes?.[0] || "Participant",
      message: rawMessage,
    });

    return NextResponse.json({ success: true, message: created });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit" },
      { status: 400 },
    );
  }
}
