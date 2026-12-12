import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isEmailConfigured, sendTransactionalEmail } from "@/lib/email/send-email";
import {
  acceptWorkChatInvite,
  dispatchWorkChatAccessNotification,
  ensureChatAccessSetting,
  getAccessibleWorkById,
  getWorkAccessManagerIds,
  getWorkByShareToken,
  isWorkOwnerOrAdmin,
  listChatAccessRequests,
  listWorkChatInvites,
  normalizeWorkChatRole,
  normalizeWorkSubTasks,
  requestOrJoinChatByTaskId,
  reviewChatAccessRequest,
  updateChatAccessSetting,
  updateWorkChatAccessRole,
  upsertWorkChatEmailInvite,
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
    const [requests, invites] = canManage
      ? await Promise.all([listChatAccessRequests(taskId), listWorkChatInvites(taskId)])
      : [[], []];
    const emailConfigured = canManage ? await isEmailConfigured(task.institution_id) : true;

    // Resolve assigned work members with emails for "People with access"
    const teamRoleMap = new Map<number, string>();
    const addTeamRole = (rawId: unknown, roleLabel: string) => {
      const uid = Number(rawId);
      if (Number.isInteger(uid) && uid > 0 && !teamRoleMap.has(uid)) {
        teamRoleMap.set(uid, roleLabel);
      }
    };
    addTeamRole(task.project_leader_id, "Leader");
    addTeamRole(task.created_by, "Owner");
    addTeamRole(task.assigned_employee_id, "Team");
    if (Array.isArray(task.assigned_employees)) {
      for (const emp of task.assigned_employees as Array<Record<string, unknown>>) {
        addTeamRole(emp?.id ?? emp?.employee_id ?? emp?.user_id, String(emp?.role || "Team"));
      }
    }
    if (Array.isArray(task.assigned_clients)) {
      for (const wf of task.assigned_clients as Array<Record<string, unknown>>) {
        if (wf?.user_id) {
          addTeamRole(wf.user_id, String(wf?.client_type || "Work For"));
        }
      }
    }
    for (const st of normalizeWorkSubTasks(task.sub_tasks, task.created_at)) {
      addTeamRole(st.assigned_employee_id, "Assignee");
      if (Array.isArray(st.assigned_employees)) {
        for (const emp of st.assigned_employees) {
          addTeamRole(emp.id, emp.role || "Assignee");
        }
      }
    }
    const teamIds = Array.from(teamRoleMap.keys());
    let teamMembers: Array<{ id: number; name: string; email: string; role: string }> = [];
    if (teamIds.length > 0) {
      const usersRes = await db
        .query<{ id: number; full_name: string | null; email: string | null }>(
          `SELECT id, full_name, email FROM users WHERE id = ANY($1::int[]) AND COALESCE(is_deleted, FALSE) = FALSE`,
          [teamIds],
        )
        .catch(() => ({ rows: [] as Array<{ id: number; full_name: string | null; email: string | null }> }));
      teamMembers = usersRes.rows.map((u) => ({
        id: Number(u.id),
        name: (u.full_name || u.email || `User #${u.id}`).trim(),
        email: (u.email || "").trim(),
        role: teamRoleMap.get(Number(u.id)) || "Team",
      }));
    }

    return NextResponse.json({
      success: true,
      can_manage: canManage,
      can_participate: Boolean(task.can_participate),
      approval_status: task.approval_status || "none",
      access_mode: setting.access_mode,
      share_token: canManage || setting.access_mode === "anyone_with_link" ? setting.share_token : null,
      requests,
      invites,
      email_configured: emailConfigured,
      team_members: teamMembers,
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
    const inviteToken = typeof body?.inviteToken === "string" ? body.inviteToken.trim() : "";
    if (body?.action === "accept_invite" && inviteToken) {
      const accepted = await acceptWorkChatInvite({
        inviteToken,
        taskId: Number(body?.taskId) || undefined,
        user,
      });
      if (!accepted) {
        return NextResponse.json({ error: "Invitation not found or revoked" }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        taskId: accepted.task_id,
        chat_role: accepted.chat_role,
        status: "approved",
        message: `Invitation accepted (${accepted.chat_role}).`,
      });
    }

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

    if (body?.action === "send_invites") {
      const rawEmails: string[] = Array.isArray(body?.emails)
        ? body.emails.map((e: unknown) => String(e || "").trim().toLowerCase()).filter(Boolean)
        : typeof body?.email === "string"
          ? [body.email.trim().toLowerCase()].filter(Boolean)
          : [];
      const validEmails = Array.from(new Set(rawEmails)).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
      if (validEmails.length === 0) {
        return NextResponse.json({ error: "Enter at least one valid email address" }, { status: 400 });
      }

      const chatRole = normalizeWorkChatRole(body?.chatRole);
      const notifyPeople = body?.notifyPeople !== false;
      const customMessage = typeof body?.message === "string" ? body.message.trim() : "";
      const setting = await ensureChatAccessSetting(taskId, user.id);
      const requestUrl = new URL(req.url);
      const appOrigin = (req.headers.get("origin") || process.env.NEXT_PUBLIC_APP_URL || requestUrl.origin).replace(/\/$/, "");
      const inviterName = user.full_name?.trim() || user.email || "Team Member";
      const roleLabel = chatRole === "viewer" ? "Viewer" : chatRole === "commenter" ? "Commenter" : "Editor";
      const roleCapabilityText =
        chatRole === "viewer"
          ? "You can view messages in this work chat (read-only)."
          : chatRole === "commenter"
            ? "You can view and post messages or comments in this work chat (tasks cannot be modified)."
            : "You have full Editor access to chat, add/edit tasks, and manage deliverables.";

      const emailResults: Array<{ email: string; sent: boolean; error?: string; notConfigured?: boolean }> = [];

      for (const email of validEmails) {
        const uRes = await db
          .query<{ id: number; full_name: string | null }>(
            `SELECT id, full_name FROM users WHERE LOWER(TRIM(email)) = $1 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1`,
            [email],
          )
          .catch(() => ({ rows: [] as Array<{ id: number; full_name: string | null }> }));
        const matchedUserId = uRes.rows[0]?.id ? Number(uRes.rows[0].id) : null;

        const invite = await upsertWorkChatEmailInvite({
          taskId,
          email,
          userId: matchedUserId,
          chatRole,
          message: customMessage || null,
          invitedBy: user.id,
        });

        const acceptUrl = `${appOrigin}/chat/${setting.share_token}?invite=${invite.invite_token}`;
        if (notifyPeople) {
          const safeTitle = task.title.replace(/</g, "&lt;").replace(/>/g, "&gt;");
          const safeMsg = customMessage.replace(/</g, "&lt;").replace(/>/g, "&gt;");
          const mailRes = await sendTransactionalEmail({
            to: email,
            subject: `${inviterName} shared "${task.title}" with you (${roleLabel})`,
            text: `${inviterName} invited you to "${task.title}" as ${roleLabel}.\n${roleCapabilityText}${customMessage ? `\n\nMessage: "${customMessage}"` : ""}\n\nAccept & Open Chat: ${acceptUrl}`,
            html: `
              <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
                <h2 style="margin: 0 0 8px; font-size: 18px; color: #0f172a;">Share &lsquo;${safeTitle}&rsquo;</h2>
                <p style="margin: 0 0 14px; font-size: 14px; color: #334155;">
                  <strong>${inviterName}</strong> invited you to collaborate on this work chat as <strong>${roleLabel}</strong>.
                </p>
                <p style="margin: 0 0 16px; font-size: 13px; color: #475569; background: #f8fafc; padding: 10px 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
                  ${roleCapabilityText}
                </p>
                ${safeMsg ? `<div style="margin: 0 0 16px; padding: 12px; border-left: 3px solid #2563eb; background: #eff6ff; font-size: 13px; color: #1e293b;">${safeMsg}</div>` : ""}
                <a href="${acceptUrl}" style="display: inline-block; padding: 10px 22px; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; border-radius: 9999px;">
                  Accept &amp; Open Chat
                </a>
                <p style="margin: 16px 0 0; font-size: 12px; color: #64748b; word-break: break-all;">
                  Or open this link: <a href="${acceptUrl}" style="color: #2563eb;">${acceptUrl}</a>
                </p>
              </div>
            `,
          }, { institutionId: task.institution_id });
          emailResults.push(
            mailRes.ok || !("error" in mailRes)
              ? { email, sent: true }
              : { email, sent: false, error: mailRes.error, notConfigured: Boolean(mailRes.notConfigured) },
          );
        }

        if (matchedUserId) {
          await dispatchWorkChatAccessNotification({
            recipientIds: [matchedUserId],
            type: "work_chat.access_invited",
            title: `Invited to "${task.title}" (${roleLabel})`,
            message: `${inviterName} invited you as ${roleLabel}. Click to accept and open chat.`,
            taskId,
            createdBy: user.id,
            payload: { taskId, chatRole, inviteToken: invite.invite_token, taskTitle: task.title },
          });
        }
      }

      const [requests, invites] = await Promise.all([
        listChatAccessRequests(taskId),
        listWorkChatInvites(taskId),
      ]);
      return NextResponse.json({ success: true, requests, invites, emailResults });
    }

    if (body?.action === "update_role") {
      const targetUserId = body?.userId ? Number(body.userId) : null;
      const targetEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : null;
      const revoke = Boolean(body?.revoke);
      const chatRole = body?.chatRole ? normalizeWorkChatRole(body.chatRole) : undefined;
      await updateWorkChatAccessRole({
        taskId,
        userId: targetUserId,
        email: targetEmail,
        chatRole,
        revoke,
      });
      const [requests, invites] = await Promise.all([
        listChatAccessRequests(taskId),
        listWorkChatInvites(taskId),
      ]);
      return NextResponse.json({ success: true, requests, invites });
    }

    if (body?.action === "grant_by_email") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email || !email.includes("@")) {
        return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
      }
      const uRes = await db.query<{
        id: number;
        full_name: string | null;
        email: string | null;
        primary_role?: string | null;
      }>(
        `SELECT u.id, u.full_name, u.email,
                (SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id LIMIT 1) AS primary_role
         FROM users u
         WHERE LOWER(TRIM(u.email)) = $1 AND COALESCE(u.is_deleted, FALSE) = FALSE
         LIMIT 1`,
        [email],
      );
      if (uRes.rows.length === 0) {
        return NextResponse.json(
          { error: `No account found for ${email}` },
          { status: 404 },
        );
      }
      const targetUser = uRes.rows[0];
      await requestOrJoinChatByTaskId({
        taskId,
        user: {
          id: Number(targetUser.id),
          full_name: targetUser.full_name,
          email: targetUser.email,
          primary_role: targetUser.primary_role || "client",
          role_codes: targetUser.primary_role ? [targetUser.primary_role] : [],
        },
        via: "request",
        note: "Added via Share dialog",
      });
      await reviewChatAccessRequest({
        taskId,
        targetUserId: Number(targetUser.id),
        status: "approved",
        reviewedBy: user.id,
      });
      const requests = await listChatAccessRequests(taskId);
      emitWorkChatEvent({
        type: "access_updated",
        taskId,
        institutionId: task.institution_id ?? null,
        participantIds: [Number(targetUser.id), user.id],
        payload: {
          action: "reviewed",
          targetUserId: Number(targetUser.id),
          status: "approved",
          taskTitle: task.title,
        },
        emittedAt: new Date().toISOString(),
      });
      return NextResponse.json({ success: true, requests });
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
