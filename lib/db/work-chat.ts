import { randomBytes } from "crypto";
import { db } from "@/lib/db/db";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { emitWorkChatEvent } from "@/lib/realtime/work-chat-bus";
import { publishRealtimeNotification } from "@/lib/notifications/socket-publisher";
import {
  isInstitutionAdminUser,
  isPlatformAdminUser,
  type InstitutionMembership,
} from "@/lib/auth/permissions";
import {
  doesUserMatchSubtask,
  getActiveRunningSessions,
  isSubtaskRunningForUser,
  startUserSessionOnSubtask,
  stopUserSessionOnSubtask,
  type SubtaskUserSession,
} from "@/lib/operations/work-for-helpers";
import { resolveUserWorkForIdentity } from "@/lib/operations/work-for-server";

export interface WorkSubTaskUpdateItem {
  id: string;
  notes: string;
  status?: string;
  file_url?: string | null;
  file_name?: string | null;
  file_type?: string | null;
  created_at: string;
  created_by_id: number | string;
  created_by_name: string;
  created_by_role?: string;
}

export interface WorkDeliverableHistoryItem {
  id?: string;
  action: string;
  status?: string;
  previous_status?: string;
  changed_at: string;
  changed_by_id?: number | string | null;
  changed_by_name: string;
  notes?: string | null;
}

export interface WorkDeliverableCommentItem {
  id: string;
  user_id: number | string | null;
  user_name: string;
  user_role?: string;
  comment: string;
  created_at: string;
}

export interface WorkSubTaskDeliverableItem {
  id: string;
  file_name: string;
  file_url: string;
  file_type?: string | null;
  file_size?: number;
  notes?: string | null;
  status: string;
  uploaded_at: string;
  uploaded_by_id: number | string;
  uploaded_by_name: string;
  status_modified_at?: string | null;
  status_modified_by_id?: number | string | null;
  status_modified_by_name?: string | null;
  status_history: WorkDeliverableHistoryItem[];
  comments: WorkDeliverableCommentItem[];
}

export interface WorkSubTaskAssigneeItem {
  id: number;
  name: string;
  role?: string | null;
  email?: string | null;
}

export interface WorkSubTaskItem {
  id: string;
  title: string;
  price?: number;
  status: string;
  urgency: string | null;
  assigned_employee_id: number | null;
  assigned_employee_name: string | null;
  assigned_employees?: WorkSubTaskAssigneeItem[];
  deadline_date: string | null;
  deadline_time: string | null;
  is_daily_recurring: boolean;
  created_at: string | null;
  created_by_id?: number | null;
  deliverable?: string | null;
  notes?: string | null;
  started_at?: string | null;
  started_by_id?: number | string | null;
  started_by_name?: string | null;
  stopped_at?: string | null;
  stopped_by_id?: number | string | null;
  stopped_by_name?: string | null;
  logged_minutes?: number;
  user_sessions?: Record<string, SubtaskUserSession>;
  work_updates: WorkSubTaskUpdateItem[];
  deliverables: WorkSubTaskDeliverableItem[];
  uploads_count: number;
}

export interface WorkThreadSummary {
  task_id: number;
  title: string;
  status: string;
  urgency: string;
  institution_id: number | null;
  client_name: string | null;
  assigned_employee_name: string | null;
  project_leader_name: string | null;
  created_by: number | null;
  cost?: number;
  price?: number;
  currency?: string;
  sub_tasks: WorkSubTaskItem[];
  last_message_id: number | null;
  last_message: string | null;
  last_sender_name: string | null;
  last_message_at: string | null;
  message_count: number;
  unread_count: number;
  participant_count: number;
  access_mode?: "assigned_only" | "approval_required" | "anyone_with_link";
  can_participate?: boolean;
  approval_status?: "assigned" | "approved" | "pending" | "rejected" | "none";
  share_token?: string | null;
  pending_requests_count?: number;
  source_type?: string | null;
  source_id?: string | null;
  source_details?: Record<string, unknown> | null;
}

export interface WorkChatMessageRow {
  id: number;
  task_id: number;
  institution_id: number | null;
  sender_id: number;
  sender_name: string;
  sender_role: string;
  sender_avatar: string | null;
  message: string;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  sub_task_id: string | null;
  sub_task_title: string | null;
  reply_to_message_id?: number | null;
  reply_to_sender_name?: string | null;
  reply_to_message?: string | null;
  edited_at?: string | null;
  created_at: string;
}

export interface WorkTaskDetail {
  id: number;
  title: string;
  status: string;
  urgency: string;
  institution_id: number | null;
  client_id: number | null;
  client_name: string | null;
  created_by: number | null;
  created_at?: string | null;
  cost?: number | string | null;
  price?: number | string | null;
  currency?: string | null;
  assigned_employee_id: number | null;
  assigned_employee_name: string | null;
  project_leader_id: number | null;
  project_leader_name: string | null;
  assigned_employees: unknown;
  sub_tasks: unknown;
  assigned_clients: unknown;
  access_mode?: "assigned_only" | "approval_required" | "anyone_with_link";
  share_token?: string | null;
  can_participate?: boolean;
  approval_status?: "assigned" | "approved" | "pending" | "rejected" | "none";
  pending_requests_count?: number;
  source_type?: string | null;
  source_id?: string | null;
  source_details?: Record<string, unknown> | null;
}

export type WorkChatAccessMode = "assigned_only" | "approval_required" | "anyone_with_link";
export type WorkChatShareRole = "viewer" | "commenter" | "editor";

export interface WorkChatAccessRequestRow {
  id: number;
  task_id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  user_role: string;
  chat_role?: WorkChatShareRole;
  status: "pending" | "approved" | "rejected";
  access_via: string;
  request_note: string | null;
  reviewed_by: number | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface WorkChatInviteRow {
  id: number;
  task_id: number;
  email: string;
  user_id: number | null;
  chat_role: WorkChatShareRole;
  invite_token: string;
  status: "invited" | "accepted" | "revoked";
  message: string | null;
  invited_by: number | null;
  accepted_at: string | null;
  created_at: string;
  updated_at: string;
}

type AuthUserLike = {
  id: number;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  primary_role?: string | null;
  role_codes?: string[];
  roles?: string[];
  is_super_admin?: boolean;
  has_business_profile?: boolean;
  has_professional_profile?: boolean;
  memberships?: InstitutionMembership[];
};

let ensuredWorkChatSchema = false;

export async function ensureWorkChatTables(): Promise<void> {
  if (ensuredWorkChatSchema) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS work_chat_messages (
      id SERIAL PRIMARY KEY,
      task_id INTEGER NOT NULL,
      institution_id INTEGER,
      sender_id INTEGER NOT NULL,
      sender_name VARCHAR(255) NOT NULL,
      sender_role VARCHAR(100) NOT NULL DEFAULT '',
      sender_avatar TEXT,
      message TEXT NOT NULL DEFAULT '',
      attachment_url TEXT,
      attachment_name VARCHAR(255),
      attachment_type VARCHAR(100),
      sub_task_id VARCHAR(120),
      sub_task_title VARCHAR(255),
      reply_to_message_id INTEGER,
      reply_to_sender_name VARCHAR(255),
      reply_to_message TEXT,
      edited_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE work_chat_messages ADD COLUMN IF NOT EXISTS sub_task_id VARCHAR(120);
    ALTER TABLE work_chat_messages ADD COLUMN IF NOT EXISTS sub_task_title VARCHAR(255);
    ALTER TABLE work_chat_messages ADD COLUMN IF NOT EXISTS reply_to_message_id INTEGER;
    ALTER TABLE work_chat_messages ADD COLUMN IF NOT EXISTS reply_to_sender_name VARCHAR(255);
    ALTER TABLE work_chat_messages ADD COLUMN IF NOT EXISTS reply_to_message TEXT;
    ALTER TABLE work_chat_messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS idx_work_chat_messages_task_id ON work_chat_messages (task_id, id DESC);

    CREATE TABLE IF NOT EXISTS work_chat_reads (
      task_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      last_read_message_id INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (task_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS work_chat_access_settings (
      task_id INTEGER PRIMARY KEY,
      access_mode VARCHAR(30) NOT NULL DEFAULT 'assigned_only',
      share_token VARCHAR(120) UNIQUE NOT NULL,
      updated_by INTEGER,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS work_chat_access_requests (
      id SERIAL PRIMARY KEY,
      task_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      user_name VARCHAR(255) NOT NULL DEFAULT '',
      user_email VARCHAR(255) NOT NULL DEFAULT '',
      user_role VARCHAR(100) NOT NULL DEFAULT '',
      chat_role VARCHAR(30) NOT NULL DEFAULT 'editor',
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      access_via VARCHAR(30) NOT NULL DEFAULT 'request',
      request_note TEXT,
      reviewed_by INTEGER,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (task_id, user_id)
    );
    ALTER TABLE work_chat_access_requests ADD COLUMN IF NOT EXISTS chat_role VARCHAR(30) NOT NULL DEFAULT 'editor';
    CREATE INDEX IF NOT EXISTS idx_work_chat_access_req_task ON work_chat_access_requests (task_id, status);

    CREATE TABLE IF NOT EXISTS work_chat_invites (
      id SERIAL PRIMARY KEY,
      task_id INTEGER NOT NULL,
      email VARCHAR(255) NOT NULL,
      user_id INTEGER,
      chat_role VARCHAR(30) NOT NULL DEFAULT 'editor',
      invite_token VARCHAR(120) UNIQUE NOT NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'invited',
      message TEXT,
      invited_by INTEGER,
      accepted_by INTEGER,
      accepted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (task_id, email)
    );
    CREATE INDEX IF NOT EXISTS idx_work_chat_invites_task ON work_chat_invites (task_id, status);
    CREATE INDEX IF NOT EXISTS idx_work_chat_invites_token ON work_chat_invites (invite_token);
    ALTER TABLE operations_tasks ADD COLUMN IF NOT EXISTS source_type VARCHAR(30);
    ALTER TABLE operations_tasks ADD COLUMN IF NOT EXISTS source_id VARCHAR(100);
    ALTER TABLE operations_tasks ADD COLUMN IF NOT EXISTS source_details JSONB DEFAULT '{}'::jsonb;
  `);
  // Purge any orphaned chat records whose parent work no longer exists in operations_tasks.
  await db
    .query(`
      DELETE FROM work_chat_messages m
      WHERE NOT EXISTS (SELECT 1 FROM operations_tasks t WHERE t.id = m.task_id);
      DELETE FROM work_chat_reads r
      WHERE NOT EXISTS (SELECT 1 FROM operations_tasks t WHERE t.id = r.task_id);
      DELETE FROM work_chat_access_requests ar
      WHERE NOT EXISTS (SELECT 1 FROM operations_tasks t WHERE t.id = ar.task_id);
      DELETE FROM work_chat_access_settings s
      WHERE NOT EXISTS (SELECT 1 FROM operations_tasks t WHERE t.id = s.task_id);
      DELETE FROM work_chat_invites i
      WHERE NOT EXISTS (SELECT 1 FROM operations_tasks t WHERE t.id = i.task_id);
    `)
    .catch(() => {});
  ensuredWorkChatSchema = true;
}

/**
 * Removes all Work Chat rows and related notifications for a deleted work task,
 * and returns the affected audience IDs so real-time clients can drop the thread.
 */
export async function cleanupWorkChatForDeletedTask(taskId: number): Promise<{
  title: string | null;
  institutionId: number | null;
  audienceIds: number[];
}> {
  await ensureWorkChatTables();
  const audience = new Set<number>();
  let title: string | null = null;
  let institutionId: number | null = null;

  try {
    const taskRes = await db.query<WorkTaskDetail>(
      `SELECT id, title, status, urgency, institution_id, client_id, client_name,
              created_by, created_at, assigned_employee_id, assigned_employee_name,
              project_leader_id, project_leader_name, assigned_employees, sub_tasks, assigned_clients
       FROM operations_tasks
       WHERE id = $1
       LIMIT 1`,
      [taskId],
    );
    const task = taskRes.rows[0];
    if (task) {
      title = task.title || null;
      institutionId = task.institution_id ?? null;
      for (const id of extractWorkParticipantIds(task)) {
        audience.add(id);
      }
      if (institutionId && institutionId > 0) {
        const adminRes = await db.query<{ user_id: number }>(
          `SELECT DISTINCT im.user_id
           FROM institution_memberships im
           JOIN roles r ON r.id = im.role_id
           WHERE im.institution_id = $1
             AND im.is_active = TRUE
             AND COALESCE(im.is_deleted, FALSE) = FALSE
             AND r.code IN ('institution_admin', 'business_owner', 'head_of_operations', 'school_owner', 'college_owner', 'university_owner', 'director', 'principal')`,
          [institutionId],
        );
        for (const r of adminRes.rows) {
          if (Number(r.user_id) > 0) audience.add(Number(r.user_id));
        }
      }
    }

    const [reqUsersRes, readUsersRes] = await Promise.all([
      db.query<{ user_id: number }>(
        `SELECT DISTINCT user_id FROM work_chat_access_requests WHERE task_id = $1`,
        [taskId],
      ),
      db.query<{ user_id: number }>(
        `SELECT DISTINCT user_id FROM work_chat_reads WHERE task_id = $1`,
        [taskId],
      ),
    ]);
    for (const r of [...reqUsersRes.rows, ...readUsersRes.rows]) {
      if (Number(r.user_id) > 0) audience.add(Number(r.user_id));
    }
  } catch {
    // Proceed with cleanup even if audience resolution partially fails
  }

  await Promise.all([
    db.query(`DELETE FROM work_chat_messages WHERE task_id = $1`, [taskId]),
    db.query(`DELETE FROM work_chat_reads WHERE task_id = $1`, [taskId]),
    db.query(`DELETE FROM work_chat_access_requests WHERE task_id = $1`, [taskId]),
    db.query(`DELETE FROM work_chat_access_settings WHERE task_id = $1`, [taskId]),
    db.query(`DELETE FROM work_chat_invites WHERE task_id = $1`, [taskId]),
    db
      .query(
        `DELETE FROM notifications
         WHERE (entity_type IN ('work_chat', 'operation_task', 'operations_task', 'task') AND entity_id = $1)
            OR (payload->>'taskId' = $2)`,
        [taskId, String(taskId)],
      )
      .catch(() => {}),
  ]);

  return {
    title,
    institutionId,
    audienceIds: Array.from(audience),
  };
}

function resolveUserInstitutionIds(user: AuthUserLike): number[] {
  const ids = new Set<number>();
  if (Array.isArray(user.memberships)) {
    for (const m of user.memberships) {
      const n = Number(m?.institution_id);
      if (Number.isInteger(n) && n > 0) ids.add(n);
    }
  }
  const config = getFrontendConfig();
  if (config.mode === "business" && config.businessId && config.businessId > 0) {
    ids.add(config.businessId);
  }
  if (config.institutionId && config.institutionId > 0) {
    ids.add(config.institutionId);
  }
  return Array.from(ids);
}

function collectNumericIdsFromJson(value: unknown, out: Set<number>): void {
  if (!Array.isArray(value)) return;
  for (const item of value) {
    if (typeof item === "number" && Number.isInteger(item) && item > 0) {
      out.add(item);
      continue;
    }
    if (typeof item === "string" && /^\d+$/.test(item.trim())) {
      out.add(Number(item.trim()));
      continue;
    }
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      for (const k of ["user_id", "id", "employee_id", "assigned_employee_id"]) {
        const n = Number(rec[k]);
        if (Number.isInteger(n) && n > 0) out.add(n);
      }
      if (Array.isArray(rec.assigned_employees)) {
        collectNumericIdsFromJson(rec.assigned_employees, out);
      }
      if (Array.isArray(rec.assigned_staff_ids)) {
        collectNumericIdsFromJson(rec.assigned_staff_ids, out);
      }
    }
  }
}

function resolveSubTaskCreatedAt(rec: Record<string, unknown>, rawId: string, fallbackCreatedAt?: unknown): string | null {
  if (typeof rec.created_at === "string" && rec.created_at.trim()) {
    const parsed = new Date(rec.created_at.trim());
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  const idMatch = rawId.match(/^(?:sub|st)_(\d{13})(?:_|$)/);
  if (idMatch) {
    const ms = Number(idMatch[1]);
    if (Number.isFinite(ms) && ms > 0) {
      const parsed = new Date(ms);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    }
  }
  if (fallbackCreatedAt != null) {
    const parsed = new Date(String(fallbackCreatedAt));
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return null;
}

export function normalizeWorkSubTasks(raw: unknown, fallbackCreatedAt?: unknown): WorkSubTaskItem[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];

  const items: WorkSubTaskItem[] = [];
  list.forEach((entry, idx) => {
    if (!entry || typeof entry !== "object") return;
    const rec = entry as Record<string, unknown>;
    const rawTitle = typeof rec.title === "string" ? rec.title.trim() : "";
    if (!rawTitle) return;
    const rawId = rec.id != null ? String(rec.id).trim() : "";
    const empId = Number(rec.assigned_employee_id);
    const rawUpdates = Array.isArray(rec.work_updates) ? rec.work_updates : [];
    const workUpdates: WorkSubTaskUpdateItem[] = [];
    for (const u of rawUpdates) {
      if (!u || typeof u !== "object") continue;
      const uRec = u as Record<string, unknown>;
      const uNotes = typeof uRec.notes === "string" ? uRec.notes.trim() : "";
      const uFileUrl = typeof uRec.file_url === "string" ? uRec.file_url.trim() : "";
      const uStatus = typeof uRec.status === "string" ? uRec.status.trim() : "";
      if (!uNotes && !uFileUrl && !uStatus) continue;
      workUpdates.push({
        id: uRec.id != null ? String(uRec.id) : `upd-${workUpdates.length + 1}`,
        notes: uNotes,
        status: uStatus || undefined,
        file_url: uFileUrl || null,
        file_name: typeof uRec.file_name === "string" ? uRec.file_name : null,
        file_type: typeof uRec.file_type === "string" ? uRec.file_type : null,
        created_at:
          typeof uRec.created_at === "string" && uRec.created_at
            ? uRec.created_at
            : new Date().toISOString(),
        created_by_id:
          typeof uRec.created_by_id === "number" || typeof uRec.created_by_id === "string"
            ? uRec.created_by_id
            : "",
        created_by_name:
          typeof uRec.created_by_name === "string" && uRec.created_by_name.trim()
            ? uRec.created_by_name.trim()
            : "Team Member",
        created_by_role:
          typeof uRec.created_by_role === "string" ? uRec.created_by_role : undefined,
      });
    }
    const rawUploads = Array.isArray(rec.uploads) ? rec.uploads : [];
    const deliverables: WorkSubTaskDeliverableItem[] = [];
    for (const d of rawUploads) {
      if (!d || typeof d !== "object") continue;
      const dRec = d as Record<string, unknown>;
      const fName = typeof dRec.file_name === "string" ? dRec.file_name.trim() : "";
      const fUrl = typeof dRec.file_url === "string" ? dRec.file_url.trim() : "";
      if (!fName && !fUrl) continue;
      const rawHist = Array.isArray(dRec.status_history) ? dRec.status_history : [];
      const statusHistory: WorkDeliverableHistoryItem[] = rawHist
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === "object"))
        .map((h) => ({
          id: h.id != null ? String(h.id) : undefined,
          action: typeof h.action === "string" && h.action ? h.action : "uploaded",
          status: typeof h.status === "string" ? h.status : undefined,
          previous_status: typeof h.previous_status === "string" ? h.previous_status : undefined,
          changed_at:
            typeof h.changed_at === "string" && h.changed_at
              ? h.changed_at
              : new Date().toISOString(),
          changed_by_id:
            typeof h.changed_by_id === "number" || typeof h.changed_by_id === "string"
              ? h.changed_by_id
              : null,
          changed_by_name:
            typeof h.changed_by_name === "string" && h.changed_by_name.trim()
              ? h.changed_by_name.trim()
              : "Team Member",
          notes: typeof h.notes === "string" ? h.notes : null,
        }));

      const rawComments = Array.isArray(dRec.comments) ? dRec.comments : [];
      const comments: WorkDeliverableCommentItem[] = rawComments
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
        .map((c, cIdx) => ({
          id: c.id != null ? String(c.id) : `comm-${cIdx + 1}`,
          user_id:
            typeof c.user_id === "number" || typeof c.user_id === "string" ? c.user_id : null,
          user_name:
            typeof c.user_name === "string" && c.user_name.trim()
              ? c.user_name.trim()
              : "Team Member",
          user_role: typeof c.user_role === "string" ? c.user_role : undefined,
          comment: typeof c.comment === "string" ? c.comment : "",
          created_at:
            typeof c.created_at === "string" && c.created_at
              ? c.created_at
              : new Date().toISOString(),
        }))
        .filter((c) => Boolean(c.comment.trim()));

      const normalizedDelivStatus =
        typeof dRec.status === "string" && dRec.status.trim() ? dRec.status.trim() : "pending";
      const latestStatusHist = statusHistory
        .slice()
        .reverse()
        .find(
          (h) =>
            h.action === "status_changed" &&
            (!h.status || h.status.toLowerCase() === normalizedDelivStatus.toLowerCase()),
        );
      const statusModifiedByName =
        typeof dRec.status_modified_by_name === "string" && dRec.status_modified_by_name.trim()
          ? dRec.status_modified_by_name.trim()
          : latestStatusHist?.changed_by_name || null;
      const statusModifiedById =
        typeof dRec.status_modified_by_id === "number" ||
        typeof dRec.status_modified_by_id === "string"
          ? dRec.status_modified_by_id
          : latestStatusHist?.changed_by_id ?? null;
      const statusModifiedAt =
        typeof dRec.status_modified_at === "string" && dRec.status_modified_at
          ? dRec.status_modified_at
          : latestStatusHist?.changed_at || null;

      deliverables.push({
        id: dRec.id != null ? String(dRec.id) : `deliv-${deliverables.length + 1}`,
        file_name: fName || "Deliverable",
        file_url: fUrl,
        file_type: typeof dRec.file_type === "string" ? dRec.file_type : null,
        file_size: typeof dRec.file_size === "number" ? dRec.file_size : undefined,
        notes: typeof dRec.notes === "string" && dRec.notes.trim() ? dRec.notes.trim() : null,
        status: normalizedDelivStatus,
        uploaded_at:
          typeof dRec.uploaded_at === "string" && dRec.uploaded_at
            ? dRec.uploaded_at
            : new Date().toISOString(),
        uploaded_by_id:
          typeof dRec.uploaded_by_id === "number" || typeof dRec.uploaded_by_id === "string"
            ? dRec.uploaded_by_id
            : "",
        uploaded_by_name:
          typeof dRec.uploaded_by_name === "string" && dRec.uploaded_by_name.trim()
            ? dRec.uploaded_by_name.trim()
            : "Team Member",
        status_modified_at: statusModifiedAt,
        status_modified_by_id: statusModifiedById,
        status_modified_by_name: statusModifiedByName,
        status_history: statusHistory,
        comments,
      });
    }
    const rawSubCost = parseFloat(String(rec.price ?? rec.cost ?? 0)) || 0;
    const rawAssignedEmployees = Array.isArray(rec.assigned_employees) ? rec.assigned_employees : [];
    const normalizedAssignees: WorkSubTaskAssigneeItem[] = [];
    const seenAssigneeIds = new Set<number>();
    for (const a of rawAssignedEmployees) {
      if (!a || typeof a !== "object") continue;
      const aRec = a as Record<string, unknown>;
      const aId = Number(aRec.id ?? aRec.employee_id ?? aRec.user_id);
      const aName = typeof aRec.name === "string"
        ? aRec.name.trim()
        : typeof aRec.full_name === "string"
          ? aRec.full_name.trim()
          : "";
      if (!Number.isInteger(aId) || aId <= 0 || !aName || seenAssigneeIds.has(aId)) continue;
      seenAssigneeIds.add(aId);
      normalizedAssignees.push({
        id: aId,
        name: aName,
        role: typeof aRec.role === "string" && aRec.role.trim() ? aRec.role.trim() : null,
        email: typeof aRec.email === "string" && aRec.email.trim() ? aRec.email.trim() : null,
      });
    }
    const singleEmpName =
      typeof rec.assigned_employee_name === "string" && rec.assigned_employee_name.trim()
        ? rec.assigned_employee_name.trim()
        : null;
    const resolvedAssignedNames =
      normalizedAssignees.length > 0
        ? normalizedAssignees.map((a) => a.name).join(", ")
        : singleEmpName;
    const resolvedPrimaryEmpId =
      Number.isInteger(empId) && empId > 0
        ? empId
        : normalizedAssignees[0]?.id ?? null;

      deliverables.sort((a, b) => {
        const ta = Date.parse(a.uploaded_at || "");
        const tb = Date.parse(b.uploaded_at || "");
        if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
          return tb - ta;
        }
        return 0;
      });

    const rawUserSessions =
      rec.user_sessions && typeof rec.user_sessions === "object" && !Array.isArray(rec.user_sessions)
        ? (rec.user_sessions as Record<string, SubtaskUserSession>)
        : undefined;

      items.push({
      id: rawId || `subtask-${idx + 1}`,
      title: rawTitle,
      price: rawSubCost > 0 ? rawSubCost : 0,
      status: typeof rec.status === "string" && rec.status.trim() ? rec.status.trim() : "pending",
      urgency: typeof rec.urgency === "string" && rec.urgency.trim() ? rec.urgency.trim() : null,
      assigned_employee_id: resolvedPrimaryEmpId,
      assigned_employee_name: resolvedAssignedNames,
      assigned_employees: normalizedAssignees.length > 0 ? normalizedAssignees : undefined,
      deadline_date:
        typeof rec.deadline_date === "string" && rec.deadline_date.trim()
          ? rec.deadline_date.trim()
          : null,
      deadline_time:
        typeof rec.deadline_time === "string" && rec.deadline_time.trim()
          ? rec.deadline_time.trim()
          : null,
      is_daily_recurring: Boolean(rec.is_daily_recurring),
      created_at: resolveSubTaskCreatedAt(rec, rawId, fallbackCreatedAt),
      created_by_id:
        Number.isInteger(Number(rec.created_by_id)) && Number(rec.created_by_id) > 0
          ? Number(rec.created_by_id)
          : null,
      deliverable:
        typeof rec.deliverable === "string" && rec.deliverable.trim()
          ? rec.deliverable.trim()
          : null,
      notes:
        typeof rec.notes === "string" && rec.notes.trim() ? rec.notes.trim() : null,
      started_at:
        typeof rec.started_at === "string" && rec.started_at.trim() ? rec.started_at.trim() : null,
      started_by_id:
        rec.started_by_id !== undefined && rec.started_by_id !== null
          ? Number.isInteger(Number(rec.started_by_id))
            ? Number(rec.started_by_id)
            : String(rec.started_by_id)
          : null,
      started_by_name:
        typeof rec.started_by_name === "string" && rec.started_by_name.trim()
          ? rec.started_by_name.trim()
          : null,
      stopped_at:
        typeof rec.stopped_at === "string" && rec.stopped_at.trim() ? rec.stopped_at.trim() : null,
      stopped_by_id:
        rec.stopped_by_id !== undefined && rec.stopped_by_id !== null
          ? Number.isInteger(Number(rec.stopped_by_id))
            ? Number(rec.stopped_by_id)
            : String(rec.stopped_by_id)
          : null,
      stopped_by_name:
        typeof rec.stopped_by_name === "string" && rec.stopped_by_name.trim()
          ? rec.stopped_by_name.trim()
          : null,
      logged_minutes: Number(rec.logged_minutes || 0) || 0,
      user_sessions: rawUserSessions,
      work_updates: workUpdates,
      deliverables,
      uploads_count: deliverables.length,
    });
  });
  items.sort((a, b) => {
    const ta = Date.parse(a.created_at || "");
    const tb = Date.parse(b.created_at || "");
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
      return tb - ta;
    }
    return 0;
  });
  return items;
}

export function extractWorkParticipantIds(task: WorkTaskDetail): number[] {
  const ids = new Set<number>();
  if (task.created_by && Number(task.created_by) > 0) ids.add(Number(task.created_by));
  if (task.assigned_employee_id && Number(task.assigned_employee_id) > 0) ids.add(Number(task.assigned_employee_id));
  if (task.project_leader_id && Number(task.project_leader_id) > 0) ids.add(Number(task.project_leader_id));
  collectNumericIdsFromJson(task.assigned_employees, ids);
  collectNumericIdsFromJson(task.sub_tasks, ids);
  collectNumericIdsFromJson(task.assigned_clients, ids);
  return Array.from(ids);
}

async function resolveVisibilityClause(user: AuthUserLike): Promise<{
  whereSql: string;
  participateSql: string;
  params: unknown[];
}> {
  const isPlatform = isPlatformAdminUser(user);
  const config = getFrontendConfig();
  const isBusinessScoped = config.mode === "business" && Boolean(config.businessId);

  if (isPlatform) {
    if (isBusinessScoped && config.businessId) {
      return {
        whereSql: `(t.institution_id = $1 OR t.institution_id IS NULL)`,
        participateSql: `TRUE`,
        params: [config.businessId],
      };
    }
    return { whereSql: `TRUE`, participateSql: `TRUE`, params: [] };
  }

  const instIds = resolveUserInstitutionIds(user);
  const isInstAdmin = isInstitutionAdminUser(user) || Boolean(user.role_codes?.includes("business_owner"));
  const uidStr = String(user.id);

  let clientIds: number[] = [];
  let vendorIds: number[] = [];
  let patientIds: number[] = [];
  let studentIds: number[] = [];
  try {
    const [bpRes, imRes, workForResolved] = await Promise.all([
      db.query<{ id: number; institution_profile_id: number | null }>(
        `SELECT id, institution_profile_id FROM business_profiles WHERE user_id = $1 AND COALESCE(is_active, TRUE) = TRUE`,
        [user.id],
      ),
      db.query<{ institution_id: number }>(
        `SELECT institution_id FROM institution_memberships WHERE user_id = $1 AND is_active = TRUE AND COALESCE(is_deleted, FALSE) = FALSE`,
        [user.id],
      ),
      resolveUserWorkForIdentity(db, user),
    ]);
    for (const r of bpRes.rows) {
      if (r.id > 0) instIds.push(Number(r.id));
      if (r.institution_profile_id && r.institution_profile_id > 0) instIds.push(Number(r.institution_profile_id));
    }
    for (const r of imRes.rows) {
      if (r.institution_id > 0) instIds.push(Number(r.institution_id));
    }
    for (const iid of workForResolved.matchedInstitutionIds) {
      if (iid > 0) instIds.push(iid);
    }
    clientIds = workForResolved.identity.clientIds;
    vendorIds = workForResolved.identity.vendorIds;
    patientIds = workForResolved.identity.patientIds;
    studentIds = workForResolved.identity.studentIds;
  } catch {
    clientIds = [];
  }

  const uniqueInstIds = Array.from(new Set(instIds.filter((n) => Number.isInteger(n) && n > 0)));

  const userEmailLower = String(user.email || "").trim().toLowerCase();
  const userPhoneDigits = String((user as { phone?: string | null }).phone || "").replace(/[^0-9]/g, "");

  const params: unknown[] = [
    Number(user.id),
    uidStr,
    uniqueInstIds.length > 0 ? uniqueInstIds : [-1],
    clientIds.length > 0 ? clientIds : [-1],
    userEmailLower,
    vendorIds.length > 0 ? vendorIds : [-1],
    patientIds.length > 0 ? patientIds : [-1],
    studentIds.length > 0 ? studentIds : [-1],
    userPhoneDigits,
  ];

  const participantPredicate = `(
    t.created_by = $1
    OR t.assigned_employee_id = $1
    OR t.project_leader_id = $1
    OR t.client_id = ANY($4::int[])
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(t.assigned_employees, '[]'::jsonb)) elem
      WHERE elem->>'id' = $2 OR elem->>'employee_id' = $2 OR elem->>'user_id' = $2 OR elem #>> '{}' = $2
    )
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(t.sub_tasks, '[]'::jsonb)) st
      WHERE st->>'assigned_employee_id' = $2
         OR st::text LIKE '%"id":' || $2 || '%'
         OR st::text LIKE '%"id": ' || $2 || '%'
         OR st::text LIKE '%"user_id":' || $2 || '%'
         OR ($5 <> '' AND st::text ILIKE '%' || $5 || '%')
         OR COALESCE(st->>'assigned_staff_ids', '') LIKE '%' || $2 || '%'
    )
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(t.assigned_clients, '[]'::jsonb)) ac
      WHERE ac->>'user_id' = $2
         OR ($5 <> '' AND LOWER(TRIM(COALESCE(ac->>'email', ''))) = $5)
         OR ($9 <> '' AND LENGTH($9) >= 7 AND REGEXP_REPLACE(COALESCE(ac->>'phone', ''), '[^0-9]', '', 'g') = $9)
         OR (
           COALESCE(ac->>'entity_type', 'client') = 'client'
           AND (COALESCE(ac->>'entity_id', ac->>'id') ~ '^[0-9]+$')
           AND (COALESCE(ac->>'entity_id', ac->>'id'))::int = ANY($4::int[])
         )
         OR (
           ac->>'entity_type' = 'vendor'
           AND (COALESCE(ac->>'entity_id', ac->>'id') ~ '^[0-9]+$')
           AND (COALESCE(ac->>'entity_id', ac->>'id'))::int = ANY($6::int[])
         )
         OR (
           ac->>'entity_type' = 'patient'
           AND (COALESCE(ac->>'entity_id', ac->>'id') ~ '^[0-9]+$')
           AND (COALESCE(ac->>'entity_id', ac->>'id'))::int = ANY($7::int[])
         )
         OR (
           ac->>'entity_type' = 'student'
           AND (COALESCE(ac->>'entity_id', ac->>'id') ~ '^[0-9]+$')
           AND (COALESCE(ac->>'entity_id', ac->>'id'))::int = ANY($8::int[])
         )
    )
  )`;

  const approvedPredicate = `(
    EXISTS (
      SELECT 1 FROM work_chat_access_requests wcar
      WHERE wcar.task_id = t.id AND wcar.user_id = $1 AND wcar.status = 'approved'
    )
    OR EXISTS (
      SELECT 1 FROM work_chat_invites wci
      WHERE wci.task_id = t.id
        AND (wci.user_id = $1 OR ($5 <> '' AND LOWER(TRIM(wci.email)) = $5))
        AND wci.status = 'accepted'
    )
  )`;

  // Only surface pending invites or requests explicitly tied to this logged-in user;
  // never expose unrelated platform/business chats globally.
  const discoverablePredicate = `(
    EXISTS (
      SELECT 1 FROM work_chat_access_requests wcar_any
      WHERE wcar_any.task_id = t.id AND wcar_any.user_id = $1
    )
    OR EXISTS (
      SELECT 1 FROM work_chat_invites wci_any
      WHERE wci_any.task_id = t.id
        AND (wci_any.user_id = $1 OR ($5 <> '' AND LOWER(TRIM(wci_any.email)) = $5))
        AND wci_any.status IN ('invited', 'accepted')
    )
  )`;

  if (isInstAdmin) {
    return {
      whereSql: `(t.institution_id = ANY($3::int[]) OR ${participantPredicate} OR ${approvedPredicate})`,
      participateSql: `(t.institution_id = ANY($3::int[]) OR ${participantPredicate} OR ${approvedPredicate})`,
      params,
    };
  }

  const participateSql = `(${participantPredicate} OR ${approvedPredicate})`;

  return {
    whereSql: `(COALESCE(CARDINALITY($3::int[]), 0) >= 0 AND (${participateSql} OR ${discoverablePredicate}))`,
    participateSql: `(COALESCE(CARDINALITY($3::int[]), 0) >= 0 AND ${participateSql})`,
    params,
  };
}

export async function getAccessibleWorkById(
  user: AuthUserLike,
  taskId: number,
): Promise<WorkTaskDetail | null> {
  await ensureWorkChatTables();
  const vis = await resolveVisibilityClause(user);
  const uid = Number(user.id);
  const params = [...vis.params, taskId];
  const taskIdParam = params.length;
  const res = await db.query<WorkTaskDetail>(
    `SELECT t.id, t.title, t.status, t.urgency, t.institution_id, t.client_id, t.client_name,
            t.created_by, t.created_at, t.cost, t.price, t.currency,
            t.assigned_employee_id, t.assigned_employee_name,
            t.project_leader_id, t.project_leader_name,
            t.assigned_employees, t.sub_tasks, t.assigned_clients,
            t.source_type, t.source_id, t.source_details,
            COALESCE(wcas.access_mode, 'assigned_only') AS access_mode,
            wcas.share_token,
            (${vis.participateSql}) AS can_participate,
            CASE
              WHEN (${vis.participateSql}) AND COALESCE(req.status, '') = 'approved' THEN 'approved'
              WHEN (${vis.participateSql}) THEN 'assigned'
              ELSE COALESCE(req.status, 'none')
            END AS approval_status,
            COALESCE(pend.cnt, 0)::int AS pending_requests_count
     FROM operations_tasks t
     LEFT JOIN work_chat_access_settings wcas ON wcas.task_id = t.id
     LEFT JOIN work_chat_access_requests req ON req.task_id = t.id AND req.user_id = ${uid}
     LEFT JOIN LATERAL (
       SELECT COUNT(*)::int AS cnt FROM work_chat_access_requests r2 WHERE r2.task_id = t.id AND r2.status = 'pending'
     ) pend ON TRUE
     WHERE t.id = $${taskIdParam} AND (${vis.whereSql})
     LIMIT 1`,
    params,
  );
  return res.rows[0] ?? null;
}

export async function listWorkThreadsForUser(
  user: AuthUserLike,
  options?: { search?: string; onlyUnread?: boolean; limit?: number; offset?: number },
): Promise<{ threads: WorkThreadSummary[]; totalUnread: number; hasMore: boolean }> {
  await ensureWorkChatTables();
  const vis = await resolveVisibilityClause(user);
  const params: unknown[] = [...vis.params, Number(user.id)];
  const readUserParam = params.length;

  let searchClause = "";
  const search = options?.search?.trim() || "";
  if (search) {
    params.push(`%${search}%`);
    const sIdx = params.length;
    searchClause = `AND (
      t.title ILIKE $${sIdx}
      OR COALESCE(t.client_name, '') ILIKE $${sIdx}
      OR COALESCE(t.assigned_employee_name, '') ILIKE $${sIdx}
      OR COALESCE(lm.message, '') ILIKE $${sIdx}
    )`;
  }

  const unreadFilterClause = options?.onlyUnread
    ? `AND (${vis.participateSql}) AND COALESCE(unread.cnt, 0) > 0`
    : "";

  const limit = Math.max(1, Math.min(200, Number(options?.limit) || 30));
  const offset = Math.max(0, Number(options?.offset) || 0);
  params.push(limit + 1);
  const limitParam = params.length;
  params.push(offset);
  const offsetParam = params.length;

  const sql = `
    SELECT
      t.id AS task_id,
      t.title,
      COALESCE(t.status, 'pending') AS status,
      COALESCE(t.urgency, 'medium') AS urgency,
      t.institution_id,
      t.client_name,
      t.assigned_employee_name,
      t.project_leader_name,
      t.created_by,
      t.created_at,
      t.cost,
      t.price,
      t.currency,
      t.assigned_employee_id,
      t.project_leader_id,
      t.assigned_employees,
      t.sub_tasks,
      t.assigned_clients,
      t.source_type,
      t.source_id,
      t.source_details,
      COALESCE(wcas.access_mode, 'assigned_only') AS access_mode,
      wcas.share_token,
      (${vis.participateSql}) AS can_participate,
      CASE
        WHEN (${vis.participateSql}) AND COALESCE(myreq.status, '') = 'approved' THEN 'approved'
        WHEN (${vis.participateSql}) THEN 'assigned'
        ELSE COALESCE(myreq.status, 'none')
      END AS approval_status,
      COALESCE(pend.cnt, 0)::int AS pending_requests_count,
      lm.id AS last_message_id,
      CASE
        WHEN NOT (${vis.participateSql}) THEN 'Approval or assignment required to view messages'
        WHEN lm.message IS NOT NULL AND lm.message <> '' THEN lm.message
        WHEN lm.attachment_name IS NOT NULL THEN '[Attachment] ' || lm.attachment_name
        ELSE NULL
      END AS last_message,
      CASE WHEN (${vis.participateSql}) THEN lm.sender_name ELSE NULL END AS last_sender_name,
      lm.created_at AS last_message_at,
      CASE WHEN (${vis.participateSql}) THEN COALESCE(stats.msg_count, 0)::int ELSE 0 END AS message_count,
      CASE WHEN (${vis.participateSql}) THEN COALESCE(unread.cnt, 0)::int ELSE 0 END AS unread_count
    FROM operations_tasks t
    LEFT JOIN work_chat_access_settings wcas ON wcas.task_id = t.id
    LEFT JOIN work_chat_access_requests myreq ON myreq.task_id = t.id AND myreq.user_id = $${readUserParam}
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS cnt FROM work_chat_access_requests r2 WHERE r2.task_id = t.id AND r2.status = 'pending'
    ) pend ON TRUE
    LEFT JOIN LATERAL (
      SELECT id, message, attachment_name, sender_name, created_at
      FROM work_chat_messages m
      WHERE m.task_id = t.id
      ORDER BY m.id DESC
      LIMIT 1
    ) lm ON TRUE
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS msg_count
      FROM work_chat_messages m
      WHERE m.task_id = t.id
    ) stats ON TRUE
    LEFT JOIN work_chat_reads wcr
      ON wcr.task_id = t.id AND wcr.user_id = $${readUserParam}
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS cnt
      FROM work_chat_messages m
      WHERE m.task_id = t.id
        AND m.sender_id <> $${readUserParam}
        AND m.id > COALESCE(wcr.last_read_message_id, 0)
    ) unread ON TRUE
    WHERE (${vis.whereSql})
      ${searchClause}
      ${unreadFilterClause}
    ORDER BY
      (${vis.participateSql}) DESC,
      (CASE WHEN (${vis.participateSql}) THEN COALESCE(unread.cnt, 0) ELSE 0 END > 0) DESC,
      COALESCE(lm.created_at, t.updated_at, t.created_at) DESC NULLS LAST,
      t.id DESC
    LIMIT $${limitParam} OFFSET $${offsetParam}
  `;

  const [res, totalUnread] = await Promise.all([
    db.query(sql, params),
    getUnreadChatCountForUser(user),
  ]);
  const hasMore = res.rows.length > limit;
  const pageRows = hasMore ? res.rows.slice(0, limit) : res.rows;
  let threads: WorkThreadSummary[] = pageRows.map((rawRow) => {
    const r = rawRow as Record<string, unknown>;
    const participants = extractWorkParticipantIds(rawRow as WorkTaskDetail);
    return {
      task_id: Number(r.task_id),
      title: String(r.title || `Work #${r.task_id}`),
      status: String(r.status || "pending"),
      urgency: String(r.urgency || "medium"),
      institution_id: r.institution_id != null ? Number(r.institution_id) : null,
      client_name: r.client_name ? String(r.client_name) : null,
      assigned_employee_name: r.assigned_employee_name ? String(r.assigned_employee_name) : null,
      project_leader_name: r.project_leader_name ? String(r.project_leader_name) : null,
      created_by: r.created_by != null ? Number(r.created_by) : null,
      cost: parseFloat(String(r.cost ?? r.price ?? 0)) || 0,
      price: parseFloat(String(r.price ?? r.cost ?? 0)) || 0,
      currency: r.currency ? String(r.currency) : "INR",
      sub_tasks: Boolean(r.can_participate) ? normalizeWorkSubTasks(r.sub_tasks, r.created_at) : [],
      last_message_id: r.last_message_id != null ? Number(r.last_message_id) : null,
      last_message: r.last_message ? String(r.last_message) : null,
      last_sender_name: r.last_sender_name ? String(r.last_sender_name) : null,
      last_message_at: r.last_message_at ? new Date(String(r.last_message_at)).toISOString() : null,
      message_count: Number(r.message_count || 0),
      unread_count: Number(r.unread_count || 0),
      participant_count: participants.length,
      access_mode: (r.access_mode as WorkChatAccessMode) || "assigned_only",
      can_participate: Boolean(r.can_participate),
      approval_status: (r.approval_status as WorkThreadSummary["approval_status"]) || "none",
      share_token: r.share_token ? String(r.share_token) : null,
      pending_requests_count: Number(r.pending_requests_count || 0),
      source_type: r.source_type ? String(r.source_type) : null,
      source_id: r.source_id ? String(r.source_id) : null,
      source_details:
        r.source_details && typeof r.source_details === "object"
          ? (r.source_details as Record<string, unknown>)
          : null,
    };
  });

  return { threads, totalUnread, hasMore };
}

export async function getUnreadChatCountForUser(user: AuthUserLike): Promise<number> {
  await ensureWorkChatTables();
  const vis = await resolveVisibilityClause(user);
  const params: unknown[] = [...vis.params, Number(user.id)];
  const readUserParam = params.length;

  const res = await db.query<{ total_unread: number }>(
    `SELECT COALESCE(COUNT(*), 0)::int AS total_unread
     FROM work_chat_messages m
     INNER JOIN operations_tasks t ON t.id = m.task_id
     LEFT JOIN work_chat_access_settings wcas ON wcas.task_id = t.id
     LEFT JOIN work_chat_reads wcr
       ON wcr.task_id = t.id AND wcr.user_id = $${readUserParam}
     WHERE (${vis.whereSql})
       AND (${vis.participateSql})
       AND m.sender_id <> $${readUserParam}
       AND m.id > COALESCE(wcr.last_read_message_id, 0)`,
    params,
  );
  return Number(res.rows[0]?.total_unread || 0);
}

export async function getWorkMessagesPage(
  taskId: number,
  options?: { afterId?: number; beforeId?: number; limit?: number },
): Promise<{ messages: WorkChatMessageRow[]; hasMore: boolean }> {
  await ensureWorkChatTables();
  const limit = Math.max(1, Math.min(200, Number(options?.limit) || 30));
  const afterId = options?.afterId && Number.isInteger(options.afterId) && options.afterId > 0
    ? options.afterId
    : null;
  const beforeId = options?.beforeId && Number.isInteger(options.beforeId) && options.beforeId > 0
    ? options.beforeId
    : null;

  if (afterId) {
    const res = await db.query<WorkChatMessageRow>(
      `SELECT m.id, m.task_id, m.institution_id, m.sender_id, m.sender_name, m.sender_role,
              COALESCE(NULLIF(u.avatar_url, ''), NULLIF(m.sender_avatar, '')) AS sender_avatar,
              m.message, m.attachment_url, m.attachment_name, m.attachment_type, m.sub_task_id, m.sub_task_title,
              m.reply_to_message_id, m.reply_to_sender_name, m.reply_to_message, m.edited_at, m.created_at
       FROM work_chat_messages m
       LEFT JOIN users u ON u.id = m.sender_id
       WHERE m.task_id = $1 AND m.id > $2
       ORDER BY m.id ASC
       LIMIT $3`,
      [taskId, afterId, limit + 1],
    );
    const hasMore = res.rows.length > limit;
    return { messages: res.rows.slice(0, limit), hasMore };
  }

  if (beforeId) {
    const res = await db.query<WorkChatMessageRow>(
      `SELECT * FROM (
         SELECT m.id, m.task_id, m.institution_id, m.sender_id, m.sender_name, m.sender_role,
                COALESCE(NULLIF(u.avatar_url, ''), NULLIF(m.sender_avatar, '')) AS sender_avatar,
                m.message, m.attachment_url, m.attachment_name, m.attachment_type, m.sub_task_id, m.sub_task_title,
                m.reply_to_message_id, m.reply_to_sender_name, m.reply_to_message, m.edited_at, m.created_at
         FROM work_chat_messages m
         LEFT JOIN users u ON u.id = m.sender_id
         WHERE m.task_id = $1 AND m.id < $2
         ORDER BY m.id DESC
         LIMIT $3
       ) sub
       ORDER BY id ASC`,
      [taskId, beforeId, limit + 1],
    );
    const hasMore = res.rows.length > limit;
    const messages = hasMore ? res.rows.slice(1) : res.rows;
    return { messages, hasMore };
  }

  const res = await db.query<WorkChatMessageRow>(
    `SELECT * FROM (
       SELECT m.id, m.task_id, m.institution_id, m.sender_id, m.sender_name, m.sender_role,
              COALESCE(NULLIF(u.avatar_url, ''), NULLIF(m.sender_avatar, '')) AS sender_avatar,
              m.message, m.attachment_url, m.attachment_name, m.attachment_type, m.sub_task_id, m.sub_task_title,
              m.reply_to_message_id, m.reply_to_sender_name, m.reply_to_message, m.edited_at, m.created_at
       FROM work_chat_messages m
       LEFT JOIN users u ON u.id = m.sender_id
       WHERE m.task_id = $1
       ORDER BY m.id DESC
       LIMIT $2
     ) sub
     ORDER BY id ASC`,
    [taskId, limit + 1],
  );
  const hasMore = res.rows.length > limit;
  const messages = hasMore ? res.rows.slice(1) : res.rows;
  return { messages, hasMore };
}

export async function getWorkMessages(
  taskId: number,
  options?: { afterId?: number; beforeId?: number; limit?: number },
): Promise<WorkChatMessageRow[]> {
  const { messages } = await getWorkMessagesPage(taskId, options);
  return messages;
}

export async function markWorkMessagesRead(
  taskId: number,
  userId: number,
  upToMessageId?: number,
): Promise<number> {
  await ensureWorkChatTables();
  let targetId = upToMessageId && Number.isInteger(upToMessageId) ? upToMessageId : 0;
  if (!targetId) {
    const maxRes = await db.query<{ max_id: number }>(
      `SELECT COALESCE(MAX(id), 0)::int AS max_id FROM work_chat_messages WHERE task_id = $1`,
      [taskId],
    );
    targetId = Number(maxRes.rows[0]?.max_id || 0);
  }
  if (targetId <= 0) return 0;

  await db.query(
    `INSERT INTO work_chat_reads (task_id, user_id, last_read_message_id, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (task_id, user_id) DO UPDATE SET
       last_read_message_id = GREATEST(work_chat_reads.last_read_message_id, EXCLUDED.last_read_message_id),
       updated_at = NOW()`,
    [taskId, userId, targetId],
  );
  return targetId;
}

export async function insertWorkChatMessage(input: {
  taskId: number;
  institutionId: number | null;
  senderId: number;
  senderName: string;
  senderRole: string;
  senderAvatar?: string | null;
  message: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  attachmentType?: string | null;
  subTaskId?: string | null;
  subTaskTitle?: string | null;
  replyToMessageId?: number | null;
  replyToSenderName?: string | null;
  replyToMessage?: string | null;
}): Promise<WorkChatMessageRow> {
  await ensureWorkChatTables();
  const res = await db.query<WorkChatMessageRow>(
    `INSERT INTO work_chat_messages (
       task_id, institution_id, sender_id, sender_name, sender_role, sender_avatar,
       message, attachment_url, attachment_name, attachment_type, sub_task_id, sub_task_title,
       reply_to_message_id, reply_to_sender_name, reply_to_message
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     RETURNING id, task_id, institution_id, sender_id, sender_name, sender_role, sender_avatar,
               message, attachment_url, attachment_name, attachment_type, sub_task_id, sub_task_title,
               reply_to_message_id, reply_to_sender_name, reply_to_message, edited_at, created_at`,
    [
      input.taskId,
      input.institutionId,
      input.senderId,
      input.senderName,
      input.senderRole,
      input.senderAvatar || null,
      input.message,
      input.attachmentUrl || null,
      input.attachmentName || null,
      input.attachmentType || null,
      input.subTaskId || null,
      input.subTaskTitle || null,
      input.replyToMessageId || null,
      input.replyToSenderName || null,
      input.replyToMessage || null,
    ],
  );
  return res.rows[0];
}

export async function editWorkChatMessage(input: {
  taskId: number;
  messageId: number;
  userId: number;
  message: string;
}): Promise<{ ok: true; message: WorkChatMessageRow } | { ok: false; error: string; status: number }> {
  await ensureWorkChatTables();
  const trimmed = input.message.trim();
  if (!trimmed) {
    return { ok: false, error: "Message text cannot be empty", status: 400 };
  }

  const existingRes = await db.query<{
    id: number;
    sender_id: number;
    attachment_url: string | null;
    within_window: boolean;
  }>(
    `SELECT id, sender_id, attachment_url,
            (NOW() - created_at) <= INTERVAL '60 seconds' AS within_window
     FROM work_chat_messages
     WHERE id = $1 AND task_id = $2
     LIMIT 1`,
    [input.messageId, input.taskId],
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    return { ok: false, error: "Message not found", status: 404 };
  }
  if (Number(existing.sender_id) !== Number(input.userId)) {
    return { ok: false, error: "You can only edit your own messages", status: 403 };
  }
  if (!existing.within_window) {
    return { ok: false, error: "Messages can only be edited within 1 minute of sending", status: 403 };
  }

  const updRes = await db.query<WorkChatMessageRow>(
    `UPDATE work_chat_messages
     SET message = $1,
         edited_at = NOW()
     WHERE id = $2 AND task_id = $3 AND sender_id = $4
     RETURNING id, task_id, institution_id, sender_id, sender_name, sender_role, sender_avatar,
               message, attachment_url, attachment_name, attachment_type, sub_task_id, sub_task_title,
               reply_to_message_id, reply_to_sender_name, reply_to_message, edited_at, created_at`,
    [trimmed, input.messageId, input.taskId, input.userId],
  );
  const updated = updRes.rows[0];
  if (!updated) {
    return { ok: false, error: "Message could not be updated", status: 404 };
  }

  const replyPreview = trimmed.length > 240 ? `${trimmed.slice(0, 237)}...` : trimmed;
  await db
    .query(
      `UPDATE work_chat_messages
       SET reply_to_message = $1
       WHERE task_id = $2 AND reply_to_message_id = $3`,
      [replyPreview, input.taskId, input.messageId],
    )
    .catch(() => {});

  return { ok: true, message: updated };
}

export async function deleteWorkChatMessage(input: {
  taskId: number;
  messageId: number;
  userId: number;
}): Promise<
  | { ok: true; deletedMessageId: number; latestMessage: WorkChatMessageRow | null }
  | { ok: false; error: string; status: number }
> {
  await ensureWorkChatTables();
  const existingRes = await db.query<{
    id: number;
    sender_id: number;
    within_window: boolean;
  }>(
    `SELECT id, sender_id,
            (NOW() - created_at) <= INTERVAL '60 seconds' AS within_window
     FROM work_chat_messages
     WHERE id = $1 AND task_id = $2
     LIMIT 1`,
    [input.messageId, input.taskId],
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    return { ok: false, error: "Message not found", status: 404 };
  }
  if (Number(existing.sender_id) !== Number(input.userId)) {
    return { ok: false, error: "You can only delete your own messages", status: 403 };
  }
  if (!existing.within_window) {
    return { ok: false, error: "Messages can only be deleted within 1 minute of sending", status: 403 };
  }

  await db.query(
    `DELETE FROM work_chat_messages WHERE id = $1 AND task_id = $2 AND sender_id = $3`,
    [input.messageId, input.taskId, input.userId],
  );

  await db
    .query(
      `UPDATE work_chat_messages
       SET reply_to_message = '[Message deleted]'
       WHERE task_id = $1 AND reply_to_message_id = $2`,
      [input.taskId, input.messageId],
    )
    .catch(() => {});

  const latestRes = await db.query<WorkChatMessageRow>(
    `SELECT id, task_id, institution_id, sender_id, sender_name, sender_role, sender_avatar,
            message, attachment_url, attachment_name, attachment_type, sub_task_id, sub_task_title,
            reply_to_message_id, reply_to_sender_name, reply_to_message, edited_at, created_at
     FROM work_chat_messages
     WHERE task_id = $1
     ORDER BY id DESC
     LIMIT 1`,
    [input.taskId],
  );

  return {
    ok: true,
    deletedMessageId: input.messageId,
    latestMessage: latestRes.rows[0] || null,
  };
}

export interface WorkTeamMember {
  id: number;
  name: string;
  role: string | null;
  email: string | null;
}

export function canUserAddSubTask(user: AuthUserLike): boolean {
  if (isPlatformAdminUser(user) || isInstitutionAdminUser(user)) return true;
  const codes = (user.role_codes || user.roles || [])
    .map((c) => String(c || "").toLowerCase().trim())
    .filter(Boolean);
  if (codes.length === 0) return true;
  const externalOnly = codes.every((c) =>
    ["client", "customer", "student", "parent", "guardian", "user"].includes(c),
  );
  return !externalOnly;
}

export async function getWorkTeamMembers(task: WorkTaskDetail): Promise<WorkTeamMember[]> {
  const byId = new Map<number, WorkTeamMember>();

  const addMember = (idVal: unknown, nameVal: unknown, roleVal?: unknown, emailVal?: unknown) => {
    const id = Number(idVal);
    const name = typeof nameVal === "string" ? nameVal.trim() : "";
    if (!Number.isInteger(id) || id <= 0 || !name) return;
    if (!byId.has(id)) {
      byId.set(id, {
        id,
        name,
        role: typeof roleVal === "string" && roleVal.trim() ? roleVal.trim() : null,
        email: typeof emailVal === "string" && emailVal.trim() ? emailVal.trim() : null,
      });
    }
  };

  addMember(task.project_leader_id, task.project_leader_name, "Project Leader");
  if (!Array.isArray(task.assigned_employees) || task.assigned_employees.length === 0) {
    if (task.assigned_employee_name && !task.assigned_employee_name.includes(",")) {
      addMember(task.assigned_employee_id, task.assigned_employee_name);
    }
  }

  if (Array.isArray(task.assigned_employees)) {
    for (const emp of task.assigned_employees) {
      if (emp && typeof emp === "object") {
        const rec = emp as Record<string, unknown>;
        addMember(rec.id ?? rec.employee_id ?? rec.user_id, rec.name ?? rec.full_name, rec.role, rec.email);
      }
    }
  }

  if (Array.isArray(task.assigned_clients)) {
    for (const wf of task.assigned_clients) {
      if (wf && typeof wf === "object") {
        const rec = wf as Record<string, unknown>;
        let uid = Number(rec.user_id);
        const emailStr = typeof rec.email === "string" ? rec.email.trim().toLowerCase() : "";
        if ((!Number.isInteger(uid) || uid <= 0) && emailStr) {
          const uRes = await db
            .query<{ id: number }>(`SELECT id FROM users WHERE LOWER(email) = $1 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1`, [emailStr])
            .catch(() => ({ rows: [] as Array<{ id: number }> }));
          if (uRes.rows[0]?.id) uid = Number(uRes.rows[0].id);
        }
        if (Number.isInteger(uid) && uid > 0) {
          addMember(uid, rec.name ?? rec.company_name, rec.client_type || "Work For", rec.email);
        }
      }
    }
  }

  for (const st of normalizeWorkSubTasks(task.sub_tasks, task.created_at)) {
    if (Array.isArray(st.assigned_employees) && st.assigned_employees.length > 0) {
      for (const emp of st.assigned_employees) {
        addMember(emp.id, emp.name, emp.role || "Assignee", emp.email);
      }
    } else if (st.assigned_employee_name && !st.assigned_employee_name.includes(",")) {
      addMember(st.assigned_employee_id, st.assigned_employee_name, "Assignee");
    }
  }

  if (task.institution_id && task.institution_id > 0) {
    try {
      const memRes = await db.query<{
        id: number;
        name: string | null;
        role: string | null;
        email: string | null;
      }>(
        `SELECT DISTINCT u.id,
                COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) AS name,
                COALESCE(NULLIF(TRIM(r.name), ''), r.code) AS role,
                u.email
         FROM institution_memberships im
         JOIN users u ON u.id = im.user_id
         LEFT JOIN roles r ON r.id = im.role_id
         WHERE im.institution_id = $1
           AND im.is_active = TRUE
           AND COALESCE(im.is_deleted, FALSE) = FALSE
           AND COALESCE(r.code, '') NOT IN ('client', 'customer', 'student', 'parent', 'guardian')
         ORDER BY name ASC
         LIMIT 60`,
        [task.institution_id],
      );
      for (const row of memRes.rows) {
        addMember(row.id, row.name, row.role, row.email);
      }
    } catch {
      // Non-fatal fallback
    }
  }

  const list = Array.from(byId.values());
  if (list.length > 0) {
    try {
      const avRes = await db.query<{ id: number; avatar_url: string | null }>(
        `SELECT id, avatar_url FROM users WHERE id = ANY($1::int[]) AND NULLIF(avatar_url, '') IS NOT NULL`,
        [list.map((m) => m.id)],
      );
      const avMap = new Map(avRes.rows.map((r) => [Number(r.id), r.avatar_url]));
      for (const m of list) {
        const av = avMap.get(m.id);
        if (av) (m as any).avatar_url = av;
      }
    } catch {
      // ignore avatar enrichment error
    }
  }
  return list;
}

export async function appendWorkSubTask(input: {
  taskId: number;
  title: string;
  cost?: number;
  urgency?: string | null;
  deadlineDate?: string | null;
  assignee?: WorkTeamMember | null;
  assignees?: WorkTeamMember[];
  notes?: string | null;
  createdById?: number | null;
}): Promise<{ newSubTask: WorkSubTaskItem; subTasks: WorkSubTaskItem[] }> {
  const validUrgency = ["low", "medium", "high", "urgent"].includes(
    String(input.urgency || "").toLowerCase(),
  )
    ? String(input.urgency).toLowerCase()
    : "medium";

  const rawCost = Number(input.cost);
  const parsedCost = Number.isFinite(rawCost) && rawCost > 0 ? Math.round(rawCost * 100) / 100 : 0;

  const dedupedAssignees: WorkTeamMember[] = [];
  const seenIds = new Set<number>();
  const sourceList = [
    ...(Array.isArray(input.assignees) ? input.assignees : []),
    ...(input.assignee ? [input.assignee] : []),
  ];
  for (const m of sourceList) {
    if (!m || !Number.isInteger(m.id) || m.id <= 0 || seenIds.has(m.id)) continue;
    seenIds.add(m.id);
    dedupedAssignees.push(m);
  }
  const primaryAssignee = dedupedAssignees[0] || null;
  const combinedAssigneeNames = dedupedAssignees.map((a) => a.name).join(", ") || null;

  const nowIso = new Date().toISOString();
  const subTaskPayload = {
    id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim(),
    price: parsedCost,
    cost: parsedCost,
    assigned_employee_id: primaryAssignee?.id ?? null,
    assigned_employee_name: combinedAssigneeNames,
    assigned_employee_role: primaryAssignee?.role ?? null,
    assigned_employee_email: primaryAssignee?.email ?? null,
    assigned_employees: dedupedAssignees.map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role ?? null,
      email: a.email ?? null,
    })),
    urgency: validUrgency,
    status: "pending",
    deadline_date: input.deadlineDate?.trim() || null,
    notes: input.notes?.trim() || null,
    cadence: "once",
    is_daily_recurring: false,
    created_at: nowIso,
    created_by_id: input.createdById ?? null,
    work_updates: [] as WorkSubTaskUpdateItem[],
    uploads: [] as unknown[],
  };

  const res = await db.query<{ sub_tasks: unknown; created_at: unknown }>(
    `UPDATE operations_tasks
     SET sub_tasks = $1::jsonb || COALESCE(
           CASE WHEN jsonb_typeof(sub_tasks) = 'array' THEN sub_tasks ELSE '[]'::jsonb END,
           '[]'::jsonb
         ),
         updated_at = NOW()
     WHERE id = $2
     RETURNING sub_tasks, created_at`,
    [JSON.stringify([subTaskPayload]), input.taskId],
  );

  const subTasks = normalizeWorkSubTasks(res.rows[0]?.sub_tasks, res.rows[0]?.created_at);
  const created = subTasks.find((s) => s.id === subTaskPayload.id) || {
    id: subTaskPayload.id,
    title: subTaskPayload.title,
    price: parsedCost,
    status: "pending",
    urgency: validUrgency,
    assigned_employee_id: subTaskPayload.assigned_employee_id,
    assigned_employee_name: subTaskPayload.assigned_employee_name,
    assigned_employees: subTaskPayload.assigned_employees,
    deadline_date: subTaskPayload.deadline_date,
    deadline_time: null,
    is_daily_recurring: false,
    created_at: nowIso,
    deliverable: null,
    notes: subTaskPayload.notes,
    work_updates: [],
    deliverables: [],
    uploads_count: 0,
  };
  return { newSubTask: created, subTasks };
}

export async function addWorkSubTaskUpdate(input: {
  taskId: number;
  subTaskId: string;
  notes: string;
  status?: string | null;
  authorId: number;
  authorName: string;
  authorRole?: string | null;
  isOwnerOrAdmin: boolean;
}): Promise<{
  updatedSubTask: WorkSubTaskItem;
  subTasks: WorkSubTaskItem[];
  previousStatus: string;
  actionPerformed: "started" | "stopped" | "updated";
}> {
  const ALLOWED_ALL_STATUSES = [
    "pending",
    "in_progress",
    "under_review",
    "rework",
    "recheck",
    "completed",
    "on_hold",
    "cancelled",
  ];
  const STAFF_ALLOWED = ["pending", "in_progress", "under_review", "completed"];

  const requestedStatus =
    input.status && input.status !== "keep" ? input.status.trim().toLowerCase() : null;

  if (requestedStatus) {
    if (!ALLOWED_ALL_STATUSES.includes(requestedStatus)) {
      throw new Error("Invalid sub-task status");
    }
    if (!input.isOwnerOrAdmin && !STAFF_ALLOWED.includes(requestedStatus)) {
      throw new Error(
        "Only admins or project leaders can set Recheck, Rework, On Hold, or Cancelled.",
      );
    }
  }

  const rowRes = await db.query<{ sub_tasks: unknown; history: unknown }>(
    `SELECT sub_tasks, history FROM operations_tasks WHERE id = $1 LIMIT 1`,
    [input.taskId],
  );
  const row = rowRes.rows[0];
  if (!row) {
    throw new Error("Work task not found");
  }

  const rawSubs = Array.isArray(row.sub_tasks) ? [...row.sub_tasks] : [];
  const subIdx = rawSubs.findIndex((s) => s && typeof s === "object" && String((s as Record<string, unknown>).id) === input.subTaskId);
  if (subIdx === -1) {
    throw new Error("Sub-task not found in this work");
  }

  const targetSub = rawSubs[subIdx] as Record<string, unknown>;
  const existingUpdates = Array.isArray(targetSub.work_updates) ? targetSub.work_updates : [];
  const prevStatus = typeof targetSub.status === "string" && targetSub.status ? targetSub.status : "pending";

  if (requestedStatus === "in_progress") {
    const authorUserRes = await db
      .query<{ id: number; email: string | null; phone: string | null }>(
        `SELECT id, email, phone FROM users WHERE id = $1 LIMIT 1`,
        [input.authorId],
      )
      .catch(() => ({ rows: [] as Array<{ id: number; email: string | null; phone: string | null }> }));
    const authorIdentity = authorUserRes.rows[0]
      ? (await resolveUserWorkForIdentity(db, authorUserRes.rows[0])).identity
      : null;
    const hasAssignees = Boolean(
      (targetSub.assigned_employee_id && Number(targetSub.assigned_employee_id) > 0) ||
      (Array.isArray(targetSub.assigned_employees) && targetSub.assigned_employees.length > 0),
    );
    if (hasAssignees && !doesUserMatchSubtask(targetSub, input.authorId, authorIdentity?.email, authorIdentity)) {
      throw new Error("Only an assigned person logged in can start this task (In Progress).");
    }
    if (isSubtaskRunningForUser(targetSub, input.authorId)) {
      throw new Error("You have already started this task.");
    }
  }

  const nowIso = new Date().toISOString();
  const noteInput = input.notes.trim();

  const nextUpdates = noteInput
    ? [
        {
          id: `upd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          notes: noteInput,
          status: requestedStatus || undefined,
          file_url: null,
          file_name: null,
          file_type: null,
          created_at: nowIso,
          created_by_id: input.authorId,
          created_by_name: input.authorName,
          created_by_role: input.authorRole || "Team Member",
        } as WorkSubTaskUpdateItem,
        ...existingUpdates,
      ]
    : existingUpdates;

  const isStartingSub = requestedStatus === "in_progress";
  const isStoppingSub =
    prevStatus === "in_progress" &&
    Boolean(requestedStatus) &&
    requestedStatus !== "in_progress";

  const wasRunningForAuthor = isSubtaskRunningForUser(targetSub, input.authorId);
  const activeSessionsBefore = getActiveRunningSessions(targetSub);
  if (
    isStoppingSub &&
    requestedStatus === "pending" &&
    !wasRunningForAuthor &&
    activeSessionsBefore.length > 0
  ) {
    throw new Error("You have not started this task, so you cannot stop another person's session.");
  }

  let updatedTargetSub: Record<string, unknown> = {
    ...targetSub,
    work_updates: nextUpdates,
  };
  let actionPerformed: "started" | "stopped" | "updated" = "updated";
  if (isStartingSub) {
    updatedTargetSub = startUserSessionOnSubtask(updatedTargetSub, input.authorId, input.authorName, nowIso);
    actionPerformed = "started";
  } else if (isStoppingSub && requestedStatus) {
    updatedTargetSub = stopUserSessionOnSubtask(updatedTargetSub, input.authorId, input.authorName, nowIso, requestedStatus);
    actionPerformed = "stopped";
  } else if (requestedStatus) {
    updatedTargetSub.status = requestedStatus;
  }
  rawSubs[subIdx] = updatedTargetSub;

  const detailText = noteInput || (requestedStatus ? `Status changed to ${requestedStatus.replace(/_/g, " ")}` : "");
  const currentHistory = Array.isArray(row.history) ? [...row.history] : [];
  currentHistory.push({
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    action: isStartingSub ? "started" : isStoppingSub ? "stopped" : "work_updated",
    timestamp: nowIso,
    user_id: input.authorId,
    user_name: input.authorName,
    user_role: input.authorRole || "Team Member",
    subtask_id: input.subTaskId,
    subtask_title: typeof targetSub.title === "string" ? targetSub.title : input.subTaskId,
    old_status: prevStatus,
    new_status: requestedStatus || undefined,
    details: isStartingSub
      ? `Task "${typeof targetSub.title === "string" ? targetSub.title : input.subTaskId}" started`
      : isStoppingSub
        ? `Task "${typeof targetSub.title === "string" ? targetSub.title : input.subTaskId}" stopped (${requestedStatus})`
        : `Work update on "${typeof targetSub.title === "string" ? targetSub.title : input.subTaskId}": ${detailText}${requestedStatus ? ` [Status: ${requestedStatus}]` : ""}`,
  });

  const updRes = await db.query<{ sub_tasks: unknown; created_at: unknown }>(
    `UPDATE operations_tasks
     SET sub_tasks = $1::jsonb,
         history = $2::jsonb,
         updated_at = NOW()
     WHERE id = $3
     RETURNING sub_tasks, created_at`,
    [JSON.stringify(rawSubs), JSON.stringify(currentHistory.slice(-100)), input.taskId],
  );

  const subTasks = normalizeWorkSubTasks(updRes.rows[0]?.sub_tasks, updRes.rows[0]?.created_at);
  const updatedSubTask = subTasks.find((s) => s.id === input.subTaskId) || subTasks[subIdx];
  return { updatedSubTask, subTasks, previousStatus: prevStatus, actionPerformed };
}

export async function deleteWorkSubTask(input: {
  taskId: number;
  subTaskId: string;
  actorId: number;
  actorName: string;
  actorRole?: string | null;
  isOwnerOrAdmin: boolean;
}): Promise<{ deletedTitle: string; subTasks: WorkSubTaskItem[] }> {
  const rowRes = await db.query<{
    sub_tasks: unknown;
    history: unknown;
    created_by: number | null;
  }>(
    `SELECT sub_tasks, history, created_by FROM operations_tasks WHERE id = $1 LIMIT 1`,
    [input.taskId],
  );
  const row = rowRes.rows[0];
  if (!row) {
    throw new Error("Work task not found");
  }

  const rawSubs = Array.isArray(row.sub_tasks) ? [...row.sub_tasks] : [];
  const subIdx = rawSubs.findIndex(
    (s) => s && typeof s === "object" && String((s as Record<string, unknown>).id) === input.subTaskId,
  );
  if (subIdx === -1) {
    throw new Error("Sub-task not found in this work");
  }

  const targetSub = rawSubs[subIdx] as Record<string, unknown>;
  const canDelete =
    input.isOwnerOrAdmin ||
    Number(row.created_by) === input.actorId ||
    Number(targetSub.created_by_id) === input.actorId;
  if (!canDelete) {
    throw new Error("Only admins, project leaders, or task creators can delete this task.");
  }

  const deletedTitle =
    typeof targetSub.title === "string" && targetSub.title.trim()
      ? targetSub.title.trim()
      : input.subTaskId;
  const nextSubs = rawSubs.filter((_, i) => i !== subIdx);
  const nowIso = new Date().toISOString();

  const currentHistory = Array.isArray(row.history) ? [...row.history] : [];
  currentHistory.push({
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    action: "subtask_deleted",
    timestamp: nowIso,
    user_id: input.actorId,
    user_name: input.actorName,
    user_role: input.actorRole || "Team Member",
    subtask_id: input.subTaskId,
    subtask_title: deletedTitle,
    details: `Deleted sub-task "${deletedTitle}"`,
  });

  const updRes = await db.query<{ sub_tasks: unknown; created_at: unknown }>(
    `UPDATE operations_tasks
     SET sub_tasks = $1::jsonb,
         history = $2::jsonb,
         updated_at = NOW()
     WHERE id = $3
     RETURNING sub_tasks, created_at`,
    [JSON.stringify(nextSubs), JSON.stringify(currentHistory.slice(-100)), input.taskId],
  );

  const subTasks = normalizeWorkSubTasks(updRes.rows[0]?.sub_tasks, updRes.rows[0]?.created_at);
  return { deletedTitle, subTasks };
}

export async function addWorkSubTaskDeliverablesBatch(input: {
  taskId: number;
  subTaskId: string;
  deliverables: Array<{
    deliverableName: string;
    fileUrl?: string | null;
    fileType?: string | null;
    fileSize?: number;
    notes?: string | null;
  }>;
  authorId: number;
  authorName: string;
  authorRole?: string | null;
}): Promise<{
  deliverableItems: WorkSubTaskDeliverableItem[];
  updatedSubTask: WorkSubTaskItem;
  subTasks: WorkSubTaskItem[];
}> {
  if (!input.deliverables || input.deliverables.length === 0) {
    throw new Error("At least one deliverable item is required");
  }

  const rowRes = await db.query<{ sub_tasks: unknown; history: unknown }>(
    `SELECT sub_tasks, history FROM operations_tasks WHERE id = $1 LIMIT 1`,
    [input.taskId],
  );
  const row = rowRes.rows[0];
  if (!row) {
    throw new Error("Work task not found");
  }

  const rawSubs = Array.isArray(row.sub_tasks) ? [...row.sub_tasks] : [];
  const subIdx = rawSubs.findIndex(
    (s) => s && typeof s === "object" && String((s as Record<string, unknown>).id) === input.subTaskId,
  );
  if (subIdx === -1) {
    throw new Error("Sub-task not found in this work");
  }

  const targetSub = rawSubs[subIdx] as Record<string, unknown>;
  const existingUploads = Array.isArray(targetSub.uploads) ? targetSub.uploads : [];
  const nowIso = new Date().toISOString();

  const newDeliverablePayloads = input.deliverables.map((entry, idx) => {
    const cleanUrl = entry.fileUrl?.trim() || "";
    const cleanName = entry.deliverableName.trim() || "Deliverable";
    const cleanNotes = entry.notes?.trim() || null;
    const itemId = `task_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
    return {
      id: itemId,
      file_name: cleanName,
      file_url: cleanUrl,
      file_type: cleanUrl ? entry.fileType || "file" : "task_item",
      file_size: typeof entry.fileSize === "number" ? entry.fileSize : 0,
      notes: cleanNotes,
      uploaded_at: nowIso,
      uploaded_by_id: input.authorId,
      uploaded_by_name: input.authorName,
      uploaded_by_role: input.authorRole || "Team Member",
      status: "pending",
      status_history: [
        {
          id: `uph_${Date.now()}_${idx}`,
          action: cleanUrl ? "uploaded" : "task_created",
          status: "pending",
          changed_at: nowIso,
          changed_by_id: input.authorId,
          changed_by_name: input.authorName,
          notes: cleanNotes || `Deliverable added: ${cleanName}`,
        },
      ],
      comments: [],
    };
  });

  rawSubs[subIdx] = {
    ...targetSub,
    uploads: [...newDeliverablePayloads, ...existingUploads],
  };

  const currentHistory = Array.isArray(row.history) ? [...row.history] : [];
  const subTitle = typeof targetSub.title === "string" ? targetSub.title : input.subTaskId;
  const summaryNames =
    newDeliverablePayloads.length === 1
      ? newDeliverablePayloads[0].file_name
      : `${newDeliverablePayloads.length} deliverables (${newDeliverablePayloads
          .slice(0, 3)
          .map((d) => d.file_name)
          .join(", ")}${newDeliverablePayloads.length > 3 ? "…" : ""})`;

  currentHistory.push({
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    action: "deliverable_added",
    timestamp: nowIso,
    user_id: input.authorId,
    user_name: input.authorName,
    user_role: input.authorRole || "Team Member",
    subtask_id: input.subTaskId,
    subtask_title: subTitle,
    details: `Deliverable added to "${subTitle}": ${summaryNames}`,
  });

  const updRes = await db.query<{ sub_tasks: unknown; created_at: unknown }>(
    `UPDATE operations_tasks
     SET sub_tasks = $1::jsonb,
         history = $2::jsonb,
         updated_at = NOW()
     WHERE id = $3
     RETURNING sub_tasks, created_at`,
    [JSON.stringify(rawSubs), JSON.stringify(currentHistory), input.taskId],
  );

  const subTasks = normalizeWorkSubTasks(updRes.rows[0]?.sub_tasks, updRes.rows[0]?.created_at);
  const updatedSubTask = subTasks.find((s) => s.id === input.subTaskId) || subTasks[subIdx];
  const createdIdSet = new Set(newDeliverablePayloads.map((p) => p.id));
  const normalizedCreated = (updatedSubTask?.deliverables || []).filter((d) => createdIdSet.has(d.id));
  const deliverableItems: WorkSubTaskDeliverableItem[] =
    normalizedCreated.length > 0
      ? normalizedCreated
      : newDeliverablePayloads.map((p) => ({
          id: p.id,
          file_name: p.file_name,
          file_url: p.file_url,
          file_type: p.file_type,
          file_size: p.file_size,
          notes: p.notes,
          status: p.status,
          uploaded_at: p.uploaded_at,
          uploaded_by_id: p.uploaded_by_id,
          uploaded_by_name: p.uploaded_by_name,
          status_history: p.status_history,
          comments: [],
        }));

  return { deliverableItems, updatedSubTask, subTasks };
}

export async function addWorkSubTaskDeliverable(input: {
  taskId: number;
  subTaskId: string;
  deliverableName: string;
  fileUrl?: string | null;
  fileType?: string | null;
  fileSize?: number;
  notes?: string | null;
  authorId: number;
  authorName: string;
  authorRole?: string | null;
}): Promise<{
  deliverableItem: WorkSubTaskDeliverableItem;
  updatedSubTask: WorkSubTaskItem;
  subTasks: WorkSubTaskItem[];
}> {
  const res = await addWorkSubTaskDeliverablesBatch({
    taskId: input.taskId,
    subTaskId: input.subTaskId,
    deliverables: [
      {
        deliverableName: input.deliverableName,
        fileUrl: input.fileUrl,
        fileType: input.fileType,
        fileSize: input.fileSize,
        notes: input.notes,
      },
    ],
    authorId: input.authorId,
    authorName: input.authorName,
    authorRole: input.authorRole,
  });
  return {
    deliverableItem: res.deliverableItems[0],
    updatedSubTask: res.updatedSubTask,
    subTasks: res.subTasks,
  };
}

export function formatHumanWorkStatus(status: string): string {
  return String(status || "pending")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function postActivityToWorkChat(input: {
  task: WorkTaskDetail;
  message: string;
  subTaskId?: string | null;
  subTaskTitle?: string | null;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  attachmentType?: string | null;
  senderId: number;
  senderName: string;
  senderRole?: string | null;
  senderAvatar?: string | null;
  participantIds?: number[];
}): Promise<WorkChatMessageRow> {
  const cleanUrl = input.attachmentUrl?.trim() || "";
  const created = await insertWorkChatMessage({
    taskId: input.task.id,
    institutionId: input.task.institution_id ?? null,
    senderId: input.senderId,
    senderName: input.senderName,
    senderRole: input.senderRole || "Team Member",
    senderAvatar: input.senderAvatar || null,
    message: input.message.trim(),
    attachmentUrl: cleanUrl || null,
    attachmentName: cleanUrl ? input.attachmentName || null : null,
    attachmentType: cleanUrl ? input.attachmentType || null : null,
    subTaskId: input.subTaskId || null,
    subTaskTitle: input.subTaskTitle || null,
  });

  await markWorkMessagesRead(input.task.id, input.senderId, created.id);

  const audience = Array.from(
    new Set([
      ...(input.participantIds || extractWorkParticipantIds(input.task)),
      input.senderId,
    ]),
  );

  emitWorkChatEvent({
    type: "message",
    taskId: input.task.id,
    institutionId: input.task.institution_id ?? null,
    participantIds: audience,
    payload: {
      message: created,
      taskTitle: input.task.title,
      taskStatus: input.task.status,
    },
    emittedAt: new Date().toISOString(),
  });

  return created;
}

export async function postDeliverableToWorkChat(input: {
  task: WorkTaskDetail;
  subTaskId: string;
  subTaskTitle: string;
  deliverableName: string;
  fileUrl?: string | null;
  fileType?: string | null;
  notes?: string | null;
  senderId: number;
  senderName: string;
  senderRole?: string | null;
  senderAvatar?: string | null;
  participantIds?: number[];
}): Promise<WorkChatMessageRow> {
  const cleanName = input.deliverableName.trim() || "Deliverable";
  const cleanNotes = input.notes?.trim() || "";
  const messageText = cleanNotes
    ? `Added deliverable: ${cleanName}\n${cleanNotes}`
    : `Added deliverable: ${cleanName}`;

  return postActivityToWorkChat({
    task: input.task,
    message: messageText,
    subTaskId: input.subTaskId,
    subTaskTitle: input.subTaskTitle,
    attachmentUrl: input.fileUrl || null,
    attachmentName: cleanName,
    attachmentType: input.fileType || null,
    senderId: input.senderId,
    senderName: input.senderName,
    senderRole: input.senderRole,
    senderAvatar: input.senderAvatar,
    participantIds: input.participantIds,
  });
}

export async function postBulkOrSingleDeliverables(args: {
  task: WorkTaskDetail;
  subTask: WorkSubTaskItem;
  deliverables: WorkSubTaskDeliverableItem[];
  senderId: number;
  senderName: string;
  senderRole?: string | null;
  senderAvatar?: string | null;
}): Promise<WorkChatMessageRow[]> {
  const out: WorkChatMessageRow[] = [];
  if (args.deliverables.length <= 3) {
    for (const deliv of args.deliverables) {
      out.push(
        await postDeliverableToWorkChat({
          task: args.task,
          subTaskId: args.subTask.id,
          subTaskTitle: args.subTask.title,
          deliverableName: deliv.file_name,
          fileUrl: deliv.file_url || null,
          fileType: deliv.file_type || null,
          notes: deliv.notes || null,
          senderId: args.senderId,
          senderName: args.senderName,
          senderRole: args.senderRole,
          senderAvatar: args.senderAvatar,
        }),
      );
    }
    return out;
  }

  const namesPreview = args.deliverables
    .slice(0, 5)
    .map((d) => `• ${d.file_name}`)
    .join("\n");
  const extraCount = args.deliverables.length - 5;
  out.push(
    await postDeliverableToWorkChat({
      task: args.task,
      subTaskId: args.subTask.id,
      subTaskTitle: args.subTask.title,
      deliverableName: `${args.deliverables.length} deliverables`,
      notes: extraCount > 0 ? `${namesPreview}\n+${extraCount} more` : namesPreview,
      senderId: args.senderId,
      senderName: args.senderName,
      senderRole: args.senderRole,
      senderAvatar: args.senderAvatar,
    }),
  );
  return out;
}

export async function syncTaskActivityToWorkChat(input: {
  existingTask: WorkTaskDetail;
  updatedTask: WorkTaskDetail;
  senderId: number;
  senderName: string;
  senderRole?: string | null;
  senderAvatar?: string | null;
}): Promise<WorkChatMessageRow[]> {
  const createdMessages: WorkChatMessageRow[] = [];
  const commonSender = {
    senderId: input.senderId,
    senderName: input.senderName,
    senderRole: input.senderRole,
    senderAvatar: input.senderAvatar,
  };

  // 1. Parent work status changed
  const prevWorkStatus = String(input.existingTask.status || "").trim();
  const nextWorkStatus = String(input.updatedTask.status || "").trim();
  if (prevWorkStatus && nextWorkStatus && prevWorkStatus !== nextWorkStatus) {
    createdMessages.push(
      await postActivityToWorkChat({
        task: input.updatedTask,
        message: `Work status changed: ${formatHumanWorkStatus(prevWorkStatus)} -> ${formatHumanWorkStatus(nextWorkStatus)}`,
        ...commonSender,
      }),
    );
  }

  // 1b. Work leadership transferred
  const prevLeaderId = Number(input.existingTask.project_leader_id || 0);
  const nextLeaderId = Number(input.updatedTask.project_leader_id || 0);
  if (nextLeaderId > 0 && prevLeaderId !== nextLeaderId) {
    const prevLeaderName = input.existingTask.project_leader_name || "Creator";
    const nextLeaderName = input.updatedTask.project_leader_name || `User #${nextLeaderId}`;
    createdMessages.push(
      await postActivityToWorkChat({
        task: input.updatedTask,
        message: `Work leadership transferred: ${prevLeaderName} -> ${nextLeaderName}`,
        ...commonSender,
      }),
    );
  }

  const prevList = normalizeWorkSubTasks(input.existingTask.sub_tasks, input.existingTask.created_at);
  const nextList = normalizeWorkSubTasks(input.updatedTask.sub_tasks, input.updatedTask.created_at);
  const prevById = new Map(prevList.map((st) => [st.id, st]));
  const nextById = new Map(nextList.map((st) => [st.id, st]));

  // 2. Deleted sub-tasks
  for (const prevSub of prevList) {
    if (!nextById.has(prevSub.id)) {
      createdMessages.push(
        await postActivityToWorkChat({
          task: input.updatedTask,
          subTaskId: prevSub.id,
          subTaskTitle: prevSub.title,
          message: `Deleted task: ${prevSub.title}`,
          ...commonSender,
        }),
      );
    }
  }

  // 3. Created sub-tasks, status changes, and deliverable changes
  for (const nextSub of nextList) {
    const prevSub = prevById.get(nextSub.id);
    if (!prevSub) {
      const assignedNote = nextSub.assigned_employee_name
        ? ` (Assigned: ${nextSub.assigned_employee_name})`
        : "";
      createdMessages.push(
        await postActivityToWorkChat({
          task: input.updatedTask,
          subTaskId: nextSub.id,
          subTaskTitle: nextSub.title,
          message: `Created task: ${nextSub.title}${assignedNote}`,
          ...commonSender,
        }),
      );
      if (nextSub.deliverables.length > 0) {
        const addedMsgs = await postBulkOrSingleDeliverables({
          task: input.updatedTask,
          subTask: nextSub,
          deliverables: nextSub.deliverables,
          ...commonSender,
        });
        createdMessages.push(...addedMsgs);
      }
      continue;
    }

    if (prevSub.status !== nextSub.status) {
      createdMessages.push(
        await postActivityToWorkChat({
          task: input.updatedTask,
          subTaskId: nextSub.id,
          subTaskTitle: nextSub.title,
          message: `Task "${nextSub.title}" status changed: ${formatHumanWorkStatus(prevSub.status)} -> ${formatHumanWorkStatus(nextSub.status)}`,
          ...commonSender,
        }),
      );
    }

    const prevDelivMap = new Map(prevSub.deliverables.map((d) => [d.id, d]));
    const nextDelivMap = new Map(nextSub.deliverables.map((d) => [d.id, d]));

    // Deleted deliverables
    for (const prevDeliv of prevSub.deliverables) {
      if (!nextDelivMap.has(prevDeliv.id)) {
        createdMessages.push(
          await postActivityToWorkChat({
            task: input.updatedTask,
            subTaskId: nextSub.id,
            subTaskTitle: nextSub.title,
            message: `Deleted deliverable: ${prevDeliv.file_name}`,
            ...commonSender,
          }),
        );
      }
    }

    // Added deliverables
    const addedDeliverables = nextSub.deliverables.filter((d) => !prevDelivMap.has(d.id));
    if (addedDeliverables.length > 0) {
      const addedMsgs = await postBulkOrSingleDeliverables({
        task: input.updatedTask,
        subTask: nextSub,
        deliverables: addedDeliverables,
        ...commonSender,
      });
      createdMessages.push(...addedMsgs);
    }

    // Deliverable status changed
    for (const nextDeliv of nextSub.deliverables) {
      const prevDeliv = prevDelivMap.get(nextDeliv.id);
      if (!prevDeliv) continue;
      const oldSt = prevDeliv.status || "pending";
      const newSt = nextDeliv.status || "pending";
      if (oldSt !== newSt) {
        createdMessages.push(
          await postActivityToWorkChat({
            task: input.updatedTask,
            subTaskId: nextSub.id,
            subTaskTitle: nextSub.title,
            message: `Deliverable "${nextDeliv.file_name}" status changed: ${formatHumanWorkStatus(oldSt)} -> ${formatHumanWorkStatus(newSt)}`,
            ...commonSender,
          }),
        );
      }
    }
  }

  return createdMessages;
}

export function isWorkOwnerOrAdmin(user: AuthUserLike, task?: WorkTaskDetail | null): boolean {
  if (isPlatformAdminUser(user) || isInstitutionAdminUser(user)) return true;
  const codes = (user.role_codes || user.roles || []).map((r) => String(r).toLowerCase());
  if (
    codes.some((r) =>
      [
        "business_owner",
        "institution_admin",
        "project_leader",
        "head_of_operations",
        "school_owner",
        "college_owner",
        "university_owner",
        "director",
        "principal",
      ].includes(r),
    )
  ) {
    return true;
  }
  if (task && task.project_leader_id && Number(task.project_leader_id) === Number(user.id)) {
    return true;
  }
  return false;
}

async function mutateDeliverableUploads(input: {
  taskId: number;
  subTaskId: string;
  deliverableId: string;
  mutate: (args: {
    uploads: Array<Record<string, unknown>>;
    targetIndex: number;
    targetSubTitle: string;
    nowIso: string;
  }) => {
    nextUploads: Array<Record<string, unknown>>;
    historyEntry: Record<string, unknown>;
  };
}): Promise<{ updatedSubTask: WorkSubTaskItem; subTasks: WorkSubTaskItem[] }> {
  const rowRes = await db.query<{ sub_tasks: unknown; history: unknown }>(
    `SELECT sub_tasks, history FROM operations_tasks WHERE id = $1 LIMIT 1`,
    [input.taskId],
  );
  const row = rowRes.rows[0];
  if (!row) throw new Error("Work task not found");

  const rawSubs = Array.isArray(row.sub_tasks) ? [...row.sub_tasks] : [];
  const subIdx = rawSubs.findIndex(
    (s) => s && typeof s === "object" && String((s as Record<string, unknown>).id) === input.subTaskId,
  );
  if (subIdx === -1) throw new Error("Sub-task not found in this work");

  const targetSub = rawSubs[subIdx] as Record<string, unknown>;
  const existingUploads = Array.isArray(targetSub.uploads)
    ? targetSub.uploads.filter((u): u is Record<string, unknown> => Boolean(u && typeof u === "object"))
    : [];
  const delivIdx = existingUploads.findIndex(
    (u) => String(u.id) === input.deliverableId,
  );
  if (delivIdx === -1) throw new Error("Deliverable not found");

  const targetSubTitle =
    typeof targetSub.title === "string" ? targetSub.title : input.subTaskId;
  const nowIso = new Date().toISOString();
  const { nextUploads, historyEntry } = input.mutate({
    uploads: existingUploads,
    targetIndex: delivIdx,
    targetSubTitle,
    nowIso,
  });

  rawSubs[subIdx] = {
    ...targetSub,
    uploads: nextUploads,
  };

  const currentHistory = Array.isArray(row.history) ? [...row.history] : [];
  currentHistory.push(historyEntry);

  const updRes = await db.query<{ sub_tasks: unknown; created_at: unknown }>(
    `UPDATE operations_tasks
     SET sub_tasks = $1::jsonb,
         history = $2::jsonb,
         updated_at = NOW()
     WHERE id = $3
     RETURNING sub_tasks, created_at`,
    [JSON.stringify(rawSubs), JSON.stringify(currentHistory.slice(-100)), input.taskId],
  );

  const subTasks = normalizeWorkSubTasks(updRes.rows[0]?.sub_tasks, updRes.rows[0]?.created_at);
  const updatedSubTask = subTasks.find((s) => s.id === input.subTaskId) || subTasks[subIdx];
  return { updatedSubTask, subTasks };
}

const VALID_DELIVERABLE_STATUSES = new Set([
  "pending",
  "in_progress",
  "ready_for_testing",
  "passed",
  "failed",
  "stuck",
  "awaiting_confirmation",
  "completed",
]);

export async function updateWorkSubTaskDeliverableStatus(input: {
  taskId: number;
  subTaskId: string;
  deliverableId: string;
  status: string;
  actorId: number;
  actorName: string;
  actorRole?: string | null;
}): Promise<{
  updatedSubTask: WorkSubTaskItem;
  subTasks: WorkSubTaskItem[];
  fileName: string;
  previousStatus: string;
}> {
  const normalizedStatus = input.status.trim().toLowerCase();
  if (!VALID_DELIVERABLE_STATUSES.has(normalizedStatus)) {
    throw new Error("Invalid deliverable status");
  }
  let fileName = input.deliverableId;
  let previousStatus = "pending";
  const res = await mutateDeliverableUploads({
    taskId: input.taskId,
    subTaskId: input.subTaskId,
    deliverableId: input.deliverableId,
    mutate: ({ uploads, targetIndex, targetSubTitle, nowIso }) => {
      const target = uploads[targetIndex];
      fileName = typeof target.file_name === "string" && target.file_name ? target.file_name : fileName;
      const prevStatus = typeof target.status === "string" && target.status ? target.status : "pending";
      previousStatus = prevStatus;
      const existingHist = Array.isArray(target.status_history) ? [...target.status_history] : [];
      if (existingHist.length === 0) {
        existingHist.push({
          id: `uph_init_${String(target.id)}`,
          action: "uploaded",
          status: prevStatus,
          changed_at: typeof target.uploaded_at === "string" ? target.uploaded_at : nowIso,
          changed_by_id: target.uploaded_by_id ?? null,
          changed_by_name:
            typeof target.uploaded_by_name === "string" ? target.uploaded_by_name : "Team Member",
          notes: target.notes ?? null,
        });
      }
      existingHist.push({
        id: `uph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        action: "status_changed",
        status: normalizedStatus,
        previous_status: prevStatus,
        changed_at: nowIso,
        changed_by_id: input.actorId,
        changed_by_name: input.actorName,
      });

      const nextUploads = [...uploads];
      nextUploads[targetIndex] = {
        ...target,
        status: normalizedStatus,
        status_modified_at: nowIso,
        status_modified_by_id: input.actorId,
        status_modified_by_name: input.actorName,
        status_history: existingHist,
      };

      return {
        nextUploads,
        historyEntry: {
          id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: "deliverable_status_changed",
          timestamp: nowIso,
          user_id: input.actorId,
          user_name: input.actorName,
          user_role: input.actorRole || "Team Member",
          subtask_id: input.subTaskId,
          subtask_title: targetSubTitle,
          details: `Deliverable "${fileName}" status changed from ${prevStatus} to ${normalizedStatus}`,
        },
      };
    },
  });

  return { ...res, fileName, previousStatus };
}

export async function deleteWorkSubTaskDeliverable(input: {
  taskId: number;
  subTaskId: string;
  deliverableId: string;
  actorId: number;
  actorName: string;
  actorRole?: string | null;
  isOwnerOrAdmin: boolean;
}): Promise<{ updatedSubTask: WorkSubTaskItem; subTasks: WorkSubTaskItem[]; fileName: string }> {
  let fileName = input.deliverableId;
  const res = await mutateDeliverableUploads({
    taskId: input.taskId,
    subTaskId: input.subTaskId,
    deliverableId: input.deliverableId,
    mutate: ({ uploads, targetIndex, targetSubTitle, nowIso }) => {
      const target = uploads[targetIndex];
      if (!input.isOwnerOrAdmin && String(target.uploaded_by_id) !== String(input.actorId)) {
        throw new Error("Only the person who uploaded a file can delete it.");
      }
      fileName = typeof target.file_name === "string" && target.file_name ? target.file_name : fileName;
      const nextUploads = uploads.filter((_, i) => i !== targetIndex);
      return {
        nextUploads,
        historyEntry: {
          id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: "task_file_deleted",
          timestamp: nowIso,
          user_id: input.actorId,
          user_name: input.actorName,
          user_role: input.actorRole || "Team Member",
          subtask_id: input.subTaskId,
          subtask_title: targetSubTitle,
          details: `Deleted deliverable "${fileName}" from "${targetSubTitle}"`,
        },
      };
    },
  });

  return { ...res, fileName };
}

export async function commentWorkSubTaskDeliverable(input: {
  taskId: number;
  subTaskId: string;
  deliverableId: string;
  comment: string;
  actorId: number;
  actorName: string;
  actorRole?: string | null;
}): Promise<{ updatedSubTask: WorkSubTaskItem; subTasks: WorkSubTaskItem[]; fileName: string }> {
  const cleanComment = input.comment.trim();
  if (!cleanComment) throw new Error("Comment cannot be empty");
  let fileName = input.deliverableId;
  const res = await mutateDeliverableUploads({
    taskId: input.taskId,
    subTaskId: input.subTaskId,
    deliverableId: input.deliverableId,
    mutate: ({ uploads, targetIndex, targetSubTitle, nowIso }) => {
      const target = uploads[targetIndex];
      fileName = typeof target.file_name === "string" && target.file_name ? target.file_name : fileName;
      const existingComments = Array.isArray(target.comments) ? [...target.comments] : [];
      const newComment = {
        id: `comm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        user_id: input.actorId,
        user_name: input.actorName,
        user_role: input.actorRole || "Team Member",
        comment: cleanComment,
        created_at: nowIso,
        attachments: [],
      };
      const existingHist = Array.isArray(target.status_history) ? [...target.status_history] : [];
      existingHist.push({
        id: `uph_${Date.now()}_comm`,
        action: "comment_added",
        status: typeof target.status === "string" ? target.status : "pending",
        changed_at: nowIso,
        changed_by_id: input.actorId,
        changed_by_name: input.actorName,
        notes: `Commented: "${cleanComment.slice(0, 80)}"`,
      });

      const nextUploads = [...uploads];
      nextUploads[targetIndex] = {
        ...target,
        comments: [...existingComments, newComment],
        status_history: existingHist,
      };

      return {
        nextUploads,
        historyEntry: {
          id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: "deliverable_comment",
          timestamp: nowIso,
          user_id: input.actorId,
          user_name: input.actorName,
          user_role: input.actorRole || "Team Member",
          subtask_id: input.subTaskId,
          subtask_title: targetSubTitle,
          details: `Comment on deliverable "${fileName}": ${cleanComment}`,
        },
      };
    },
  });

  return { ...res, fileName };
}

export async function ensureChatAccessSetting(taskId: number, updatedBy?: number | null) {
  await ensureWorkChatTables();
  const existing = await db.query<{
    task_id: number;
    access_mode: WorkChatAccessMode;
    share_token: string;
  }>(`SELECT task_id, access_mode, share_token FROM work_chat_access_settings WHERE task_id = $1 LIMIT 1`, [
    taskId,
  ]);
  if (existing.rows[0]) return existing.rows[0];

  const token = randomBytes(12).toString("hex");
  const ins = await db.query<{
    task_id: number;
    access_mode: WorkChatAccessMode;
    share_token: string;
  }>(
    `INSERT INTO work_chat_access_settings (task_id, access_mode, share_token, updated_by)
     VALUES ($1, 'assigned_only', $2, $3)
     ON CONFLICT (task_id) DO UPDATE SET updated_at = work_chat_access_settings.updated_at
     RETURNING task_id, access_mode, share_token`,
    [taskId, token, updatedBy || null],
  );
  return ins.rows[0];
}

export async function updateChatAccessSetting(input: {
  taskId: number;
  accessMode?: WorkChatAccessMode;
  regenerateToken?: boolean;
  updatedBy: number;
}) {
  await ensureChatAccessSetting(input.taskId, input.updatedBy);
  const newToken = input.regenerateToken ? randomBytes(12).toString("hex") : null;
  const res = await db.query<{
    task_id: number;
    access_mode: WorkChatAccessMode;
    share_token: string;
  }>(
    `UPDATE work_chat_access_settings
     SET access_mode = COALESCE($1, access_mode),
         share_token = COALESCE($2, share_token),
         updated_by = $3,
         updated_at = NOW()
     WHERE task_id = $4
     RETURNING task_id, access_mode, share_token`,
    [input.accessMode || null, newToken, input.updatedBy, input.taskId],
  );
  return res.rows[0];
}

export async function listChatAccessRequests(taskId: number): Promise<WorkChatAccessRequestRow[]> {
  await ensureWorkChatTables();
  const res = await db.query<WorkChatAccessRequestRow>(
    `SELECT * FROM work_chat_access_requests WHERE task_id = $1 ORDER BY (status = 'pending') DESC, created_at DESC`,
    [taskId],
  );
  return res.rows;
}

export async function requestOrJoinChatByTaskId(input: {
  taskId: number;
  user: AuthUserLike;
  via?: "link" | "request";
  note?: string | null;
}) {
  await ensureWorkChatTables();
  const setting = await ensureChatAccessSetting(input.taskId);
  const autoApprove = setting.access_mode === "anyone_with_link";
  const status = autoApprove ? "approved" : "pending";
  const userName = input.user.full_name || input.user.email || `User #${input.user.id}`;
  const userRole = input.user.primary_role || (input.user.role_codes?.[0] ?? "customer");

  const res = await db.query<WorkChatAccessRequestRow>(
    `INSERT INTO work_chat_access_requests (
       task_id, user_id, user_name, user_email, user_role, status, access_via, request_note, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
     ON CONFLICT (task_id, user_id) DO UPDATE SET
       user_name = EXCLUDED.user_name,
       user_email = EXCLUDED.user_email,
       user_role = EXCLUDED.user_role,
       access_via = EXCLUDED.access_via,
       request_note = COALESCE(EXCLUDED.request_note, work_chat_access_requests.request_note),
       status = CASE
         WHEN EXCLUDED.status = 'approved' THEN 'approved'
         WHEN work_chat_access_requests.status = 'approved' THEN 'approved'
         ELSE 'pending'
       END,
       updated_at = NOW()
     RETURNING *`,
    [
      input.taskId,
      input.user.id,
      userName,
      input.user.email || "",
      userRole,
      status,
      input.via || "request",
      input.note || null,
    ],
  );
  return { setting, request: res.rows[0] };
}

export async function reviewChatAccessRequest(input: {
  taskId: number;
  targetUserId: number;
  status: "approved" | "rejected";
  reviewedBy: number;
}) {
  await ensureWorkChatTables();
  const res = await db.query<WorkChatAccessRequestRow>(
    `UPDATE work_chat_access_requests
     SET status = $1,
         reviewed_by = $2,
         reviewed_at = NOW(),
         updated_at = NOW()
     WHERE task_id = $3 AND user_id = $4
     RETURNING *`,
    [input.status, input.reviewedBy, input.taskId, input.targetUserId],
  );
  return res.rows[0] ?? null;
}

export async function getWorkByShareToken(token: string) {
  await ensureWorkChatTables();
  const res = await db.query<{
    task_id: number;
    access_mode: WorkChatAccessMode;
    share_token: string;
    title: string;
    status: string;
    urgency: string;
    institution_id: number | null;
    client_id: number | null;
    client_name: string | null;
    created_by: number | null;
    created_at: string | null;
    cost: number | string | null;
    price: number | string | null;
    currency: string | null;
    assigned_employee_id: number | null;
    assigned_employee_name: string | null;
    project_leader_id: number | null;
    project_leader_name: string | null;
    assigned_employees: unknown;
    sub_tasks: unknown;
    assigned_clients: unknown;
  }>(
    `SELECT wcas.task_id, wcas.access_mode, wcas.share_token,
            t.title, t.status, t.urgency, t.institution_id, t.client_id, t.client_name,
            t.created_by, t.created_at, t.cost, t.price, t.currency,
            t.assigned_employee_id, t.assigned_employee_name,
            t.project_leader_id, t.project_leader_name,
            t.assigned_employees, t.sub_tasks, t.assigned_clients
     FROM work_chat_access_settings wcas
     JOIN operations_tasks t ON t.id = wcas.task_id
     WHERE wcas.share_token = $1
     LIMIT 1`,
    [token],
  );
  return res.rows[0] ?? null;
}

export async function getWorkAccessManagerIds(taskId: number): Promise<{
  taskTitle: string;
  institutionId: number | null;
  managerIds: number[];
}> {
  const taskRes = await db.query<{
    title: string | null;
    institution_id: number | null;
    created_by: number | null;
    project_leader_id: number | null;
  }>(
    `SELECT title, institution_id, created_by, project_leader_id FROM operations_tasks WHERE id = $1 LIMIT 1`,
    [taskId],
  );
  const t = taskRes.rows[0];
  const ids = new Set<number>();
  if (t?.created_by) ids.add(Number(t.created_by));
  if (t?.project_leader_id) ids.add(Number(t.project_leader_id));

  if (t?.institution_id) {
    try {
      const admRes = await db.query<{ user_id: number }>(
        `SELECT DISTINCT im.user_id
         FROM institution_memberships im
         JOIN roles r ON r.id = im.role_id
         WHERE im.institution_id = $1
           AND im.is_active = TRUE
           AND COALESCE(im.is_deleted, FALSE) = FALSE
           AND r.code IN ('institution_admin', 'business_owner', 'head_of_operations')`,
        [t.institution_id],
      );
      for (const r of admRes.rows) {
        if (Number(r.user_id) > 0) ids.add(Number(r.user_id));
      }
    } catch {
      // Optional lookup
    }
  }

  return {
    taskTitle: String(t?.title || `Work #${taskId}`),
    institutionId: t?.institution_id != null ? Number(t.institution_id) : null,
    managerIds: Array.from(ids),
  };
}

export async function dispatchWorkChatAccessNotification(input: {
  recipientIds: number[];
  type: string;
  title: string;
  message: string;
  taskId: number;
  createdBy: number;
  payload?: Record<string, unknown>;
}) {
  const uniqueIds = Array.from(new Set(input.recipientIds.filter((n) => Number.isInteger(n) && n > 0)));
  if (uniqueIds.length === 0) return;

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const notifRes = await client.query<{
      id: string;
      type: string;
      title: string;
      message: string;
      priority: string;
    }>(
      `INSERT INTO notifications (
         type, title, message, priority, entity_type, entity_id, payload, created_by, created_at
       ) VALUES ($1, $2, $3, 'high', 'work_chat', $4, $5::jsonb, $6, timezone('Asia/Kolkata', NOW()))
       RETURNING id::text, type, title, message, priority`,
      [
        input.type,
        input.title,
        input.message,
        input.taskId,
        JSON.stringify(input.payload || { taskId: input.taskId }),
        input.createdBy,
      ],
    );
    const notif = notifRes.rows[0];
    if (notif) {
      await client.query(
        `INSERT INTO notification_recipients (notification_id, user_id, delivered_at)
         SELECT $1::bigint, unnest($2::int[]), timezone('Asia/Kolkata', NOW())
         ON CONFLICT (notification_id, user_id) DO NOTHING`,
        [notif.id, uniqueIds],
      );
    }
    await client.query("COMMIT");

    if (notif) {
      void publishRealtimeNotification({
        recipientIds: uniqueIds,
        notification: {
          id: notif.id,
          type: notif.type,
          title: notif.title,
          message: notif.message,
          priority: notif.priority,
        },
      });
    }
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.warn("[dispatchWorkChatAccessNotification] non-fatal error:", err);
  } finally {
    client.release();
  }
}

export function normalizeWorkChatRole(raw: unknown): WorkChatShareRole {
  const val = String(raw || "").toLowerCase().trim();
  if (val === "viewer") return "viewer";
  if (val === "commenter" || val === "commentor") return "commenter";
  return "editor";
}

export async function listWorkChatInvites(taskId: number): Promise<WorkChatInviteRow[]> {
  await ensureWorkChatTables();
  const res = await db.query<WorkChatInviteRow>(
    `SELECT * FROM work_chat_invites
     WHERE task_id = $1 AND status <> 'revoked'
     ORDER BY created_at DESC`,
    [taskId],
  );
  return res.rows.map((r) => ({
    ...r,
    chat_role: normalizeWorkChatRole(r.chat_role),
  }));
}

export async function upsertWorkChatEmailInvite(input: {
  taskId: number;
  email: string;
  userId?: number | null;
  chatRole: WorkChatShareRole;
  message?: string | null;
  invitedBy: number;
}): Promise<WorkChatInviteRow> {
  await ensureWorkChatTables();
  const cleanEmail = input.email.trim().toLowerCase();
  const token = randomBytes(18).toString("hex");
  const role = normalizeWorkChatRole(input.chatRole);
  const res = await db.query<WorkChatInviteRow>(
    `INSERT INTO work_chat_invites (
       task_id, email, user_id, chat_role, invite_token, status, message, invited_by, updated_at
     ) VALUES ($1, $2, $3, $4, $5, 'invited', $6, $7, NOW())
     ON CONFLICT (task_id, email) DO UPDATE SET
       user_id = COALESCE(EXCLUDED.user_id, work_chat_invites.user_id),
       chat_role = EXCLUDED.chat_role,
       invite_token = EXCLUDED.invite_token,
       status = CASE
         WHEN work_chat_invites.status = 'accepted' THEN 'accepted'
         ELSE 'invited'
       END,
       message = EXCLUDED.message,
       invited_by = EXCLUDED.invited_by,
       updated_at = NOW()
     RETURNING *`,
    [
      input.taskId,
      cleanEmail,
      input.userId ?? null,
      role,
      token,
      input.message?.trim() || null,
      input.invitedBy,
    ],
  );

  // If the invited user already exists and was previously approved, keep their role synced
  if (input.userId && input.userId > 0) {
    await db
      .query(
        `UPDATE work_chat_access_requests
         SET chat_role = $1, updated_at = NOW()
         WHERE task_id = $2 AND user_id = $3 AND status = 'approved'`,
        [role, input.taskId, input.userId],
      )
      .catch(() => {});
  }

  return {
    ...res.rows[0],
    chat_role: normalizeWorkChatRole(res.rows[0]?.chat_role),
  };
}

export async function getWorkChatInviteByToken(
  inviteToken: string,
  taskId?: number,
): Promise<WorkChatInviteRow | null> {
  await ensureWorkChatTables();
  const cleanToken = inviteToken.trim();
  if (!cleanToken) return null;
  const res = await db.query<WorkChatInviteRow>(
    taskId
      ? `SELECT * FROM work_chat_invites WHERE invite_token = $1 AND task_id = $2 AND status <> 'revoked' LIMIT 1`
      : `SELECT * FROM work_chat_invites WHERE invite_token = $1 AND status <> 'revoked' LIMIT 1`,
    taskId ? [cleanToken, taskId] : [cleanToken],
  );
  const row = res.rows[0];
  return row ? { ...row, chat_role: normalizeWorkChatRole(row.chat_role) } : null;
}

export async function acceptWorkChatInvite(input: {
  inviteToken: string;
  taskId?: number;
  user?: AuthUserLike | null;
}): Promise<WorkChatInviteRow | null> {
  const existing = await getWorkChatInviteByToken(input.inviteToken, input.taskId);
  if (!existing) return null;

  const acceptedUserId = input.user?.id ? Number(input.user.id) : existing.user_id;
  const updRes = await db.query<WorkChatInviteRow>(
    `UPDATE work_chat_invites
     SET status = 'accepted',
         user_id = COALESCE($1, user_id),
         accepted_by = COALESCE($1, accepted_by),
         accepted_at = COALESCE(accepted_at, NOW()),
         updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [acceptedUserId ?? null, existing.id],
  );
  const updated = updRes.rows[0];

  if (acceptedUserId && acceptedUserId > 0) {
    const uName = input.user?.full_name?.trim() || existing.email;
    const uEmail = (input.user?.email || existing.email).trim().toLowerCase();
    await db.query(
      `INSERT INTO work_chat_access_requests (
         task_id, user_id, user_name, user_email, user_role, chat_role, status, access_via, request_note, reviewed_by, reviewed_at, updated_at
       ) VALUES ($1, $2, $3, $4, 'invited', $5, 'approved', 'email_invite', $6, $7, NOW(), NOW())
       ON CONFLICT (task_id, user_id) DO UPDATE SET
         chat_role = EXCLUDED.chat_role,
         status = 'approved',
         access_via = 'email_invite',
         reviewed_at = NOW(),
         updated_at = NOW()`,
      [
        existing.task_id,
        acceptedUserId,
        uName,
        uEmail,
        normalizeWorkChatRole(existing.chat_role),
        existing.message || "Accepted email invitation",
        existing.invited_by ?? null,
      ],
    );
  }

  return updated ? { ...updated, chat_role: normalizeWorkChatRole(updated.chat_role) } : null;
}

export async function updateWorkChatAccessRole(input: {
  taskId: number;
  userId?: number | null;
  email?: string | null;
  chatRole?: WorkChatShareRole;
  revoke?: boolean;
}) {
  await ensureWorkChatTables();
  const cleanEmail = input.email?.trim().toLowerCase() || "";
  const nextRole = input.chatRole ? normalizeWorkChatRole(input.chatRole) : undefined;

  if (input.revoke) {
    if (input.userId && input.userId > 0) {
      await db.query(
        `UPDATE work_chat_access_requests SET status = 'rejected', updated_at = NOW() WHERE task_id = $1 AND user_id = $2`,
        [input.taskId, input.userId],
      );
      await db.query(
        `UPDATE work_chat_invites SET status = 'revoked', updated_at = NOW() WHERE task_id = $1 AND user_id = $2`,
        [input.taskId, input.userId],
      );
    }
    if (cleanEmail) {
      await db.query(
        `UPDATE work_chat_invites SET status = 'revoked', updated_at = NOW() WHERE task_id = $1 AND LOWER(TRIM(email)) = $2`,
        [input.taskId, cleanEmail],
      );
      await db.query(
        `UPDATE work_chat_access_requests SET status = 'rejected', updated_at = NOW() WHERE task_id = $1 AND LOWER(TRIM(user_email)) = $2`,
        [input.taskId, cleanEmail],
      );
    }
    return;
  }

  if (nextRole) {
    if (input.userId && input.userId > 0) {
      await db.query(
        `UPDATE work_chat_access_requests
         SET chat_role = $1, status = 'approved', updated_at = NOW()
         WHERE task_id = $2 AND user_id = $3`,
        [nextRole, input.taskId, input.userId],
      );
      await db.query(
        `UPDATE work_chat_invites
         SET chat_role = $1, updated_at = NOW()
         WHERE task_id = $2 AND user_id = $3`,
        [nextRole, input.taskId, input.userId],
      );
    }
    if (cleanEmail) {
      await db.query(
        `UPDATE work_chat_invites
         SET chat_role = $1, updated_at = NOW()
         WHERE task_id = $2 AND LOWER(TRIM(email)) = $3`,
        [nextRole, input.taskId, cleanEmail],
      );
      await db.query(
        `UPDATE work_chat_access_requests
         SET chat_role = $1, updated_at = NOW()
         WHERE task_id = $2 AND LOWER(TRIM(user_email)) = $3`,
        [nextRole, input.taskId, cleanEmail],
      );
    }
  }
}

export async function resolveUserWorkChatRole(
  user: AuthUserLike,
  task: WorkTaskDetail,
): Promise<WorkChatShareRole> {
  if (isWorkOwnerOrAdmin(user, task) || Number(task.created_by) === Number(user.id)) {
    return "editor";
  }

  const uid = Number(user.id);
  const participantIds = extractWorkParticipantIds(task);
  if (participantIds.includes(uid)) {
    return "editor";
  }

  await ensureWorkChatTables();
  const userEmailLower = String(user.email || "").trim().toLowerCase();
  const [reqRes, invRes] = await Promise.all([
    db.query<{ chat_role: string }>(
      `SELECT chat_role FROM work_chat_access_requests
       WHERE task_id = $1 AND user_id = $2 AND status = 'approved'
       LIMIT 1`,
      [task.id, uid],
    ),
    db.query<{ chat_role: string }>(
      `SELECT chat_role FROM work_chat_invites
       WHERE task_id = $1
         AND (user_id = $2 OR ($3 <> '' AND LOWER(TRIM(email)) = $3))
         AND status = 'accepted'
       LIMIT 1`,
      [task.id, uid, userEmailLower],
    ),
  ]);

  if (reqRes.rows[0]?.chat_role) {
    return normalizeWorkChatRole(reqRes.rows[0].chat_role);
  }
  if (invRes.rows[0]?.chat_role) {
    return normalizeWorkChatRole(invRes.rows[0].chat_role);
  }
  return "editor";
}


