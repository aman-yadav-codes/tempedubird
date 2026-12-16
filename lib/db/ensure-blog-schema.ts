import { db } from "@/lib/db/db";

let blogSchemaReady = false;

export async function ensureBlogPostsTable() {
  if (blogSchemaReady) return;
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS blog_categories (
        id SERIAL PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        slug VARCHAR(150) NOT NULL,
        parent_id INTEGER NULL REFERENCES blog_categories(id) ON DELETE CASCADE,
        institution_id INTEGER NULL REFERENCES institution_profiles(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS blog_posts (
        id SERIAL PRIMARY KEY,
        slug VARCHAR(255) UNIQUE,
        institution_id INTEGER NULL REFERENCES institution_profiles(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        category TEXT DEFAULT 'Academic & Curriculum',
        sub_category TEXT NULL,
        cover_image TEXT NULL,
        video_url TEXT NULL,
        summary TEXT NULL,
        tags TEXT NULL,
        content JSONB NOT NULL DEFAULT '{}'::jsonb,
        content_html TEXT NULL,
        status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'review', 'published')),
        is_featured BOOLEAN DEFAULT FALSE,
        read_time_mins INT DEFAULT 5,
        views_count INT DEFAULT 0,
        publish_at TIMESTAMPTZ NULL,
        published_at TIMESTAMPTZ NULL DEFAULT CURRENT_TIMESTAMP,
        author_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
        author_name VARCHAR(255) NULL,
        author_role VARCHAR(100) NULL DEFAULT 'Educational Contributor',
        author_avatar TEXT NULL,
        meta_title VARCHAR(255) NULL,
        meta_description TEXT NULL,
        meta_keywords TEXT NULL,
        canonical_url TEXT NULL,
        created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
        updated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      -- Ensure newly added columns exist in older database environments
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS slug VARCHAR(255);
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS sub_category TEXT;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS content_html TEXT;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT FALSE;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS read_time_mins INT DEFAULT 5;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS views_count INT DEFAULT 0;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS author_name VARCHAR(255);
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS author_role VARCHAR(100) DEFAULT 'Educational Contributor';
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS author_avatar TEXT;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS meta_title VARCHAR(255);
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS meta_description TEXT;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS meta_keywords TEXT;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS canonical_url TEXT;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS listing_type VARCHAR(100) DEFAULT 'general';
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS business_category_id INTEGER NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS business_category_name VARCHAR(255) NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS category_id INTEGER NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS subcategory_id INTEGER NULL;

      -- Write for Us / Article Submission, Approval, Activation, Payment & Promotion workflow columns
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS submission_source VARCHAR(30) DEFAULT 'admin_created';
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS article_status VARCHAR(30) DEFAULT 'draft';
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS is_approved BOOLEAN DEFAULT FALSE;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS approved_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS rejected_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS rejected_reason TEXT NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS is_published BOOLEAN DEFAULT FALSE;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS activated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS submission_type VARCHAR(20) DEFAULT 'free';
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS contributor_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS contributor_role VARCHAR(120) NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS company_name VARCHAR(255) NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS website_url TEXT NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS author_bio TEXT NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS references_text TEXT NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS additional_images JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS declaration_accepted BOOLEAN DEFAULT FALSE;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS declaration_accepted_at TIMESTAMPTZ NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS promotion_package_id INTEGER NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS promotion_status VARCHAR(30) DEFAULT 'not_promoted';
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS promotion_starts_at TIMESTAMPTZ NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS promotion_expires_at TIMESTAMPTZ NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS promotion_placement VARCHAR(120) NULL;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS is_sponsored BOOLEAN DEFAULT FALSE;
      ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'not_required';

      CREATE TABLE IF NOT EXISTS article_promotion_packages (
        id SERIAL PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        slug VARCHAR(150) NOT NULL,
        price NUMERIC(12,2) NOT NULL DEFAULT 0,
        currency VARCHAR(10) NOT NULL DEFAULT 'INR',
        duration_days INTEGER NOT NULL DEFAULT 30,
        placement_type VARCHAR(100) NOT NULL DEFAULT 'Sponsored Blog Feed & Featured Placement',
        featured_visibility BOOLEAN NOT NULL DEFAULT FALSE,
        description TEXT NULL,
        features JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS article_promotion_payments (
        id SERIAL PRIMARY KEY,
        article_id INTEGER NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
        package_id INTEGER NULL REFERENCES article_promotion_packages(id) ON DELETE SET NULL,
        user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
        amount NUMERIC(12,2) NOT NULL DEFAULT 0,
        currency VARCHAR(10) NOT NULL DEFAULT 'INR',
        payment_method VARCHAR(60) NOT NULL DEFAULT 'online_gateway',
        gateway_provider VARCHAR(60) NULL,
        gateway_order_id VARCHAR(120) NULL,
        gateway_payment_id VARCHAR(120) NULL,
        gateway_signature VARCHAR(255) NULL,
        reference_number VARCHAR(120) NULL,
        proof_url TEXT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
        verified_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
        verified_at TIMESTAMPTZ NULL,
        notes TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS blog_admin_audit_logs (
        id BIGSERIAL PRIMARY KEY,
        article_id INTEGER NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
        actor_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
        actor_name VARCHAR(255) NULL,
        actor_role VARCHAR(100) NULL,
        action VARCHAR(80) NOT NULL,
        previous_state JSONB DEFAULT '{}'::jsonb,
        new_state JSONB DEFAULT '{}'::jsonb,
        notes TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_blog_posts_slug ON blog_posts(slug) WHERE slug IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_blog_posts_institution_status ON blog_posts(institution_id, status, published_at DESC);
      CREATE INDEX IF NOT EXISTS idx_blog_posts_category ON blog_posts(category);
      CREATE INDEX IF NOT EXISTS idx_blog_posts_sub_category ON blog_posts(sub_category);
      CREATE INDEX IF NOT EXISTS idx_blog_posts_featured ON blog_posts(is_featured);
      CREATE INDEX IF NOT EXISTS idx_blog_posts_listing_type ON blog_posts(listing_type);
      CREATE INDEX IF NOT EXISTS idx_blog_posts_business_category_id ON blog_posts(business_category_id);
      CREATE INDEX IF NOT EXISTS idx_blog_posts_submission_source ON blog_posts(submission_source);
      CREATE INDEX IF NOT EXISTS idx_blog_posts_article_status ON blog_posts(article_status);
      CREATE INDEX IF NOT EXISTS idx_blog_posts_contributor_user ON blog_posts(contributor_user_id);
      CREATE INDEX IF NOT EXISTS idx_blog_posts_promotion_status ON blog_posts(promotion_status, promotion_expires_at);
      CREATE INDEX IF NOT EXISTS idx_blog_categories_parent ON blog_categories(parent_id);
      CREATE INDEX IF NOT EXISTS idx_article_promotion_payments_article ON article_promotion_payments(article_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_blog_admin_audit_article ON blog_admin_audit_logs(article_id, created_at DESC);
    `);

    // Backfill workflow flags on legacy admin blog rows cleanly
    await db.query(`
      UPDATE blog_posts
      SET
        submission_source = COALESCE(NULLIF(submission_source, ''), 'admin_created'),
        submission_type = COALESCE(NULLIF(submission_type, ''), 'free'),
        payment_status = COALESCE(NULLIF(payment_status, ''), 'not_required'),
        promotion_status = COALESCE(NULLIF(promotion_status, ''), 'not_promoted'),
        article_status = CASE
          WHEN status = 'published' AND (article_status IS NULL OR article_status = 'draft') THEN 'active'
          WHEN status = 'review' AND (article_status IS NULL OR article_status = 'draft') THEN 'pending_review'
          ELSE COALESCE(NULLIF(article_status, ''), 'draft')
        END,
        is_approved = CASE WHEN status = 'published' THEN TRUE ELSE COALESCE(is_approved, FALSE) END,
        is_published = CASE WHEN status = 'published' THEN TRUE ELSE COALESCE(is_published, FALSE) END
      WHERE article_status IS NULL
         OR submission_source IS NULL
         OR payment_status IS NULL
         OR promotion_status IS NULL
         OR (status = 'published' AND is_published = FALSE AND COALESCE(submission_source, 'admin_created') = 'admin_created');
    `);

    // Backfill any missing slugs for older blog rows
    await db.query(`
      UPDATE blog_posts
      SET slug = LOWER(REGEXP_REPLACE(REGEXP_REPLACE(TRIM(title), '[^a-zA-Z0-9\\s-]', '', 'g'), '\\s+', '-', 'g')) || '-' || id
      WHERE slug IS NULL OR slug = '';
    `);

    // Seed default categories & subcategories if empty
    const catCheck = await db.query<{ count: string }>(`SELECT COUNT(*) as count FROM blog_categories`);
    if (parseInt(catCheck.rows[0]?.count || "0", 10) === 0) {
      await db.query(`
        WITH inserted_parents AS (
          INSERT INTO blog_categories (name, slug, parent_id)
          VALUES 
            ('Academic & Curriculum', 'academic-curriculum', NULL),
            ('Admissions & Counseling', 'admissions-counseling', NULL),
            ('Campus Life & Culture', 'campus-life-culture', NULL),
            ('Exams, Cutoffs & Results', 'exams-cutoffs-results', NULL),
            ('Placements & Career', 'placements-career', NULL),
            ('Scholarships & Financial Aid', 'scholarships-financial-aid', NULL),
            ('Student Activities & Sports', 'student-activities-sports', NULL),
            ('Technology & Innovation', 'technology-innovation', NULL),
            ('Announcements & Notices', 'announcements-notices', NULL)
          RETURNING id, name
        )
        INSERT INTO blog_categories (name, slug, parent_id)
        SELECT sub.name, sub.slug, p.id
        FROM inserted_parents p
        CROSS JOIN LATERAL (
          SELECT * FROM (VALUES
            ('Academic & Curriculum', 'Computer Science & IT', 'computer-science-it'),
            ('Academic & Curriculum', 'Engineering & Technology', 'engineering-technology'),
            ('Academic & Curriculum', 'Management & Business', 'management-business'),
            ('Academic & Curriculum', 'Medical & Healthcare', 'medical-healthcare'),
            ('Admissions & Counseling', 'UG Admissions 2026', 'ug-admissions-2026'),
            ('Admissions & Counseling', 'PG & Masters Guidance', 'pg-masters-guidance'),
            ('Admissions & Counseling', 'Counseling Rounds & Seat Allotment', 'counseling-rounds'),
            ('Exams, Cutoffs & Results', 'JEE & Engineering Entrance', 'jee-engineering-entrance'),
            ('Exams, Cutoffs & Results', 'NEET & Medical Tests', 'neet-medical-tests'),
            ('Exams, Cutoffs & Results', 'CAT / MBA Exams', 'cat-mba-exams'),
            ('Placements & Career', 'Internships & Traineeships', 'internships-traineeships'),
            ('Placements & Career', 'Resume & Interview Prep', 'resume-interview-prep'),
            ('Placements & Career', 'Salary Insights & Tech Hiring', 'salary-insights'),
            ('Campus Life & Culture', 'Hostel & Residential Life', 'hostel-residential-life'),
            ('Campus Life & Culture', 'Student Clubs & Fests', 'student-clubs-fests'),
            ('Technology & Innovation', 'Artificial Intelligence & ML', 'ai-ml'),
            ('Technology & Innovation', 'Full Stack Development', 'fullstack-dev')
          ) AS s(p_name, name, slug)
          WHERE s.p_name = p.name
        ) sub;
      `);
    }

    // Seed comprehensive initial articles if table is empty
    const countCheck = await db.query<{ count: string }>(`SELECT COUNT(*) as count FROM blog_posts`);
    if (parseInt(countCheck.rows[0]?.count || "0", 10) === 0) {
      await db.query(`
        INSERT INTO blog_posts (
          title,
          slug,
          category,
          sub_category,
          summary,
          content_html,
          cover_image,
          status,
          is_featured,
          read_time_mins,
          author_name,
          author_role,
          author_avatar,
          tags,
          published_at
        )
        VALUES 
        (
          'Complete Guide to BCA & Computer Science Career Roadmaps in 2026',
          'complete-guide-to-bca-computer-science-career-roadmaps-2026',
          'Academic & Curriculum',
          'Computer Science & IT',
          'Discover top technical specializations, high-growth engineering domains, full-stack frameworks, and placement strategies for computer applications students.',
          '<h2>Overview of Computer Applications in 2026</h2><p>The field of Computer Applications and Information Technology has evolved rapidly with cloud computing, artificial intelligence, and full-stack software architecture becoming standard industry prerequisites.</p><h3>Key Skill Pillars</h3><ul><li><strong>Data Structures & Algorithmic Thinking:</strong> Crucial for technical interviews and scalable system design.</li><li><strong>Full Stack Web & Mobile Engineering:</strong> Modern frameworks like Next.js, React, Node.js, and TypeScript.</li><li><strong>Cloud Infrastructure & DevOps:</strong> AWS, Docker, Kubernetes, and automated CI/CD pipelines.</li></ul><blockquote>Continuous hands-on project building and open-source contribution remain the highest-yielding habits for computer science aspirants.</blockquote><h3>Placement Strategies</h3><p>Start building real-world projects by your second year. Participate in hackathons, publish your GitHub repositories, and maintain an active technical portfolio.</p>',
          'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=1200&q=80',
          'published',
          true,
          6,
          'Dr. Ananya Sharma',
          'Dean of Computing Sciences',
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
          'BCA, Programming, Career, Tech',
          NOW() - INTERVAL '2 days'
        ),
        (
          'Top Strategies for Cracking National Entrance Exams & Engineering Cutoffs',
          'top-strategies-for-cracking-national-entrance-exams-cutoffs',
          'Exams, Cutoffs & Results',
          'JEE & Engineering Entrance',
          'Master time management, high-yield subject revision, mock test analysis, and stress resilience for competitive entrance assessments.',
          '<h2>Strategic Exam Preparation</h2><p>Scoring in the top percentile of competitive entrance exams requires disciplined consistency, conceptual mastery, and targeted simulation through timed practice tests.</p><h3>1. The 80/20 Revision Rule</h3><p>Focus 80% of your revision energy on the high-weightage core syllabus topics that consistently appear year after year.</p><h3>2. Active Mock Test Analysis</h3><p>Taking a mock test is only half the battle. Spend double the time analyzing your incorrect attempts, time-drains, and calculation slips.</p>',
          'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=1200&q=80',
          'published',
          false,
          5,
          'Prof. Rajesh Verma',
          'Senior Entrance Examiner',
          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
          'Exams, Study Tips, Strategy',
          NOW() - INTERVAL '4 days'
        ),
        (
          'How Modern Institutions Are Transforming Hybrid Classroom Learning',
          'how-modern-institutions-are-transforming-hybrid-classroom-learning',
          'Campus Life & Culture',
          'Student Clubs & Fests',
          'Exploring digital smart campuses, interactive laboratory modules, virtual internships, and next-generation student support systems.',
          '<h2>The Future of Education Delivery</h2><p>Classrooms are no longer restricted to four walls. Hybrid learning models blend dynamic in-person mentorship with anytime-accessible digital study repositories, automated assessments, and interactive doubt resolution.</p>',
          'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1200&q=80',
          'published',
          false,
          4,
          'EduBird Editorial Team',
          'Education Research Desk',
          'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=200&q=80',
          'Campus, Digital Education, Hybrid',
          NOW() - INTERVAL '7 days'
        );
      `);
    }

    blogSchemaReady = true;
  } catch (err) {
    console.error("[ensureBlogPostsTable] Schema verification error:", err);
  }
}

export async function syncExpiredPromotions(): Promise<void> {
  try {
    await ensureBlogPostsTable();
    await db.query(`
      UPDATE blog_posts
      SET promotion_status = 'expired',
          is_featured = CASE WHEN submission_source = 'user_submitted' THEN FALSE ELSE is_featured END,
          updated_at = CURRENT_TIMESTAMP
      WHERE promotion_status = 'active'
        AND promotion_expires_at IS NOT NULL
        AND promotion_expires_at <= CURRENT_TIMESTAMP
    `);
  } catch (err) {
    console.warn("[syncExpiredPromotions] warning:", err);
  }
}

export async function logBlogAdminAction(params: {
  articleId: number;
  actorUserId?: number | null;
  actorName?: string | null;
  actorRole?: string | null;
  action: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  notes?: string | null;
}): Promise<void> {
  try {
    await ensureBlogPostsTable();
    await db.query(
      `INSERT INTO blog_admin_audit_logs (
        article_id, actor_user_id, actor_name, actor_role, action, previous_state, new_state, notes
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
      [
        params.articleId,
        params.actorUserId ?? null,
        params.actorName ?? null,
        params.actorRole ?? null,
        params.action,
        JSON.stringify(params.previousState || {}),
        JSON.stringify(params.newState || {}),
        params.notes ?? null,
      ]
    );
    await db
      .query(
        `INSERT INTO system_audit_logs (
          user_id, user_name, user_role, action_type, resource_type, resource_id, resource_name, description, previous_data, new_data
        ) VALUES ($1, $2, $3, $4, 'BlogArticle', $5, $6, $7, $8::jsonb, $9::jsonb)`,
        [
          params.actorUserId ?? null,
          params.actorName || "Admin",
          params.actorRole || "platform_admin",
          params.action.toUpperCase().slice(0, 50),
          String(params.articleId),
          `Article #${params.articleId}`,
          params.notes || `Blog workflow action: ${params.action}`,
          JSON.stringify(params.previousState || {}),
          JSON.stringify(params.newState || {}),
        ]
      )
      .catch(() => {});
  } catch (err) {
    console.warn("[logBlogAdminAction] warning:", err);
  }
}

export async function createInPlatformArticleNotification(params: {
  userId?: number | null;
  title: string;
  message: string;
  link?: string | null;
}): Promise<void> {
  try {
    if (!params.userId) return;
    await db
      .query(
        `INSERT INTO notifications (user_id, title, message, type, link, is_read)
         VALUES ($1, $2, $3, 'blog_article', $4, FALSE)`,
        [params.userId, params.title, params.message, params.link || "/content-creation"]
      )
      .catch(() => {});
  } catch {
    // In-platform notifications are best-effort only; never send emails
  }
}
