import { db } from "@/lib/db/db";
import { ensureEducationMasterSchema } from "@/lib/db/ensure-education-master-schema";

export async function getEducationMasterOverview() {
  await ensureEducationMasterSchema(db);

  const [countsRes, recentRes] = await Promise.all([
    db.query(`
      SELECT
        (SELECT COUNT(*)::int FROM universities WHERE COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE) AS total_universities,
        (SELECT COUNT(*)::int FROM boards WHERE COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE) AS total_boards,
        (SELECT COUNT(*)::int FROM master_courses WHERE COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE) AS total_courses,
        (SELECT COUNT(*)::int FROM categories WHERE category_type = 'academic' AND COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE AND (parent_id IN (1, 2, 3, 4) OR id IN (1155, 1156))) AS total_classes,
        (SELECT COUNT(*)::int FROM subjects WHERE COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE) AS total_subjects,
        (SELECT COUNT(*)::int FROM institution_profiles ip JOIN institution_types it ON it.id = ip.institution_type_id WHERE COALESCE(ip.is_deleted, FALSE) = FALSE AND COALESCE(ip.is_archived, FALSE) = FALSE AND it.name IN ('School', 'College', 'University', 'Institute', 'Coaching Center', 'Education & Coaching')) AS total_institutions,
        (SELECT COUNT(*)::int FROM categories WHERE category_type = 'academic' AND COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE AND parent_id IN (9, 1163)) AS total_coaching_categories,
        (SELECT COUNT(*)::int FROM competitive_examinations WHERE COALESCE(is_archived, FALSE) = FALSE) AS total_competitive_examinations,
        (SELECT COUNT(*)::int FROM education_systems WHERE COALESCE(is_archived, FALSE) = FALSE) AS total_education_systems,
        (SELECT COUNT(*)::int FROM curriculums WHERE COALESCE(is_archived, FALSE) = FALSE) AS total_curriculums,
        (SELECT COUNT(*)::int FROM master_records mr JOIN master_types mt ON mt.id = mr.master_type_id WHERE mt.vertical_id = 5 AND mt.code = 'education_levels') AS total_academic_levels,
        (SELECT COUNT(*)::int FROM academic_session_templates WHERE COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE) AS total_academic_years,
        (SELECT COUNT(*)::int FROM academic_stages WHERE COALESCE(is_archived, FALSE) = FALSE) AS total_academic_stages,
        (SELECT COUNT(*)::int FROM semesters WHERE COALESCE(is_archived, FALSE) = FALSE) AS total_semesters,
        (SELECT COUNT(*)::int FROM specialisations WHERE COALESCE(is_archived, FALSE) = FALSE) AS total_specialisations,
        (SELECT COUNT(*)::int FROM master_books WHERE COALESCE(is_archived, FALSE) = FALSE) AS total_master_books,
        (SELECT COUNT(*)::int FROM book_academic_mappings) AS total_book_mappings,
        (SELECT COUNT(*)::int FROM academic_hierarchy_links) AS total_hierarchy_links
    `),
    db.query(`
      SELECT 'board' AS entity, id, name, updated_at FROM boards WHERE COALESCE(is_deleted, FALSE) = FALSE
      UNION ALL
      SELECT 'university' AS entity, id, name, updated_at FROM universities WHERE COALESCE(is_deleted, FALSE) = FALSE
      UNION ALL
      SELECT 'curriculum' AS entity, id, name, updated_at FROM curriculums
      UNION ALL
      SELECT 'exam' AS entity, id, name, updated_at FROM competitive_examinations
      ORDER BY updated_at DESC NULLS LAST
      LIMIT 8
    `),
  ]);

  return {
    summary: countsRes.rows[0] || {},
    recentUpdates: recentRes.rows,
  };
}

export async function getEducationMasterOptions() {
  await ensureEducationMasterSchema(db);

  const [
    systemsRes,
    boardsRes,
    universitiesRes,
    institutionsRes,
    levelsRes,
    classesRes,
    coursesRes,
    curriculumsRes,
    subjectsRes,
    yearsRes,
    stagesRes,
    semestersRes,
    coachingCatsRes,
    examsRes,
    specialisationsRes,
    booksRes,
    certProvidersRes,
    programTypesRes,
  ] = await Promise.all([
    db.query(`SELECT id, name, code, system_scope FROM education_systems WHERE is_active = TRUE AND COALESCE(is_archived, FALSE) = FALSE ORDER BY name ASC`),
    db.query(`SELECT id, name, board_type, state, country, education_system_id FROM boards WHERE COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE AND is_active = TRUE ORDER BY name ASC`),
    db.query(`SELECT id, name, code, university_type, country, state, education_system_id FROM universities WHERE COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE AND is_active = TRUE ORDER BY name ASC`),
    db.query(`SELECT ip.id, ip.name, ip.board_id, ip.parent_university_id, b.name AS board_name, it.name AS institution_type FROM institution_profiles ip LEFT JOIN institution_types it ON it.id = ip.institution_type_id LEFT JOIN boards b ON b.id = ip.board_id WHERE COALESCE(ip.is_deleted, FALSE) = FALSE AND COALESCE(ip.is_active, TRUE) = TRUE AND it.name IN ('School', 'College', 'University', 'Institute', 'Coaching Center', 'Education & Coaching') ORDER BY ip.name ASC LIMIT 500`),
    db.query(`SELECT mr.id, mr.name, mr.code FROM master_records mr JOIN master_types mt ON mt.id = mr.master_type_id WHERE mt.vertical_id = 5 AND mt.code = 'education_levels' AND mr.status = 'active' ORDER BY mr.display_order ASC, mr.id ASC`),
    db.query(`SELECT c.id, c.name, c.slug, p.name AS level_group FROM categories c LEFT JOIN categories p ON p.id = c.parent_id WHERE c.category_type = 'academic' AND COALESCE(c.is_deleted, FALSE) = FALSE AND (c.parent_id IN (1, 2, 3, 4) OR c.id IN (1155, 1156)) ORDER BY c.id ASC`),
    db.query(`SELECT id, name, code, authority_type, board_id, university_id, education_level_id FROM master_courses WHERE COALESCE(is_deleted, FALSE) = FALSE AND is_active = TRUE ORDER BY name ASC`),
    db.query(`SELECT id, name, code, education_system_id, board_id, university_id, curriculum_type FROM curriculums WHERE is_active = TRUE AND COALESCE(is_archived, FALSE) = FALSE ORDER BY name ASC`),
    db.query(`SELECT id, name, code, subject_category, board_id, course_id FROM subjects WHERE COALESCE(is_deleted, FALSE) = FALSE AND is_active = TRUE ORDER BY name ASC`),
    db.query(`SELECT id, name, start_date, end_date FROM academic_session_templates WHERE COALESCE(is_deleted, FALSE) = FALSE AND is_active = TRUE ORDER BY id DESC`),
    db.query(`SELECT id, name, code, stage_number, stage_type FROM academic_stages WHERE is_active = TRUE AND COALESCE(is_archived, FALSE) = FALSE ORDER BY stage_type ASC, stage_number ASC, id ASC`),
    db.query(`SELECT id, name, code, semester_number, term_type, default_stage_id FROM semesters WHERE is_active = TRUE AND COALESCE(is_archived, FALSE) = FALSE ORDER BY term_type ASC, semester_number ASC, id ASC`),
    db.query(`SELECT c.id, c.name, p.name AS parent_group FROM categories c JOIN categories p ON p.id = c.parent_id WHERE COALESCE(c.is_deleted, FALSE) = FALSE AND c.parent_id IN (9, 1163) ORDER BY p.name ASC, c.name ASC`),
    db.query(`SELECT id, name, code, coaching_category_id, exam_domain, exam_level, conducting_body FROM competitive_examinations WHERE is_active = TRUE AND COALESCE(is_archived, FALSE) = FALSE ORDER BY name ASC`),
    db.query(`SELECT id, name, code, parent_domain, course_id, competitive_exam_id FROM specialisations WHERE is_active = TRUE AND COALESCE(is_archived, FALSE) = FALSE ORDER BY name ASC`),
    db.query(`SELECT id, title, isbn, author, publisher, category FROM master_books WHERE is_active = TRUE AND COALESCE(is_archived, FALSE) = FALSE ORDER BY title ASC LIMIT 500`),
    db.query(`SELECT id, name, provider_type, code FROM certification_providers WHERE COALESCE(is_deleted, FALSE) = FALSE AND is_active = TRUE ORDER BY name ASC`),
    db.query(`SELECT id, name, slug FROM program_types WHERE COALESCE(is_deleted, FALSE) = FALSE AND is_active = TRUE ORDER BY name ASC`),
  ]);

  return {
    educationSystems: systemsRes.rows,
    boards: boardsRes.rows,
    universities: universitiesRes.rows,
    institutions: institutionsRes.rows,
    academicLevels: levelsRes.rows,
    classes: classesRes.rows,
    courses: coursesRes.rows,
    curriculums: curriculumsRes.rows,
    subjects: subjectsRes.rows,
    academicYears: yearsRes.rows,
    academicStages: stagesRes.rows,
    semesters: semestersRes.rows,
    coachingCategories: coachingCatsRes.rows,
    competitiveExaminations: examsRes.rows,
    specialisations: specialisationsRes.rows,
    masterBooks: booksRes.rows,
    certificationProviders: certProvidersRes.rows,
    programTypes: programTypesRes.rows,
  };
}

export async function getRecordDependenciesAndDetails(section: string, id: number) {
  await ensureEducationMasterSchema(db);

  switch (section) {
    case "universities": {
      const [recordRes, coursesRes, instRes, currRes, booksRes] = await Promise.all([
        db.query(`SELECT u.*, es.name AS education_system_name FROM universities u LEFT JOIN education_systems es ON es.id = u.education_system_id WHERE u.id = $1`, [id]),
        db.query(`SELECT id, name, code, duration_value, duration_unit, is_active FROM master_courses WHERE university_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE ORDER BY name ASC LIMIT 50`, [id]),
        db.query(`SELECT ip.id, ip.name, l.city, l.state FROM institution_profiles ip LEFT JOIN locations l ON l.id = ip.location_id WHERE COALESCE(ip.is_deleted, FALSE) = FALSE AND (LOWER(ip.name) = LOWER((SELECT name FROM universities WHERE id = $1 LIMIT 1)) OR ip.parent_university_id IN (SELECT id FROM institution_profiles WHERE LOWER(name) = LOWER((SELECT name FROM universities WHERE id = $1 LIMIT 1)))) LIMIT 25`, [id]),
        db.query(`SELECT id, name, code, version, is_active FROM curriculums WHERE university_id = $1 ORDER BY name ASC`, [id]),
        db.query(`SELECT bam.id AS mapping_id, mb.title, mb.author, mb.isbn, bam.book_type, bam.verification_status, s.name AS subject_name FROM book_academic_mappings bam JOIN master_books mb ON mb.id = bam.book_id LEFT JOIN subjects s ON s.id = bam.subject_id WHERE bam.university_id = $1 LIMIT 30`, [id]),
      ]);
      return {
        record: recordRes.rows[0] || null,
        associations: {
          courses: coursesRes.rows,
          affiliatedInstitutions: instRes.rows,
          curriculums: currRes.rows,
          mappedBooks: booksRes.rows,
        },
      };
    }

    case "education-boards": {
      const [recordRes, classesRes, coursesRes, subjectsRes, instRes, currRes, booksRes] = await Promise.all([
        db.query(`SELECT b.*, es.name AS education_system_name FROM boards b LEFT JOIN education_systems es ON es.id = b.education_system_id WHERE b.id = $1`, [id]),
        db.query(`SELECT c.id, c.name, c.slug FROM category_boards cb JOIN categories c ON c.id = cb.category_id WHERE cb.board_id = $1 AND COALESCE(c.is_deleted, FALSE) = FALSE ORDER BY c.id ASC`, [id]),
        db.query(`SELECT id, name, code, is_active FROM master_courses WHERE board_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE ORDER BY name ASC LIMIT 50`, [id]),
        db.query(`SELECT id, name, code, subject_category FROM subjects WHERE board_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE ORDER BY name ASC LIMIT 50`, [id]),
        db.query(`SELECT id, name, institution_type_id FROM institution_profiles WHERE board_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 25`, [id]),
        db.query(`SELECT id, name, code, version FROM curriculums WHERE board_id = $1 ORDER BY name ASC`, [id]),
        db.query(`SELECT bam.id AS mapping_id, mb.title, mb.author, bam.book_type, bam.verification_status FROM book_academic_mappings bam JOIN master_books mb ON mb.id = bam.book_id WHERE bam.education_board_id = $1 LIMIT 30`, [id]),
      ]);
      return {
        record: recordRes.rows[0] || null,
        associations: {
          classes: classesRes.rows,
          courses: coursesRes.rows,
          subjects: subjectsRes.rows,
          affiliatedInstitutions: instRes.rows,
          curriculums: currRes.rows,
          mappedBooks: booksRes.rows,
        },
      };
    }

    case "courses-programmes": {
      const [recordRes, subjectsRes, specRes, booksRes] = await Promise.all([
        db.query(`SELECT mc.*, al.name AS academic_level_name, b.name AS board_name, COALESCE(u.name, mc.university_name) AS university_label, c.name AS category_name FROM master_courses mc LEFT JOIN master_records al ON al.id = mc.education_level_id LEFT JOIN boards b ON b.id = mc.board_id LEFT JOIN universities u ON u.id = mc.university_id LEFT JOIN categories c ON c.id = mc.category_id WHERE mc.id = $1`, [id]),
        db.query(`SELECT s.id, s.name, s.code, mcs.term_type, mcs.term_number, mcs.term_name FROM master_course_subjects mcs JOIN subjects s ON s.id = mcs.subject_id WHERE mcs.course_id = $1 UNION SELECT id, name, code, term_type, term_number, term_name FROM subjects WHERE course_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE`, [id]),
        db.query(`SELECT id, name, code, parent_domain FROM specialisations WHERE course_id = $1`, [id]),
        db.query(`SELECT bam.id AS mapping_id, mb.title, mb.author, bam.book_type, bam.verification_status FROM book_academic_mappings bam JOIN master_books mb ON mb.id = bam.book_id WHERE bam.academic_programme_course_id = $1 LIMIT 30`, [id]),
      ]);
      return {
        record: recordRes.rows[0] || null,
        associations: {
          subjects: subjectsRes.rows,
          specialisations: specRes.rows,
          mappedBooks: booksRes.rows,
        },
      };
    }

    case "competitive-examinations": {
      const [recordRes, specRes, linksRes, booksRes] = await Promise.all([
        db.query(`SELECT ce.*, c.name AS coaching_category_name FROM competitive_examinations ce LEFT JOIN categories c ON c.id = ce.coaching_category_id WHERE ce.id = $1`, [id]),
        db.query(`SELECT id, name, code FROM specialisations WHERE competitive_exam_id = $1 ORDER BY name ASC`, [id]),
        db.query(`SELECT ahl.id, s.name AS subject_name, ast.name AS stage_name, sp.name AS specialisation_name FROM academic_hierarchy_links ahl LEFT JOIN subjects s ON s.id = ahl.subject_id LEFT JOIN academic_stages ast ON ast.id = ahl.academic_stage_id LEFT JOIN specialisations sp ON sp.id = ahl.specialisation_id WHERE ahl.competitive_examination_id = $1 ORDER BY ahl.sort_order ASC`, [id]),
        db.query(`SELECT bam.id AS mapping_id, mb.title, mb.author, bam.book_type, bam.verification_status FROM book_academic_mappings bam JOIN master_books mb ON mb.id = bam.book_id WHERE bam.competitive_examination_id = $1 LIMIT 30`, [id]),
      ]);
      return {
        record: recordRes.rows[0] || null,
        associations: {
          specialisations: specRes.rows,
          hierarchyLinks: linksRes.rows,
          mappedBooks: booksRes.rows,
        },
      };
    }

    case "subjects": {
      const [recordRes, coursesRes, booksRes] = await Promise.all([
        db.query(`SELECT s.*, b.name AS board_name, mc.name AS course_name, c.name AS category_name FROM subjects s LEFT JOIN boards b ON b.id = s.board_id LEFT JOIN master_courses mc ON mc.id = s.course_id LEFT JOIN categories c ON c.id = s.category_id WHERE s.id = $1`, [id]),
        db.query(`SELECT mc.id, mc.name, mc.code, mcs.term_name FROM master_course_subjects mcs JOIN master_courses mc ON mc.id = mcs.course_id WHERE mcs.subject_id = $1`, [id]),
        db.query(`SELECT bam.id AS mapping_id, mb.title, mb.author, mb.isbn, bam.book_type, bam.verification_status FROM book_academic_mappings bam JOIN master_books mb ON mb.id = bam.book_id WHERE bam.subject_id = $1 LIMIT 30`, [id]),
      ]);
      return {
        record: recordRes.rows[0] || null,
        associations: {
          courses: coursesRes.rows,
          mappedBooks: booksRes.rows,
        },
      };
    }

    case "curriculums": {
      const [recordRes, linksRes, booksRes] = await Promise.all([
        db.query(`SELECT cu.*, es.name AS education_system_name, b.name AS board_name, u.name AS university_name FROM curriculums cu LEFT JOIN education_systems es ON es.id = cu.education_system_id LEFT JOIN boards b ON b.id = cu.board_id LEFT JOIN universities u ON u.id = cu.university_id WHERE cu.id = $1`, [id]),
        db.query(`SELECT ahl.id, ahl.hierarchy_track, c.name AS class_name, mc.name AS course_name, ast.name AS stage_name, sem.name AS semester_name, s.name AS subject_name, sp.name AS specialisation_name FROM academic_hierarchy_links ahl LEFT JOIN categories c ON c.id = ahl.class_category_id LEFT JOIN master_courses mc ON mc.id = ahl.course_id LEFT JOIN academic_stages ast ON ast.id = ahl.academic_stage_id LEFT JOIN semesters sem ON sem.id = ahl.semester_id LEFT JOIN subjects s ON s.id = ahl.subject_id LEFT JOIN specialisations sp ON sp.id = ahl.specialisation_id WHERE ahl.curriculum_id = $1 ORDER BY ahl.sort_order ASC, ahl.id ASC`, [id]),
        db.query(`SELECT bam.id AS mapping_id, mb.title, mb.author, bam.book_type, bam.verification_status FROM book_academic_mappings bam JOIN master_books mb ON mb.id = bam.book_id WHERE bam.curriculum_id = $1 LIMIT 30`, [id]),
      ]);
      return {
        record: recordRes.rows[0] || null,
        associations: {
          hierarchyLinks: linksRes.rows,
          mappedBooks: booksRes.rows,
        },
      };
    }

    case "books-catalog": {
      const [recordRes, mappingsRes] = await Promise.all([
        db.query(`SELECT mb.*, mp.name AS linked_product_name, plb.title AS linked_library_title FROM master_books mb LEFT JOIN master_products mp ON mp.id = mb.master_product_id LEFT JOIN public_library_books plb ON plb.id = mb.source_library_book_id WHERE mb.id = $1`, [id]),
        db.query(`SELECT bam.id, es.name AS education_system_name, b.name AS board_name, u.name AS university_name, mc.name AS course_name, s.name AS subject_name, ce.name AS exam_name, bam.book_type, bam.mapping_status, bam.verification_status FROM book_academic_mappings bam LEFT JOIN education_systems es ON es.id = bam.education_system_id LEFT JOIN boards b ON b.id = bam.education_board_id LEFT JOIN universities u ON u.id = bam.university_id LEFT JOIN master_courses mc ON mc.id = bam.academic_programme_course_id LEFT JOIN subjects s ON s.id = bam.subject_id LEFT JOIN competitive_examinations ce ON ce.id = bam.competitive_examination_id WHERE bam.book_id = $1 ORDER BY bam.id DESC`, [id]),
      ]);
      return {
        record: recordRes.rows[0] || null,
        associations: {
          academicMappings: mappingsRes.rows,
        },
      };
    }

    default:
      return { record: null, associations: {} };
  }
}

export async function mergeDuplicateBoards(
  sourceBoardId: number,
  targetBoardId: number,
  actorId: number | null
) {
  if (!sourceBoardId || !targetBoardId || sourceBoardId === targetBoardId) {
    throw new Error("Source and target board IDs must be valid and distinct");
  }
  await ensureEducationMasterSchema(db);
  const client = await db.connect();
  try {
    await client.query("BEGIN");

    const check = await client.query<{ id: number; name: string }>(
      `SELECT id, name FROM boards WHERE id IN ($1, $2) AND COALESCE(is_deleted, FALSE) = FALSE`,
      [sourceBoardId, targetBoardId]
    );
    if (check.rows.length < 2) {
      throw new Error("Both source and target boards must exist and not be deleted");
    }

    // Reassign category_boards without creating duplicate PK pairs
    await client.query(
      `INSERT INTO category_boards (category_id, board_id)
       SELECT category_id, $2 FROM category_boards WHERE board_id = $1
       ON CONFLICT DO NOTHING`,
      [sourceBoardId, targetBoardId]
    );
    await client.query(`DELETE FROM category_boards WHERE board_id = $1`, [sourceBoardId]);

    // Update all referencing tables
    await client.query(`UPDATE master_courses SET board_id = $2, updated_at = NOW() WHERE board_id = $1`, [sourceBoardId, targetBoardId]);
    await client.query(`UPDATE subjects SET board_id = $2, updated_at = NOW() WHERE board_id = $1`, [sourceBoardId, targetBoardId]);
    await client.query(`UPDATE institution_profiles SET board_id = $2, updated_at = NOW() WHERE board_id = $1`, [sourceBoardId, targetBoardId]);
    await client.query(`UPDATE institution_programs SET board_id = $2, updated_at = NOW() WHERE board_id = $1`, [sourceBoardId, targetBoardId]);
    await client.query(`UPDATE curriculums SET board_id = $2, updated_at = NOW() WHERE board_id = $1`, [sourceBoardId, targetBoardId]);
    await client.query(`UPDATE academic_hierarchy_links SET board_id = $2, updated_at = NOW() WHERE board_id = $1`, [sourceBoardId, targetBoardId]);
    await client.query(`UPDATE book_academic_mappings SET education_board_id = $2, updated_at = NOW() WHERE education_board_id = $1`, [sourceBoardId, targetBoardId]);

    // Non-destructively archive + deactivate duplicate board row
    await client.query(
      `UPDATE boards
       SET is_active = FALSE,
           is_archived = TRUE,
           archived_at = NOW(),
           updated_by = $2,
           updated_at = NOW()
       WHERE id = $1`,
      [sourceBoardId, actorId]
    );

    await client.query("COMMIT");
    return { mergedFrom: sourceBoardId, mergedInto: targetBoardId };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
