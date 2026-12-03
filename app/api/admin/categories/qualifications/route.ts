import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";

export async function GET(req: Request) {
    try {
        await requireAdmin(req);

        const url = new URL(req.url);

        const page =
            Number(url.searchParams.get("page")) || 1;

        const limit =
            Number(url.searchParams.get("limit")) || 10;

        const offset = (page - 1) * limit;

        const search =
            url.searchParams.get("search")?.trim() || "";

        const params: unknown[] = [];
        const where: string[] = [
            `mt.code = 'qualifications'`,
            `mr.status = 'active'`,
        ];

        if (search) {
            params.push(search);

            where.push(`
                LOWER(
                    REGEXP_REPLACE(
                    mr.name,
                    '[^a-zA-Z0-9]',
                    '',
                    'g'
                    )
                )
                ILIKE
                CONCAT(
                    '%',
                    LOWER(
                    REGEXP_REPLACE(
                        $${params.length},
                        '[^a-zA-Z0-9]',
                        '',
                        'g'
                    )
                    ),
                    '%'
                )
                `);
        }

        const whereSql = `
      WHERE ${where.join(" AND ")}
    `;

        const countResult = await db.query<{
            total: string;
        }>(
            `
      SELECT COUNT(*)::int AS total
      FROM master_records mr
      INNER JOIN master_types mt ON mt.id = mr.master_type_id
      ${whereSql}
      `,
            params
        );

        const total = Number(
            countResult.rows[0]?.total ?? 0
        );

        const result = await db.query(
            `
      SELECT
        mr.id,
        mr.name,
        COALESCE(mr.slug, mr.code) AS slug
      FROM master_records mr
      INNER JOIN master_types mt ON mt.id = mr.master_type_id
      ${whereSql}
      ORDER BY mr.display_order ASC, mr.name ASC
      LIMIT $${params.length + 1}
      OFFSET $${params.length + 2}
      `,
            [...params, limit, offset]
        );

        return NextResponse.json({
            data: result.rows,
            total,
            pageCount: Math.ceil(total / limit),
        });
        } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Something went wrong";
        return NextResponse.json(
            {
                error: message,
            },
            {
                status:
                    message ===
                        "Forbidden: Admin access required"
                        ? 403
                        : 400,
            }
        );
    }
}