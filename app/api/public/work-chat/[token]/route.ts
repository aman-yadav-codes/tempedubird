import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import {
  acceptWorkChatInvite,
  addWorkSubTaskDeliverable,
  addWorkSubTaskDeliverablesBatch,
  addWorkSubTaskUpdate,
  appendWorkSubTask,
  commentWorkSubTaskDeliverable,
  deleteWorkSubTask,
  deleteWorkSubTaskDeliverable,
  dispatchWorkChatAccessNotification,
  extractWorkParticipantIds,
  formatHumanWorkStatus,
  getAccessibleWorkById,
  getWorkAccessManagerIds,
  getWorkByShareToken,
  getWorkChatInviteByToken,
  getWorkMessages,
  getWorkMessagesPage,
  getWorkTeamMembers,
  insertWorkChatMessage,
  normalizeWorkSubTasks,
  postActivityToWorkChat,
  postBulkOrSingleDeliverables,
  postDeliverableToWorkChat,
  requestOrJoinChatByTaskId,
  resolveUserWorkChatRole,
  updateWorkSubTaskDeliverableStatus,
  type WorkTaskDetail,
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
    const { searchParams } = new URL(req.url);
    const inviteToken = searchParams.get("invite")?.trim() || "";
    const beforeIdParam = searchParams.get("beforeId");
    const beforeId = beforeIdParam && /^\d+$/.test(beforeIdParam) ? Number(beforeIdParam) : undefined;
    const afterIdParam = searchParams.get("afterId");
    const afterId = afterIdParam && /^\d+$/.test(afterIdParam) ? Number(afterIdParam) : undefined;
    const msgLimit = Number(searchParams.get("limit")) || 30;
    const invite = inviteToken ? await getWorkChatInviteByToken(inviteToken, chatInfo.task_id) : null;

    const toPublicTaskDetail = (info: NonNullable<typeof chatInfo>): WorkTaskDetail => ({
      id: info.task_id,
      title: info.title,
      status: info.status,
      urgency: info.urgency,
      institution_id: info.institution_id,
      client_id: info.client_id,
      client_name: info.client_name,
      created_by: info.created_by,
      created_at: info.created_at,
      cost: info.cost,
      price: info.price,
      currency: info.currency,
      assigned_employee_id: info.assigned_employee_id,
      assigned_employee_name: info.assigned_employee_name,
      project_leader_id: info.project_leader_id,
      project_leader_name: info.project_leader_name,
      assigned_employees: info.assigned_employees,
      sub_tasks: info.sub_tasks,
      assigned_clients: info.assigned_clients,
      access_mode: info.access_mode,
      share_token: info.share_token,
    });

    if (invite) {
      if (invite.status === "invited") {
        return NextResponse.json({
          success: true,
          chat: chatInfo,
          can_participate: false,
          approval_status: "invited",
          chat_role: invite.chat_role,
          pending_invite: {
            email: invite.email,
            chat_role: invite.chat_role,
            message: invite.message,
          },
          requires_login: false,
          user: user ? { id: user.id, full_name: user.full_name, email: user.email } : null,
          messages: [],
          sub_tasks: [],
          team_members: [],
        });
      }

      if (invite.status === "accepted") {
        const taskObj = toPublicTaskDetail(chatInfo);
        const [{ messages, hasMore: hasMoreMessages }, teamMembers] = await Promise.all([
          getWorkMessagesPage(chatInfo.task_id, { beforeId, afterId, limit: msgLimit }),
          getWorkTeamMembers(taskObj),
        ]);
        return NextResponse.json({
          success: true,
          chat: chatInfo,
          can_participate: true,
          approval_status: "approved",
          chat_role: invite.chat_role,
          invite_email: invite.email,
          requires_login: false,
          user: user ? { id: user.id, full_name: user.full_name, email: user.email } : null,
          messages,
          hasMoreMessages,
          sub_tasks: normalizeWorkSubTasks(chatInfo.sub_tasks, chatInfo.created_at),
          team_members: teamMembers,
        });
      }
    }

    // 1. Public link: anyone with link can view and participate immediately
    if (chatInfo.access_mode === "anyone_with_link") {
      if (user?.id) {
        await requestOrJoinChatByTaskId({
          taskId: chatInfo.task_id,
          user,
          via: "link",
        }).catch(() => {});
      }
      const taskObj = toPublicTaskDetail(chatInfo);
      const [{ messages, hasMore: hasMoreMessages }, teamMembers] = await Promise.all([
        getWorkMessagesPage(chatInfo.task_id, { beforeId, afterId, limit: msgLimit }),
        getWorkTeamMembers(taskObj),
      ]);
      return NextResponse.json({
        success: true,
        chat: chatInfo,
        can_participate: true,
        approval_status: "approved",
        chat_role: "editor",
        requires_login: false,
        user: user ? { id: user.id, full_name: user.full_name, email: user.email } : null,
        messages,
        hasMoreMessages,
        sub_tasks: normalizeWorkSubTasks(chatInfo.sub_tasks, chatInfo.created_at),
        team_members: teamMembers,
      });
    }

    // 2. Approval Required or Assigned Only: check authenticated user status
    if (!user?.id) {
      return NextResponse.json({
        success: true,
        chat: chatInfo,
        can_participate: false,
        approval_status: "none",
        chat_role: null,
        requires_login: true,
        user: null,
        messages: [],
        hasMoreMessages: false,
        sub_tasks: [],
        team_members: [],
      });
    }

    const accessible = await getAccessibleWorkById(user, chatInfo.task_id);
    const canParticipate = Boolean(accessible?.can_participate);
    const approvalStatus = accessible?.approval_status || "none";
    const chatRole = accessible && canParticipate ? await resolveUserWorkChatRole(user, accessible) : null;

    const [msgPage, teamMembers] = canParticipate
      ? await Promise.all([
          getWorkMessagesPage(chatInfo.task_id, { beforeId, afterId, limit: msgLimit }),
          getWorkTeamMembers(accessible!),
        ])
      : [{ messages: [], hasMore: false }, []];

    return NextResponse.json({
      success: true,
      chat: chatInfo,
      can_participate: canParticipate,
      approval_status: approvalStatus,
      chat_role: chatRole,
      requires_login: false,
      user: { id: user.id, full_name: user.full_name, email: user.email },
      messages: msgPage.messages,
      hasMoreMessages: msgPage.hasMore,
      sub_tasks: canParticipate ? normalizeWorkSubTasks(chatInfo.sub_tasks, chatInfo.created_at) : [],
      team_members: teamMembers,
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
    const inviteToken = typeof body?.inviteToken === "string" ? body.inviteToken.trim() : "";

    if (body?.action === "accept_invite") {
      if (!inviteToken) {
        return NextResponse.json({ error: "Invitation token is required" }, { status: 400 });
      }
      const accepted = await acceptWorkChatInvite({
        inviteToken,
        taskId: chatInfo.task_id,
        user,
      });
      if (!accepted) {
        return NextResponse.json({ error: "Invitation not found or revoked" }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        chat_role: accepted.chat_role,
        message: `Invitation accepted (${accepted.chat_role})`,
      });
    }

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

    // Resolve role & participation for public / invited / authenticated task actions and messaging
    const activeInvite = inviteToken ? await getWorkChatInviteByToken(inviteToken, chatInfo.task_id) : null;
    const accessible = user?.id ? await getAccessibleWorkById(user, chatInfo.task_id) : null;
    const canParticipate = Boolean(
      (activeInvite && activeInvite.status === "accepted") ||
      chatInfo.access_mode === "anyone_with_link" ||
      accessible?.can_participate,
    );
    const effectiveRole = activeInvite && activeInvite.status === "accepted"
      ? activeInvite.chat_role
      : accessible && accessible.can_participate && user
        ? await resolveUserWorkChatRole(user, accessible)
        : chatInfo.access_mode === "anyone_with_link"
          ? "editor"
          : "viewer";

    if (body?.action === "add_subtask" || body?.action === "subtask_mutation") {
      if (!canParticipate) {
        return NextResponse.json({ error: "Access denied" }, { status: 403 });
      }
      if (effectiveRole === "viewer") {
        return NextResponse.json({ error: "Viewer access is read-only" }, { status: 403 });
      }
      const subAction = String(body?.subAction || body?.mutationAction || "");
      if (effectiveRole === "commenter" && !(body?.action === "subtask_mutation" && subAction === "comment_deliverable")) {
        return NextResponse.json(
          { error: "Commenters can only comment or message; tasks and deliverables cannot be modified." },
          { status: 403 },
        );
      }

      const taskObj: WorkTaskDetail = {
        id: chatInfo.task_id,
        title: chatInfo.title,
        status: chatInfo.status,
        urgency: chatInfo.urgency,
        institution_id: chatInfo.institution_id,
        client_id: chatInfo.client_id,
        client_name: chatInfo.client_name,
        created_by: chatInfo.created_by,
        created_at: chatInfo.created_at,
        cost: chatInfo.cost,
        price: chatInfo.price,
        currency: chatInfo.currency,
        assigned_employee_id: chatInfo.assigned_employee_id,
        assigned_employee_name: chatInfo.assigned_employee_name,
        project_leader_id: chatInfo.project_leader_id,
        project_leader_name: chatInfo.project_leader_name,
        assigned_employees: chatInfo.assigned_employees,
        sub_tasks: chatInfo.sub_tasks,
        assigned_clients: chatInfo.assigned_clients,
        access_mode: chatInfo.access_mode,
        share_token: chatInfo.share_token,
      };
      const actorId = user?.id ? Number(user.id) : 0;
      const actorName =
        user?.full_name ||
        String(body?.guestName || "").trim() ||
        activeInvite?.email?.split("@")[0] ||
        "Participant";
      const actorRole = effectiveRole === "commenter" ? "Commenter" : "Editor";
      const participants = Array.from(new Set([...extractWorkParticipantIds(taskObj), ...(actorId > 0 ? [actorId] : [])]));

      if (body?.action === "add_subtask") {
        const subTitle = typeof body?.title === "string" ? body.title.trim() : "";
        if (!subTitle) return NextResponse.json({ error: "Task title is required" }, { status: 400 });
        const { newSubTask, subTasks } = await appendWorkSubTask({
          taskId: chatInfo.task_id,
          title: subTitle,
          urgency: typeof body?.urgency === "string" ? body.urgency : "medium",
          deadlineDate: typeof body?.deadlineDate === "string" ? body.deadlineDate : null,
          notes: typeof body?.notes === "string" ? body.notes : null,
          createdById: actorId > 0 ? actorId : null,
        });
        const chatMessage = await postActivityToWorkChat({
          task: taskObj,
          subTaskId: newSubTask.id,
          subTaskTitle: newSubTask.title,
          message: `Created task: ${newSubTask.title}`,
          senderId: actorId,
          senderName: actorName,
          senderRole: actorRole,
          participantIds: participants,
        });
        return NextResponse.json({ success: true, subTask: newSubTask, subTasks, chatMessage });
      }

      const subTaskId = typeof body?.subTaskId === "string" ? body.subTaskId.trim() : "";
      if (!subTaskId) return NextResponse.json({ error: "subTaskId is required" }, { status: 400 });

      if (subAction === "add_deliverable") {
        const deliverableName = typeof body?.deliverableName === "string" ? body.deliverableName.trim() : "";
        const fileUrl = typeof body?.fileUrl === "string" ? body.fileUrl.trim() : "";
        const fileType = typeof body?.fileType === "string" ? body.fileType.trim() : "";
        const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
        const incomingFiles = Array.isArray(body?.files)
          ? body.files.filter((f: any) => f && typeof f === "object" && typeof f.fileUrl === "string" && f.fileUrl.trim())
          : [];

        if (incomingFiles.length > 0) {
          const batchEntries = incomingFiles.map((f: any, idx: number) => {
            const singleFileName = typeof f.fileName === "string" ? f.fileName.trim() : "";
            const label = deliverableName
              ? incomingFiles.length > 1
                ? `${deliverableName} - ${singleFileName || `File ${idx + 1}`}`
                : deliverableName
              : singleFileName || `Deliverable ${idx + 1}`;
            return {
              deliverableName: label,
              fileUrl: String(f.fileUrl).trim(),
              fileType: typeof f.fileType === "string" ? f.fileType.trim() : null,
              fileSize: typeof f.fileSize === "number" ? f.fileSize : 0,
              notes: notes || null,
            };
          });

          const { deliverableItems, updatedSubTask, subTasks } = await addWorkSubTaskDeliverablesBatch({
            taskId: chatInfo.task_id,
            subTaskId,
            deliverables: batchEntries,
            authorId: actorId,
            authorName: actorName,
            authorRole: actorRole,
          });
          const chatMessages = await postBulkOrSingleDeliverables({
            task: taskObj,
            subTask: updatedSubTask,
            deliverables: deliverableItems,
            senderId: actorId,
            senderName: actorName,
            senderRole: actorRole,
          });
          return NextResponse.json({
            success: true,
            subTask: updatedSubTask,
            subTasks,
            deliverables: deliverableItems,
            chatMessage: chatMessages[0] ?? null,
            chatMessages,
          });
        }

        if (!deliverableName && !fileUrl) {
          return NextResponse.json({ error: "Deliverable title or file is required" }, { status: 400 });
        }
        const { deliverableItem, updatedSubTask, subTasks } = await addWorkSubTaskDeliverable({
          taskId: chatInfo.task_id,
          subTaskId,
          deliverableName: deliverableName || "Deliverable",
          fileUrl: fileUrl || null,
          fileType: fileType || null,
          notes: notes || null,
          authorId: actorId,
          authorName: actorName,
          authorRole: actorRole,
        });
        const chatMessage = await postDeliverableToWorkChat({
          task: taskObj,
          subTaskId: updatedSubTask.id,
          subTaskTitle: updatedSubTask.title,
          deliverableName: deliverableItem.file_name,
          fileUrl: deliverableItem.file_url || null,
          fileType: deliverableItem.file_type || null,
          notes: deliverableItem.notes || null,
          senderId: actorId,
          senderName: actorName,
          senderRole: actorRole,
          participantIds: participants,
        });
        return NextResponse.json({ success: true, subTask: updatedSubTask, subTasks, chatMessage });
      }

      if (subAction === "deliverable_status") {
        const res = await updateWorkSubTaskDeliverableStatus({
          taskId: chatInfo.task_id,
          subTaskId,
          deliverableId: String(body?.deliverableId || ""),
          status: String(body?.status || "completed"),
          actorId,
          actorName,
          actorRole,
        });
        const normNext = String(body?.status || "").toLowerCase();
        const chatMessage = res.previousStatus !== normNext
          ? await postActivityToWorkChat({
              task: taskObj,
              subTaskId: res.updatedSubTask.id,
              subTaskTitle: res.updatedSubTask.title,
              message: normNext === "completed" || normNext === "passed"
                ? `Deliverable "${res.fileName}" marked as Done ✓`
                : `Deliverable "${res.fileName}" marked as Pending`,
              senderId: actorId,
              senderName: actorName,
              senderRole: actorRole,
              participantIds: participants,
            })
          : null;
        return NextResponse.json({ success: true, subTask: res.updatedSubTask, subTasks: res.subTasks, chatMessage });
      }

      if (subAction === "delete_deliverable") {
        const res = await deleteWorkSubTaskDeliverable({
          taskId: chatInfo.task_id,
          subTaskId,
          deliverableId: String(body?.deliverableId || ""),
          actorId,
          actorName,
          actorRole,
          isOwnerOrAdmin: true,
        });
        return NextResponse.json({ success: true, subTask: res.updatedSubTask, subTasks: res.subTasks });
      }

      if (subAction === "comment_deliverable") {
        const commentText = typeof body?.comment === "string" ? body.comment.trim() : "";
        if (!commentText) return NextResponse.json({ error: "Comment is required" }, { status: 400 });
        const res = await commentWorkSubTaskDeliverable({
          taskId: chatInfo.task_id,
          subTaskId,
          deliverableId: String(body?.deliverableId || ""),
          comment: commentText,
          actorId,
          actorName,
          actorRole,
        });
        return NextResponse.json({ success: true, subTask: res.updatedSubTask, subTasks: res.subTasks });
      }

      if (subAction === "delete_subtask") {
        const res = await deleteWorkSubTask({
          taskId: chatInfo.task_id,
          subTaskId,
          actorId,
          actorName,
          actorRole,
          isOwnerOrAdmin: true,
        });
        return NextResponse.json({ success: true, subTasks: res.subTasks });
      }

      const nextStatus = typeof body?.status === "string" ? body.status.trim() : "";
      const { updatedSubTask, subTasks, previousStatus } = await addWorkSubTaskUpdate({
        taskId: chatInfo.task_id,
        subTaskId,
        notes: typeof body?.notes === "string" ? body.notes.trim() : "",
        status: nextStatus || null,
        authorId: actorId,
        authorName: actorName,
        authorRole: actorRole,
        isOwnerOrAdmin: true,
      });
      const chatMessage = nextStatus && previousStatus !== updatedSubTask.status
        ? await postActivityToWorkChat({
            task: taskObj,
            subTaskId: updatedSubTask.id,
            subTaskTitle: updatedSubTask.title,
            message: `Task "${updatedSubTask.title}" status changed: ${formatHumanWorkStatus(previousStatus)} -> ${formatHumanWorkStatus(updatedSubTask.status)}`,
            senderId: actorId,
            senderName: actorName,
            senderRole: actorRole,
            participantIds: participants,
          })
        : null;
      return NextResponse.json({ success: true, subTask: updatedSubTask, subTasks, chatMessage });
    }

    // Handle posting a message
    const rawMessage = typeof body?.message === "string" ? body.message.trim() : "";
    const attachmentUrl = typeof body?.attachmentUrl === "string" ? body.attachmentUrl.trim() : "";
    const attachmentName = typeof body?.attachmentName === "string" ? body.attachmentName.trim() : "";
    const attachmentType = typeof body?.attachmentType === "string" ? body.attachmentType.trim() : "";
    const subTaskId = typeof body?.subTaskId === "string" ? body.subTaskId.trim() : "";
    const subTaskTitle = typeof body?.subTaskTitle === "string" ? body.subTaskTitle.trim() : "";
    if (!rawMessage && !attachmentUrl) {
      return NextResponse.json({ error: "Message or attachment is required" }, { status: 400 });
    }

    if (activeInvite && activeInvite.status === "accepted") {
      if (activeInvite.chat_role === "viewer") {
        return NextResponse.json(
          { error: "Viewer access is read-only. You cannot send messages." },
          { status: 403 },
        );
      }
      const senderName =
        user?.full_name ||
        String(body?.guestName || "").trim() ||
        activeInvite.email.split("@")[0] ||
        activeInvite.email;
      const created = await insertWorkChatMessage({
        taskId: chatInfo.task_id,
        institutionId: chatInfo.institution_id ?? null,
        senderId: user?.id ? Number(user.id) : 0,
        senderName,
        senderRole: activeInvite.chat_role === "commenter" ? "Commenter" : "Editor",
        message: rawMessage,
        attachmentUrl: attachmentUrl || null,
        attachmentName: attachmentName || null,
        attachmentType: attachmentType || null,
        subTaskId: subTaskId || null,
        subTaskTitle: subTaskTitle || null,
      });
      return NextResponse.json({ success: true, message: created });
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
        attachmentUrl: attachmentUrl || null,
        attachmentName: attachmentName || null,
        attachmentType: attachmentType || null,
        subTaskId: subTaskId || null,
        subTaskTitle: subTaskTitle || null,
      });
      return NextResponse.json({ success: true, message: created });
    }

    if (!user?.id) {
      return NextResponse.json({ error: "Authentication required to participate" }, { status: 401 });
    }

    if (!accessible?.can_participate) {
      return NextResponse.json(
        { error: "You need assignment or approval before posting in this chat" },
        { status: 403 },
      );
    }

    if (effectiveRole === "viewer") {
      return NextResponse.json(
        { error: "Viewer access is read-only. You cannot send messages." },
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
