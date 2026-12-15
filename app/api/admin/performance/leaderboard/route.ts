import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser, NON_STAFF_ROLE_CODES_SQL } from "@/lib/auth/permissions";
import { getAllowedInstitutionIds, getUserInstitutionIds } from "@/lib/auth/institution-scope";
import { db } from "@/lib/db/db";
import { ensureFeatureSchema } from "@/lib/db/ensure-feature-schema";
import { awardMonthlyAdminRewards } from "@/lib/performance/performance-engine";

export async function GET(req: Request) {
  try {
    await ensureFeatureSchema();
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Auto-award monthly admin rewards for current month if eligible
    await awardMonthlyAdminRewards().catch(() => null);

    const { searchParams } = new URL(req.url);
    const timeframe = searchParams.get("timeframe") || "this_month";
    const department = searchParams.get("department");
    const designation = searchParams.get("designation");
    const search = searchParams.get("search")?.trim().toLowerCase();
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");
    const targetEmployeeId = searchParams.get("employeeId");
    const institutionIdParam = searchParams.get("institution_id") || searchParams.get("institutionId");

    const isPlatformAdmin = isPlatformAdminUser(user);
    const allowedIds = getAllowedInstitutionIds(user) ?? [];
    const dbInstIds = await getUserInstitutionIds(db, user.id);
    const accessibleIds = Array.from(new Set([...allowedIds, ...dbInstIds]));

    const requestedInstId =
      institutionIdParam && institutionIdParam !== "all" && /^\d+$/.test(institutionIdParam)
        ? Number(institutionIdParam)
        : null;

    let targetInstitutionId: number | null = null;
    if (isPlatformAdmin) {
      targetInstitutionId = requestedInstId;
    } else if (requestedInstId) {
      if (!accessibleIds.includes(requestedInstId)) {
        return NextResponse.json(
          { error: "Forbidden: You do not have access to this business leaderboard" },
          { status: 403 }
        );
      }
      targetInstitutionId = requestedInstId;
    } else {
      targetInstitutionId = accessibleIds[0] ?? null;
    }

    // Build date filters + business transaction filter with configurable start placeholder index
    const filterParams: any[] = [];
    const filterClauses: Array<(startIdx: number) => string> = [];

    if (targetInstitutionId) {
      filterParams.push(targetInstitutionId);
      const pOffset = filterParams.length - 1;
      filterClauses.push(
        (startIdx) => ` AND (t.institution_id = $${startIdx + pOffset} OR t.institution_id IS NULL)`
      );
    }

    const now = new Date();
    if (timeframe === "today") {
      filterParams.push(now.toISOString().substring(0, 10));
      const pOffset = filterParams.length - 1;
      filterClauses.push(
        (startIdx) => ` AND t.transaction_date::date = $${startIdx + pOffset}::date`
      );
    } else if (timeframe === "this_week") {
      filterClauses.push(() => ` AND t.transaction_date >= date_trunc('week', NOW())`);
    } else if (timeframe === "this_month") {
      filterClauses.push(() => ` AND t.transaction_date >= date_trunc('month', NOW())`);
    } else if (timeframe === "last_month") {
      filterClauses.push(
        () => ` AND t.transaction_date >= date_trunc('month', NOW() - INTERVAL '1 month') 
                       AND t.transaction_date < date_trunc('month', NOW())`
      );
    } else if (timeframe === "this_year") {
      filterClauses.push(() => ` AND t.transaction_date >= date_trunc('year', NOW())`);
    } else if (startDateParam && endDateParam) {
      filterParams.push(startDateParam);
      const p1Offset = filterParams.length - 1;
      filterParams.push(endDateParam);
      const p2Offset = filterParams.length - 1;
      filterClauses.push(
        (startIdx) =>
          ` AND t.transaction_date::date BETWEEN $${startIdx + p1Offset}::date AND $${startIdx + p2Offset}::date`
      );
    }

    const buildDateFilterSql = (startIdx: number) =>
      filterClauses.map((fn) => fn(startIdx)).join("");
    const dateFilterSql = buildDateFilterSql(1);
    const empDateFilterSql = buildDateFilterSql(2);

    const buildEmployeeMembershipWhere = (instPlaceholder: string) => `
      (
        EXISTS (
          SELECT 1 FROM institution_memberships im_f
          INNER JOIN roles r_f ON r_f.id = im_f.role_id
          WHERE im_f.user_id = u.id
            AND im_f.institution_id = ${instPlaceholder}
            AND im_f.is_active = TRUE
            AND COALESCE(im_f.is_deleted, FALSE) = FALSE
            AND LOWER(COALESCE(r_f.code, '')) NOT IN (${NON_STAFF_ROLE_CODES_SQL})
        )
        OR (
          up.under_institution_id = ${instPlaceholder}
          AND NOT EXISTS (
            SELECT 1 FROM institution_memberships im_ex
            INNER JOIN roles r_ex ON r_ex.id = im_ex.role_id
            WHERE im_ex.user_id = u.id
              AND im_ex.institution_id = ${instPlaceholder}
              AND im_ex.is_active = TRUE
              AND COALESCE(im_ex.is_deleted, FALSE) = FALSE
              AND LOWER(COALESCE(r_ex.code, '')) IN (${NON_STAFF_ROLE_CODES_SQL})
          )
          AND NOT EXISTS (
            SELECT 1 FROM user_roles ur_ex
            INNER JOIN roles r_ex ON r_ex.id = ur_ex.role_id
            WHERE ur_ex.user_id = u.id
              AND LOWER(COALESCE(r_ex.code, '')) IN (${NON_STAFF_ROLE_CODES_SQL})
          )
        )
        OR EXISTS (
          SELECT 1 FROM institution_profiles ip_own
          WHERE ip_own.id = ${instPlaceholder} AND ip_own.created_by = u.id
        )
        OR EXISTS (
          SELECT 1 FROM business_profiles bp_own
          WHERE bp_own.institution_profile_id = ${instPlaceholder}
            AND bp_own.user_id = u.id
            AND COALESCE(bp_own.is_active, TRUE) = TRUE
        )
        OR EXISTS (
          SELECT 1 FROM professional_profiles pp_own
          WHERE pp_own.institution_profile_id = ${instPlaceholder}
            AND pp_own.user_id = u.id
            AND COALESCE(pp_own.is_active, TRUE) = TRUE
        )
      )
    `;

    // Single employee detailed lookup (for modal or profile)
    if (targetEmployeeId && !isNaN(Number(targetEmployeeId))) {
      const empId = Number(targetEmployeeId);
      if (!isPlatformAdmin && !targetInstitutionId && empId !== Number(user.id)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const empLookupParams: any[] = [empId];
      let empScopeSql = "";
      if (targetInstitutionId) {
        empLookupParams.push(targetInstitutionId);
        empScopeSql = ` AND ${buildEmployeeMembershipWhere(`$${empLookupParams.length}`)}`;
      }

      // User info (ensuring the employee belongs to the target business when scoped)
      const uRes = await db.query(`
        SELECT u.id, u.full_name, u.email, u.phone, u.avatar_url AS profile_picture_url,
               up.department, up.designation, up.joining_date
        FROM users u
        LEFT JOIN user_profiles up ON up.user_id = u.id
        WHERE u.id = $1 AND COALESCE(u.is_deleted, FALSE) = FALSE${empScopeSql}
        LIMIT 1
      `, empLookupParams);

      if (uRes.rows.length === 0) {
        return NextResponse.json({ error: "Employee not found in this business" }, { status: 404 });
      }

      const employee = uRes.rows[0];

      // Categories summary
      const catRes = await db.query(`
        SELECT 
          category,
          COALESCE(SUM(points_earned), 0) AS earned,
          COALESCE(SUM(points_deducted), 0) AS deducted,
          COALESCE(SUM(net_points), 0) AS net,
          COUNT(id) AS activities_count
        FROM employee_performance_transactions t
        WHERE t.employee_id = $1 ${empDateFilterSql}
        GROUP BY category
      `, [empId, ...filterParams]);

      // Overall totals
      const totalsRes = await db.query(`
        SELECT 
          COALESCE(SUM(points_earned), 0) AS total_earned,
          COALESCE(SUM(points_deducted), 0) AS total_deducted,
          COALESCE(SUM(net_points), 0) AS net_points,
          COUNT(id) AS total_activities
        FROM employee_performance_transactions t
        WHERE t.employee_id = $1 ${empDateFilterSql}
      `, [empId, ...filterParams]);

      // Previous month performance for comparison
      const prevParams: any[] = [empId];
      const prevInstSql = targetInstitutionId
        ? (() => {
            prevParams.push(targetInstitutionId);
            return ` AND (t.institution_id = $${prevParams.length} OR t.institution_id IS NULL)`;
          })()
        : "";
      const prevMonthRes = await db.query(`
        SELECT 
          COALESCE(SUM(points_earned), 0) AS prev_earned,
          COALESCE(SUM(points_deducted), 0) AS prev_deducted,
          COALESCE(SUM(net_points), 0) AS prev_net
        FROM employee_performance_transactions t
        WHERE t.employee_id = $1 
          AND t.transaction_date >= date_trunc('month', NOW() - INTERVAL '1 month') 
          AND t.transaction_date < date_trunc('month', NOW())${prevInstSql}
      `, prevParams);

      // Recent transactions (filtered if private: only show if requesting user is this employee OR admin)
      const isSelf = Number(user.id) === empId;
      const isAdmin = (user as any).role?.toLowerCase().includes("admin") ||
        (user as any).role_codes?.some((r: string) => r.toLowerCase().includes("admin"));

      let transactions: any[] = [];
      if (isSelf || isAdmin) {
        const txRes = await db.query(`
          SELECT id, activity_type, category, description, points_earned, points_deducted,
                 net_points, calc_type, original_amount, applied_rate, reference_module,
                 reference_record_id, performed_by, transaction_date, transaction_status
          FROM employee_performance_transactions t
          WHERE t.employee_id = $1 ${empDateFilterSql}
          ORDER BY transaction_date DESC
          LIMIT 100
        `, [empId, ...filterParams]);
        transactions = txRes.rows;
      }

      return NextResponse.json({
        success: true,
        employee,
        totals: totalsRes.rows[0],
        previousMonth: prevMonthRes.rows[0],
        categories: catRes.rows,
        transactions,
        isPrivateView: isSelf || isAdmin,
      });
    }

    // Business-scoped / company-wide leaderboard query
    const leaderboardParams = [...filterParams];
    let userScopeSql = "";
    if (targetInstitutionId) {
      leaderboardParams.push(targetInstitutionId);
      userScopeSql = ` AND ${buildEmployeeMembershipWhere(`$${leaderboardParams.length}`)}`;
    } else if (!isPlatformAdmin) {
      leaderboardParams.push(Number(user.id));
      userScopeSql = ` AND u.id = $${leaderboardParams.length}`;
    }

    const leaderboardRes = await db.query(`
      WITH emp_scores AS (
        SELECT 
          t.employee_id,
          COALESCE(SUM(t.points_earned), 0) AS total_earned,
          COALESCE(SUM(t.points_deducted), 0) AS total_deducted,
          COALESCE(SUM(t.net_points), 0) AS net_points,
          COUNT(t.id) AS total_activities,
          MAX(t.transaction_date) AS last_activity
        FROM employee_performance_transactions t
        WHERE 1=1 ${dateFilterSql}
        GROUP BY t.employee_id
      ),
      cat_breakdown AS (
        SELECT 
          t.employee_id,
          t.category,
          COALESCE(SUM(t.points_earned), 0) AS earned,
          COALESCE(SUM(t.points_deducted), 0) AS deducted,
          COALESCE(SUM(t.net_points), 0) AS net
        FROM employee_performance_transactions t
        WHERE 1=1 ${dateFilterSql}
        GROUP BY t.employee_id, t.category
      )
      SELECT 
        u.id AS employee_id,
        u.full_name AS employee_name,
        u.email,
        u.avatar_url AS profile_picture_url,
        COALESCE(up.department, 'Operations') AS department,
        COALESCE(up.designation, role_meta.role_name, 'Team Member') AS designation,
        COALESCE(es.total_earned, 0) AS total_earned,
        COALESCE(es.total_deducted, 0) AS total_deducted,
        COALESCE(es.net_points, 0) AS net_points,
        COALESCE(es.total_activities, 0) AS total_activities,
        es.last_activity,
        COALESCE(
          jsonb_object_agg(
            cb.category,
            jsonb_build_object('earned', cb.earned, 'deducted', cb.deducted, 'net', cb.net)
          ) FILTER (WHERE cb.category IS NOT NULL),
          '{}'::jsonb
        ) AS categories
      FROM users u
      LEFT JOIN user_profiles up ON up.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT COALESCE(
          ${targetInstitutionId
            ? `(SELECT r_im.name FROM institution_memberships im_r INNER JOIN roles r_im ON r_im.id = im_r.role_id WHERE im_r.user_id = u.id AND im_r.institution_id = ${Number(targetInstitutionId)} AND im_r.is_active = TRUE AND COALESCE(im_r.is_deleted, FALSE) = FALSE LIMIT 1),`
            : ""}
          (SELECT r_ur.name FROM user_roles ur INNER JOIN roles r_ur ON r_ur.id = ur.role_id WHERE ur.user_id = u.id ORDER BY CASE WHEN r_ur.code = 'platform_admin' THEN 0 ELSE 1 END LIMIT 1),
          (SELECT r_im2.name FROM institution_memberships im_r2 INNER JOIN roles r_im2 ON r_im2.id = im_r2.role_id WHERE im_r2.user_id = u.id AND im_r2.is_active = TRUE AND COALESCE(im_r2.is_deleted, FALSE) = FALSE LIMIT 1)
        ) AS role_name,
        COALESCE(
          ${targetInstitutionId
            ? `(SELECT r_im.code FROM institution_memberships im_r INNER JOIN roles r_im ON r_im.id = im_r.role_id WHERE im_r.user_id = u.id AND im_r.institution_id = ${Number(targetInstitutionId)} AND im_r.is_active = TRUE AND COALESCE(im_r.is_deleted, FALSE) = FALSE LIMIT 1),`
            : ""}
          (SELECT r_ur.code FROM user_roles ur INNER JOIN roles r_ur ON r_ur.id = ur.role_id WHERE ur.user_id = u.id LIMIT 1)
        ) AS role_code
      ) role_meta ON TRUE
      LEFT JOIN emp_scores es ON es.employee_id = u.id
      LEFT JOIN cat_breakdown cb ON cb.employee_id = u.id
      WHERE COALESCE(u.is_active, TRUE) = TRUE
        AND COALESCE(u.is_deleted, FALSE) = FALSE
        AND LOWER(COALESCE(role_meta.role_code, '')) NOT IN (${NON_STAFF_ROLE_CODES_SQL})
        ${userScopeSql}
      GROUP BY u.id, u.full_name, u.email, u.avatar_url, up.department, up.designation, role_meta.role_name, es.total_earned, es.total_deducted, es.net_points, es.total_activities, es.last_activity
      ORDER BY net_points DESC, total_earned DESC, u.full_name ASC
    `, leaderboardParams);

    // Filter by department, designation, and search in memory or SQL
    let rows = leaderboardRes.rows;
    if (department && department !== "all") {
      rows = rows.filter((r) => r.department?.toLowerCase() === department.toLowerCase());
    }
    if (designation && designation !== "all") {
      rows = rows.filter((r) => r.designation?.toLowerCase() === designation.toLowerCase());
    }
    if (search) {
      rows = rows.filter((r) =>
        r.employee_name?.toLowerCase().includes(search) ||
        r.email?.toLowerCase().includes(search) ||
        r.department?.toLowerCase().includes(search) ||
        r.designation?.toLowerCase().includes(search)
      );
    }

    // Calculate Standard Competition Ranking (1, 2, 2, 4...)
    let currentRank = 1;
    const rankedRows = rows.map((row, idx) => {
      if (idx > 0) {
        const prev = rows[idx - 1];
        if (Number(row.net_points) < Number(prev.net_points)) {
          currentRank = idx + 1;
        }
      }
      return {
        ...row,
        rank: currentRank,
        total_earned: Number(row.total_earned),
        total_deducted: Number(row.total_deducted),
        net_points: Number(row.net_points),
        total_activities: Number(row.total_activities),
      };
    });

    // Find current user's entry & rank
    const myEntry = rankedRows.find((r) => r.employee_id === user.id) || null;

    // Overall summary metrics across all employees
    const totalEmployees = rankedRows.length;
    const positiveEmployees = rankedRows.filter((r) => r.net_points > 0).length;
    const totalPointsEarned = rankedRows.reduce((acc, r) => acc + r.total_earned, 0);
    const totalPointsDeducted = rankedRows.reduce((acc, r) => acc + r.total_deducted, 0);
    const netCompanyPoints = totalPointsEarned - totalPointsDeducted;
    const averagePoints = totalEmployees > 0 ? Math.round((netCompanyPoints / totalEmployees) * 100) / 100 : 0;

    return NextResponse.json({
      success: true,
      timeframe,
      institution_id: targetInstitutionId,
      scope: targetInstitutionId ? "business" : isPlatformAdmin ? "platform" : "self",
      metrics: {
        totalEmployees,
        positiveEmployees,
        totalPointsEarned,
        totalPointsDeducted,
        netCompanyPoints,
        averagePoints,
      },
      myPerformance: myEntry,
      leaderboard: rankedRows,
    });
  } catch (err: any) {
    console.error("[Leaderboard GET] Error:", err);
    return NextResponse.json({ error: err.message || "Failed to load leaderboard" }, { status: 500 });
  }
}

