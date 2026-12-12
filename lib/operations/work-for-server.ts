import { isPlatformAdminUser } from "@/lib/auth/permissions";
import {
  normalizePhoneDigits,
  type UserWorkForIdentity,
  type WorkForPerson,
} from "./work-for-helpers";

const NON_STAFF_ROLES = new Set([
  "client",
  "vendor",
  "patient",
  "student",
  "parent",
  "guardian",
  "driver",
  "guest",
  "user",
]);

export async function fetchBusinessWorkForPeople(
  db: any,
  institutionId: number | null,
  includeAllForPlatform: boolean = false
): Promise<{ people: WorkForPerson[]; clientsOnly: any[] }> {
  const instParam = includeAllForPlatform && !institutionId ? null : (institutionId || -1);

  const [clientsRes, vendorsRes, patientsRes, studentsRes] = await Promise.all([
    db
      .query(
        `SELECT c.id, c.name, c.company_name, c.email, c.phone, c.contact_person,
                c.client_type, c.institution_id,
                COALESCE(c.user_id, u.id) AS resolved_user_id
         FROM clients c
         LEFT JOIN LATERAL (
           SELECT id FROM users u
           WHERE COALESCE(u.is_deleted, FALSE) = FALSE
             AND (
               (c.email IS NOT NULL AND TRIM(c.email) <> '' AND LOWER(u.email) = LOWER(TRIM(c.email)))
               OR (c.phone IS NOT NULL AND REGEXP_REPLACE(c.phone, '\\D', '', 'g') <> ''
                   AND RIGHT(REGEXP_REPLACE(COALESCE(u.phone, ''), '\\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE(c.phone, '\\D', '', 'g'), 10))
             )
           ORDER BY u.id ASC LIMIT 1
         ) u ON c.user_id IS NULL
         WHERE (c.status = 'active' OR c.status IS NULL)
           AND ($1::int IS NULL OR c.institution_id = $1::int)
         ORDER BY COALESCE(NULLIF(TRIM(c.company_name), ''), c.name) ASC`,
        [instParam]
      )
      .catch(() => ({ rows: [] as any[] })),

    db
      .query(
        `SELECT v.id, v.name, v.company_name, v.email, v.phone, v.contact_person,
                COALESCE(NULLIF(TRIM(v.vendor_type), ''), NULLIF(TRIM(v.category), ''), 'Vendor') AS sub_type,
                v.institution_id,
                u.id AS resolved_user_id
         FROM vendors v
         LEFT JOIN LATERAL (
           SELECT id FROM users u
           WHERE COALESCE(u.is_deleted, FALSE) = FALSE
             AND (
               (v.email IS NOT NULL AND TRIM(v.email) <> '' AND LOWER(u.email) = LOWER(TRIM(v.email)))
               OR (v.phone IS NOT NULL AND REGEXP_REPLACE(v.phone, '\\D', '', 'g') <> ''
                   AND RIGHT(REGEXP_REPLACE(COALESCE(u.phone, ''), '\\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE(v.phone, '\\D', '', 'g'), 10))
             )
           ORDER BY u.id ASC LIMIT 1
         ) u ON TRUE
         WHERE (v.status = 'active' OR v.status IS NULL)
           AND ($1::int IS NULL OR v.institution_id = $1::int)
         ORDER BY COALESCE(NULLIF(TRIM(v.company_name), ''), v.name) ASC`,
        [instParam]
      )
      .catch(() => ({ rows: [] as any[] })),

    db
      .query(
        `SELECT pt.id, br.title AS name, pt.email, pt.phone, pt.patient_identifier,
                COALESCE(br.institution_id, bp.institution_profile_id) AS institution_id,
                br.business_id,
                u.id AS resolved_user_id
         FROM patients pt
         INNER JOIN business_records br ON br.id = pt.record_id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         LEFT JOIN LATERAL (
           SELECT id FROM users u
           WHERE COALESCE(u.is_deleted, FALSE) = FALSE
             AND (
               (pt.email IS NOT NULL AND TRIM(pt.email) <> '' AND LOWER(u.email) = LOWER(TRIM(pt.email)))
               OR (pt.phone IS NOT NULL AND REGEXP_REPLACE(pt.phone, '\\D', '', 'g') <> ''
                   AND RIGHT(REGEXP_REPLACE(COALESCE(u.phone, ''), '\\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE(pt.phone, '\\D', '', 'g'), 10))
             )
           ORDER BY u.id ASC LIMIT 1
         ) u ON TRUE
         WHERE COALESCE(br.is_deleted, FALSE) = FALSE
           AND COALESCE(br.is_active, TRUE) = TRUE
           AND (
             $1::int IS NULL
             OR br.institution_id = $1::int
             OR bp.institution_profile_id = $1::int
             OR br.business_id = $1::int
           )
         ORDER BY br.title ASC`,
        [instParam]
      )
      .catch(() => ({ rows: [] as any[] })),

    db
      .query(
        `SELECT st.id, br.title AS name, st.email, st.contact_number AS phone, st.admission_number,
                st.guardian_name,
                COALESCE(br.institution_id, bp.institution_profile_id) AS institution_id,
                br.business_id,
                u.id AS resolved_user_id
         FROM students st
         INNER JOIN business_records br ON br.id = st.record_id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         LEFT JOIN LATERAL (
           SELECT id FROM users u
           WHERE COALESCE(u.is_deleted, FALSE) = FALSE
             AND (
               (st.email IS NOT NULL AND TRIM(st.email) <> '' AND LOWER(u.email) = LOWER(TRIM(st.email)))
               OR (st.contact_number IS NOT NULL AND REGEXP_REPLACE(st.contact_number, '\\D', '', 'g') <> ''
                   AND RIGHT(REGEXP_REPLACE(COALESCE(u.phone, ''), '\\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE(st.contact_number, '\\D', '', 'g'), 10))
             )
           ORDER BY u.id ASC LIMIT 1
         ) u ON TRUE
         WHERE COALESCE(br.is_deleted, FALSE) = FALSE
           AND COALESCE(br.is_active, TRUE) = TRUE
           AND (
             $1::int IS NULL
             OR br.institution_id = $1::int
             OR bp.institution_profile_id = $1::int
             OR br.business_id = $1::int
           )
         ORDER BY br.title ASC`,
        [instParam]
      )
      .catch(() => ({ rows: [] as any[] })),
  ]);

  const people: WorkForPerson[] = [];

  for (const r of clientsRes.rows) {
    people.push({
      id: r.id,
      entity_type: "client",
      entity_id: Number(r.id),
      work_for_key: `client:${r.id}`,
      user_id: r.resolved_user_id ? Number(r.resolved_user_id) : null,
      name: r.name || r.company_name || `Client #${r.id}`,
      company_name: r.company_name || null,
      email: r.email || null,
      phone: r.phone || null,
      contact_person: r.contact_person || null,
      client_type: r.client_type ? `${r.client_type} (Client)` : "Client",
      institution_id: r.institution_id ? Number(r.institution_id) : null,
    });
  }

  for (const r of vendorsRes.rows) {
    people.push({
      id: r.id,
      entity_type: "vendor",
      entity_id: Number(r.id),
      work_for_key: `vendor:${r.id}`,
      user_id: r.resolved_user_id ? Number(r.resolved_user_id) : null,
      name: r.name || r.company_name || `Vendor #${r.id}`,
      company_name: r.company_name || null,
      email: r.email || null,
      phone: r.phone || null,
      contact_person: r.contact_person || null,
      client_type: r.sub_type || "Vendor",
      institution_id: r.institution_id ? Number(r.institution_id) : null,
    });
  }

  for (const r of patientsRes.rows) {
    people.push({
      id: r.id,
      entity_type: "patient",
      entity_id: Number(r.id),
      work_for_key: `patient:${r.id}`,
      user_id: r.resolved_user_id ? Number(r.resolved_user_id) : null,
      name: r.name || `Patient #${r.id}`,
      company_name: r.patient_identifier ? `Patient (${r.patient_identifier})` : null,
      email: r.email || null,
      phone: r.phone || null,
      client_type: "Patient",
      institution_id: r.institution_id ? Number(r.institution_id) : null,
      business_id: r.business_id ? Number(r.business_id) : null,
    });
  }

  for (const r of studentsRes.rows) {
    people.push({
      id: r.id,
      entity_type: "student",
      entity_id: Number(r.id),
      work_for_key: `student:${r.id}`,
      user_id: r.resolved_user_id ? Number(r.resolved_user_id) : null,
      name: r.name || `Student #${r.id}`,
      company_name: r.admission_number ? `Student (${r.admission_number})` : null,
      email: r.email || null,
      phone: r.phone || null,
      contact_person: r.guardian_name || null,
      client_type: "Student",
      institution_id: r.institution_id ? Number(r.institution_id) : null,
      business_id: r.business_id ? Number(r.business_id) : null,
    });
  }

  return {
    people,
    clientsOnly: clientsRes.rows,
  };
}

export async function resolveUserWorkForIdentity(
  db: any,
  user: any
): Promise<{
  identity: UserWorkForIdentity;
  matchedInstitutionIds: number[];
}> {
  const userId = Number(user?.id || 0);
  const email = String(user?.email || "").toLowerCase().trim();
  const phone = normalizePhoneDigits(user?.phone || "");

  const clientIds: number[] = [];
  const vendorIds: number[] = [];
  const patientIds: number[] = [];
  const studentIds: number[] = [];
  const names = new Set<string>();
  const instSet = new Set<number>();

  if (user?.full_name) names.add(String(user.full_name).toLowerCase().trim());
  if ((user as any)?.name) names.add(String((user as any).name).toLowerCase().trim());

  if (!userId && !email && !phone) {
    return {
      identity: { userId: 0, email: "", phone: "", clientIds, vendorIds, patientIds, studentIds, names: [] },
      matchedInstitutionIds: [],
    };
  }

  const [cRes, vRes, pRes, sRes] = await Promise.all([
    db
      .query(
        `SELECT id, name, company_name, institution_id
         FROM clients
         WHERE user_id = $1::int
            OR ($2::text <> '' AND email IS NOT NULL AND LOWER(TRIM(email)) = $2::text)
            OR ($3::text <> '' AND phone IS NOT NULL AND RIGHT(REGEXP_REPLACE(phone, '\\D', '', 'g'), 10) = $3::text)`,
        [userId, email, phone]
      )
      .catch(() => ({ rows: [] as any[] })),

    db
      .query(
        `SELECT id, name, company_name, institution_id
         FROM vendors
         WHERE ($1::text <> '' AND email IS NOT NULL AND LOWER(TRIM(email)) = $1::text)
            OR ($2::text <> '' AND phone IS NOT NULL AND RIGHT(REGEXP_REPLACE(phone, '\\D', '', 'g'), 10) = $2::text)`,
        [email, phone]
      )
      .catch(() => ({ rows: [] as any[] })),

    db
      .query(
        `SELECT pt.id, br.title AS name, COALESCE(br.institution_id, bp.institution_profile_id) AS institution_id
         FROM patients pt
         INNER JOIN business_records br ON br.id = pt.record_id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         WHERE COALESCE(br.is_deleted, FALSE) = FALSE
           AND (
             ($1::text <> '' AND pt.email IS NOT NULL AND LOWER(TRIM(pt.email)) = $1::text)
             OR ($2::text <> '' AND pt.phone IS NOT NULL AND RIGHT(REGEXP_REPLACE(pt.phone, '\\D', '', 'g'), 10) = $2::text)
           )`,
        [email, phone]
      )
      .catch(() => ({ rows: [] as any[] })),

    db
      .query(
        `SELECT st.id, br.title AS name, COALESCE(br.institution_id, bp.institution_profile_id) AS institution_id
         FROM students st
         INNER JOIN business_records br ON br.id = st.record_id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         WHERE COALESCE(br.is_deleted, FALSE) = FALSE
           AND (
             ($1::text <> '' AND st.email IS NOT NULL AND LOWER(TRIM(st.email)) = $1::text)
             OR ($2::text <> '' AND st.contact_number IS NOT NULL AND RIGHT(REGEXP_REPLACE(st.contact_number, '\\D', '', 'g'), 10) = $2::text)
           )`,
        [email, phone]
      )
      .catch(() => ({ rows: [] as any[] })),
  ]);

  for (const r of cRes.rows) {
    clientIds.push(Number(r.id));
    if (r.name) names.add(String(r.name).toLowerCase().trim());
    if (r.company_name) names.add(String(r.company_name).toLowerCase().trim());
    if (Number(r.institution_id) > 0) instSet.add(Number(r.institution_id));
  }
  for (const r of vRes.rows) {
    vendorIds.push(Number(r.id));
    if (r.name) names.add(String(r.name).toLowerCase().trim());
    if (r.company_name) names.add(String(r.company_name).toLowerCase().trim());
    if (Number(r.institution_id) > 0) instSet.add(Number(r.institution_id));
  }
  for (const r of pRes.rows) {
    patientIds.push(Number(r.id));
    if (r.name) names.add(String(r.name).toLowerCase().trim());
    if (Number(r.institution_id) > 0) instSet.add(Number(r.institution_id));
  }
  for (const r of sRes.rows) {
    studentIds.push(Number(r.id));
    if (r.name) names.add(String(r.name).toLowerCase().trim());
    if (Number(r.institution_id) > 0) instSet.add(Number(r.institution_id));
  }

  return {
    identity: {
      userId,
      email,
      phone,
      clientIds: Array.from(new Set(clientIds)),
      vendorIds: Array.from(new Set(vendorIds)),
      patientIds: Array.from(new Set(patientIds)),
      studentIds: Array.from(new Set(studentIds)),
      names: Array.from(names),
    },
    matchedInstitutionIds: Array.from(instSet),
  };
}

export async function enrichWorkForAssigneesWithUserIds(
  db: any,
  items: any[]
): Promise<any[]> {
  if (!Array.isArray(items) || items.length === 0) return [];
  const enriched: any[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    let resolvedUserId: number | null =
      raw.user_id && Number.isInteger(Number(raw.user_id)) && Number(raw.user_id) > 0
        ? Number(raw.user_id)
        : null;

    const entityType = String(raw.entity_type || "client").toLowerCase();
    const entityId = Number(raw.entity_id ?? raw.id);
    const email = String(raw.email || "").trim().toLowerCase();
    const phoneDigits = normalizePhoneDigits(raw.phone);

    if (!resolvedUserId && entityType === "client" && Number.isInteger(entityId) && entityId > 0) {
      const cRes = await db
        .query(`SELECT user_id FROM clients WHERE id = $1 LIMIT 1`, [entityId])
        .catch(() => ({ rows: [] as any[] }));
      if (cRes.rows[0]?.user_id) {
        resolvedUserId = Number(cRes.rows[0].user_id);
      }
    }

    if (!resolvedUserId && (email || phoneDigits)) {
      const uRes = await db
        .query(
          `SELECT id FROM users
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND (
               ($1 <> '' AND LOWER(email) = $1)
               OR ($2 <> '' AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = $2)
             )
           ORDER BY id ASC LIMIT 1`,
          [email, phoneDigits]
        )
        .catch(() => ({ rows: [] as any[] }));
      if (uRes.rows[0]?.id) {
        resolvedUserId = Number(uRes.rows[0].id);
      }
    }

    enriched.push({
      ...raw,
      ...(resolvedUserId ? { user_id: resolvedUserId } : {}),
    });
  }
  return enriched;
}

export async function checkIsBusinessStaffMember(
  db: any,
  user: any,
  targetInstId: number | null
): Promise<{ isStaffOfTargetOrg: boolean; staffInstIds: number[] }> {
  if (!user?.id) return { isStaffOfTargetOrg: false, staffInstIds: [] };
  if (isPlatformAdminUser(user) || Boolean((user as any)?.is_super_admin)) {
    return { isStaffOfTargetOrg: true, staffInstIds: targetInstId ? [targetInstId] : [] };
  }

  const uid = Number(user.id);
  const staffInstSet = new Set<number>();

  // Check in-token memberships first for staff roles
  if (Array.isArray(user.memberships)) {
    for (const m of user.memberships) {
      const code = String(m?.role_code || m?.role || "").toLowerCase().trim();
      const mid = Number(m?.institution_id);
      if (Number.isInteger(mid) && mid > 0 && (!code || !NON_STAFF_ROLES.has(code))) {
        staffInstSet.add(mid);
      }
    }
  }

  const [bpRes, ppRes, ipRes, imRes, upRes] = await Promise.all([
    db
      .query(
        `SELECT COALESCE(institution_profile_id, id) AS inst_id FROM business_profiles WHERE user_id = $1::int AND COALESCE(is_active, TRUE) = TRUE`,
        [uid]
      )
      .catch(() => ({ rows: [] as any[] })),
    db
      .query(
        `SELECT COALESCE(institution_profile_id, id) AS inst_id FROM professional_profiles WHERE user_id = $1::int AND COALESCE(is_active, TRUE) = TRUE`,
        [uid]
      )
      .catch(() => ({ rows: [] as any[] })),
    db
      .query(
        `SELECT id FROM institution_profiles WHERE created_by = $1::int AND COALESCE(is_deleted, FALSE) = FALSE`,
        [uid]
      )
      .catch(() => ({ rows: [] as any[] })),
    db
      .query(
        `SELECT im.institution_id,
                LOWER(COALESCE(r.code, r_u.code, '')) AS role_code
         FROM institution_memberships im
         LEFT JOIN roles r ON r.id = im.role_id
         LEFT JOIN LATERAL (
           SELECT r2.code FROM user_roles ur2
           JOIN roles r2 ON r2.id = ur2.role_id
           WHERE ur2.user_id = im.user_id
           ORDER BY CASE WHEN LOWER(r2.code) IN ('client','vendor','patient','student','parent','guardian','driver','guest','user') THEN 1 ELSE 0 END ASC
           LIMIT 1
         ) r_u ON im.role_id IS NULL
         WHERE im.user_id = $1::int AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE`,
        [uid]
      )
      .catch(() => ({ rows: [] as any[] })),
    db
      .query(
        `SELECT up.under_institution_id, LOWER(COALESCE(r.code, '')) AS role_code
         FROM user_profiles up
         LEFT JOIN user_roles ur ON ur.user_id = up.user_id
         LEFT JOIN roles r ON r.id = ur.role_id
         WHERE up.user_id = $1::int AND up.under_institution_id IS NOT NULL`,
        [uid]
      )
      .catch(() => ({ rows: [] as any[] })),
  ]);

  for (const r of bpRes.rows) {
    const n = Number(r.inst_id);
    if (Number.isInteger(n) && n > 0) staffInstSet.add(n);
  }
  for (const r of ppRes.rows) {
    const n = Number(r.inst_id);
    if (Number.isInteger(n) && n > 0) staffInstSet.add(n);
  }
  for (const r of ipRes.rows) {
    const n = Number(r.id);
    if (Number.isInteger(n) && n > 0) staffInstSet.add(n);
  }
  for (const r of imRes.rows) {
    const n = Number(r.institution_id);
    const code = String(r.role_code || "").toLowerCase().trim();
    if (Number.isInteger(n) && n > 0 && !NON_STAFF_ROLES.has(code)) {
      staffInstSet.add(n);
    }
  }
  for (const r of upRes.rows) {
    const n = Number(r.under_institution_id);
    const code = String(r.role_code || "").toLowerCase().trim();
    if (Number.isInteger(n) && n > 0 && code && !NON_STAFF_ROLES.has(code)) {
      staffInstSet.add(n);
    }
  }

  const staffInstIds = Array.from(staffInstSet);
  const isStaffOfTargetOrg = targetInstId
    ? staffInstIds.includes(Number(targetInstId))
    : staffInstIds.length > 0;

  return { isStaffOfTargetOrg, staffInstIds };
}
