import { recordPerformancePoints } from "@/lib/performance/performance-engine";
import { NextResponse } from "next/server";
import { randomUUID } from "crypto";

import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isCustomerUser, isPlatformAdminUser, isPortalUserWithoutBusiness } from "@/lib/auth/permissions";
import { isPlatformAdminRestrictedUser } from "@/lib/auth/store-ownership";
import { db } from "@/lib/db/db";
import { getPageCount, getPagination } from "@/lib/queries/pagination";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";
import { ensureOrCreateSalesWorkChat } from "@/lib/db/sales-work-chat";

let schemaEnquiriesReady = false;
async function ensureEnquiriesColumns() {
    if (schemaEnquiriesReady) return;
    try {
        await db.query(`ALTER TABLE visitor_sessions ALTER COLUMN tracking_token DROP NOT NULL`);
    } catch {}
    try {
        await db.query(`ALTER TABLE visitor_sessions ADD COLUMN IF NOT EXISTS pipeline_stage VARCHAR(40) DEFAULT 'new'`);
        await db.query(`ALTER TABLE visitor_sessions ADD COLUMN IF NOT EXISTS estimated_value NUMERIC(12,2) DEFAULT 25000`);
        await db.query(`ALTER TABLE visitor_sessions ADD COLUMN IF NOT EXISTS institution_id INTEGER REFERENCES institution_profiles(id) ON DELETE SET NULL`);
        await db.query(`ALTER TABLE visitor_sessions ADD COLUMN IF NOT EXISTS business_id INTEGER NULL`);
        await db.query(`ALTER TABLE visitor_sessions ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb`);
        await db.query(`ALTER TABLE visitor_sessions ADD COLUMN IF NOT EXISTS source_type VARCHAR(50) DEFAULT 'edubird'`);
        await db.query(`ALTER TABLE customer_inquiries ADD COLUMN IF NOT EXISTS institution_id INTEGER NULL`);
        schemaEnquiriesReady = true;
    } catch {
        // ignore
    }
}

export async function GET(req: Request) {
    try {
        const user = await getAuthenticatedUser(req);
        const portalNoBiz = isPortalUserWithoutBusiness(user) || isCustomerUser(user);
        await ensureEnquiriesColumns();
        const businessScope = await resolveBusinessScopeContext(db);
        const url = new URL(req.url);
        const { limit, offset } = getPagination(url.searchParams.get("page"), url.searchParams.get("limit"));
        const search = url.searchParams.get("search")?.trim() || "";
        const status = url.searchParams.get("status")?.trim() || "";
        const scopeMode = url.searchParams.get("scope")?.trim().toLowerCase() || "";
        const direction = (url.searchParams.get("direction") || "").trim().toLowerCase(); // "received" | "sent" | "all" | ""
        const businessIdParam = url.searchParams.get("businessId") || url.searchParams.get("business_id") || req.headers.get("x-business-id");
        const institutionIdParam = url.searchParams.get("institutionId") || url.searchParams.get("institution_id") || req.headers.get("x-institution-id");

        const isPlatformAdmin = isPlatformAdminUser(user);

        const parseScopeParam = (raw?: string | null): number | null => {
            if (!raw || raw === "all" || raw === "platform") return null;
            const n = Number(raw);
            return Number.isInteger(n) && n > 0 ? n : null;
        };

        const explicitScopeId = parseScopeParam(businessIdParam) ?? parseScopeParam(institutionIdParam);
        let requestedScopeIds: number[] = [];
        if (explicitScopeId) {
            requestedScopeIds = [explicitScopeId];
            try {
                const bpLinks = await db.query<{ id: number; institution_profile_id: number | null }>(
                    `SELECT id, institution_profile_id FROM business_profiles WHERE id = $1 OR institution_profile_id = $1`,
                    [explicitScopeId]
                );
                requestedScopeIds = Array.from(
                    new Set(
                        [
                            explicitScopeId,
                            ...bpLinks.rows.flatMap((r) => [r.id, r.institution_profile_id]),
                        ].filter((v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0)
                    )
                );
            } catch {}
        }

        const userEmail = String((user as any)?.email || "").trim().toLowerCase();
        const userPhoneDigits = String((user as any)?.phone || "").replace(/[^0-9]/g, "");
        const whereClauses: string[] = [];
        const params: unknown[] = [];

        // Always know the user's affiliated business/institution IDs when needed for "received" / excluding CRM self-leads from "sent"
        let userBizIds: number[] = [];
        let userProfIds: number[] = [];
        let userInstIds: number[] = [];
        if (!portalNoBiz && (!businessScope.isBusinessMode || direction === "sent" || direction === "all" || !isPlatformAdmin)) {
            const [bpRes, ppRes, instRes] = await Promise.all([
                db.query(`SELECT id, institution_profile_id FROM business_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
                db.query(`SELECT id FROM professional_profiles WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] })),
                db.query(
                    `SELECT institution_id FROM institution_memberships WHERE user_id = $1 AND COALESCE(is_active, TRUE) = TRUE AND COALESCE(is_deleted, FALSE) = FALSE
                     UNION SELECT id AS institution_id FROM institution_profiles WHERE created_by = $1`,
                    [user.id]
                ).catch(() => ({ rows: [] })),
            ]);
            userBizIds = bpRes.rows.map((r: { id: number | string }) => Number(r.id)).filter(Boolean);
            const bpInstIds: number[] = bpRes.rows.map((r: { institution_profile_id?: number | string | null }) => Number(r.institution_profile_id)).filter(Boolean);
            userProfIds = ppRes.rows.map((r: { id: number | string }) => Number(r.id)).filter(Boolean);
            const instIdsFromUser = (user.memberships || []).map((m: { institution_id?: number | string | null }) => Number(m.institution_id)).filter(Boolean);
            userInstIds = Array.from(new Set([...instRes.rows.map((r: { institution_id?: number | string | null; id?: number | string | null }) => Number(r.institution_id || r.id)).filter(Boolean), ...bpInstIds, ...instIdsFromUser]));
            if (userInstIds.length > 0) {
                const linkedBp = await db.query<{ id: number }>(
                    `SELECT id FROM business_profiles WHERE institution_profile_id = ANY($1::int[])`,
                    [userInstIds]
                ).catch(() => ({ rows: [] as Array<{ id: number }> }));
                userBizIds = Array.from(new Set([...userBizIds, ...linkedBp.rows.map((r) => Number(r.id)).filter(Boolean)]));
            }
        }

        const buildSentClause = () => {
            params.push(user.id);
            const uIdx = params.length;
            params.push(userEmail);
            const eIdx = params.length;
            params.push(userPhoneDigits);
            const pIdx = params.length;
            const ownScopeIds = Array.from(new Set([...(businessScope.scopeIds || []), ...userBizIds, ...userInstIds]));
            if (ownScopeIds.length > 0) {
                params.push(ownScopeIds);
                const ownIdx = params.length;
                return `(
                    (ce.created_by_user_id = $${uIdx} AND NOT (
                        ce.id LIKE 'vs_%'
                        AND (
                            (ce.business_id IS NOT NULL AND ce.business_id = ANY($${ownIdx}::int[]))
                            OR (ce.institution_id IS NOT NULL AND ce.institution_id = ANY($${ownIdx}::int[]))
                        )
                        AND ($${eIdx} = '' OR LOWER(COALESCE(ce.email, '')) <> $${eIdx})
                    ))
                    OR ($${eIdx} <> '' AND LOWER(COALESCE(ce.email, '')) = $${eIdx})
                    OR ($${pIdx} <> '' AND LENGTH($${pIdx}) >= 7 AND REGEXP_REPLACE(COALESCE(ce.phone, ''), '[^0-9]', '', 'g') = $${pIdx})
                )`;
            }
            return `(
                ce.created_by_user_id = $${uIdx}
                OR ($${eIdx} <> '' AND LOWER(COALESCE(ce.email, '')) = $${eIdx})
                OR ($${pIdx} <> '' AND LENGTH($${pIdx}) >= 7 AND REGEXP_REPLACE(COALESCE(ce.phone, ''), '[^0-9]', '', 'g') = $${pIdx})
            )`;
        };

        const buildReceivedClause = (): string | null => {
            if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
                params.push(businessScope.scopeIds);
                const scopeIdx = params.length;
                return `(
                    (ce.business_id IS NOT NULL AND ce.business_id = ANY($${scopeIdx}::int[]))
                    OR (ce.institution_id IS NOT NULL AND ce.institution_id = ANY($${scopeIdx}::int[]))
                )`;
            }
            if (!isPlatformAdmin) {
                params.push(user.id);
                const uIdx = params.length;
                params.push(userBizIds);
                const bIdx = params.length;
                params.push(userProfIds);
                const pIdx = params.length;
                params.push(userInstIds);
                const iIdx = params.length;
                return `(
                    ce.seller_user_id = $${uIdx}
                    OR (ce.business_id IS NOT NULL AND ce.business_id = ANY($${bIdx}::int[]))
                    OR (ce.professional_id IS NOT NULL AND ce.professional_id = ANY($${pIdx}::int[]))
                    OR (ce.institution_id IS NOT NULL AND ce.institution_id = ANY($${iIdx}::int[]))
                )`;
            }
            if (scopeMode === "platform") {
                return `(ce.business_id IS NULL AND ce.institution_id IS NULL AND ce.professional_id IS NULL)`;
            }
            if (scopeMode === "businesses" || scopeMode === "other" || scopeMode === "other_business") {
                return `(ce.business_id IS NOT NULL OR ce.institution_id IS NOT NULL OR ce.professional_id IS NOT NULL)`;
            }
            if (requestedScopeIds.length > 0) {
                params.push(requestedScopeIds);
                const reqIdx = params.length;
                return `(
                    (ce.business_id IS NOT NULL AND ce.business_id = ANY($${reqIdx}::int[]))
                    OR (ce.institution_id IS NOT NULL AND ce.institution_id = ANY($${reqIdx}::int[]))
                )`;
            }
            return null;
        };

        if (portalNoBiz) {
            whereClauses.push(buildSentClause());
        } else if (direction === "sent") {
            whereClauses.push(buildSentClause());
        } else if (direction === "received") {
            const rec = buildReceivedClause();
            if (rec) whereClauses.push(rec);
        } else if (direction === "all") {
            const rec = buildReceivedClause();
            const sent = buildSentClause();
            whereClauses.push(rec ? `(${rec} OR ${sent})` : sent);
        } else if (businessScope.isBusinessMode && businessScope.scopeIds.length > 0) {
            const rec = buildReceivedClause();
            if (rec) whereClauses.push(rec);
        } else if (!isPlatformAdmin) {
            const rec = buildReceivedClause();
            const sent = buildSentClause();
            whereClauses.push(rec ? `(${rec} OR ${sent})` : sent);
        } else if (scopeMode === "platform") {
            whereClauses.push(`(ce.business_id IS NULL AND ce.institution_id IS NULL AND ce.professional_id IS NULL)`);
        } else if (scopeMode === "businesses" || scopeMode === "other" || scopeMode === "other_business") {
            whereClauses.push(`(ce.business_id IS NOT NULL OR ce.institution_id IS NOT NULL OR ce.professional_id IS NOT NULL)`);
        } else if (requestedScopeIds.length > 0) {
            params.push(requestedScopeIds);
            const reqIdx = params.length;
            whereClauses.push(`(
                (ce.business_id IS NOT NULL AND ce.business_id = ANY($${reqIdx}::int[]))
                OR (ce.institution_id IS NOT NULL AND ce.institution_id = ANY($${reqIdx}::int[]))
            )`);
        }

        if (search) {
            params.push(`%${search}%`);
            whereClauses.push(`(
                ce.student_name ILIKE $${params.length} OR 
                ce.parent_name ILIKE $${params.length} OR 
                ce.email ILIKE $${params.length} OR 
                ce.phone ILIKE $${params.length} OR 
                ce.preferred_program ILIKE $${params.length} OR 
                ce.notes ILIKE $${params.length} OR
                COALESCE(ce.store_name, '') ILIKE $${params.length} OR
                ip.name ILIKE $${params.length}
            )`);
        }

        if (status && status !== "all") {
            params.push(status);
            whereClauses.push(`ce.status = $${params.length}`);
        }

        const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

        const baseCte = `
            WITH combined_enquiries AS (
                SELECT
                    'vs_' || vs.id::text AS id,
                    vs.full_name AS student_name,
                    COALESCE(vs.metadata->>'parent_name', NULLIF(TRIM(SUBSTRING(vs.follow_up FROM 'Parent:\\s*([^(|]+)')), '')) AS parent_name,
                    COALESCE(vs.metadata->>'parent_phone', NULLIF(TRIM(SUBSTRING(vs.follow_up FROM 'Parent:\\s*[^(]+\\(([^)]+)\\)')), '')) AS parent_phone,
                    COALESCE(vs.metadata->>'parent_email', '') AS parent_email,
                    COALESCE(vs.metadata->>'child_name', '') AS child_name,
                    vs.phone,
                    vs.email,
                    COALESCE(vs.pipeline_stage, vs.lead_status, 'new enquiry') AS status,
                    COALESCE(vs.pipeline_stage, 'new enquiry') AS pipeline_stage,
                    COALESCE(vs.estimated_value, 25000)::numeric AS estimated_value,
                    COALESCE(vs.notes, vs.follow_up, 'Direct Course Enquiry') AS notes,
                    COALESCE(
                        vs.metadata->>'package_name',
                        vs.metadata->>'preferred_package',
                        prog.title,
                        vs.metadata->>'preferred_program',
                        vs.current_page_url,
                        'Course Program'
                    ) AS preferred_program,
                    COALESCE(vs.metadata->>'enquiry_type', CASE WHEN vs.metadata->>'package_name' IS NOT NULL OR vs.metadata->>'package_id' IS NOT NULL THEN 'package' ELSE 'program' END) AS enquiry_type,
                    vs.metadata->>'package_id' AS package_id,
                    COALESCE(vs.metadata->>'package_name', vs.metadata->>'preferred_package', vs.metadata->>'package_title') AS package_name,
                    vs.metadata->>'package_price' AS package_price,
                    vs.metadata->>'package_for' AS package_for,
                    vs.metadata->>'package_validity' AS package_validity,
                    COALESCE(vs.metadata, '{}'::jsonb) AS metadata,
                    COALESCE(
                        NULLIF(vs.metadata->>'source', ''),
                        NULLIF(vs.metadata->>'origin_source', ''),
                        CASE 
                            WHEN vs.source_type = 'own_website' OR vs.source_type = 'institution_website' OR vs.metadata->>'source_type' = 'own_website' OR vs.metadata->>'source_type' = 'institution_website' OR vs.follow_up ILIKE '%Origin: Institution Website%' OR vs.follow_up ILIKE '%Origin: Own Website%' THEN 'Own Website'
                            WHEN vs.source_type = 'product' OR vs.metadata->>'source_type' = 'product' OR vs.follow_up ILIKE '%EduBird Store%' OR vs.follow_up ILIKE '%Product:%' THEN 'Store Product'
                            WHEN vs.source_type IS NOT NULL AND vs.source_type != '' AND vs.source_type != 'edubird' THEN vs.source_type
                            WHEN vs.institution_id IS NOT NULL THEN 'Own Website'
                            ELSE 'EduBird'
                        END
                    ) AS source,
                    COALESCE(
                        NULLIF(vs.metadata->>'store_name', ''),
                        bp_vs.name
                    ) AS store_name,
                    vs.created_at,
                    vs.institution_id,
                    vs.user_id AS created_by_user_id,
                    COALESCE(
                        vs.business_id,
                        CASE
                            WHEN COALESCE(vs.metadata->>'business_id', '') ~ '^[0-9]+$'
                                THEN (vs.metadata->>'business_id')::integer
                            ELSE NULL::integer
                        END
                    ) AS business_id,
                    NULL::integer AS professional_id,
                    bp_vs.user_id::integer AS seller_user_id
                FROM visitor_sessions vs
                LEFT JOIN institution_programs prog ON prog.id = vs.program_id
                LEFT JOIN business_profiles bp_vs ON bp_vs.id = COALESCE(
                    vs.business_id,
                    CASE WHEN COALESCE(vs.metadata->>'business_id', '') ~ '^[0-9]+$' THEN (vs.metadata->>'business_id')::integer ELSE NULL::integer END
                )
                WHERE (COALESCE(vs.full_name, '') != '' OR COALESCE(vs.phone, '') != '' OR COALESCE(vs.email, '') != '')

                UNION ALL

                SELECT
                    'se_' || se.id::text AS id,
                    u.full_name AS student_name,
                    NULL AS parent_name,
                    NULL AS parent_phone,
                    NULL AS parent_email,
                    NULL AS child_name,
                    COALESCE(u.phone, '') AS phone,
                    COALESCE(u.email, '') AS email,
                    'enrolled' AS status,
                    'enrolled' AS pipeline_stage,
                    COALESCE(p.fee_amount, 25000)::numeric AS estimated_value,
                    'Direct Student Enrollment Application' AS notes,
                    COALESCE(p.title, 'Academic Course') AS preferred_program,
                    'program' AS enquiry_type,
                    NULL AS package_id,
                    NULL AS package_name,
                    NULL AS package_price,
                    NULL AS package_for,
                    NULL AS package_validity,
                    '{}'::jsonb AS metadata,
                    CASE 
                        WHEN se.institution_id IS NOT NULL THEN 'Own Website'
                        ELSE 'EduBird'
                    END AS source,
                    bp_se.name AS store_name,
                    se.created_at,
                    se.institution_id,
                    sp.user_id AS created_by_user_id,
                    bp_se.id AS business_id,
                    NULL::integer AS professional_id,
                    bp_se.user_id::integer AS seller_user_id
                FROM student_enrollments se
                INNER JOIN student_profiles sp ON sp.id = se.student_id
                INNER JOIN users u ON u.id = sp.user_id
                LEFT JOIN institution_programs p ON p.id = se.program_id
                LEFT JOIN LATERAL (
                    SELECT id, name, user_id FROM business_profiles
                    WHERE institution_profile_id = se.institution_id OR id = se.institution_id
                    ORDER BY (institution_profile_id = se.institution_id) DESC
                    LIMIT 1
                ) bp_se ON TRUE
                WHERE COALESCE(se.is_deleted, FALSE) = FALSE

                UNION ALL

                SELECT
                    'ci_' || ci.id::text AS id,
                    ci.customer_name AS student_name,
                    NULL AS parent_name,
                    NULL AS parent_phone,
                    NULL AS parent_email,
                    NULL AS child_name,
                    COALESCE(ci.customer_phone, '') AS phone,
                    COALESCE(ci.customer_email, '') AS email,
                    COALESCE(ci.status, 'new') AS status,
                    COALESCE(ci.status, 'new') AS pipeline_stage,
                    25000::numeric AS estimated_value,
                    COALESCE(ci.message, 'Direct Customer Enquiry') AS notes,
                    COALESCE(prod.title, bprod.custom_name, s.title, bsvc.custom_title, ci.title, ci.metadata->>'item_title', bp.name, pp.name, 'Customer Inquiry') AS preferred_program,
                    'inquiry' AS enquiry_type,
                    NULL AS package_id,
                    NULL AS package_name,
                    NULL AS package_price,
                    NULL AS package_for,
                    NULL AS package_validity,
                    jsonb_build_object(
                        'store_name', COALESCE(bp.name, b_from_prod.name, b_from_svc.name, pp.name, '143Panda Store'),
                        'seller_name', COALESCE(u_bp.full_name, u_pp.full_name, 'Store Merchant'),
                        'source_url', COALESCE(ci.source_url, CASE WHEN COALESCE(ci.business_id, prod.business_profile_id, bprod.business_id, bsvc.business_id, s.business_profile_id, pp.business_profile_id) IS NOT NULL THEN '/business/' || COALESCE(ci.business_id, prod.business_profile_id, bprod.business_id, bsvc.business_id, s.business_profile_id, pp.business_profile_id)::text WHEN ci.professional_id IS NOT NULL THEN '/professional/' || ci.professional_id::text ELSE '/explore' END),
                        'message', ci.message,
                        'preferred_date', COALESCE(NULLIF(ci.metadata->>'preferred_date', ''), ci.scheduled_date::text),
                        'preferred_time', COALESCE(NULLIF(ci.metadata->>'preferred_time', ''), ci.scheduled_time)
                    ) AS metadata,
                    'Store Directory' AS source,
                    COALESCE(bp.name, b_from_prod.name, b_from_svc.name, pp.name) AS store_name,
                    ci.created_at,
                    COALESCE(ci.institution_id, bp.institution_profile_id, prod.institution_id, s.institution_id, pp.institution_profile_id)::integer AS institution_id,
                    ci.user_id AS created_by_user_id,
                    COALESCE(ci.business_id, bprod.business_profile_id, bprod.business_id, prod.business_profile_id, bsvc.business_id, s.business_profile_id, pp.business_profile_id)::integer AS business_id,
                    ci.professional_id AS professional_id,
                    COALESCE(ci.seller_user_id, bp.user_id, b_from_prod.user_id, b_from_svc.user_id, u_pp.id, prod.created_by, s.created_by)::integer AS seller_user_id
                FROM platform_activities ci
                LEFT JOIN business_profiles bp ON bp.id = ci.business_id
                LEFT JOIN users u_bp ON u_bp.id = bp.user_id
                LEFT JOIN professional_profiles pp ON pp.id = ci.professional_id
                LEFT JOIN users u_pp ON u_pp.id = pp.user_id
                LEFT JOIN products prod ON prod.id = ci.product_id
                LEFT JOIN business_products bprod ON bprod.id = ci.product_id
                LEFT JOIN business_profiles b_from_prod ON b_from_prod.id = COALESCE(bprod.business_profile_id, bprod.business_id, prod.business_profile_id)
                LEFT JOIN services s ON s.id = ci.service_id
                LEFT JOIN business_services bsvc ON bsvc.id = ci.service_id
                LEFT JOIN business_profiles b_from_svc ON b_from_svc.id = COALESCE(bsvc.business_id, s.business_profile_id)
                WHERE ci.record_type = 'enquiry'
            )
        `;

        const [countRes, dataRes, scopeCountsRes] = await Promise.all([
            db.query<{ count: number }>(
                `
                ${baseCte} 
                SELECT COUNT(*)::int AS count 
                FROM combined_enquiries ce 
                LEFT JOIN institution_profiles ip ON ip.id = ce.institution_id
                ${whereSql}
                `,
                params
            ),
            db.query(
                `
                ${baseCte}
                SELECT
                    ce.id,
                    ce.student_name,
                    ce.parent_name,
                    ce.parent_phone,
                    ce.parent_email,
                    ce.child_name,
                    ce.phone,
                    ce.email,
                    ce.status,
                    ce.pipeline_stage,
                    ce.estimated_value,
                    ce.notes,
                    ce.preferred_program,
                    ce.enquiry_type,
                    ce.package_id,
                    ce.package_name,
                    ce.package_price,
                    ce.package_for,
                    ce.package_validity,
                    ce.metadata,
                    ce.source,
                    ce.created_at,
                    ce.business_id,
                    ce.institution_id,
                    ce.professional_id,
                    ce.created_by_user_id,
                    ce.seller_user_id,
                    CASE
                        WHEN ce.business_id IS NULL AND ce.institution_id IS NULL AND ce.professional_id IS NULL
                            THEN '143Panda Platform'
                        ELSE COALESCE(ce.store_name, ce.metadata->>'store_name', ip.name, ip.slug, 'Business Listing')
                    END AS store_name,
                    CASE
                        WHEN ce.business_id IS NULL AND ce.institution_id IS NULL AND ce.professional_id IS NULL
                            THEN 'Platform Admin'
                        ELSE COALESCE(ce.metadata->>'seller_name', 'Store Merchant')
                    END AS seller_name,
                    COALESCE(ce.metadata->>'source_url', '/explore') AS source_url,
                    CASE
                        WHEN ce.business_id IS NULL AND ce.institution_id IS NULL AND ce.professional_id IS NULL
                            THEN '143Panda Platform'
                        ELSE COALESCE(ip.name, ip.slug, ce.store_name, ce.metadata->>'store_name', 'Business Listing')
                    END AS institution_name
                FROM combined_enquiries ce
                LEFT JOIN institution_profiles ip ON ip.id = ce.institution_id
                ${whereSql}
                ORDER BY ce.created_at DESC
                LIMIT $${params.length + 1} OFFSET $${params.length + 2}
                `,
                [...params, limit, offset]
            ),
            isPlatformAdmin
                ? db
                      .query<{ platform_count: number; businesses_count: number; total_count: number }>(
                          `
                          ${baseCte}
                          SELECT
                              COUNT(*) FILTER (WHERE ce.business_id IS NULL AND ce.institution_id IS NULL AND ce.professional_id IS NULL)::int AS platform_count,
                              COUNT(*) FILTER (WHERE ce.business_id IS NOT NULL OR ce.institution_id IS NOT NULL OR ce.professional_id IS NOT NULL)::int AS businesses_count,
                              COUNT(*)::int AS total_count
                          FROM combined_enquiries ce
                          `
                      )
                      .catch(() => ({ rows: [] as Array<{ platform_count: number; businesses_count: number; total_count: number }> }))
                : Promise.resolve({ rows: [] as Array<{ platform_count: number; businesses_count: number; total_count: number }> }),
        ]);

        const scopeRow = scopeCountsRes.rows?.[0];
        const scopeCounts = scopeRow
            ? {
                  platform: Number(scopeRow.platform_count || 0),
                  businesses: Number(scopeRow.businesses_count || 0),
                  all: Number(scopeRow.total_count || 0),
              }
            : undefined;

        const total = countRes.rows[0]?.count || 0;
        const ownBizSet = new Set<number>([...(businessScope.scopeIds || []), ...userBizIds, ...userInstIds]);
        const enrichedRows = dataRes.rows.map((r: any) => {
            const isReceived = isPlatformAdmin ||
                Number(r.seller_user_id) === Number(user.id) ||
                (r.business_id && ownBizSet.has(Number(r.business_id))) ||
                (r.institution_id && ownBizSet.has(Number(r.institution_id)));
            const isSent = !isPlatformAdmin && (
                (userEmail && String(r.email || "").trim().toLowerCase() === userEmail) ||
                (Number(r.created_by_user_id) === Number(user.id) && !(String(r.id || "").startsWith("vs_") && isReceived && (!userEmail || String(r.email || "").trim().toLowerCase() !== userEmail)))
            );
            const rowDir = direction === "sent" ? "sent" : direction === "received" ? "received" : (isSent && !isReceived ? "sent" : "received");
            return {
                ...r,
                direction: rowDir,
                is_seller: Boolean(isReceived),
            };
        });
        return NextResponse.json({
            data: enrichedRows,
            total,
            pageCount: getPageCount(total, limit),
            ...(scopeCounts ? { scopeCounts } : {}),
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Unauthorized";
        return NextResponse.json({ error: message }, { status: message.includes("Forbidden") ? 403 : 401 });
    }
}

export async function POST(req: Request) {
    try {
        const user = await getAuthenticatedUser(req);
        if (isPlatformAdminRestrictedUser(user)) {
            return NextResponse.json(
                { error: "Platform Admin Restriction: Platform Admin accounts cannot create enquiries." },
                { status: 403 }
            );
        }
        await ensureEnquiriesColumns();
        const businessScope = await resolveBusinessScopeContext(db);
        const body = await req.json();
        const studentName = String(body.student_name || "").trim();
        const phone = String(body.phone || "").trim();
        const email = String(body.email || "").trim();
        const parentName = String(body.parent_name || "").trim();
        const enquiryFor = String(body.enquiry_for || "").trim();
        const preferredProgram = String(body.preferred_program || "").trim();
        const source = String(body.source || "Contact Us Form").trim();
        const notes = String(body.notes || "").trim();
        const pipelineStage = String(body.pipeline_stage || "new").trim();

        // Package specific fields
        const enquiryType = String(body.enquiry_type || (body.package_id || body.package_name ? "package" : "program")).trim();
        const packageId = body.package_id ? Number(body.package_id) : null;
        const packageName = String(body.package_name || "").trim();
        const packagePrice = body.package_price ? String(body.package_price).trim() : null;
        const packageFor = body.package_for ? String(body.package_for).trim() : null;
        const packageValidity = body.package_validity ? String(body.package_validity).trim() : null;
        const packageFeatures = Array.isArray(body.package_features) ? body.package_features : [];

        const resolvedItemName = enquiryType === "package"
            ? (packageName || preferredProgram || enquiryFor || "Platform Package")
            : (preferredProgram || enquiryFor || packageName || "General Business Enquiry");

        let estimatedValue = Number(body.estimated_value || body.value || 25000);
        if (body.package_price_num && !isNaN(Number(body.package_price_num))) {
            estimatedValue = Number(body.package_price_num);
        }

        const url = new URL(req.url);
        const institutionIdParam = url.searchParams.get("institutionId") || req.headers.get("x-institution-id");
        let institutionId: number | null = null;
        let businessId: number | null = businessScope.isBusinessMode ? businessScope.businessId : null;

        if (businessScope.isBusinessMode) {
            institutionId = businessScope.institutionId ?? businessScope.businessId;
        } else if (institutionIdParam && !isNaN(Number(institutionIdParam)) && institutionIdParam !== "all") {
            institutionId = Number(institutionIdParam);
        } else if (body.institution_id && !isNaN(Number(body.institution_id))) {
            institutionId = Number(body.institution_id);
        } else if (user?.memberships?.length > 0) {
            const instMem = user.memberships.find((m: { institution_id?: number | string | null }) => m.institution_id);
            if (instMem) institutionId = Number(instMem.institution_id);
        }

        if (!businessId && body.business_id && !isNaN(Number(body.business_id))) {
            businessId = Number(body.business_id);
        }

        // Validate visitor_sessions.institution_id against institution_profiles FK
        let validInstitutionId: number | null = institutionId;
        if (validInstitutionId) {
            try {
                const ipExists = await db.query<{ id: number }>(
                    `SELECT id FROM institution_profiles WHERE id = $1 LIMIT 1`,
                    [validInstitutionId]
                );
                if (ipExists.rows.length === 0) {
                    validInstitutionId = null;
                }
            } catch {
                validInstitutionId = null;
            }
        }

        if (!studentName || !phone) {
            return NextResponse.json({ error: "Full name and contact phone number are required" }, { status: 400 });
        }

        const trackingToken = randomUUID();
        const fullNotes = [
            notes,
            enquiryFor ? `Enquiry For: ${enquiryFor}` : null,
            parentName ? `Parent/Guardian: ${parentName}` : null,
            enquiryType === "package" ? `Selected Package: ${resolvedItemName} (${packagePrice || "Standard"})` : null,
            `Source: ${source}`,
        ].filter(Boolean).join(" | ");

        const res = await db.query(
            `
            INSERT INTO visitor_sessions (
                tracking_token,
                institution_id,
                business_id,
                user_id,
                full_name,
                phone,
                email,
                lead_status,
                pipeline_stage,
                estimated_value,
                follow_up,
                current_page_url,
                source_type,
                metadata,
                created_at,
                last_seen_at
            )
            VALUES ($1::uuid, $2, $13, $3, $4, $5, $6, 'new enquiry', $7, $8, $9, $10, $11, $12, NOW(), NOW())
            RETURNING id
            `,
            [
                trackingToken,
                validInstitutionId,
                user.id || null,
                studentName,
                phone,
                email || null,
                pipelineStage,
                estimatedValue,
                fullNotes,
                resolvedItemName,
                source,
                JSON.stringify({
                    business_id: businessId,
                    enquiry_for: enquiryFor || null,
                    source: source,
                    source_type: source,
                    origin_source: source,
                    parent_name: parentName || null,
                    enquiry_type: enquiryType,
                    package_id: packageId,
                    package_name: packageName || (enquiryType === "package" ? resolvedItemName : null),
                    package_price: packagePrice || null,
                    package_for: packageFor || null,
                    package_validity: packageValidity || null,
                    package_features: packageFeatures,
                    preferred_program: resolvedItemName,
                }),
                businessId || null,
            ]
        );

        const createdLeadId = res.rows[0]?.id;
        if (createdLeadId && user?.id) {
          try {
            await recordPerformancePoints({
              employeeId: user.id,
              activityType: "lead_created",
              referenceModule: "sales_lead",
              referenceRecordId: createdLeadId,
              performedBy: { id: user.id, name: (user as { full_name?: string | null }).full_name || "Sales Admin" },
              customDescription: "Created prospective sales lead: " + studentName,
              institutionId: institutionId || undefined,
            });
          } catch (perfErr) {
            console.warn("[Sales Lead] Performance points warning:", perfErr);
          }
        }

        if (createdLeadId) {
            try {
                await ensureOrCreateSalesWorkChat({
                    sourceType: "enquiry",
                    sourceId: `vs_${createdLeadId}`,
                    actorUser: user?.id
                        ? {
                              id: user.id,
                              full_name: user.full_name,
                              email: user.email,
                              phone: user.phone,
                              role_codes: user.role_codes,
                          }
                        : null,
                });
            } catch (chatErr) {
                console.error("[admin/sales/enquiries POST] auto work-chat error:", chatErr);
            }
        }

        return NextResponse.json({ success: true, id: createdLeadId });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to record enquiry";
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
