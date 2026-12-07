import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { isInstitutionAdminUser, isPlatformAdminUser } from "@/lib/auth/permissions";
import { ensureCompanyPaymentMethodsTable, getCompanyPaymentMethods } from "@/lib/queries/company";
import { getFrontendConfig } from "@/lib/config/frontend-config";

function parsePositiveInt(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const clean = String(val).trim();
  if (!/^\d+$/.test(clean)) return null;
  const num = Number(clean);
  return Number.isInteger(num) && num > 0 ? num : null;
}

type AuthUserLike = {
  full_name?: string | null;
  memberships?: Array<{ institution_id?: number | string | null }>;
  role_codes?: string[];
  is_super_admin?: boolean;
  permissions?: string[];
} | null;

async function resolvePaymentMethodScope(
  req: Request,
  user: AuthUserLike,
  body?: Record<string, unknown>
): Promise<{ businessId: number | null; institutionId: number | null }> {
  const url = new URL(req.url);
  const explicitBizId =
    parsePositiveInt(url.searchParams.get("businessId") || url.searchParams.get("business_id")) ??
    parsePositiveInt(req.headers.get("x-business-id")) ??
    parsePositiveInt(body?.business_id);
  const explicitInstId =
    parsePositiveInt(url.searchParams.get("institutionId") || url.searchParams.get("institution_id")) ??
    parsePositiveInt(req.headers.get("x-institution-id")) ??
    parsePositiveInt(body?.institution_id);

  const config = getFrontendConfig();
  const isPlatform = isPlatformAdminUser(user);

  let businessId = explicitBizId ?? (config.mode === "business" ? config.businessId : null);
  let institutionId = explicitInstId;

  if (!businessId && !institutionId && !isPlatform) {
    const memberInstId = user?.memberships?.find((m) => m.institution_id)?.institution_id;
    institutionId = parsePositiveInt(memberInstId);
  }

  // Note: UI often passes activeInstId/businessId via `?institutionId=160`
  if (!businessId && institutionId) {
    const bpCheck = await db.query(
      `SELECT id, institution_profile_id FROM business_profiles WHERE id = $1 OR institution_profile_id = $1 ORDER BY (id = $1) DESC LIMIT 1`,
      [institutionId]
    );
    if (bpCheck.rows.length > 0) {
      businessId = Number(bpCheck.rows[0].id);
      institutionId = parsePositiveInt(bpCheck.rows[0].institution_profile_id) ?? institutionId;
    }
  } else if (businessId && !institutionId) {
    const bpCheck = await db.query(
      `SELECT institution_profile_id FROM business_profiles WHERE id = $1 LIMIT 1`,
      [businessId]
    );
    institutionId = parsePositiveInt(bpCheck.rows[0]?.institution_profile_id);
  }

  // Ensure institutionId actually exists in institution_profiles to satisfy the FK constraint safely
  if (institutionId) {
    const instExists = await db.query(`SELECT id FROM institution_profiles WHERE id = $1 LIMIT 1`, [institutionId]);
    if (instExists.rows.length === 0) {
      institutionId = null;
    }
  }

  return { businessId, institutionId };
}

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user) && !isInstitutionAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const { businessId, institutionId } = await resolvePaymentMethodScope(req, user);
    const rows = await getCompanyPaymentMethods(db, {
      businessId,
      institutionId,
      activeOnly: false,
    });

    return NextResponse.json({ data: rows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load payment methods";
    console.error("Error in GET /api/admin/company/payment-methods:", err);
    return NextResponse.json({ error: message, data: [] }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user) && !isInstitutionAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    await ensureCompanyPaymentMethodsTable(db);

    const body = await req.json();
    const {
      name,
      method_type,
      display_name,
      upi_id,
      qr_code_url,
      bank_name,
      account_holder_name,
      account_number,
      ifsc_code,
      branch_name,
      account_type,
      gateway_provider,
      merchant_id,
      instructions,
      convenience_fee_percent,
      is_active,
      sort_order,
    } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: "Payment method name is required" }, { status: 400 });
    }

    const { businessId, institutionId } = await resolvePaymentMethodScope(req, user, body);

    const res = await db.query(
      `
      INSERT INTO company_payment_methods (
        business_id,
        institution_id,
        name,
        method_type,
        display_name,
        upi_id,
        qr_code_url,
        bank_name,
        account_holder_name,
        account_number,
        ifsc_code,
        branch_name,
        account_type,
        gateway_provider,
        merchant_id,
        instructions,
        convenience_fee_percent,
        is_active,
        sort_order,
        created_by_name
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
      RETURNING *;
    `,
      [
        businessId,
        institutionId,
        name.trim(),
        method_type || "upi_qr",
        display_name?.trim() || name.trim(),
        upi_id?.trim() || null,
        qr_code_url?.trim() || null,
        bank_name?.trim() || null,
        account_holder_name?.trim() || null,
        account_number?.trim() || null,
        ifsc_code?.trim() || null,
        branch_name?.trim() || null,
        account_type || "Current",
        gateway_provider?.trim() || null,
        merchant_id?.trim() || null,
        instructions?.trim() || null,
        Number(convenience_fee_percent) || 0,
        is_active !== false,
        Number(sort_order) || 0,
        user?.full_name || "Admin",
      ]
    );

    return NextResponse.json({ data: res.rows[0], message: "Payment method created successfully" }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create payment method";
    console.error("Error in POST /api/admin/company/payment-methods:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user) && !isInstitutionAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    await ensureCompanyPaymentMethodsTable(db);

    const body = await req.json();
    const {
      id,
      name,
      method_type,
      display_name,
      upi_id,
      qr_code_url,
      bank_name,
      account_holder_name,
      account_number,
      ifsc_code,
      branch_name,
      account_type,
      gateway_provider,
      merchant_id,
      instructions,
      convenience_fee_percent,
      is_active,
      sort_order,
    } = body;

    if (!id) {
      return NextResponse.json({ error: "Payment method ID is required" }, { status: 400 });
    }

    const res = await db.query(
      `
      UPDATE company_payment_methods
      SET name = COALESCE($1, name),
          method_type = COALESCE($2, method_type),
          display_name = $3,
          upi_id = $4,
          qr_code_url = $5,
          bank_name = $6,
          account_holder_name = $7,
          account_number = $8,
          ifsc_code = $9,
          branch_name = $10,
          account_type = COALESCE($11, account_type),
          gateway_provider = $12,
          merchant_id = $13,
          instructions = $14,
          convenience_fee_percent = COALESCE($15, convenience_fee_percent),
          is_active = COALESCE($16, is_active),
          sort_order = COALESCE($17, sort_order),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $18
      RETURNING *;
    `,
      [
        name ? name.trim() : null,
        method_type || null,
        display_name?.trim() || null,
        upi_id?.trim() || null,
        qr_code_url?.trim() || null,
        bank_name?.trim() || null,
        account_holder_name?.trim() || null,
        account_number?.trim() || null,
        ifsc_code?.trim() || null,
        branch_name?.trim() || null,
        account_type || null,
        gateway_provider?.trim() || null,
        merchant_id?.trim() || null,
        instructions?.trim() || null,
        convenience_fee_percent !== undefined ? Number(convenience_fee_percent) : null,
        is_active !== undefined ? Boolean(is_active) : null,
        sort_order !== undefined ? Number(sort_order) : null,
        id,
      ]
    );

    if (res.rowCount === 0) {
      return NextResponse.json({ error: "Payment method not found" }, { status: 404 });
    }

    return NextResponse.json({ data: res.rows[0], message: "Payment method updated successfully" });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update payment method";
    console.error("Error in PUT /api/admin/company/payment-methods:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isPlatformAdminUser(user) && !isInstitutionAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const url = new URL(req.url);
    const id = url.searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Payment method ID is required" }, { status: 400 });
    }

    await db.query(`DELETE FROM company_payment_methods WHERE id = $1`, [id]);
    return NextResponse.json({ message: "Payment method deleted successfully" });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete payment method";
    console.error("Error in DELETE /api/admin/company/payment-methods:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
