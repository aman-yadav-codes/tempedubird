import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isWorkChatAllowed } from "@/lib/auth/work-chat-access";
import { publishRealtimeNotification } from "@/lib/notifications/socket-publisher";
import { emitWorkChatEvent } from "@/lib/realtime/work-chat-bus";
import {
  canUserAddSubTask,
  deleteWorkChatMessage,
  editWorkChatMessage,
  ensureChatAccessSetting,
  ensureWorkChatTables,
  extractWorkParticipantIds,
  getAccessibleWorkById,
  getUnreadChatCountForUser,
  getWorkMessages,
  getWorkMessagesPage,
  getWorkTeamMembers,
  insertWorkChatMessage,
  isWorkOwnerOrAdmin,
  listWorkThreadsForUser,
  markWorkMessagesRead,
  normalizeWorkSubTasks,
  resolveUserWorkChatRole,
} from "@/lib/db/work-chat";

export const dynamic = "force-dynamic";

async function resolveNotifyRecipients(
  institutionId: number | null,
  participantIds: number[],
  senderId: number,
): Promise<number[]> {
  const recipients = new Set<number>(participantIds);
  if (institutionId && institutionId > 0) {
    try {
      const adminRes = await db.query<{ user_id: number }>(
        `SELECT DISTINCT im.user_id
         FROM institution_memberships im
         JOIN roles r ON r.id = im.role_id
         WHERE im.institution_id = $1
           AND im.is_active = TRUE
           AND COALESCE(im.is_deleted, FALSE) = FALSE
           AND r.code IN ('institution_admin', 'business_owner', 'head_of_operations')`,
        [institutionId],
      );
      for (const r of adminRes.rows) {
        if (Number(r.user_id) > 0) recipients.add(Number(r.user_id));
      }
    } catch {
      // Ignore optional lookup errors
    }
  }
  recipients.delete(senderId);
  return Array.from(recipients);
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isWorkChatAllowed(user)) {
      return NextResponse.json(
        { error: "Work Chat is only available in Business Mode" },
        { status: 403 },
      );
    }
    const { searchParams } = new URL(req.url);
    const taskIdParam = searchParams.get("taskId");
    const summaryMode = searchParams.get("summary");

    if (summaryMode === "unread") {
      const totalUnread = await getUnreadChatCountForUser(user);
      return NextResponse.json({
        success: true,
        totalUnread,
      });
    }

    if (taskIdParam && /^\d+$/.test(taskIdParam)) {
      const taskId = Number(taskIdParam);
      const task = await getAccessibleWorkById(user, taskId);
      if (!task) {
        return NextResponse.json({ error: "Work task not found or access denied" }, { status: 404 });
      }
      const canParticipate = Boolean(task.can_participate);
      const accessSetting = await ensureChatAccessSetting(taskId, Number(user.id));

      if (!canParticipate) {
        const userEmailLower = String(user.email || "").trim().toLowerCase();
        const invRes = await db
          .query<{ invite_token: string; chat_role: string; message: string | null }>(
            `SELECT invite_token, chat_role, message FROM work_chat_invites
             WHERE task_id = $1
               AND (user_id = $2 OR ($3 <> '' AND LOWER(TRIM(email)) = $3))
               AND status = 'invited'
             LIMIT 1`,
            [taskId, user.id, userEmailLower],
          )
          .catch(() => ({ rows: [] as Array<{ invite_token: string; chat_role: string; message: string | null }> }));
        const pendingInvite = invRes.rows[0] || null;
        return NextResponse.json({
          success: true,
          task: {
            id: task.id,
            title: task.title,
            status: task.status,
            urgency: task.urgency,
            institution_id: task.institution_id,
            client_name: task.client_name,
            assigned_employee_name: task.assigned_employee_name,
            project_leader_name: task.project_leader_name,
            sub_tasks: [],
            team_members: [],
            can_add_subtask: false,
            can_manage_all_deliverables: false,
            can_delete_work_subtasks: false,
            can_manage_chat_access: false,
            can_participate: false,
            can_send_message: false,
            chat_role: pendingInvite?.chat_role || null,
            pending_invite_token: pendingInvite?.invite_token || null,
            pending_invite_message: pendingInvite?.message || null,
            access_mode: task.access_mode || accessSetting.access_mode,
            approval_status: pendingInvite ? "invited" : (task.approval_status || "none"),
            share_token: null,
            pending_requests_count: 0,
            source_type: task.source_type || null,
            source_id: task.source_id || null,
            source_details: task.source_details || null,
          },
          messages: [],
        });
      }

      const afterIdParam = searchParams.get("afterId");
      const afterId = afterIdParam && /^\d+$/.test(afterIdParam) ? Number(afterIdParam) : undefined;
      const beforeIdParam = searchParams.get("beforeId");
      const beforeId = beforeIdParam && /^\d+$/.test(beforeIdParam) ? Number(beforeIdParam) : undefined;
      const limit = Number(searchParams.get("limit")) || 30;
      const [{ messages, hasMore }, teamMembers] = await Promise.all([
        getWorkMessagesPage(taskId, { afterId, beforeId, limit }),
        getWorkTeamMembers(task),
      ]);

      const markRead = searchParams.get("markRead") !== "false";
      if (markRead && !beforeId && messages.length > 0) {
        const lastId = messages[messages.length - 1].id;
        await markWorkMessagesRead(taskId, user.id, lastId);
      }

      const canManageAccess =
        isWorkOwnerOrAdmin(user, task) || Number(task.created_by) === Number(user.id);
      const chatRole = await resolveUserWorkChatRole(user, task);
      const isEditorRole = chatRole === "editor";

      return NextResponse.json({
        success: true,
        task: {
          id: task.id,
          title: task.title,
          status: task.status,
          urgency: task.urgency,
          institution_id: task.institution_id,
          client_name: task.client_name,
          assigned_employee_name: task.assigned_employee_name,
          project_leader_name: task.project_leader_name,
          cost: parseFloat(String(task.cost ?? task.price ?? 0)) || 0,
          price: parseFloat(String(task.price ?? task.cost ?? 0)) || 0,
          currency: task.currency || "INR",
          sub_tasks: normalizeWorkSubTasks(task.sub_tasks, task.created_at),
          team_members: teamMembers,
          chat_role: chatRole,
          can_send_message: chatRole !== "viewer",
          can_add_subtask: isEditorRole && (Boolean(task.can_participate) || canUserAddSubTask(user)),
          can_edit_subtasks: isEditorRole,
          can_manage_all_deliverables: isEditorRole && isWorkOwnerOrAdmin(user, task),
          can_delete_work_subtasks:
            isEditorRole && (isWorkOwnerOrAdmin(user, task) || Number(task.created_by) === Number(user.id)),
          can_manage_chat_access: canManageAccess,
          can_participate: true,
          access_mode: task.access_mode || accessSetting.access_mode,
          approval_status: task.approval_status || "assigned",
          share_token: canManageAccess ? accessSetting.share_token : null,
          pending_requests_count: Number(task.pending_requests_count || 0),
          source_type: task.source_type || null,
          source_id: task.source_id || null,
          source_details: task.source_details || null,
        },
        messages,
        hasMore,
      });
    }

    const search = searchParams.get("search") || "";
    const onlyUnread = searchParams.get("onlyUnread") === "true";
    const limit = Number(searchParams.get("limit")) || 30;
    const offsetParam = searchParams.get("offset");
    const offset = offsetParam && /^\d+$/.test(offsetParam) ? Number(offsetParam) : 0;
    const { threads, totalUnread, hasMore } = await listWorkThreadsForUser(user, { search, onlyUnread, limit, offset });

    return NextResponse.json({
      success: true,
      threads,
      totalUnread,
      hasMore,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load work chat";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isWorkChatAllowed(user)) {
      return NextResponse.json(
        { error: "Work Chat is only available in Business Mode" },
        { status: 403 },
      );
    }
    const body = await req.json();
    const taskId = Number(body?.taskId);
    const rawMessage = typeof body?.message === "string" ? body.message.trim() : "";
    const attachmentUrl = typeof body?.attachmentUrl === "string" ? body.attachmentUrl.trim() : "";
    const attachmentName = typeof body?.attachmentName === "string" ? body.attachmentName.trim() : "";
    const attachmentType = typeof body?.attachmentType === "string" ? body.attachmentType.trim() : "";
    const subTaskId = typeof body?.subTaskId === "string" ? body.subTaskId.trim() : "";
    const rawSubTaskTitle = typeof body?.subTaskTitle === "string" ? body.subTaskTitle.trim() : "";
    const rawReplyToId = Number(body?.replyToMessageId);
    const replyToMessageId = Number.isInteger(rawReplyToId) && rawReplyToId > 0 ? rawReplyToId : null;
    const mentionedUserIds = Array.isArray(body?.mentionedUserIds)
      ? body.mentionedUserIds
          .map((v: unknown) => Number(v))
          .filter((n: number) => Number.isInteger(n) && n > 0)
      : [];

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Valid work taskId is required" }, { status: 400 });
    }
    if (!rawMessage && !attachmentUrl) {
      return NextResponse.json({ error: "Message or attachment is required" }, { status: 400 });
    }

    const task = await getAccessibleWorkById(user, taskId);
    if (!task) {
      return NextResponse.json({ error: "Work task not found or access denied" }, { status: 404 });
    }
    if (!task.can_participate) {
      return NextResponse.json(
        { error: "You must be assigned or approved by the chat owner to participate in this chat" },
        { status: 403 },
      );
    }
    const postChatRole = await resolveUserWorkChatRole(user, task);
    if (postChatRole === "viewer") {
      return NextResponse.json(
        { error: "Viewer access is read-only. You cannot send messages." },
        { status: 403 },
      );
    }

    let resolvedReplyToId: number | null = null;
    let resolvedReplyToSender: string | null = null;
    let resolvedReplyToMessage: string | null = null;

    if (replyToMessageId) {
      await ensureWorkChatTables();
      const parentRes = await db.query<{
        id: number;
        sender_name: string;
        message: string;
        attachment_name: string | null;
      }>(
        `SELECT id, sender_name, message, attachment_name
         FROM work_chat_messages
         WHERE id = $1 AND task_id = $2
         LIMIT 1`,
        [replyToMessageId, taskId],
      );
      const parent = parentRes.rows[0];
      if (parent) {
        resolvedReplyToId = parent.id;
        resolvedReplyToSender = parent.sender_name || "Team Member";
        const previewSource =
          parent.message?.trim() ||
          (parent.attachment_name ? `[Attachment] ${parent.attachment_name}` : "Message");
        resolvedReplyToMessage =
          previewSource.length > 240 ? `${previewSource.slice(0, 237)}...` : previewSource;
      }
    }

    const normalizedSubTasks = normalizeWorkSubTasks(task.sub_tasks);
    const matchedSubTask = subTaskId ? normalizedSubTasks.find((st) => st.id === subTaskId) : undefined;
    const resolvedSubTaskTitle = matchedSubTask?.title || rawSubTaskTitle || "";

    const senderName =
      user.full_name?.trim() ||
      user.email?.split("@")[0] ||
      `User #${user.id}`;
    const senderRole =
      (user as { primary_role?: string | null })?.primary_role?.replace(/_/g, " ") ||
      user.role_codes?.[0]?.replace(/_/g, " ") ||
      "Team Member";

    const created = await insertWorkChatMessage({
      taskId,
      institutionId: task.institution_id ?? null,
      senderId: user.id,
      senderName,
      senderRole,
      senderAvatar: (user as { avatar_url?: string | null })?.avatar_url || null,
      message: rawMessage,
      attachmentUrl: attachmentUrl || null,
      attachmentName: attachmentName || null,
      attachmentType: attachmentType || null,
      subTaskId: subTaskId || null,
      subTaskTitle: resolvedSubTaskTitle || null,
      replyToMessageId: resolvedReplyToId,
      replyToSenderName: resolvedReplyToSender,
      replyToMessage: resolvedReplyToMessage,
    });

    await markWorkMessagesRead(taskId, user.id, created.id);

    const directParticipants = extractWorkParticipantIds(task);
    if (mentionedUserIds.length > 0) {
      const teamMembers = await getWorkTeamMembers(task);
      const validTeamIds = new Set(teamMembers.map((m) => m.id));
      for (const uid of mentionedUserIds) {
        if (validTeamIds.has(uid) && !directParticipants.includes(uid)) {
          directParticipants.push(uid);
        }
      }
    }
    const notifyRecipients = await resolveNotifyRecipients(
      task.institution_id ?? null,
      directParticipants,
      user.id,
    );
    const allAudience = Array.from(new Set([...directParticipants, ...notifyRecipients, user.id]));

    emitWorkChatEvent({
      type: "message",
      taskId,
      institutionId: task.institution_id ?? null,
      participantIds: allAudience,
      payload: {
        message: created,
        taskTitle: task.title,
        taskStatus: task.status,
      },
      emittedAt: new Date().toISOString(),
    });

    if (notifyRecipients.length > 0) {
      void publishRealtimeNotification({
        recipientIds: notifyRecipients,
        notification: {
          id: `work-chat-${created.id}`,
          type: "work_chat.message",
          title: `Work Chat: ${task.title}`,
          message: `${senderName}: ${rawMessage || `[Attachment] ${attachmentName || "File"}`}`,
          priority: "normal",
        },
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      data: created,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send work message";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isWorkChatAllowed(user)) {
      return NextResponse.json(
        { error: "Work Chat is only available in Business Mode" },
        { status: 403 },
      );
    }
    const body = await req.json();
    const taskId = Number(body?.taskId);
    const upToId = body?.lastReadMessageId ? Number(body.lastReadMessageId) : undefined;

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Valid work taskId is required" }, { status: 400 });
    }

    const task = await getAccessibleWorkById(user, taskId);
    if (!task) {
      return NextResponse.json({ error: "Work task not found or access denied" }, { status: 404 });
    }
    if (!task.can_participate) {
      return NextResponse.json(
        { error: "You must be assigned or approved by the chat owner to participate in this chat" },
        { status: 403 },
      );
    }

    const lastReadId = await markWorkMessagesRead(taskId, user.id, upToId);
    emitWorkChatEvent({
      type: "read",
      taskId,
      institutionId: task.institution_id ?? null,
      participantIds: [user.id],
      payload: { userId: user.id, lastReadId },
      emittedAt: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, lastReadId });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update read status";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isWorkChatAllowed(user)) {
      return NextResponse.json(
        { error: "Work Chat is only available in Business Mode" },
        { status: 403 },
      );
    }
    const body = await req.json();
    const taskId = Number(body?.taskId);
    const messageId = Number(body?.messageId);
    const rawMessage = typeof body?.message === "string" ? body.message : "";

    if (!Number.isInteger(taskId) || taskId <= 0 || !Number.isInteger(messageId) || messageId <= 0) {
      return NextResponse.json({ error: "Valid taskId and messageId are required" }, { status: 400 });
    }

    const task = await getAccessibleWorkById(user, taskId);
    if (!task) {
      return NextResponse.json({ error: "Work task not found or access denied" }, { status: 404 });
    }
    if (!task.can_participate) {
      return NextResponse.json(
        { error: "You must be assigned or approved by the chat owner to participate in this chat" },
        { status: 403 },
      );
    }

    if ((await resolveUserWorkChatRole(user, task)) === "viewer") {
      return NextResponse.json(
        { error: "Viewer access is read-only." },
        { status: 403 },
      );
    }

    const res = await editWorkChatMessage({
      taskId,
      messageId,
      userId: user.id,
      message: rawMessage,
    });
    if ("error" in res) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    const directParticipants = extractWorkParticipantIds(task);
    const notifyRecipients = await resolveNotifyRecipients(
      task.institution_id ?? null,
      directParticipants,
      user.id,
    );
    const allAudience = Array.from(new Set([...directParticipants, ...notifyRecipients, user.id]));

    emitWorkChatEvent({
      type: "message_edited",
      taskId,
      institutionId: task.institution_id ?? null,
      participantIds: allAudience,
      payload: {
        message: res.message,
      },
      emittedAt: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, data: res.message });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to edit message";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isWorkChatAllowed(user)) {
      return NextResponse.json(
        { error: "Work Chat is only available in Business Mode" },
        { status: 403 },
      );
    }
    const { searchParams } = new URL(req.url);
    const taskId = Number(searchParams.get("taskId"));
    const messageId = Number(searchParams.get("messageId"));

    if (!Number.isInteger(taskId) || taskId <= 0 || !Number.isInteger(messageId) || messageId <= 0) {
      return NextResponse.json({ error: "Valid taskId and messageId are required" }, { status: 400 });
    }

    const task = await getAccessibleWorkById(user, taskId);
    if (!task) {
      return NextResponse.json({ error: "Work task not found or access denied" }, { status: 404 });
    }
    if (!task.can_participate) {
      return NextResponse.json(
        { error: "You must be assigned or approved by the chat owner to participate in this chat" },
        { status: 403 },
      );
    }

    if ((await resolveUserWorkChatRole(user, task)) === "viewer") {
      return NextResponse.json(
        { error: "Viewer access is read-only." },
        { status: 403 },
      );
    }
    const res = await deleteWorkChatMessage({
      taskId,
      messageId,
      userId: user.id,
    });
    if ("error" in res) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    const directParticipants = extractWorkParticipantIds(task);
    const notifyRecipients = await resolveNotifyRecipients(
      task.institution_id ?? null,
      directParticipants,
      user.id,
    );
    const allAudience = Array.from(new Set([...directParticipants, ...notifyRecipients, user.id]));

    emitWorkChatEvent({
      type: "message_deleted",
      taskId,
      institutionId: task.institution_id ?? null,
      participantIds: allAudience,
      payload: {
        deletedMessageId: res.deletedMessageId,
        latestMessage: res.latestMessage,
      },
      emittedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      deletedMessageId: res.deletedMessageId,
      latestMessage: res.latestMessage,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete message";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
