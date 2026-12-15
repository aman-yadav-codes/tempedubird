import type { Pool } from "pg";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";
import { toCanonicalAdminPath } from "@/lib/auth/role-routes";
import { NON_STAFF_PORTAL_ROLE_CODES, NON_STAFF_ROLE_CODES_SQL } from "@/lib/auth/permissions";

const ACTIVITY_NON_STAFF_ROLE_CODES = [
  ...NON_STAFF_PORTAL_ROLE_CODES,
  "vendor",
  "supplier",
];
const ACTIVITY_NON_STAFF_ROLE_SET = new Set<string>(ACTIVITY_NON_STAFF_ROLE_CODES);
const ACTIVITY_NON_STAFF_ROLE_CODES_SQL = ACTIVITY_NON_STAFF_ROLE_CODES
  .map((code) => `'${code}'`)
  .join(", ");

export type ActivityGroupKey = "operations" | "manage_staff" | "sales" | "settings";

export interface TrackedSectionDefinition {
  key: string;
  group: ActivityGroupKey;
  groupLabel: string;
  label: string;
  route: string;
  aliases?: string[];
}

export const TRACKED_SECTIONS: TrackedSectionDefinition[] = [
  // Operations
  { key: "operations.tasks", group: "operations", groupLabel: "Operations", label: "Task Management", route: "/admin/operations/tasks" },
  { key: "operations.work_logs", group: "operations", groupLabel: "Operations", label: "Daily Work Logs", route: "/admin/operations/work-logs" },
  { key: "operations.project_types", group: "operations", groupLabel: "Operations", label: "Work Types", route: "/admin/operations/project-types" },
  { key: "operations.penalty_rules", group: "operations", groupLabel: "Operations", label: "Penalty Rules", route: "/admin/operations/penalty-rules" },

  // Manage Staff
  { key: "staff.all", group: "manage_staff", groupLabel: "Manage Staff", label: "All Staff", route: "/admin/staff" },
  { key: "staff.generate_documents", group: "manage_staff", groupLabel: "Manage Staff", label: "Generate Documents", route: "/admin/staff/generate-documents" },
  { key: "staff.documents", group: "manage_staff", groupLabel: "Manage Staff", label: "Documents", route: "/admin/staff/my-data" },
  { key: "staff.noticeboard", group: "manage_staff", groupLabel: "Manage Staff", label: "Noticeboard", route: "/admin/noticeboard" },
  { key: "staff.complaints", group: "manage_staff", groupLabel: "Manage Staff", label: "Queries & Complaints", route: "/admin/complaints", aliases: ["/admin/staff/queries"] },
  { key: "staff.performance", group: "manage_staff", groupLabel: "Manage Staff", label: "Staff Performance", route: "/admin/staff/performance" },
  { key: "staff.attendance", group: "manage_staff", groupLabel: "Manage Staff", label: "Attendance", route: "/admin/staff/attendance" },
  { key: "staff.jobs", group: "manage_staff", groupLabel: "Manage Staff", label: "Our Jobs", route: "/admin/staff/jobs" },

  // Sales
  { key: "sales.enquiries", group: "sales", groupLabel: "Sales", label: "Enquiry", route: "/admin/sales/enquiries" },
  { key: "sales.bookings", group: "sales", groupLabel: "Sales", label: "Bookings", route: "/admin/sales/bookings" },
  { key: "sales.orders", group: "sales", groupLabel: "Sales", label: "Orders", route: "/admin/sales/orders" },
  { key: "sales.subscribers", group: "sales", groupLabel: "Sales", label: "Subscribers", route: "/admin/sales/subscribers" },
  { key: "sales.pipeline", group: "sales", groupLabel: "Sales", label: "Pipeline", route: "/admin/sales/pipeline" },
  { key: "sales.leads", group: "sales", groupLabel: "Sales", label: "Leads", route: "/admin/sales/leads" },
  { key: "sales.proposals", group: "sales", groupLabel: "Sales", label: "Proposals", route: "/admin/sales/proposals" },
  { key: "sales.commissions", group: "sales", groupLabel: "Sales", label: "Commissions", route: "/admin/sales/commissions" },
  { key: "sales.generate_documents", group: "sales", groupLabel: "Sales", label: "Generate Documents", route: "/admin/sales/generate-documents" },

  // Settings
  { key: "settings.support", group: "settings", groupLabel: "Settings", label: "Support", route: "/admin/support" },
  { key: "settings.reviews", group: "settings", groupLabel: "Settings", label: "Reviews Moderation", route: "/admin/reviews" },
  { key: "settings.notifications", group: "settings", groupLabel: "Settings", label: "Notifications", route: "/admin/settings/notifications" },
  { key: "settings.logs", group: "settings", groupLabel: "Settings", label: "Logs", route: "/admin/settings/logs" },
  { key: "settings.packages", group: "settings", groupLabel: "Settings", label: "Packages", route: "/workspace/subscription", aliases: ["/admin/settings/packages"] },
];

const ROUTE_TO_SECTION_KEY = new Map<string, string>();
for (const item of TRACKED_SECTIONS) {
  ROUTE_TO_SECTION_KEY.set(item.route, item.key);
  for (const alias of item.aliases || []) {
    ROUTE_TO_SECTION_KEY.set(alias, item.key);
  }
}

export function resolveSectionKeyForRoute(pathnameOrUrl?: string | null): string | null {
  if (!pathnameOrUrl) return null;
  const clean = pathnameOrUrl.split("?")[0].split("#")[0];
  const canonical = toCanonicalAdminPath(clean);
  return ROUTE_TO_SECTION_KEY.get(clean) || ROUTE_TO_SECTION_KEY.get(canonical) || null;
}

let seenTablePromise: Promise<void> | null = null;

export async function ensureSectionSeenTable(db: Pool): Promise<void> {
  if (!seenTablePromise) {
    seenTablePromise = db
      .query(
        `CREATE TABLE IF NOT EXISTS user_section_seen_states (
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          section_key VARCHAR(120) NOT NULL,
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, section_key)
        )`
      )
      .then(() => undefined)
      .catch((err) => {
        seenTablePromise = null;
        throw err;
      });
  }
  await seenTablePromise;
}

export interface SectionScopeIds {
  isPlatformGlobal: boolean;
  institutionIds: number[];
  businessIds: number[];
  professionalIds: number[];
  userId: number;
}

export async function resolveUserActivityScope(
  db: Pool,
  user: {
    id: number;
    memberships?: Array<{ institution_id?: number | null; role_code?: string | null }>;
  },
  isPlatformAdmin: boolean,
  requestedInstitutionId?: number | null,
  req?: Request | null
): Promise<SectionScopeIds> {
  const [scope, bpRes, ppRes, instRes] = await Promise.all([
    resolveBusinessScopeContext(db, {
      req,
      user,
      explicitInstitutionId: requestedInstitutionId ?? undefined,
    }),
    db.query<{ id: number; institution_profile_id: number | null }>(
      `SELECT id, institution_profile_id FROM business_profiles WHERE user_id = $1`,
      [user.id]
    ).catch(() => ({ rows: [] })),
    db.query<{ id: number }>(
      `SELECT id FROM professional_profiles WHERE user_id = $1`,
      [user.id]
    ).catch(() => ({ rows: [] })),
    db.query<{ inst_id: number }>(
      `SELECT im.institution_id AS inst_id
       FROM institution_memberships im
       INNER JOIN roles r ON r.id = im.role_id
       WHERE im.user_id = $1
         AND COALESCE(im.is_active, TRUE) = TRUE
         AND COALESCE(im.is_deleted, FALSE) = FALSE
         AND LOWER(COALESCE(r.code, '')) NOT IN (${ACTIVITY_NON_STAFF_ROLE_CODES_SQL})
       UNION
       SELECT id AS inst_id FROM institution_profiles WHERE created_by = $1`,
      [user.id]
    ).catch(() => ({ rows: [] })),
  ]);

  const isScopedBusinessMode = Boolean(scope.isBusinessMode && scope.businessId);

  if (isPlatformAdmin && !isScopedBusinessMode) {
    return {
      isPlatformGlobal: true,
      institutionIds: [],
      businessIds: [],
      professionalIds: [],
      userId: user.id,
    };
  }

  const staffMembershipInstIds = (user.memberships || [])
    .filter((m) => {
      const code = String(m.role_code || "").toLowerCase().trim();
      return !code || !ACTIVITY_NON_STAFF_ROLE_SET.has(code);
    })
    .map((m) => Number(m.institution_id))
    .filter((n) => n > 0);

  let businessIds = Array.from(
    new Set([
      ...(isScopedBusinessMode && scope.businessId ? [scope.businessId] : []),
      ...bpRes.rows.map((r) => Number(r.id)).filter((n) => n > 0),
    ])
  );

  let institutionIds = Array.from(
    new Set([
      ...(isScopedBusinessMode
        ? [scope.institutionId, ...scope.scopeIds].filter((n): n is number => Boolean(n && n > 0))
        : []),
      ...bpRes.rows.map((r) => Number(r.institution_profile_id)).filter((n) => n > 0),
      ...instRes.rows.map((r) => Number(r.inst_id)).filter((n) => n > 0),
      ...staffMembershipInstIds,
    ])
  );

  if (requestedInstitutionId && Number.isInteger(requestedInstitutionId) && requestedInstitutionId > 0) {
    if (institutionIds.includes(requestedInstitutionId)) {
      institutionIds = [requestedInstitutionId];
      const matchingBps = bpRes.rows
        .filter((r) => Number(r.institution_profile_id) === requestedInstitutionId)
        .map((r) => Number(r.id))
        .filter((n) => n > 0);
      if (matchingBps.length > 0) businessIds = matchingBps;
    }
  }

  const professionalIds = Array.from(
    new Set(ppRes.rows.map((r) => Number(r.id)).filter((n) => n > 0))
  );

  return {
    isPlatformGlobal: false,
    institutionIds,
    businessIds,
    professionalIds,
    userId: user.id,
  };
}

type QueryOnlyDb = Pick<Pool, "query">;

function createConcurrencyLimiter(maxConcurrent: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  return async function runLimited<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= maxConcurrent) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    active++;
    try {
      return await fn();
    } finally {
      active--;
      const next = queue.shift();
      if (next) next();
    }
  };
}

const ACTIVITY_CACHE_TTL_MS = 20_000;
const activityCountsCache = new Map<string, { expiresAt: number; payload: ActivityCountsPayload }>();
const activityCountsInFlight = new Map<string, Promise<ActivityCountsPayload>>();

function getActivityCacheKey(scope: SectionScopeIds): string {
  return [
    scope.userId,
    scope.isPlatformGlobal ? "global" : "scoped",
    scope.institutionIds.join(","),
    scope.businessIds.join(","),
    scope.professionalIds.join(","),
  ].join(":");
}

function invalidateActivityCacheForUser(userId: number): void {
  const prefix = `${userId}:`;
  for (const key of activityCountsCache.keys()) {
    if (key.startsWith(prefix)) {
      activityCountsCache.delete(key);
    }
  }
}

export function invalidateUserActivityCountsCache(userId: number): void {
  invalidateActivityCacheForUser(userId);
}

async function safeCount(db: QueryOnlyDb, sql: string, params: unknown[]): Promise<number> {
  try {
    const res = await db.query<{ cnt: number }>(sql, params);
    return Number(res.rows[0]?.cnt || 0);
  } catch {
    return 0;
  }
}

export async function markSectionsSeen(
  db: Pool,
  userId: number,
  keys: string[]
): Promise<void> {
  await ensureSectionSeenTable(db);
  const validKeys = Array.from(
    new Set(keys.filter((k) => TRACKED_SECTIONS.some((s) => s.key === k)))
  );
  if (validKeys.length === 0) return;

  await db.query(
    `INSERT INTO user_section_seen_states (user_id, section_key, last_seen_at, updated_at)
     SELECT $1, unnest($2::text[]), NOW(), NOW()
     ON CONFLICT (user_id, section_key)
     DO UPDATE SET last_seen_at = NOW(), updated_at = NOW()`,
    [userId, validKeys]
  );
  invalidateActivityCacheForUser(userId);
}

export interface ActivityCountsPayload {
  countsByKey: Record<string, number>;
  countsByRoute: Record<string, number>;
  totalCountsByRoute: Record<string, number>;
  groupTotals: Record<ActivityGroupKey, number>;
  totalSectionUpdates: number;
  unreadNotifications: number;
  unreadChatCount: number;
  updates: Array<{
    key: string;
    group: ActivityGroupKey;
    groupLabel: string;
    label: string;
    route: string;
    count: number;
  }>;
}

export async function getUserActivityCounts(
  rawDb: Pool,
  scope: SectionScopeIds
): Promise<ActivityCountsPayload> {
  const cacheKey = getActivityCacheKey(scope);
  const cached = activityCountsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const inFlight = activityCountsInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const promise = computeUserActivityCounts(rawDb, scope)
    .then((payload) => {
      activityCountsCache.set(cacheKey, {
        expiresAt: Date.now() + ACTIVITY_CACHE_TTL_MS,
        payload,
      });
      return payload;
    })
    .finally(() => {
      activityCountsInFlight.delete(cacheKey);
    });

  activityCountsInFlight.set(cacheKey, promise);
  return promise;
}

async function computeUserActivityCounts(
  rawDb: Pool,
  scope: SectionScopeIds
): Promise<ActivityCountsPayload> {
  await ensureSectionSeenTable(rawDb);

  const runLimited = createConcurrencyLimiter(14);
  const db: QueryOnlyDb = {
    query: ((...args: unknown[]) =>
      runLimited(() => (rawDb.query as (...qArgs: unknown[]) => Promise<unknown>)(...args))) as Pool["query"],
  };

  const seenRes = await rawDb.query<{ section_key: string; last_seen_at: string }>(
    `SELECT section_key, last_seen_at FROM user_section_seen_states WHERE user_id = $1`,
    [scope.userId]
  );
  const seenMap = new Map<string, string>();
  for (const row of seenRes.rows) {
    seenMap.set(row.section_key, row.last_seen_at);
  }

  const defaultSince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const since = (key: string) => seenMap.get(key) || defaultSince;

  const g = scope.isPlatformGlobal;
  const instIds = scope.institutionIds;
  const bizIds = scope.businessIds;
  const profIds = scope.professionalIds;
  const uid = scope.userId;

  const instFilter = (col = "institution_id", paramIdx = 2) =>
    g ? "TRUE" : `${col} = ANY($${paramIdx}::int[])`;

  const bizArr = bizIds.length > 0 ? bizIds : [-1];
  const instArr = instIds.length > 0 ? instIds : [-1];

  const [
    opTasks,
    opWorkLogs,
    opTypes,
    opPipelines,
    opDocs,
    opPenalty,
    stAll,
    stDocs,
    stNotice,
    stComplaints,
    stPerf,
    stAttendance,
    stQueries,
    stJobs,
    saEnquiries,
    saBookings,
    saOrders,
    saSubscribers,
    saPipeline,
    saLeads,
    saProposals,
    saCommissions,
    saDocs,
    seSupport,
    seReviews,
    seNotifs,
    seLogs,
    sePackages,
    chatUnread,
    listingTotalsRow,
    sectionTotalsRow,
    masterTypeTotalsRows,
    categoryTotalsRows,
    platformCatalogRow,
  ] = await Promise.all([
    // Operations
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM operations_tasks
       WHERE COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("operations.tasks")] : [since("operations.tasks"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM system_activity_logs
       WHERE module = 'operation' AND created_at > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("operations.work_logs")] : [since("operations.work_logs"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM operations_project_types
       WHERE COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("operations.project_types")] : [since("operations.project_types"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM operations_project_pipelines
       WHERE COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("operations.project_pipelines")] : [since("operations.project_pipelines"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM institution_generated_documents
       WHERE COALESCE(is_deleted, FALSE) = FALSE
         AND COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("operations.generate_documents")] : [since("operations.generate_documents"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM penalty_rules
       WHERE COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("operations.penalty_rules")] : [since("operations.penalty_rules"), instIds]
    ),

    // Manage Staff
    safeCount(
      db,
      `SELECT COUNT(DISTINCT im.user_id)::int AS cnt FROM institution_memberships im
       INNER JOIN users u ON u.id = im.user_id
       INNER JOIN roles r ON r.id = im.role_id
       WHERE COALESCE(im.updated_at, im.created_at) > $1::timestamptz
         AND im.is_active = TRUE
         AND COALESCE(im.is_deleted, FALSE) = FALSE
         AND COALESCE(u.is_deleted, FALSE) = FALSE
         AND LOWER(COALESCE(r.code, '')) NOT IN (${ACTIVITY_NON_STAFF_ROLE_CODES_SQL})
         AND ${instFilter("im.institution_id", 2)}`,
      g ? [since("staff.all")] : [since("staff.all"), instIds]
    ),
    safeCount(
      db,
      g
        ? `SELECT COUNT(*)::int AS cnt FROM user_documents WHERE COALESCE(updated_at, created_at) > $1::timestamptz`
        : `SELECT COUNT(DISTINCT ud.id)::int AS cnt FROM user_documents ud
           JOIN institution_memberships im ON im.user_id = ud.user_id
           WHERE im.institution_id = ANY($2::int[])
             AND COALESCE(ud.updated_at, ud.created_at) > $1::timestamptz`,
      g ? [since("staff.documents")] : [since("staff.documents"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM institution_news
       WHERE COALESCE(is_deleted, FALSE) = FALSE
         AND COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("staff.noticeboard")] : [since("staff.noticeboard"), instIds]
    ),
    safeCount(
      db,
      g
        ? `SELECT (
             (SELECT COUNT(*)::int FROM institution_complaints WHERE COALESCE(updated_at, created_at) > $1::timestamptz) +
             (SELECT COUNT(*)::int FROM institution_complaint_messages WHERE created_at > $1::timestamptz)
           )::int AS cnt`
        : `SELECT (
             (SELECT COUNT(*)::int FROM institution_complaints WHERE institution_id = ANY($2::int[]) AND COALESCE(updated_at, created_at) > $1::timestamptz) +
             (SELECT COUNT(*)::int FROM institution_complaint_messages m JOIN institution_complaints ic ON ic.id = m.complaint_id WHERE ic.institution_id = ANY($2::int[]) AND m.created_at > $1::timestamptz)
           )::int AS cnt`,
      g ? [since("staff.complaints")] : [since("staff.complaints"), instIds]
    ),
    safeCount(
      db,
      `SELECT (
         (SELECT COUNT(*)::int FROM employee_performance_transactions WHERE created_at > $1::timestamptz AND ${instFilter("institution_id", 2)}) +
         (SELECT COUNT(*)::int FROM staff_performance_points_ledger WHERE created_at > $1::timestamptz AND ${instFilter("institution_id", 2)})
       )::int AS cnt`,
      g ? [since("staff.performance")] : [since("staff.performance"), instIds]
    ),
    safeCount(
      db,
      `SELECT (
         (SELECT COUNT(*)::int FROM staff_attendance WHERE COALESCE(updated_at, created_at) > $1::timestamptz AND ${instFilter("institution_id", 2)}) +
         (SELECT COUNT(*)::int FROM staff_leave_requests WHERE COALESCE(updated_at, created_at) > $1::timestamptz AND ${instFilter("institution_id", 2)})
       )::int AS cnt`,
      g ? [since("staff.attendance")] : [since("staff.attendance"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM support_tickets
       WHERE COALESCE(is_deleted, FALSE) = FALSE
         AND COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("staff.queries")] : [since("staff.queries"), instIds]
    ),
    safeCount(
      db,
      `SELECT (
         (SELECT COUNT(*)::int FROM staff_job_postings WHERE COALESCE(updated_at, created_at) > $1::timestamptz AND ${instFilter("institution_id", 2)}) +
         (SELECT COUNT(*)::int FROM staff_job_applications WHERE COALESCE(updated_at, created_at) > $1::timestamptz AND ${instFilter("institution_id", 2)})
       )::int AS cnt`,
      g ? [since("staff.jobs")] : [since("staff.jobs"), instIds]
    ),

    // Sales
    safeCount(
      db,
      g
        ? `SELECT (
             (SELECT COUNT(*)::int FROM platform_activities WHERE record_type = 'enquiry' AND COALESCE(updated_at, created_at) > $1::timestamptz) +
             (SELECT COUNT(*)::int FROM visitor_sessions WHERE COALESCE(last_seen_at, created_at) > $1::timestamptz)
           )::int AS cnt`
        : `SELECT (
             (SELECT COUNT(*)::int FROM platform_activities
              WHERE record_type = 'enquiry' AND COALESCE(updated_at, created_at) > $1::timestamptz
                AND (user_id = $2 OR business_id = ANY($3::int[]) OR professional_id = ANY($4::int[]))) +
             (SELECT COUNT(*)::int FROM visitor_sessions
              WHERE COALESCE(last_seen_at, created_at) > $1::timestamptz
                AND institution_id = ANY($5::int[]))
           )::int AS cnt`,
      g ? [since("sales.enquiries")] : [since("sales.enquiries"), uid, bizIds, profIds, instIds]
    ),
    safeCount(
      db,
      g
        ? `SELECT COUNT(*)::int AS cnt FROM platform_activities WHERE record_type = 'booking' AND COALESCE(updated_at, created_at) > $1::timestamptz`
        : `SELECT COUNT(*)::int AS cnt FROM platform_activities
           WHERE record_type = 'booking' AND COALESCE(updated_at, created_at) > $1::timestamptz
             AND (user_id = $2 OR business_id = ANY($3::int[]) OR professional_id = ANY($4::int[]))`,
      g ? [since("sales.bookings")] : [since("sales.bookings"), uid, bizIds, profIds]
    ),
    safeCount(
      db,
      g
        ? `SELECT COUNT(*)::int AS cnt FROM platform_activities WHERE record_type = 'order' AND COALESCE(updated_at, created_at) > $1::timestamptz`
        : `SELECT COUNT(*)::int AS cnt FROM platform_activities
           WHERE record_type = 'order' AND COALESCE(updated_at, created_at) > $1::timestamptz
             AND (seller_user_id = $2 OR user_id = $2 OR institution_id = ANY($3::int[]) OR business_id = ANY($4::int[]) OR professional_id = ANY($5::int[]))`,
      g ? [since("sales.orders")] : [since("sales.orders"), uid, instIds, bizIds, profIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM newsletter_subscribers
       WHERE COALESCE(updated_at, created_at) > $1::timestamptz`,
      [since("sales.subscribers")]
    ),
    safeCount(
      db,
      g
        ? `SELECT COUNT(*)::int AS cnt FROM sales_contacts
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND pipeline_stage IS NOT NULL
             AND COALESCE(updated_at, created_at) > $1::timestamptz`
        : `SELECT COUNT(*)::int AS cnt FROM sales_contacts
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND pipeline_stage IS NOT NULL
             AND (created_by = $2 OR assigned_to = $2)
             AND COALESCE(updated_at, created_at) > $1::timestamptz`,
      g ? [since("sales.pipeline")] : [since("sales.pipeline"), uid]
    ),
    safeCount(
      db,
      g
        ? `SELECT COUNT(*)::int AS cnt FROM sales_contacts
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND COALESCE(updated_at, created_at) > $1::timestamptz`
        : `SELECT COUNT(*)::int AS cnt FROM sales_contacts
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND (created_by = $2 OR assigned_to = $2)
             AND COALESCE(updated_at, created_at) > $1::timestamptz`,
      g ? [since("sales.leads")] : [since("sales.leads"), uid]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM sales_proposals
       WHERE COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("sales.proposals")] : [since("sales.proposals"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM sales_commissions
       WHERE COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("sales.commissions")] : [since("sales.commissions"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM generated_documents
       WHERE created_at > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("sales.generate_documents")] : [since("sales.generate_documents"), instIds]
    ),

    // Settings
    safeCount(
      db,
      g
        ? `SELECT (
             (SELECT COUNT(*)::int FROM support_tickets WHERE COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(updated_at, created_at) > $1::timestamptz) +
             (SELECT COUNT(*)::int FROM support_ticket_messages WHERE COALESCE(is_deleted, FALSE) = FALSE AND created_at > $1::timestamptz)
           )::int AS cnt`
        : `SELECT (
             (SELECT COUNT(*)::int FROM support_tickets WHERE COALESCE(is_deleted, FALSE) = FALSE AND institution_id = ANY($2::int[]) AND COALESCE(updated_at, created_at) > $1::timestamptz) +
             (SELECT COUNT(*)::int FROM support_ticket_messages m JOIN support_tickets st ON st.id = m.ticket_id WHERE COALESCE(m.is_deleted, FALSE) = FALSE AND st.institution_id = ANY($2::int[]) AND m.created_at > $1::timestamptz)
           )::int AS cnt`,
      g ? [since("settings.support")] : [since("settings.support"), instIds]
    ),
    safeCount(
      db,
      g
        ? `SELECT (
             (SELECT COUNT(*)::int FROM entity_reviews WHERE created_at > $1::timestamptz) +
             (SELECT COUNT(*)::int FROM platform_reviews WHERE COALESCE(updated_at, created_at) > $1::timestamptz)
           )::int AS cnt`
        : `SELECT (
             (SELECT COUNT(*)::int FROM entity_reviews WHERE institution_id = ANY($2::int[]) AND created_at > $1::timestamptz) +
             (SELECT COUNT(*)::int FROM platform_reviews WHERE (business_id = ANY($3::int[]) OR professional_id = ANY($4::int[])) AND COALESCE(updated_at, created_at) > $1::timestamptz)
           )::int AS cnt`,
      g ? [since("settings.reviews")] : [since("settings.reviews"), instIds, bizIds, profIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM notification_recipients
       WHERE user_id = $1 AND is_read = FALSE`,
      [uid]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM system_activity_logs
       WHERE created_at > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("settings.logs")] : [since("settings.logs"), instIds]
    ),
    safeCount(
      db,
      `SELECT COUNT(*)::int AS cnt FROM institution_subscriptions
       WHERE COALESCE(updated_at, created_at) > $1::timestamptz
         AND ${instFilter("institution_id", 2)}`,
      g ? [since("settings.packages")] : [since("settings.packages"), instIds]
    ),

    // Work Chat unread messages
    safeCount(
      db,
      g
        ? `SELECT COUNT(*)::int AS cnt
           FROM work_chat_messages wcm
           LEFT JOIN work_chat_reads wcr ON wcr.task_id = wcm.task_id AND wcr.user_id = $1
           WHERE wcm.sender_id <> $1
             AND wcm.id > COALESCE(wcr.last_read_message_id, 0)`
        : `SELECT COUNT(*)::int AS cnt
           FROM work_chat_messages wcm
           LEFT JOIN work_chat_reads wcr ON wcr.task_id = wcm.task_id AND wcr.user_id = $1
           WHERE wcm.institution_id = ANY($2::int[])
             AND wcm.sender_id <> $1
             AND wcm.id > COALESCE(wcr.last_read_message_id, 0)`,
      g ? [uid] : [uid, instIds]
    ),

    // Total counts for all 13 listing verticals (Platform Global vs Scoped Business)
    (async (): Promise<Record<string, number>> => {
      try {
        const res = await db.query<Record<string, number>>(
          g
            ? `SELECT
                (SELECT COUNT(*)::int FROM business_profiles) AS business,
                (SELECT COUNT(*)::int FROM professional_profiles) AS professional,
                (COALESCE((SELECT COUNT(*)::int FROM institution_courses), 0) + COALESCE((SELECT COUNT(*)::int FROM business_courses), 0)) AS course,
                (SELECT COUNT(*)::int FROM staff_job_postings) AS job,
                (COALESCE((SELECT COUNT(*)::int FROM products), 0) + COALESCE((SELECT COUNT(*)::int FROM business_products), 0)) AS products,
                (COALESCE((SELECT COUNT(*)::int FROM services), 0) + COALESCE((SELECT COUNT(*)::int FROM business_services), 0)) AS services,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('hotels', 'rooms', 'room') AND COALESCE(is_deleted, FALSE) = FALSE) AS room,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('vehicles', 'vehicle') AND COALESCE(is_deleted, FALSE) = FALSE) AS vehicle,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('restaurants', 'dishes', 'dish') AND COALESCE(is_deleted, FALSE) = FALSE) AS dish,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('events', 'event') AND COALESCE(is_deleted, FALSE) = FALSE) AS event,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('properties', 'property') AND COALESCE(is_deleted, FALSE) = FALSE) AS property,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('places', 'place') AND COALESCE(is_deleted, FALSE) = FALSE) AS places,
                (
                  COALESCE((SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('finance', 'financial') AND COALESCE(is_deleted, FALSE) = FALSE), 0) +
                  COALESCE((SELECT COUNT(*)::int FROM services s LEFT JOIN categories c ON c.id = s.category_id WHERE LOWER(COALESCE(c.category_type, '')) = 'finance' OR LOWER(COALESCE(s.category, '')) LIKE '%financ%' OR LOWER(COALESCE(s.title, '')) LIKE '%financ%'), 0)
                ) AS finance`
            : `SELECT
                (SELECT COUNT(*)::int FROM business_profiles WHERE (id = ANY($1::int[]) OR institution_profile_id = ANY($2::int[]) OR user_id = $3)) AS business,
                (SELECT COUNT(*)::int FROM professional_profiles WHERE (business_profile_id = ANY($1::int[]) OR institution_profile_id = ANY($2::int[]) OR user_id = $3)) AS professional,
                (COALESCE((SELECT COUNT(*)::int FROM institution_courses WHERE business_profile_id = ANY($1::int[]) OR institution_id = ANY($2::int[])), 0) + COALESCE((SELECT COUNT(*)::int FROM business_courses WHERE institution_id = ANY($2::int[])), 0)) AS course,
                (SELECT COUNT(*)::int FROM staff_job_postings WHERE business_profile_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3) AS job,
                (COALESCE((SELECT COUNT(*)::int FROM products WHERE business_profile_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3), 0) + COALESCE((SELECT COUNT(*)::int FROM business_products WHERE business_profile_id = ANY($1::int[]) OR business_id = ANY($1::int[])), 0)) AS products,
                (COALESCE((SELECT COUNT(*)::int FROM services WHERE business_profile_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3), 0) + COALESCE((SELECT COUNT(*)::int FROM business_services WHERE business_id = ANY($1::int[])), 0)) AS services,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('hotels', 'rooms', 'room') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) AS room,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('vehicles', 'vehicle') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) AS vehicle,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('restaurants', 'dishes', 'dish') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) AS dish,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('events', 'event') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) AS event,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('properties', 'property') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) AS property,
                (SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('places', 'place') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)) AS places,
                (
                  COALESCE((SELECT COUNT(*)::int FROM business_records WHERE vertical_code IN ('finance', 'financial') AND COALESCE(is_deleted, FALSE) = FALSE AND (business_id = ANY($1::int[]) OR institution_id = ANY($2::int[]) OR created_by = $3)), 0) +
                  COALESCE((SELECT COUNT(*)::int FROM services s LEFT JOIN categories c ON c.id = s.category_id WHERE (s.business_profile_id = ANY($1::int[]) OR s.institution_id = ANY($2::int[]) OR s.created_by = $3) AND (LOWER(COALESCE(c.category_type, '')) = 'finance' OR LOWER(COALESCE(s.category, '')) LIKE '%financ%' OR LOWER(COALESCE(s.title, '')) LIKE '%financ%')), 0)
                ) AS finance`,
          g ? [] : [bizArr, instArr, uid]
        );
        return res.rows[0] || {};
      } catch {
        return {};
      }
    })(),

    // Total counts for Operations, Staff, Sales, Admin & Settings sections
    (async (): Promise<Record<string, number>> => {
      try {
        const res = await db.query<Record<string, number>>(
          g
            ? `SELECT
                (SELECT COUNT(*)::int FROM operations_tasks) AS op_tasks,
                (SELECT COUNT(*)::int FROM operations_project_types) AS op_types,
                (SELECT COUNT(*)::int FROM penalty_rules) AS op_penalty,
                (SELECT COUNT(DISTINCT im.user_id)::int FROM institution_memberships im INNER JOIN users u ON u.id = im.user_id INNER JOIN roles r ON r.id = im.role_id WHERE im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE AND COALESCE(u.is_deleted, FALSE) = FALSE AND LOWER(COALESCE(r.code, '')) NOT IN (${NON_STAFF_ROLE_CODES_SQL})) AS staff_all,
                (SELECT COUNT(*)::int FROM institution_news WHERE COALESCE(is_deleted, FALSE) = FALSE) AS noticeboard,
                (SELECT COUNT(*)::int FROM institution_complaints) AS complaints,
                (SELECT COUNT(*)::int FROM platform_activities WHERE record_type = 'enquiry') AS enquiries,
                (SELECT COUNT(*)::int FROM platform_activities WHERE record_type = 'booking') AS bookings,
                (SELECT COUNT(*)::int FROM platform_activities WHERE record_type = 'order') AS orders,
                (SELECT COUNT(*)::int FROM newsletter_subscribers) AS subscribers,
                (SELECT COUNT(*)::int FROM user_favorites WHERE user_id = $1) AS favorites,
                (SELECT COUNT(*)::int FROM sales_contacts WHERE COALESCE(is_deleted, FALSE) = FALSE AND pipeline_stage IS NOT NULL) AS pipeline,
                (SELECT COUNT(*)::int FROM sales_contacts WHERE COALESCE(is_deleted, FALSE) = FALSE) AS leads,
                (SELECT COUNT(*)::int FROM sales_proposals) AS proposals,
                (SELECT COUNT(*)::int FROM sales_commissions) AS commissions,
                (SELECT COUNT(*)::int FROM patients) AS patients,
                (COALESCE((SELECT COUNT(*)::int FROM students), 0) + COALESCE((SELECT COUNT(*)::int FROM sales_students), 0)) AS students,
                (SELECT COUNT(*)::int FROM clients) AS clients,
                (SELECT COUNT(*)::int FROM vendors) AS vendors,
                (SELECT COUNT(*)::int FROM inventory_items) AS inventory,
                (SELECT COUNT(*)::int FROM internal_team_members) AS team,
                (COALESCE((SELECT COUNT(*)::int FROM finance_income_entries), 0) + COALESCE((SELECT COUNT(*)::int FROM finance_expense_entries), 0)) AS transactions,
                (SELECT COUNT(*)::int FROM finance_invoices) AS invoices,
                (SELECT COUNT(*)::int FROM support_tickets WHERE COALESCE(is_deleted, FALSE) = FALSE) AS support,
                (COALESCE((SELECT COUNT(*)::int FROM entity_reviews), 0) + COALESCE((SELECT COUNT(*)::int FROM platform_reviews), 0)) AS reviews,
                (SELECT COUNT(*)::int FROM notification_recipients WHERE user_id = $1) AS notifications`
            : `SELECT
                (SELECT COUNT(*)::int FROM operations_tasks WHERE institution_id = ANY($2::int[])) AS op_tasks,
                (SELECT COUNT(*)::int FROM operations_project_types WHERE institution_id = ANY($2::int[])) AS op_types,
                (SELECT COUNT(*)::int FROM penalty_rules WHERE institution_id = ANY($2::int[])) AS op_penalty,
                (SELECT COUNT(DISTINCT im.user_id)::int FROM institution_memberships im INNER JOIN users u ON u.id = im.user_id INNER JOIN roles r ON r.id = im.role_id WHERE im.institution_id = ANY($2::int[]) AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE AND COALESCE(u.is_deleted, FALSE) = FALSE AND LOWER(COALESCE(r.code, '')) NOT IN (${ACTIVITY_NON_STAFF_ROLE_CODES_SQL})) AS staff_all,
                (SELECT COUNT(*)::int FROM institution_news WHERE institution_id = ANY($2::int[]) AND COALESCE(is_deleted, FALSE) = FALSE) AS noticeboard,
                (SELECT COUNT(*)::int FROM institution_complaints WHERE institution_id = ANY($2::int[])) AS complaints,
                (SELECT COUNT(*)::int FROM platform_activities WHERE record_type = 'enquiry' AND (user_id = $1 OR business_id = ANY($3::int[]) OR professional_id = ANY($4::int[]))) AS enquiries,
                (SELECT COUNT(*)::int FROM platform_activities WHERE record_type = 'booking' AND (user_id = $1 OR business_id = ANY($3::int[]) OR professional_id = ANY($4::int[]))) AS bookings,
                (SELECT COUNT(*)::int FROM platform_activities WHERE record_type = 'order' AND (seller_user_id = $1 OR user_id = $1 OR institution_id = ANY($2::int[]) OR business_id = ANY($3::int[]) OR professional_id = ANY($4::int[]))) AS orders,
                0 AS subscribers,
                (SELECT COUNT(*)::int FROM user_favorites WHERE user_id = $1) AS favorites,
                (SELECT COUNT(*)::int FROM sales_contacts WHERE COALESCE(is_deleted, FALSE) = FALSE AND pipeline_stage IS NOT NULL AND (created_by = $1 OR assigned_to = $1)) AS pipeline,
                (SELECT COUNT(*)::int FROM sales_contacts WHERE COALESCE(is_deleted, FALSE) = FALSE AND (created_by = $1 OR assigned_to = $1)) AS leads,
                (SELECT COUNT(*)::int FROM sales_proposals WHERE institution_id = ANY($2::int[])) AS proposals,
                (SELECT COUNT(*)::int FROM sales_commissions WHERE institution_id = ANY($2::int[])) AS commissions,
                (SELECT COUNT(*)::int FROM patients p JOIN business_records br ON br.id = p.record_id WHERE COALESCE(br.is_deleted, FALSE) = FALSE AND (br.business_id = ANY($3::int[]) OR br.institution_id = ANY($2::int[]) OR br.created_by = $1)) AS patients,
                (
                  COALESCE((SELECT COUNT(*)::int FROM students s JOIN business_records br ON br.id = s.record_id WHERE COALESCE(br.is_deleted, FALSE) = FALSE AND (br.business_id = ANY($3::int[]) OR br.institution_id = ANY($2::int[]) OR br.created_by = $1)), 0) +
                  COALESCE((SELECT COUNT(*)::int FROM sales_students WHERE institution_id = ANY($2::int[]) OR business_profile_id = ANY($3::int[]) OR created_by = $1), 0)
                ) AS students,
                (SELECT COUNT(*)::int FROM clients WHERE institution_id = ANY($2::int[])) AS clients,
                (SELECT COUNT(*)::int FROM vendors WHERE institution_id = ANY($2::int[])) AS vendors,
                (SELECT COUNT(*)::int FROM inventory_items WHERE institution_id = ANY($2::int[])) AS inventory,
                (SELECT COUNT(*)::int FROM internal_team_members WHERE institution_id = ANY($2::int[])) AS team,
                (
                  COALESCE((SELECT COUNT(*)::int FROM finance_income_entries WHERE institution_id = ANY($2::int[])), 0) +
                  COALESCE((SELECT COUNT(*)::int FROM finance_expense_entries WHERE institution_id = ANY($2::int[])), 0)
                ) AS transactions,
                (SELECT COUNT(*)::int FROM finance_invoices WHERE institution_id = ANY($2::int[])) AS invoices,
                (SELECT COUNT(*)::int FROM support_tickets WHERE institution_id = ANY($2::int[]) AND COALESCE(is_deleted, FALSE) = FALSE) AS support,
                (
                  COALESCE((SELECT COUNT(*)::int FROM entity_reviews WHERE institution_id = ANY($2::int[])), 0) +
                  COALESCE((SELECT COUNT(*)::int FROM platform_reviews WHERE business_id = ANY($3::int[]) OR professional_id = ANY($4::int[])), 0)
                ) AS reviews,
                (SELECT COUNT(*)::int FROM notification_recipients WHERE user_id = $1) AS notifications`,
          g ? [uid] : [uid, instArr, bizArr, profIds.length > 0 ? profIds : [-1]]
        );
        return res.rows[0] || {};
      } catch {
        return {};
      }
    })(),

    // Platform Admin: master_records counts grouped by vertical & master_type code
    g
      ? db
          .query<{ vertical_code: string; type_code: string; cnt: number }>(
            `SELECT LOWER(v.code) AS vertical_code, LOWER(mt.code) AS type_code,
                    COUNT(mr.id) FILTER (WHERE mr.status <> 'archived')::int AS cnt
             FROM master_verticals v
             JOIN master_types mt ON mt.vertical_id = v.id
             LEFT JOIN master_records mr ON mr.master_type_id = mt.id
             WHERE v.is_active = TRUE AND mt.is_active = TRUE
             GROUP BY LOWER(v.code), LOWER(mt.code)`
          )
          .then((r) => r.rows)
          .catch(() => [])
      : Promise.resolve([]),

    // Platform Admin: category counts grouped by category_type
    g
      ? db
          .query<{ category_type: string; cnt: number }>(
            `SELECT LOWER(COALESCE(category_type, '')) AS category_type, COUNT(*)::int AS cnt
             FROM categories
             GROUP BY LOWER(COALESCE(category_type, ''))`
          )
          .then((r) => r.rows)
          .catch(() => [])
      : Promise.resolve([]),

    // Platform Admin: catalog & users totals
    g
      ? (async (): Promise<Record<string, number>> => {
          try {
            const res = await db.query<Record<string, number>>(
              `SELECT
                (SELECT COUNT(*)::int FROM users WHERE COALESCE(is_deleted, FALSE) = FALSE) AS all_users,
                (SELECT COUNT(*)::int FROM affiliates) AS affiliates,
                (SELECT COUNT(*)::int FROM blog_posts) AS blog_posts,
                (SELECT COUNT(*)::int FROM master_products) AS master_products,
                (SELECT COUNT(*)::int FROM master_services) AS master_services,
                (SELECT COUNT(*)::int FROM master_courses) AS master_courses,
                (SELECT COUNT(*)::int FROM master_jobs) AS master_jobs,
                (SELECT COUNT(*)::int FROM master_books) AS master_books,
                (SELECT COUNT(*)::int FROM book_academic_mappings) AS book_mappings,
                (SELECT COUNT(*)::int FROM institution_libraries) AS libraries,
                (SELECT COUNT(*)::int FROM institution_profiles WHERE COALESCE(is_deleted, FALSE) = FALSE) AS institutions`
            );
            return res.rows[0] || {};
          } catch {
            return {};
          }
        })()
      : Promise.resolve({} as Record<string, number>),
  ]);

  const countsByKey: Record<string, number> = {
    "operations.tasks": opTasks,
    "operations.work_logs": opWorkLogs,
    "operations.project_types": opTypes,
    "operations.project_pipelines": opPipelines,
    "operations.generate_documents": opDocs,
    "operations.penalty_rules": opPenalty,
    "staff.all": stAll,
    "staff.documents": stDocs,
    "staff.noticeboard": stNotice,
    "staff.complaints": stComplaints + stQueries,
    "staff.performance": stPerf,
    "staff.attendance": stAttendance,
    "staff.jobs": stJobs,
    "sales.enquiries": saEnquiries,
    "sales.bookings": saBookings,
    "sales.orders": saOrders,
    "sales.subscribers": saSubscribers,
    "sales.pipeline": saPipeline,
    "sales.leads": saLeads,
    "sales.proposals": saProposals,
    "sales.commissions": saCommissions,
    "sales.generate_documents": saDocs,
    "settings.support": seSupport,
    "settings.reviews": seReviews,
    "settings.notifications": seNotifs,
    "settings.logs": seLogs,
    "settings.packages": sePackages,
  };

  const countsByRoute: Record<string, number> = {};
  const groupTotals: Record<ActivityGroupKey, number> = {
    operations: 0,
    manage_staff: 0,
    sales: 0,
    settings: 0,
  };
  const updates: ActivityCountsPayload["updates"] = [];

  for (const def of TRACKED_SECTIONS) {
    const count = countsByKey[def.key] || 0;
    countsByRoute[def.route] = count;
    for (const alias of def.aliases || []) {
      countsByRoute[alias] = count;
    }
    groupTotals[def.group] += count;
    if (count > 0) {
      updates.push({
        key: def.key,
        group: def.group,
        groupLabel: def.groupLabel,
        label: def.label,
        route: def.route,
        count,
      });
    }
  }

  const totalSectionUpdates =
    groupTotals.operations + groupTotals.manage_staff + groupTotals.sales + groupTotals.settings;

  const totalCountsByRoute: Record<string, number> = {
    // 13 Listing Verticals (/admin/profiles?tab=...)
    "/admin/profiles?tab=business": Number(listingTotalsRow.business || 0),
    "/admin/profiles?tab=professional": Number(listingTotalsRow.professional || 0),
    "/admin/profiles?tab=course": Number(listingTotalsRow.course || 0),
    "/admin/profiles?tab=job": Number(listingTotalsRow.job || 0),
    "/admin/profiles?tab=products": Number(listingTotalsRow.products || 0),
    "/admin/profiles?tab=services": Number(listingTotalsRow.services || 0),
    "/admin/profiles?tab=room": Number(listingTotalsRow.room || 0),
    "/admin/profiles?tab=vehicle": Number(listingTotalsRow.vehicle || 0),
    "/admin/profiles?tab=dish": Number(listingTotalsRow.dish || 0),
    "/admin/profiles?tab=event": Number(listingTotalsRow.event || 0),
    "/admin/profiles?tab=property": Number(listingTotalsRow.property || 0),
    "/admin/profiles?tab=places": Number(listingTotalsRow.places || 0),
    "/admin/profiles?tab=finance": Number(listingTotalsRow.finance || 0),

    // Admin section routes (scoped in Business Mode, global in Platform Mode)
    "/admin/marketing/products": Number(listingTotalsRow.products || 0),
    "/admin/marketing/services": Number(listingTotalsRow.services || 0),
    "/admin/marketing/courses": Number(listingTotalsRow.course || 0),
    "/admin/marketing/vehicles": Number(listingTotalsRow.vehicle || 0),
    "/admin/marketing/properties": Number(listingTotalsRow.property || 0),
    "/admin/marketing/events": Number(listingTotalsRow.event || 0),
    "/admin/marketing/dishes": Number(listingTotalsRow.dish || 0),
    "/admin/marketing/rooms": Number(listingTotalsRow.room || 0),
    "/admin/marketing/places": Number(listingTotalsRow.places || 0),
    "/admin/staff/jobs": Number(listingTotalsRow.job || 0),
    "/admin/marketing/services?type=finance": Number(listingTotalsRow.finance || 0),

    // Operations / Staff / Sales / Admin Extra / Finance / Settings totals
    "/admin/operations/work": Number(sectionTotalsRow.op_tasks || 0),
    "/admin/operations/tasks": Number(sectionTotalsRow.op_tasks || 0),
    "/admin/operations/project-types": Number(sectionTotalsRow.op_types || 0),
    "/admin/operations/penalty-rules": Number(sectionTotalsRow.op_penalty || 0),
    "/admin/staff": Number(sectionTotalsRow.staff_all || 0),
    "/admin/noticeboard": Number(sectionTotalsRow.noticeboard || 0),
    "/admin/complaints": Number(sectionTotalsRow.complaints || 0),
    "/admin/sales/enquiries": Number(sectionTotalsRow.enquiries || 0),
    "/admin/sales/bookings": Number(sectionTotalsRow.bookings || 0),
    "/admin/sales/orders": Number(sectionTotalsRow.orders || 0),
    "/admin/sales/subscribers": Number(sectionTotalsRow.subscribers || 0),
    "/admin/favorites": Number(sectionTotalsRow.favorites || 0),
    "/admin/sales/pipeline": Number(sectionTotalsRow.pipeline || 0),
    "/admin/sales/leads": Number(sectionTotalsRow.leads || 0),
    "/admin/sales/proposals": Number(sectionTotalsRow.proposals || 0),
    "/admin/sales/commissions": Number(sectionTotalsRow.commissions || 0),
    "/admin/sales/patients": Number(sectionTotalsRow.patients || 0),
    "/admin/sales/students": Number(sectionTotalsRow.students || 0),
    "/admin/sales/clients": Number(sectionTotalsRow.clients || 0),
    "/admin/vendors": Number(sectionTotalsRow.vendors || 0),
    "/admin/inventory": Number(sectionTotalsRow.inventory || 0),
    "/admin/team": Number(sectionTotalsRow.team || 0),
    "/admin/finance/transactions": Number(sectionTotalsRow.transactions || 0),
    "/admin/finance/invoice": Number(sectionTotalsRow.invoices || 0),
    "/admin/support": Number(sectionTotalsRow.support || 0),
    "/admin/reviews": Number(sectionTotalsRow.reviews || 0),
    "/admin/settings/notifications": Number(sectionTotalsRow.notifications || 0),
  };

  if (g) {
    // Master vertical types (including all Restaurant & Dish tabs: Cuisines, Dietary Types, Dishes, etc.)
    const verticalSums: Record<string, number> = {};
    for (const row of masterTypeTotalsRows) {
      const cnt = Number(row.cnt || 0);
      verticalSums[row.vertical_code] = (verticalSums[row.vertical_code] || 0) + cnt;
      totalCountsByRoute[`/platformadmin/master-data/${row.vertical_code}?type=${row.type_code}`] = cnt;
    }
    for (const [vcode, sum] of Object.entries(verticalSums)) {
      totalCountsByRoute[`/platformadmin/master-data/${vcode}`] = sum;
    }

    // Categories by category_type
    for (const row of categoryTotalsRows) {
      if (row.category_type) {
        totalCountsByRoute[`/platformadmin/categories?type=${row.category_type}`] = Number(row.cnt || 0);
      }
    }

    // Platform catalog & users totals
    totalCountsByRoute["/admin/users"] = Number(platformCatalogRow.all_users || 0);
    totalCountsByRoute["/admin/users/affiliates"] = Number(platformCatalogRow.affiliates || 0);
    totalCountsByRoute["/platformadmin/content/blog"] = Number(platformCatalogRow.blog_posts || 0);
    totalCountsByRoute["/admin/content/blog"] = Number(platformCatalogRow.blog_posts || 0);
    totalCountsByRoute["/platformadmin/catalog/products"] = Number(platformCatalogRow.master_products || 0);
    totalCountsByRoute["/platformadmin/catalog/services"] = Number(platformCatalogRow.master_services || 0);
    totalCountsByRoute["/platformadmin/catalog/courses"] = Number(platformCatalogRow.master_courses || 0);
    totalCountsByRoute["/platformadmin/catalog/jobs"] = Number(platformCatalogRow.master_jobs || 0);
    totalCountsByRoute["/platformadmin/catalog/dishes"] = Number(listingTotalsRow.dish || 0);
    totalCountsByRoute["/platformadmin/catalog/rooms"] = Number(listingTotalsRow.room || 0);
    totalCountsByRoute["/platformadmin/catalog/vehicles"] = Number(listingTotalsRow.vehicle || 0);
    totalCountsByRoute["/platformadmin/catalog/events"] = Number(listingTotalsRow.event || 0);
    totalCountsByRoute["/platformadmin/catalog/properties"] = Number(listingTotalsRow.property || 0);
    totalCountsByRoute["/platformadmin/catalog/places"] = Number(listingTotalsRow.places || 0);
    totalCountsByRoute["/platformadmin/professionals"] = Number(listingTotalsRow.professional || 0);
    totalCountsByRoute["/platformadmin/institutions/list"] = Number(platformCatalogRow.institutions || 0);
    totalCountsByRoute["/admin/institutions/list"] = Number(platformCatalogRow.institutions || 0);
    totalCountsByRoute["/admin/institutions/libraries"] = Number(platformCatalogRow.libraries || 0);
    totalCountsByRoute["/platformadmin/education-master?section=books-catalog"] = Number(platformCatalogRow.master_books || 0);
    totalCountsByRoute["/platformadmin/education-master?section=book-mappings"] = Number(platformCatalogRow.book_mappings || 0);
  }

  return {
    countsByKey,
    countsByRoute,
    totalCountsByRoute,
    groupTotals,
    totalSectionUpdates,
    unreadNotifications: seNotifs,
    unreadChatCount: chatUnread,
    updates,
  };
}
