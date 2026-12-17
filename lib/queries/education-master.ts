import { db } from "@/lib/db/db";
import { ensureEducationMasterSchema } from "@/lib/db/ensure-education-master-schema";

export type ListParams = {
  search?: string;
  status?: string;
  filter1?: string;
  filter2?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  page?: number;
  limit?: number;
};

function makeSlug(text: string): string {
  return (
    String(text || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || `item-${Date.now()}`
  );
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || v === "none") return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function strOrNull(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

function sanitizePaging(params: ListParams) {
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(params.limit) || 20));
  const offset = (page - 1) * limit;
  const search = (params.search || "").trim();
  const status = (params.status || "all").trim();
  const filter1 = (params.filter1 || "all").trim();
  const filter2 = (params.filter2 || "all").trim();
  const sortDir: "ASC" | "DESC" = params.sortDir === "desc" ? "DESC" : "ASC";
  return { page, limit, offset, search, status, filter1, filter2, sortDir };
}

function statusCondition(colPrefix: string, status: string, hasArchive = true): string {
  if (status === "active") {
    return hasArchive
      ? `${colPrefix}is_active = TRUE AND COALESCE(${colPrefix}is_archived, FALSE) = FALSE`
      : `${colPrefix}is_active = TRUE`;
  }
  if (status === "inactive") {
    return hasArchive
      ? `${colPrefix}is_active = FALSE AND COALESCE(${colPrefix}is_archived, FALSE) = FALSE`
      : `${colPrefix}is_active = FALSE`;
  }
  if (status === "archived" && hasArchive) {
    return `COALESCE(${colPrefix}is_archived, FALSE) = TRUE`;
  }
  return hasArchive ? `COALESCE(${colPrefix}is_archived, FALSE) = FALSE` : `TRUE`;
}

export async function listEducationSectionRecords(section: string, params: ListParams = {}) {
  await ensureEducationMasterSchema(db);
  const { page, limit, offset, search, status, filter1, filter2, sortDir } = sanitizePaging(params);
  const sortKey = params.sortBy || "";

  let dataSql = "";
  let countSql = "";
  let values: any[] = [];

  switch (section) {
    case "education-systems": {
      const sortCol = ({ id: "id", name: "name", code: "code", system_scope: "system_scope" } as Record<string, string>)[sortKey] || "id";
      const where = `WHERE ${statusCondition("", status)}
        AND ($1 = '' OR name ILIKE '%' || $1 || '%' OR COALESCE(code, '') ILIKE '%' || $1 || '%' OR id::text = $1)
        AND ($2 = 'all' OR system_scope = $2)`;
      values = [search, filter1];
      dataSql = `
        SELECT es.*,
          (SELECT COUNT(*)::int FROM boards b WHERE b.education_system_id = es.id AND COALESCE(b.is_deleted, FALSE) = FALSE) AS boards_count,
          (SELECT COUNT(*)::int FROM curriculums c WHERE c.education_system_id = es.id) AS curriculums_count
        FROM education_systems es
        ${where.replace(/is_active|is_archived|system_scope|name|code|id/g, (m) => `es.${m}`)}
        ORDER BY es.${sortCol} ${sortDir}
        LIMIT $3 OFFSET $4`;
      countSql = `SELECT COUNT(*)::int AS total FROM education_systems ${where}`;
      break;
    }

    case "education-boards": {
      const sortCol = ({ id: "b.id", name: "b.name", board_type: "b.board_type", state: "b.state" } as Record<string, string>)[sortKey] || "b.name";
      const where = `WHERE COALESCE(b.is_deleted, FALSE) = FALSE
        AND ${statusCondition("b.", status)}
        AND ($1 = '' OR b.name ILIKE '%' || $1 || '%' OR COALESCE(b.slug, '') ILIKE '%' || $1 || '%' OR b.id::text = $1)
        AND ($2 = 'all' OR COALESCE(b.board_type, 'state') = $2)
        AND ($3 = 'all' OR b.education_system_id::text = $3)`;
      values = [search, filter1, filter2];
      dataSql = `
        SELECT b.*, es.name AS education_system_name,
          (SELECT COUNT(*)::int FROM category_boards cb WHERE cb.board_id = b.id) AS mapped_classes_count,
          (SELECT COUNT(*)::int FROM master_courses mc WHERE mc.board_id = b.id AND COALESCE(mc.is_deleted, FALSE) = FALSE) AS courses_count
        FROM boards b
        LEFT JOIN education_systems es ON es.id = b.education_system_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $4 OFFSET $5`;
      countSql = `SELECT COUNT(*)::int AS total FROM boards b ${where}`;
      break;
    }

    case "universities": {
      const sortCol = ({ id: "u.id", name: "u.name", university_type: "u.university_type", state: "u.state", country: "u.country" } as Record<string, string>)[sortKey] || "u.name";
      const where = `WHERE COALESCE(u.is_deleted, FALSE) = FALSE
        AND ${statusCondition("u.", status)}
        AND ($1 = '' OR u.name ILIKE '%' || $1 || '%' OR COALESCE(u.code, '') ILIKE '%' || $1 || '%' OR COALESCE(u.city, '') ILIKE '%' || $1 || '%' OR u.id::text = $1)
        AND ($2 = 'all' OR COALESCE(u.university_type, '') = $2)
        AND ($3 = 'all' OR COALESCE(u.country, 'India') = $3)`;
      values = [search, filter1, filter2];
      dataSql = `
        SELECT u.*, es.name AS education_system_name,
          (SELECT COUNT(*)::int FROM master_courses mc WHERE mc.university_id = u.id AND COALESCE(mc.is_deleted, FALSE) = FALSE) AS courses_count
        FROM universities u
        LEFT JOIN education_systems es ON es.id = u.education_system_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $4 OFFSET $5`;
      countSql = `SELECT COUNT(*)::int AS total FROM universities u ${where}`;
      break;
    }

    case "schools-colleges": {
      const sortCol = ({ id: "ip.id", name: "ip.name", city: "l.city", state: "l.state" } as Record<string, string>)[sortKey] || "ip.name";
      const where = `WHERE COALESCE(ip.is_deleted, FALSE) = FALSE
        AND it.name IN ('School', 'College', 'University', 'Institute', 'Coaching Center', 'Education & Coaching')
        AND ${statusCondition("ip.", status)}
        AND ($1 = '' OR ip.name ILIKE '%' || $1 || '%' OR COALESCE(l.city, '') ILIKE '%' || $1 || '%' OR ip.id::text = $1)
        AND ($2 = 'all' OR it.name = $2)
        AND ($3 = 'all' OR COALESCE(ist.name, 'Unspecified') = $3)`;
      values = [search, filter1, filter2];
      dataSql = `
        SELECT ip.id, ip.name, ip.slug, ip.email, ip.phone, ip.website, ip.established_year,
          COALESCE(ip.is_active, TRUE) AS is_active, COALESCE(ip.is_archived, FALSE) AS is_archived,
          ip.board_id, b.name AS board_name,
          it.name AS institution_type, ist.name AS institution_subtype,
          l.city, l.state, l.country, ip.created_at
        FROM institution_profiles ip
        JOIN institution_types it ON it.id = ip.institution_type_id
        LEFT JOIN institution_subtypes ist ON ist.id = ip.institution_subtype_id
        LEFT JOIN boards b ON b.id = ip.board_id
        LEFT JOIN locations l ON l.id = ip.location_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $4 OFFSET $5`;
      countSql = `SELECT COUNT(*)::int AS total FROM institution_profiles ip JOIN institution_types it ON it.id = ip.institution_type_id LEFT JOIN institution_subtypes ist ON ist.id = ip.institution_subtype_id LEFT JOIN locations l ON l.id = ip.location_id ${where}`;
      break;
    }

    case "academic-levels": {
      const sortCol = ({ id: "mr.id", name: "mr.name", code: "mr.code", display_order: "mr.display_order" } as Record<string, string>)[sortKey] || "mr.display_order";
      const stClause = status === "active" ? "mr.status = 'active'" : status === "inactive" ? "mr.status = 'inactive'" : status === "archived" ? "mr.status = 'archived'" : "mr.status <> 'archived'";
      const where = `WHERE mt.vertical_id = 5 AND mt.code = 'education_levels'
        AND ${stClause}
        AND ($1 = '' OR mr.name ILIKE '%' || $1 || '%' OR COALESCE(mr.code, '') ILIKE '%' || $1 || '%' OR mr.id::text = $1)`;
      values = [search];
      dataSql = `
        SELECT mr.id, mr.name, mr.code, mr.slug, mr.description, mr.display_order,
          mr.status, (mr.status = 'active') AS is_active, (mr.status = 'archived') AS is_archived,
          mr.created_at, mr.updated_at
        FROM master_records mr
        JOIN master_types mt ON mt.id = mr.master_type_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}, mr.id ASC
        LIMIT $2 OFFSET $3`;
      countSql = `SELECT COUNT(*)::int AS total FROM master_records mr JOIN master_types mt ON mt.id = mr.master_type_id ${where}`;
      break;
    }

    case "classes-grades": {
      const sortCol = ({ id: "c.id", name: "c.name", level_group: "p.name" } as Record<string, string>)[sortKey] || "c.id";
      const where = `WHERE c.category_type = 'academic' AND COALESCE(c.is_deleted, FALSE) = FALSE
        AND (c.parent_id IN (1, 2, 3, 4) OR c.id IN (1155, 1156))
        AND ${statusCondition("c.", status)}
        AND ($1 = '' OR c.name ILIKE '%' || $1 || '%' OR COALESCE(c.slug, '') ILIKE '%' || $1 || '%' OR c.id::text = $1)
        AND ($2 = 'all' OR c.parent_id::text = $2)
        AND ($3 = 'all' OR EXISTS (SELECT 1 FROM category_boards cb WHERE cb.category_id = c.id AND cb.board_id::text = $3))`;
      values = [search, filter1, filter2];
      dataSql = `
        SELECT c.id, c.name, c.slug, c.parent_id, COALESCE(p.name, 'Pre-Primary') AS level_group,
          c.description, COALESCE(c.is_active, TRUE) AS is_active, COALESCE(c.is_archived, FALSE) AS is_archived, c.created_at,
          (SELECT STRING_AGG(b.name, ', ' ORDER BY b.name) FROM category_boards cb JOIN boards b ON b.id = cb.board_id WHERE cb.category_id = c.id AND COALESCE(b.is_deleted, FALSE) = FALSE) AS associated_boards,
          (SELECT COUNT(*)::int FROM subjects s WHERE s.category_id = c.id AND COALESCE(s.is_deleted, FALSE) = FALSE) AS subjects_count
        FROM categories c
        LEFT JOIN categories p ON p.id = c.parent_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $4 OFFSET $5`;
      countSql = `SELECT COUNT(*)::int AS total FROM categories c ${where}`;
      break;
    }

    case "courses-programmes": {
      const sortCol = ({ id: "mc.id", name: "mc.name", code: "mc.code", authority_type: "mc.authority_type", education_level_id: "mc.education_level_id" } as Record<string, string>)[sortKey] || "mc.name";
      const where = `WHERE COALESCE(mc.is_deleted, FALSE) = FALSE
        AND ${statusCondition("mc.", status)}
        AND ($1 = '' OR mc.name ILIKE '%' || $1 || '%' OR COALESCE(mc.code, '') ILIKE '%' || $1 || '%' OR mc.id::text = $1)
        AND ($2 = 'all' OR COALESCE(mc.authority_type, '') = $2)
        AND ($3 = 'all' OR mc.education_level_id::text = $3 OR mc.board_id::text = $3 OR mc.university_id::text = $3)`;
      values = [search, filter1, filter2];
      dataSql = `
        SELECT mc.*, b.name AS board_name, COALESCE(u.name, mc.university_name) AS university_label,
          c.name AS category_name, cp.name AS certification_provider_name,
          al.name AS academic_level_name,
          (SELECT COUNT(*)::int FROM master_course_subjects mcs WHERE mcs.course_id = mc.id) AS subjects_count
        FROM master_courses mc
        LEFT JOIN boards b ON b.id = mc.board_id
        LEFT JOIN universities u ON u.id = mc.university_id
        LEFT JOIN categories c ON c.id = mc.category_id
        LEFT JOIN certification_providers cp ON cp.id = mc.certification_provider_id
        LEFT JOIN master_records al ON al.id = mc.education_level_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $4 OFFSET $5`;
      countSql = `SELECT COUNT(*)::int AS total FROM master_courses mc ${where}`;
      break;
    }

    case "curriculums": {
      const sortCol = ({ id: "cu.id", name: "cu.name", code: "cu.code", curriculum_type: "cu.curriculum_type" } as Record<string, string>)[sortKey] || "cu.id";
      const where = `WHERE ${statusCondition("cu.", status)}
        AND ($1 = '' OR cu.name ILIKE '%' || $1 || '%' OR COALESCE(cu.code, '') ILIKE '%' || $1 || '%' OR cu.id::text = $1)
        AND ($2 = 'all' OR COALESCE(cu.curriculum_type, '') = $2)
        AND ($3 = 'all' OR cu.education_system_id::text = $3)`;
      values = [search, filter1, filter2];
      dataSql = `
        SELECT cu.*, es.name AS education_system_name, b.name AS board_name, u.name AS university_name,
          (SELECT COUNT(*)::int FROM academic_hierarchy_links ahl WHERE ahl.curriculum_id = cu.id) AS linked_items_count
        FROM curriculums cu
        LEFT JOIN education_systems es ON es.id = cu.education_system_id
        LEFT JOIN boards b ON b.id = cu.board_id
        LEFT JOIN universities u ON u.id = cu.university_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $4 OFFSET $5`;
      countSql = `SELECT COUNT(*)::int AS total FROM curriculums cu ${where}`;
      break;
    }

    case "subjects": {
      const sortCol = ({ id: "s.id", name: "s.name", code: "s.code", subject_category: "s.subject_category" } as Record<string, string>)[sortKey] || "s.name";
      const where = `WHERE COALESCE(s.is_deleted, FALSE) = FALSE
        AND ${statusCondition("s.", status)}
        AND ($1 = '' OR s.name ILIKE '%' || $1 || '%' OR COALESCE(s.code, '') ILIKE '%' || $1 || '%' OR s.id::text = $1)
        AND ($2 = 'all' OR COALESCE(s.subject_category, 'core') = $2)
        AND ($3 = 'all' OR s.board_id::text = $3)`;
      values = [search, filter1, filter2];
      dataSql = `
        SELECT s.*, b.name AS board_name, mc.name AS course_name, c.name AS class_or_category_name,
          (SELECT COUNT(*)::int FROM book_academic_mappings bam WHERE bam.subject_id = s.id) AS mapped_books_count
        FROM subjects s
        LEFT JOIN boards b ON b.id = s.board_id
        LEFT JOIN master_courses mc ON mc.id = s.course_id
        LEFT JOIN categories c ON c.id = s.category_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $4 OFFSET $5`;
      countSql = `SELECT COUNT(*)::int AS total FROM subjects s ${where}`;
      break;
    }

    case "academic-years": {
      const sortCol = ({ id: "ast.id", name: "ast.name", start_date: "ast.start_date" } as Record<string, string>)[sortKey] || "ast.id";
      const where = `WHERE COALESCE(ast.is_deleted, FALSE) = FALSE
        AND ${statusCondition("ast.", status)}
        AND ($1 = '' OR ast.name ILIKE '%' || $1 || '%' OR ast.id::text = $1)`;
      values = [search];
      dataSql = `
        SELECT ast.*,
          (SELECT COUNT(*)::int FROM academic_years ay WHERE ay.session_template_id = ast.id AND COALESCE(ay.is_deleted, FALSE) = FALSE) AS institutions_using_count
        FROM academic_session_templates ast
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $2 OFFSET $3`;
      countSql = `SELECT COUNT(*)::int AS total FROM academic_session_templates ast ${where}`;
      break;
    }

    case "academic-stages": {
      const sortCol = ({ id: "ast.id", name: "ast.name", stage_number: "ast.stage_number", stage_type: "ast.stage_type" } as Record<string, string>)[sortKey] || "ast.stage_number";
      const where = `WHERE ${statusCondition("ast.", status)}
        AND ($1 = '' OR ast.name ILIKE '%' || $1 || '%' OR COALESCE(ast.code, '') ILIKE '%' || $1 || '%' OR ast.id::text = $1)
        AND ($2 = 'all' OR ast.stage_type = $2)`;
      values = [search, filter1];
      dataSql = `
        SELECT ast.*, es.name AS education_system_name
        FROM academic_stages ast
        LEFT JOIN education_systems es ON es.id = ast.education_system_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}, ast.id ASC
        LIMIT $3 OFFSET $4`;
      countSql = `SELECT COUNT(*)::int AS total FROM academic_stages ast ${where}`;
      break;
    }

    case "semesters": {
      const sortCol = ({ id: "sem.id", name: "sem.name", semester_number: "sem.semester_number", term_type: "sem.term_type" } as Record<string, string>)[sortKey] || "sem.semester_number";
      const where = `WHERE ${statusCondition("sem.", status)}
        AND ($1 = '' OR sem.name ILIKE '%' || $1 || '%' OR COALESCE(sem.code, '') ILIKE '%' || $1 || '%' OR sem.id::text = $1)
        AND ($2 = 'all' OR sem.term_type = $2)`;
      values = [search, filter1];
      dataSql = `
        SELECT sem.*, ast.name AS default_stage_name
        FROM semesters sem
        LEFT JOIN academic_stages ast ON ast.id = sem.default_stage_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}, sem.id ASC
        LIMIT $3 OFFSET $4`;
      countSql = `SELECT COUNT(*)::int AS total FROM semesters sem ${where}`;
      break;
    }

    case "coaching-categories": {
      const sortCol = ({ id: "c.id", name: "c.name", parent_group: "p.name" } as Record<string, string>)[sortKey] || "c.name";
      const where = `WHERE c.category_type = 'academic' AND COALESCE(c.is_deleted, FALSE) = FALSE
        AND c.parent_id IN (9, 1163)
        AND ${statusCondition("c.", status)}
        AND ($1 = '' OR c.name ILIKE '%' || $1 || '%' OR COALESCE(c.slug, '') ILIKE '%' || $1 || '%' OR c.id::text = $1)
        AND ($2 = 'all' OR c.parent_id::text = $2)`;
      values = [search, filter1];
      dataSql = `
        SELECT c.id, c.name, c.slug, c.parent_id, p.name AS parent_group, c.description,
          COALESCE(c.is_active, TRUE) AS is_active, COALESCE(c.is_archived, FALSE) AS is_archived, c.created_at,
          (SELECT COUNT(*)::int FROM competitive_examinations ce WHERE ce.coaching_category_id = c.id) AS exams_count
        FROM categories c
        JOIN categories p ON p.id = c.parent_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $3 OFFSET $4`;
      countSql = `SELECT COUNT(*)::int AS total FROM categories c ${where}`;
      break;
    }

    case "competitive-examinations": {
      const sortCol = ({ id: "ce.id", name: "ce.name", exam_domain: "ce.exam_domain", exam_level: "ce.exam_level" } as Record<string, string>)[sortKey] || "ce.name";
      const where = `WHERE ${statusCondition("ce.", status)}
        AND ($1 = '' OR ce.name ILIKE '%' || $1 || '%' OR COALESCE(ce.code, '') ILIKE '%' || $1 || '%' OR COALESCE(ce.conducting_body, '') ILIKE '%' || $1 || '%' OR ce.id::text = $1)
        AND ($2 = 'all' OR ce.exam_domain = $2)
        AND ($3 = 'all' OR ce.coaching_category_id::text = $3)`;
      values = [search, filter1, filter2];
      dataSql = `
        SELECT ce.*, c.name AS coaching_category_name,
          (SELECT COUNT(*)::int FROM book_academic_mappings bam WHERE bam.competitive_examination_id = ce.id) AS mapped_books_count
        FROM competitive_examinations ce
        LEFT JOIN categories c ON c.id = ce.coaching_category_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $4 OFFSET $5`;
      countSql = `SELECT COUNT(*)::int AS total FROM competitive_examinations ce ${where}`;
      break;
    }

    case "specialisations": {
      const sortCol = ({ id: "sp.id", name: "sp.name", parent_domain: "sp.parent_domain" } as Record<string, string>)[sortKey] || "sp.name";
      const where = `WHERE ${statusCondition("sp.", status)}
        AND ($1 = '' OR sp.name ILIKE '%' || $1 || '%' OR COALESCE(sp.code, '') ILIKE '%' || $1 || '%' OR sp.id::text = $1)
        AND ($2 = 'all' OR sp.parent_domain = $2)`;
      values = [search, filter1];
      dataSql = `
        SELECT sp.*, mc.name AS course_name, c.name AS category_name, ce.name AS exam_name
        FROM specialisations sp
        LEFT JOIN master_courses mc ON mc.id = sp.course_id
        LEFT JOIN categories c ON c.id = sp.category_id
        LEFT JOIN competitive_examinations ce ON ce.id = sp.competitive_exam_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $3 OFFSET $4`;
      countSql = `SELECT COUNT(*)::int AS total FROM specialisations sp ${where}`;
      break;
    }

    case "other-master-data": {
      const subType = filter1 === "all" ? "all" : filter1;
      const statusVal = status === "all" ? "all" : status;
      values = [search, subType, statusVal];
      dataSql = `
        SELECT * FROM (
          SELECT ('mr-' || mr.id) AS uid, mr.id, 'master_record' AS source_table, mt.code AS sub_category,
            mt.name AS sub_category_label, mr.name, mr.code, mr.description,
            (mr.status = 'active') AS is_active, (mr.status = 'archived') AS is_archived, mr.created_at
          FROM master_records mr
          JOIN master_types mt ON mt.id = mr.master_type_id
          WHERE mt.vertical_id = 5 AND mt.code <> 'education_levels'
          UNION ALL
          SELECT ('cp-' || cp.id) AS uid, cp.id, 'certification_provider' AS source_table, 'certification_providers' AS sub_category,
            'Certifications & Affiliations' AS sub_category_label, cp.name, cp.code, cp.description,
            cp.is_active, FALSE AS is_archived, cp.created_at
          FROM certification_providers cp
          WHERE COALESCE(cp.is_deleted, FALSE) = FALSE
          UNION ALL
          SELECT ('pt-' || pt.id) AS uid, pt.id, 'program_type' AS source_table, 'program_types' AS sub_category,
            'Programme Types' AS sub_category_label, pt.name, pt.slug AS code, NULL AS description,
            pt.is_active, FALSE AS is_archived, pt.created_at
          FROM program_types pt
          WHERE COALESCE(pt.is_deleted, FALSE) = FALSE
          UNION ALL
          SELECT ('sec-' || s.id) AS uid, s.id, 'section' AS source_table, 'sections' AS sub_category,
            'Class Divisions / Sections' AS sub_category_label, s.name, s.slug AS code, NULL AS description,
            s.is_active, FALSE AS is_archived, s.created_at
          FROM sections s
          WHERE COALESCE(s.is_deleted, FALSE) = FALSE
        ) unified
        WHERE ($1 = '' OR name ILIKE '%' || $1 || '%' OR COALESCE(code, '') ILIKE '%' || $1 || '%' OR id::text = $1)
          AND ($2 = 'all' OR sub_category = $2)
          AND ($3 = 'all' OR ($3 = 'active' AND is_active = TRUE AND is_archived = FALSE) OR ($3 = 'inactive' AND is_active = FALSE) OR ($3 = 'archived' AND is_archived = TRUE))
        ORDER BY sub_category_label ASC, name ASC
        LIMIT $4 OFFSET $5`;
      countSql = `
        SELECT COUNT(*)::int AS total FROM (
          SELECT mr.id, mt.code AS sub_category, mr.name, mr.code, (mr.status = 'active') AS is_active, (mr.status = 'archived') AS is_archived
          FROM master_records mr JOIN master_types mt ON mt.id = mr.master_type_id WHERE mt.vertical_id = 5 AND mt.code <> 'education_levels'
          UNION ALL
          SELECT cp.id, 'certification_providers', cp.name, cp.code, cp.is_active, FALSE FROM certification_providers cp WHERE COALESCE(cp.is_deleted, FALSE) = FALSE
          UNION ALL
          SELECT pt.id, 'program_types', pt.name, pt.slug, pt.is_active, FALSE FROM program_types pt WHERE COALESCE(pt.is_deleted, FALSE) = FALSE
          UNION ALL
          SELECT s.id, 'sections', s.name, s.slug, s.is_active, FALSE FROM sections s WHERE COALESCE(s.is_deleted, FALSE) = FALSE
        ) unified
        WHERE ($1 = '' OR name ILIKE '%' || $1 || '%' OR COALESCE(code, '') ILIKE '%' || $1 || '%' OR id::text = $1)
          AND ($2 = 'all' OR sub_category = $2)
          AND ($3 = 'all' OR ($3 = 'active' AND is_active = TRUE AND is_archived = FALSE) OR ($3 = 'inactive' AND is_active = FALSE) OR ($3 = 'archived' AND is_archived = TRUE))`;
      break;
    }

    case "hierarchy-links": {
      const where = `WHERE ($1 = '' OR COALESCE(b.name, '') ILIKE '%' || $1 || '%' OR COALESCE(u.name, '') ILIKE '%' || $1 || '%' OR COALESCE(mc.name, '') ILIKE '%' || $1 || '%' OR COALESCE(s.name, '') ILIKE '%' || $1 || '%' OR COALESCE(ce.name, '') ILIKE '%' || $1 || '%' OR ahl.id::text = $1)
        AND ($2 = 'all' OR ahl.hierarchy_track = $2)`;
      values = [search, filter1];
      dataSql = `
        SELECT ahl.*,
          es.name AS education_system_name,
          b.name AS board_name,
          u.name AS university_name,
          cu.name AS curriculum_name,
          c.name AS class_name,
          mc.name AS course_name,
          ast.name AS stage_name,
          sem.name AS semester_name,
          s.name AS subject_name,
          cc.name AS coaching_category_name,
          ce.name AS exam_name,
          sp.name AS specialisation_name
        FROM academic_hierarchy_links ahl
        LEFT JOIN education_systems es ON es.id = ahl.education_system_id
        LEFT JOIN boards b ON b.id = ahl.board_id
        LEFT JOIN universities u ON u.id = ahl.university_id
        LEFT JOIN curriculums cu ON cu.id = ahl.curriculum_id
        LEFT JOIN categories c ON c.id = ahl.class_category_id
        LEFT JOIN master_courses mc ON mc.id = ahl.course_id
        LEFT JOIN academic_stages ast ON ast.id = ahl.academic_stage_id
        LEFT JOIN semesters sem ON sem.id = ahl.semester_id
        LEFT JOIN subjects s ON s.id = ahl.subject_id
        LEFT JOIN categories cc ON cc.id = ahl.coaching_category_id
        LEFT JOIN competitive_examinations ce ON ce.id = ahl.competitive_examination_id
        LEFT JOIN specialisations sp ON sp.id = ahl.specialisation_id
        ${where}
        ORDER BY ahl.hierarchy_track ASC, ahl.sort_order ASC, ahl.id DESC
        LIMIT $3 OFFSET $4`;
      countSql = `
        SELECT COUNT(*)::int AS total FROM academic_hierarchy_links ahl
        LEFT JOIN boards b ON b.id = ahl.board_id
        LEFT JOIN universities u ON u.id = ahl.university_id
        LEFT JOIN master_courses mc ON mc.id = ahl.course_id
        LEFT JOIN subjects s ON s.id = ahl.subject_id
        LEFT JOIN competitive_examinations ce ON ce.id = ahl.competitive_examination_id
        ${where}`;
      break;
    }

    case "books-catalog": {
      const sortCol = ({ id: "mb.id", title: "mb.title", author: "mb.author", isbn: "mb.isbn" } as Record<string, string>)[sortKey] || "mb.title";
      const where = `WHERE ${statusCondition("mb.", status)}
        AND ($1 = '' OR mb.title ILIKE '%' || $1 || '%' OR COALESCE(mb.isbn, '') ILIKE '%' || $1 || '%' OR COALESCE(mb.author, '') ILIKE '%' || $1 || '%' OR mb.id::text = $1)
        AND ($2 = 'all' OR COALESCE(mb.category, '') = $2)`;
      values = [search, filter1];
      dataSql = `
        SELECT mb.*,
          (SELECT COUNT(*)::int FROM book_academic_mappings bam WHERE bam.book_id = mb.id) AS mappings_count
        FROM master_books mb
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $3 OFFSET $4`;
      countSql = `SELECT COUNT(*)::int AS total FROM master_books mb ${where}`;
      break;
    }

    case "book-mappings": {
      const sortCol = ({ id: "bam.id", book_title: "mb.title", book_type: "bam.book_type", verification_status: "bam.verification_status" } as Record<string, string>)[sortKey] || "bam.id";
      const where = `WHERE ($1 = '' OR mb.title ILIKE '%' || $1 || '%' OR COALESCE(mb.isbn, '') ILIKE '%' || $1 || '%' OR COALESCE(s.name, '') ILIKE '%' || $1 || '%' OR COALESCE(mc.name, '') ILIKE '%' || $1 || '%' OR bam.id::text = $1)
        AND ($2 = 'all' OR bam.book_type = $2)
        AND ($3 = 'all' OR bam.verification_status = $3)
        AND ($4 = 'all' OR bam.mapping_status = $4)`;
      values = [search, filter1, filter2, status === "all" ? "all" : status];
      dataSql = `
        SELECT bam.*,
          mb.title AS book_title, mb.isbn AS book_isbn, mb.author AS book_author, mb.publisher AS book_publisher,
          es.name AS education_system_name,
          b.name AS education_board_name,
          u.name AS university_name,
          ip.name AS institution_name,
          cu.name AS curriculum_name,
          mc.name AS course_name,
          al.name AS academic_level_name,
          cg.name AS class_grade_name,
          ay.name AS academic_year_name,
          ast.name AS year_stage_name,
          sem.name AS semester_name,
          s.name AS subject_name,
          cc.name AS coaching_category_name,
          ce.name AS competitive_examination_name,
          sp.name AS specialisation_name
        FROM book_academic_mappings bam
        JOIN master_books mb ON mb.id = bam.book_id
        LEFT JOIN education_systems es ON es.id = bam.education_system_id
        LEFT JOIN boards b ON b.id = bam.education_board_id
        LEFT JOIN universities u ON u.id = bam.university_id
        LEFT JOIN institution_profiles ip ON ip.id = bam.institution_id
        LEFT JOIN curriculums cu ON cu.id = bam.curriculum_id
        LEFT JOIN master_courses mc ON mc.id = bam.academic_programme_course_id
        LEFT JOIN master_records al ON al.id = bam.academic_level_id
        LEFT JOIN categories cg ON cg.id = bam.class_grade_id
        LEFT JOIN academic_session_templates ay ON ay.id = bam.academic_year_id
        LEFT JOIN academic_stages ast ON ast.id = bam.year_stage_id
        LEFT JOIN semesters sem ON sem.id = bam.semester_id
        LEFT JOIN subjects s ON s.id = bam.subject_id
        LEFT JOIN categories cc ON cc.id = bam.coaching_category_id
        LEFT JOIN competitive_examinations ce ON ce.id = bam.competitive_examination_id
        LEFT JOIN specialisations sp ON sp.id = bam.specialisation_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
        LIMIT $5 OFFSET $6`;
      countSql = `
        SELECT COUNT(*)::int AS total
        FROM book_academic_mappings bam
        JOIN master_books mb ON mb.id = bam.book_id
        LEFT JOIN master_courses mc ON mc.id = bam.academic_programme_course_id
        LEFT JOIN subjects s ON s.id = bam.subject_id
        ${where}`;
      break;
    }

    default:
      throw new Error(`Unsupported master data section: ${section}`);
  }

  const [dataRes, countRes] = await Promise.all([
    db.query(dataSql, [...values, limit, offset]),
    db.query(countSql, values),
  ]);

  const total = Number(countRes.rows[0]?.total ?? 0);
  return {
    data: dataRes.rows,
    total,
    page,
    limit,
    pageCount: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function createEducationSectionRecord(section: string, body: Record<string, any>, actorId: number | null) {
  await ensureEducationMasterSchema(db);
  const name = strOrNull(body.name);

  switch (section) {
    case "education-systems": {
      if (!name) throw new Error("Education system name is required");
      const slug = `${makeSlug(name)}-${Date.now().toString(36).slice(-3)}`;
      const res = await db.query(
        `INSERT INTO education_systems (name, code, slug, system_scope, country, description, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING *`,
        [name, strOrNull(body.code), strOrNull(body.slug) || slug, body.system_scope || "general", strOrNull(body.country) || "India", strOrNull(body.description), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "education-boards": {
      if (!name) throw new Error("Board name is required");
      const slug = strOrNull(body.slug) || makeSlug(name);
      const res = await db.query(
        `INSERT INTO boards (name, slug, board_type, country, state, description, website_url, education_system_id, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) RETURNING *`,
        [name, slug, strOrNull(body.board_type) || "state", strOrNull(body.country) || "India", strOrNull(body.state), strOrNull(body.description), strOrNull(body.website_url), numOrNull(body.education_system_id), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "universities": {
      if (!name) throw new Error("University name is required");
      const slug = strOrNull(body.slug) || makeSlug(name);
      const res = await db.query(
        `INSERT INTO universities (name, slug, code, university_type, country, state, city, website_url, accreditation, established_year, description, education_system_id, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14) RETURNING *`,
        [name, slug, strOrNull(body.code), body.university_type || "state", strOrNull(body.country) || "India", strOrNull(body.state), strOrNull(body.city), strOrNull(body.website_url), strOrNull(body.accreditation), body.established_year ? Number(body.established_year) : null, strOrNull(body.description), numOrNull(body.education_system_id), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "academic-levels": {
      if (!name) throw new Error("Academic level name is required");
      const mtRes = await db.query<{ id: number; vertical_id: number }>(
        `SELECT id, vertical_id FROM master_types WHERE vertical_id = 5 AND code = 'education_levels' LIMIT 1`
      );
      if (!mtRes.rows[0]) throw new Error("Education levels master type not found");
      const res = await db.query(
        `INSERT INTO master_records (vertical_id, master_type_id, code, name, slug, description, display_order, status, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING *`,
        [mtRes.rows[0].vertical_id, mtRes.rows[0].id, strOrNull(body.code) || makeSlug(name), name, makeSlug(name), strOrNull(body.description), Number(body.display_order) || 10, body.is_active === false ? "inactive" : "active", actorId]
      );
      return res.rows[0];
    }

    case "classes-grades": {
      if (!name) throw new Error("Class / Grade name is required");
      const parentId = numOrNull(body.parent_id) || 1;
      const slug = strOrNull(body.slug) || `${makeSlug(name)}-${Date.now().toString(36).slice(-3)}`;
      const res = await db.query(
        `INSERT INTO categories (name, slug, parent_id, depth, category_type, description, is_active, is_deleted)
         VALUES ($1, $2, $3, 2, 'academic', $4, $5, FALSE) RETURNING *`,
        [name, slug, parentId, strOrNull(body.description), body.is_active !== false]
      );
      const classRow = res.rows[0];
      if (numOrNull(body.board_id)) {
        await db.query(`INSERT INTO category_boards (category_id, board_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [classRow.id, Number(body.board_id)]);
      }
      return classRow;
    }

    case "courses-programmes": {
      if (!name) throw new Error("Course / Programme name is required");
      const educationLevelId = numOrNull(body.education_level_id);
      if (!educationLevelId) throw new Error("Academic Level is required for Course / Programme");
      const catId = numOrNull(body.category_id) || 5;
      const slug = strOrNull(body.slug) || `${makeSlug(name)}-${Date.now().toString(36).slice(-3)}`;
      const res = await db.query(
        `INSERT INTO master_courses (name, slug, code, category_id, education_level_id, authority_type, board_id, university_id, certification_provider_id, duration_value, duration_unit, description, education_system_id, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $15) RETURNING *`,
        [name, slug, strOrNull(body.code), catId, educationLevelId, body.authority_type || "university", numOrNull(body.board_id), numOrNull(body.university_id), numOrNull(body.certification_provider_id), body.duration_value ? Number(body.duration_value) : null, strOrNull(body.duration_unit) || "years", strOrNull(body.description), numOrNull(body.education_system_id), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "curriculums": {
      if (!name) throw new Error("Curriculum name is required");
      const slug = strOrNull(body.slug) || `${makeSlug(name)}-${Date.now().toString(36).slice(-3)}`;
      const res = await db.query(
        `INSERT INTO curriculums (name, code, slug, education_system_id, board_id, university_id, curriculum_type, version, effective_from, effective_to, description, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13) RETURNING *`,
        [name, strOrNull(body.code), slug, numOrNull(body.education_system_id), numOrNull(body.board_id), numOrNull(body.university_id), body.curriculum_type || "board_framework", strOrNull(body.version) || "1.0", strOrNull(body.effective_from), strOrNull(body.effective_to), strOrNull(body.description), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "subjects": {
      if (!name) throw new Error("Subject name is required");
      const slug = strOrNull(body.slug) || `${makeSlug(name)}-${Date.now().toString(36).slice(-3)}`;
      const res = await db.query(
        `INSERT INTO subjects (name, slug, code, subject_category, category_id, board_id, course_id, description, education_system_id, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) RETURNING *`,
        [name, slug, strOrNull(body.code), strOrNull(body.subject_category) || "core", numOrNull(body.category_id), numOrNull(body.board_id), numOrNull(body.course_id), strOrNull(body.description), numOrNull(body.education_system_id), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "academic-years": {
      if (!name) throw new Error("Academic year name is required");
      if (!body.start_date || !body.end_date) throw new Error("Start date and end date are required");
      const res = await db.query(
        `INSERT INTO academic_session_templates (name, start_date, end_date, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $5) RETURNING *`,
        [name, body.start_date, body.end_date, body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "academic-stages": {
      if (!name) throw new Error("Stage name is required");
      const res = await db.query(
        `INSERT INTO academic_stages (name, code, stage_number, stage_type, education_system_id, description, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING *`,
        [name, strOrNull(body.code), Number(body.stage_number) || 1, body.stage_type || "academic_year", numOrNull(body.education_system_id), strOrNull(body.description), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "semesters": {
      if (!name) throw new Error("Semester name is required");
      const res = await db.query(
        `INSERT INTO semesters (name, code, semester_number, term_type, default_stage_id, description, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING *`,
        [name, strOrNull(body.code), Number(body.semester_number) || 1, body.term_type || "semester", numOrNull(body.default_stage_id), strOrNull(body.description), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "coaching-categories": {
      if (!name) throw new Error("Coaching category name is required");
      const parentId = numOrNull(body.parent_id) || 1163;
      const slug = strOrNull(body.slug) || `${makeSlug(name)}-${Date.now().toString(36).slice(-3)}`;
      const res = await db.query(
        `INSERT INTO categories (name, slug, parent_id, depth, category_type, description, is_active, is_deleted)
         VALUES ($1, $2, $3, 2, 'academic', $4, $5, FALSE) RETURNING *`,
        [name, slug, parentId, strOrNull(body.description), body.is_active !== false]
      );
      return res.rows[0];
    }

    case "competitive-examinations": {
      if (!name) throw new Error("Examination name is required");
      const slug = strOrNull(body.slug) || `${makeSlug(name)}-${Date.now().toString(36).slice(-3)}`;
      const res = await db.query(
        `INSERT INTO competitive_examinations (name, code, slug, coaching_category_id, exam_domain, exam_level, conducting_body, country, state, official_website, eligibility_summary, description, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14) RETURNING *`,
        [name, strOrNull(body.code), slug, numOrNull(body.coaching_category_id), body.exam_domain || "competitive", body.exam_level || "national", strOrNull(body.conducting_body), strOrNull(body.country) || "India", strOrNull(body.state), strOrNull(body.official_website), strOrNull(body.eligibility_summary), strOrNull(body.description), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "specialisations": {
      if (!name) throw new Error("Specialisation name is required");
      const slug = strOrNull(body.slug) || `${makeSlug(name)}-${Date.now().toString(36).slice(-3)}`;
      const res = await db.query(
        `INSERT INTO specialisations (name, code, slug, parent_domain, course_id, category_id, competitive_exam_id, description, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) RETURNING *`,
        [name, strOrNull(body.code), slug, body.parent_domain || "degree_spec", numOrNull(body.course_id), numOrNull(body.category_id), numOrNull(body.competitive_exam_id), strOrNull(body.description), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "other-master-data": {
      if (!name) throw new Error("Name is required");
      const subCat = body.sub_category || "departments";
      if (subCat === "certification_providers") {
        const res = await db.query(
          `INSERT INTO certification_providers (name, slug, provider_type, code, description, is_active) VALUES ($1, $2, 'certification', $3, $4, $5) RETURNING *`,
          [name, makeSlug(name), strOrNull(body.code), strOrNull(body.description), body.is_active !== false]
        );
        return res.rows[0];
      }
      if (subCat === "program_types") {
        const res = await db.query(
          `INSERT INTO program_types (name, slug, is_active) VALUES ($1, $2, $3) RETURNING *`,
          [name, makeSlug(name), body.is_active !== false]
        );
        return res.rows[0];
      }
      if (subCat === "sections") {
        const res = await db.query(
          `INSERT INTO sections (name, slug, is_active) VALUES ($1, $2, $3) RETURNING *`,
          [name, makeSlug(name), body.is_active !== false]
        );
        return res.rows[0];
      }
      const mtRes = await db.query<{ id: number; vertical_id: number }>(
        `SELECT id, vertical_id FROM master_types WHERE vertical_id = 5 AND code = $1 LIMIT 1`,
        [subCat]
      );
      if (!mtRes.rows[0]) throw new Error(`Unsupported category ${subCat}`);
      const res = await db.query(
        `INSERT INTO master_records (vertical_id, master_type_id, code, name, slug, description, status, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING *`,
        [mtRes.rows[0].vertical_id, mtRes.rows[0].id, strOrNull(body.code) || makeSlug(name), name, makeSlug(name), strOrNull(body.description), body.is_active === false ? "inactive" : "active", actorId]
      );
      return res.rows[0];
    }

    case "hierarchy-links": {
      const res = await db.query(
        `INSERT INTO academic_hierarchy_links (
           hierarchy_track, education_system_id, board_id, university_id, curriculum_id,
           class_category_id, course_id, academic_stage_id, semester_id, subject_id,
           coaching_category_id, competitive_examination_id, specialisation_id,
           is_mandatory, sort_order, is_active, created_by, updated_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$17) RETURNING *`,
        [
          body.hierarchy_track || "school",
          numOrNull(body.education_system_id),
          numOrNull(body.board_id),
          numOrNull(body.university_id),
          numOrNull(body.curriculum_id),
          numOrNull(body.class_category_id),
          numOrNull(body.course_id),
          numOrNull(body.academic_stage_id),
          numOrNull(body.semester_id),
          numOrNull(body.subject_id),
          numOrNull(body.coaching_category_id),
          numOrNull(body.competitive_examination_id),
          numOrNull(body.specialisation_id),
          body.is_mandatory !== false,
          Number(body.sort_order) || 0,
          body.is_active !== false,
          actorId,
        ]
      );
      return res.rows[0];
    }

    case "books-catalog": {
      const title = strOrNull(body.title || body.name);
      if (!title) throw new Error("Book title is required");
      const res = await db.query(
        `INSERT INTO master_books (title, isbn, isbn13, author, publisher, edition, publication_year, language, category, description, master_product_id, source_library_book_id, status, is_active, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'active',$13,$14,$14) RETURNING *`,
        [title, strOrNull(body.isbn), strOrNull(body.isbn13), strOrNull(body.author), strOrNull(body.publisher), strOrNull(body.edition), body.publication_year ? Number(body.publication_year) : null, strOrNull(body.language) || "English", strOrNull(body.category), strOrNull(body.description), numOrNull(body.master_product_id), numOrNull(body.source_library_book_id), body.is_active !== false, actorId]
      );
      return res.rows[0];
    }

    case "book-mappings": {
      const bookId = numOrNull(body.book_id);
      if (!bookId) throw new Error("Book selection is required");
      const res = await db.query(
        `INSERT INTO book_academic_mappings (
           book_id, education_system_id, education_board_id, university_id, institution_id,
           curriculum_id, academic_programme_course_id, academic_level_id, class_grade_id,
           academic_year_id, year_stage_id, semester_id, subject_id,
           coaching_category_id, competitive_examination_id, specialisation_id,
           book_type, mapping_status, verification_status, source_reference_url,
           effective_from, effective_to, remarks, created_by, updated_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$24)
         RETURNING *`,
        [
          bookId,
          numOrNull(body.education_system_id),
          numOrNull(body.education_board_id),
          numOrNull(body.university_id),
          numOrNull(body.institution_id),
          numOrNull(body.curriculum_id),
          numOrNull(body.academic_programme_course_id),
          numOrNull(body.academic_level_id),
          numOrNull(body.class_grade_id),
          numOrNull(body.academic_year_id),
          numOrNull(body.year_stage_id),
          numOrNull(body.semester_id),
          numOrNull(body.subject_id),
          numOrNull(body.coaching_category_id),
          numOrNull(body.competitive_examination_id),
          numOrNull(body.specialisation_id),
          body.book_type || "Reference Book",
          body.mapping_status || "active",
          // Verification status must NEVER be auto-verified implicitly
          body.verification_status === "Verified" || body.verification_status === "Rejected"
            ? body.verification_status
            : "Pending Verification",
          strOrNull(body.source_reference_url),
          strOrNull(body.effective_from),
          strOrNull(body.effective_to),
          strOrNull(body.remarks),
          actorId,
        ]
      );
      return res.rows[0];
    }

    default:
      throw new Error(`Create is not supported for section ${section}`);
  }
}

export async function updateEducationSectionRecord(section: string, id: number, body: Record<string, any>, actorId: number | null) {
  await ensureEducationMasterSchema(db);

  switch (section) {
    case "education-systems": {
      const res = await db.query(
        `UPDATE education_systems SET name = COALESCE($1, name), code = COALESCE($2, code), system_scope = COALESCE($3, system_scope), country = COALESCE($4, country), description = $5, is_active = COALESCE($6, is_active), updated_by = $7, updated_at = NOW() WHERE id = $8 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), strOrNull(body.system_scope), strOrNull(body.country), strOrNull(body.description), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "education-boards": {
      const res = await db.query(
        `UPDATE boards SET name = COALESCE($1, name), board_type = COALESCE($2, board_type), country = COALESCE($3, country), state = $4, description = $5, website_url = $6, education_system_id = $7, is_active = COALESCE($8, is_active), updated_by = $9, updated_at = NOW() WHERE id = $10 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.board_type), strOrNull(body.country), strOrNull(body.state), strOrNull(body.description), strOrNull(body.website_url), numOrNull(body.education_system_id), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "universities": {
      const res = await db.query(
        `UPDATE universities SET name = COALESCE($1, name), code = $2, university_type = COALESCE($3, university_type), country = COALESCE($4, country), state = $5, city = $6, website_url = $7, accreditation = $8, established_year = $9, description = $10, education_system_id = $11, is_active = COALESCE($12, is_active), updated_by = $13, updated_at = NOW() WHERE id = $14 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), strOrNull(body.university_type), strOrNull(body.country), strOrNull(body.state), strOrNull(body.city), strOrNull(body.website_url), strOrNull(body.accreditation), body.established_year ? Number(body.established_year) : null, strOrNull(body.description), numOrNull(body.education_system_id), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "schools-colleges": {
      const res = await db.query(
        `UPDATE institution_profiles SET name = COALESCE($1, name), board_id = $2, website = $3, email = $4, phone = $5, established_year = $6, is_active = COALESCE($7, is_active), updated_by = $8, updated_at = NOW() WHERE id = $9 RETURNING *`,
        [strOrNull(body.name), numOrNull(body.board_id), strOrNull(body.website), strOrNull(body.email), strOrNull(body.phone), body.established_year ? Number(body.established_year) : null, body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "academic-levels": {
      const statusVal = body.is_active === false ? "inactive" : body.is_active === true ? "active" : undefined;
      const res = await db.query(
        `UPDATE master_records SET name = COALESCE($1, name), code = COALESCE($2, code), description = $3, display_order = COALESCE($4, display_order), status = COALESCE($5, status), updated_by = $6, updated_at = NOW() WHERE id = $7 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), strOrNull(body.description), body.display_order !== undefined ? Number(body.display_order) : null, statusVal, actorId, id]
      );
      return res.rows[0];
    }

    case "classes-grades":
    case "coaching-categories": {
      const res = await db.query(
        `UPDATE categories SET name = COALESCE($1, name), parent_id = COALESCE($2, parent_id), description = $3, is_active = COALESCE($4, is_active), updated_at = NOW() WHERE id = $5 RETURNING *`,
        [strOrNull(body.name), numOrNull(body.parent_id), strOrNull(body.description), body.is_active, id]
      );
      if (section === "classes-grades" && numOrNull(body.board_id)) {
        await db.query(`INSERT INTO category_boards (category_id, board_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [id, Number(body.board_id)]);
      }
      return res.rows[0];
    }

    case "courses-programmes": {
      const educationLevelId = numOrNull(body.education_level_id);
      if (body.education_level_id !== undefined && !educationLevelId) {
        throw new Error("Academic Level is required for Course / Programme");
      }
      const res = await db.query(
        `UPDATE master_courses SET name = COALESCE($1, name), code = $2, education_level_id = COALESCE($3, education_level_id), authority_type = COALESCE($4, authority_type), board_id = $5, university_id = $6, duration_value = $7, duration_unit = COALESCE($8, duration_unit), description = $9, education_system_id = $10, is_active = COALESCE($11, is_active), updated_by = $12, updated_at = NOW() WHERE id = $13 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), educationLevelId, strOrNull(body.authority_type), numOrNull(body.board_id), numOrNull(body.university_id), body.duration_value ? Number(body.duration_value) : null, strOrNull(body.duration_unit), strOrNull(body.description), numOrNull(body.education_system_id), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "curriculums": {
      const res = await db.query(
        `UPDATE curriculums SET name = COALESCE($1, name), code = $2, education_system_id = $3, board_id = $4, university_id = $5, curriculum_type = COALESCE($6, curriculum_type), version = COALESCE($7, version), effective_from = $8, effective_to = $9, description = $10, is_active = COALESCE($11, is_active), updated_by = $12, updated_at = NOW() WHERE id = $13 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), numOrNull(body.education_system_id), numOrNull(body.board_id), numOrNull(body.university_id), strOrNull(body.curriculum_type), strOrNull(body.version), strOrNull(body.effective_from), strOrNull(body.effective_to), strOrNull(body.description), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "subjects": {
      const res = await db.query(
        `UPDATE subjects SET name = COALESCE($1, name), code = $2, subject_category = COALESCE($3, subject_category), category_id = $4, board_id = $5, course_id = $6, description = $7, education_system_id = $8, is_active = COALESCE($9, is_active), updated_by = $10, updated_at = NOW() WHERE id = $11 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), strOrNull(body.subject_category), numOrNull(body.category_id), numOrNull(body.board_id), numOrNull(body.course_id), strOrNull(body.description), numOrNull(body.education_system_id), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "academic-years": {
      const res = await db.query(
        `UPDATE academic_session_templates SET name = COALESCE($1, name), start_date = COALESCE($2, start_date), end_date = COALESCE($3, end_date), is_active = COALESCE($4, is_active), updated_by = $5, updated_at = NOW() WHERE id = $6 RETURNING *`,
        [strOrNull(body.name), body.start_date || null, body.end_date || null, body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "academic-stages": {
      const res = await db.query(
        `UPDATE academic_stages SET name = COALESCE($1, name), code = $2, stage_number = COALESCE($3, stage_number), stage_type = COALESCE($4, stage_type), education_system_id = $5, description = $6, is_active = COALESCE($7, is_active), updated_by = $8, updated_at = NOW() WHERE id = $9 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), body.stage_number !== undefined ? Number(body.stage_number) : null, strOrNull(body.stage_type), numOrNull(body.education_system_id), strOrNull(body.description), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "semesters": {
      const res = await db.query(
        `UPDATE semesters SET name = COALESCE($1, name), code = $2, semester_number = COALESCE($3, semester_number), term_type = COALESCE($4, term_type), default_stage_id = $5, description = $6, is_active = COALESCE($7, is_active), updated_by = $8, updated_at = NOW() WHERE id = $9 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), body.semester_number !== undefined ? Number(body.semester_number) : null, strOrNull(body.term_type), numOrNull(body.default_stage_id), strOrNull(body.description), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "competitive-examinations": {
      const res = await db.query(
        `UPDATE competitive_examinations SET name = COALESCE($1, name), code = $2, coaching_category_id = $3, exam_domain = COALESCE($4, exam_domain), exam_level = COALESCE($5, exam_level), conducting_body = $6, country = COALESCE($7, country), state = $8, official_website = $9, eligibility_summary = $10, description = $11, is_active = COALESCE($12, is_active), updated_by = $13, updated_at = NOW() WHERE id = $14 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), numOrNull(body.coaching_category_id), strOrNull(body.exam_domain), strOrNull(body.exam_level), strOrNull(body.conducting_body), strOrNull(body.country), strOrNull(body.state), strOrNull(body.official_website), strOrNull(body.eligibility_summary), strOrNull(body.description), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "specialisations": {
      const res = await db.query(
        `UPDATE specialisations SET name = COALESCE($1, name), code = $2, parent_domain = COALESCE($3, parent_domain), course_id = $4, category_id = $5, competitive_exam_id = $6, description = $7, is_active = COALESCE($8, is_active), updated_by = $9, updated_at = NOW() WHERE id = $10 RETURNING *`,
        [strOrNull(body.name), strOrNull(body.code), strOrNull(body.parent_domain), numOrNull(body.course_id), numOrNull(body.category_id), numOrNull(body.competitive_exam_id), strOrNull(body.description), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "books-catalog": {
      const res = await db.query(
        `UPDATE master_books SET title = COALESCE($1, title), isbn = $2, isbn13 = $3, author = $4, publisher = $5, edition = $6, publication_year = $7, language = COALESCE($8, language), category = $9, description = $10, is_active = COALESCE($11, is_active), updated_by = $12, updated_at = NOW() WHERE id = $13 RETURNING *`,
        [strOrNull(body.title || body.name), strOrNull(body.isbn), strOrNull(body.isbn13), strOrNull(body.author), strOrNull(body.publisher), strOrNull(body.edition), body.publication_year ? Number(body.publication_year) : null, strOrNull(body.language), strOrNull(body.category), strOrNull(body.description), body.is_active, actorId, id]
      );
      return res.rows[0];
    }

    case "book-mappings": {
      const verStatus = body.verification_status;
      const verifiedUpdate =
        verStatus === "Verified" || verStatus === "Rejected"
          ? { status: verStatus, by: actorId, at: "NOW()" }
          : { status: verStatus || "Pending Verification", by: null, at: "NULL" };
      const res = await db.query(
        `UPDATE book_academic_mappings SET
           book_id = COALESCE($1, book_id),
           education_system_id = $2,
           education_board_id = $3,
           university_id = $4,
           institution_id = $5,
           curriculum_id = $6,
           academic_programme_course_id = $7,
           academic_level_id = $8,
           class_grade_id = $9,
           academic_year_id = $10,
           year_stage_id = $11,
           semester_id = $12,
           subject_id = $13,
           coaching_category_id = $14,
           competitive_examination_id = $15,
           specialisation_id = $16,
           book_type = COALESCE($17, book_type),
           mapping_status = COALESCE($18, mapping_status),
           verification_status = $19,
           source_reference_url = $20,
           effective_from = $21,
           effective_to = $22,
           remarks = $23,
           verified_by = $24,
           verified_at = ${verifiedUpdate.at},
           updated_by = $25,
           updated_at = NOW()
         WHERE id = $26 RETURNING *`,
        [
          numOrNull(body.book_id),
          numOrNull(body.education_system_id),
          numOrNull(body.education_board_id),
          numOrNull(body.university_id),
          numOrNull(body.institution_id),
          numOrNull(body.curriculum_id),
          numOrNull(body.academic_programme_course_id),
          numOrNull(body.academic_level_id),
          numOrNull(body.class_grade_id),
          numOrNull(body.academic_year_id),
          numOrNull(body.year_stage_id),
          numOrNull(body.semester_id),
          numOrNull(body.subject_id),
          numOrNull(body.coaching_category_id),
          numOrNull(body.competitive_examination_id),
          numOrNull(body.specialisation_id),
          strOrNull(body.book_type),
          strOrNull(body.mapping_status),
          verifiedUpdate.status,
          strOrNull(body.source_reference_url),
          strOrNull(body.effective_from),
          strOrNull(body.effective_to),
          strOrNull(body.remarks),
          verifiedUpdate.by,
          actorId,
          id,
        ]
      );
      return res.rows[0];
    }

    default:
      throw new Error(`Update is not supported for section ${section}`);
  }
}

export async function toggleOrArchiveSectionRecord(
  section: string,
  id: number,
  action: "activate" | "deactivate" | "archive" | "unarchive" | "verify" | "reject" | "delete",
  actorId: number | null,
  sourceTable?: string
) {
  await ensureEducationMasterSchema(db);

  if (section === "book-mappings") {
    if (action === "verify" || action === "reject") {
      const nextStatus = action === "verify" ? "Verified" : "Rejected";
      const res = await db.query(
        `UPDATE book_academic_mappings SET verification_status = $1, verified_by = $2, verified_at = NOW(), updated_by = $2, updated_at = NOW() WHERE id = $3 RETURNING *`,
        [nextStatus, actorId, id]
      );
      return res.rows[0];
    }
    const nextMapStatus = action === "archive" ? "archived" : action === "deactivate" ? "inactive" : "active";
    const res = await db.query(
      `UPDATE book_academic_mappings SET mapping_status = $1, updated_by = $2, updated_at = NOW() WHERE id = $3 RETURNING *`,
      [nextMapStatus, actorId, id]
    );
    return res.rows[0];
  }

  if (section === "hierarchy-links" && action === "delete") {
    await db.query(`DELETE FROM academic_hierarchy_links WHERE id = $1`, [id]);
    return { deleted: true, id };
  }

  if (section === "other-master-data") {
    const tbl =
      sourceTable === "certification_provider"
        ? "certification_providers"
        : sourceTable === "program_type"
          ? "program_types"
          : sourceTable === "section"
            ? "sections"
            : "master_records";
    if (tbl === "master_records") {
      const st = action === "archive" ? "archived" : action === "deactivate" ? "inactive" : "active";
      const res = await db.query(`UPDATE master_records SET status = $1, updated_by = $2, updated_at = NOW() WHERE id = $3 RETURNING *`, [st, actorId, id]);
      return res.rows[0];
    }
    const res = await db.query(`UPDATE ${tbl} SET is_active = $1, updated_at = NOW() WHERE id = $2 RETURNING *`, [action === "activate" || action === "unarchive", id]);
    return res.rows[0];
  }

  if (section === "academic-levels") {
    const st = action === "archive" ? "archived" : action === "deactivate" ? "inactive" : "active";
    const res = await db.query(`UPDATE master_records SET status = $1, updated_by = $2, updated_at = NOW() WHERE id = $3 RETURNING *`, [st, actorId, id]);
    return res.rows[0];
  }

  const tableMap: Record<string, string> = {
    "education-systems": "education_systems",
    "education-boards": "boards",
    "universities": "universities",
    "schools-colleges": "institution_profiles",
    "classes-grades": "categories",
    "coaching-categories": "categories",
    "courses-programmes": "master_courses",
    "curriculums": "curriculums",
    "subjects": "subjects",
    "academic-years": "academic_session_templates",
    "academic-stages": "academic_stages",
    "semesters": "semesters",
    "competitive-examinations": "competitive_examinations",
    "specialisations": "specialisations",
    "books-catalog": "master_books",
  };
  const table = tableMap[section];
  if (!table) throw new Error(`Unsupported section ${section}`);

  if (action === "archive" || action === "unarchive") {
    const isArch = action === "archive";
    const res = await db.query(
      `UPDATE ${table} SET is_archived = $1, archived_at = CASE WHEN $1 THEN NOW() ELSE NULL END, is_active = CASE WHEN $1 THEN FALSE ELSE is_active END, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [isArch, id]
    );
    return res.rows[0];
  }

  const isActive = action === "activate";
  const res = await db.query(
    `UPDATE ${table} SET is_active = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [isActive, id]
  );
  return res.rows[0];
}

export async function deleteMasterRecordSafely(
  section: string,
  id: number,
  actorId: number | null
) {
  await ensureEducationMasterSchema(db);

  if (section === "hierarchy-links") {
    await db.query(`DELETE FROM academic_hierarchy_links WHERE id = $1`, [id]);
    return { deleted: true, id };
  }

  // Dependency checks before allowing deletion
  const depChecks: Record<string, Array<{ table: string; column: string; label: string }>> = {
    "education-systems": [
      { table: "boards", column: "education_system_id", label: "Boards" },
      { table: "universities", column: "education_system_id", label: "Universities" },
      { table: "curriculums", column: "education_system_id", label: "Curriculums" },
      { table: "book_academic_mappings", column: "education_system_id", label: "Book Mappings" },
    ],
    "education-boards": [
      { table: "category_boards", column: "board_id", label: "Mapped Classes" },
      { table: "master_courses", column: "board_id", label: "Courses" },
      { table: "subjects", column: "board_id", label: "Subjects" },
      { table: "institution_profiles", column: "board_id", label: "Institutions" },
      { table: "curriculums", column: "board_id", label: "Curriculums" },
      { table: "book_academic_mappings", column: "education_board_id", label: "Book Mappings" },
    ],
    universities: [
      { table: "master_courses", column: "university_id", label: "Courses" },
      { table: "curriculums", column: "university_id", label: "Curriculums" },
      { table: "book_academic_mappings", column: "university_id", label: "Book Mappings" },
    ],
    "courses-programmes": [
      { table: "master_course_subjects", column: "course_id", label: "Course Subjects" },
      { table: "specialisations", column: "course_id", label: "Specialisations" },
      { table: "book_academic_mappings", column: "academic_programme_course_id", label: "Book Mappings" },
    ],
    subjects: [
      { table: "master_course_subjects", column: "subject_id", label: "Course Subjects" },
      { table: "syllabi", column: "subject_id", label: "Syllabi" },
      { table: "book_academic_mappings", column: "subject_id", label: "Book Mappings" },
    ],
    curriculums: [
      { table: "academic_hierarchy_links", column: "curriculum_id", label: "Hierarchy Links" },
      { table: "book_academic_mappings", column: "curriculum_id", label: "Book Mappings" },
    ],
    "academic-stages": [
      { table: "semesters", column: "default_stage_id", label: "Semesters" },
      { table: "book_academic_mappings", column: "year_stage_id", label: "Book Mappings" },
    ],
    semesters: [
      { table: "book_academic_mappings", column: "semester_id", label: "Book Mappings" },
    ],
    "competitive-examinations": [
      { table: "specialisations", column: "competitive_exam_id", label: "Specialisations" },
      { table: "book_academic_mappings", column: "competitive_examination_id", label: "Book Mappings" },
    ],
    specialisations: [
      { table: "book_academic_mappings", column: "specialisation_id", label: "Book Mappings" },
    ],
    "books-catalog": [
      { table: "book_academic_mappings", column: "book_id", label: "Book Mappings" },
    ],
  };

  const checks = depChecks[section] || [];
  const blockingDeps: string[] = [];
  for (const chk of checks) {
    const res = await db.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM ${chk.table} WHERE ${chk.column} = $1`,
      [id]
    );
    const cnt = res.rows[0]?.cnt ?? 0;
    if (cnt > 0) {
      blockingDeps.push(`${cnt} ${chk.label}`);
    }
  }

  if (blockingDeps.length > 0) {
    const err: any = new Error(
      `Cannot delete record #${id} because it is actively referenced by: ${blockingDeps.join(", ")}. Please Deactivate or Archive it instead.`
    );
    err.statusCode = 409;
    throw err;
  }

  if (section === "book-mappings") {
    await db.query(`DELETE FROM book_academic_mappings WHERE id = $1`, [id]);
    return { deleted: true, id };
  }

  return toggleOrArchiveSectionRecord(section, id, "archive", actorId);
}
