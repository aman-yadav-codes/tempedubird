import { NextRequest, NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/auth/auth";
import { getUserInstitutionIds } from "@/lib/auth/institution-scope";
import { isInstitutionAdminUser, isPersonalFinanceUser, isPlatformAdminUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import {
  createUnifiedFinanceCategory,
  deleteUnifiedFinanceCategory,
  listUnifiedFinanceCategories,
  updateUnifiedFinanceCategory,
  type FinanceScope,
} from "@/lib/queries/finance";

type CurrentUser = Awaited<ReturnType<typeof getAuthenticatedUser>>;

function jsonError(error: unknown, status = 400) {
  return NextResponse.json(
    { error: error instanceof Error ? error.message : "Something went wrong" },
    { status }
  );
}

function userInstitutionIds(user: CurrentUser) {
  const ids = new Set<number>(
    (user.memberships ?? [])
      .filter((membership) =>
        [
          "institution_admin",
          "business_owner",
          "professional_organization",
          "school_owner",
          "college_owner",
          "university_owner",
          "library_owner",
          "pg_owner",
        ].includes(membership.role_code)
      )
      .map((membership) => Number(membership.institution_id))
      .filter((id) => Number.isInteger(id) && id > 0)
  );
  for (const extra of [
    (user as any)?.institution_id,
    (user as any)?.under_institution_id,
    (user as any)?.profile?.institution_id,
    (user as any)?.profile?.under_institution_id,
  ]) {
    const n = Number(extra);
    if (Number.isInteger(n) && n > 0) ids.add(n);
  }
  return ids;
}

async function resolveScope(
  user: CurrentUser,
  institutionId: number | null
): Promise<{ scope: FinanceScope; institutionId: number | null; personalUserId: number | null }> {
  if (isPersonalFinanceUser(user)) {
    return { scope: "institution", institutionId: null, personalUserId: user.id };
  }
  if (isPlatformAdminUser(user)) {
    if (institutionId) {
      let resolvedId = institutionId;
      const bpLink = await db
        .query<{ institution_profile_id: number | null }>(
          `SELECT institution_profile_id FROM business_profiles WHERE id = $1 LIMIT 1`,
          [institutionId]
        )
        .catch(() => ({ rows: [] }));
      if (bpLink.rows[0]?.institution_profile_id) {
        const ipCheck = await db
          .query<{ id: number }>(`SELECT id FROM institution_profiles WHERE id = $1 LIMIT 1`, [institutionId])
          .catch(() => ({ rows: [] }));
        if (!ipCheck.rows[0]) resolvedId = bpLink.rows[0].institution_profile_id;
      }
      return { scope: "institution", institutionId: resolvedId, personalUserId: null };
    }
    return { scope: "platform", institutionId: null, personalUserId: null };
  }

  const institutionIds = userInstitutionIds(user);
  if (user?.id) {
    const dbIds = await getUserInstitutionIds(db, user.id).catch(() => []);
    dbIds.forEach((id) => institutionIds.add(id));
  }

  if (!isInstitutionAdminUser(user) && institutionIds.size === 0) {
    throw new Error("Forbidden: Admin access required");
  }

  let requestedResolvedId = institutionId;
  if (requestedResolvedId && !institutionIds.has(requestedResolvedId)) {
    const bpLink = await db
      .query<{ institution_profile_id: number | null }>(
        `SELECT institution_profile_id FROM business_profiles WHERE id = $1 AND user_id = $2 LIMIT 1`,
        [requestedResolvedId, user.id]
      )
      .catch(() => ({ rows: [] }));
    if (bpLink.rows[0]?.institution_profile_id) {
      requestedResolvedId = bpLink.rows[0].institution_profile_id;
      institutionIds.add(requestedResolvedId);
    }
  }

  const targetId = requestedResolvedId ?? Array.from(institutionIds)[0] ?? null;
  if (!targetId || !institutionIds.has(targetId)) {
    throw new Error("Forbidden: Institution access required");
  }

  return { scope: "institution", institutionId: targetId, personalUserId: null };
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    const searchParams = req.nextUrl.searchParams;
    const instParam = searchParams.get("institutionId");
    const rawInstitutionId = instParam ? Number(instParam) : null;
    const { scope, institutionId, personalUserId } = await resolveScope(
      user,
      Number.isInteger(rawInstitutionId) && (rawInstitutionId ?? 0) > 0 ? rawInstitutionId : null
    );

    const data = await listUnifiedFinanceCategories(db, {
      scope_type: scope,
      institution_id: institutionId,
      personal_user_id: personalUserId,
    });

    return NextResponse.json({ data });
  } catch (error) {
    return jsonError(error, 400);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    const body = await req.json();
    const rawInstitutionId = body.institutionId ? Number(body.institutionId) : null;
    const { scope, institutionId, personalUserId } = await resolveScope(
      user,
      Number.isInteger(rawInstitutionId) && (rawInstitutionId ?? 0) > 0 ? rawInstitutionId : null
    );

    const name = String(body.name || "").trim();
    if (!name) {
      return jsonError("Category name is required", 400);
    }

    const targets = Array.isArray(body.targets)
      ? (body.targets.filter((t: string) => ["income", "expense", "recurring"].includes(t)) as ("income" | "expense" | "recurring")[])
      : [];

    if (targets.length === 0) {
      return jsonError("Select at least one page for this category (Income, Expense, or Recurring Expenses)", 400);
    }

    await createUnifiedFinanceCategory(db, {
      scope_type: scope,
      institution_id: institutionId,
      personal_user_id: personalUserId,
      name,
      targets,
      user_id: user.id,
    });

    const data = await listUnifiedFinanceCategories(db, {
      scope_type: scope,
      institution_id: institutionId,
      personal_user_id: personalUserId,
    });

    return NextResponse.json({ success: true, message: "Finance category created successfully", data });
  } catch (error) {
    return jsonError(error, 400);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    const body = await req.json();
    const rawInstitutionId = body.institutionId ? Number(body.institutionId) : null;
    const { scope, institutionId, personalUserId } = await resolveScope(
      user,
      Number.isInteger(rawInstitutionId) && (rawInstitutionId ?? 0) > 0 ? rawInstitutionId : null
    );

    const oldName = String(body.oldName || "").trim();
    const name = String(body.name || "").trim();
    if (!oldName || !name) {
      return jsonError("Category name is required", 400);
    }

    const targets = Array.isArray(body.targets)
      ? (body.targets.filter((t: string) => ["income", "expense", "recurring"].includes(t)) as ("income" | "expense" | "recurring")[])
      : [];

    if (targets.length === 0) {
      return jsonError("Select at least one page for this category (Income, Expense, or Recurring Expenses)", 400);
    }

    await updateUnifiedFinanceCategory(db, {
      scope_type: scope,
      institution_id: institutionId,
      personal_user_id: personalUserId,
      oldName,
      name,
      targets,
      user_id: user.id,
    });

    const data = await listUnifiedFinanceCategories(db, {
      scope_type: scope,
      institution_id: institutionId,
      personal_user_id: personalUserId,
    });

    return NextResponse.json({ success: true, message: "Category updated successfully", data });
  } catch (error) {
    return jsonError(error, 400);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    const searchParams = req.nextUrl.searchParams;
    const name = searchParams.get("name")?.trim();
    if (!name) {
      return jsonError("Category name is required", 400);
    }

    const instParam = searchParams.get("institutionId");
    const rawInstitutionId = instParam ? Number(instParam) : null;
    const { scope, institutionId, personalUserId } = await resolveScope(
      user,
      Number.isInteger(rawInstitutionId) && (rawInstitutionId ?? 0) > 0 ? rawInstitutionId : null
    );

    await deleteUnifiedFinanceCategory(db, {
      scope_type: scope,
      institution_id: institutionId,
      personal_user_id: personalUserId,
      name,
    });

    const data = await listUnifiedFinanceCategories(db, {
      scope_type: scope,
      institution_id: institutionId,
      personal_user_id: personalUserId,
    });

    return NextResponse.json({ success: true, message: "Category deleted successfully", data });
  } catch (error) {
    return jsonError(error, 400);
  }
}
