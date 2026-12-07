import { Pool } from "pg";

import type {
    CreateVisitorSessionData,
    TrackerSettings,
    TrackVisitorActivityData,
} from "@/lib/types/tracker";

let schemaReady = false;

async function ensureTrackerSchema(db: Pool) {
    if (schemaReady) return;

    await db.query(`
        ALTER TABLE app_settings
        ADD COLUMN IF NOT EXISTS tracker_update_interval_minutes INT NOT NULL DEFAULT 60
    `);

    await db.query(`
        ALTER TABLE visitor_activities
        ADD COLUMN IF NOT EXISTS trigger_type VARCHAR(50)
    `);

    await db.query(`
        ALTER TABLE visitor_sessions
        ADD COLUMN IF NOT EXISTS follow_up TEXT
    `);

    await db.query(`
        ALTER TABLE visitor_sessions
        ADD COLUMN IF NOT EXISTS lead_status VARCHAR(30) NOT NULL DEFAULT 'new'
    `);

    await db.query(`
        ALTER TABLE visitor_sessions
        ADD COLUMN IF NOT EXISTS institution_id INTEGER REFERENCES institution_profiles(id) ON DELETE SET NULL
    `);

    await db.query(`
        ALTER TABLE visitor_sessions
        ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
    `);

    await db.query(`
        ALTER TABLE visitor_sessions
        ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb
    `);

    await db.query(`
        ALTER TABLE visitor_sessions
        ADD COLUMN IF NOT EXISTS source_type VARCHAR(50) DEFAULT 'edubird'
    `);

    await db.query(`
        ALTER TABLE visitor_sessions
        ADD COLUMN IF NOT EXISTS business_id INTEGER NULL
    `);

    schemaReady = true;
}

export async function getTrackerSettings(db: Pool): Promise<TrackerSettings> {
    await ensureTrackerSchema(db);

    const res = await db.query(
        `INSERT INTO app_settings (id)
         VALUES (1)
         ON CONFLICT (id) DO NOTHING
         RETURNING tracking_enabled, tracker_update_interval_minutes`
    );

    if (res.rows[0]) return res.rows[0];

    const existing = await db.query(
        `SELECT tracking_enabled, tracker_update_interval_minutes
         FROM app_settings
         WHERE id = 1`
    );
    return existing.rows[0] ?? { tracking_enabled: true, tracker_update_interval_minutes: 60 };
}

export async function updateTrackerSettings(
    db: Pool,
    input: TrackerSettings
): Promise<TrackerSettings> {
    await ensureTrackerSchema(db);

    const res = await db.query(
        `INSERT INTO app_settings (id, tracking_enabled, tracker_update_interval_minutes)
         VALUES (1, $1, $2)
         ON CONFLICT (id) DO UPDATE
         SET tracking_enabled = EXCLUDED.tracking_enabled,
             tracker_update_interval_minutes = EXCLUDED.tracker_update_interval_minutes,
             updated_at = NOW()
         RETURNING tracking_enabled, tracker_update_interval_minutes`,
        [input.tracking_enabled, input.tracker_update_interval_minutes]
    );
    return res.rows[0];
}

export async function isTrackingEnabled(db: Pool) {
    const settings = await getTrackerSettings(db);
    return settings.tracking_enabled;
}

export async function createVisitorSession(db: Pool, data: CreateVisitorSessionData) {
    await ensureTrackerSchema(db);

    if (!(await isTrackingEnabled(db))) return null;

    const token = crypto.randomUUID();
    const res = await db.query(
        `INSERT INTO visitor_sessions (
            tracking_token, full_name, email, phone, first_page_url, current_page_url,
            utm_source, utm_medium, utm_campaign, utm_term, utm_content,
            business_id, institution_id, metadata
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
        RETURNING tracking_token`,
        [
            token,
            data.fullName,
            data.email ?? null,
            data.phone ?? null,
            data.firstPageUrl ?? null,
            data.currentPageUrl ?? data.firstPageUrl ?? null,
            data.utmSource ?? null,
            data.utmMedium ?? null,
            data.utmCampaign ?? null,
            data.utmTerm ?? null,
            data.utmContent ?? null,
            data.businessId ?? null,
            data.institutionId ?? null,
            JSON.stringify(data.metadata ?? (data.businessId ? { business_id: data.businessId } : {})),
        ]
    );

    await trackVisitorActivity(db, {
        trackingToken: token,
        pageUrl: data.currentPageUrl || data.firstPageUrl || "/",
        pageTitle: null,
        triggerType: "enquiry",
    });

    return res.rows[0];
}

export async function trackVisitorActivity(db: Pool, data: TrackVisitorActivityData) {
    await ensureTrackerSchema(db);

    if (!(await isTrackingEnabled(db))) return null;

    const session = await db.query(
        `UPDATE visitor_sessions
         SET current_page_url = $1,
             last_seen_at = NOW()
         WHERE tracking_token = $2
         RETURNING tracking_token`,
        [data.pageUrl, data.trackingToken]
    );

    if (!session.rows.length) return null;
    if (data.updateOnly) return { tracked: true };

    await db.query(
        `INSERT INTO visitor_activities (tracking_token, page_url, page_title, trigger_type)
         VALUES ($1,$2,$3,$4)`,
        [data.trackingToken, data.pageUrl, data.pageTitle ?? null, data.triggerType]
    );

    return { tracked: true };
}

export async function listVisitorSessions(
    db: Pool,
    opts: {
        search?: string;
        leadStatus?: string;
        limit?: number;
        offset?: number;
        scopeIds?: number[];
        userId?: number | null;
    }
) {
    await ensureTrackerSchema(db);

    const search = opts.search?.trim() || "";
    const limit = opts.limit ?? 20;
    const offset = opts.offset ?? 0;
    const params: unknown[] = [];
    const where: string[] = [];

    const scopeIds = Array.isArray(opts.scopeIds)
        ? opts.scopeIds.filter((n) => Number.isInteger(n) && n > 0)
        : [];
    if (scopeIds.length > 0 || (opts.userId && opts.userId > 0)) {
        params.push(scopeIds);
        const sIdx = params.length;
        params.push(scopeIds.map(String));
        const ssIdx = params.length;
        params.push(opts.userId || -1);
        const uIdx = params.length;
        where.push(`(
            (cardinality($${sIdx}::int[]) > 0 AND vs.institution_id = ANY($${sIdx}::int[]))
            OR (cardinality($${ssIdx}::text[]) > 0 AND COALESCE(vs.metadata, '{}'::jsonb)->>'business_id' = ANY($${ssIdx}::text[]))
            OR ($${uIdx} > 0 AND vs.user_id = $${uIdx})
        )`);
    }

    if (search) {
        params.push(`%${search}%`);
        where.push(`(vs.full_name ILIKE $${params.length} OR vs.email ILIKE $${params.length} OR vs.phone ILIKE $${params.length} OR vs.tracking_token::text ILIKE $${params.length})`);
    }
    if (opts.leadStatus && leadStatuses.has(opts.leadStatus)) {
        params.push(opts.leadStatus);
        where.push(`vs.lead_status = $${params.length}`);
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const [dataRes, countRes] = await Promise.all([
        db.query(
            `SELECT vs.*,
                    COALESCE(ip.name, ip.slug, 'EduBird Partner Institute') AS institution_name,
                    (SELECT COUNT(*)::int FROM visitor_activities va WHERE va.tracking_token = vs.tracking_token) AS activity_count
             FROM visitor_sessions vs
             LEFT JOIN institution_profiles ip ON ip.id = vs.institution_id
             ${whereSql}
             ORDER BY vs.last_seen_at DESC
             LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
            [...params, limit, offset]
        ),
        db.query(`SELECT COUNT(*)::int AS count FROM visitor_sessions vs ${whereSql}`, params),
    ]);

    return { data: dataRes.rows, total: countRes.rows[0].count as number };
}

export async function listVisitorActivities(db: Pool, trackingToken: string) {
    await ensureTrackerSchema(db);

    const [sessionRes, activitiesRes] = await Promise.all([
        db.query(`SELECT * FROM visitor_sessions WHERE tracking_token = $1`, [trackingToken]),
        db.query(
            `SELECT *
             FROM visitor_activities
             WHERE tracking_token = $1
             ORDER BY visited_at DESC, id DESC`,
            [trackingToken]
        ),
    ]);

    return {
        session: sessionRes.rows[0] ?? null,
        activities: activitiesRes.rows,
    };
}

function normalizeFollowUp(value: unknown) {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length ? trimmed : null;
}

const leadStatuses = new Set([
    "new",
    "new enquiry",
    "qualified",
    "garbage",
    "contacted",
    "waiting_for_response",
    "negotiation",
    "follow_up",
    "won",
    "lost",
    "not_interested",
    "no_response",
    "on_hold",
    "invalid",
]);

function normalizeLeadStatus(value: unknown) {
    if (typeof value !== "string") return "new";
    const cleaned = value.trim().toLowerCase();
    return leadStatuses.has(cleaned) ? cleaned : "new";
}

export async function createManualLead(
    db: Pool,
    input: {
        fullName: string;
        email?: string | null;
        phone?: string | null;
        leadStatus?: string | null;
        followUp?: string | null;
        currentPageUrl?: string | null;
        institutionId?: number | null;
        businessId?: number | null;
        userId?: number | null;
        source?: string | null;
    }
) {
    await ensureTrackerSchema(db);

    const token = crypto.randomUUID();
    let validInstitutionId = input.institutionId ?? null;
    if (validInstitutionId) {
        const ipRes = await db
            .query<{ id: number }>(`SELECT id FROM institution_profiles WHERE id = $1 LIMIT 1`, [validInstitutionId])
            .catch(() => ({ rows: [] }));
        if (!ipRes.rows[0]) {
            validInstitutionId = null;
        }
    }

    const res = await db.query(
        `INSERT INTO visitor_sessions (
            tracking_token,
            institution_id,
            user_id,
            full_name,
            email,
            phone,
            lead_status,
            follow_up,
            current_page_url,
            first_page_url,
            source_type,
            metadata,
            created_at,
            last_seen_at
        )
        VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11::jsonb, NOW(), NOW())
        RETURNING *, 0::int AS activity_count`,
        [
            token,
            validInstitutionId,
            input.userId ?? null,
            input.fullName.trim(),
            input.email?.trim() || null,
            input.phone?.trim() || null,
            normalizeLeadStatus(input.leadStatus),
            normalizeFollowUp(input.followUp),
            input.currentPageUrl?.trim() || "/workspace/sales/leads",
            input.source?.trim() || "manual",
            JSON.stringify({
                business_id: input.businessId ?? null,
                source: input.source?.trim() || "Manual Lead",
            }),
        ]
    );

    return res.rows[0];
}

export async function updateVisitorSessionFollowUp(
    db: Pool,
    trackingToken: string,
    followUp: unknown,
    leadStatus: unknown
) {
    await ensureTrackerSchema(db);

    const res = await db.query(
        `UPDATE visitor_sessions
         SET follow_up = $2,
             lead_status = $3
         WHERE tracking_token = $1
         RETURNING *`,
        [trackingToken, normalizeFollowUp(followUp), normalizeLeadStatus(leadStatus)]
    );

    return res.rows[0] ?? null;
}

export async function updateVisitorSessionsFollowUp(
    db: Pool,
    trackingTokens: string[],
    followUp: unknown,
    leadStatus: unknown
) {
    await ensureTrackerSchema(db);

    const validTokens = trackingTokens
        .map((token) => token.trim())
        .filter(Boolean);

    if (!validTokens.length) return { updatedCount: 0 };

    const res = await db.query(
        `UPDATE visitor_sessions
         SET follow_up = $2,
             lead_status = $3
         WHERE tracking_token = ANY($1::text[])
         RETURNING tracking_token`,
        [validTokens, normalizeFollowUp(followUp), normalizeLeadStatus(leadStatus)]
    );

    return { updatedCount: res.rowCount ?? 0 };
}
