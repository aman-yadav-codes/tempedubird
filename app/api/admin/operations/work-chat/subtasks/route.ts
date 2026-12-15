import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isWorkChatAllowed } from "@/lib/auth/work-chat-access";
import { publishRealtimeNotification } from "@/lib/notifications/socket-publisher";
import { emitWorkChatEvent } from "@/lib/realtime/work-chat-bus";
import {
  addWorkSubTaskDeliverable,
  addWorkSubTaskDeliverablesBatch,
  addWorkSubTaskUpdate,
  appendWorkSubTask,
  canUserAddSubTask,
  commentWorkSubTaskDeliverable,
  deleteWorkSubTask,
  deleteWorkSubTaskDeliverable,
  extractWorkParticipantIds,
  formatHumanWorkStatus,
  getAccessibleWorkById,
  getWorkTeamMembers,
  isWorkOwnerOrAdmin,
  postActivityToWorkChat,
  postBulkOrSingleDeliverables,
  postDeliverableToWorkChat,
  resolveUserWorkChatRole,
  updateWorkSubTaskDeliverableStatus,
} from "@/lib/db/work-chat";

export const dynamic = "force-dynamic";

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
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const urgency = typeof body?.urgency === "string" ? body.urgency.trim() : "medium";
    const deadlineDate = typeof body?.deadlineDate === "string" ? body.deadlineDate.trim() : "";
    const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
    const rawCost = parseFloat(String(body?.cost ?? body?.price ?? 0));
    const parsedCost = Number.isFinite(rawCost) && rawCost > 0 ? Math.round(rawCost * 100) / 100 : 0;
    const rawAssigneeIds: number[] = Array.isArray(body?.assignedEmployeeIds)
      ? (body.assignedEmployeeIds as unknown[]).map((v) => Number(v))
      : [];
    const assigneeIdRaw = Number(body?.assignedEmployeeId);
    if (Number.isInteger(assigneeIdRaw) && assigneeIdRaw > 0 && !rawAssigneeIds.includes(assigneeIdRaw)) {
      rawAssigneeIds.push(assigneeIdRaw);
    }
    const requestedAssigneeIds = Array.from(
      new Set<number>(rawAssigneeIds.filter((n) => Number.isInteger(n) && n > 0)),
    );

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Valid work taskId is required" }, { status: 400 });
    }
    if (!title) {
      return NextResponse.json({ error: "Sub-task title is required" }, { status: 400 });
    }

    const task = await getAccessibleWorkById(user, taskId);
    if (!task) {
      return NextResponse.json({ error: "Work task not found or access denied" }, { status: 404 });
    }
    const postChatRole = await resolveUserWorkChatRole(user, task);
    if (postChatRole !== "editor" || (!task.can_participate && !canUserAddSubTask(user))) {
      return NextResponse.json(
        { error: "Only Editors or assigned team members can add tasks" },
        { status: 403 },
      );
    }

    const teamMembers = await getWorkTeamMembers(task);
    const teamById = new Map(teamMembers.map((m) => [m.id, m]));
    const assignees = requestedAssigneeIds
      .map((id) => teamById.get(id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));

    const { newSubTask, subTasks } = await appendWorkSubTask({
      taskId,
      title,
      cost: parsedCost,
      urgency,
      deadlineDate: deadlineDate || null,
      assignees,
      notes: notes || null,
      createdById: user.id,
    });

    const assigneeIds = assignees.map((a) => a.id);
    const participants = Array.from(
      new Set([
        ...extractWorkParticipantIds(task),
        ...assigneeIds,
        user.id,
      ]),
    );

    const authorName =
      user.full_name?.trim() || user.email?.split("@")[0] || `User #${user.id}`;
    const authorRole =
      (user as { primary_role?: string | null })?.primary_role?.replace(/_/g, " ") ||
      user.role_codes?.[0]?.replace(/_/g, " ") ||
      "Team Member";

    const assignedNote =
      assignees.length > 0 ? ` (Assigned: ${assignees.map((a) => a.name).join(", ")})` : "";
    const currSym = (task.currency || "INR").toUpperCase() === "USD" ? "$" : "₹";
    const costNote =
      parsedCost > 0 ? ` • Cost: ${currSym}${parsedCost.toLocaleString("en-IN")}` : "";
    const chatMessage = await postActivityToWorkChat({
      task,
      subTaskId: newSubTask.id,
      subTaskTitle: newSubTask.title,
      message: `Created task: ${newSubTask.title}${assignedNote}${costNote}`,
      senderId: user.id,
      senderName: authorName,
      senderRole: authorRole,
      senderAvatar: (user as { avatar_url?: string | null })?.avatar_url || null,
      participantIds: participants,
    });

    emitWorkChatEvent({
      type: "subtask_added",
      taskId,
      institutionId: task.institution_id ?? null,
      participantIds: participants,
      payload: {
        subTask: newSubTask,
        subTasks,
        addedByName: authorName,
      },
      emittedAt: new Date().toISOString(),
    });

    const notifyAssignees = assigneeIds.filter((id) => id !== user.id);
    if (notifyAssignees.length > 0) {
      void publishRealtimeNotification({
        recipientIds: notifyAssignees,
        notification: {
          id: `work-subtask-${taskId}-${newSubTask.id}`,
          type: "work_chat.subtask",
          title: `New Sub-Task on "${task.title}"`,
          message: `${authorName} assigned "${newSubTask.title}" to you.`,
          priority: newSubTask.urgency === "urgent" ? "high" : "normal",
        },
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      subTask: newSubTask,
      subTasks,
      chatMessage,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to add sub-task";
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
    const action = typeof body?.action === "string" ? body.action.trim() : "update";
    const taskId = Number(body?.taskId);
    const subTaskId = typeof body?.subTaskId === "string" ? body.subTaskId.trim() : "";
    const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
    const status = typeof body?.status === "string" ? body.status.trim() : "";

    if (!Number.isInteger(taskId) || taskId <= 0 || !subTaskId) {
      return NextResponse.json(
        { error: "Valid work taskId and subTaskId are required" },
        { status: 400 },
      );
    }

    const task = await getAccessibleWorkById(user, taskId);
    if (!task) {
      return NextResponse.json({ error: "Work task not found or access denied" }, { status: 404 });
    }
    const patchChatRole = await resolveUserWorkChatRole(user, task);
    if (patchChatRole === "viewer") {
      return NextResponse.json(
        { error: "Viewer access is read-only. You cannot comment or modify tasks." },
        { status: 403 },
      );
    }
    if (patchChatRole === "commenter" && action !== "comment_deliverable") {
      return NextResponse.json(
        { error: "Commenters can only post messages and comments; tasks and deliverables cannot be modified." },
        { status: 403 },
      );
    }
    if (patchChatRole !== "editor" && action !== "comment_deliverable") {
      return NextResponse.json(
        { error: "Only team members and editors can post task updates" },
        { status: 403 },
      );
    }

    const authorName =
      user.full_name?.trim() || user.email?.split("@")[0] || `User #${user.id}`;
    const authorRole =
      (user as { primary_role?: string | null })?.primary_role?.replace(/_/g, " ") ||
      user.role_codes?.[0]?.replace(/_/g, " ") ||
      "Team Member";

    if (action === "add_deliverable") {
      const deliverableName =
        typeof body?.deliverableName === "string"
          ? body.deliverableName.trim()
          : typeof body?.fileName === "string"
            ? body.fileName.trim()
            : "";
      const fileUrl = typeof body?.fileUrl === "string" ? body.fileUrl.trim() : "";
      const fileType = typeof body?.fileType === "string" ? body.fileType.trim() : "";
      const fileSize = typeof body?.fileSize === "number" ? body.fileSize : 0;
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
            : singleFileName || `Uploaded Deliverable ${idx + 1}`;
          return {
            deliverableName: label,
            fileUrl: String(f.fileUrl).trim(),
            fileType: typeof f.fileType === "string" ? f.fileType.trim() : null,
            fileSize: typeof f.fileSize === "number" ? f.fileSize : 0,
            notes: notes || null,
          };
        });

        const { deliverableItems, updatedSubTask, subTasks } = await addWorkSubTaskDeliverablesBatch({
          taskId,
          subTaskId,
          deliverables: batchEntries,
          authorId: user.id,
          authorName,
          authorRole,
        });

        const participants = Array.from(new Set([...extractWorkParticipantIds(task), user.id]));
        const chatMessages = await postBulkOrSingleDeliverables({
          task,
          subTask: updatedSubTask,
          deliverables: deliverableItems,
          senderId: user.id,
          senderName: authorName,
          senderRole: authorRole,
          senderAvatar: (user as { avatar_url?: string | null })?.avatar_url || null,
        });

        emitWorkChatEvent({
          type: "subtask_updated",
          taskId,
          institutionId: task.institution_id ?? null,
          participantIds: participants,
          payload: {
            subTask: updatedSubTask,
            subTasks,
            deliverable: deliverableItems[0] ?? null,
            deliverables: deliverableItems,
            updatedByName: authorName,
          },
          emittedAt: new Date().toISOString(),
        });

        const notifyTargets = participants.filter((pid) => pid !== user.id);
        if (notifyTargets.length > 0) {
          void publishRealtimeNotification({
            recipientIds: notifyTargets,
            notification: {
              id: `work-subtask-deliv-${taskId}-${subTaskId}-${Date.now()}`,
              type: "work_chat.subtask_deliverable",
              title: `Deliverable on "${updatedSubTask.title}"`,
              message:
                deliverableItems.length === 1
                  ? `${authorName} added deliverable: ${deliverableItems[0].file_name}`
                  : `${authorName} added ${deliverableItems.length} deliverables`,
              priority: "normal",
            },
          }).catch(() => {});
        }

        return NextResponse.json({
          success: true,
          deliverable: deliverableItems[0] ?? null,
          deliverables: deliverableItems,
          subTask: updatedSubTask,
          subTasks,
          chatMessage: chatMessages[0] ?? null,
          chatMessages,
        });
      }

      if (!deliverableName && !fileUrl) {
        return NextResponse.json(
          { error: "Deliverable title or file is required" },
          { status: 400 },
        );
      }

      const { deliverableItem, updatedSubTask, subTasks } = await addWorkSubTaskDeliverable({
        taskId,
        subTaskId,
        deliverableName: deliverableName || "Uploaded Deliverable",
        fileUrl: fileUrl || null,
        fileType: fileType || null,
        fileSize,
        notes: notes || null,
        authorId: user.id,
        authorName,
        authorRole,
      });

      const participants = Array.from(new Set([...extractWorkParticipantIds(task), user.id]));
      const chatMessage = await postDeliverableToWorkChat({
        task,
        subTaskId: updatedSubTask.id,
        subTaskTitle: updatedSubTask.title,
        deliverableName: deliverableItem.file_name,
        fileUrl: deliverableItem.file_url || null,
        fileType: deliverableItem.file_type || null,
        notes: deliverableItem.notes || null,
        senderId: user.id,
        senderName: authorName,
        senderRole: authorRole,
        senderAvatar: (user as { avatar_url?: string | null })?.avatar_url || null,
        participantIds: participants,
      });

      emitWorkChatEvent({
        type: "subtask_updated",
        taskId,
        institutionId: task.institution_id ?? null,
        participantIds: participants,
        payload: {
          subTask: updatedSubTask,
          subTasks,
          deliverable: deliverableItem,
          updatedByName: authorName,
        },
        emittedAt: new Date().toISOString(),
      });

      const notifyTargets = participants.filter((pid) => pid !== user.id);
      if (notifyTargets.length > 0) {
        void publishRealtimeNotification({
          recipientIds: notifyTargets,
          notification: {
            id: `work-subtask-deliv-${taskId}-${subTaskId}-${Date.now()}`,
            type: "work_chat.subtask_deliverable",
            title: `Deliverable on "${updatedSubTask.title}"`,
            message: `${authorName} added deliverable: ${deliverableItem.file_name}`,
            priority: "normal",
          },
        }).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        deliverable: deliverableItem,
        subTask: updatedSubTask,
        subTasks,
        chatMessage,
      });
    }

    const isOwnerOrAdmin = isWorkOwnerOrAdmin(user, task);

    if (
      action === "deliverable_status" ||
      action === "delete_deliverable" ||
      action === "comment_deliverable"
    ) {
      const deliverableId =
        typeof body?.deliverableId === "string" ? body.deliverableId.trim() : "";
      if (!deliverableId) {
        return NextResponse.json({ error: "deliverableId is required" }, { status: 400 });
      }

      let result: { updatedSubTask: Awaited<ReturnType<typeof addWorkSubTaskUpdate>>["updatedSubTask"]; subTasks: Awaited<ReturnType<typeof addWorkSubTaskUpdate>>["subTasks"]; fileName: string };

      let chatMessage = null;
      let activityText = "";

      if (action === "deliverable_status") {
        const res = await updateWorkSubTaskDeliverableStatus({
          taskId,
          subTaskId,
          deliverableId,
          status,
          actorId: user.id,
          actorName: authorName,
          actorRole: authorRole,
        });
        result = res;
        if (res.previousStatus !== status.trim().toLowerCase()) {
          const normalizedNext = status.trim().toLowerCase();
          activityText =
            normalizedNext === "completed" || normalizedNext === "passed"
              ? `Deliverable "${res.fileName}" marked as Done by ${authorName} ✓`
              : `Deliverable "${res.fileName}" marked as Pending by ${authorName}`;
        }
      } else if (action === "delete_deliverable") {
        result = await deleteWorkSubTaskDeliverable({
          taskId,
          subTaskId,
          deliverableId,
          actorId: user.id,
          actorName: authorName,
          actorRole: authorRole,
          isOwnerOrAdmin,
        });
        activityText = `Deleted deliverable: ${result.fileName}`;
      } else {
        const commentText = typeof body?.comment === "string" ? body.comment.trim() : "";
        if (!commentText) {
          return NextResponse.json({ error: "Comment text is required" }, { status: 400 });
        }
        result = await commentWorkSubTaskDeliverable({
          taskId,
          subTaskId,
          deliverableId,
          comment: commentText,
          actorId: user.id,
          actorName: authorName,
          actorRole: authorRole,
        });
      }

      const participants = Array.from(new Set([...extractWorkParticipantIds(task), user.id]));
      if (activityText) {
        chatMessage = await postActivityToWorkChat({
          task,
          subTaskId: result.updatedSubTask.id,
          subTaskTitle: result.updatedSubTask.title,
          message: activityText,
          senderId: user.id,
          senderName: authorName,
          senderRole: authorRole,
          senderAvatar: (user as { avatar_url?: string | null })?.avatar_url || null,
          participantIds: participants,
        });
      }

      emitWorkChatEvent({
        type: "subtask_updated",
        taskId,
        institutionId: task.institution_id ?? null,
        participantIds: participants,
        payload: {
          subTask: result.updatedSubTask,
          subTasks: result.subTasks,
          updatedByName: authorName,
        },
        emittedAt: new Date().toISOString(),
      });

      if (activityText) {
        const notifyTargets = participants.filter((pid) => pid !== user.id);
        if (notifyTargets.length > 0) {
          void publishRealtimeNotification({
            recipientIds: notifyTargets,
            notification: {
              id: `work-deliv-status-${taskId}-${subTaskId}-${Date.now()}`,
              type: "work_chat.subtask_deliverable",
              title: `Deliverable Update on "${result.updatedSubTask.title}"`,
              message: `${authorName}: ${activityText}`,
              priority: "normal",
            },
          }).catch(() => {});
        }
      }

      return NextResponse.json({
        success: true,
        subTask: result.updatedSubTask,
        subTasks: result.subTasks,
        chatMessage,
      });
    }

    if (action === "delete_subtask") {
      const { deletedTitle, subTasks } = await deleteWorkSubTask({
        taskId,
        subTaskId,
        actorId: user.id,
        actorName: authorName,
        actorRole: authorRole,
        isOwnerOrAdmin,
      });

      const participants = Array.from(new Set([...extractWorkParticipantIds(task), user.id]));
      const chatMessage = await postActivityToWorkChat({
        task,
        subTaskId,
        subTaskTitle: deletedTitle,
        message: `Deleted task: ${deletedTitle}`,
        senderId: user.id,
        senderName: authorName,
        senderRole: authorRole,
        senderAvatar: (user as { avatar_url?: string | null })?.avatar_url || null,
        participantIds: participants,
      });

      emitWorkChatEvent({
        type: "subtask_updated",
        taskId,
        institutionId: task.institution_id ?? null,
        participantIds: participants,
        payload: {
          subTasks,
          updatedByName: authorName,
        },
        emittedAt: new Date().toISOString(),
      });

      return NextResponse.json({
        success: true,
        subTasks,
        chatMessage,
      });
    }

    if (!notes && (!status || status === "keep")) {
      return NextResponse.json(
        { error: "Update notes or status change is required" },
        { status: 400 },
      );
    }

    const { updatedSubTask, subTasks, previousStatus, actionPerformed } = await addWorkSubTaskUpdate({
      taskId,
      subTaskId,
      notes,
      status: status || null,
      authorId: user.id,
      authorName,
      authorRole,
      isOwnerOrAdmin,
    });

    const participants = Array.from(new Set([...extractWorkParticipantIds(task), user.id]));

    let chatMessage = null;
    if (
      actionPerformed === "started" ||
      actionPerformed === "stopped" ||
      (status && status !== "keep" && previousStatus !== updatedSubTask.status)
    ) {
      const activityText =
        actionPerformed === "started"
          ? `${authorName} started task "${updatedSubTask.title}"`
          : actionPerformed === "stopped" && updatedSubTask.status === "in_progress"
            ? `${authorName} stopped their timer on task "${updatedSubTask.title}"`
            : `Task "${updatedSubTask.title}" status changed: ${formatHumanWorkStatus(previousStatus)} -> ${formatHumanWorkStatus(updatedSubTask.status)}`;
      chatMessage = await postActivityToWorkChat({
        task,
        subTaskId: updatedSubTask.id,
        subTaskTitle: updatedSubTask.title,
        message: activityText,
        senderId: user.id,
        senderName: authorName,
        senderRole: authorRole,
        senderAvatar: (user as { avatar_url?: string | null })?.avatar_url || null,
        participantIds: participants,
      });
    }

    emitWorkChatEvent({
      type: "subtask_updated",
      taskId,
      institutionId: task.institution_id ?? null,
      participantIds: participants,
      payload: {
        subTask: updatedSubTask,
        subTasks,
        updatedByName: authorName,
      },
      emittedAt: new Date().toISOString(),
    });

    const notifyTargets = participants.filter((pid) => pid !== user.id);
    if (notifyTargets.length > 0) {
      void publishRealtimeNotification({
        recipientIds: notifyTargets,
        notification: {
          id: `work-subtask-update-${taskId}-${subTaskId}-${Date.now()}`,
          type: "work_chat.subtask_update",
          title: `Update on "${updatedSubTask.title}"`,
          message: `${authorName}: ${notes || `Status -> ${updatedSubTask.status.replace(/_/g, " ")}`}`,
          priority: "normal",
        },
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      subTask: updatedSubTask,
      subTasks,
      chatMessage,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update sub-task";
    const lowerMsg = message.toLowerCase();
    const status = lowerMsg.includes("unauthorized")
      ? 401
      : lowerMsg.includes("only admins") ||
          lowerMsg.includes("only an assigned person") ||
          lowerMsg.includes("not started this task")
        ? 403
        : lowerMsg.includes("already started this task")
          ? 400
          : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
