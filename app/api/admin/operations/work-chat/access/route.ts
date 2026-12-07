import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import {
  dispatchWorkChatAccessNotification,
  ensureChatAccessSetting,
  getAccessibleWorkById,
  getWorkAccessManagerIds,
  getWorkByShareToken,
  isWorkOwnerOrAdmin,
  listChatAccessRequests,
  requestOrJoinChatByTaskId,
  reviewChatAccessRequest,
  updateChatAccessSetting,
  type WorkChatAccessMode,
} from "@/lib/db/work-chat";
import { emitWorkChatEvent } from "@/lib/realtime/work-chat-bus";

export const dynamic = "force-dynamic";

const VALID_MODES = new Set<WorkChatAccessMode>(["assigned_only", "approval_required", "anyone_with_link"]);

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    const { searchParams } = new URL(req.url);
    const taskId = Number(searchParams.get("taskId"));
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Valid taskId is required" }, { status: 400 });
    }

    const task = await getAccessibleWorkById(user, taskId);
    if (!task) {
      return NextResponse.json({ error: "Chat not found or access denied" }, { status: 404 });
    }

    const setting = await ensureChatAccessSetting(taskId, user.id);
    const canManage = isWorkOwnerOrAdmin(user, task) || Number(task.created_by) === Number(user.id);
    const requests = canManage ? await listChatAccessRequests(taskId) : [];

    return NextResponse.json({
      success: true,
      can_manage: canManage,
      can_participate: Boolean(task.can_participate),
      approval_status: task.approval_status || "none",
      access_mode: setting.access_mode,
      share_token: canManage || setting.access_mode === "anyone_with_link" ? setting.share_token : null,
      requests,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load chat access settings" },
      { status: 400 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    const body = await req.json();
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    let taskId = Number(body?.taskId);

    if (token) {
      const byToken = await getWorkByShareToken(token);
      if (!byToken) {
        return NextResponse.json({ error: "Invalid or expired chat link" }, { status: 404 });
      }
      taskId = Number(byToken.task_id);
    }

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Valid taskId or share token is required" }, { status: 400 });
    }

    const setting = await ensureChatAccessSetting(taskId);
    if (setting.access_mode === "assigned_only" && !token) {
      return NextResponse.json(
        { error: "This chat is set to Assigned Only and does not accept open join requests" },
        { status: 403 },
      );
    }

    const { request } = await requestOrJoinChatByTaskId({
      taskId,
      user,
      via: token ? "link" : "request",
      note: typeof body?.note === "string" ? body.note.trim() : null,
    });

    const mgr = await getWorkAccessManagerIds(taskId);
    const audience = Array.from(new Set([...mgr.managerIds, user.id]));
    emitWorkChatEvent({
      type: "access_updated",
      taskId,
      institutionId: mgr.institutionId,
      participantIds: audience,
      payload: {
        action: "requested",
        userId: user.id,
        status: request.status,
        taskTitle: mgr.taskTitle,
      },
      emittedAt: new Date().toISOString(),
    });

    if (request.status === "pending" && mgr.managerIds.length > 0) {
      const recipients = mgr.managerIds.filter((id) => id !== user.id);
      const requesterName = user.full_name || user.email || `User #${user.id}`;
      await dispatchWorkChatAccessNotification({
        recipientIds: recipients,
        type: "work_chat.access_request",
        title: "New Chat Access Request",
        message: `${requesterName} requested approval to join "${mgr.taskTitle}" chat.`,
        taskId,
        createdBy: user.id,
        payload: { taskId, requesterId: user.id, requesterName },
      });
    }

    return NextResponse.json({
      success: true,
      taskId,
      status: request.status,
      access_mode: setting.access_mode,
      message:
        request.status === "approved"
          ? "Access granted! You can now participate in this chat."
          : "Access request submitted! Waiting for chat owner/leader approval.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to request chat access" },
      { status: 400 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    const body = await req.json();
    const taskId = Number(body?.taskId);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Valid taskId is required" }, { status: 400 });
    }

    const task = await getAccessibleWorkById(user, taskId);
    if (!task) {
      return NextResponse.json({ error: "Work task not found" }, { status: 404 });
    }

    const canManage = isWorkOwnerOrAdmin(user, task) || Number(task.created_by) === Number(user.id);
    if (!canManage) {
      return NextResponse.json({ error: "Only the chat leader or business admin can manage access" }, { status: 403 });
    }

    if (body?.action === "review_request") {
      const targetUserId = Number(body.userId);
      const status = body.status === "approved" ? "approved" : "rejected";
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        return NextResponse.json({ error: "Valid userId is required" }, { status: 400 });
      }
      const updatedReq = await reviewChatAccessRequest({
        taskId,
        targetUserId,
        status,
        reviewedBy: user.id,
      });
      const requests = await listChatAccessRequests(taskId);

      emitWorkChatEvent({
        type: "access_updated",
        taskId,
        institutionId: task.institution_id ?? null,
        participantIds: [targetUserId, user.id],
        payload: {
          action: "reviewed",
          targetUserId,
          status,
          taskTitle: task.title,
        },
        emittedAt: new Date().toISOString(),
      });

      await dispatchWorkChatAccessNotification({
        recipientIds: [targetUserId],
        type: "work_chat.access_reviewed",
        title: status === "approved" ? "Chat Access Approved" : "Chat Access Declined",
        message:
          status === "approved"
            ? `Your request to join "${task.title}" chat was approved. You can start chatting now!`
            : `Your request to join "${task.title}" chat was declined.`,
        taskId,
        createdBy: user.id,
        payload: { taskId, status, taskTitle: task.title },
      });

      return NextResponse.json({ success: true, request: updatedReq, requests });
    }

    const accessMode = body?.accessMode as WorkChatAccessMode | undefined;
    if (accessMode && !VALID_MODES.has(accessMode)) {
      return NextResponse.json({ error: "Invalid accessMode" }, { status: 400 });
    }

    const updatedSetting = await updateChatAccessSetting({
      taskId,
      accessMode,
      regenerateToken: Boolean(body?.regenerateToken),
      updatedBy: user.id,
    });

    return NextResponse.json({
      success: true,
      access_mode: updatedSetting.access_mode,
      share_token: updatedSetting.share_token,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update chat access settings" },
      { status: 400 },
    );
  }
}
