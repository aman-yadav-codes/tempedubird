import { recordPerformancePoints } from "@/lib/performance/performance-engine";
import { normalizeUrl } from "@/lib/utils";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { ensureFeatureSchema } from "@/lib/db/ensure-feature-schema";
import { publishRealtimeNotification } from "@/lib/notifications/socket-publisher";
import { isPlatformAdminUser, isInstitutionAdminUser, hasPermission } from "@/lib/auth/permissions";
import { syncTaskAttendanceToDatabase } from "@/app/lib/task-attendance-sync-server";
import { emitWorkChatEvent } from "@/lib/realtime/work-chat-bus";
import {
  cleanupWorkChatForDeletedTask,
  extractWorkParticipantIds,
  normalizeWorkSubTasks,
  postActivityToWorkChat,
  syncTaskActivityToWorkChat,
  type WorkTaskDetail,
} from "@/lib/db/work-chat";
import {
  doesUserMatchSubtask,
  getActiveRunningSessions,
  isTaskAssignedInWorkFor,
  isSubtaskRunningForUser,
  getSubtaskAssignees,
  startUserSessionOnSubtask,
  stopUserSessionOnSubtask,
} from "@/lib/operations/work-for-helpers";
import {
  fetchBusinessWorkForPeople,
  resolveUserWorkForIdentity,
  checkIsBusinessStaffMember,
  enrichWorkForAssigneesWithUserIds,
} from "@/lib/operations/work-for-server";

function resolveChatActor(user: {
  id: number;
  full_name?: string | null;
  email?: string | null;
  role_codes?: string[];
  primary_role?: string | null;
  avatar_url?: string | null;
  name?: string | null;
}) {
  return {
    senderId: Number(user.id),
    senderName:
      user.full_name?.trim() ||
      user.name?.trim() ||
      user.email?.split("@")[0] ||
      `User #${user.id}`,
    senderRole:
      user.primary_role?.replace(/_/g, " ") ||
      user.role_codes?.[0]?.replace(/_/g, " ") ||
      "Team Member",
    senderAvatar: user.avatar_url || null,
  };
}

function notifyWorkChatOnTaskUpdate(
  user: Parameters<typeof resolveChatActor>[0] | null | undefined,
  existingTask: WorkTaskDetail,
  updatedTask: WorkTaskDetail,
  emitSubtasksSync: boolean,
) {
  if (!user?.id) return;
  const actor = resolveChatActor(user);
  void syncTaskActivityToWorkChat({
    existingTask,
    updatedTask,
    ...actor,
  }).catch(() => {});

  if (emitSubtasksSync) {
    const participants = Array.from(
      new Set([...extractWorkParticipantIds(updatedTask), actor.senderId]),
    );
    emitWorkChatEvent({
      type: "subtask_updated",
      taskId: updatedTask.id,
      institutionId: updatedTask.institution_id ?? null,
      participantIds: participants,
      payload: {
        subTasks: normalizeWorkSubTasks(updatedTask.sub_tasks, updatedTask.created_at),
        updatedByName: actor.senderName,
      },
      emittedAt: new Date().toISOString(),
    });
  }
}
const RECURRING_CHECK_TTL_MS = 5 * 60 * 1000;
let lastRecurringCheckAt = 0;
let recurringCheckInFlight: Promise<void> | null = null;

async function processDailyRecurringTasksAndPenalties(dbInstance: any) {
  const nowMs = Date.now();
  if (nowMs - lastRecurringCheckAt < RECURRING_CHECK_TTL_MS) {
    return;
  }
  if (recurringCheckInFlight) {
    return recurringCheckInFlight;
  }
  recurringCheckInFlight = (async () => {
    try {
      const now = new Date();
    const todayDateStr = now.toISOString().split("T")[0]; // YYYY-MM-DD
    const todayFormatted = now.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); // e.g. 01 Nov 2026

    // Fetch tasks that have subtasks
    const recurringRes = await dbInstance.query(
      `SELECT id, title, institution_id, created_by, is_daily_recurring, last_recurring_date, sub_tasks, penalty_points, daily_recurrence_history FROM operations_tasks WHERE sub_tasks IS NOT NULL`
    );
    const tasks = recurringRes.rows || [];

    for (const t of tasks) {
      const subTasks = Array.isArray(t.sub_tasks) ? t.sub_tasks : [];
      let taskChanged = false;

      const updatedSubTasks = subTasks.map((s: any) => {
        const cadence = String(s.cadence || (s.is_daily_recurring ? "daily" : "once")).toLowerCase();
        if (cadence === "once") return s;

        // Check last recurring date for this subtask
        let lastDate = s.last_recurring_date || null;
        const uploads = Array.isArray(s.uploads) ? s.uploads : [];

        if (!lastDate && uploads.length > 0) {
          const dates = uploads
            .map((u: any) => (u?.uploaded_at ? new Date(u.uploaded_at).toISOString().split("T")[0] : null))
            .filter(Boolean);
          if (dates.length > 0) {
            dates.sort();
            lastDate = dates[dates.length - 1];
          }
        }

        let isDue = false;

        if (!lastDate) {
          // If no deliverable exists yet, generate initial deliverable for today
          if (uploads.length === 0) {
            isDue = true;
          }
        } else {
          const lastTime = new Date(lastDate).getTime();
          const todayTime = new Date(todayDateStr).getTime();
          const diffDays = Math.floor((todayTime - lastTime) / (1000 * 60 * 60 * 24));

          if (cadence === "daily") {
            if (lastDate < todayDateStr) isDue = true;
          } else if (cadence === "weekly") {
            if (diffDays >= 7) isDue = true;
          } else if (cadence === "monthly") {
            const lastD = new Date(lastDate);
            const monthsDiff = (now.getFullYear() - lastD.getFullYear()) * 12 + (now.getMonth() - lastD.getMonth());
            if (monthsDiff >= 1 && diffDays >= 28) isDue = true;
          }
        }

        if (!isDue) return s;

        // Idempotency: verify deliverable for today has not already been created
        const alreadyGeneratedToday = uploads.some((u: any) => {
          if (!u || !u.uploaded_at) return false;
          const uDate = new Date(u.uploaded_at).toISOString().split("T")[0];
          return uDate === todayDateStr && (
            (u.notes && u.notes.includes(todayFormatted)) ||
            (u.file_name && u.file_name.includes(todayFormatted))
          );
        });

        if (alreadyGeneratedToday) {
          return {
            ...s,
            last_recurring_date: todayDateStr,
          };
        }

        // Penalty check: if previous deliverable was uncompleted and penalty configured
        if (lastDate && s.status !== "completed" && s.assigned_employee_id) {
          const penaltyAmount = Math.abs(parseFloat(String(s.penalty_points || t.penalty_points)) || 10);
          void recordPerformancePoints({
            employeeId: Number(s.assigned_employee_id),
            activityType: "task_failed",
            referenceModule: "operations",
            referenceRecordId: t.id,
            customDescription: `Uncompleted ${cadence} deliverable: "${s.title}" for ${lastDate}`,
          }).catch(() => {});
        }

        // Generate new Deliverable Item (Option A: Shared deliverable for all assigned employees)
        const newDeliverable = {
          id: `task_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          file_name: `${s.title} (${todayFormatted})`,
          file_url: "",
          file_type: "task_item",
          file_size: 0,
          notes: `${s.title} - ${todayFormatted} Deliverable`,
          uploaded_at: now.toISOString(),
          uploaded_by_id: s.assigned_employee_id || t.created_by || 1,
          uploaded_by_name: s.assigned_employee_name || "System Scheduler",
          uploaded_by_role: s.assigned_employee_role || "automated",
          status: "pending",
          comments: [],
          status_history: [
            {
              id: `hist_${Date.now()}`,
              action: "uploaded",
              status: "pending",
              changed_at: now.toISOString(),
              changed_by_name: "Recurrence Engine",
              notes: `Auto-generated on ${cadence} schedule for ${todayFormatted}`,
            },
          ],
        };

        taskChanged = true;
        return {
          ...s,
          last_recurring_date: todayDateStr,
          status: "pending",
          uploads: [newDeliverable, ...uploads],
        };
      });

      if (taskChanged) {
        await dbInstance.query(
          `UPDATE operations_tasks
           SET sub_tasks = $1::jsonb,
               last_recurring_date = $2::date,
               updated_at = NOW()
           WHERE id = $3`,
          [JSON.stringify(updatedSubTasks), todayDateStr, t.id]
        ).catch((err: any) => console.error("Recurrence update error for task", t.id, err));
      }
    }
      lastRecurringCheckAt = Date.now();
    } catch (err) {
      console.error("[processDailyRecurringTasksAndPenalties] Error:", err);
    } finally {
      recurringCheckInFlight = null;
    }
  })();
  return recurringCheckInFlight;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const search = url.searchParams.get("search")?.trim() || "";
    const status = url.searchParams.get("status")?.trim() || "";
    const tabStatusRaw = url.searchParams.get("tab_status")?.trim() || "";
    const urgency = url.searchParams.get("urgency")?.trim() || "";
    const clientId = url.searchParams.get("client_id")?.trim() || "";
    const employeeId = url.searchParams.get("employee_id")?.trim() || "";
    const scope = url.searchParams.get("scope")?.trim() || "";
    const isLite = url.searchParams.get("lite") === "1" || url.searchParams.get("lite") === "true";
    const limitParam = url.searchParams.get("limit");
    const limitNum = limitParam && /^\d+$/.test(limitParam) ? Math.max(1, Math.min(200, Number(limitParam))) : null;
    const offsetParam = url.searchParams.get("offset");
    const offsetNum = offsetParam && /^\d+$/.test(offsetParam) ? Math.max(0, Number(offsetParam)) : 0;

    await ensureFeatureSchema();
    if (!isLite && offsetNum === 0) {
      await processDailyRecurringTasksAndPenalties(db);
    }
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const taskColumns = isLite
      ? `id, title, client_id, client_name, institution_id, details,
         assigned_employee_id, assigned_employee_name, assigned_employee_role, assigned_employee_email,
         estimated_hours, logged_hours, deadline, status, urgency, sub_tasks,
         assigned_employees, created_by, project_for, company_name, start_date,
         project_leader_id, project_leader_name, assigned_clients, created_at, updated_at`
      : `*`;
    let query = `SELECT ${taskColumns} FROM operations_tasks WHERE 1=1`;
    const params: any[] = [];
    const userRole = (user as any)?.role || (user as any)?.role_code || "";
    const isSelfScope = employeeId === "me" || scope === "me";
    const allowedInstSet = new Set<number>();
    if (Array.isArray(user?.memberships)) {
      for (const m of user.memberships) {
        const mid = Number((m as any)?.institution_id);
        if (Number.isInteger(mid) && mid > 0) allowedInstSet.add(mid);
      }
    }
    for (const rawId of [(user as any)?.institution_id, (user as any)?.under_institution_id]) {
      const n = Number(rawId);
      if (Number.isInteger(n) && n > 0) allowedInstSet.add(n);
    }
    if (user?.id && !(isLite && isSelfScope)) {
      try {
        const [bpRes, ppRes, ipRes, imRes, upRes] = await Promise.all([
          db.query(`SELECT institution_profile_id FROM business_profiles WHERE user_id = $1 AND is_active = TRUE`, [user.id]).catch(() => ({ rows: [] as any[] })),
          db.query(`SELECT institution_profile_id FROM professional_profiles WHERE user_id = $1 AND is_active = TRUE`, [user.id]).catch(() => ({ rows: [] as any[] })),
          db.query(`SELECT id FROM institution_profiles WHERE created_by = $1 AND COALESCE(is_deleted, FALSE) = FALSE`, [user.id]).catch(() => ({ rows: [] as any[] })),
          db.query(`SELECT institution_id FROM institution_memberships WHERE user_id = $1 AND is_active = TRUE AND COALESCE(is_deleted, FALSE) = FALSE`, [user.id]).catch(() => ({ rows: [] as any[] })),
          db.query(`SELECT under_institution_id FROM user_profiles WHERE user_id = $1 LIMIT 1`, [user.id]).catch(() => ({ rows: [] as any[] })),
        ]);
        for (const r of bpRes.rows) {
          const n = Number(r.institution_profile_id);
          if (Number.isInteger(n) && n > 0) allowedInstSet.add(n);
        }
        for (const r of ppRes.rows) {
          const n = Number(r.institution_profile_id);
          if (Number.isInteger(n) && n > 0) allowedInstSet.add(n);
        }
        for (const r of ipRes.rows) {
          const n = Number(r.id);
          if (Number.isInteger(n) && n > 0) allowedInstSet.add(n);
        }
        for (const r of imRes.rows) {
          const n = Number(r.institution_id);
          if (Number.isInteger(n) && n > 0) allowedInstSet.add(n);
        }
        for (const r of upRes.rows) {
          const n = Number(r.under_institution_id);
          if (Number.isInteger(n) && n > 0) allowedInstSet.add(n);
        }
      } catch {}
    }
    const allowedInstIds = Array.from(allowedInstSet);
    const userInstId = allowedInstIds[0] ?? null;
    const isPlatform = Boolean(user && isPlatformAdminUser(user));
    const envInstRaw = String(
      process.env.INSTITUTION_ID ??
      process.env.NEXT_PUBLIC_INSTITUTION_ID ??
      process.env.DEFAULT_INSTITUTION_ID ??
      process.env.NEXT_PUBLIC_DEFAULT_INSTITUTION_ID ??
      process.env.TENANT_INSTITUTION_ID ??
      process.env.NEXT_PUBLIC_TENANT_INSTITUTION_ID ??
      process.env.INSTITUTION_PROFILE_ID ??
      ""
    ).trim().replace(/^['"]|['"]$/g, "");
    const envDefaultInstId = envInstRaw && !isNaN(Number(envInstRaw)) && Number(envInstRaw) > 0 ? Number(envInstRaw) : null;

    const requestedInstParam = url.searchParams.get("institution_id");
    let targetInstId: number | null = null;
    if (requestedInstParam !== null && requestedInstParam !== "" && requestedInstParam !== "all" && requestedInstParam !== "none") {
      const p = Number(requestedInstParam);
      if (Number.isInteger(p) && p > 0) {
        if (isPlatform || allowedInstIds.includes(p)) {
          targetInstId = p;
        } else {
          targetInstId = userInstId;
        }
      }
    } else if (requestedInstParam === "all") {
      targetInstId = isPlatform ? null : userInstId;
    } else if (requestedInstParam === "none") {
      targetInstId = isPlatform ? (envDefaultInstId || userInstId || null) : userInstId;
    } else if (userInstId) {
      targetInstId = userInstId;
    } else if (isPlatform) {
      const headerInstId = req.headers.get("x-institution-id");
      const parsedInstId = headerInstId ? Number(headerInstId) : null;
      if (Number.isInteger(parsedInstId) && (parsedInstId as number) > 0) {
        targetInstId = parsedInstId;
      } else if (envDefaultInstId) {
        targetInstId = envDefaultInstId;
      }
    } else if (envDefaultInstId) {
      targetInstId = envDefaultInstId;
    }
    if (!isPlatform && userInstId) {
      targetInstId = targetInstId && allowedInstIds.includes(targetInstId) ? targetInstId : userInstId;
    }
    const referer = req.headers.get("referer") || "";
    const isClientRoute = referer.includes("/client/") || referer.endsWith("/client") || url.pathname.includes("/client/");
    const isTaskManagementPage =
      referer.includes("/operations/tasks") ||
      referer.includes("/operations/work") ||
      referer.includes("/tasks") ||
      url.pathname.includes("/operations/tasks") ||
      url.pathname.includes("/operations/work") ||
      url.pathname.includes("/tasks");
    const isClient = !isTaskManagementPage && (userRole === "client" || user?.role_codes?.includes("client") || (user as any)?.roles?.some((r: any) => String(r).toLowerCase() === "client") || isClientRoute);

    const userEmailLowerForChat = String(user?.email || "").trim().toLowerCase();
    const [{ identity: workForIdentity, matchedInstitutionIds: workForInstIds }, { isStaffOfTargetOrg }, approvedChatReqRes, acceptedChatInvRes] = await Promise.all([
      resolveUserWorkForIdentity(db, user),
      checkIsBusinessStaffMember(db, user, targetInstId),
      user?.id
        ? db
            .query<{ task_id: number }>(
              `SELECT task_id FROM work_chat_access_requests WHERE user_id = $1 AND status = 'approved'`,
              [user.id]
            )
            .catch(() => ({ rows: [] as Array<{ task_id: number }> }))
        : Promise.resolve({ rows: [] as Array<{ task_id: number }> }),
      user?.id
        ? db
            .query<{ task_id: number }>(
              `SELECT task_id FROM work_chat_invites
               WHERE status = 'accepted'
                 AND (user_id = $1 OR ($2 <> '' AND LOWER(TRIM(COALESCE(email, ''))) = $2))`,
              [user.id, userEmailLowerForChat]
            )
            .catch(() => ({ rows: [] as Array<{ task_id: number }> }))
        : Promise.resolve({ rows: [] as Array<{ task_id: number }> }),
    ]);
    const workChatGrantedIds = new Set<number>(
      [
        ...approvedChatReqRes.rows.map((r) => Number(r.task_id)),
        ...acceptedChatInvRes.rows.map((r) => Number(r.task_id)),
      ].filter((n) => Number.isInteger(n) && n > 0)
    );
    const workChatGrantedIdArr = Array.from(workChatGrantedIds);
    const canCreateWork = Boolean(isPlatform || isStaffOfTargetOrg);
    const isExternalWorkForOnly = Boolean(user && !isPlatform && !isStaffOfTargetOrg);

    const effectiveEmployeeId = isSelfScope ? (user?.id ? String(user.id) : "") : employeeId;
    // Organization scoping:
    // - A business sees strictly works belonging to its own business (created by its owner or staff).
    // - External Work For users (Client / Vendor / Patient / Student) see only Works of their organization assigned to them.
    const defaultScopedInstId = targetInstId || envDefaultInstId || 1;
    if (isExternalWorkForOnly || isClient) {
      const orgScopeIds = Array.from(
        new Set(
          [
            ...(targetInstId ? [targetInstId] : []),
            ...allowedInstIds,
            ...workForInstIds,
          ].filter((n) => Number.isInteger(n) && n > 0)
        )
      );
      if (orgScopeIds.length > 0) {
        params.push(orgScopeIds);
        query += ` AND operations_tasks.institution_id = ANY($${params.length}::int[])`;
      } else if (userInstId) {
        params.push(userInstId);
        query += ` AND operations_tasks.institution_id = $${params.length}`;
      }
    }
    if (isSelfScope && !isClient && !isExternalWorkForOnly && targetInstId && requestedInstParam && requestedInstParam !== "all") {
      params.push(targetInstId);
      const instIdx = params.length;
      query += ` AND (
        operations_tasks.institution_id = $${instIdx}
        OR (operations_tasks.institution_id IS NULL AND operations_tasks.created_by IN (
          SELECT im.user_id FROM institution_memberships im
          WHERE im.institution_id = $${instIdx} AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE
          UNION
          SELECT bp.user_id FROM business_profiles bp
          WHERE bp.institution_profile_id = $${instIdx} AND COALESCE(bp.is_active, TRUE) = TRUE
          UNION
          SELECT ip.created_by FROM institution_profiles ip
          WHERE ip.id = $${instIdx} AND ip.created_by IS NOT NULL
        ))
      )`;
    }
    if (!isSelfScope && !isClient && !isExternalWorkForOnly) {
      if (!isPlatform) {
        if (requestedInstParam === "all" && allowedInstIds.length > 1) {
          params.push(allowedInstIds);
          const arrIdx = params.length;
          query += ` AND (
            operations_tasks.institution_id = ANY($${arrIdx}::int[])
            OR (operations_tasks.institution_id IS NULL AND operations_tasks.created_by IN (
              SELECT im.user_id FROM institution_memberships im
              WHERE im.institution_id = ANY($${arrIdx}::int[]) AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE
              UNION
              SELECT bp.user_id FROM business_profiles bp
              WHERE bp.institution_profile_id = ANY($${arrIdx}::int[]) AND COALESCE(bp.is_active, TRUE) = TRUE
              UNION
              SELECT ip.created_by FROM institution_profiles ip
              WHERE ip.id = ANY($${arrIdx}::int[]) AND ip.created_by IS NOT NULL
            ))
          )`;
        } else if (targetInstId) {
          params.push(targetInstId);
          const instIdx = params.length;
          query += ` AND (
            operations_tasks.institution_id = $${instIdx}
            OR (operations_tasks.institution_id IS NULL AND operations_tasks.created_by IN (
              SELECT im.user_id FROM institution_memberships im
              WHERE im.institution_id = $${instIdx} AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE
              UNION
              SELECT bp.user_id FROM business_profiles bp
              WHERE bp.institution_profile_id = $${instIdx} AND COALESCE(bp.is_active, TRUE) = TRUE
              UNION
              SELECT ip.created_by FROM institution_profiles ip
              WHERE ip.id = $${instIdx} AND ip.created_by IS NOT NULL
            ))
          )`;
        } else if (user?.id) {
          params.push(String(user.id));
          const uidIdx = params.length;
          query += ` AND (
            operations_tasks.created_by = $${uidIdx}::int
            OR operations_tasks.assigned_employee_id::text = $${uidIdx}
            OR operations_tasks.project_leader_id = $${uidIdx}::int
            OR EXISTS (
              SELECT 1 FROM jsonb_array_elements(COALESCE(operations_tasks.assigned_employees, '[]'::jsonb)) elem
              WHERE elem->>'id' = $${uidIdx} OR elem->>'employee_id' = $${uidIdx} OR elem->>'user_id' = $${uidIdx}
            )
          )`;
        } else {
          query += ` AND FALSE`;
        }
      } else if (targetInstId) {
        params.push(targetInstId);
        query += ` AND operations_tasks.institution_id = $${params.length}`;
      } else if (requestedInstParam === "none" || (isPlatform && requestedInstParam !== "all")) {
        query += ` AND (institution_id = ${defaultScopedInstId} OR institution_id IS NULL)`;
      }
    }
    if (search) {
      params.push(`%${search}%`);
      query += ` AND (
        title ILIKE $${params.length}
        OR client_name ILIKE $${params.length}
        OR assigned_employee_name ILIKE $${params.length}
        OR details ILIKE $${params.length}
        OR assigned_employees::text ILIKE $${params.length}
        OR EXISTS (
          SELECT 1 FROM clients c 
          WHERE c.id = operations_tasks.client_id 
            AND (c.name ILIKE $${params.length} OR c.company_name ILIKE $${params.length})
        )
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(COALESCE(sub_tasks, '[]'::jsonb)) elem 
          WHERE elem->>'title' ILIKE $${params.length}
        )
      )`;
    }
    if (status && status !== "all") {
      params.push(status);
      const sParam = params.length;
      query += ` AND (
        status = $${sParam}
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(COALESCE(sub_tasks, '[]'::jsonb)) elem 
          WHERE elem->>'status' = $${sParam}
        )
      )`;
    }
    if (urgency && urgency !== "all") {
      params.push(urgency);
      query += ` AND urgency = $${params.length}`;
    }

    let allClientIds: number[] = [];
    if (isClient && user) {
      const clientMatch = await db.query(
        `SELECT id, name, company_name, email, phone FROM clients WHERE user_id = $1 OR (email IS NOT NULL AND lower(email) = lower($2)) OR (phone IS NOT NULL AND phone = $3)`,
        [user.id, user.email || "", user.phone || ""]
      );
      const matchedClientIds = clientMatch.rows.map((r: any) => Number(r.id)).filter(Boolean);
      allClientIds = Array.from(new Set([...matchedClientIds, Number(user.id)]));
      const clientNames = Array.from(new Set(
        clientMatch.rows.flatMap((r: any) => [r.name, r.company_name])
          .concat([(user as any)?.full_name, (user as any)?.name])
          .filter(Boolean)
          .map((n: string) => n.trim().toLowerCase())
      ));

      const clientIdsToQuery = (allClientIds.length > 0) ? allClientIds : [-1];
      params.push(clientIdsToQuery);
      const clientIdsParam = params.length;
      params.push(Number(user.id));
      const userIdParam = params.length;
      params.push((user.email || "").toLowerCase().trim());
      const userEmailParam = params.length;
      params.push(clientNames.length > 0 ? clientNames : ["__none__"]);
      const clientNamesParam = params.length;
      params.push(workChatGrantedIdArr.length > 0 ? workChatGrantedIdArr : [-1]);
      const workChatGrantedParam = params.length;
      params.push(String(user.id));
      const userIdStrParam = params.length;

      // In client portal or for client role: include works linked to client OR approved in Work Chat
      query += ` AND (
        id = ANY($${workChatGrantedParam}::int[])
        OR client_id = ANY($${clientIdsParam}::int[])
        OR created_by = $${userIdParam}
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(COALESCE(assigned_employees, '[]'::jsonb)) ae
          WHERE ae->>'id' = $${userIdStrParam} OR ae->>'user_id' = $${userIdStrParam} OR ae->>'employee_id' = $${userIdStrParam}
        )
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(COALESCE(assigned_clients, '[]'::jsonb)) elem 
          WHERE (
            ((elem->>'id') ~ '^[0-9]+$' AND (elem->>'id')::int = ANY($${clientIdsParam}::int[]))
            OR ((elem->>'user_id') ~ '^[0-9]+$' AND (elem->>'user_id')::int = $${userIdParam})
            OR ($${userEmailParam} != '' AND lower(COALESCE(elem->>'email', '')) = $${userEmailParam})
            OR (lower(COALESCE(elem->>'name', '')) = ANY($${clientNamesParam}::text[]))
            OR (lower(COALESCE(elem->>'company_name', '')) = ANY($${clientNamesParam}::text[]))
          )
        )
        OR (client_name IS NOT NULL AND lower(client_name) = ANY($${clientNamesParam}::text[]))
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(COALESCE(sub_tasks, '[]'::jsonb)) st
          WHERE (
            ((st->>'client_id') ~ '^[0-9]+$' AND (st->>'client_id')::int = ANY($${clientIdsParam}::int[]))
            OR EXISTS (
              SELECT 1 FROM jsonb_array_elements(COALESCE(st->'uploads', '[]'::jsonb)) up
              WHERE (up->>'uploaded_by_id') ~ '^[0-9]+$' AND (up->>'uploaded_by_id')::int = $${userIdParam}
            )
          )
        )
      )`;

      if (clientId && clientId !== "all") {
        params.push(clientId);
        query += ` AND (
          client_id = $${params.length}
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(assigned_clients, '[]'::jsonb)) elem 
            WHERE (elem->>'id')::int = $${params.length}
          )
        )`;
      }
    } else {
      if (clientId && clientId !== "all") {
        params.push(clientId);
        query += ` AND (
          client_id = $${params.length}
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(assigned_clients, '[]'::jsonb)) elem 
            WHERE (elem->>'id')::int = $${params.length}
          )
        )`;
      }
      if (isSelfScope && user?.id) {
        const empId = effectiveEmployeeId || String(user.id);
        params.push(empId);
        const uidParam = params.length;
        const userEmailLower = (user.email || "").toLowerCase().trim();
        let emailSqlSub = "";
        let emailSqlEmp = "";
        if (userEmailLower) {
          params.push(userEmailLower);
          const emailParam = params.length;
          emailSqlSub = `
               OR LOWER(COALESCE(elem->>'assigned_employee_email', '')) = $${emailParam}
               OR EXISTS (
                 SELECT 1 FROM jsonb_array_elements(
                   CASE WHEN jsonb_typeof(elem->'assigned_employees') = 'array' THEN elem->'assigned_employees' ELSE '[]'::jsonb END
                 ) st_em
                 WHERE LOWER(COALESCE(st_em->>'email', '')) = $${emailParam}
               )`;
          emailSqlEmp = `
               OR LOWER(COALESCE(ae->>'email', '')) = $${emailParam}`;
        }
        query += ` AND (
          assigned_employee_id::text = $${uidParam}
          OR project_leader_id = $${uidParam}::int
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(sub_tasks, '[]'::jsonb)) elem 
            WHERE elem->>'assigned_employee_id' = $${uidParam}
               OR elem->>'started_by_id' = $${uidParam}
               OR string_to_array(regexp_replace(COALESCE(elem->>'assigned_staff_ids', ''), '\\s+', '', 'g'), ',') @> ARRAY[$${uidParam}]::text[]
               OR EXISTS (
                 SELECT 1 FROM jsonb_array_elements(
                   CASE WHEN jsonb_typeof(elem->'assigned_employees') = 'array' THEN elem->'assigned_employees' ELSE '[]'::jsonb END
                 ) st_emp
                 WHERE st_emp->>'id' = $${uidParam}
                    OR st_emp->>'user_id' = $${uidParam}
                    OR st_emp->>'employee_id' = $${uidParam}
               )${emailSqlSub}
          )
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(assigned_employees) = 'array' THEN assigned_employees ELSE '[]'::jsonb END
            ) ae
            WHERE ae->>'id' = $${uidParam}
               OR ae->>'employee_id' = $${uidParam}
               OR ae->>'user_id' = $${uidParam}
               OR (jsonb_typeof(ae) IN ('number', 'string') AND ae #>> '{}' = $${uidParam})${emailSqlEmp}
          )
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(assigned_clients) = 'array' THEN assigned_clients ELSE '[]'::jsonb END
            ) ac
            WHERE ac->>'user_id' = $${uidParam} OR ac->>'id' = $${uidParam}
          )
        )`;
      } else if (effectiveEmployeeId && effectiveEmployeeId !== "all") {
        params.push(effectiveEmployeeId);
        const empParam = params.length;
        query += ` AND (
          assigned_employee_id::text = $${empParam}
          OR created_by = $${empParam}::int
          OR project_leader_id = $${empParam}::int
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(sub_tasks, '[]'::jsonb)) elem 
            WHERE elem->>'assigned_employee_id' = $${empParam}
               OR elem->>'started_by_id' = $${empParam}
               OR string_to_array(regexp_replace(COALESCE(elem->>'assigned_staff_ids', ''), '\\s+', '', 'g'), ',') @> ARRAY[$${empParam}]::text[]
               OR EXISTS (
                 SELECT 1 FROM jsonb_array_elements(
                   CASE WHEN jsonb_typeof(elem->'assigned_employees') = 'array' THEN elem->'assigned_employees' ELSE '[]'::jsonb END
                 ) st_emp
                 WHERE st_emp->>'id' = $${empParam}
                    OR st_emp->>'user_id' = $${empParam}
                    OR st_emp->>'employee_id' = $${empParam}
               )
          )
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(assigned_employees) = 'array' THEN assigned_employees ELSE '[]'::jsonb END
            ) ae
            WHERE ae->>'id' = $${empParam}
               OR ae->>'employee_id' = $${empParam}
               OR ae->>'user_id' = $${empParam}
               OR (jsonb_typeof(ae) IN ('number', 'string') AND ae #>> '{}' = $${empParam})
          )
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(assigned_clients) = 'array' THEN assigned_clients ELSE '[]'::jsonb END
            ) ac
            WHERE ac->>'user_id' = $${empParam} OR ac->>'id' = $${empParam}
          )
        )`;
      }
    }
    query += ` ORDER BY 
      CASE urgency
        WHEN 'urgent' THEN 1
        WHEN 'high' THEN 2
        WHEN 'medium' THEN 3
        WHEN 'low' THEN 4
        ELSE 5
      END ASC,
      deadline ASC NULLS LAST,
      id DESC`;
    const res = await db.query(query, params);
    let tasks = res.rows;
    if (isExternalWorkForOnly || isClient) {
      tasks = tasks.filter((t: any) => {
        if (workChatGrantedIds.has(Number(t.id))) return true;
        if (user?.id && Number(t.created_by) === Number(user.id)) return true;
        if (isTaskAssignedInWorkFor(t, workForIdentity)) return true;
        if (Array.isArray(t.sub_tasks) && t.sub_tasks.some((st: any) => doesUserMatchSubtask(st, user?.id, user?.email, workForIdentity))) {
          return true;
        }
        if (Array.isArray(t.assigned_employees) && t.assigned_employees.some((e: any) => Number(e?.id || e?.user_id) === Number(user?.id))) {
          return true;
        }
        return false;
      });
    }
    let clientsRows: any[] = [];
    let workForOptionsRows: any[] = [];
    let finalStaffList: any[] = [];
    if (!isLite) {
      // Fetch Work For options (Clients, Vendors, Patients, Students) scoped to logged-in user's business ID
      const effectivePickerInstId = targetInstId || userInstId || workForInstIds[0] || null;
      const includeAllPlatform = Boolean(isPlatform && !targetInstId);
      const { people: workForPeople, clientsOnly } = await fetchBusinessWorkForPeople(
        db,
        effectivePickerInstId,
        includeAllPlatform
      );
      workForOptionsRows = (isClient || isExternalWorkForOnly) && user
        ? workForPeople.filter((p) =>
            (p.user_id && Number(p.user_id) === Number(user.id)) ||
            (p.entity_type === "client" && workForIdentity.clientIds.includes(Number(p.entity_id))) ||
            (p.entity_type === "vendor" && workForIdentity.vendorIds.includes(Number(p.entity_id))) ||
            (p.entity_type === "patient" && workForIdentity.patientIds.includes(Number(p.entity_id))) ||
            (p.entity_type === "student" && workForIdentity.studentIds.includes(Number(p.entity_id)))
          )
        : workForPeople;
      clientsRows = (isClient || isExternalWorkForOnly) && user
        ? clientsOnly.filter((c: any) => workForIdentity.clientIds.includes(Number(c.id)) || Number(c.resolved_user_id) === Number(user.id))
        : clientsOnly;

      // Fetch list of staff/employees for picker strictly filtered to staff belonging to the active organization/platform
      const staffRes = await db.query(
      `
        WITH staff_members AS (
          SELECT DISTINCT ON (u.id)
            u.id,
            COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) AS name,
            u.email,
            u.phone,
            CASE
              WHEN EXISTS (SELECT 1 FROM business_profiles bp WHERE bp.user_id = u.id AND bp.is_active = TRUE) THEN 'Business Owner'
              WHEN r.code = 'institution_admin' THEN 'Business Owner'
              ELSE COALESCE(d.name, r.name, r.code, 'Staff Member')
            END AS role,
            COALESCE(r.code, 'staff') AS role_code,
            COALESCE(
              (SELECT bp.name FROM business_profiles bp WHERE bp.user_id = u.id AND bp.is_active = TRUE LIMIT 1),
              (SELECT ip.name FROM institution_profiles ip WHERE ip.id = COALESCE(im.institution_id, up.under_institution_id, $1::int) LIMIT 1),
              ''
            ) AS business_name
          FROM users u
          LEFT JOIN institution_memberships im ON im.user_id = u.id AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE
          LEFT JOIN user_roles ur ON ur.user_id = u.id
          LEFT JOIN roles r ON r.id = COALESCE(im.role_id, ur.role_id)
          LEFT JOIN user_profiles up ON up.user_id = u.id
          LEFT JOIN designations d ON d.id = up.designation_id
          WHERE COALESCE(u.is_deleted, FALSE) = FALSE
            AND (
              -- If targetInstId is provided (from query param or env), include staff or business owners belonging to that institution
              ($1::int IS NOT NULL AND (
                im.institution_id = $1::int 
                OR up.under_institution_id = $1::int
                OR EXISTS (
                  SELECT 1 FROM business_profiles bp 
                  WHERE bp.user_id = u.id AND (bp.institution_profile_id = $1::int OR bp.id = $1::int)
                )
                OR EXISTS (
                  SELECT 1 FROM institution_profiles ip
                  WHERE ip.id = $1::int AND ip.created_by = u.id
                )
              ))
              -- If no targetInstId (platform scope), include platform staff and all registered business owners
              OR ($1::int IS NULL AND (
                r.code IN ('platform_admin', 'super_admin', 'admin', 'platform_staff', 'accountant', 'head_of_operations')
                OR r.scope_id = 1
                OR EXISTS (SELECT 1 FROM business_profiles bp WHERE bp.user_id = u.id AND bp.is_active = TRUE)
              ))
            )
            -- Exclude purely non-staff users (students, parents, drivers, external clients) UNLESS they are a business owner / institution admin
            AND (
              EXISTS (SELECT 1 FROM business_profiles bp WHERE bp.user_id = u.id AND bp.is_active = TRUE)
              OR r.code IN ('institution_admin', 'business_owner', 'director', 'principal', 'branch_manager', 'head_of_operations', 'platform_admin')
              OR (
                LOWER(COALESCE(r.code, '')) NOT IN ('student', 'guardian', 'parent', 'client', 'driver')
                AND LOWER(COALESCE(r.name, '')) NOT IN ('student', 'guardian', 'parent', 'client', 'driver')
                AND LOWER(COALESCE(d.name, '')) NOT IN ('student', 'guardian', 'parent', 'client', 'driver')
              )
            )
          ORDER BY u.id, 
            CASE 
              WHEN EXISTS (SELECT 1 FROM business_profiles bp WHERE bp.user_id = u.id AND bp.is_active = TRUE) THEN 0
              WHEN r.code = 'business_owner' THEN 1
              WHEN r.code = 'institution_admin' THEN 2
              WHEN r.code = 'head_of_operations' THEN 3
              WHEN r.code = 'platform_admin' THEN 4
              ELSE 5 
            END
        )
        SELECT * FROM staff_members ORDER BY 
          CASE WHEN role = 'Business Owner' THEN 0 ELSE 1 END,
          name ASC;
      `,
      [targetInstId || envDefaultInstId || null]
    );

      finalStaffList = [...staffRes.rows];
    const targetLookupInst = targetInstId || userInstId;
    if (targetLookupInst) {
      try {
        const ownerRes = await db.query(`
          SELECT 
            u.id,
            COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) AS name,
            u.email,
            u.phone,
            'Business Owner' AS role,
            'institution_admin' AS role_code,
            COALESCE(
              (SELECT bp.name FROM business_profiles bp WHERE bp.user_id = u.id AND bp.is_active = TRUE LIMIT 1),
              ip.name,
              ''
            ) AS business_name
          FROM users u
          LEFT JOIN institution_profiles ip ON ip.id = $1::int
          WHERE (
            u.id = ip.created_by
            OR EXISTS (
              SELECT 1 FROM business_profiles bp 
              WHERE bp.user_id = u.id AND (bp.institution_profile_id = $1::int OR bp.id = $1::int) AND bp.is_active = TRUE
            )
          )
          LIMIT 1
        `, [targetLookupInst]);
        if (ownerRes.rows.length > 0) {
          const bo = ownerRes.rows[0];
          const idx = finalStaffList.findIndex((s: any) => String(s.id) === String(bo.id));
          if (idx >= 0) {
            finalStaffList[idx] = { ...finalStaffList[idx], ...bo, role: 'Business Owner' };
          } else {
            finalStaffList.unshift(bo);
          }
        }
      } catch {}
    }

    finalStaffList.sort((a, b) => {
      if (a.role === 'Business Owner' && b.role !== 'Business Owner') return -1;
      if (b.role === 'Business Owner' && a.role !== 'Business Owner') return 1;
      return (a.name || '').localeCompare(b.name || '');
    });
    // Auto-seed sample tasks ONLY if table is completely empty and requester is an admin
    const canManageAllTasks = Boolean(user && (
      isPlatformAdminUser(user) ||
      isInstitutionAdminUser(user) ||
      (user as any)?.role_codes?.some((r: string) => ["platform_admin", "superadmin", "super_admin", "admin", "institution_admin"].includes(String(r).toLowerCase())) ||
      hasPermission(user, "operations.tasks.manage", { institutionId: targetInstId || undefined })
    ));
    if (canManageAllTasks && !search && (!status || status === "all") && (!urgency || urgency === "all")) {
      const countCheck = await db.query(`SELECT COUNT(*) as c FROM operations_tasks`);
      if (parseInt(countCheck.rows[0]?.c || "0") === 0) {
        const sampleStaff = staffRes.rows[0] || { id: 1, name: "Admin Lead", role: "platform_admin", email: "admin@edubird.net" };
        const sampleClient = clientsRows[0] || { id: 1, name: "Apex Global Technologies" };
        const sampleTasks = [
          {
            title: "Corporate AWS & Cloud Batch Setup & Curriculum Alignment",
            client_id: sampleClient.id,
            client_name: sampleClient.name,
            price: 45000.00,
            details: "Configure AWS training modules, sandbox environment accounts, and scheduling for 50 corporate engineers.",
            assigned_employee_id: sampleStaff.id,
            assigned_employee_name: sampleStaff.name,
            assigned_employee_role: sampleStaff.role || "Staff Lead",
            assigned_employee_email: sampleStaff.email || "staff@edubird.net",
            estimated_hours: 24,
            logged_hours: 12,
            deadline: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
            status: "in_progress",
            urgency: "urgent",
          },
          {
            title: "Student Hostel Verification & Meal Plan Quality Audit",
            client_id: clientsRows[1]?.id || sampleClient.id,
            client_name: clientsRows[1]?.name || "Metro Student Living",
            price: 18500.00,
            details: "Conduct on-site hygiene check and safety inspection for newly onboarded PG branch in Mahmoorganj.",
            assigned_employee_id: sampleStaff.id,
            assigned_employee_name: sampleStaff.name,
            assigned_employee_role: sampleStaff.role || "Operations Officer",
            assigned_employee_email: sampleStaff.email || "staff@edubird.net",
            estimated_hours: 16,
            logged_hours: 4,
            deadline: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
            status: "pending",
            urgency: "high",
          },
          {
            title: "Entrance Exam Mock Test Paper Review & Answer Key Verification",
            client_id: clientsRows[2]?.id || sampleClient.id,
            client_name: clientsRows[2]?.name || "Bright Futures Trust",
            details: "Quality check 500 questions across Physics, Chemistry, and Math for the upcoming state scholarship mock test.",
            assigned_employee_id: sampleStaff.id,
            assigned_employee_name: sampleStaff.name,
            assigned_employee_role: sampleStaff.role || "Senior Academic Staff",
            assigned_employee_email: sampleStaff.email || "staff@edubird.net",
            estimated_hours: 30,
            logged_hours: 30,
            deadline: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
            status: "completed",
            urgency: "medium",
          }
        ];
        for (const t of sampleTasks) {
          await db.query(
            `INSERT INTO operations_tasks (
              title, client_id, client_name, price, details, assigned_employee_id, assigned_employee_name,
              assigned_employee_role, assigned_employee_email, estimated_hours, logged_hours, deadline,
              status, urgency, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW(), NOW())`,
            [
              t.title, t.client_id, t.client_name, t.price, t.details, t.assigned_employee_id, t.assigned_employee_name,
              t.assigned_employee_role, t.assigned_employee_email, t.estimated_hours, t.logged_hours, t.deadline,
              t.status, t.urgency
            ]
          );
        }
          const seeded = await db.query(`SELECT * FROM operations_tasks ORDER BY id DESC`);
          tasks = seeded.rows;
        }
      }
    }
    // Check if requester is platform admin / institution admin / head of operations
    const userRoleCodes: string[] = Array.isArray((user as any)?.role_codes)
      ? (user as any).role_codes
      : [(user as any)?.role || (user as any)?.primary_role || ""].filter(Boolean);
    const hasLeaderRole = userRoleCodes.some((r: string) =>
      ["leader", "project_leader", "team_leader", "head_of_operations"].includes(String(r).toLowerCase())
    );
    const isBusinessOwnerOrAdmin = Boolean(user && (
      isPlatformAdminUser(user) ||
      isInstitutionAdminUser(user) ||
      userRoleCodes.some((r: string) => [
        "platform_admin", "superadmin", "super_admin", "admin",
        "institution_admin", "business_owner", "professional_provider",
        "school_owner", "college_owner", "university_owner", "director", "principal"
      ].includes(String(r).toLowerCase()))
    ));
    const isUserPlatformAdmin = Boolean(isBusinessOwnerOrAdmin || (user && (
      userRoleCodes.some((r: string) => String(r).toLowerCase() === "head_of_operations") ||
      hasPermission(user, "operations.tasks.manage", { institutionId: targetInstId || undefined })
    )));
    const currentUserIdStr = user?.id ? String(user.id) : "";
    const currentUserNameLower = (user?.full_name || (user as any)?.name || "").toLowerCase().trim();
    const currentUserEmailLower = (user?.email || "").toLowerCase().trim();

    const isWorkAssignedToStaffMember = (t: any) => {
      if (!user?.id) return false;
      if (t.created_by && String(t.created_by) === currentUserIdStr) return true;
      if (t.project_leader_id && String(t.project_leader_id) === currentUserIdStr) return true;
      if (t.project_leader_email && currentUserEmailLower && String(t.project_leader_email).toLowerCase().trim() === currentUserEmailLower) return true;
      if (t.assigned_employee_id && String(t.assigned_employee_id) === currentUserIdStr) return true;
      if (t.assigned_employee_email && currentUserEmailLower && String(t.assigned_employee_email).toLowerCase().trim() === currentUserEmailLower) return true;
      if (Array.isArray(t.assigned_employees) && t.assigned_employees.some((e: any) =>
        (e?.id && String(e.id) === currentUserIdStr) ||
        (e?.employee_id && String(e.employee_id) === currentUserIdStr) ||
        (e?.user_id && String(e.user_id) === currentUserIdStr) ||
        (currentUserEmailLower && e?.email && String(e.email).toLowerCase().trim() === currentUserEmailLower)
      )) return true;
      if (isTaskAssignedInWorkFor(t, workForIdentity)) return true;
      if (Array.isArray(t.sub_tasks) && t.sub_tasks.some((st: any) => {
        if (st?.started_by_id && String(st.started_by_id) === currentUserIdStr) return true;
        if (doesUserMatchSubtask(st, user?.id, user?.email, workForIdentity)) return true;
        if (typeof st?.assigned_staff_ids === "string" && st.assigned_staff_ids.split(",").map((x: string) => x.trim()).includes(currentUserIdStr)) return true;
        return false;
      })) return true;
      return false;
    };

    // Staff can see all works of their business, but tasks (sub_tasks) are visible ONLY for works assigned to them.
    // Also resolve external/non-team participants who joined via approved share link or chatted on the work as clients.
    const sharedClientsByTask = new Map<
      number,
      Array<{ id: number; name: string; email?: string | null; source: "link_approved" | "chat" }>
    >();
    if (!isLite && tasks.length > 0) {
      const taskIds = tasks.map((t: any) => Number(t.id)).filter((id: number) => Number.isInteger(id) && id > 0);
      if (taskIds.length > 0) {
        try {
          const [approvedReqRes, chatMsgRes] = await Promise.all([
            db
              .query<{
                task_id: number;
                user_id: number;
                user_name: string | null;
                user_email: string | null;
                user_role: string | null;
              }>(
                `SELECT r.task_id, r.user_id, COALESCE(NULLIF(TRIM(u.full_name), ''), r.user_name, u.email) AS user_name,
                        COALESCE(u.email, r.user_email) AS user_email, r.user_role
                 FROM work_chat_access_requests r
                 LEFT JOIN users u ON u.id = r.user_id
                 WHERE r.task_id = ANY($1::int[]) AND r.status = 'approved'`,
                [taskIds]
              )
              .catch(() => ({ rows: [] as any[] })),
            db
              .query<{
                task_id: number;
                sender_id: number | null;
                sender_name: string | null;
                sender_role: string | null;
                sender_email: string | null;
              }>(
                `SELECT DISTINCT ON (m.task_id, COALESCE(m.sender_id, 0), LOWER(TRIM(COALESCE(m.sender_name, ''))))
                        m.task_id,
                        m.sender_id,
                        COALESCE(NULLIF(TRIM(u.full_name), ''), m.sender_name, u.email) AS sender_name,
                        m.sender_role,
                        u.email AS sender_email
                 FROM work_chat_messages m
                 LEFT JOIN users u ON u.id = m.sender_id AND m.sender_id > 0
                 WHERE m.task_id = ANY($1::int[])
                   AND COALESCE(NULLIF(TRIM(m.sender_name), ''), u.full_name, u.email, '') <> ''
                   AND m.message NOT LIKE 'Task "%'
                   AND m.message NOT LIKE 'Deliverable "%'
                   AND m.message NOT LIKE 'Added deliverable:%'
                   AND m.message NOT LIKE 'Created task:%'`,
                [taskIds]
              )
              .catch(() => ({ rows: [] as any[] })),
          ]);

          const getTeamSets = (t: any) => {
            const teamIds = new Set<string>();
            const teamNames = new Set<string>();
            const addId = (v: unknown) => {
              if (v !== null && v !== undefined && String(v).trim() !== "") {
                teamIds.add(String(v).trim());
              }
            };
            const addName = (v: unknown) => {
              if (typeof v === "string" && v.trim()) {
                teamNames.add(v.trim().toLowerCase());
              }
            };
            addId(t.created_by);
            addId(t.project_leader_id);
            addName(t.project_leader_name);
            addId(t.assigned_employee_id);
            addName(t.assigned_employee_name);
            if (Array.isArray(t.assigned_employees)) {
              for (const e of t.assigned_employees) {
                addId(e?.id ?? e?.employee_id ?? e?.user_id);
                addName(e?.name);
              }
            }
            if (Array.isArray(t.sub_tasks)) {
              for (const st of t.sub_tasks) {
                addId(st?.assigned_employee_id);
                addName(st?.assigned_employee_name);
                if (Array.isArray(st?.assigned_employees)) {
                  for (const e of st.assigned_employees) {
                    addId(e?.id ?? e?.employee_id ?? e?.user_id);
                    addName(e?.name);
                  }
                }
                if (typeof st?.assigned_staff_ids === "string") {
                  for (const sid of st.assigned_staff_ids.split(",")) {
                    addId(sid);
                  }
                }
              }
            }
            return { teamIds, teamNames };
          };

          const taskById = new Map<number, any>();
          for (const t of tasks) taskById.set(Number(t.id), t);

          const addSharedClient = (
            taskId: number,
            entry: { id: number; name: string; email?: string | null; source: "link_approved" | "chat" }
          ) => {
            const cleanName = entry.name.trim();
            if (!cleanName || cleanName.toLowerCase() === "system") return;
            const list = sharedClientsByTask.get(taskId) || [];
            const exists = list.some(
              (c) =>
                (entry.id > 0 && c.id === entry.id) ||
                c.name.toLowerCase() === cleanName.toLowerCase()
            );
            if (!exists) {
              list.push({ ...entry, name: cleanName });
              sharedClientsByTask.set(taskId, list);
            }
          };

          for (const r of approvedReqRes.rows) {
            const t = taskById.get(Number(r.task_id));
            if (!t) continue;
            const { teamIds } = getTeamSets(t);
            const uid = Number(r.user_id || 0);
            if (uid > 0 && teamIds.has(String(uid))) continue;
            addSharedClient(Number(r.task_id), {
              id: uid,
              name: String(r.user_name || r.user_email || `User #${uid}`),
              email: r.user_email || null,
              source: "link_approved",
            });
          }

          for (const m of chatMsgRes.rows) {
            const t = taskById.get(Number(m.task_id));
            if (!t) continue;
            const { teamIds, teamNames } = getTeamSets(t);
            const sid = Number(m.sender_id || 0);
            const sName = String(m.sender_name || "").trim();
            if (sid > 0 && teamIds.has(String(sid))) continue;
            if (sid === 0 && sName && teamNames.has(sName.toLowerCase())) continue;
            addSharedClient(Number(m.task_id), {
              id: sid,
              name: sName || m.sender_email || "Client Guest",
              email: m.sender_email || null,
              source: "chat",
            });
          }
        } catch {
          // Non-fatal if work_chat tables have not been initialized yet
        }
      }
    }

    const doesSubtaskBelongToCurrentUser = (st: any) =>
      Boolean(
        user?.id &&
          (doesUserMatchSubtask(st, user.id, user.email, workForIdentity) ||
            (st?.started_by_id && String(st.started_by_id) === currentUserIdStr) ||
            (typeof st?.assigned_staff_ids === "string" &&
              st.assigned_staff_ids
                .split(",")
                .map((x: string) => x.trim())
                .includes(currentUserIdStr)))
      );

    // Mask task prices for staff members who are NOT the project leader and NOT business/platform admin.
    const sanitizedTasks = tasks
      .map((t: any) => {
        const isWorkForMember = isTaskAssignedInWorkFor(t, workForIdentity) || workChatGrantedIds.has(Number(t.id));
        const canViewTasks = isBusinessOwnerOrAdmin || isClient || isWorkForMember || isWorkAssignedToStaffMember(t);
        const canEditWork = isBusinessOwnerOrAdmin || (!isExternalWorkForOnly && canCreateWork);
        const isTaskLeader = hasLeaderRole || Boolean(user && (
          (t.project_leader_id && String(t.project_leader_id) === currentUserIdStr) ||
          (t.project_leader_name && currentUserNameLower && t.project_leader_name.toLowerCase().trim() === currentUserNameLower) ||
          (t.project_leader_email && currentUserEmailLower && t.project_leader_email.toLowerCase().trim() === currentUserEmailLower)
        ));
        const canSeePrice = isUserPlatformAdmin || isTaskLeader;
        const rawSubs = Array.isArray(t.sub_tasks) ? t.sub_tasks : [];
        const getSubTs = (st: any): number => {
          if (st?.created_at) {
            const parsed = Date.parse(String(st.created_at));
            if (Number.isFinite(parsed)) return parsed;
          }
          const m = String(st?.id || "").match(/^(?:sub|st|task)_(\d{13})(?:_|$)/);
          if (m) return Number(m[1]) || 0;
          return 0;
        };
        const sortUploadsNewestFirst = (st: any) => {
          if (!Array.isArray(st?.uploads) || st.uploads.length <= 1) return st;
          const sortedUploads = [...st.uploads].sort((a: any, b: any) => {
            const ta = Date.parse(String(a?.uploaded_at || ""));
            const tb = Date.parse(String(b?.uploaded_at || ""));
            if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta;
            return 0;
          });
          return { ...st, uploads: sortedUploads };
        };
        const orderedSubs = [...rawSubs]
          .map(sortUploadsNewestFirst)
          .sort((a: any, b: any) => {
            const ta = getSubTs(a);
            const tb = getSubTs(b);
            if (ta !== tb) return tb - ta;
            return 0;
          });
        const scopedOrderedSubs = isSelfScope
          ? orderedSubs.filter(doesSubtaskBelongToCurrentUser)
          : orderedSubs;
        const visibleSubs = canViewTasks
          ? (canSeePrice ? scopedOrderedSubs : scopedOrderedSubs.map((st: any) => ({ ...st, price: null })))
          : [];
        return {
          ...t,
          shared_clients: sharedClientsByTask.get(Number(t.id)) || [],
          can_view_tasks: canViewTasks,
          can_edit_work: canEditWork,
          is_work_for_assignee: isWorkForMember,
          hidden_tasks_count: canViewTasks ? 0 : scopedOrderedSubs.length,
          ...(canSeePrice ? {} : { price: null, cost: null, base_price: null, extra_cost: null }),
          sub_tasks: visibleSubs,
          _hasUnassignedRawSubtasksOnly: isSelfScope && rawSubs.length > 0 && scopedOrderedSubs.length === 0,
        };
      })
      .filter((t: any) => !t._hasUnassignedRawSubtasksOnly)
      .map(({ _hasUnassignedRawSubtasksOnly, ...rest }: any) => rest);

    // Compute Metrics Summary from visible sanitized tasks
    const totalTasks = sanitizedTasks.length;
    const pendingTasks = sanitizedTasks.filter(t => t.status === "pending").length;
    const inProgressTasks = sanitizedTasks.filter(
      (t) =>
        t.status === "in_progress" ||
        t.status === "under_review" ||
        (Array.isArray(t.sub_tasks) &&
          t.sub_tasks.some((st: any) => st.status === "in_progress"))
    ).length;
    const completedTasks = sanitizedTasks.filter(t => t.status === "completed").length;
    const urgentTasks = sanitizedTasks.filter(t => t.urgency === "urgent" || t.urgency === "high").length;
    const totalRevenue = isUserPlatformAdmin
      ? sanitizedTasks.reduce((sum, t) => {
          const taskCost = parseFloat(t.cost || t.price || 0) || 0;
          const subtasksCost = Array.isArray(t.sub_tasks)
            ? t.sub_tasks.reduce((sSum: number, st: any) => sSum + (parseFloat(st.price || st.cost || 0) || 0), 0)
            : 0;
          return sum + taskCost + subtasksCost;
        }, 0)
      : null;
    const totalEstimatedHours = tasks.reduce((sum, t) => sum + (parseFloat(t.estimated_hours) || 0), 0);
    const totalLoggedHours = tasks.reduce((sum, t) => sum + (parseFloat(t.logged_hours) || 0), 0);
    const myAssignedTasks = currentUserIdStr ? tasks.filter(t => 
      String(t.assigned_employee_id) === currentUserIdStr ||
      String(t.created_by) === currentUserIdStr ||
      isTaskAssignedInWorkFor(t, workForIdentity) ||
      (Array.isArray(t.assigned_employees) && t.assigned_employees.some((e: any) => String(e.id) === currentUserIdStr || String(e.employee_id) === currentUserIdStr)) ||
      (Array.isArray(t.sub_tasks) && t.sub_tasks.some((st: any) => doesUserMatchSubtask(st, user?.id, user?.email, workForIdentity)))
    ).length : 0;

    const normalizeTabStatus = (s?: string | null): string => {
      const val = (s || "pending").toLowerCase().trim().replace(/[-\s]+/g, "_");
      if (val === "progress") return "in_progress";
      if (val === "review") return "under_review";
      if (val === "recheck" || val === "rework") return "rework";
      if (val === "on_hold" || val === "hold") return "on_hold";
      return val;
    };

    const tabKeys = [
      "pending",
      "in_progress",
      "under_review",
      "completed",
      "on_hold",
      "rework",
      "cancelled",
      "failed",
    ];
    const tabCounts: Record<string, number> = { all: sanitizedTasks.length };
    for (const k of tabKeys) tabCounts[k] = 0;

    for (const t of sanitizedTasks) {
      if ((t as any).can_view_tasks === false) continue;
      const subs = Array.isArray((t as any).sub_tasks) ? (t as any).sub_tasks : [];
      if (subs.length > 0) {
        const matchedKeys = new Set<string>();
        for (const s of subs) {
          const stKey = normalizeTabStatus(s.status);
          if (tabCounts[stKey] !== undefined) {
            tabCounts[stKey] += 1;
            matchedKeys.add(stKey);
          }
        }
        const parentKey = normalizeTabStatus((t as any).status);
        if (tabCounts[parentKey] !== undefined && !matchedKeys.has(parentKey)) {
          tabCounts[parentKey] += 1;
        }
      } else {
        const parentKey = normalizeTabStatus((t as any).status);
        if (tabCounts[parentKey] !== undefined) {
          tabCounts[parentKey] += 1;
        }
      }
    }

    const normalizedTabFilter = tabStatusRaw ? normalizeTabStatus(tabStatusRaw) : "";
    const filteredForTab =
      normalizedTabFilter && normalizedTabFilter !== "all"
        ? sanitizedTasks.filter((t: any) => {
            if (t.can_view_tasks === false) return false;
            if (normalizeTabStatus(t.status) === normalizedTabFilter) return true;
            const subs = Array.isArray(t.sub_tasks) ? t.sub_tasks : [];
            return subs.some((s: any) => normalizeTabStatus(s.status) === normalizedTabFilter);
          })
        : sanitizedTasks;

    const pagedTasks =
      limitNum != null ? filteredForTab.slice(offsetNum, offsetNum + limitNum) : filteredForTab;
    const hasMore = limitNum != null ? offsetNum + limitNum < filteredForTab.length : false;

    return NextResponse.json({
      tasks: pagedTasks,
      hasMore,
      totalCount: filteredForTab.length,
      clients: offsetNum === 0 ? clientsRows : undefined,
      work_for_options: offsetNum === 0 ? workForOptionsRows : undefined,
      staff: offsetNum === 0 ? finalStaffList : undefined,
      configured_institution_id: targetInstId || envDefaultInstId || null,
      capabilities: {
        can_create_work: canCreateWork,
        is_staff_member: !isExternalWorkForOnly,
        is_work_for_external: isExternalWorkForOnly,
        active_institution_id: targetInstId || userInstId || null,
        work_for_identity: workForIdentity,
      },
      stats: {
        totalTasks,
        pendingTasks,
        inProgressTasks,
        completedTasks,
        urgentTasks,
        myAssignedTasks,
        totalRevenue,
        totalEstimatedHours,
        totalLoggedHours,
        tabCounts,
      }
    });
  } catch (error: any) {
    console.error("[Operations Tasks GET] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch operations tasks" }, { status: 500 });
  }
}
export async function POST(req: Request) {
  try {
    await ensureFeatureSchema();
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const creatorRole = (user as any)?.role || (user as any)?.role_code || "";
    const isPlatformAdmin = user ? isPlatformAdminUser(user) : false;
    const isAdmin =
      Boolean((user as any)?.is_super_admin) ||
      isPlatformAdmin ||
      ["platform_admin", "super_admin", "institution_admin", "director", "principal", "school_owner", "college_owner", "university_owner"].includes(creatorRole);
    let creatorInstId = (user as any)?.institution_id || (user as any)?.under_institution_id || user?.memberships?.[0]?.institution_id || null;
    if (!creatorInstId && user?.id) {
      try {
        const bpRes = await db.query(`SELECT institution_profile_id FROM business_profiles WHERE user_id = $1 AND is_active = TRUE LIMIT 1`, [user.id]);
        if (bpRes.rows.length > 0 && bpRes.rows[0].institution_profile_id) {
          creatorInstId = Number(bpRes.rows[0].institution_profile_id);
        } else {
          const imRes = await db.query(`SELECT institution_id FROM institution_memberships WHERE user_id = $1 AND is_active = TRUE AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1`, [user.id]);
          if (imRes.rows.length > 0 && imRes.rows[0].institution_id) {
            creatorInstId = Number(imRes.rows[0].institution_id);
          } else {
            const upRes = await db.query(`SELECT under_institution_id FROM user_profiles WHERE user_id = $1 LIMIT 1`, [user.id]);
            if (upRes.rows.length > 0 && upRes.rows[0].under_institution_id) {
              creatorInstId = Number(upRes.rows[0].under_institution_id);
            }
          }
        }
      } catch {}
    }
    const creatorAllowedInstIds = Array.from(
      new Set(
        [
          ...(Array.isArray(user?.memberships) ? user.memberships.map((m: any) => Number(m.institution_id)) : []),
          Number((user as any)?.institution_id),
          Number((user as any)?.under_institution_id),
          Number(creatorInstId),
        ].filter((n) => Number.isInteger(n) && n > 0)
      )
    );
    const bodyInstId = body.institution_id && body.institution_id !== "none" && body.institution_id !== "all" ? Number(body.institution_id) : null;
    const institutionId = isPlatformAdmin
      ? (bodyInstId !== null ? bodyInstId : (creatorInstId || 1))
      : (bodyInstId && creatorAllowedInstIds.includes(bodyInstId) ? bodyInstId : (creatorInstId || creatorAllowedInstIds[0] || null));
    const { isStaffOfTargetOrg } = await checkIsBusinessStaffMember(db, user, institutionId);
    if (!isPlatformAdmin && (!institutionId || !isStaffOfTargetOrg)) {
      return NextResponse.json(
        { error: "Only staff members belonging to this business can create works." },
        { status: 403 }
      );
    }
    const todayDateStr = new Date().toISOString().split("T")[0];
    // Handle Bulk Task Creation
    const isBulk = body.bulk === true || Array.isArray(body.tasks);
    if (isBulk) {
      const tasksInput = Array.isArray(body.tasks) ? body.tasks : [];
      if (tasksInput.length === 0) {
        return NextResponse.json({ error: "No tasks provided for bulk creation" }, { status: 400 });
      }
      const shared = body.shared || {};
      const createdTasks: any[] = [];
      const failedTasks: { index: number; title: string; error: string }[] = [];
      const project_for = shared.project_for === "client" ? "client" : "own_company";
      const company_name = project_for === "own_company" ? (shared.company_name?.trim() || "EduBird") : null;
      const assignedClients = await enrichWorkForAssigneesWithUserIds(
        db,
        Array.isArray(shared.assigned_clients) ? shared.assigned_clients : []
      );
      const finalClientName = project_for === "client" ? (assignedClients.length > 0 ? assignedClients.map((c: any) => c.company_name || c.name).filter(Boolean).join(", ") : (shared.client_name?.trim() || "Client")) : null;
      const finalClientId = project_for === "client" ? (shared.client_id ? parseInt(String(shared.client_id).replace("vendor_", "")) : (assignedClients.length > 0 && assignedClients[0]?.id ? parseInt(String(assignedClients[0].id)) : null)) : null;
      const currency = shared.currency?.trim() || "INR";
      const sharedCost = parseFloat(String(shared.cost || 0)) || 0;
      const sharedUrgency = shared.urgency || "medium";
      const sharedStatus = shared.status || "pending";
      const sharedDetails = shared.details?.trim() || null;
      const sharedStartDate = shared.start_date ? new Date(shared.start_date).toISOString() : null;
      const sharedDeadline = shared.due_date ? new Date(shared.due_date).toISOString() : (shared.deadline ? new Date(shared.deadline).toISOString() : null);
      const assignedEmployees = Array.isArray(shared.assigned_employees) ? [...shared.assigned_employees] : [];
      let assignedEmpId = shared.assigned_employee_id
        ? parseInt(String(shared.assigned_employee_id))
        : (assignedEmployees.length > 0 && assignedEmployees[0]?.id ? parseInt(String(assignedEmployees[0].id)) : null);
      let assignedEmpName = shared.assigned_employee_name?.trim()
        || (assignedEmployees.length > 0 ? assignedEmployees.map((e: any) => e.name).filter(Boolean).join(", ") : null);
      let assignedEmpRole = shared.assigned_employee_role?.trim()
        || (assignedEmployees.length > 0 ? assignedEmployees.map((e: any) => e.role).filter(Boolean).join(", ") : null);
      let assignedEmpEmail = shared.assigned_employee_email?.trim()
        || (assignedEmployees.length > 0 && assignedEmployees[0]?.email ? assignedEmployees[0].email.trim() : null);
      if (!assignedEmpId && user?.id) {
        assignedEmpId = user.id;
        assignedEmpName = (user as any)?.full_name || (user as any)?.name || assignedEmpName || "Staff Member";
        assignedEmpRole = creatorRole || assignedEmpRole || "Staff";
        assignedEmpEmail = user.email || assignedEmpEmail;
        if (assignedEmployees.length === 0) {
          assignedEmployees.push({
            id: user.id,
            name: assignedEmpName,
            role: assignedEmpRole,
            email: assignedEmpEmail,
          });
        }
      }
      const projectLeaderId = shared.project_leader_id ? parseInt(String(shared.project_leader_id)) : Number(user.id);
      const projectLeaderName = shared.project_leader_name?.trim() || (user as any).full_name || (user as any).email || "Creator";
      const points = isAdmin ? (parseFloat(String(shared.points)) || 20) : 20;
      const penaltyPoints = isAdmin ? (parseFloat(String(shared.penalty_points)) || 10) : 10;
      for (let i = 0; i < tasksInput.length; i++) {
        const item = tasksInput[i];
        const taskTitle = typeof item === "string" ? item.trim() : (item?.title || "").trim();
        if (!taskTitle) {
          failedTasks.push({ index: i, title: String(item?.title || ""), error: "Task title cannot be empty" });
          continue;
        }
        const taskDetails = typeof item === "object" && item.details ? item.details.trim() : sharedDetails;
        const taskUrgency = typeof item === "object" && item.urgency ? item.urgency : sharedUrgency;
        const taskCost = typeof item === "object" && item.cost !== undefined ? (parseFloat(String(item.cost)) || 0) : sharedCost;
        const taskStartDate = typeof item === "object" && item.start_date ? new Date(item.start_date).toISOString() : sharedStartDate;
        const taskDeadline = typeof item === "object" && (item.deadline || item.due_date || item.deadline_date)
          ? new Date(item.deadline || item.due_date || item.deadline_date).toISOString()
          : sharedDeadline;
        const taskSubtasks = typeof item === "object" && Array.isArray(item.sub_tasks) ? item.sub_tasks : [];
        // Individual task employee assignment support
        const itemEmpId = typeof item === "object" && item.assigned_employee_id && item.assigned_employee_id !== "none"
          ? parseInt(String(item.assigned_employee_id))
          : (typeof item === "object" && item.assigned_employee_id === "none" ? null : assignedEmpId);
        const itemEmpName = typeof item === "object" && item.assigned_employee_name !== undefined
          ? (item.assigned_employee_name?.trim() || null)
          : (itemEmpId === assignedEmpId ? assignedEmpName : null);
        const itemEmpRole = typeof item === "object" && item.assigned_employee_role !== undefined
          ? (item.assigned_employee_role?.trim() || null)
          : (itemEmpId === assignedEmpId ? assignedEmpRole : null);
        const itemEmpEmail = typeof item === "object" && item.assigned_employee_email !== undefined
          ? (item.assigned_employee_email?.trim() || null)
          : (itemEmpId === assignedEmpId ? assignedEmpEmail : null);
        const itemEmployees = typeof item === "object" && Array.isArray(item.assigned_employees) && item.assigned_employees.length > 0
          ? item.assigned_employees
          : (itemEmpId ? [{ id: itemEmpId, name: itemEmpName, role: itemEmpRole, email: itemEmpEmail }] : assignedEmployees);
        const itemCadence = typeof item === "object" && item.cadence ? item.cadence : "once";
        const itemIsDaily = itemCadence !== "once" || Boolean(typeof item === "object" && item.is_daily_recurring);
        const itemHours = typeof item === "object" ? (parseFloat(String(item.duration_hours || item.estimated_hours || 0)) || 0) : 0;
        try {
          const res = await db.query(
            `INSERT INTO operations_tasks (
              title, client_id, client_name, institution_id, price, details,
              assigned_employee_id, assigned_employee_name, assigned_employee_role, assigned_employee_email,
              estimated_hours, logged_hours, deadline, status, urgency, sub_tasks,
              is_daily_recurring, last_recurring_date, points, penalty_points, assigned_employees, created_by, history,
              project_for, company_name, start_date, currency, cost, live_url, demo_url,
              project_leader_id, project_leader_name, agreement_document_url, agreement_document_name,
              created_at, updated_at, attachments, assigned_clients
            ) VALUES (
              $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23::jsonb,
              $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34,
              NOW(), NOW(), $35::jsonb, $36::jsonb
            )
            RETURNING *`,
            [
              taskTitle,
              finalClientId,
              finalClientName,
              institutionId,
              taskCost,
              taskDetails,
              itemEmpId,
              itemEmpName,
              itemEmpRole,
              itemEmpEmail,
              itemHours,
              0,
              taskDeadline,
              sharedStatus,
              taskUrgency,
              JSON.stringify(taskSubtasks),
              itemIsDaily,
              itemIsDaily ? todayDateStr : null,
              points,
              penaltyPoints,
              JSON.stringify(itemEmployees),
              user?.id || null,
              JSON.stringify([
                {
                  id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                  action: "created_bulk",
                  timestamp: new Date().toISOString(),
                  user_id: user?.id || null,
                  user_name: (user as any)?.full_name || (user as any)?.name || (user as any)?.email || "Creator",
                  user_role: creatorRole || "Admin",
                  details: `Task bulk-created with status "${sharedStatus}"`,
                  new_status: sharedStatus,
                }
              ]),
              project_for,
              company_name,
              taskStartDate,
              currency,
              taskCost,
              null,
              null,
              projectLeaderId,
              projectLeaderName,
              null,
              null,
              JSON.stringify(Array.isArray(item.attachments) ? item.attachments : (Array.isArray(body.shared?.attachments) ? body.shared.attachments : [])),
              JSON.stringify(assignedClients),
            ]
          );
          if (res.rows && res.rows[0]) {
            createdTasks.push(res.rows[0]);
          }
        } catch (taskErr: any) {
          failedTasks.push({ index: i, title: taskTitle, error: taskErr.message || "Database insert error" });
        }
      }
      return NextResponse.json({
        success: true,
        message: `Successfully created ${createdTasks.length} task${createdTasks.length === 1 ? "" : "s"}.`,
        createdCount: createdTasks.length,
        failedCount: failedTasks.length,
        tasks: createdTasks,
        failed: failedTasks,
      });
    }
    const {
      title,
      client_id,
      client_name,
      details,
      points = 20,
      penalty_points = 10,
      is_daily_recurring = false,
      sub_tasks = [],
    } = body;
    if (!title || !title.trim()) {
      return NextResponse.json({ error: "Task Title / Name is required" }, { status: 400 });
    }
    // For non-admin staff, enforce standard default points (20) and penalty points (10) on subtasks
    const finalSubTasks = Array.isArray(sub_tasks)
      ? sub_tasks.map((s: any) => ({
          ...s,
          points: isAdmin ? (parseFloat(s.points) || 20) : 20,
          penalty_points: isAdmin ? (parseFloat(s.penalty_points) || 10) : 10,
        }))
      : [];
    // Compute aggregated price, hours, urgency, and status from subtasks
    const calcPrice = finalSubTasks.length > 0 
      ? finalSubTasks.reduce((sum: number, s: any) => sum + (parseFloat(s.price) || 0), 0)
      : (parseFloat(String(body.price)) || 0);
    const calcHours = finalSubTasks.length > 0
      ? Math.round(finalSubTasks.reduce((sum: number, s: any) => {
          const h = parseFloat(s.duration_hours || s.estimated_hours) || 0;
          const m = parseFloat(s.duration_minutes) || 0;
          return sum + h + (m / 60);
        }, 0) * 100) / 100
      : (parseFloat(String(body.estimated_hours)) || 0);
    // Only administrators can customize reward points and penalty points. Regular employees use standard defaults (+20 / -10).
    const calcPoints = isAdmin
      ? (finalSubTasks.length > 0
          ? finalSubTasks.reduce((sum: number, s: any) => sum + (parseFloat(s.points) || 20), 0)
          : (parseFloat(String(points)) || 20))
      : 20;
    const calcPenaltyPoints = isAdmin
      ? (finalSubTasks.length > 0
          ? finalSubTasks.reduce((sum: number, s: any) => sum + (parseFloat(s.penalty_points) || 10), 0)
          : (parseFloat(String(penalty_points)) || 10))
      : 10;
    let calcUrgency = body.urgency || "medium";
    if (finalSubTasks.some((s: any) => s.urgency === "urgent")) calcUrgency = "urgent";
    else if (finalSubTasks.some((s: any) => s.urgency === "high")) calcUrgency = "high";
    else if (finalSubTasks.some((s: any) => s.urgency === "medium")) calcUrgency = "medium";
    else if (finalSubTasks.length > 0) calcUrgency = "low";
    let calcStatus = body.status || "pending";
    if (finalSubTasks.length > 0) {
      if (finalSubTasks.every((s: any) => s.status === "completed" || s.is_completed)) {
        calcStatus = "completed";
      } else if (finalSubTasks.some((s: any) => s.status === "in_progress" || s.status === "under_review")) {
        calcStatus = "in_progress";
      }
    }
    const assignedEmployees = Array.isArray(body.assigned_employees) ? [...body.assigned_employees] : [];
    let assignedEmpId = body.assigned_employee_id
      ? parseInt(String(body.assigned_employee_id))
      : (assignedEmployees.length > 0 && assignedEmployees[0]?.id ? parseInt(String(assignedEmployees[0].id)) : null);
    let assignedEmpName = body.assigned_employee_name?.trim()
      || (assignedEmployees.length > 0 ? assignedEmployees.map((e: any) => e.name).filter(Boolean).join(", ") : null);
    let assignedEmpRole = body.assigned_employee_role?.trim()
      || (assignedEmployees.length > 0 ? assignedEmployees.map((e: any) => e.role).filter(Boolean).join(", ") : null);
    let assignedEmpEmail = body.assigned_employee_email?.trim()
      || (assignedEmployees.length > 0 && assignedEmployees[0]?.email ? assignedEmployees[0].email.trim() : null);
    // If staff creates a task and didn't specify an assignee, default to assigning themselves
    if (!assignedEmpId && user?.id) {
      assignedEmpId = user.id;
      assignedEmpName = (user as any)?.full_name || (user as any)?.name || assignedEmpName || "Staff Member";
      assignedEmpRole = creatorRole || assignedEmpRole || "Staff";
      assignedEmpEmail = user.email || assignedEmpEmail;
      if (assignedEmployees.length === 0) {
        assignedEmployees.push({
          id: user.id,
          name: assignedEmpName,
          role: assignedEmpRole,
          email: assignedEmpEmail,
        });
      }
    }
    const assignedClients = await enrichWorkForAssigneesWithUserIds(
      db,
      Array.isArray(body.assigned_clients) ? body.assigned_clients : []
    );
    const project_for = body.project_for === "client" || assignedClients.length > 0 ? "client" : "own_company";
    const company_name = project_for === "own_company" ? (body.company_name?.trim() || "EduBird") : null;
    const firstClientOnly = assignedClients.find((c: any) => !c?.entity_type || c.entity_type === "client");
    const finalClientName = project_for === "client"
      ? (assignedClients.length > 0 ? assignedClients.map((c: any) => c.company_name || c.name).filter(Boolean).join(", ") : (client_name?.trim() || null))
      : null;
    const finalClientId = project_for === "client"
      ? (client_id ? parseInt(String(client_id).replace("vendor_", "")) : (firstClientOnly?.entity_id || firstClientOnly?.id ? parseInt(String(firstClientOnly.entity_id || firstClientOnly.id)) : null))
      : null;
    const projectLeaderId = body.project_leader_id ? parseInt(String(body.project_leader_id)) : Number(user.id);
    const projectLeaderName = body.project_leader_name?.trim() || (user as any).full_name || (user as any).email || "Creator";
    const currency = body.currency?.trim() || "INR";
    const costVal = body.cost !== undefined ? (parseFloat(String(body.cost)) || 0) : calcPrice;
    const finalPrice = costVal || calcPrice;
    const startDate = body.start_date ? new Date(body.start_date).toISOString() : null;
    const deadlineDate = body.due_date ? new Date(body.due_date).toISOString() : (body.deadline ? new Date(body.deadline).toISOString() : null);
    const liveUrl = normalizeUrl(body.live_url);
    const demoUrl = normalizeUrl(body.demo_url);
    const agreementDocUrl = body.agreement_document_url?.trim() || null;
    const agreementDocName = body.agreement_document_name?.trim() || null;
    const projectTypeId = body.project_type_id ? parseInt(String(body.project_type_id)) : null;
    const projectTypeName = body.project_type_name?.trim() || null;
    const pipelineId = body.pipeline_id ? parseInt(String(body.pipeline_id)) : null;
    const pipelineName = body.pipeline_name?.trim() || null;
    let pipelinePhases = Array.isArray(body.pipeline_phases) ? body.pipeline_phases : [];

    if (pipelineId && pipelinePhases.length === 0) {
      try {
        const plRes = await db.query('SELECT phases, name FROM operations_project_pipelines WHERE id = $1', [pipelineId]);
        if (plRes.rows.length > 0 && Array.isArray(plRes.rows[0].phases)) {
          pipelinePhases = plRes.rows[0].phases;
        }
      } catch (err) {
        console.warn('Could not load pipeline phases snapshot:', err);
      }
    }

    const snapshottedPhases = pipelinePhases.map((ph, idx) => ({
      ...ph,
      order: ph.order || idx + 1,
      status: ph.status || (idx === 0 ? "in_progress" : "not_started"),
      started_at: ph.started_at || (idx === 0 ? new Date().toISOString() : null),
      completed_at: ph.completed_at || null,
      notes: ph.notes || "",
    }));
    const res = await db.query(
      `INSERT INTO operations_tasks (
        title, client_id, client_name, institution_id, price, details,
        assigned_employee_id, assigned_employee_name, assigned_employee_role, assigned_employee_email,
        estimated_hours, logged_hours, deadline, status, urgency, sub_tasks,
        is_daily_recurring, last_recurring_date, points, penalty_points, assigned_employees, created_by, history,
        project_for, company_name, start_date, currency, cost, live_url, demo_url,
        project_leader_id, project_leader_name, agreement_document_url, agreement_document_name,
        created_at, updated_at, attachments, assigned_clients,
        project_type_id, project_type_name, pipeline_id, pipeline_name, pipeline_phases, current_phase_index
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23::jsonb,
        $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34,
        NOW(), NOW(), $35::jsonb, $36::jsonb,
        $37, $38, $39, $40, $41::jsonb, $42
      )
      RETURNING *`,
      [
        title.trim(),
        finalClientId,
        finalClientName,
        institutionId,
        finalPrice,
        details?.trim() || null,
        assignedEmpId,
        assignedEmpName,
        assignedEmpRole,
        assignedEmpEmail,
        calcHours,
        parseFloat(String(body.logged_hours)) || 0,
        deadlineDate,
        calcStatus,
        calcUrgency,
        JSON.stringify(finalSubTasks),
        Boolean(is_daily_recurring),
        Boolean(is_daily_recurring) ? todayDateStr : null,
        calcPoints,
        calcPenaltyPoints,
        JSON.stringify(assignedEmployees),
        user?.id || null,
        JSON.stringify([
          {
            id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            action: "created",
            timestamp: new Date().toISOString(),
            user_id: user?.id || null,
            user_name: (user as any)?.full_name || (user as any)?.name || (user as any)?.email || "Creator",
            user_role: creatorRole || "Admin",
            details: `Project created with status "${calcStatus}"`,
            new_status: calcStatus,
          }
        ]),
        project_for,
        company_name,
        startDate,
        currency,
        costVal,
        liveUrl,
        demoUrl,
        projectLeaderId,
        projectLeaderName,
        agreementDocUrl,
        agreementDocName,
        JSON.stringify(Array.isArray(body.attachments) ? body.attachments : []),
        JSON.stringify(assignedClients),
        projectTypeId,
        projectTypeName,
        pipelineId,
        pipelineName,
        JSON.stringify(snapshottedPhases),
        0,
      ]
    );
    const createdTask = res.rows[0];
    if (user?.id && createdTask?.id) {
      const actor = resolveChatActor(user);
      const teamLabel = createdTask.assigned_employee_name
        ? ` (Team: ${createdTask.assigned_employee_name})`
        : "";
      void postActivityToWorkChat({
        task: createdTask,
        message: `Created work: ${createdTask.title}${teamLabel}`,
        ...actor,
      })
        .then(() =>
          syncTaskActivityToWorkChat({
            existingTask: { ...createdTask, sub_tasks: [] },
            updatedTask: createdTask,
            ...actor,
          }),
        )
        .catch(() => {});
    }
    const syncStaffId = createdTask.assigned_employee_id || (user as any)?.id;
    const syncInstId = createdTask.institution_id || (user as any)?.institution_id;
    // Award project creation performance points (10% of project amount)
    if (user?.id && createdTask?.id) {
      const projAmount = Number(createdTask.price || createdTask.cost || finalPrice || costVal || 0);
      void recordPerformancePoints({
        employeeId: user.id,
        activityType: "project_created",
        referenceModule: "operations_project",
        referenceRecordId: createdTask.id,
        originalAmount: projAmount,
        performedBy: { id: user.id, name: (user as any)?.full_name || (user as any)?.name },
        customDescription: "Created Project: " + (createdTask.title || "Untitled") + " (10% of ₹" + projAmount.toLocaleString("en-IN") + ")",
        institutionId: syncInstId || undefined,
      }).catch((e) => console.warn("[Project Created] performance points error:", e));
    }
    // Auto-sync staff attendance working hours, check-in count, checkout, and task hours
    if (syncStaffId && syncInstId) {
      void syncTaskAttendanceToDatabase(db, syncStaffId, syncInstId).catch((e) =>
        console.error("Auto attendance sync error:", e)
      );
    }
    // If initial status is completed, award points
    if (calcStatus === "completed" && createdTask.assigned_employee_id) {
      void recordPointsTransaction({
        employeeId: createdTask.assigned_employee_id,
        institutionId: createdTask.institution_id,
        taskId: createdTask.id,
        pointType: "task_completed",
        points: calcPoints,
        reason: `Completed task: "${createdTask.title}"`,
        awardedBy: user ? (user as any).id : null,
      });
    }
    return NextResponse.json({ task: createdTask }, { status: 201 });
  } catch (error: any) {
    console.error("[Operations Tasks POST] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to create task" }, { status: 500 });
  }
}
export async function PUT(req: Request) {
  try {
    await ensureFeatureSchema();
    const user = await getAuthenticatedUser(req).catch(() => null);
    const body = await req.json();
    const {
      id,
      title,
      client_id,
      client_name,
      price,
      details,
      is_daily_recurring,
      points,
      penalty_points,
      assigned_employee_id,
      assigned_employee_name,
      assigned_employee_role,
      assigned_employee_email,
      estimated_hours,
      logged_hours,
      deadline,
      status,
      urgency,
      sub_tasks,
      review_notes,
      review_image_url,
    } = body;
    if (!id) {
      return NextResponse.json({ error: "Task ID is required" }, { status: 400 });
    }
    // Role check: Staff vs Admin
    const roleCodes: string[] = (user as any)?.role_codes || [(user as any)?.role || (user as any)?.primary_role || ""];
    const isOwnerOrAdmin =
      Boolean((user as any)?.is_super_admin) ||
      Boolean((user as any)?.has_business_profile) ||
      Boolean((user as any)?.has_professional_profile) ||
      roleCodes.some((r) =>
        [
          "platform_admin",
          "super_admin",
          "institution_admin",
          "business_owner",
          "professional_provider",
          "head_of_operations",
          "school_owner",
          "college_owner",
          "university_owner",
          "director",
          "principal",
        ].includes(r)
      );
    // Fetch existing task record first
    const existingRes = await db.query(`SELECT * FROM operations_tasks WHERE id = $1`, [id]);
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }
    const existingTask = existingRes.rows[0];
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const taskInstId = existingTask.institution_id ? Number(existingTask.institution_id) : null;
    const [{ identity: putWorkForIdentity }, { isStaffOfTargetOrg: isPutStaffOfOrg }] = await Promise.all([
      resolveUserWorkForIdentity(db, user),
      checkIsBusinessStaffMember(db, user, taskInstId),
    ]);
    const isPutPlatform = isPlatformAdminUser(user) || Boolean((user as any)?.is_super_admin);
    const isAssignedClient = isTaskAssignedInWorkFor(existingTask, putWorkForIdentity);

    if (!isPutPlatform && !isPutStaffOfOrg && !isAssignedClient) {
      return NextResponse.json(
        { error: "You can only access or modify works belonging to your organization or assigned to you." },
        { status: 403 }
      );
    }

    if (isAssignedClient && !isOwnerOrAdmin && !isPutStaffOfOrg && title !== undefined) {
      return NextResponse.json(
        { error: "Assigned Work For users can add/modify/assign tasks inside the work, but cannot edit Work details." },
        { status: 403 }
      );
    }

    // For non-admin staff: verify they are assigned to this task or created it
    if (!isOwnerOrAdmin && !isAssignedClient && user?.id) {
      const uId = Number(user.id);
      const isAuthorizedForTask =
        Number(existingTask.created_by) === uId ||
        Number(existingTask.assigned_employee_id) === uId ||
        Number(existingTask.project_leader_id) === uId ||
        (existingTask.project_leader_email && user.email && existingTask.project_leader_email.toLowerCase().trim() === user.email.toLowerCase().trim()) ||
        (Array.isArray(existingTask.assigned_employees) &&
          existingTask.assigned_employees.some((e: any) => Number(e.id) === uId || Number(e.employee_id) === uId)) ||
        (Array.isArray(existingTask.sub_tasks) &&
          existingTask.sub_tasks.some((st: any) => doesUserMatchSubtask(st, user.id, user.email, putWorkForIdentity)));
      if (!isAuthorizedForTask) {
        return NextResponse.json(
          { error: "You can only update tasks assigned to you or created by you." },
          { status: 403 }
        );
      }
      // Staff members cannot edit task details/definition for tasks created by administrators (leaders and creators can)
      const isCreatorOrLeader =
        Number(existingTask.created_by) === uId ||
        Number(existingTask.project_leader_id) === uId ||
        (existingTask.project_leader_email && user.email && existingTask.project_leader_email.toLowerCase().trim() === user.email.toLowerCase().trim());
      if (title !== undefined && !isCreatorOrLeader) {
        return NextResponse.json(
          { error: "Staff members cannot edit tasks created by administrators." },
          { status: 403 }
        );
      }
    }
    // Status permission enforcement for Staff
    // Staff members can set status to 'Pending', 'In Progress', 'Under Review', or 'Completed'
    if (!isOwnerOrAdmin) {
      if (status && !["pending", "in_progress", "under_review", "completed"].includes(status)) {
        return NextResponse.json(
          {
            error: "Staff members can update status to 'Pending', 'In Progress', 'Under Review', or 'Completed'. Admins review and handle Recheck or Cancellation.",
          },
          { status: 403 }
        );
      }
      if (Array.isArray(sub_tasks)) {
        for (const sub of sub_tasks) {
          if (sub.status && !["pending", "in_progress", "under_review", "completed"].includes(sub.status)) {
            return NextResponse.json(
              {
                error: "Staff members can update subtasks to 'Pending', 'In Progress', 'Under Review', or 'Completed'.",
              },
              { status: 403 }
            );
          }
        }
      }
    }
    let markedUnderReview = false;
    if (status === "under_review" && existingTask.status !== "under_review") {
      markedUnderReview = true;
    }
    const todayDateStr = new Date().toISOString().split("T")[0];
    // Quick status / urgency / sub_tasks / review update
    if (title === undefined && (status !== undefined || urgency !== undefined || logged_hours !== undefined || sub_tasks !== undefined || is_daily_recurring !== undefined || points !== undefined || penalty_points !== undefined || review_notes !== undefined || review_image_url !== undefined || body.start_location !== undefined || body.action !== undefined || body.base_price !== undefined || body.extra_cost !== undefined || body.cost !== undefined || body.price !== undefined || body.pipeline_id !== undefined || body.pipeline_phases !== undefined || body.project_type_id !== undefined || body.current_phase_index !== undefined)) {
      const updates: string[] = ["updated_at = NOW()"];
      const params: any[] = [id];
      const currentUserName = (user as any)?.full_name || (user as any)?.name || (user as any)?.email || "User";
      const currentUserRole = (user as any)?.role || (user as any)?.role_code || "Staff";
      const currentUserId = user?.id || null;
      let taskHistory = Array.isArray(body.history) && body.history.length > 0 ? [...body.history] : (Array.isArray(existingTask.history) ? [...existingTask.history] : []);
      if (body.start_location) {
        params.push(JSON.stringify(body.start_location));
        updates.push(`start_location = $${params.length}::jsonb`);
      }
      if (body.stop_location) {
        params.push(JSON.stringify(body.stop_location));
        updates.push(`stop_location = $${params.length}::jsonb`);
      }
      const isExplicitStop = body.action === "stop_task";
      const isExplicitStart = body.action === "start_task";

      const hasSubtaskStarting = Array.isArray(sub_tasks) && sub_tasks.some((s: any) => {
        if (s.status !== "in_progress") return false;
        const prevSubs = Array.isArray(existingTask.sub_tasks) ? existingTask.sub_tasks : [];
        const prev = prevSubs.find((es: any) => String(es.id) === String(s.id));
        return !prev || prev.status !== "in_progress";
      });
      const hasSubtaskStopping = Array.isArray(sub_tasks) && sub_tasks.some((s: any) => {
        if (s.status !== "pending") return false;
        const prevSubs = Array.isArray(existingTask.sub_tasks) ? existingTask.sub_tasks : [];
        const prev = prevSubs.find((es: any) => String(es.id) === String(s.id));
        return prev && prev.status === "in_progress";
      });

      const isStarting = !isExplicitStop && (
        isExplicitStart ||
        hasSubtaskStarting ||
        (status === "in_progress" && existingTask.status !== "in_progress")
      );
      const isStopping = isExplicitStop || (status === "pending" && existingTask.status === "in_progress") || (!hasSubtaskStarting && hasSubtaskStopping);

      if (isStarting) {
        // Enforce mandatory location sharing for any role across the entire system
        const loc = body.start_location;
        if (!loc || typeof loc.latitude !== "number" || typeof loc.longitude !== "number" || loc.latitude === 0 || loc.longitude === 0) {
          return NextResponse.json(
            { error: "Location sharing is mandatory to start a task. Please enable and allow location access in your browser." },
            { status: 400 }
          );
        }

        // Enforce per-user active task limit: auto-stop ONLY this specific user's previously running subtask/task
        try {
          const userActiveRes = await db.query(
            `SELECT id, title, status, sub_tasks, history, assigned_employee_id
             FROM operations_tasks
             WHERE id != $1
               AND (
                 status = 'in_progress'
                 OR EXISTS (
                   SELECT 1 FROM jsonb_array_elements(COALESCE(sub_tasks, '[]'::jsonb)) elem
                   WHERE elem->>'status' = 'in_progress'
                 )
               )`,
            [id]
          );

          for (const row of userActiveRes.rows) {
            const rowSubs = Array.isArray(row.sub_tasks) ? row.sub_tasks : [];
            // Find only subtasks that were started by this specific user (supports concurrent 2-assignee user_sessions)
            const runningSubsOfThisUser = rowSubs.filter((s: any) => isSubtaskRunningForUser(s, currentUserId));

            // Is the parent task itself directly started by this specific user?
            const isParentTaskOfThisUser = row.status === "in_progress" && (
              String(row.started_by_id) === String(currentUserId) ||
              (!row.started_by_id && String(row.assigned_employee_id) === String(currentUserId))
            );

            // If nothing is running by THIS user in this task, do NOT touch this task (other users are working in parallel)
            if (runningSubsOfThisUser.length === 0 && !isParentTaskOfThisUser) {
              continue;
            }

            const stopTime = new Date().toISOString();
            const stoppedHistory = Array.isArray(row.history) ? [...row.history] : [];
            for (const s of runningSubsOfThisUser) {
              stoppedHistory.push({
                id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                action: "stopped",
                timestamp: stopTime,
                user_id: currentUserId,
                user_name: currentUserName,
                user_role: currentUserRole,
                old_status: "in_progress",
                new_status: "pending",
                subtask_id: s.id || null,
                subtask_title: s.title || null,
                details: s.title ? `Deliverable "${s.title}" auto-stopped: user started a new task` : "Deliverable auto-stopped: user started a new task",
              });
            }

            // Only stop THIS user's session on those subtasks; leave the other assignee's session untouched!
            const newSubs = rowSubs.map((s: any) => {
              const belongsToThisUser = runningSubsOfThisUser.some((us: any) => String(us.id) === String(s.id));
              if (!belongsToThisUser) return s;
              return stopUserSessionOnSubtask(s, currentUserId || 0, currentUserName, stopTime, "pending");
            });

            // The parent task status stays 'in_progress' if ANY subtask from ANY user is still in_progress!
            const stillHasRunningSubs = newSubs.some((s: any) => s.status === "in_progress");
            const allSubsDone = newSubs.length > 0 && newSubs.every((s: any) => s.status === "completed");
            const newStatus = stillHasRunningSubs ? "in_progress" : allSubsDone ? "completed" : "pending";

            await db.query(
              `UPDATE operations_tasks
               SET status = $1, sub_tasks = $2::jsonb,
                   history = $3::jsonb, updated_at = NOW()
               WHERE id = $4`,
              [newStatus, JSON.stringify(newSubs), JSON.stringify(stoppedHistory.slice(-100)), row.id]
            );
          }
        } catch (checkErr) {
          console.error("Error auto-stopping previous user task:", checkErr);
        }
      }

      if (isStarting) {
        updates.push("started_at = NOW()");
        updates.push("stopped_at = NULL");
        taskHistory.push({
          id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          action: "started",
          timestamp: new Date().toISOString(),
          user_id: currentUserId,
          user_name: currentUserName,
          user_role: currentUserRole,
          old_status: existingTask.status,
          new_status: status || "in_progress",
          subtask_id: body.subtask_id || null,
          subtask_title: body.subtask_title || null,
          location: body.start_location || null,
          details: body.subtask_title ? `Deliverable "${body.subtask_title}" started` : "Task started",
        });
      } else if (isStopping) {
        updates.push("stopped_at = NOW()");
        taskHistory.push({
          id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          action: "stopped",
          timestamp: new Date().toISOString(),
          user_id: currentUserId,
          user_name: currentUserName,
          user_role: currentUserRole,
          old_status: existingTask.status,
          new_status: "pending",
          subtask_id: body.subtask_id || null,
          subtask_title: body.subtask_title || null,
          location: body.stop_location || null,
          details: body.subtask_title ? `Deliverable "${body.subtask_title}" stopped` : "Task stopped",
        });
      } else if (status === "completed" && existingTask.status !== "completed") {
        updates.push("completed_at = NOW()");
        taskHistory.push({
          id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          action: "completed",
          timestamp: new Date().toISOString(),
          user_id: currentUserId,
          user_name: currentUserName,
          user_role: currentUserRole,
          old_status: existingTask.status,
          new_status: "completed",
          subtask_id: body.subtask_id || null,
          subtask_title: body.subtask_title || null,
          details: body.subtask_title ? `Deliverable "${body.subtask_title}" completed` : "Task marked as completed",
        });
      } else if (status !== undefined && status !== existingTask.status) {
        taskHistory.push({
          id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          action: "status_changed",
          timestamp: new Date().toISOString(),
          user_id: currentUserId,
          user_name: currentUserName,
          user_role: currentUserRole,
          old_status: existingTask.status,
          new_status: status,
          subtask_id: body.subtask_id || null,
          subtask_title: body.subtask_title || null,
          details: `Status changed from ${existingTask.status} to ${status}`,
        });
      }
      if (status !== undefined && status !== existingTask.status) {
        updates.push("status_changed_at = NOW()");
        params.push(currentUserName);
        updates.push(`status_changed_by = $${params.length}`);
      }
      // Keep maximum 100 history records per task
      params.push(JSON.stringify(taskHistory.slice(-100)));
      updates.push(`history = $${params.length}::jsonb`);
      if (review_notes !== undefined) {
        params.push(review_notes ? String(review_notes).trim() : null);
        updates.push(`review_notes = $${params.length}`);
      }
      if (review_image_url !== undefined) {
        params.push(review_image_url ? String(review_image_url).trim() : null);
        updates.push(`review_image_url = $${params.length}`);
      }
      if (body.institution_id !== undefined && isOwnerOrAdmin) {
        const instVal = body.institution_id && body.institution_id !== "none" && body.institution_id !== "all" ? Number(body.institution_id) : null;
        params.push(instVal);
        updates.push(`institution_id = $${params.length}`);
      }
      if (body.project_for !== undefined) {
        params.push(body.project_for);
        updates.push(`project_for = $${params.length}`);
      }
      if (body.company_name !== undefined) {
        params.push(body.company_name);
        updates.push(`company_name = $${params.length}`);
      }
      if (body.start_date !== undefined) {
        params.push(body.start_date ? new Date(body.start_date).toISOString() : null);
        updates.push(`start_date = $${params.length}`);
      }
      if (body.due_date !== undefined || body.deadline !== undefined) {
        const d = body.due_date || body.deadline;
        params.push(d ? new Date(d).toISOString() : null);
        updates.push(`deadline = $${params.length}`);
      }
      if (body.currency !== undefined) {
        params.push(body.currency);
        updates.push(`currency = $${params.length}`);
      }
      if (body.cost !== undefined || body.price !== undefined) {
        const val = parseFloat(String(body.cost !== undefined ? body.cost : body.price)) || 0;
        params.push(val);
        updates.push(`cost = $${params.length}`);
        params.push(val);
        updates.push(`price = $${params.length}`);
      }
      if (body.base_price !== undefined) {
        params.push(parseFloat(String(body.base_price)) || 0);
        updates.push(`base_price = $${params.length}`);
      }
      if (body.extra_cost !== undefined) {
        params.push(parseFloat(String(body.extra_cost)) || 0);
        updates.push(`extra_cost = $${params.length}`);
      }
      if (body.live_url !== undefined) {
        params.push(normalizeUrl(body.live_url));
        updates.push(`live_url = $${params.length}`);
      }
      if (body.demo_url !== undefined) {
        params.push(normalizeUrl(body.demo_url));
        updates.push(`demo_url = $${params.length}`);
      }
      if (body.project_leader_id !== undefined) {
        params.push(body.project_leader_id ? Number(body.project_leader_id) : null);
        updates.push(`project_leader_id = $${params.length}`);
      }
      if (body.project_leader_name !== undefined) {
        params.push(body.project_leader_name ? String(body.project_leader_name).trim() : null);
        updates.push(`project_leader_name = $${params.length}`);
      }
      if (body.agreement_document_url !== undefined) {
        params.push(body.agreement_document_url ? String(body.agreement_document_url).trim() : null);
        updates.push(`agreement_document_url = $${params.length}`);
      }
      if (body.agreement_document_name !== undefined) {
        params.push(body.agreement_document_name ? String(body.agreement_document_name).trim() : null);
        updates.push(`agreement_document_name = $${params.length}`);
      }
      if (body.project_type_id !== undefined) {
        params.push(body.project_type_id ? parseInt(String(body.project_type_id)) : null);
        updates.push(`project_type_id = $${params.length}`);
      }
      if (body.project_type_name !== undefined) {
        params.push(body.project_type_name ? String(body.project_type_name).trim() : null);
        updates.push(`project_type_name = $${params.length}`);
      }
      if (body.pipeline_id !== undefined) {
        params.push(body.pipeline_id ? parseInt(String(body.pipeline_id)) : null);
        updates.push(`pipeline_id = $${params.length}`);
      }
      if (body.pipeline_name !== undefined) {
        params.push(body.pipeline_name ? String(body.pipeline_name).trim() : null);
        updates.push(`pipeline_name = $${params.length}`);
      }
      if (body.pipeline_phases !== undefined) {
        const phs = Array.isArray(body.pipeline_phases) ? body.pipeline_phases : [];
        params.push(JSON.stringify(phs));
        updates.push(`pipeline_phases = $${params.length}::jsonb`);
      }
      if (body.current_phase_index !== undefined) {
        params.push(parseInt(String(body.current_phase_index)) || 0);
        updates.push(`current_phase_index = $${params.length}`);
      }
      if (body.attachments !== undefined) {
        params.push(JSON.stringify(Array.isArray(body.attachments) ? body.attachments : []));
        updates.push(`attachments = $${params.length}::jsonb`);
      }
      if (body.assigned_clients !== undefined) {
        const assignedClientsArr = await enrichWorkForAssigneesWithUserIds(
          db,
          Array.isArray(body.assigned_clients) ? body.assigned_clients : []
        );
        params.push(JSON.stringify(assignedClientsArr));
        updates.push(`assigned_clients = $${params.length}::jsonb`);
        if (assignedClientsArr.length > 0) {
          if (!body.client_id) {
            params.push(parseInt(String(assignedClientsArr[0].id)));
            updates.push(`client_id = $${params.length}`);
          }
          if (!body.client_name) {
            params.push(assignedClientsArr.map((c: any) => c.company_name || c.name).filter(Boolean).join(", "));
            updates.push(`client_name = $${params.length}`);
          }
        }
      }
      if (status === "under_review") {
        params.push(new Date().toISOString());
        updates.push(`review_submitted_at = $${params.length}::timestamptz`);
        params.push(user?.full_name || (user as any)?.email || "Staff Member");
        updates.push(`review_submitted_by = $${params.length}`);
      }
      if (is_daily_recurring !== undefined) {
        params.push(Boolean(is_daily_recurring));
        updates.push(`is_daily_recurring = $${params.length}`);
      }
      if (points !== undefined) {
        if (isOwnerOrAdmin) {
          params.push(parseFloat(String(points)) || 20);
          updates.push(`points = $${params.length}`);
        }
      }
      if (penalty_points !== undefined) {
        if (isOwnerOrAdmin) {
          params.push(parseFloat(String(penalty_points)) || 10);
          updates.push(`penalty_points = $${params.length}`);
        }
      }
      if (logged_hours !== undefined) {
        params.push(parseFloat(String(logged_hours)) || 0);
        updates.push(`logged_hours = $${params.length}`);
      }
      let calcStatus: string | null = null;
      let calcUrgency: string | null = null;
      if (sub_tasks !== undefined) {
        let subs = Array.isArray(sub_tasks) ? sub_tasks : [];
        const existingSubs = Array.isArray(existingTask.sub_tasks) ? existingTask.sub_tasks : [];
        const existingMap = new Map<string, any>(existingSubs.map((s: any) => [String(s.id), s]));

        const putUserRoleCodes: string[] = Array.isArray((user as any)?.role_codes)
          ? (user as any).role_codes
          : [(user as any)?.role || (user as any)?.primary_role || ""].filter(Boolean);
        const hasLeaderRole = putUserRoleCodes.some((r: string) =>
          ["leader", "project_leader", "team_leader", "head_of_operations"].includes(String(r).toLowerCase())
        );
        const isUserPlatformAdmin = Boolean(user && (
          isPlatformAdminUser(user) ||
          isInstitutionAdminUser(user) ||
          putUserRoleCodes.some((r: string) => ["platform_admin", "superadmin", "super_admin", "admin", "institution_admin", "head_of_operations"].includes(String(r).toLowerCase()))
        ));
        const currentUserIdStr = user?.id ? String(user.id) : "";
        const currentUserNameLower = (user?.full_name || (user as any)?.name || "").toLowerCase().trim();
        const currentUserEmailLower = (user?.email || "").toLowerCase().trim();
        const isTaskLeader = hasLeaderRole || Boolean(user && (
          (existingTask.project_leader_id && String(existingTask.project_leader_id) === currentUserIdStr) ||
          (existingTask.project_leader_name && currentUserNameLower && existingTask.project_leader_name.toLowerCase().trim() === currentUserNameLower) ||
          (existingTask.project_leader_email && currentUserEmailLower && existingTask.project_leader_email.toLowerCase().trim() === currentUserEmailLower)
        ));
        const canModifyPriceAndPoints = isUserPlatformAdmin || isTaskLeader;

        // Restrict starting/stopping a sub-task cleanly per user (supports 2+ concurrent assignees)
        const nowIso = new Date().toISOString();
        const targetSubIdParam = body.subtask_id ? String(body.subtask_id) : null;
        const detectSubStarting = (s: any, ex: any) => {
          const isExplicitTargetStart = isExplicitStart && targetSubIdParam && String(s.id) === targetSubIdParam;
          const isImplicitStart =
            !isExplicitStop &&
            s.status === "in_progress" &&
            (!ex || (ex.status !== "in_progress" && !isSubtaskRunningForUser(ex, currentUserId)));
          return Boolean(isExplicitTargetStart || isImplicitStart);
        };

        if (Array.isArray(subs)) {
          for (const s of subs as any[]) {
            const ex = existingMap.get(String(s.id));
            const isExplicitTargetStart = isExplicitStart && targetSubIdParam && String(s.id) === targetSubIdParam;
            if (isExplicitTargetStart && ex && currentUserId && isSubtaskRunningForUser(ex, currentUserId)) {
              return NextResponse.json(
                { error: "You have already started this task." },
                { status: 400 },
              );
            }
            if (isExplicitStop && targetSubIdParam && String(s.id) === targetSubIdParam && ex) {
              const wasUserRunning = Boolean(currentUserId && isSubtaskRunningForUser(ex, currentUserId));
              if (!wasUserRunning && getActiveRunningSessions(ex).length > 0 && !(body.force_stop === true && isUserPlatformAdmin)) {
                return NextResponse.json(
                  { error: "You have not started this task, so you cannot stop another person's session." },
                  { status: 403 },
                );
              }
            }
            if (detectSubStarting(s, ex)) {
              const target = ex || s;
              const assignees = getSubtaskAssignees(target);
              if (assignees.length > 0 && currentUserId && !doesUserMatchSubtask(target, currentUserId, user?.email, putWorkForIdentity)) {
                return NextResponse.json(
                  { error: "Only an assigned person logged in can start this task (In Progress)." },
                  { status: 403 },
                );
              }
            }
          }
        }

        // Determine which subtask is being started (if any) to auto-stop THIS user's other running subtask
        const startingSubId = Array.isArray(subs)
          ? subs.find((s: any) => detectSubStarting(s, existingMap.get(String(s.id))))?.id ?? null
          : null;

        // Map subtasks preserving existing uploads/work updates and tracking individual user sessions
        subs = subs.map((s: any) => {
          const ex = existingMap.get(String(s.id));
          const isThisSubStarting = detectSubStarting(s, ex);
          const wasRunningForCurrentUser = Boolean(ex && isSubtaskRunningForUser(ex, currentUserId));
          const isAutoStopped = Boolean(startingSubId && String(s.id) !== String(startingSubId) && wasRunningForCurrentUser);

          const isExplicitTargetStop = isExplicitStop && targetSubIdParam && String(s.id) === targetSubIdParam;
          const isStatusStoppingOthers =
            ex &&
            ex.status === "in_progress" &&
            s.status !== "in_progress" &&
            !wasRunningForCurrentUser &&
            !isExplicitTargetStop &&
            !(body.force_stop === true && isUserPlatformAdmin) &&
            s.status !== "completed" &&
            s.status !== "under_review" &&
            getActiveRunningSessions(ex).length > 0;

          const baseMerged = ex
            ? {
                ...ex,
                ...s,
                price: canModifyPriceAndPoints ? (s.price !== undefined ? s.price : ex.price) : ex.price,
                points: canModifyPriceAndPoints ? (s.points !== undefined ? s.points : ex.points) : (ex.points !== undefined ? ex.points : 20),
                penalty_points: canModifyPriceAndPoints ? (s.penalty_points !== undefined ? s.penalty_points : ex.penalty_points) : (ex.penalty_points !== undefined ? ex.penalty_points : 10),
                uploads: s.uploads !== undefined ? s.uploads : ex.uploads || [],
                work_updates: s.work_updates !== undefined ? s.work_updates : ex.work_updates || [],
                user_sessions: ex.user_sessions || s.user_sessions,
              }
            : {
                ...s,
                price: canModifyPriceAndPoints ? (s.price !== undefined ? parseFloat(String(s.price)) || 0 : 0) : 0,
                points: canModifyPriceAndPoints ? (s.points !== undefined ? s.points : 20) : 20,
                penalty_points: canModifyPriceAndPoints ? (s.penalty_points !== undefined ? s.penalty_points : 10) : 10,
              };

          if (isAutoStopped) {
            taskHistory.push({
              id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
              action: "stopped",
              timestamp: nowIso,
              user_id: currentUserId,
              user_name: currentUserName,
              user_role: currentUserRole,
              old_status: "in_progress",
              new_status: "pending",
              subtask_id: s.id || null,
              subtask_title: s.title || null,
              details: s.title ? `Deliverable "${s.title}" auto-stopped: deliverable "${body.subtask_title || 'another'}" started` : "Deliverable auto-stopped",
            });
            return stopUserSessionOnSubtask(baseMerged, currentUserId || 0, currentUserName, nowIso, "pending");
          }

          if (isStatusStoppingOthers) {
            return {
              ...baseMerged,
              status: ex.status,
              started_at: ex.started_at,
              started_by_id: ex.started_by_id,
              started_by_name: ex.started_by_name,
              stopped_at: ex.stopped_at || null,
              user_sessions: ex.user_sessions,
            };
          }

          if (isThisSubStarting && currentUserId) {
            return startUserSessionOnSubtask(baseMerged, currentUserId, currentUserName, nowIso);
          }

          const isStoppingForMeOrAll =
            (isExplicitTargetStop || (s.status !== "in_progress" && ex && ex.status === "in_progress")) &&
            (wasRunningForCurrentUser ||
              (body.force_stop === true && isUserPlatformAdmin) ||
              s.status === "completed" ||
              s.status === "under_review" ||
              (ex ? getActiveRunningSessions(ex).length === 0 : false));

          if (isStoppingForMeOrAll && currentUserId) {
            return stopUserSessionOnSubtask(
              baseMerged,
              currentUserId,
              currentUserName,
              nowIso,
              s.status || "pending",
              Boolean(body.force_stop === true && isUserPlatformAdmin),
            );
          }

          if (ex) {
            return {
              ...baseMerged,
              status: s.status || ex.status,
              started_at: ex.started_at || null,
              started_by_name: ex.started_by_name || null,
              started_by_id: ex.started_by_id || null,
              stopped_at: ex.stopped_at || null,
              stopped_by_name: ex.stopped_by_name || null,
              user_sessions: ex.user_sessions || s.user_sessions,
            };
          }
          return baseMerged;
        });
        params.push(JSON.stringify(subs));
        updates.push(`sub_tasks = $${params.length}::jsonb`);
        if (subs.length > 0 && canModifyPriceAndPoints) {
          const calcPrice = subs.reduce((sum: number, s: any) => sum + (parseFloat(s.price) || 0), 0);
          params.push(calcPrice);
          updates.push(`price = $${params.length}`);
          const calcHours = Math.round(subs.reduce((sum: number, s: any) => {
            const h = parseFloat(s.duration_hours || s.estimated_hours) || 0;
            const m = parseFloat(s.duration_minutes) || 0;
            return sum + h + (m / 60);
          }, 0) * 100) / 100;
          params.push(calcHours);
          updates.push(`estimated_hours = $${params.length}`);
          if (subs.every((s: any) => s.status === "completed" || s.is_completed)) {
            calcStatus = "completed";
          } else if (subs.some((s: any) => s.status === "recheck" || s.status === "rework")) {
            calcStatus = "rework";
          } else if (subs.some((s: any) => s.status === "in_progress")) {
            calcStatus = "in_progress";
          } else if (subs.every((s: any) => s.status === "under_review" || s.status === "completed" || s.is_completed)) {
            calcStatus = "under_review";
            markedUnderReview = true;
          } else if (subs.some((s: any) => s.status === "under_review")) {
            calcStatus = subs.some((s: any) => s.status === "pending") ? "pending" : "under_review";
            markedUnderReview = true;
          } else {
            calcStatus = "pending";
          }
          if (subs.some((s: any) => s.urgency === "urgent")) calcUrgency = "urgent";
          else if (subs.some((s: any) => s.urgency === "high")) calcUrgency = "high";
          else if (subs.some((s: any) => s.urgency === "medium")) calcUrgency = "medium";
          else calcUrgency = "low";
        }
      }
      const effectiveStatus =
        calcStatus === "in_progress" && isExplicitStop && !(body.force_stop === true)
          ? "in_progress"
          : status !== undefined
            ? status
            : calcStatus;
      if (effectiveStatus !== null && effectiveStatus !== undefined) {
        params.push(effectiveStatus);
        updates.push(`status = $${params.length}`);
        if (effectiveStatus === "completed" && (existingTask.is_daily_recurring || is_daily_recurring)) {
          params.push(todayDateStr);
          updates.push(`last_recurring_date = $${params.length}::date`);
        }
        // Automatic Points Award / Penalty
        if (effectiveStatus === "completed" && existingTask.status !== "completed") {
          const empId = existingTask.assigned_employee_id || (user as any)?.id;
          if (empId) {
            void recordPointsTransaction({
              employeeId: empId,
              institutionId: existingTask.institution_id,
              taskId: existingTask.id,
              pointType: "task_completed",
              points: Number(existingTask.points || points || 20),
              reason: `Task completed successfully: "${existingTask.title}"`,
              awardedBy: user ? (user as any).id : null,
            });
          }
        } else if (effectiveStatus === "cancelled" && existingTask.status !== "cancelled") {
          const empId = existingTask.assigned_employee_id || (user as any)?.id;
          if (empId) {
            void recordPointsTransaction({
              employeeId: empId,
              institutionId: existingTask.institution_id,
              taskId: existingTask.id,
              pointType: "task_failed",
              points: -Math.abs(Number(existingTask.penalty_points || penalty_points || 10)),
              reason: `Penalty for cancelled/unfollowed task: "${existingTask.title}"`,
              awardedBy: user ? (user as any).id : null,
            });
          }
        } else if ((effectiveStatus === "recheck" || effectiveStatus === "rework") && existingTask.status !== "recheck" && existingTask.status !== "rework") {
          const empId = existingTask.assigned_employee_id || (user as any)?.id;
          if (empId) {
            void recordPointsTransaction({
              employeeId: empId,
              institutionId: existingTask.institution_id,
              taskId: existingTask.id,
              pointType: "task_failed",
              points: -Math.abs(Number((existingTask.penalty_points || penalty_points || 10) / 2)),
              reason: `Deduction for task requiring rework/revision: "${existingTask.title}"`,
              awardedBy: user ? (user as any).id : null,
            });
          }
        }
      }
      const effectiveUrgency = urgency !== undefined ? urgency : calcUrgency;
      if (effectiveUrgency !== null && effectiveUrgency !== undefined) {
        params.push(effectiveUrgency);
        updates.push(`urgency = $${params.length}`);
      }
      const res = await db.query(
        `UPDATE operations_tasks SET ${updates.join(", ")} WHERE id = $1 RETURNING *`,
        params
      );
      const updatedTask = res.rows[0];
      notifyWorkChatOnTaskUpdate(user, existingTask, updatedTask, sub_tasks !== undefined);
      // Auto-sync staff attendance working hours, check-in count, checkout, and task hours
      const syncStaffId = updatedTask.assigned_employee_id || (user as any)?.id;
      const syncInstId = updatedTask.institution_id || (user as any)?.institution_id || (user as any)?.memberships?.[0]?.institution_id || 1;
      if (syncStaffId) {
        void syncTaskAttendanceToDatabase(db, syncStaffId, syncInstId).catch((e) =>
          console.error("Auto attendance sync error:", e)
        );
      }
      const syncedUsers = new Set<number>();
      if (syncStaffId) syncedUsers.add(Number(syncStaffId));
      if ((user as any)?.id) syncedUsers.add(Number((user as any).id));
      if (Array.isArray(updatedTask.sub_tasks)) {
        for (const st of updatedTask.sub_tasks) {
          for (const a of getSubtaskAssignees(st)) {
            const uid = Number(a.user_id || a.id);
            if (Number.isInteger(uid) && uid > 0) syncedUsers.add(uid);
          }
        }
      }
      for (const uid of syncedUsers) {
        if (uid !== Number(syncStaffId)) {
          void syncTaskAttendanceToDatabase(db, uid, syncInstId).catch((e) =>
            console.error("Auto attendance sync error for user", uid, e)
          );
        }
      }
      // If marked under review, notify admins
      if (markedUnderReview) {
        const staffName = user?.full_name || updatedTask.assigned_employee_name || "Staff Member";
        const staffId = updatedTask.assigned_employee_id || (user as any)?.id || null;
        void notifyAdminsForTaskReview(
          updatedTask.id,
          updatedTask.title,
          staffId,
          staffName,
          updatedTask.institution_id,
          user ? (user as any).id : null
        );
      }
      return NextResponse.json({ task: updatedTask });
    }
    const calcPoints = isOwnerOrAdmin
      ? (points !== undefined ? parseFloat(String(points)) : (parseFloat(String(existingTask.points)) || 20))
      : (parseFloat(String(existingTask.points)) || 20);
    const calcPenaltyPoints = isOwnerOrAdmin
      ? (penalty_points !== undefined ? parseFloat(String(penalty_points)) : (parseFloat(String(existingTask.penalty_points)) || 10))
      : (parseFloat(String(existingTask.penalty_points)) || 10);
    const assignedEmployees = Array.isArray(body.assigned_employees)
      ? body.assigned_employees
      : (existingTask.assigned_employees || []);
    const assignedEmpId = body.assigned_employee_id !== undefined
      ? (body.assigned_employee_id ? parseInt(String(body.assigned_employee_id)) : null)
      : (assignedEmployees.length > 0 && assignedEmployees[0]?.id ? parseInt(String(assignedEmployees[0].id)) : existingTask.assigned_employee_id);
    const assignedEmpName = body.assigned_employee_name !== undefined
      ? (body.assigned_employee_name?.trim() || null)
      : (assignedEmployees.length > 0 ? assignedEmployees.map((e: any) => e.name).filter(Boolean).join(", ") : existingTask.assigned_employee_name);
    const assignedEmpRole = body.assigned_employee_role !== undefined
      ? (body.assigned_employee_role?.trim() || null)
      : (assignedEmployees.length > 0 ? assignedEmployees.map((e: any) => e.role).filter(Boolean).join(", ") : existingTask.assigned_employee_role);
    const assignedEmpEmail = body.assigned_employee_email !== undefined
      ? (body.assigned_employee_email?.trim() || null)
      : (assignedEmployees.length > 0 && assignedEmployees[0]?.email ? assignedEmployees[0].email.trim() : existingTask.assigned_employee_email);
    let finalSubTasks = sub_tasks !== undefined ? (Array.isArray(sub_tasks) ? sub_tasks : []) : (existingTask.sub_tasks || []);
    if (sub_tasks !== undefined) {
      const existingSubs = Array.isArray(existingTask.sub_tasks) ? existingTask.sub_tasks : [];
      const existingMap = new Map<string, any>(existingSubs.map((s: any) => [String(s.id), s]));
      finalSubTasks = finalSubTasks.map((s: any) => {
        const ex = existingMap.get(String(s.id));
        if (ex) {
          return {
            ...ex,
            ...s,
            status: s.status || ex.status,
            uploads: s.uploads !== undefined ? s.uploads : ex.uploads || [],
            deliverables: s.deliverables !== undefined ? s.deliverables : ex.deliverables || [],
            comments: s.comments !== undefined ? s.comments : ex.comments || [],
            status_history: s.status_history !== undefined ? s.status_history : ex.status_history || [],
            work_updates: s.work_updates !== undefined ? s.work_updates : ex.work_updates || [],
            user_sessions: ex.user_sessions || s.user_sessions,
          };
        }
        return {
          ...s,
          points: s.points !== undefined ? s.points : 20,
          penalty_points: s.penalty_points !== undefined ? s.penalty_points : 10,
        };
      });
    }
    const finalInstId = body.institution_id !== undefined && isOwnerOrAdmin
      ? (body.institution_id && body.institution_id !== "none" && body.institution_id !== "all" ? Number(body.institution_id) : null)
      : existingTask.institution_id;

    const assignedClientsArr = body.assigned_clients !== undefined
      ? await enrichWorkForAssigneesWithUserIds(
          db,
          Array.isArray(body.assigned_clients) ? body.assigned_clients : []
        )
      : (existingTask.assigned_clients || []);
    const finalProjectFor = body.project_for !== undefined ? body.project_for : (existingTask.project_for || (assignedClientsArr.length > 0 ? "client" : "own_company"));
    const finalCompanyName = body.company_name !== undefined ? body.company_name : existingTask.company_name;
    const finalStartDate = body.start_date !== undefined ? (body.start_date ? new Date(body.start_date).toISOString() : null) : existingTask.start_date;
    const finalCurrency = body.currency !== undefined ? body.currency : (existingTask.currency || "INR");
    const finalCost = body.cost !== undefined ? (parseFloat(String(body.cost)) || 0) : (body.price !== undefined ? (parseFloat(String(body.price)) || 0) : (parseFloat(String(existingTask.cost || existingTask.price)) || 0));
    const finalPrice = price !== undefined ? (parseFloat(String(price)) || 0) : finalCost;
    const finalLiveUrl = body.live_url !== undefined ? normalizeUrl(body.live_url) : existingTask.live_url;
    const finalDemoUrl = body.demo_url !== undefined ? normalizeUrl(body.demo_url) : existingTask.demo_url;
    const finalProjectLeaderId = body.project_leader_id !== undefined ? (body.project_leader_id ? Number(body.project_leader_id) : null) : existingTask.project_leader_id;
    const finalProjectLeaderName = body.project_leader_name !== undefined ? (body.project_leader_name ? String(body.project_leader_name).trim() : null) : existingTask.project_leader_name;
    let finalProjectLeaderEmail = existingTask.project_leader_email ?? null;
    if (
      body.project_leader_id !== undefined &&
      Number(finalProjectLeaderId || 0) !== Number(existingTask.project_leader_id || 0)
    ) {
      if (finalProjectLeaderId) {
        const leaderEmailRes = await db
          .query<{ email: string | null }>(`SELECT email FROM users WHERE id = $1 LIMIT 1`, [finalProjectLeaderId])
          .catch(() => ({ rows: [] as Array<{ email: string | null }> }));
        finalProjectLeaderEmail = leaderEmailRes.rows[0]?.email ?? null;
      } else {
        finalProjectLeaderEmail = null;
      }
    }
    const finalAgreementDocUrl =
      body.agreement_document_url !== undefined
        ? (body.agreement_document_url ? String(body.agreement_document_url).trim() : null)
        : existingTask.agreement_document_url;
    const finalAgreementDocName =
      body.agreement_document_name !== undefined
        ? (body.agreement_document_name ? String(body.agreement_document_name).trim() : null)
        : existingTask.agreement_document_name;
    const finalDetails = details !== undefined ? (details?.trim() || null) : existingTask.details;
    const finalEstimatedHours = estimated_hours !== undefined ? (parseFloat(String(estimated_hours)) || 0) : (parseFloat(String(existingTask.estimated_hours)) || 0);
    const finalLoggedHours = logged_hours !== undefined ? (parseFloat(String(logged_hours)) || 0) : (parseFloat(String(existingTask.logged_hours)) || 0);
    const finalStatus = status !== undefined && status !== null && String(status).trim() !== "" ? String(status).trim() : (existingTask.status || "pending");
    const finalUrgency = urgency !== undefined && urgency !== null && String(urgency).trim() !== "" ? String(urgency).trim() : (existingTask.urgency || "medium");
    const finalIsDailyRecurring = is_daily_recurring !== undefined ? Boolean(is_daily_recurring) : Boolean(existingTask.is_daily_recurring);
    const finalTitle = (title !== undefined && title !== null && String(title).trim() !== "") ? String(title).trim() : existingTask.title;
    const finalProjectTypeId = body.project_type_id !== undefined ? (body.project_type_id ? Number(body.project_type_id) : null) : existingTask.project_type_id;
    const finalProjectTypeName = body.project_type_name !== undefined ? (body.project_type_name ? String(body.project_type_name).trim() : null) : existingTask.project_type_name;
    const finalPipelineId = body.pipeline_id !== undefined ? (body.pipeline_id ? Number(body.pipeline_id) : null) : existingTask.pipeline_id;
    const finalPipelineName = body.pipeline_name !== undefined ? (body.pipeline_name ? String(body.pipeline_name).trim() : null) : existingTask.pipeline_name;
    const finalPipelinePhases = body.pipeline_phases !== undefined ? (Array.isArray(body.pipeline_phases) ? body.pipeline_phases : []) : (Array.isArray(existingTask.pipeline_phases) ? existingTask.pipeline_phases : []);
    const finalCurrentPhaseIndex = body.current_phase_index !== undefined ? Number(body.current_phase_index) || 0 : (existingTask.current_phase_index || 0);

    const firstPutClientOnly = assignedClientsArr.find((c: any) => !c?.entity_type || c.entity_type === "client");
    const finalClientId = body.client_id !== undefined
      ? (body.client_id && body.client_id !== "none" ? parseInt(String(body.client_id).replace("vendor_", "")) : null)
      : (body.assigned_clients !== undefined
          ? (firstPutClientOnly?.entity_id || firstPutClientOnly?.id ? parseInt(String(firstPutClientOnly.entity_id || firstPutClientOnly.id)) : null)
          : existingTask.client_id);
    const finalClientName = body.client_name !== undefined
      ? (body.client_name?.trim() || null)
      : (assignedClientsArr.length > 0 ? assignedClientsArr.map((c: any) => c.company_name || c.name).filter(Boolean).join(", ") : existingTask.client_name);

    const res = await db.query(
      `UPDATE operations_tasks SET
        title = $1,
        client_id = $2,
        client_name = $3,
        price = $4,
        details = $5,
        assigned_employee_id = $6,
        assigned_employee_name = $7,
        assigned_employee_role = $8,
        assigned_employee_email = $9,
        estimated_hours = $10,
        logged_hours = $11,
        deadline = $12,
        status = $13,
        urgency = $14,
        sub_tasks = $15,
        is_daily_recurring = $16,
        points = $17,
        penalty_points = $18,
        assigned_employees = $19,
        institution_id = $20,
        history = $21::jsonb,
        assigned_clients = $22::jsonb,
        project_for = $23,
        company_name = $24,
        start_date = $25::timestamptz,
        currency = $26,
        cost = $27,
        live_url = $28,
        demo_url = $29,
        project_leader_id = $30,
        project_leader_name = $31,
        project_type_id = $33,
        project_type_name = $34,
        pipeline_id = $35,
        pipeline_name = $36,
        pipeline_phases = $37::jsonb,
        current_phase_index = $38,
        agreement_document_url = $39,
        agreement_document_name = $40,
        project_leader_email = $41,
        updated_at = NOW()
      WHERE id = $32
      RETURNING *`,
      [
        finalTitle,
        finalClientId,
        finalClientName,
        finalPrice,
        finalDetails,
        assignedEmpId,
        assignedEmpName,
        assignedEmpRole,
        assignedEmpEmail,
        finalEstimatedHours,
        finalLoggedHours,
        ((body.due_date !== undefined || body.deadline !== undefined) ? (body.due_date ? new Date(body.due_date).toISOString() : (body.deadline ? new Date(body.deadline).toISOString() : null)) : existingTask.deadline),
        finalStatus,
        finalUrgency,
        JSON.stringify(finalSubTasks),
        finalIsDailyRecurring,
        calcPoints,
        calcPenaltyPoints,
        JSON.stringify(assignedEmployees),
        finalInstId,
        JSON.stringify([
          ...(Array.isArray(existingTask.history) ? existingTask.history : []),
          {
            id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            action: "modified",
            timestamp: new Date().toISOString(),
            user_id: user?.id || null,
            user_name: (user as any)?.full_name || (user as any)?.name || (user as any)?.email || "User",
            user_role: (user as any)?.role || "Staff",
            details: "Task definition updated",
            new_status: finalStatus,
          }
        ].slice(-100)),
        JSON.stringify(assignedClientsArr),
        finalProjectFor,
        finalCompanyName,
        finalStartDate,
        finalCurrency,
        finalCost,
        finalLiveUrl,
        finalDemoUrl,
        finalProjectLeaderId,
        finalProjectLeaderName,
        id,
        finalProjectTypeId,
        finalProjectTypeName,
        finalPipelineId,
        finalPipelineName,
        JSON.stringify(finalPipelinePhases),
        finalCurrentPhaseIndex,
        finalAgreementDocUrl,
        finalAgreementDocName,
        finalProjectLeaderEmail,
      ]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }
    const updatedTask = res.rows[0];
    notifyWorkChatOnTaskUpdate(user, existingTask, updatedTask, sub_tasks !== undefined);
    // Auto-sync staff attendance working hours, check-in count, checkout, and task hours
    const syncStaffId = updatedTask.assigned_employee_id || (user as any)?.id;
    const syncInstId = updatedTask.institution_id || (user as any)?.institution_id;
    if (syncStaffId && syncInstId) {
      void syncTaskAttendanceToDatabase(db, syncStaffId, syncInstId).catch((e) =>
        console.error("Auto attendance sync error:", e)
      );
    }
    if (finalStatus === "completed" && existingTask.status !== "completed") {
      const empId = updatedTask.assigned_employee_id || (user as any)?.id;
      if (empId) {
        void recordPointsTransaction({
          employeeId: empId,
          institutionId: updatedTask.institution_id,
          taskId: updatedTask.id,
          pointType: "task_completed",
          points: Number(updatedTask.points || 20),
          reason: `Task completed successfully: "${updatedTask.title}"`,
          awardedBy: user ? (user as any).id : null,
        });
      }
    } else if (finalStatus === "cancelled" && existingTask.status !== "cancelled") {
      const empId = updatedTask.assigned_employee_id || (user as any)?.id;
      if (empId) {
        void recordPointsTransaction({
          employeeId: empId,
          institutionId: updatedTask.institution_id,
          taskId: updatedTask.id,
          pointType: "task_failed",
          points: -Math.abs(Number(updatedTask.penalty_points || 10)),
          reason: `Penalty for cancelled/unfollowed task: "${updatedTask.title}"`,
          awardedBy: user ? (user as any).id : null,
        });
      }
    }
    if (markedUnderReview || (finalStatus === "under_review" && existingTask.status !== "under_review")) {
      const staffName = user?.full_name || updatedTask.assigned_employee_name || "Staff Member";
      const staffId = updatedTask.assigned_employee_id || (user as any)?.id || null;
      void notifyAdminsForTaskReview(
        updatedTask.id,
        updatedTask.title,
        staffId,
        staffName,
        updatedTask.institution_id,
        user ? (user as any).id : null
      );
    }
    return NextResponse.json({ task: updatedTask });
  } catch (error: any) {
    console.error("[Operations Tasks PUT] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to update task" }, { status: 500 });
  }
}
async function recordPointsTransaction({
  employeeId,
  institutionId,
  taskId,
  subtaskId,
  pointType,
  points,
  reason,
  awardedBy,
}: {
  employeeId: number;
  institutionId?: number | null;
  taskId?: number | null;
  subtaskId?: string | null;
  pointType: string;
  points: number;
  reason: string;
  awardedBy?: number | null;
}) {
  try {
    await db.query(
      `INSERT INTO staff_performance_points_ledger (
        employee_id, institution_id, task_id, subtask_id, point_type, points, reason, awarded_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
      [
        employeeId,
        institutionId || null,
        taskId || null,
        subtaskId || null,
        pointType,
        points,
        reason,
        awardedBy || null,
      ]
    );
  } catch (err) {
    console.error("[recordPointsTransaction] Error logging points:", err);
  }
}
async function notifyAdminsForTaskReview(
  taskId: number,
  taskTitle: string,
  staffId: number | null,
  staffName: string,
  institutionId: number | null,
  actorUserId: number | null
) {
  try {
    const recipientIds = new Set<number>();
    // Platform Admins
    const platformAdmins = await db.query(
      `SELECT u.id
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       WHERE (u.is_super_admin = TRUE OR r.code = 'platform_admin')
         AND COALESCE(u.is_deleted, FALSE) = FALSE`
    ).catch(() => ({ rows: [] }));
    platformAdmins.rows.forEach((row: any) => recipientIds.add(Number(row.id)));
    // Institution Admins
    if (institutionId) {
      const instAdmins = await db.query(
        `SELECT u.id
         FROM users u
         INNER JOIN institution_memberships im ON im.user_id = u.id
         INNER JOIN roles r ON r.id = im.role_id
         WHERE im.institution_id = $1
           AND im.is_active = TRUE
           AND COALESCE(im.is_deleted, FALSE) = FALSE
           AND r.code IN ('institution_admin', 'school_owner', 'college_owner', 'university_owner', 'principal', 'director')`,
        [institutionId]
      ).catch(() => ({ rows: [] }));
      instAdmins.rows.forEach((row: any) => recipientIds.add(Number(row.id)));
    }
    const recipients = Array.from(recipientIds).filter((id) => id !== actorUserId);
    if (recipients.length === 0) return;
    // Send "Task Submitted for Review" notification
    await createAndDispatchNotification({
      type: "tasks.under_review",
      recipients,
      institutionId: institutionId || null,
      entityType: "operation_task",
      entityId: taskId,
      priority: "high",
      title: "📋 Task Submitted for Review",
      message: `${staffName} marked "${taskTitle}" as Under Review. Please review deliverables and approve or request revision.`,
      payload: {
        task_id: taskId,
        task_title: taskTitle,
        staff_id: staffId,
        staff_name: staffName,
      },
      createdBy: actorUserId,
    });
    // Check if staff has any remaining active tasks
    if (staffId) {
      const activeTasksRes = await db.query(
        `SELECT id, status, sub_tasks
         FROM operations_tasks
         WHERE (assigned_employee_id = $1 OR sub_tasks::text ILIKE $2)
           AND id != $3
           AND status IN ('pending', 'in_progress', 'recheck', 'rework')`,
        [staffId, `%"assigned_employee_id":${staffId}%`, taskId]
      ).catch(() => ({ rows: [] }));
      let remainingActiveCount = 0;
      for (const row of activeTasksRes.rows) {
        if (["pending", "in_progress", "recheck", "rework"].includes(row.status)) {
          remainingActiveCount++;
        }
      }
      // If no other active tasks remain, alert admins immediately!
      if (remainingActiveCount <= 0) {
        await createAndDispatchNotification({
          type: "tasks.staff_idle_assign_new",
          recipients,
          institutionId: institutionId || null,
          entityType: "operation_task",
          entityId: taskId,
          priority: "critical",
          title: "⚡ Staff Has No Remaining Tasks - Action Required",
          message: `${staffName} has submitted all assigned deliverables for review and currently has 0 tasks to work on. Please assign new tasks immediately.`,
          payload: {
            staff_id: staffId,
            staff_name: staffName,
            just_completed_task_id: taskId,
          },
          createdBy: actorUserId,
        });
      }
    }
  } catch (err) {
    console.error("[notifyAdminsForTaskReview] Error sending notification:", err);
  }
}
async function createAndDispatchNotification({
  type,
  title,
  message,
  priority,
  recipients,
  institutionId,
  entityType,
  entityId,
  payload,
  createdBy,
}: {
  type: string;
  title: string;
  message: string;
  priority: string;
  recipients: number[];
  institutionId: number | null;
  entityType: string;
  entityId: number;
  payload: Record<string, unknown>;
  createdBy: number | null;
}) {
  if (recipients.length === 0) return;
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const notifRes = await client.query(
      `INSERT INTO notifications (
         type, title, message, priority, entity_type, entity_id, payload, created_by, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, timezone('Asia/Kolkata', NOW()))
       RETURNING id::text, type, title, message, priority`,
      [type, title, message, priority, entityType, entityId, JSON.stringify(payload), createdBy]
    );
    const notification = notifRes.rows[0];
    if (notification) {
      await client.query(
        `INSERT INTO notification_recipients (notification_id, user_id, delivered_at)
         SELECT $1::bigint, unnest($2::int[]), timezone('Asia/Kolkata', NOW())
         ON CONFLICT (notification_id, user_id) DO NOTHING`,
        [notification.id, recipients]
      );
    }
    await client.query("COMMIT");
    void publishRealtimeNotification({
      recipientIds: recipients,
      notification: {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        priority: notification.priority,
      },
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("[createAndDispatchNotification] Error:", err);
  } finally {
    client.release();
  }
}
export async function DELETE(req: Request) {
  try {
    await ensureFeatureSchema();
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const url = new URL(req.url);
    const idParam = url.searchParams.get("id");
    const taskId = Number(idParam);
    if (!idParam || !Number.isInteger(taskId) || taskId <= 0) {
      return NextResponse.json({ error: "Valid Task ID is required" }, { status: 400 });
    }
    const roleCodes: string[] = (user as any)?.role_codes || [(user as any)?.role || (user as any)?.primary_role || ""];
    const isOwnerOrAdmin =
      Boolean((user as any)?.is_super_admin) ||
      Boolean((user as any)?.has_business_profile) ||
      Boolean((user as any)?.has_professional_profile) ||
      roleCodes.some((r) =>
        [
          "platform_admin",
          "super_admin",
          "institution_admin",
          "business_owner",
          "professional_provider",
          "head_of_operations",
          "school_owner",
          "college_owner",
          "university_owner",
          "director",
          "principal",
        ].includes(r)
      );
    const taskCheck = await db.query(`SELECT created_by FROM operations_tasks WHERE id = $1`, [taskId]);
    if (taskCheck.rows.length === 0) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }
    if (!isOwnerOrAdmin && Number(taskCheck.rows[0].created_by) !== Number(user.id)) {
      return NextResponse.json(
        { error: "You can only delete tasks that you created." },
        { status: 403 }
      );
    }

    const cleanup = await cleanupWorkChatForDeletedTask(taskId);
    await db.query(`DELETE FROM operations_tasks WHERE id = $1`, [taskId]);

    const audience = Array.from(new Set([...cleanup.audienceIds, Number(user.id)])).filter(
      (uid) => Number.isInteger(uid) && uid > 0
    );
    emitWorkChatEvent({
      type: "work_deleted",
      taskId,
      institutionId: cleanup.institutionId,
      participantIds: audience,
      payload: {
        taskId,
        title: cleanup.title,
        deletedBy: Number(user.id),
      },
      emittedAt: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, message: "Task deleted successfully", deletedTaskId: taskId });
  } catch (error: any) {
    console.error("[Operations Tasks DELETE] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete task" }, { status: 500 });
  }
}