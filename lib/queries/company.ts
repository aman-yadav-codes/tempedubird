import type { Pool, PoolClient } from "pg";

type Queryable = Pool | PoolClient;

export type CompanyPageRow = {
  id: number;
  business_id?: number | null;
  slug: string;
  title: string;
  subtitle: string | null;
  content: string;
  metadata: Record<string, unknown>;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  updated_by?: number | null;
};

export type CompanyFaqRow = {
  id: number;
  business_id?: number | null;
  question: string;
  answer: string;
  category: string;
  sort_order: number;
  is_published: boolean;
  created_at: string;
  updated_at: string;
};

export type CompanyPaymentMethodRow = {
  id: number;
  business_id: number | null;
  institution_id: number | null;
  name: string;
  method_type: string;
  display_name: string | null;
  upi_id: string | null;
  qr_code_url: string | null;
  bank_name: string | null;
  account_holder_name: string | null;
  account_number: string | null;
  ifsc_code: string | null;
  branch_name: string | null;
  account_type: string | null;
  gateway_provider: string | null;
  merchant_id: string | null;
  instructions: string | null;
  convenience_fee_percent: number;
  is_active: boolean;
  sort_order: number;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
};

const DEFAULT_PAGES: Array<{
  slug: string;
  title: string;
  subtitle: string;
  content: string;
  metadata: Record<string, unknown>;
}> = [
  {
    slug: "about-us",
    title: "About EduBird",
    subtitle: "Empowering education through transparent, verified learning networks and modern administration tools.",
    content: `<h2>Welcome to EduBird</h2>
<p>EduBird is a leading educational management and learning platform designed to bridge the gap between students, educators, and institutions. Our platform brings together course discovery, institution verification, classroom management, attendance, fee processing, and performance tracking into one unified experience.</p>
<h3>Our Mission</h3>
<p>Our mission is to make quality education accessible, structured, and manageable for learners and institutions worldwide. We empower schools, colleges, and coaching institutes with modern digital workflows while giving students and parents complete clarity over academic progress.</p>
<h3>What We Offer</h3>
<ul>
  <li><strong>Verified Institutions:</strong> Browse and connect with top-tier accredited institutions and institutes.</li>
  <li><strong>Comprehensive Course Directory:</strong> Explore structured programs across diverse streams and levels.</li>
  <li><strong>Seamless Classroom Management:</strong> Track assignments, exams, attendance, and fee status in real time.</li>
  <li><strong>Dedicated Parent & Student Portals:</strong> Stay informed with direct updates, notices, and progress reports.</li>
</ul>`,
    metadata: {
      highlights: [
        { title: "Quality Education", description: "Vetted institutions and structured courses." },
        { title: "Transparent Administration", description: "Real-time fee, exam, and attendance tracking." },
        { title: "Student-First Design", description: "Accessible tools for learners and parents alike." }
      ]
    }
  },
  {
    slug: "privacy-policy",
    title: "Privacy Policy",
    subtitle: "We are committed to protecting your personal information and your right to privacy.",
    content: `<h2>Privacy Policy</h2>
<p>Last updated: August 14, 2026</p>
<p>This Privacy Policy describes Our policies and procedures on the collection, use, and disclosure of Your information when You use the Service and tells You about Your privacy rights and how the law protects You.</p>

<h3>1. Information We Collect</h3>
<p>While using Our Service, We may ask You to provide Us with certain personally identifiable information that can be used to contact or identify You, including but not limited to:</p>
<ul>
  <li>Email address</li>
  <li>First name and last name</li>
  <li>Phone number</li>
  <li>Address, State, Province, ZIP/Postal code, City</li>
  <li>Academic and enrollment details</li>
</ul>

<h3>2. How We Use Your Information</h3>
<p>EduBird uses the collected data for various purposes:</p>
<ul>
  <li>To provide and maintain our Service</li>
  <li>To notify you about changes to our Service</li>
  <li>To allow you to participate in interactive features of our Service</li>
  <li>To provide customer support</li>
  <li>To monitor the usage of the Service</li>
</ul>

<h3>3. Data Protection & Security</h3>
<p>The security of your data is important to us. We employ industry-standard encryption, role-based access control, and secure database connections to protect your personal information.</p>`,
    metadata: {}
  },
  {
    slug: "contact-us",
    title: "Contact Us",
    subtitle: "Have questions or need assistance? Reach out to our team.",
    content: `<h2>Get in Touch</h2>
<p>Whether you are an institution looking to join EduBird, a student needing technical support, or a parent inquiring about admissions, our team is here to assist you.</p>
<p>Feel free to contact us using the details below or send us a message directly through the contact form.</p>`,
    metadata: {
      email: "support@edubird.com",
      phone: "+91 1234567890",
      address: "Orderly Bazar, Varanasi, Uttar Pradesh, India",
      working_hours: "Monday - Saturday: 9:00 AM - 6:00 PM IST",
      map_embed_url: ""
    }
  },
  {
    slug: "terms-and-conditions",
    title: "Terms & Conditions",
    subtitle: "Please read these terms carefully before using our platform and services.",
    content: `<h2>Terms of Service</h2>
<p>Last updated: August 14, 2026</p>

<h3>1. Acceptance of Terms</h3>
<p>By accessing or using EduBird, you agree to be bound by these Terms and Conditions and our Privacy Policy. If you do not agree, you may not access or use the platform.</p>

<h3>2. User Accounts & Responsibilities</h3>
<p>You are responsible for maintaining the confidentiality of your account credentials and for all activities that occur under your account. You agree to notify us immediately of any unauthorized use.</p>

<h3>3. Acceptable Use</h3>
<p>Users must not engage in any activity that interferes with or disrupts EduBird's services, servers, or networks, nor violate any applicable laws or intellectual property rights.</p>

<h3>4. Modifications</h3>
<p>EduBird reserves the right to modify or replace these terms at any time. Continued use of the platform following any changes constitutes acceptance of those changes.</p>`,
    metadata: {}
  },
  {
    slug: "copyright-policy",
    title: "Copyright Policy",
    subtitle: "Guidelines regarding intellectual property, course material, and content ownership.",
    content: `<h2>Copyright Policy</h2>
<p>All content on EduBird—including text, graphics, logos, software, course templates, examination materials, and media—is the property of EduBird or its content suppliers and is protected by copyright and intellectual property laws.</p>

<h3>1. Intellectual Property Ownership</h3>
<p>Materials provided by institutions remain the property of their respective owners. EduBird is granted a non-exclusive license to host and display such materials for educational purposes on the platform.</p>

<h3>2. Permitted Use</h3>
<p>Users are granted a limited, non-transferable license to access and view content solely for personal, non-commercial educational use.</p>

<h3>3. Reporting Infringement</h3>
<p>If you believe that any content hosted on EduBird infringes upon your copyright, please contact our designated copyright agent at <strong>copyright@edubird.com</strong> with details of the alleged infringement.</p>`,
    metadata: {}
  },
  {
    slug: "refund-policy",
    title: "Refund & Cancellation Policy",
    subtitle: "Understanding fee payments, subscriptions, and refund requests.",
    content: `<h2>Refund Policy</h2>
<p>Last updated: August 14, 2026</p>

<h3>1. Overview</h3>
<p>EduBird facilitates course subscriptions, institution fee payments, and administrative software access. Refund eligibility varies based on the transaction type as detailed below.</p>

<h3>2. Institution Fee Payments</h3>
<p>Tuition fees, admission fees, and examination fees collected on behalf of educational institutions are governed by the respective institution's refund policies. Refund requests for such fees must be submitted directly to the institution.</p>

<h3>3. Platform Subscription & Services</h3>
<p>Platform subscription fees paid directly to EduBird are refundable within 7 days of purchase if no significant services have been utilized. Requests after 7 days are non-refundable except where required by law.</p>

<h3>4. Processing Refunds</h3>
<p>Approved refunds will be processed to the original payment method within 5 to 7 business days.</p>`,
    metadata: {}
  },
  {
    slug: "social-links",
    title: "Social Media Links",
    subtitle: "Manage official social media profiles (Facebook, X/Twitter, Pinterest, WhatsApp, Instagram, YouTube, LinkedIn).",
    content: "<p>Official social media channels and communication handles for your institution.</p>",
    metadata: {
      facebook: "",
      twitter: "",
      pinterest: "",
      whatsapp: "",
      instagram: "",
      youtube: "",
      linkedin: ""
    }
  },
  {
    slug: "faqs",
    title: "Frequently Asked Questions",
    subtitle: "Find answers to commonly asked questions about EduBird, account access, and courses.",
    content: `<p>Explore our frequently asked questions below. If you cannot find the answer you are looking for, please contact our support team.</p>`,
    metadata: {}
  },
  {
    slug: "content-creation",
    title: "Content Creation & Article Publishing",
    subtitle:
      "Share your expertise, publish valuable articles and reach a wider audience through 143GB. Submit original content for editorial review or choose paid promotional opportunities to increase your brand visibility.",
    content: `<p>143GB welcomes authentic, insightful articles from industry professionals, business owners, partners, team members, and contributors across all platform roles. Whether you want to share domain knowledge for free or promote company announcements and solutions through sponsored placement, every submission undergoes editorial review to keep quality high for our readers.</p>`,
    metadata: {
      free_title: "Submit an Article – Free",
      free_cta_label: "Submit Your Article",
      free_benefits: [
        "Submit original articles.",
        "Share knowledge and industry expertise.",
        "Build your author profile.",
        "Get considered for publication on the 143GB blog.",
        "Editorial approval required."
      ],
      paid_title: "Paid Article Promotion",
      paid_cta_label: "Explore Paid Promotion",
      paid_benefits: [
        "Promote your business, brand or services.",
        "Publish sponsored articles.",
        "Feature products and services.",
        "Promote company announcements.",
        "Increase brand visibility.",
        "Get promotional placement according to the selected package."
      ],
      guidelines: [
        "Articles must be original and written by you or with authorized publishing rights.",
        "No plagiarism or copied content from external websites.",
        "No spam, deceptive claims, or excessive keyword stuffing.",
        "No misleading, fabricated, or unverified factual claims.",
        "No prohibited, harmful, defamatory, or illegal content.",
        "No unauthorised copyrighted images; use owned or properly licensed visuals.",
        "Promotional articles highlighting brands, products, or commercial announcements must use the Paid Article Promotion option.",
        "All articles — whether free or paid — are subject to Platform Admin editorial review, approval, and activation.",
        "143GB reserves the right to edit, reject, deactivate, or remove content that violates these guidelines."
      ],
      faqs: [
        {
          question: "Who can submit articles on 143GB?",
          answer: "Any authenticated user across all 143GB platform roles — including Business Owners, Clients, Employees, Partners, Admins, and contributors — can submit original articles using their existing account."
        },
        {
          question: "Does paying for article promotion bypass editorial review?",
          answer: "No. Every paid promotional article still goes through editorial review, approval, and manual activation by Platform Admin before becoming publicly visible."
        },
        {
          question: "How are paid promotion packages priced and verified?",
          answer: "Package pricing, duration, and placement details are configured directly by Platform Admin. Payment status updates only after verified gateway confirmation or Platform Admin payment verification."
        },
        {
          question: "When does an approved article appear on the public blog?",
          answer: "Approval and public activation are separate steps. After an administrator approves and activates your submission, it is published cleanly on the public 143GB Blog."
        }
      ],
      hero_image_url: "",
      promo_image_url: ""
    }
  }
];

const DEFAULT_FAQS = [
  {
    question: "What is EduBird?",
    answer: "EduBird is an all-in-one educational platform connecting students with verified learning institutions, offering course discovery, fee management, classroom updates, and academic analytics.",
    category: "General",
    sort_order: 1
  },
  {
    question: "How do I register as a student?",
    answer: "You can register by clicking the Register button on the top navigation bar, choosing your institution or course, and submitting your details.",
    category: "Account",
    sort_order: 2
  },
  {
    question: "How can institutions join the EduBird platform?",
    answer: "Institutions can contact our partnership team via the Contact Us page or submit an inquiry to support@edubird.com to set up an institution admin profile.",
    category: "Institutions",
    sort_order: 3
  },
  {
    question: "How do fee payments work on EduBird?",
    answer: "Students and parents can view fee breakups and make secure online fee payments directly through their dashboard using UPI, cards, or net banking.",
    category: "Payments",
    sort_order: 4
  },
  {
    question: "Is my personal data secure?",
    answer: "Yes, EduBird uses role-based access control, secure SSL encryption, and strict privacy controls to keep all student and institution data safe.",
    category: "Security",
    sort_order: 5
  }
];

export async function ensureCompanyTables(db: Queryable): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS company_pages (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NULL,
      slug VARCHAR(100) NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NULL,
      content TEXT NOT NULL DEFAULT '',
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      is_published BOOLEAN NOT NULL DEFAULT true,
      updated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await db.query(`ALTER TABLE company_pages ADD COLUMN IF NOT EXISTS business_id INTEGER NULL;`);
  await db.query(`ALTER TABLE company_pages DROP CONSTRAINT IF EXISTS company_pages_slug_key;`);
  await db.query(`DROP INDEX IF EXISTS company_pages_slug_key;`);
  await db.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS uq_company_pages_scope_slug ON company_pages ((COALESCE(business_id, 0)), slug);`
  );

  await db.query(`
    CREATE TABLE IF NOT EXISTS company_faqs (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NULL,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      category VARCHAR(100) NOT NULL DEFAULT 'General',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_published BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await db.query(`ALTER TABLE company_faqs ADD COLUMN IF NOT EXISTS business_id INTEGER NULL;`);

  // Seed default platform pages (business_id IS NULL) if not existing
  for (const page of DEFAULT_PAGES) {
    await db.query(
      `
      INSERT INTO company_pages (business_id, slug, title, subtitle, content, metadata, is_published)
      VALUES (NULL, $1, $2, $3, $4, $5, true)
      ON CONFLICT ((COALESCE(business_id, 0)), slug) DO NOTHING;
      `,
      [page.slug, page.title, page.subtitle, page.content, JSON.stringify(page.metadata)]
    );
  }

  // Seed default FAQs if empty
  const faqCountRes = await db.query(`SELECT COUNT(*)::int AS count FROM company_faqs;`);
  if (faqCountRes.rows[0]?.count === 0) {
    for (const faq of DEFAULT_FAQS) {
      await db.query(
        `
        INSERT INTO company_faqs (question, answer, category, sort_order, is_published)
        VALUES ($1, $2, $3, $4, true);
        `,
        [faq.question, faq.answer, faq.category, faq.sort_order]
      );
    }
  }
}

export async function getAllCompanyPages(
  db: Queryable,
  businessId?: number | null,
  options: { includePlatformFallback?: boolean } = {}
): Promise<CompanyPageRow[]> {
  await ensureCompanyTables(db);
  const includePlatformFallback = options.includePlatformFallback !== false;
  if (businessId && businessId > 0) {
    const bizRes = await db.query(
      `SELECT * FROM company_pages WHERE business_id = $1 ORDER BY id ASC;`,
      [businessId]
    );
    if (!includePlatformFallback) {
      return bizRes.rows;
    }
    const platformRes = await db.query(
      `SELECT * FROM company_pages WHERE business_id IS NULL ORDER BY id ASC;`
    );
    const bySlug = new Map<string, CompanyPageRow>();
    for (const row of platformRes.rows) bySlug.set(row.slug, row);
    for (const row of bizRes.rows) bySlug.set(row.slug, row);
    return Array.from(bySlug.values());
  }
  if (!includePlatformFallback) {
    return [];
  }
  const result = await db.query(`
    SELECT * FROM company_pages WHERE business_id IS NULL ORDER BY id ASC;
  `);
  return result.rows;
}

export async function getCompanyPageBySlug(
  db: Queryable,
  slug: string,
  businessId?: number | null
): Promise<CompanyPageRow | null> {
  try {
    await ensureCompanyTables(db);
    if (businessId && businessId > 0) {
      const result = await db.query(
        `SELECT * FROM company_pages
         WHERE slug = $1
           AND (
             business_id = $2
             OR business_id IN (SELECT institution_profile_id FROM business_profiles WHERE id = $2 AND institution_profile_id IS NOT NULL)
             OR business_id IN (SELECT id FROM business_profiles WHERE institution_profile_id = $2)
             OR business_id IS NULL
           )
         ORDER BY (business_id = $2) DESC, (business_id IS NOT NULL) DESC
         LIMIT 1;`,
        [slug, businessId]
      );
      return result.rows[0] ?? null;
    }
    const result = await db.query(
      `SELECT * FROM company_pages WHERE slug = $1 AND business_id IS NULL LIMIT 1;`,
      [slug]
    );
    return result.rows[0] ?? null;
  } catch (error) {
    console.warn(`getCompanyPageBySlug fallback for ${slug}:`, error);
    return null;
  }
}

export async function updateCompanyPage(
  db: Queryable,
  slug: string,
  data: {
    title?: string;
    subtitle?: string | null;
    content?: string;
    metadata?: Record<string, unknown>;
    is_published?: boolean;
    updated_by?: number | null;
  },
  businessId?: number | null
): Promise<CompanyPageRow | null> {
  await ensureCompanyTables(db);
  const scopeBizId = businessId && businessId > 0 ? businessId : null;
  const existing = await getCompanyPageBySlug(db, slug, scopeBizId);
  const templateFallback = DEFAULT_PAGES.find((p) => p.slug === slug);

  const title = data.title ?? existing?.title ?? templateFallback?.title ?? slug;
  const subtitle = data.subtitle !== undefined ? data.subtitle : (existing?.subtitle ?? templateFallback?.subtitle ?? null);
  const content = data.content ?? existing?.content ?? templateFallback?.content ?? "";
  const metadata = data.metadata
    ? JSON.stringify(data.metadata)
    : JSON.stringify(existing?.metadata ?? templateFallback?.metadata ?? {});
  const is_published = data.is_published !== undefined ? data.is_published : (existing?.is_published ?? true);
  const updated_by = data.updated_by ?? null;

  const result = await db.query(
    `
    INSERT INTO company_pages (business_id, slug, title, subtitle, content, metadata, is_published, updated_by, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, CURRENT_TIMESTAMP)
    ON CONFLICT ((COALESCE(business_id, 0)), slug)
    DO UPDATE SET
      title = EXCLUDED.title,
      subtitle = EXCLUDED.subtitle,
      content = EXCLUDED.content,
      metadata = EXCLUDED.metadata,
      is_published = EXCLUDED.is_published,
      updated_by = EXCLUDED.updated_by,
      updated_at = CURRENT_TIMESTAMP
    RETURNING *;
    `,
    [scopeBizId, slug, title, subtitle, content, metadata, is_published, updated_by]
  );

  return result.rows[0] ?? null;
}

export async function getAllCompanyFaqs(
  db: Queryable,
  publishedOnly = false,
  businessId?: number | null
): Promise<CompanyFaqRow[]> {
  await ensureCompanyTables(db);
  const scopeBizId = businessId && businessId > 0 ? businessId : null;
  const publishedClause = publishedOnly ? "AND is_published = true" : "";

  if (scopeBizId) {
    const bizRes = await db.query(
      `SELECT * FROM company_faqs
       WHERE (
         business_id = $1
         OR business_id IN (SELECT institution_profile_id FROM business_profiles WHERE id = $1 AND institution_profile_id IS NOT NULL)
         OR business_id IN (SELECT id FROM business_profiles WHERE institution_profile_id = $1)
       )
       ${publishedClause}
       ORDER BY sort_order ASC, id ASC;`,
      [scopeBizId]
    );
    if (bizRes.rows.length > 0 || !publishedOnly) {
      return bizRes.rows;
    }
  }

  const result = await db.query(
    `SELECT * FROM company_faqs
     WHERE business_id IS NULL
     ${publishedClause}
     ORDER BY sort_order ASC, id ASC;`
  );
  return result.rows;
}

export async function createCompanyFaq(
  db: Queryable,
  data: { question: string; answer: string; category?: string; sort_order?: number; is_published?: boolean },
  businessId?: number | null
): Promise<CompanyFaqRow> {
  await ensureCompanyTables(db);
  const scopeBizId = businessId && businessId > 0 ? businessId : null;
  const category = data.category || "General";
  const sort_order = data.sort_order ?? 0;
  const is_published = data.is_published ?? true;

  const result = await db.query(
    `
    INSERT INTO company_faqs (business_id, question, answer, category, sort_order, is_published)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING *;
    `,
    [scopeBizId, data.question, data.answer, category, sort_order, is_published]
  );
  return result.rows[0];
}

export async function updateCompanyFaq(
  db: Queryable,
  id: number,
  data: { question?: string; answer?: string; category?: string; sort_order?: number; is_published?: boolean },
  businessId?: number | null
): Promise<CompanyFaqRow | null> {
  await ensureCompanyTables(db);
  const scopeBizId = businessId !== undefined ? (businessId && businessId > 0 ? businessId : null) : undefined;
  const res =
    scopeBizId === undefined
      ? await db.query(`SELECT * FROM company_faqs WHERE id = $1;`, [id])
      : scopeBizId === null
        ? await db.query(`SELECT * FROM company_faqs WHERE id = $1 AND business_id IS NULL;`, [id])
        : await db.query(
            `SELECT * FROM company_faqs
             WHERE id = $1 AND (
               business_id = $2
               OR business_id IN (SELECT institution_profile_id FROM business_profiles WHERE id = $2 AND institution_profile_id IS NOT NULL)
               OR business_id IN (SELECT id FROM business_profiles WHERE institution_profile_id = $2)
             );`,
            [id, scopeBizId]
          );
  const existing = res.rows[0];
  if (!existing) return null;

  const question = data.question ?? existing.question;
  const answer = data.answer ?? existing.answer;
  const category = data.category ?? existing.category;
  const sort_order = data.sort_order !== undefined ? data.sort_order : existing.sort_order;
  const is_published = data.is_published !== undefined ? data.is_published : existing.is_published;

  const result = await db.query(
    `
    UPDATE company_faqs
    SET question = $1, answer = $2, category = $3, sort_order = $4, is_published = $5, updated_at = CURRENT_TIMESTAMP
    WHERE id = $6
    RETURNING *;
    `,
    [question, answer, category, sort_order, is_published, id]
  );
  return result.rows[0] ?? null;
}

export async function deleteCompanyFaq(
  db: Queryable,
  id: number,
  businessId?: number | null
): Promise<boolean> {
  await ensureCompanyTables(db);
  const scopeBizId = businessId !== undefined ? (businessId && businessId > 0 ? businessId : null) : undefined;
  const result =
    scopeBizId === undefined
      ? await db.query(`DELETE FROM company_faqs WHERE id = $1;`, [id])
      : scopeBizId === null
        ? await db.query(`DELETE FROM company_faqs WHERE id = $1 AND business_id IS NULL;`, [id])
        : await db.query(
            `DELETE FROM company_faqs
             WHERE id = $1 AND (
               business_id = $2
               OR business_id IN (SELECT institution_profile_id FROM business_profiles WHERE id = $2 AND institution_profile_id IS NOT NULL)
               OR business_id IN (SELECT id FROM business_profiles WHERE institution_profile_id = $2)
             );`,
            [id, scopeBizId]
          );
  return (result.rowCount ?? 0) > 0;
}

export async function ensureCompanyPaymentMethodsTable(db: Queryable): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS company_payment_methods (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NULL,
      institution_id INTEGER REFERENCES institution_profiles(id) ON DELETE SET NULL,
      name VARCHAR(255) NOT NULL,
      method_type VARCHAR(50) NOT NULL DEFAULT 'upi_qr',
      display_name VARCHAR(255),
      upi_id VARCHAR(255),
      qr_code_url TEXT,
      bank_name VARCHAR(255),
      account_holder_name VARCHAR(255),
      account_number VARCHAR(100),
      ifsc_code VARCHAR(50),
      branch_name VARCHAR(255),
      account_type VARCHAR(50) DEFAULT 'Current',
      gateway_provider VARCHAR(100),
      merchant_id VARCHAR(255),
      instructions TEXT,
      convenience_fee_percent NUMERIC(5, 2) DEFAULT 0,
      is_active BOOLEAN DEFAULT true,
      sort_order INTEGER DEFAULT 0,
      created_by_name VARCHAR(255),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `);
  await db.query(`ALTER TABLE company_payment_methods ADD COLUMN IF NOT EXISTS business_id INTEGER NULL;`);
}

export async function getCompanyPaymentMethods(
  db: Queryable,
  options: {
    businessId?: number | null;
    institutionId?: number | null;
    activeOnly?: boolean;
  } = {}
): Promise<CompanyPaymentMethodRow[]> {
  await ensureCompanyPaymentMethodsTable(db);
  const { businessId = null, institutionId = null, activeOnly = true } = options;
  const bizScope = businessId && businessId > 0 ? businessId : null;
  const instScope = institutionId && institutionId > 0 ? institutionId : null;
  const activeClause = activeOnly ? "AND COALESCE(is_active, true) = true" : "";

  if (bizScope || instScope) {
    const res = await db.query(
      `SELECT * FROM company_payment_methods
       WHERE (
         ($1::int IS NOT NULL AND (
           business_id = $1
           OR institution_id = $1
           OR institution_id IN (SELECT institution_profile_id FROM business_profiles WHERE id = $1 AND institution_profile_id IS NOT NULL)
           OR business_id IN (SELECT id FROM business_profiles WHERE institution_profile_id = $1)
         ))
         OR ($2::int IS NOT NULL AND (
           business_id = $2
           OR institution_id = $2
           OR business_id IN (SELECT id FROM business_profiles WHERE institution_profile_id = $2)
         ))
       )
       ${activeClause}
       ORDER BY is_active DESC, sort_order ASC, id ASC;`,
      [bizScope, instScope]
    );
    return res.rows || [];
  }

  const res = await db.query(
    `SELECT * FROM company_payment_methods
     WHERE business_id IS NULL AND institution_id IS NULL
     ${activeClause}
     ORDER BY is_active DESC, sort_order ASC, id ASC;`
  );
  return res.rows || [];
}
