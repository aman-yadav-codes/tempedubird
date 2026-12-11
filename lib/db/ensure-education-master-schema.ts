import type { Pool, PoolClient } from "pg";
import { db as defaultDb } from "@/lib/db/db";

type Queryable = Pool | PoolClient;

let schemaReady = false;
let schemaPromise: Promise<void> | null = null;

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Ensures all Education & Coaching Master Data tables, extensions, indexes,
 * and initial seed records exist cleanly and idempotently without modifying or
 * duplicating existing master data.
 */
export async function ensureEducationMasterSchema(
  client: Queryable = defaultDb
): Promise<void> {
  if (client === defaultDb && schemaReady) return;
  if (client === defaultDb && schemaPromise) return schemaPromise;

  const runner = (async () => {
    // 1. Core Missing Global Master Tables
    await client.query(`
      CREATE TABLE IF NOT EXISTS education_systems (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        code VARCHAR(80) UNIQUE,
        slug VARCHAR(255) UNIQUE NOT NULL,
        system_scope VARCHAR(60) NOT NULL DEFAULT 'general',
        country VARCHAR(100) DEFAULT 'India',
        description TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        archived_at TIMESTAMPTZ,
        created_by INTEGER,
        updated_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE boards
        ADD COLUMN IF NOT EXISTS board_type VARCHAR(60),
        ADD COLUMN IF NOT EXISTS country VARCHAR(100) DEFAULT 'India',
        ADD COLUMN IF NOT EXISTS state VARCHAR(120),
        ADD COLUMN IF NOT EXISTS description TEXT,
        ADD COLUMN IF NOT EXISTS website_url VARCHAR(500),
        ADD COLUMN IF NOT EXISTS education_system_id INTEGER REFERENCES education_systems(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS created_by INTEGER,
        ADD COLUMN IF NOT EXISTS updated_by INTEGER;

      ALTER TABLE universities
        ADD COLUMN IF NOT EXISTS education_system_id INTEGER REFERENCES education_systems(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS created_by INTEGER,
        ADD COLUMN IF NOT EXISTS updated_by INTEGER;

      ALTER TABLE subjects
        ADD COLUMN IF NOT EXISTS subject_category VARCHAR(80),
        ADD COLUMN IF NOT EXISTS description TEXT,
        ADD COLUMN IF NOT EXISTS education_system_id INTEGER REFERENCES education_systems(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS created_by INTEGER,
        ADD COLUMN IF NOT EXISTS updated_by INTEGER;

      ALTER TABLE master_courses
        ADD COLUMN IF NOT EXISTS education_system_id INTEGER REFERENCES education_systems(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS education_level_id INTEGER,
        ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS created_by INTEGER,
        ADD COLUMN IF NOT EXISTS updated_by INTEGER;

      ALTER TABLE academic_session_templates
        ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

      ALTER TABLE institution_profiles
        ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

      ALTER TABLE categories
        ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

      CREATE TABLE IF NOT EXISTS curriculums (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        code VARCHAR(80) UNIQUE,
        slug VARCHAR(255) UNIQUE NOT NULL,
        education_system_id INTEGER REFERENCES education_systems(id) ON DELETE SET NULL,
        board_id INTEGER REFERENCES boards(id) ON DELETE SET NULL,
        university_id INTEGER REFERENCES universities(id) ON DELETE SET NULL,
        curriculum_type VARCHAR(80) DEFAULT 'board_framework',
        version VARCHAR(40) DEFAULT '1.0',
        effective_from DATE,
        effective_to DATE,
        description TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        archived_at TIMESTAMPTZ,
        created_by INTEGER,
        updated_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS academic_stages (
        id SERIAL PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        code VARCHAR(60) UNIQUE,
        stage_number INTEGER NOT NULL DEFAULT 1,
        stage_type VARCHAR(60) NOT NULL DEFAULT 'academic_year',
        education_system_id INTEGER REFERENCES education_systems(id) ON DELETE SET NULL,
        description TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        archived_at TIMESTAMPTZ,
        created_by INTEGER,
        updated_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS semesters (
        id SERIAL PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        code VARCHAR(60) UNIQUE,
        semester_number INTEGER NOT NULL DEFAULT 1,
        term_type VARCHAR(40) NOT NULL DEFAULT 'semester',
        default_stage_id INTEGER REFERENCES academic_stages(id) ON DELETE SET NULL,
        description TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        archived_at TIMESTAMPTZ,
        created_by INTEGER,
        updated_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS competitive_examinations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        code VARCHAR(80) UNIQUE,
        slug VARCHAR(255) UNIQUE NOT NULL,
        coaching_category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        entrance_exam_id INTEGER REFERENCES entrance_exams(id) ON DELETE SET NULL,
        exam_domain VARCHAR(80) NOT NULL DEFAULT 'competitive',
        exam_level VARCHAR(80) DEFAULT 'national',
        conducting_body VARCHAR(255),
        country VARCHAR(100) DEFAULT 'India',
        state VARCHAR(120),
        official_website VARCHAR(500),
        eligibility_summary TEXT,
        description TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        archived_at TIMESTAMPTZ,
        created_by INTEGER,
        updated_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS specialisations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        code VARCHAR(80) UNIQUE,
        slug VARCHAR(255) UNIQUE NOT NULL,
        parent_domain VARCHAR(80) NOT NULL DEFAULT 'degree_spec',
        course_id INTEGER REFERENCES master_courses(id) ON DELETE SET NULL,
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        competitive_exam_id INTEGER REFERENCES competitive_examinations(id) ON DELETE SET NULL,
        description TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        archived_at TIMESTAMPTZ,
        created_by INTEGER,
        updated_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS academic_hierarchy_links (
        id SERIAL PRIMARY KEY,
        hierarchy_track VARCHAR(40) NOT NULL DEFAULT 'school',
        education_system_id INTEGER REFERENCES education_systems(id) ON DELETE SET NULL,
        board_id INTEGER REFERENCES boards(id) ON DELETE SET NULL,
        university_id INTEGER REFERENCES universities(id) ON DELETE SET NULL,
        curriculum_id INTEGER REFERENCES curriculums(id) ON DELETE SET NULL,
        academic_level_id INTEGER,
        class_category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        course_id INTEGER REFERENCES master_courses(id) ON DELETE SET NULL,
        academic_stage_id INTEGER REFERENCES academic_stages(id) ON DELETE SET NULL,
        semester_id INTEGER REFERENCES semesters(id) ON DELETE SET NULL,
        subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
        coaching_category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        competitive_examination_id INTEGER REFERENCES competitive_examinations(id) ON DELETE SET NULL,
        specialisation_id INTEGER REFERENCES specialisations(id) ON DELETE SET NULL,
        is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_by INTEGER,
        updated_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS master_books (
        id SERIAL PRIMARY KEY,
        title VARCHAR(500) NOT NULL,
        isbn VARCHAR(64),
        isbn13 VARCHAR(64),
        author VARCHAR(255),
        publisher VARCHAR(255),
        edition VARCHAR(100),
        publication_year INTEGER,
        language VARCHAR(80) DEFAULT 'English',
        category VARCHAR(150),
        description TEXT,
        cover_image_url TEXT,
        master_product_id INTEGER REFERENCES master_products(id) ON DELETE SET NULL,
        source_library_book_id INTEGER REFERENCES public_library_books(id) ON DELETE SET NULL,
        status VARCHAR(40) NOT NULL DEFAULT 'active',
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        archived_at TIMESTAMPTZ,
        created_by INTEGER,
        updated_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS book_academic_mappings (
        id SERIAL PRIMARY KEY,
        book_id INTEGER NOT NULL REFERENCES master_books(id) ON DELETE RESTRICT,
        education_system_id INTEGER REFERENCES education_systems(id) ON DELETE SET NULL,
        education_board_id INTEGER REFERENCES boards(id) ON DELETE SET NULL,
        university_id INTEGER REFERENCES universities(id) ON DELETE SET NULL,
        institution_id INTEGER REFERENCES institution_profiles(id) ON DELETE SET NULL,
        curriculum_id INTEGER REFERENCES curriculums(id) ON DELETE SET NULL,
        academic_programme_course_id INTEGER REFERENCES master_courses(id) ON DELETE SET NULL,
        academic_level_id INTEGER,
        class_grade_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        academic_year_id INTEGER REFERENCES academic_session_templates(id) ON DELETE SET NULL,
        year_stage_id INTEGER REFERENCES academic_stages(id) ON DELETE SET NULL,
        semester_id INTEGER REFERENCES semesters(id) ON DELETE SET NULL,
        subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
        coaching_category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        competitive_examination_id INTEGER REFERENCES competitive_examinations(id) ON DELETE SET NULL,
        specialisation_id INTEGER REFERENCES specialisations(id) ON DELETE SET NULL,
        book_type VARCHAR(80) NOT NULL DEFAULT 'Reference Book' CHECK (
          book_type IN (
            'Prescribed Textbook',
            'Recommended Book',
            'Reference Book',
            'Supplementary Book',
            'Competitive Exam Preparation Book',
            'General Reading'
          )
        ),
        mapping_status VARCHAR(40) NOT NULL DEFAULT 'active' CHECK (
          mapping_status IN ('active', 'inactive', 'archived')
        ),
        verification_status VARCHAR(40) NOT NULL DEFAULT 'Pending Verification' CHECK (
          verification_status IN ('Pending Verification', 'Verified', 'Rejected')
        ),
        source_reference_url TEXT,
        effective_from DATE,
        effective_to DATE,
        remarks TEXT,
        verified_by INTEGER,
        verified_at TIMESTAMPTZ,
        created_by INTEGER,
        updated_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_curriculums_system_board ON curriculums(education_system_id, board_id, university_id);
      CREATE INDEX IF NOT EXISTS idx_competitive_exams_cat ON competitive_examinations(coaching_category_id, exam_domain);
      CREATE INDEX IF NOT EXISTS idx_hierarchy_links_track ON academic_hierarchy_links(hierarchy_track, education_system_id, board_id, university_id, course_id, subject_id);
      CREATE INDEX IF NOT EXISTS idx_master_books_isbn ON master_books(isbn, title);
      CREATE INDEX IF NOT EXISTS idx_book_mappings_book_id ON book_academic_mappings(book_id);
      CREATE INDEX IF NOT EXISTS idx_book_mappings_scope ON book_academic_mappings(education_system_id, education_board_id, university_id, academic_programme_course_id, class_grade_id, subject_id, competitive_examination_id);
      CREATE INDEX IF NOT EXISTS idx_book_mappings_status ON book_academic_mappings(mapping_status, verification_status);
    `);

    // 2. Seed Education Systems (idempotent)
    await client.query(`
      INSERT INTO education_systems (name, code, slug, system_scope, country, description)
      VALUES
        ('K-12 School Education', 'K12_SCHOOL', 'k12-school-education', 'school', 'India', 'Pre-primary through Senior Secondary school system governed by national and state boards.'),
        ('Higher Education (University / Degree)', 'HIGHER_ED', 'higher-education-university', 'higher_ed', 'India', 'Undergraduate, Postgraduate, and Doctoral programmes governed by universities and statutory councils.'),
        ('Technical & Vocational Education', 'TECH_VOC', 'technical-vocational-education', 'vocational', 'India', 'Polytechnic diplomas, ITI trades, and technical/skill certification programmes.'),
        ('Competitive & Government Exam Coaching', 'COACHING_COMP', 'competitive-government-exam-coaching', 'coaching', 'India', 'Structured coaching tracks for entrance examinations, government job tests, and professional certifications.'),
        ('Open & Distance Learning', 'OPEN_DIST', 'open-distance-learning', 'open', 'India', 'Flexible open schooling and distance degree programmes.'),
        ('International K-12 Systems', 'INTL_SCHOOL', 'international-k12-systems', 'school', 'Global', 'International school frameworks including IB and Cambridge IGCSE.')
      ON CONFLICT (code) DO NOTHING;
    `);

    // 3. Enrich existing boards metadata where missing (never overwriting existing data)
    await client.query(`
      UPDATE boards
      SET board_type = CASE
            WHEN slug ~ 'ib|cambridge|igcse' THEN 'international'
            WHEN slug ~ 'nios|bbose|rsos|mpsos|open' THEN 'open'
            WHEN slug ~ 'msbte|bteup|dte|dote|sbtet|wbscte|ncvt|technical' THEN 'technical'
            WHEN slug ~ 'madrasa|madrasah|vedic|bsmeb|wbbme|msrvvp' THEN 'religious'
            WHEN slug ~ 'cbse|cisce|icse' THEN 'national'
            ELSE 'state'
          END,
          country = COALESCE(NULLIF(country, ''), CASE WHEN slug ~ 'ib|cambridge' THEN 'International' ELSE 'India' END),
          education_system_id = COALESCE(
            education_system_id,
            CASE
              WHEN slug ~ 'ib|cambridge|igcse' THEN (SELECT id FROM education_systems WHERE code = 'INTL_SCHOOL' LIMIT 1)
              WHEN slug ~ 'nios|bbose|rsos|mpsos|open' THEN (SELECT id FROM education_systems WHERE code = 'OPEN_DIST' LIMIT 1)
              WHEN slug ~ 'msbte|bteup|dte|dote|sbtet|wbscte|ncvt|technical' THEN (SELECT id FROM education_systems WHERE code = 'TECH_VOC' LIMIT 1)
              ELSE (SELECT id FROM education_systems WHERE code = 'K12_SCHOOL' LIMIT 1)
            END
          )
      WHERE board_type IS NULL OR education_system_id IS NULL;
    `);

    // 4. Seed Academic Stages & Semesters (idempotent)
    await client.query(`
      INSERT INTO academic_stages (name, code, stage_number, stage_type, description)
      VALUES
        ('Year 1', 'YEAR_1', 1, 'academic_year', 'First academic year of a programme'),
        ('Year 2', 'YEAR_2', 2, 'academic_year', 'Second academic year of a programme'),
        ('Year 3', 'YEAR_3', 3, 'academic_year', 'Third academic year of a programme'),
        ('Year 4', 'YEAR_4', 4, 'academic_year', 'Fourth academic year of a programme'),
        ('Year 5', 'YEAR_5', 5, 'academic_year', 'Fifth academic year / integrated programme'),
        ('Foundational Stage', 'NEP_FOUNDATIONAL', 1, 'phase', 'NEP 2020 Foundational stage (Pre-School to Class 2)'),
        ('Preparatory Stage', 'NEP_PREPARATORY', 2, 'phase', 'NEP 2020 Preparatory stage (Class 3 to Class 5)'),
        ('Middle Stage', 'NEP_MIDDLE', 3, 'phase', 'NEP 2020 Middle stage (Class 6 to Class 8)'),
        ('Secondary Stage', 'NEP_SECONDARY', 4, 'phase', 'NEP 2020 Secondary stage (Class 9 to Class 12)'),
        ('Preliminary Examination (Prelims)', 'EXAM_PRELIMS', 1, 'exam_stage', 'First screening stage of multi-tier competitive examinations'),
        ('Main Examination (Mains)', 'EXAM_MAINS', 2, 'exam_stage', 'Written descriptive/advanced second stage of competitive examinations'),
        ('Interview / Personality Test', 'EXAM_INTERVIEW', 3, 'exam_stage', 'Final oral assessment or document verification stage')
      ON CONFLICT (code) DO NOTHING;

      INSERT INTO semesters (name, code, semester_number, term_type, default_stage_id, description)
      VALUES
        ('Semester 1', 'SEM_1', 1, 'semester', (SELECT id FROM academic_stages WHERE code = 'YEAR_1' LIMIT 1), 'Year 1 - Odd Semester'),
        ('Semester 2', 'SEM_2', 2, 'semester', (SELECT id FROM academic_stages WHERE code = 'YEAR_1' LIMIT 1), 'Year 1 - Even Semester'),
        ('Semester 3', 'SEM_3', 3, 'semester', (SELECT id FROM academic_stages WHERE code = 'YEAR_2' LIMIT 1), 'Year 2 - Odd Semester'),
        ('Semester 4', 'SEM_4', 4, 'semester', (SELECT id FROM academic_stages WHERE code = 'YEAR_2' LIMIT 1), 'Year 2 - Even Semester'),
        ('Semester 5', 'SEM_5', 5, 'semester', (SELECT id FROM academic_stages WHERE code = 'YEAR_3' LIMIT 1), 'Year 3 - Odd Semester'),
        ('Semester 6', 'SEM_6', 6, 'semester', (SELECT id FROM academic_stages WHERE code = 'YEAR_3' LIMIT 1), 'Year 3 - Even Semester'),
        ('Semester 7', 'SEM_7', 7, 'semester', (SELECT id FROM academic_stages WHERE code = 'YEAR_4' LIMIT 1), 'Year 4 - Odd Semester'),
        ('Semester 8', 'SEM_8', 8, 'semester', (SELECT id FROM academic_stages WHERE code = 'YEAR_4' LIMIT 1), 'Year 4 - Even Semester'),
        ('Term 1', 'TERM_1', 1, 'term', (SELECT id FROM academic_stages WHERE code = 'YEAR_1' LIMIT 1), 'First term in school / annual calendar'),
        ('Term 2', 'TERM_2', 2, 'term', (SELECT id FROM academic_stages WHERE code = 'YEAR_1' LIMIT 1), 'Second term in school / annual calendar'),
        ('Annual Session', 'ANNUAL', 1, 'annual', (SELECT id FROM academic_stages WHERE code = 'YEAR_1' LIMIT 1), 'Full annual assessment structure')
      ON CONFLICT (code) DO NOTHING;
    `);

    // 5. Seed initial Curriculums linking existing Systems/Boards/Universities
    await client.query(`
      INSERT INTO curriculums (name, code, slug, education_system_id, board_id, curriculum_type, version, description)
      VALUES
        (
          'CBSE NCERT K-12 Curriculum Framework',
          'CURR_CBSE_NCERT',
          'cbse-ncert-k12-curriculum',
          (SELECT id FROM education_systems WHERE code = 'K12_SCHOOL' LIMIT 1),
          (SELECT id FROM boards WHERE slug LIKE '%cbse%' AND COALESCE(is_deleted, FALSE) = FALSE ORDER BY id ASC LIMIT 1),
          'board_framework',
          'NEP-2020',
          'Standard CBSE and NCERT school curriculum spanning Foundational, Preparatory, Middle, and Secondary stages.'
        ),
        (
          'CISCE (ICSE / ISC) National Curriculum',
          'CURR_CISCE',
          'cisce-icse-isc-curriculum',
          (SELECT id FROM education_systems WHERE code = 'K12_SCHOOL' LIMIT 1),
          (SELECT id FROM boards WHERE slug LIKE '%cisce%' AND COALESCE(is_deleted, FALSE) = FALSE ORDER BY id ASC LIMIT 1),
          'board_framework',
          '2026',
          'CISCE ICSE (Class 1-10) and ISC (Class 11-12) curriculum framework.'
        ),
        (
          'UGC NEP-2020 Choice Based Credit System (CBCS)',
          'CURR_UGC_CBCS',
          'ugc-nep-2020-cbcs',
          (SELECT id FROM education_systems WHERE code = 'HIGHER_ED' LIMIT 1),
          NULL,
          'university_framework',
          'NEP-2020',
          'Higher education semesterised undergraduate & postgraduate credit framework.'
        ),
        (
          'Competitive & Entrance Test Preparation Framework',
          'CURR_COMP_PREP',
          'competitive-exam-prep-framework',
          (SELECT id FROM education_systems WHERE code = 'COACHING_COMP' LIMIT 1),
          NULL,
          'coaching_framework',
          '2026',
          'Standard syllabus and preparation blueprint for national entrance & government job examinations.'
        )
      ON CONFLICT (code) DO NOTHING;
    `);

    // 6. Non-destructively sync existing entrance_exams and category exam nodes into competitive_examinations (only when empty)
    const compCountRes = await client.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM competitive_examinations`
    );
    if ((compCountRes.rows[0]?.cnt ?? 0) === 0) {
      await client.query(`
        INSERT INTO competitive_examinations (
          name, code, slug, coaching_category_id, entrance_exam_id, exam_domain, exam_level,
          conducting_body, country, official_website, eligibility_summary, description
        )
        SELECT
          ee.exam_name,
          'EE_' || ee.id || '_' || UPPER(REGEXP_REPLACE(LEFT(ee.exam_name, 20), '[^a-zA-Z0-9]+', '_', 'g')),
          TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(ee.exam_name), '[^a-z0-9]+', '-', 'g')) || '-ee-' || ee.id,
          NULL,
          ee.id,
          COALESCE(NULLIF(ee.exam_type, ''), 'entrance'),
          'national',
          CASE
            WHEN ee.exam_name ILIKE '%JEE%' OR ee.exam_name ILIKE '%CUET%' THEN 'National Testing Agency (NTA)'
            WHEN ee.exam_name ILIKE '%GATE%' THEN 'IIT / IISc'
            ELSE NULL
          END,
          'India',
          ee.website_url,
          ee.eligibility,
          ee.description
        FROM entrance_exams ee
        ON CONFLICT (slug) DO NOTHING;
      `);

      const catExams = await client.query<{
        id: number;
        name: string;
        slug: string;
        parent_id: number;
        root_parent_id: number;
      }>(`
        SELECT c.id, c.name, c.slug, c.parent_id, p.parent_id AS root_parent_id
        FROM categories c
        JOIN categories p ON p.id = c.parent_id
        WHERE COALESCE(c.is_deleted, FALSE) = FALSE
          AND c.depth = 3
          AND (p.parent_id IN (9, 1163) OR c.parent_id IN (9, 1163))
        ORDER BY c.id ASC
        LIMIT 120
      `);

      for (const row of catExams.rows) {
        const baseSlug = slugify(row.slug || row.name) || `exam-${row.id}`;
        const uniqueSlug = `${baseSlug}-cat-${row.id}`;
        const code = `CAT_EXAM_${row.id}`;
        const domain =
          row.root_parent_id === 9 || row.parent_id === 9
            ? "government_job"
            : "competitive";
        await client.query(
          `INSERT INTO competitive_examinations (
             name, code, slug, coaching_category_id, exam_domain, exam_level, country, description
           )
           VALUES ($1, $2, $3, $4, $5, 'national', 'India', $6)
           ON CONFLICT (slug) DO NOTHING`,
          [
            row.name,
            code,
            uniqueSlug,
            row.parent_id,
            domain,
            `Synced from academic exam taxonomy category #${row.id}`,
          ]
        );
      }
    }

    // 7. Seed initial Specialisations (idempotent)
    await client.query(`
      INSERT INTO specialisations (name, code, slug, parent_domain, description)
      VALUES
        ('Science (PCM - Physics, Chemistry, Mathematics)', 'SPEC_PCM', 'science-pcm', 'stream', 'Senior secondary non-medical science stream'),
        ('Science (PCB - Physics, Chemistry, Biology)', 'SPEC_PCB', 'science-pcb', 'stream', 'Senior secondary medical science stream'),
        ('Commerce & Accountancy', 'SPEC_COMM', 'commerce-accountancy', 'stream', 'Senior secondary commerce & business stream'),
        ('Humanities & Arts', 'SPEC_ARTS', 'humanities-arts', 'stream', 'Senior secondary humanities & social sciences stream'),
        ('Computer Science & Engineering (CSE)', 'SPEC_CSE', 'computer-science-engineering', 'degree_spec', 'Undergraduate & postgraduate computer engineering specialisation'),
        ('Artificial Intelligence & Machine Learning', 'SPEC_AIML', 'artificial-intelligence-ml', 'degree_spec', 'AI, ML & data systems specialisation'),
        ('Finance & Banking', 'SPEC_FIN', 'finance-banking', 'degree_spec', 'Financial management & banking operations specialisation'),
        ('Marketing & Strategy', 'SPEC_MKT', 'marketing-strategy', 'degree_spec', 'Marketing analytics & brand management specialisation')
      ON CONFLICT (code) DO NOTHING;
    `);

    // 8. Populate initial deduplicated master_books from public_library_books ONLY when master_books is empty
    const bookCountRes = await client.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM master_books`
    );
    if ((bookCountRes.rows[0]?.cnt ?? 0) === 0) {
      await client.query(`
        INSERT INTO master_books (
          title, isbn, author, category, description, source_library_book_id, status, is_active
        )
        SELECT DISTINCT ON (clean_title)
          clean_title AS title,
          isbn,
          author,
          category,
          'Deduplicated master book entry linked from existing library book catalog.',
          id AS source_library_book_id,
          'active',
          TRUE
        FROM (
          SELECT
            id,
            TRIM(REGEXP_REPLACE(title, '\\s*\\([^)]*Library Edition\\)\\s*$', '', 'i')) AS clean_title,
            isbn,
            author,
            category
          FROM public_library_books
          WHERE COALESCE(is_active, TRUE) = TRUE AND NULLIF(TRIM(title), '') IS NOT NULL
          ORDER BY id ASC
        ) dedup
        WHERE clean_title <> ''
        ORDER BY clean_title, id ASC;
      `);
    }

    // 9. Keep existing subjects enriched with default categories when NULL
    await client.query(`
      UPDATE subjects
      SET subject_category = CASE
        WHEN code IN ('ENG', 'HIN', 'SAN') THEN 'language'
        WHEN code IN ('AI', 'DSA', 'CS', 'MECH', 'EEE', 'CIVIL') THEN 'technical'
        ELSE 'core'
      END
      WHERE subject_category IS NULL;
    `);

    if (client === defaultDb) {
      schemaReady = true;
    }
  })();

  if (client === defaultDb) {
    schemaPromise = runner;
    try {
      await runner;
    } finally {
      schemaPromise = null;
    }
  } else {
    await runner;
  }
}
