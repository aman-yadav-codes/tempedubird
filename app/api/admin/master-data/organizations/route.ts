import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";

async function ensureMasterCompaniesTable() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS master_companies (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        slug VARCHAR(255),
        industry VARCHAR(100) DEFAULT 'Education & Technology',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const countRes = await db.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM master_companies`
    );

    if ((countRes.rows[0]?.count || 0) === 0) {
      const DEFAULT_COMPANIES = [
        "EduBird Technologies Pvt Ltd",
        "Tata Consultancy Services (TCS)",
        "Infosys Limited",
        "Wipro Technologies",
        "HCL Technologies",
        "Tech Mahindra",
        "Allen Career Institute",
        "Aakash Educational Services",
        "Resonance Eduventures",
        "Physics Wallah (PW)",
        "BYJU'S (Think & Learn)",
        "Unacademy (Sorting Hat Tech)",
        "Vedantu Innovations",
        "Pearson Education India",
        "McGraw Hill Education",
        "Cambridge University Press",
        "Oxford University Press",
        "Delhi Public School Society",
        "Kendriya Vidyalaya Sangathan",
        "National Institute of Technology",
      ];

      for (const name of DEFAULT_COMPANIES) {
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
        await db.query(
          `INSERT INTO master_companies (name, slug) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`,
          [name, slug]
        );
      }
    }
  } catch (err) {
    console.warn("Could not ensure master_companies table", err);
  }
}

function getInt(value: string | null, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export async function GET(req: Request) {
  try {
    await ensureMasterCompaniesTable();

    const url = new URL(req.url);
    const page = getInt(url.searchParams.get("page"), 1);
    const limit = getInt(url.searchParams.get("limit"), 10);
    const offset = (page - 1) * limit;

    const search = url.searchParams.get("search")?.trim() || "";
    const type = url.searchParams.get("type")?.trim() || "";

    // 1. If searching companies (Platform Admin master_companies + platform-created organizations)
    if (type === "company") {
      const params: unknown[] = [];
      let searchClause = "";

      if (search) {
        params.push(`%${search}%`);
        searchClause = `WHERE (name ILIKE $${params.length} OR COALESCE(slug, '') ILIKE $${params.length})`;
      }

      const combinedCte = `
        WITH combined_companies AS (
          SELECT DISTINCT ON (LOWER(TRIM(name)))
            id,
            TRIM(name) AS name,
            slug,
            'company' AS type,
            source,
            is_active,
            created_at
          FROM (
            SELECT
              id,
              name,
              slug,
              'master_company' AS source,
              is_active,
              created_at
            FROM master_companies
            WHERE COALESCE(is_active, TRUE) = TRUE
            UNION ALL
            SELECT
              ip.id,
              ip.name,
              ip.slug,
              'institution_profile' AS source,
              ip.is_active,
              ip.created_at
            FROM institution_profiles ip
            WHERE COALESCE(ip.is_deleted, FALSE) = FALSE
              AND COALESCE(ip.is_active, TRUE) = TRUE
              AND EXISTS (
                SELECT 1
                FROM user_roles ur
                INNER JOIN roles r ON r.id = ur.role_id
                WHERE ur.user_id = ip.created_by
                  AND r.code = 'platform_admin'
              )
          ) all_orgs
          ORDER BY LOWER(TRIM(name)), (source = 'master_company') DESC, id ASC
        )
      `;

      const countResult = await db.query<{ total: number }>(
        `${combinedCte} SELECT COUNT(*)::int AS total FROM combined_companies ${searchClause}`,
        params
      );

      const total = Number(countResult.rows[0]?.total ?? 0);

      const dataResult = await db.query(
        `
        ${combinedCte}
        SELECT id, name, slug, type, source, is_active, created_at
        FROM combined_companies
        ${searchClause}
        ORDER BY name ASC
        LIMIT $${params.length + 1}
        OFFSET $${params.length + 2}
        `,
        [...params, limit, offset]
      );

      return NextResponse.json({
        data: dataResult.rows,
        pageCount: Math.ceil(total / limit) || 1,
        total,
      });
    }

    // 2. Otherwise search educational institutes & universities added by Platform Admin
    const params: unknown[] = [];
    let searchClause = "";

    if (search) {
      params.push(`%${search}%`);
      searchClause = `WHERE (name ILIKE $${params.length} OR COALESCE(slug, '') ILIKE $${params.length})`;
    }

    const institutesCte = `
      WITH combined_institutes AS (
        SELECT DISTINCT ON (LOWER(TRIM(name)))
          id,
          TRIM(name) AS name,
          slug,
          'institution' AS type,
          source,
          'approved' AS status,
          is_active,
          created_at,
          created_at AS reviewed_at,
          NULL AS rejection_reason
        FROM (
          SELECT
            u.id,
            u.name,
            u.slug,
            'university' AS source,
            COALESCE(u.is_active, TRUE) AS is_active,
            u.created_at
          FROM universities u
          WHERE COALESCE(u.is_active, TRUE) = TRUE
            AND COALESCE(u.is_deleted, FALSE) = FALSE
          UNION ALL
          SELECT
            ip.id,
            ip.name,
            ip.slug,
            'institution_profile' AS source,
            ip.is_active,
            ip.created_at
          FROM institution_profiles ip
          WHERE COALESCE(ip.is_deleted, FALSE) = FALSE
            AND COALESCE(ip.is_active, TRUE) = TRUE
            AND (
              ip.institution_type_id IN (4, 5, 7, 8, 9, 27)
              OR EXISTS (
                SELECT 1
                FROM user_roles ur
                INNER JOIN roles r ON r.id = ur.role_id
                WHERE ur.user_id = ip.created_by
                  AND r.code = 'platform_admin'
              )
            )
        ) all_insts
        ORDER BY LOWER(TRIM(name)), (source = 'university') DESC, id ASC
      )
    `;

    const countResult = await db.query<{ total: number }>(
      `${institutesCte} SELECT COUNT(*)::int AS total FROM combined_institutes ${searchClause}`,
      params
    );

    const total = Number(countResult.rows[0]?.total ?? 0);

    const dataResult = await db.query(
      `
      ${institutesCte}
      SELECT
        id,
        name,
        slug,
        type,
        source,
        status,
        is_active,
        created_at,
        reviewed_at,
        rejection_reason
      FROM combined_institutes
      ${searchClause}
      ORDER BY name ASC
      LIMIT $${params.length + 1}
      OFFSET $${params.length + 2}
      `,
      [...params, limit, offset]
    );

    return NextResponse.json({
      data: dataResult.rows,
      pageCount: Math.ceil(total / limit) || 1,
      total,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Something went wrong";
    const status = message === "Forbidden: Admin access required" ? 403 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    await ensureMasterCompaniesTable();

    const body = await req.json();
    const name = body?.name?.trim();

    if (!name) {
      return NextResponse.json({ error: "Company name is required." }, { status: 400 });
    }

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

    const insertRes = await db.query(
      `
      INSERT INTO master_companies (name, slug)
      VALUES ($1, $2)
      ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
      RETURNING *
      `,
      [name, slug]
    );

    return NextResponse.json({ data: insertRes.rows[0] }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Something went wrong";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}