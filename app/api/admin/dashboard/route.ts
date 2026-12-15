import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/auth/auth";
import { getAllowedInstitutionIds } from "@/lib/auth/institution-scope";
import { hasPermission, isPlatformAdminUser, isCustomerUser, isStaffUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import { ensureAssignmentTemplateSchema } from "@/lib/queries/assignment-templates";
import { NotificationService } from "@/services/notificationService";
import { resolveStudentEnrollmentContext, type StudentEnrollmentContext } from "@/lib/auth/student-enrollment-context";

type StatCard = {
  label: string;
  value: string;
  hint: string;
};

function getStatus(message: string) {
  if (message.includes("Forbidden")) return 403;
  if (message === "Unauthorized" || message === "User not found") return 401;
  return 500;
}

function formatNumber(value: unknown) {
  return Number(value ?? 0).toLocaleString("en-IN");
}

function daysInCurrentMonth() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
}

function isInstitutionAdmin(user: Awaited<ReturnType<typeof getAuthenticatedUser>>) {
  return user.role_codes.includes("institution_admin");
}

function isTeacher(user: Awaited<ReturnType<typeof getAuthenticatedUser>>) {
  return user.role_codes.includes("teacher");
}

function isStudent(user: Awaited<ReturnType<typeof getAuthenticatedUser>>) {
  return user.role_codes.includes("student");
}

function isParent(user: Awaited<ReturnType<typeof getAuthenticatedUser>>) {
  return user.role_codes.includes("parent");
}

async function getPlatformCards(): Promise<StatCard[]> {
  const [institutions, institutionAdmins, openTickets, assignments] = await Promise.all([
    db.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM institution_profiles
       WHERE is_active = TRUE AND COALESCE(is_deleted, FALSE) = FALSE`
    ),
    db.query<{ count: number }>(
      `SELECT COUNT(DISTINCT im.user_id)::int AS count
       FROM institution_memberships im
       INNER JOIN roles r ON r.id = im.role_id AND r.code = 'institution_admin'
       INNER JOIN users u
         ON u.id = im.user_id
        AND u.is_active = TRUE
        AND COALESCE(u.is_deleted, FALSE) = FALSE
       INNER JOIN institution_profiles ip
         ON ip.id = im.institution_id
        AND ip.is_active = TRUE
        AND COALESCE(ip.is_deleted, FALSE) = FALSE
       WHERE im.is_active = TRUE`
    ),
    db.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM support_tickets ticket
       LEFT JOIN institution_profiles institution ON institution.id = ticket.institution_id
       WHERE LOWER(ticket.status) NOT IN ('closed', 'resolved')
         AND COALESCE(ticket.is_deleted, FALSE) = FALSE
         AND (
           ticket.institution_id IS NULL
           OR (
             institution.is_active = TRUE
             AND COALESCE(institution.is_deleted, FALSE) = FALSE
           )
         )`
    ),
    db.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM assignments assignment
       INNER JOIN institution_profiles institution ON institution.id = assignment.institution_id
       WHERE assignment.status <> 'deleted'
         AND COALESCE(assignment.is_deleted, FALSE) = FALSE
         AND institution.is_active = TRUE
         AND COALESCE(institution.is_deleted, FALSE) = FALSE`
    ),
  ]);

  return [
    { label: "Total Institutions", value: formatNumber(institutions.rows[0]?.count), hint: "Active institutions" },
    { label: "Institution Admins", value: formatNumber(institutionAdmins.rows[0]?.count), hint: "Active admin memberships" },
    { label: "Open Support Tickets", value: formatNumber(openTickets.rows[0]?.count), hint: "Waiting on support" },
    { label: "Total Assignments", value: formatNumber(assignments.rows[0]?.count), hint: "Live assignment records" },
  ];
}

async function getInstitutionDashboardDetails(institutionIds: number[]) {
  if (!institutionIds.length) {
    return {
      cards: [
        { label: "Assigned Campus", value: "0", hint: "Assigned institutions" },
        { label: "Faculty / Staff", value: "0", hint: "Active teachers" },
        { label: "Enrolled Students", value: "0", hint: "Active enrollments" },
        { label: "Open Inquiries", value: "0", hint: "Pending responses" },
      ],
      institutions: [],
      branches: [],
      programs: [],
      actionRequired: {
        pendingEnquiries: [],
        unverifiedDocuments: [],
        openTickets: [],
      },
      latestRecords: {
        recentAdmissions: [],
      },
    };
  }

  const [
    institutionsRes,
    branchesRes,
    teachersRes,
    studentsRes,
    programsRes,
    openTicketsRes,
    unverifiedDocsRes,
    pendingEnquiriesRes,
    recentAdmissionsRes,
  ] = await Promise.all([
    db.query<{
      id: number;
      name: string;
      slug: string;
      logo_url?: string | null;
      location_name: string | null;
      student_count: number;
      program_count: number;
    }>(
      `SELECT ip.id, ip.name, ip.slug, ip.logo_url, ip.location_name,
              COALESCE(st_count.count, 0)::int as student_count,
              COALESCE(prog_count.count, 0)::int as program_count
       FROM institution_profiles ip
       LEFT JOIN (
         SELECT institution_id, COUNT(DISTINCT student_id)::int as count
         FROM student_enrollments
         WHERE status = 'active' AND is_deleted = FALSE
           AND institution_id = ANY($1::int[])
         GROUP BY institution_id
       ) st_count ON st_count.institution_id = ip.id
       LEFT JOIN (
         SELECT institution_id, COUNT(*)::int as count
         FROM institution_programs
         WHERE is_active = TRUE AND is_deleted = FALSE
           AND institution_id = ANY($1::int[])
         GROUP BY institution_id
       ) prog_count ON prog_count.institution_id = ip.id
       WHERE ip.id = ANY($1::int[])
         AND ip.is_active = TRUE
         AND is_deleted = FALSE
       ORDER BY ip.id ASC`,
      [institutionIds]
    ).catch(() => ({ rows: [] })),

    db.query<{
      id: number;
      institution_id: number;
      branch_name: string;
      city: string | null;
      state: string | null;
      address: string | null;
      is_primary: boolean;
    }>(
      `SELECT id, institution_id, branch_name, city, state, address, is_primary
       FROM institution_branches
       WHERE institution_id = ANY($1::int[])
       ORDER BY is_primary DESC, id ASC`,
      [institutionIds]
    ).catch(() => ({ rows: [] })),

    db.query<{ count: number }>(
      `SELECT COUNT(DISTINCT im.user_id)::int AS count
       FROM institution_memberships im
       INNER JOIN roles r ON r.id = im.role_id AND r.code = 'teacher'
       INNER JOIN users u
         ON u.id = im.user_id
        AND u.is_active = TRUE
        AND COALESCE(u.is_deleted, FALSE) = FALSE
       INNER JOIN institution_profiles ip
         ON ip.id = im.institution_id
        AND ip.is_active = TRUE
        AND COALESCE(ip.is_deleted, FALSE) = FALSE
       WHERE im.institution_id = ANY($1::int[])
         AND im.is_active = TRUE`,
      [institutionIds]
    ).catch(() => ({ rows: [{ count: 0 }] })),

    db.query<{ count: number }>(
      `SELECT COUNT(DISTINCT se.student_id)::int AS count
       FROM student_enrollments se
       INNER JOIN student_profiles sp ON sp.id = se.student_id
       INNER JOIN users u
         ON u.id = sp.user_id
        AND u.is_active = TRUE
        AND COALESCE(u.is_deleted, FALSE) = FALSE
       INNER JOIN institution_profiles ip
         ON ip.id = se.institution_id
        AND ip.is_active = TRUE
        AND COALESCE(ip.is_deleted, FALSE) = FALSE
       WHERE se.institution_id = ANY($1::int[])
         AND se.status = 'active'
         AND COALESCE(se.is_deleted, FALSE) = FALSE`,
      [institutionIds]
    ).catch(() => ({ rows: [{ count: 0 }] })),

    db.query<{
      id: number;
      title: string;
      code: string;
      institution_id: number;
      student_count: number;
    }>(
      `SELECT p.id, p.title, p.code, p.institution_id,
              COALESCE(st_count.count, 0)::int as student_count
       FROM institution_programs p
        LEFT JOIN (
          SELECT program_id, COUNT(DISTINCT student_id)::int as count
          FROM student_enrollments
          WHERE status = 'active' AND is_deleted = FALSE
            AND institution_id = ANY($1::int[])
          GROUP BY program_id
        ) st_count ON st_count.program_id = p.id
        WHERE p.institution_id = ANY($1::int[])
          AND p.is_active = TRUE
          AND is_deleted = FALSE
        ORDER BY p.id DESC
        LIMIT 6`,
      [institutionIds]
    ).catch(() => ({ rows: [] })),

    db.query<{
      id: number;
      ticket_number: string;
      subject: string;
      status: string;
      priority: string;
      creator_name: string | null;
      created_at: string;
    }>(
      `SELECT ticket.id, ticket.ticket_number, ticket.subject, ticket.status, ticket.priority,
              ticket.created_at, u.full_name as creator_name
       FROM support_tickets ticket
       LEFT JOIN users u ON u.id = ticket.created_by
       WHERE ticket.institution_id = ANY($1::int[])
         AND LOWER(ticket.status) NOT IN ('closed', 'resolved')
         AND COALESCE(ticket.is_deleted, FALSE) = FALSE
       ORDER BY ticket.id DESC
       LIMIT 6`,
      [institutionIds]
    ).catch(() => ({ rows: [] })),

    db.query<{
      id: number;
      document_type: string;
      document_number: string | null;
      created_at: string;
      student_name: string;
      admission_number: string | null;
    }>(
      `SELECT sd.id, sd.document_type, sd.document_number, sd.created_at,
              u.full_name as student_name, sp.admission_number
       FROM student_documents sd
       INNER JOIN student_profiles sp ON sp.id = sd.student_id
       INNER JOIN users u ON u.id = sp.user_id
       INNER JOIN student_enrollments se ON se.student_id = sp.id AND se.institution_id = ANY($1::int[]) AND COALESCE(se.is_deleted, FALSE) = FALSE
       WHERE COALESCE(sd.is_verified, FALSE) = FALSE
         AND COALESCE(sd.is_deleted, FALSE) = FALSE
       ORDER BY sd.id DESC
       LIMIT 6`,
      [institutionIds]
    ).catch(() => ({ rows: [] })),

    db.query<{
      id: number;
      student_name: string;
      phone: string;
      email: string;
      status: string;
      program_title: string | null;
      created_at: string;
    }>(
      `SELECT vs.id, vs.full_name as student_name, vs.phone, vs.email,
              COALESCE(vs.pipeline_stage, vs.lead_status, 'new enquiry') as status,
              COALESCE(prog.title, vs.current_page_url) as program_title,
              vs.created_at
       FROM visitor_sessions vs
       LEFT JOIN institution_programs prog ON prog.id = vs.program_id
       WHERE vs.institution_id = ANY($1::int[])
         AND LOWER(COALESCE(vs.pipeline_stage, vs.lead_status, 'new')) IN ('new', 'new enquiry', 'contacted', 'pending')
       ORDER BY vs.id DESC
       LIMIT 6`,
      [institutionIds]
    ).catch(() => ({ rows: [] })),

    db.query<{
      id: number;
      student_name: string;
      admission_number: string | null;
      roll_number: string | null;
      program_name: string | null;
      status: string | null;
      admission_date: string | null;
      created_at: string;
    }>(
      `SELECT se.id, u.full_name as student_name,
              sp.admission_number, se.roll_number,
              COALESCE(p.title, 'General Course') as program_name,
              se.status, se.admission_date, se.created_at
       FROM student_enrollments se
       INNER JOIN student_profiles sp ON sp.id = se.student_id
       INNER JOIN users u ON u.id = sp.user_id
       LEFT JOIN institution_programs p ON p.id = se.program_id
       WHERE se.institution_id = ANY($1::int[])
         AND COALESCE(se.is_deleted, FALSE) = FALSE
       ORDER BY se.id DESC
       LIMIT 6`,
      [institutionIds]
    ).catch(() => ({ rows: [] })),
  ]);

  const totalStudents = studentsRes.rows[0]?.count ?? 0;
  const totalTeachers = teachersRes.rows[0]?.count ?? 0;
  const openTicketsCount = openTicketsRes.rows.length;
  const pendingEnquiriesCount = pendingEnquiriesRes.rows.length;

  const cards: StatCard[] = [
    { label: "Enrolled Students", value: formatNumber(totalStudents), hint: "Active student registrations" },
    { label: "Faculty & Staff", value: formatNumber(totalTeachers), hint: "Teaching staff members" },
    { label: "Live Programs", value: formatNumber(programsRes.rows.length), hint: "Offered degree & courses" },
    { label: "Open Enquiries", value: formatNumber(pendingEnquiriesCount), hint: "Website leads awaiting response" },
  ];

  return {
    cards,
    institutions: institutionsRes.rows,
    branches: branchesRes.rows,
    programs: programsRes.rows,
    actionRequired: {
      pendingEnquiries: pendingEnquiriesRes.rows,
      unverifiedDocuments: unverifiedDocsRes.rows,
      openTickets: openTicketsRes.rows,
    },
    latestRecords: {
      recentAdmissions: recentAdmissionsRes.rows,
    },
  };
}

async function getTeacherCards(userId: number, institutionIds: number[]): Promise<StatCard[]> {
  const [tasksRes, assignmentsRes, studentsRes, ticketsRes] = await Promise.all([
    db
      .query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM operations_tasks
         WHERE (assigned_employee_id = $1 OR $1 = ANY(COALESCE(assigned_employees, '{}'::int[])))
           AND LOWER(COALESCE(status, 'pending')) NOT IN ('completed', 'done', 'cancelled')`,
        [userId]
      )
      .catch(() => ({ rows: [{ count: 0 }] })),
    institutionIds.length
      ? db
          .query<{ count: number }>(
            `SELECT COUNT(*)::int AS count
             FROM assignments
             WHERE institution_id = ANY($1::int[])
               AND status = 'active'
               AND COALESCE(is_deleted, FALSE) = FALSE`,
            [institutionIds]
          )
          .catch(() => ({ rows: [{ count: 0 }] }))
      : Promise.resolve({ rows: [{ count: 0 }] }),
    institutionIds.length
      ? db
          .query<{ count: number }>(
            `SELECT COUNT(DISTINCT student_id)::int AS count
             FROM student_enrollments
             WHERE institution_id = ANY($1::int[])
               AND status = 'active'
               AND COALESCE(is_deleted, FALSE) = FALSE`,
            [institutionIds]
          )
          .catch(() => ({ rows: [{ count: 0 }] }))
      : Promise.resolve({ rows: [{ count: 0 }] }),
    db
      .query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM support_tickets
         WHERE (created_by = $1 ${institutionIds.length ? `OR institution_id = ANY($2::int[])` : ""})
           AND LOWER(COALESCE(status, 'open')) NOT IN ('closed', 'resolved')
           AND COALESCE(is_deleted, FALSE) = FALSE`,
        institutionIds.length ? [userId, institutionIds] : [userId]
      )
      .catch(() => ({ rows: [{ count: 0 }] })),
  ]);

  return [
    { label: "Active Tasks", value: formatNumber(tasksRes.rows[0]?.count), hint: "Assigned work items" },
    { label: "Assignments", value: formatNumber(assignmentsRes.rows[0]?.count), hint: "Active evaluations" },
    { label: "Students", value: formatNumber(studentsRes.rows[0]?.count), hint: "Across active enrollments" },
    { label: "Open Tickets", value: formatNumber(ticketsRes.rows[0]?.count), hint: "Waiting on support" },
  ];
}

async function getSellerWorkspaceSummary(
  currentUser: Awaited<ReturnType<typeof getAuthenticatedUser>>,
  requestedBusinessId: number | null,
  requestedInstitutionId: number | null,
  allowedInstitutionIds: number[]
) {
  const userId = currentUser.id;
  const userInstSet = new Set<number>(allowedInstitutionIds);
  if (Number.isInteger((currentUser as any)?.institution_id) && Number((currentUser as any).institution_id) > 0) {
    userInstSet.add(Number((currentUser as any).institution_id));
  }
  const instIds = Array.from(userInstSet);

  // 1. Discover all businesses belonging to user or active memberships/institutions
  const bizListRes = await db
    .query<any>(
      `SELECT DISTINCT ON (bp.id)
         bp.*,
         c.name AS category_name,
         c.slug AS category_slug,
         sc.name AS subcategory_name,
         sc.slug AS subcategory_slug
       FROM business_profiles bp
       LEFT JOIN categories c ON c.id = bp.category_id
       LEFT JOIN categories sc ON sc.id = bp.subcategory_id
       WHERE COALESCE(bp.is_active, TRUE) = TRUE
         AND (
           bp.user_id = $1
           ${instIds.length ? `OR bp.id = ANY($2::int[]) OR bp.institution_profile_id = ANY($2::int[])` : ""}
         )
       ORDER BY bp.id ASC`,
      instIds.length ? [userId, instIds] : [userId]
    )
    .catch(() => ({ rows: [] as any[] }));

  const businesses = bizListRes.rows || [];
  let activeBusiness = businesses[0] || null;
  if (requestedBusinessId) {
    activeBusiness =
      businesses.find((b) => Number(b.id) === requestedBusinessId) || activeBusiness;
  } else if (requestedInstitutionId) {
    activeBusiness =
      businesses.find(
        (b) =>
          Number(b.institution_profile_id) === requestedInstitutionId ||
          Number(b.id) === requestedInstitutionId
      ) || activeBusiness;
  }

  const activeBizId: number | null = activeBusiness ? Number(activeBusiness.id) : null;
  const activeInstId: number | null = activeBusiness?.institution_profile_id
    ? Number(activeBusiness.institution_profile_id)
    : requestedInstitutionId || instIds[0] || null;

  const catText = `${activeBusiness?.category_name || ""} ${activeBusiness?.category_slug || ""} ${activeBusiness?.business_type || ""}`.toLowerCase();
  const isAcademic =
    catText.includes("education") ||
    catText.includes("coaching") ||
    catText.includes("school") ||
    catText.includes("college") ||
    catText.includes("university") ||
    catText.includes("academy");

  // 2. Scope filters for queries
  const bizScopeIds = Array.from(new Set([activeBizId, activeInstId].filter((x): x is number => Boolean(x && x > 0))));
  const branchesRes = activeBizId
    ? await db
        .query(
          `SELECT id, branch_name, city, state, address, is_headquarters AS is_primary
           FROM business_branches
           WHERE business_id = $1
           ORDER BY is_headquarters DESC, id ASC`,
          [activeBizId]
        )
        .catch(() => ({ rows: [] }))
    : { rows: [] };

  const [
    productsRes,
    servicesRes,
    recordsVertRes,
    coursesRes,
    jobsRes,
    staffRes,
    bookingStatsRes,
    recentBookingsRes,
    orderStatsRes,
    recentOrdersRes,
    enquiryStatsRes,
    recentEnquiriesRes,
    tasksStatsRes,
    recentTasksRes,
    incomeRes,
    expenseRes,
    reviewsRes,
    favsRes,
    monthlyTrendRes,
  ] = await Promise.all([
    activeBizId
      ? db
          .query<{ count: number }>(
            `SELECT COUNT(*)::int AS count FROM products WHERE business_profile_id = $1 AND COALESCE(status, 'active') = 'active'`,
            [activeBizId]
          )
          .catch(() => ({ rows: [{ count: 0 }] }))
      : Promise.resolve({ rows: [{ count: 0 }] }),
    activeBizId
      ? db
          .query<{ count: number }>(
            `SELECT COUNT(*)::int AS count FROM services WHERE business_profile_id = $1 AND COALESCE(status, 'active') = 'active'`,
            [activeBizId]
          )
          .catch(() => ({ rows: [{ count: 0 }] }))
      : Promise.resolve({ rows: [{ count: 0 }] }),
    activeBizId
      ? db
          .query<{ vertical_code: string; count: number }>(
            `SELECT LOWER(COALESCE(vertical_code, 'other')) AS vertical_code, COUNT(*)::int AS count
             FROM business_records
             WHERE business_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE
             GROUP BY 1`,
            [activeBizId]
          )
          .catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    bizScopeIds.length
      ? db
          .query<{ count: number }>(
            `SELECT COUNT(*)::int AS count
             FROM institution_courses
             WHERE (business_profile_id = ANY($1::int[]) OR institution_id = ANY($1::int[]))
               AND COALESCE(is_active, TRUE) = TRUE`,
            [bizScopeIds]
          )
          .catch(() => ({ rows: [{ count: 0 }] }))
      : Promise.resolve({ rows: [{ count: 0 }] }),
    bizScopeIds.length
      ? db
          .query<{ count: number }>(
            `SELECT COUNT(*)::int AS count
             FROM staff_job_postings
             WHERE (business_profile_id = ANY($1::int[]) OR institution_id = ANY($1::int[]))
               AND LOWER(COALESCE(status, 'active')) = 'active'`,
            [bizScopeIds]
          )
          .catch(() => ({ rows: [{ count: 0 }] }))
      : Promise.resolve({ rows: [{ count: 0 }] }),
    bizScopeIds.length
      ? db
          .query<{ count: number }>(
            `SELECT COUNT(*)::int AS count
             FROM employees
             WHERE institution_id = ANY($1::int[]) AND COALESCE(is_deleted, FALSE) = FALSE`,
            [bizScopeIds]
          )
          .catch(() => ({ rows: [{ count: 0 }] }))
      : Promise.resolve({ rows: [{ count: 0 }] }),
    bizScopeIds.length
      ? db
          .query<{ total: number; pending: number; confirmed: number; value: number }>(
            `SELECT
               COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE LOWER(COALESCE(status,'pending')) = 'pending')::int AS pending,
               COUNT(*) FILTER (WHERE LOWER(COALESCE(status,'')) = 'confirmed')::int AS confirmed,
               COALESCE(SUM(amount), 0)::numeric AS value
             FROM platform_activities
             WHERE record_type = 'booking'
               AND (business_id = ANY($1::int[]) OR institution_id = ANY($1::int[]) OR seller_user_id = $2)`,
            [bizScopeIds, userId]
          )
          .catch(() => ({ rows: [{ total: 0, pending: 0, confirmed: 0, value: 0 }] }))
      : Promise.resolve({ rows: [{ total: 0, pending: 0, confirmed: 0, value: 0 }] }),
    bizScopeIds.length
      ? db
          .query(
            `SELECT id, reference_code AS booking_number, customer_name, customer_phone, title AS service_name, target_type AS vertical_type, scheduled_date::text AS booking_date, scheduled_time AS booking_time, status, amount AS total_price, created_at
             FROM platform_activities
             WHERE record_type = 'booking'
               AND (business_id = ANY($1::int[]) OR institution_id = ANY($1::int[]) OR seller_user_id = $2)
             ORDER BY scheduled_date DESC NULLS LAST, id DESC LIMIT 6`,
            [bizScopeIds, userId]
          )
          .catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    bizScopeIds.length
      ? db
          .query<{ total: number; pending: number; revenue: number }>(
            `SELECT
               COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE LOWER(COALESCE(fulfillment_status, status, 'received')) IN ('received','pending','processing'))::int AS pending,
               COALESCE(SUM(amount), 0)::numeric AS revenue
             FROM platform_activities
             WHERE record_type = 'order'
               AND (business_id = ANY($1::int[]) OR institution_id = ANY($1::int[]) OR seller_user_id = $2)`,
            [bizScopeIds, userId]
          )
          .catch(() => ({ rows: [{ total: 0, pending: 0, revenue: 0 }] }))
      : Promise.resolve({ rows: [{ total: 0, pending: 0, revenue: 0 }] }),
    bizScopeIds.length
      ? db
          .query(
            `SELECT id, reference_code AS order_number, customer_name, title AS order_title, amount, COALESCE(fulfillment_status, status, 'Received') AS fulfillment_status, payment_status, created_at
             FROM platform_activities
             WHERE record_type = 'order'
               AND (business_id = ANY($1::int[]) OR institution_id = ANY($1::int[]) OR seller_user_id = $2)
             ORDER BY id DESC LIMIT 6`,
            [bizScopeIds, userId]
          )
          .catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    bizScopeIds.length
      ? db
          .query<{ total: number; fresh: number }>(
            `SELECT
               COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE LOWER(COALESCE(status,'new')) IN ('new','pending','open'))::int AS fresh
             FROM platform_activities
             WHERE record_type = 'enquiry'
               AND (business_id = ANY($1::int[]) OR institution_id = ANY($1::int[]) OR seller_user_id = $2)`,
            [bizScopeIds, userId]
          )
          .catch(() => ({ rows: [{ total: 0, fresh: 0 }] }))
      : Promise.resolve({ rows: [{ total: 0, fresh: 0 }] }),
    bizScopeIds.length
      ? db
          .query(
            `SELECT id, customer_name, customer_phone, customer_email, title, message, status, created_at
             FROM platform_activities
             WHERE record_type = 'enquiry'
               AND (business_id = ANY($1::int[]) OR institution_id = ANY($1::int[]) OR seller_user_id = $2)
             ORDER BY id DESC LIMIT 6`,
            [bizScopeIds, userId]
          )
          .catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    bizScopeIds.length
      ? db
          .query<{ total: number; pending: number; in_progress: number; completed: number }>(
            `SELECT
               COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE LOWER(COALESCE(status,'pending')) IN ('pending','todo'))::int AS pending,
               COUNT(*) FILTER (WHERE LOWER(COALESCE(status,'')) = 'in_progress')::int AS in_progress,
               COUNT(*) FILTER (WHERE LOWER(COALESCE(status,'')) IN ('completed','done'))::int AS completed
             FROM operations_tasks
             WHERE institution_id = ANY($1::int[])`,
            [bizScopeIds]
          )
          .catch(() => ({ rows: [{ total: 0, pending: 0, in_progress: 0, completed: 0 }] }))
      : Promise.resolve({ rows: [{ total: 0, pending: 0, in_progress: 0, completed: 0 }] }),
    bizScopeIds.length
      ? db
          .query(
            `SELECT id, title, status, urgency, deadline, logged_hours, assigned_employee_name, created_at
             FROM operations_tasks
             WHERE institution_id = ANY($1::int[])
             ORDER BY id DESC LIMIT 6`,
            [bizScopeIds]
          )
          .catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    bizScopeIds.length
      ? db
          .query<{ total: number }>(
            `SELECT COALESCE(SUM(amount), 0)::numeric AS total FROM finance_income_entries WHERE institution_id = ANY($1::int[]) AND COALESCE(transaction_status, '') <> 'cancelled'`,
            [bizScopeIds]
          )
          .catch(() => ({ rows: [{ total: 0 }] }))
      : Promise.resolve({ rows: [{ total: 0 }] }),
    bizScopeIds.length
      ? db
          .query<{ total: number }>(
            `SELECT COALESCE(SUM(amount), 0)::numeric AS total FROM finance_expense_entries WHERE institution_id = ANY($1::int[]) AND COALESCE(transaction_status, '') <> 'cancelled'`,
            [bizScopeIds]
          )
          .catch(() => ({ rows: [{ total: 0 }] }))
      : Promise.resolve({ rows: [{ total: 0 }] }),
    activeBizId
      ? db
          .query<{ total: number; avg: number }>(
            `SELECT COUNT(*)::int AS total, COALESCE(ROUND(AVG(rating)::numeric, 1), 0)::numeric AS avg FROM platform_reviews WHERE business_id = $1`,
            [activeBizId]
          )
          .catch(() => ({ rows: [{ total: 0, avg: 0 }] }))
      : Promise.resolve({ rows: [{ total: 0, avg: 0 }] }),
    activeBizId
      ? db
          .query<{ total: number }>(
            `SELECT COUNT(*)::int AS total FROM user_favorites WHERE entity_type = 'business' AND entity_id = $1`,
            [activeBizId]
          )
          .catch(() => ({ rows: [{ total: 0 }] }))
      : Promise.resolve({ rows: [{ total: 0 }] }),
    bizScopeIds.length
      ? db
          .query<{ month_label: string; bookings: number; orders: number; enquiries: number }>(
            `WITH buckets AS (
               SELECT
                 TO_CHAR(m, 'YYYY-MM') AS mkey,
                 TO_CHAR(m, 'Mon') AS month_label,
                 m
               FROM generate_series(
                 DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months',
                 DATE_TRUNC('month', CURRENT_DATE),
                 INTERVAL '1 month'
               ) AS m
             )
             SELECT
               b.month_label,
               COALESCE((
                 SELECT COUNT(*)::int FROM platform_activities pa
                 WHERE pa.record_type = 'booking'
                   AND (pa.business_id = ANY($1::int[]) OR pa.institution_id = ANY($1::int[]) OR pa.seller_user_id = $2)
                   AND TO_CHAR(DATE_TRUNC('month', pa.created_at), 'YYYY-MM') = b.mkey
               ), 0) AS bookings,
               COALESCE((
                 SELECT COUNT(*)::int FROM platform_activities pa
                 WHERE pa.record_type = 'order'
                   AND (pa.business_id = ANY($1::int[]) OR pa.institution_id = ANY($1::int[]) OR pa.seller_user_id = $2)
                   AND TO_CHAR(DATE_TRUNC('month', pa.created_at), 'YYYY-MM') = b.mkey
               ), 0) AS orders,
               COALESCE((
                 SELECT COUNT(*)::int FROM platform_activities pa
                 WHERE pa.record_type = 'enquiry'
                   AND (pa.business_id = ANY($1::int[]) OR pa.institution_id = ANY($1::int[]) OR pa.seller_user_id = $2)
                   AND TO_CHAR(DATE_TRUNC('month', pa.created_at), 'YYYY-MM') = b.mkey
               ), 0) AS enquiries
             FROM buckets b
             ORDER BY b.m ASC`,
            [bizScopeIds, userId]
          )
          .catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
  ]);

  const verticalCounts: Record<string, number> = {
    products: Number(productsRes.rows[0]?.count || 0),
    services: Number(servicesRes.rows[0]?.count || 0),
    courses: Number(coursesRes.rows[0]?.count || 0),
    jobs: Number(jobsRes.rows[0]?.count || 0),
    rooms: 0,
    properties: 0,
    vehicles: 0,
    events: 0,
    dishes: 0,
    places: 0,
  };
  for (const row of recordsVertRes.rows) {
    const code = String(row.vertical_code || "").toLowerCase();
    if (code === "hotels" || code === "room" || code === "rooms") verticalCounts.rooms += Number(row.count || 0);
    else if (code === "property" || code === "properties") verticalCounts.properties += Number(row.count || 0);
    else if (code === "vehicle" || code === "vehicles") verticalCounts.vehicles += Number(row.count || 0);
    else if (code === "event" || code === "events") verticalCounts.events += Number(row.count || 0);
    else if (code === "restaurants" || code === "dish" || code === "dishes") verticalCounts.dishes += Number(row.count || 0);
    else if (code === "places-to-visit" || code === "place" || code === "places") verticalCounts.places += Number(row.count || 0);
  }

  const totalIncome = Number(incomeRes.rows[0]?.total || 0);
  const totalExpense = Number(expenseRes.rows[0]?.total || 0);

  return {
    businesses,
    activeBusiness,
    isAcademic,
    branches: branchesRes.rows,
    metrics: {
      products: verticalCounts.products,
      services: verticalCounts.services,
      courses: verticalCounts.courses,
      jobs: verticalCounts.jobs,
      verticalCounts,
      staff: Number(staffRes.rows[0]?.count || 0),
      bookingsTotal: Number(bookingStatsRes.rows[0]?.total || 0),
      bookingsPending: Number(bookingStatsRes.rows[0]?.pending || 0),
      bookingsConfirmed: Number(bookingStatsRes.rows[0]?.confirmed || 0),
      bookingsValue: Number(bookingStatsRes.rows[0]?.value || 0),
      ordersTotal: Number(orderStatsRes.rows[0]?.total || 0),
      ordersPending: Number(orderStatsRes.rows[0]?.pending || 0),
      ordersRevenue: Number(orderStatsRes.rows[0]?.revenue || 0),
      enquiriesTotal: Number(enquiryStatsRes.rows[0]?.total || 0),
      enquiriesNew: Number(enquiryStatsRes.rows[0]?.fresh || 0),
      tasksTotal: Number(tasksStatsRes.rows[0]?.total || 0),
      tasksPending: Number(tasksStatsRes.rows[0]?.pending || 0),
      tasksInProgress: Number(tasksStatsRes.rows[0]?.in_progress || 0),
      tasksCompleted: Number(tasksStatsRes.rows[0]?.completed || 0),
      totalIncome,
      totalExpense,
      netCashflow: totalIncome - totalExpense,
      reviewsCount: Number(reviewsRes.rows[0]?.total || 0),
      avgRating: Number(reviewsRes.rows[0]?.avg || 0),
      favoritesCount: Number(favsRes.rows[0]?.total || 0),
    },
    recentBookings: recentBookingsRes.rows,
    recentOrders: recentOrdersRes.rows,
    recentEnquiries: recentEnquiriesRes.rows,
    recentTasks: recentTasksRes.rows,
    monthlyChart: monthlyTrendRes.rows,
  };
}

async function getStudentCards(userId: number, enrollment: StudentEnrollmentContext | null): Promise<StatCard[]> {
  if (!enrollment) return [
    { label: "Pending Assignments", value: "0", hint: "No active program" },
    { label: "This Month Attendance", value: "0 / 0", hint: "No active program" },
    { label: "Study Streak", value: "0", hint: "No active program" },
    { label: "New Messages", value: "0", hint: "No active program" },
  ];
  const monthDays = daysInCurrentMonth();
  const [pendingAssignments, attendance] = await Promise.all([
    db.query<{ count: number }>(
      `WITH student AS (
         SELECT id FROM student_profiles WHERE user_id = $1 LIMIT 1
       )
       SELECT COUNT(DISTINCT a.id)::int AS count
       FROM student
       INNER JOIN student_enrollments se
         ON se.student_id = student.id
        AND se.id = $2
        AND se.status = 'active'
        AND COALESCE(se.is_deleted, FALSE) = FALSE
       INNER JOIN institution_profiles institution
         ON institution.id = se.institution_id
        AND institution.is_active = TRUE
        AND COALESCE(institution.is_deleted, FALSE) = FALSE
       INNER JOIN assignments a
         ON a.institution_id = se.institution_id
        AND a.status = 'active'
        AND COALESCE(a.is_deleted, FALSE) = FALSE
       LEFT JOIN assignment_targets target ON target.assignment_id = a.id
       LEFT JOIN student_assignments sa
         ON sa.assignment_id = a.id
        AND sa.student_id = student.id
        AND sa.enrollment_id = se.id
       WHERE COALESCE(sa.status, 'pending') <> 'submitted'
         AND (
           target.target_type IS NULL
           OR target.target_type = 'INSTITUTION'
           OR (
             target.target_type = 'PROGRAM'
             AND (
               se.program_id = target.target_id
               OR se.class_category_id IN (
                 SELECT category_id
                 FROM program_categories
                 WHERE program_id = target.target_id
               )
             )
           )
           OR (
             target.target_type = 'SECTION'
             AND target.program_id IS NOT NULL
             AND se.program_id = target.program_id
             AND se.section_id = target.target_id
           )
           OR (target.target_type = 'STUDENT' AND target.target_id = student.id)
         )`,
      [userId, enrollment.id]
    ),
    db.query<{ present_days: number }>(
      `SELECT COUNT(DISTINCT asess.attendance_date)::int AS present_days
       FROM student_profiles sp
       INNER JOIN student_attendance sa ON sa.student_id = sp.id
       INNER JOIN attendance_sessions asess ON asess.id = sa.attendance_session_id
       INNER JOIN institution_profiles institution ON institution.id = asess.institution_id
       WHERE sp.user_id = $1
         AND asess.institution_id = $2
         AND asess.program_id = $3
         AND asess.academic_year_id = $4
         AND ($5::int IS NULL OR asess.section_id = $5)
         AND sa.status = 'PRESENT'
         AND COALESCE(sa.is_deleted, FALSE) = FALSE
         AND COALESCE(asess.is_deleted, FALSE) = FALSE
         AND institution.is_active = TRUE
         AND COALESCE(institution.is_deleted, FALSE) = FALSE
         AND asess.attendance_date >= date_trunc('month', CURRENT_DATE)
         AND asess.attendance_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'`,
      [userId, enrollment.institution_id, enrollment.program_id, enrollment.academic_year_id, enrollment.section_id]
    ),
  ]);

  const presentDays = Number(attendance.rows[0]?.present_days ?? 0);
  return [
    { label: "Pending Assignments", value: formatNumber(pendingAssignments.rows[0]?.count), hint: "Still to submit" },
    { label: "This Month Attendance", value: `${presentDays} / ${monthDays}`, hint: "Present days this month" },
    { label: "Study Streak", value: "5", hint: "Course progress" },
    { label: "New Messages", value: "3", hint: "Notifications" },
  ];
}

async function getParentCards(parentUserId: number, requestedStudentId: number | null): Promise<StatCard[]> {
  const childResult = await db.query<{
    student_id: number;
    student_name: string;
  }>(
    `
      SELECT DISTINCT ON (sp.id)
        sp.id AS student_id,
        student.full_name AS student_name
      FROM student_guardians sg
      INNER JOIN student_profiles sp
        ON sp.id = sg.student_id
      INNER JOIN users student
        ON student.id = sp.user_id
       AND student.is_active = TRUE
       AND COALESCE(student.is_deleted, FALSE) = FALSE
      WHERE sg.guardian_user_id = $1
        AND COALESCE(sg.is_deleted, FALSE) = FALSE
        AND ($2::int IS NULL OR sp.id = $2)
      ORDER BY sp.id, sg.is_primary DESC, sg.id ASC
      LIMIT 1
    `,
    [parentUserId, requestedStudentId]
  );

  const child = childResult.rows[0];
  if (!child) {
    return [
      { label: "Children", value: "0", hint: "No linked student profiles" },
      { label: "Pending Assignments", value: "0", hint: "No active child selected" },
      { label: "This Month Attendance", value: "0 / 0", hint: "No active child selected" },
      { label: "Open Support Tickets", value: "0", hint: "Waiting on support" },
    ];
  }

  const monthDays = daysInCurrentMonth();
  const [pendingAssignments, attendance, openTickets] = await Promise.all([
    db.query<{ count: number }>(
      `SELECT COUNT(DISTINCT a.id)::int AS count
       FROM student_enrollments se
       INNER JOIN institution_profiles institution
         ON institution.id = se.institution_id
        AND institution.is_active = TRUE
        AND COALESCE(institution.is_deleted, FALSE) = FALSE
       INNER JOIN assignments a
         ON a.institution_id = se.institution_id
        AND a.status = 'active'
        AND COALESCE(a.is_deleted, FALSE) = FALSE
       LEFT JOIN assignment_targets target ON target.assignment_id = a.id
       LEFT JOIN student_assignments sa
         ON sa.assignment_id = a.id
        AND sa.student_id = se.student_id
       WHERE se.student_id = $1
         AND se.status = 'active'
         AND COALESCE(se.is_deleted, FALSE) = FALSE
         AND COALESCE(sa.status, 'pending') <> 'submitted'
         AND (
           target.target_type IS NULL
           OR target.target_type = 'INSTITUTION'
           OR (
             target.target_type = 'PROGRAM'
             AND (
               se.program_id = target.target_id
               OR se.class_category_id IN (
                 SELECT category_id
                 FROM program_categories
                 WHERE program_id = target.target_id
               )
             )
           )
           OR (
             target.target_type = 'SECTION'
             AND target.program_id IS NOT NULL
             AND se.program_id = target.program_id
             AND se.section_id = target.target_id
           )
           OR (target.target_type = 'STUDENT' AND target.target_id = se.student_id)
         )`,
      [child.student_id]
    ),
    db.query<{ present_days: number }>(
      `SELECT COUNT(DISTINCT asess.attendance_date)::int AS present_days
       FROM student_attendance sa
       INNER JOIN attendance_sessions asess ON asess.id = sa.attendance_session_id
       INNER JOIN institution_profiles institution ON institution.id = asess.institution_id
       WHERE sa.student_id = $1
         AND sa.status = 'PRESENT'
         AND COALESCE(sa.is_deleted, FALSE) = FALSE
         AND COALESCE(asess.is_deleted, FALSE) = FALSE
         AND institution.is_active = TRUE
         AND COALESCE(institution.is_deleted, FALSE) = FALSE
         AND asess.attendance_date >= date_trunc('month', CURRENT_DATE)
         AND asess.attendance_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'`,
      [child.student_id]
    ),
    db.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM support_tickets ticket
       WHERE ticket.created_by = $1
         AND LOWER(ticket.status) NOT IN ('closed', 'resolved')
         AND COALESCE(ticket.is_deleted, FALSE) = FALSE`,
      [parentUserId]
    ),
  ]);

  const presentDays = Number(attendance.rows[0]?.present_days ?? 0);
  return [
    { label: "Selected Child", value: child.student_name, hint: "Active child profile" },
    { label: "Pending Assignments", value: formatNumber(pendingAssignments.rows[0]?.count), hint: "Still to submit" },
    { label: "This Month Attendance", value: `${presentDays} / ${monthDays}`, hint: "Present days this month" },
    { label: "Open Support Tickets", value: formatNumber(openTickets.rows[0]?.count), hint: "Waiting on support" },
  ];
}

export async function GET(req: Request) {
  try {
    const currentUser = await getAuthenticatedUser(req);
    const isCust = isCustomerUser(currentUser);
    const isStaff = isStaffUser(currentUser);
    const dashboardPermission = isCust
      ? "dashboard.view"
      : isStudent(currentUser)
        ? "student.dashboard.view"
        : isParent(currentUser)
          ? "parent.dashboard.view"
          : (isTeacher(currentUser) || isStaff)
            ? "teacher.dashboard.view"
            : "dashboard.view";
    if (!isCust && !hasPermission(currentUser, dashboardPermission)) {
      return NextResponse.json({
        role: isCust ? "customer" : "guest",
        cards: [],
        notifications: [],
        actionRequired: [],
        latestRecords: [],
      });
    }
    const url = new URL(req.url);
    const requestedChildId = Number(url.searchParams.get("childStudentId"));
    const childStudentId = Number.isInteger(requestedChildId) && requestedChildId > 0
      ? requestedChildId
      : null;
    const reqBizRaw = Number(url.searchParams.get("businessId"));
    const requestedBusinessId = Number.isInteger(reqBizRaw) && reqBizRaw > 0 ? reqBizRaw : null;
    const reqInstRaw = Number(url.searchParams.get("institutionId"));
    const requestedInstitutionId = Number.isInteger(reqInstRaw) && reqInstRaw > 0 ? reqInstRaw : null;
    const allowedInstitutionIds = getAllowedInstitutionIds(currentUser) ?? [];
    const notificationService = new NotificationService(db);
    const studentEnrollment = isStudent(currentUser)
      ? await resolveStudentEnrollmentContext(db, req, currentUser.id)
      : null;

    let institutionDetails: Awaited<ReturnType<typeof getInstitutionDashboardDetails>> | null = null;
    let sellerSummary: Awaited<ReturnType<typeof getSellerWorkspaceSummary>> | null = null;
    if (!isCust && !isPlatformAdminUser(currentUser) && !isStudent(currentUser) && !isParent(currentUser)) {
      sellerSummary = await getSellerWorkspaceSummary(
        currentUser,
        requestedBusinessId,
        requestedInstitutionId,
        allowedInstitutionIds
      );
      if (isInstitutionAdmin(currentUser) || sellerSummary.isAcademic) {
        institutionDetails = await getInstitutionDashboardDetails(allowedInstitutionIds);
      }
    }

    const cardsPromise = isPlatformAdminUser(currentUser)
      ? getPlatformCards()
      : isCust
        ? Promise.resolve([])
        : sellerSummary
          ? Promise.resolve(
              institutionDetails?.cards || [
                { label: "Team & Staff", value: formatNumber(sellerSummary.metrics.staff), hint: "Active staff members" },
                { label: "Active Work Tasks", value: formatNumber(sellerSummary.metrics.tasksTotal), hint: "Operations tasks" },
                { label: "Bookings & Orders", value: formatNumber(sellerSummary.metrics.bookingsTotal + sellerSummary.metrics.ordersTotal), hint: "Total customer commerce" },
                { label: "Open Enquiries", value: formatNumber(sellerSummary.metrics.enquiriesTotal), hint: "Incoming leads" },
              ]
            )
          : isStudent(currentUser)
            ? getStudentCards(currentUser.id, studentEnrollment)
            : isParent(currentUser)
              ? getParentCards(currentUser.id, childStudentId)
              : (isTeacher(currentUser) || isStaff)
                ? getTeacherCards(currentUser.id, allowedInstitutionIds)
                : Promise.resolve([]);

    const [cards, notifications] = await Promise.all([
      cardsPromise,
      notificationService.listForUser(currentUser.id, 5),
    ]);

    return NextResponse.json({
      role: isPlatformAdminUser(currentUser)
        ? "platform_admin"
        : isInstitutionAdmin(currentUser)
          ? "institution_admin"
          : isCust
            ? "customer"
            : isStudent(currentUser)
              ? "student"
              : isParent(currentUser)
                ? "parent"
                : (isTeacher(currentUser) || isStaff)
                  ? "teacher"
                  : "admin",
      cards,
      notifications: notifications.items,
      sellerSummary,
      institutions: institutionDetails?.institutions || [],
      branches: institutionDetails?.branches || [],
      programs: institutionDetails?.programs || [],
      actionRequired: institutionDetails?.actionRequired || {
        pendingEnquiries: [],
        unverifiedDocuments: [],
        openTickets: [],
      },
      latestRecords: institutionDetails?.latestRecords || {
        recentAdmissions: [],
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load dashboard";
    return NextResponse.json({ error: message }, { status: getStatus(message) });
  }
}
