export const MAX_TASK_ASSIGNEES = 1000;

export type WorkForEntityType = "client" | "vendor" | "patient" | "student";

export interface WorkForPerson {
  id: number | string;
  entity_type: WorkForEntityType;
  entity_id: number;
  work_for_key: string;
  user_id?: number | null;
  name: string;
  company_name?: string | null;
  email?: string | null;
  phone?: string | null;
  contact_person?: string | null;
  client_type?: string | null;
  institution_id?: number | null;
  business_id?: number | null;
}

export interface SubtaskAssignee {
  id: number | string;
  user_id?: number | null;
  employee_id?: number | null;
  entity_type?: WorkForEntityType | null;
  entity_id?: number | null;
  work_for_key?: string | null;
  name: string;
  role?: string | null;
  email?: string | null;
}

export interface SubtaskUserSession {
  user_id: number | string;
  user_name: string;
  started_at: string | null;
  stopped_at: string | null;
  total_seconds: number;
  is_running: boolean;
  last_updated_at?: string | null;
}

export interface UserWorkForIdentity {
  userId: number;
  email: string;
  phone: string;
  clientIds: number[];
  vendorIds: number[];
  patientIds: number[];
  studentIds: number[];
  names: string[];
}

export function normalizePhoneDigits(phone?: string | null): string {
  if (!phone) return "";
  const digits = String(phone).replace(/\D+/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function getWorkForKey(item: any): string {
  if (!item) return "";
  if (item.work_for_key && typeof item.work_for_key === "string") {
    return item.work_for_key;
  }
  const entityType = String(item.entity_type || "client").toLowerCase();
  const entityId = item.entity_id ?? item.id ?? "";
  return `${entityType}:${entityId}`;
}

export function getWorkForBadgeLabel(entityType?: string | null, fallbackType?: string | null): string {
  const t = String(entityType || "").toLowerCase();
  if (t === "vendor") return "Vendor";
  if (t === "patient") return "Patient";
  if (t === "student") return "Student";
  if (t === "client") return fallbackType ? String(fallbackType) : "Client";
  return fallbackType ? String(fallbackType) : "Client";
}

export function doesItemMatchUserWorkForIdentity(
  item: any,
  identity: UserWorkForIdentity | null | undefined
): boolean {
  if (!item || !identity) return false;
  const uid = Number(identity.userId);
  if (uid > 0 && (Number(item.user_id) === uid || (!item.entity_type && Number(item.id) === uid))) {
    return true;
  }
  const entityType = String(item.entity_type || "client").toLowerCase();
  const entityId = Number(item.entity_id ?? item.id);
  if (Number.isInteger(entityId) && entityId > 0) {
    if (entityType === "client" && identity.clientIds.includes(entityId)) return true;
    if (entityType === "vendor" && identity.vendorIds.includes(entityId)) return true;
    if (entityType === "patient" && identity.patientIds.includes(entityId)) return true;
    if (entityType === "student" && identity.studentIds.includes(entityId)) return true;
  }
  const itemEmail = String(item.email || "").toLowerCase().trim();
  if (identity.email && itemEmail && itemEmail === identity.email) return true;
  const itemPhone = normalizePhoneDigits(item.phone);
  if (identity.phone && itemPhone && itemPhone === identity.phone) return true;
  return false;
}

export function isTaskAssignedInWorkFor(
  task: any,
  identity: UserWorkForIdentity | null | undefined
): boolean {
  if (!task || !identity) return false;
  if (Array.isArray(task.assigned_clients) && task.assigned_clients.length > 0) {
    if (task.assigned_clients.some((c: any) => doesItemMatchUserWorkForIdentity(c, identity))) {
      return true;
    }
  }
  if (task.client_id) {
    const cid = Number(task.client_id);
    if (identity.clientIds.includes(cid) || (identity.userId > 0 && cid === Number(identity.userId))) {
      return true;
    }
  }
  return false;
}

export function getSubtaskAssignees(subtask: any): SubtaskAssignee[] {
  if (!subtask) return [];
  const result: SubtaskAssignee[] = [];
  const seen = new Set<string>();

  const pushUnique = (raw: any) => {
    if (!raw) return;
    const key =
      raw.work_for_key
        ? String(raw.work_for_key)
        : raw.user_id
          ? `u:${raw.user_id}`
          : raw.id !== undefined && raw.id !== null && String(raw.id).trim() !== ""
            ? String(raw.id)
            : raw.employee_id !== undefined && raw.employee_id !== null
              ? String(raw.employee_id)
              : "";
    if (!key || seen.has(key)) return;
    seen.add(key);
    result.push({
      id: raw.user_id || raw.id || raw.employee_id || key,
      user_id: raw.user_id ? Number(raw.user_id) : (typeof raw.id === "number" ? raw.id : null),
      employee_id: raw.employee_id ? Number(raw.employee_id) : null,
      entity_type: raw.entity_type || null,
      entity_id: raw.entity_id ? Number(raw.entity_id) : null,
      work_for_key: raw.work_for_key || null,
      name: String(raw.name || raw.full_name || "Member").trim(),
      role: raw.role || null,
      email: raw.email || null,
    });
  };

  if (Array.isArray(subtask.assigned_employees) && subtask.assigned_employees.length > 0) {
    subtask.assigned_employees.forEach(pushUnique);
  } else if (subtask.assigned_employee_id) {
    pushUnique({
      id: subtask.assigned_employee_id,
      user_id: typeof subtask.assigned_employee_id === "number" ? subtask.assigned_employee_id : null,
      name: subtask.assigned_employee_name || "Member",
      role: subtask.assigned_employee_role || null,
      email: subtask.assigned_employee_email || null,
    });
  }

  return result;
}

export function findSubtaskWithTooManyAssignees(_subtasks: any[]): { title: string; count: number } | null {
  return null;
}

export function formatSessionTimeLabel(iso?: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(String(iso));
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function doesUserMatchSubtask(
  subtask: any,
  userId?: number | string | null,
  userEmail?: string | null,
  identity?: UserWorkForIdentity | null
): boolean {
  if (!subtask || !userId) return false;
  const uidStr = String(userId);
  const emailLower = (userEmail || "").toLowerCase().trim();
  const assignees = getSubtaskAssignees(subtask);
  if (assignees.length === 0) return false;

  for (const a of assignees) {
    if (String(a.id) === uidStr) return true;
    if (a.user_id && String(a.user_id) === uidStr) return true;
    if (a.employee_id && String(a.employee_id) === uidStr) return true;
    if (emailLower && a.email && String(a.email).toLowerCase().trim() === emailLower) return true;
    if (identity && doesItemMatchUserWorkForIdentity(a, identity)) return true;
  }

  if (subtask.assigned_employee_id && String(subtask.assigned_employee_id) === uidStr) return true;
  if (emailLower && subtask.assigned_employee_email && String(subtask.assigned_employee_email).toLowerCase().trim() === emailLower) {
    return true;
  }
  return false;
}

export function seedLegacySessionsIfNeeded(subtask: any): Record<string, SubtaskUserSession> {
  const existing: Record<string, SubtaskUserSession> =
    subtask?.user_sessions && typeof subtask.user_sessions === "object" && !Array.isArray(subtask.user_sessions)
      ? { ...subtask.user_sessions }
      : {};

  // Preserve in-flight legacy single-session state if user_sessions wasn't initialized yet
  const legacyOwnerId = subtask?.started_by_id || subtask?.assigned_employee_id;
  if (Object.keys(existing).length === 0 && legacyOwnerId && subtask?.started_at) {
    const key = String(legacyOwnerId);
    const startMs = Date.parse(String(subtask.started_at));
    const stopMs = subtask.stopped_at ? Date.parse(String(subtask.stopped_at)) : NaN;
    const isRunning = subtask.status === "in_progress" && !subtask.stopped_at;
    const closedSeconds =
      !isRunning && Number.isFinite(startMs) && Number.isFinite(stopMs) && stopMs > startMs
        ? Math.floor((stopMs - startMs) / 1000)
        : (Number(subtask.logged_minutes) || 0) * 60;

    existing[key] = {
      user_id: legacyOwnerId,
      user_name: String(subtask.started_by_name || subtask.assigned_employee_name || "Member"),
      started_at: isRunning ? String(subtask.started_at) : null,
      stopped_at: isRunning ? null : (subtask.stopped_at ? String(subtask.stopped_at) : null),
      total_seconds: Math.max(0, Math.round(closedSeconds)),
      is_running: isRunning,
      last_updated_at: subtask.stopped_at || subtask.started_at || null,
    };
  }

  return existing;
}

export function isSubtaskRunningForUser(subtask: any, userId?: number | string | null): boolean {
  if (!subtask || !userId) return false;
  const uidStr = String(userId);
  const sessions = seedLegacySessionsIfNeeded(subtask);
  if (Object.keys(sessions).length > 0) {
    return Boolean(sessions[uidStr]?.is_running);
  }
  if (subtask.status !== "in_progress") return false;
  if (subtask.started_by_id) return String(subtask.started_by_id) === uidStr;
  if (subtask.assigned_employee_id && getSubtaskAssignees(subtask).length <= 1) {
    return String(subtask.assigned_employee_id) === uidStr;
  }
  return false;
}

export function getActiveRunningSessions(subtask: any): SubtaskUserSession[] {
  const sessions = seedLegacySessionsIfNeeded(subtask);
  return Object.values(sessions).filter((s) => Boolean(s && s.is_running && s.started_at));
}

export function startUserSessionOnSubtask(
  subtask: any,
  userId: number | string,
  userName: string,
  nowIso: string = new Date().toISOString()
): any {
  const sessions = seedLegacySessionsIfNeeded(subtask);
  const key = String(userId);
  const prev = sessions[key];

  // If this user somehow already had an open session on this subtask, keep its started_at unless closed
  if (prev?.is_running && prev.started_at) {
    sessions[key] = {
      ...prev,
      user_name: userName || prev.user_name,
      last_updated_at: nowIso,
    };
  } else {
    sessions[key] = {
      user_id: userId,
      user_name: userName || prev?.user_name || "Member",
      started_at: nowIso,
      stopped_at: null,
      total_seconds: Number(prev?.total_seconds || 0),
      is_running: true,
      last_updated_at: nowIso,
    };
  }

  return {
    ...subtask,
    status: "in_progress",
    started_at: nowIso,
    started_by_id: userId,
    started_by_name: userName || "Member",
    stopped_at: null,
    user_sessions: sessions,
  };
}

export function stopUserSessionOnSubtask(
  subtask: any,
  userId: number | string,
  userName: string,
  nowIso: string = new Date().toISOString(),
  requestedStatus: string = "pending",
  forceCloseAll: boolean = false
): any {
  const sessions = seedLegacySessionsIfNeeded(subtask);
  const key = String(userId);
  const nowMs = Date.parse(nowIso);
  const closeAllSessions =
    Boolean(forceCloseAll) ||
    requestedStatus === "completed" ||
    requestedStatus === "under_review" ||
    requestedStatus === "cancelled";

  const closeSingleSession = (sKey: string) => {
    const sess = sessions[sKey];
    if (!sess) return;
    let totalSec = Number(sess.total_seconds || 0);
    if (sess.is_running && sess.started_at) {
      const startMs = Date.parse(String(sess.started_at));
      if (Number.isFinite(startMs) && Number.isFinite(nowMs) && nowMs > startMs) {
        totalSec += Math.floor((nowMs - startMs) / 1000);
      }
    }
    sessions[sKey] = {
      ...sess,
      is_running: false,
      started_at: null,
      stopped_at: nowIso,
      total_seconds: totalSec,
      last_updated_at: nowIso,
    };
  };

  if (closeAllSessions) {
    for (const sKey of Object.keys(sessions)) {
      if (sessions[sKey]?.is_running) closeSingleSession(sKey);
    }
  } else if (sessions[key]) {
    closeSingleSession(key);
  }

  const remainingActive = Object.values(sessions).filter((s) => s.is_running && s.started_at);
  const totalSecondsAll = Object.values(sessions).reduce((sum, s) => sum + Number(s.total_seconds || 0), 0);
  const totalMinutesAll = Math.round(totalSecondsAll / 60);

  const nextStatus = remainingActive.length > 0 && requestedStatus === "pending"
    ? "in_progress"
    : requestedStatus;

  const activeFallback = remainingActive[0] || null;

  return {
    ...subtask,
    status: nextStatus,
    started_at: activeFallback ? activeFallback.started_at : (subtask.started_at || null),
    started_by_id: activeFallback ? activeFallback.user_id : (subtask.started_by_id || userId),
    started_by_name: activeFallback ? activeFallback.user_name : (subtask.started_by_name || userName),
    stopped_at: remainingActive.length > 0 ? null : nowIso,
    stopped_by_id: userId,
    stopped_by_name: userName,
    logged_minutes: totalMinutesAll > 0 ? totalMinutesAll : Number(subtask.logged_minutes || 0),
    user_sessions: sessions,
  };
}

export function getSubtaskUserWorkedSeconds(
  subtask: any,
  userId: number | string,
  nowMs: number = Date.now()
): number {
  const sessions = seedLegacySessionsIfNeeded(subtask);
  const sess = sessions[String(userId)];
  if (!sess) return 0;
  let secs = Number(sess.total_seconds || 0);
  if (sess.is_running && sess.started_at) {
    const startMs = Date.parse(String(sess.started_at));
    if (Number.isFinite(startMs) && nowMs > startMs) {
      secs += Math.floor((nowMs - startMs) / 1000);
    }
  }
  return Math.max(0, secs);
}

export function formatSecondsCompact(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const remSecs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${remSecs > 0 && mins < 10 ? `${remSecs}s` : ""}`.trim();
  if (remSecs > 0) return `${remSecs}s`;
  return "0m";
}

export function getSubtaskIndividualHoursList(
  subtask: any,
  nowMs: number = Date.now()
): Array<{
  key: string;
  user_id: number | string | null;
  name: string;
  role?: string | null;
  total_seconds: number;
  formatted: string;
  is_running: boolean;
  started_at: string | null;
  stopped_at: string | null;
}> {
  const sessions = seedLegacySessionsIfNeeded(subtask);
  const assignees = getSubtaskAssignees(subtask);
  const rows: Array<{
    key: string;
    user_id: number | string | null;
    name: string;
    role?: string | null;
    total_seconds: number;
    formatted: string;
    is_running: boolean;
    started_at: string | null;
    stopped_at: string | null;
  }> = [];
  const usedSessionKeys = new Set<string>();

  for (const a of assignees) {
    const uid = a.user_id || a.id;
    const sessKey = uid !== undefined && uid !== null ? String(uid) : "";
    const sess = sessKey ? sessions[sessKey] : undefined;
    if (sess) usedSessionKeys.add(sessKey);
    const secs = sess ? getSubtaskUserWorkedSeconds({ ...subtask, user_sessions: sessions }, sess.user_id, nowMs) : 0;
    rows.push({
      key: a.work_for_key || sessKey || a.name,
      user_id: uid ?? null,
      name: a.name,
      role: a.role || null,
      total_seconds: secs,
      formatted: formatSecondsCompact(secs),
      is_running: Boolean(sess?.is_running),
      started_at: sess?.started_at || null,
      stopped_at: sess?.stopped_at || null,
    });
  }

  for (const [sKey, sess] of Object.entries(sessions)) {
    if (usedSessionKeys.has(sKey) || !sess) continue;
    const secs = getSubtaskUserWorkedSeconds({ ...subtask, user_sessions: sessions }, sess.user_id, nowMs);
    rows.push({
      key: sKey,
      user_id: sess.user_id,
      name: sess.user_name || "Member",
      role: null,
      total_seconds: secs,
      formatted: formatSecondsCompact(secs),
      is_running: Boolean(sess.is_running),
      started_at: sess.started_at || null,
      stopped_at: sess.stopped_at || null,
    });
  }

  return rows;
}
