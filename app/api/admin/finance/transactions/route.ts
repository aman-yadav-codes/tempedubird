import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { getUserInstitutionIds } from "@/lib/auth/institution-scope";
import { isInstitutionAdminUser, isPersonalTransactionUser, isPlatformAdminUser } from "@/lib/auth/permissions";
import { ensureFinanceIncomeSchema } from "@/lib/queries/finance";

type CurrentUser = Awaited<ReturnType<typeof getAuthenticatedUser>>;

function userInstitutionIds(user: CurrentUser): Set<number> {
  const ids = new Set<number>();
  (user.memberships ?? []).forEach((membership) => {
    const id = Number(membership.institution_id);
    if (Number.isInteger(id) && id > 0) ids.add(id);
  });
  const directId = Number((user as any)?.institution_id);
  if (Number.isInteger(directId) && directId > 0) ids.add(directId);
  const underId = Number((user as any)?.under_institution_id);
  if (Number.isInteger(underId) && underId > 0) ids.add(underId);
  const profileInstId = Number((user as any)?.profile?.under_institution_id || (user as any)?.profile?.institution_id);
  if (Number.isInteger(profileInstId) && profileInstId > 0) ids.add(profileInstId);
  return ids;
}

function resolveScope(
  user: CurrentUser,
  requestedInstitutionId?: number | null
): { scope: "platform" | "institution" | "personal"; institutionId: number | null } {
  if (isPersonalTransactionUser(user)) {
    return { scope: "personal", institutionId: null };
  }
  const isPlatform = isPlatformAdminUser(user);
  const institutionIds = userInstitutionIds(user);

  if (isPlatform && requestedInstitutionId) {
    return { scope: "institution", institutionId: requestedInstitutionId };
  }
  if (isPlatform && !requestedInstitutionId) {
    return { scope: "platform", institutionId: null };
  }
  if (requestedInstitutionId) {
    if (institutionIds.has(requestedInstitutionId) || institutionIds.size === 0) {
      return { scope: "institution", institutionId: requestedInstitutionId };
    }
  }
  const firstId = Array.from(institutionIds)[0] ?? null;
  return { scope: "institution", institutionId: firstId };
}

async function resolveEffectiveScope(
  queryable: Pick<typeof db, "query">,
  user: CurrentUser,
  requestedInstitutionId?: number | null
): Promise<{ scope: "platform" | "institution" | "personal"; institutionId: number | null }> {
  const resolved = resolveScope(user, requestedInstitutionId);
  if (resolved.scope === "personal") {
    return { scope: "personal", institutionId: null };
  }
  let institutionId = resolved.institutionId;

  if (resolved.scope === "institution" && !institutionId && user?.id) {
    const dbInstIds = await getUserInstitutionIds(queryable as any, user.id).catch(() => []);
    institutionId = dbInstIds[0] ?? null;
  }

  if (institutionId) {
    const ipCheck = await queryable
      .query<{ id: number }>(`SELECT id FROM institution_profiles WHERE id = $1 LIMIT 1`, [institutionId])
      .catch(() => ({ rows: [] }));
    if (!ipCheck.rows[0]) {
      const bpLink = await queryable
        .query<{ institution_profile_id: number | null }>(
          `SELECT institution_profile_id FROM business_profiles WHERE id = $1 LIMIT 1`,
          [institutionId]
        )
        .catch(() => ({ rows: [] }));
      institutionId = bpLink.rows[0]?.institution_profile_id ?? null;
    }
  }

  return { scope: resolved.scope, institutionId };
}

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureFinanceIncomeSchema(db).catch(() => {});

    const { searchParams } = new URL(req.url);
    const requestedInstitutionId = searchParams.get("institutionId") ? Number(searchParams.get("institutionId")) : null;
    const { scope, institutionId } = await resolveEffectiveScope(db, user, requestedInstitutionId);

    const type = searchParams.get("type") || "all"; // all | income | expense
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");
    const search = searchParams.get("search")?.trim().toLowerCase() || "";
    const paymentStatus = searchParams.get("paymentStatus") || "all";
    const paymentMethod = searchParams.get("paymentMethod") || "all";
    const transactionStatus = searchParams.get("transactionStatus") || "all";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(5, parseInt(searchParams.get("limit") || "20", 10)));
    const offset = (page - 1) * limit;

    // Fetch Income Entries
    const incomeConditions: string[] = ["1=1"];
    const incomeParams: any[] = [];
    let pIdx = 1;

    if (scope === "personal") {
      incomeConditions.push(`fie.institution_id IS NULL AND fie.created_by = $${pIdx++}`);
      incomeParams.push(user.id);
    } else if (scope === "institution" && institutionId) {
      incomeConditions.push(`fie.institution_id = $${pIdx++}`);
      incomeParams.push(institutionId);
    } else if (scope === "platform") {
      incomeConditions.push(`fie.scope_type = 'platform'`);
    } else {
      incomeConditions.push(`(fie.institution_id IS NULL AND fie.created_by = $${pIdx++})`);
      incomeParams.push(user.id);
    }

    if (fromDate) {
      incomeConditions.push(`fie.income_date >= $${pIdx++}`);
      incomeParams.push(fromDate);
    }
    if (toDate) {
      incomeConditions.push(`fie.income_date <= $${pIdx++}`);
      incomeParams.push(toDate);
    }
    if (paymentStatus !== "all") {
      incomeConditions.push(`COALESCE(fie.payment_status, 'paid') = $${pIdx++}`);
      incomeParams.push(paymentStatus);
    }
    if (paymentMethod !== "all") {
      incomeConditions.push(`fie.payment_method = $${pIdx++}`);
      incomeParams.push(paymentMethod);
    }
    if (transactionStatus !== "all") {
      incomeConditions.push(`COALESCE(fie.transaction_status, 'completed') = $${pIdx++}`);
      incomeParams.push(transactionStatus);
    }
    if (search) {
      incomeConditions.push(`(
        LOWER(COALESCE(fie.payer_name, fie.paid_by_label, '')) LIKE $${pIdx}
        OR LOWER(COALESCE(fie.description, '')) LIKE $${pIdx}
        OR LOWER(COALESCE(fie.reference_no, '')) LIKE $${pIdx}
        OR LOWER(COALESCE(inv.invoice_number, '')) LIKE $${pIdx}
        OR LOWER(COALESCE(fic.name, '')) LIKE $${pIdx}
      )`);
      incomeParams.push(`%${search}%`);
      pIdx++;
    }

    // Fetch Expense Entries
    const expenseConditions: string[] = ["1=1"];
    const expenseParams: any[] = [];
    let epIdx = 1;

    if (scope === "personal") {
      expenseConditions.push(`fee.institution_id IS NULL AND fee.created_by = $${epIdx++}`);
      expenseParams.push(user.id);
    } else if (scope === "institution" && institutionId) {
      expenseConditions.push(`fee.institution_id = $${epIdx++}`);
      expenseParams.push(institutionId);
    } else if (scope === "platform") {
      expenseConditions.push(`fee.scope_type = 'platform'`);
    } else {
      expenseConditions.push(`(fee.institution_id IS NULL AND fee.created_by = $${epIdx++})`);
      expenseParams.push(user.id);
    }

    if (fromDate) {
      expenseConditions.push(`fee.expense_date >= $${epIdx++}`);
      expenseParams.push(fromDate);
    }
    if (toDate) {
      expenseConditions.push(`fee.expense_date <= $${epIdx++}`);
      expenseParams.push(toDate);
    }
    if (paymentStatus !== "all") {
      expenseConditions.push(`COALESCE(fee.payment_status, 'paid') = $${epIdx++}`);
      expenseParams.push(paymentStatus);
    }
    if (paymentMethod !== "all") {
      expenseConditions.push(`fee.payment_method = $${epIdx++}`);
      expenseParams.push(paymentMethod);
    }
    if (transactionStatus !== "all") {
      expenseConditions.push(`COALESCE(fee.transaction_status, 'completed') = $${epIdx++}`);
      expenseParams.push(transactionStatus);
    }
    if (search) {
      expenseConditions.push(`(
        LOWER(COALESCE(fee.vendor_name, fee.paid_to_label, fee.paid_to, '')) LIKE $${epIdx}
        OR LOWER(COALESCE(fee.description, '')) LIKE $${epIdx}
        OR LOWER(COALESCE(fee.reference_no, fee.invoice_no, '')) LIKE $${epIdx}
        OR LOWER(COALESCE(fec.name, '')) LIKE $${epIdx}
      )`);
      expenseParams.push(`%${search}%`);
      epIdx++;
    }

    // Calculate Summary Metrics
    const incomeMetricsQuery = `
      SELECT 
        COUNT(*)::INT AS count,
        COALESCE(SUM(fie.amount), 0)::NUMERIC AS total_amount,
        COALESCE(SUM(COALESCE(fie.amount_received, fie.amount)), 0)::NUMERIC AS total_received,
        COALESCE(SUM(COALESCE(fie.pending_amount, 0)), 0)::NUMERIC AS total_pending
      FROM finance_income_entries fie
      WHERE ${scope === "personal" ? `fie.institution_id IS NULL AND fie.created_by = ${user.id}` : scope === "institution" && institutionId ? `fie.institution_id = ${institutionId}` : scope === "platform" ? "fie.scope_type = 'platform'" : `fie.institution_id IS NULL AND fie.created_by = ${user.id}`}
        AND COALESCE(fie.transaction_status, 'completed') != 'cancelled'
    `;

    const expenseMetricsQuery = `
      SELECT 
        COUNT(*)::INT AS count,
        COALESCE(SUM(fee.amount), 0)::NUMERIC AS total_amount,
        COALESCE(SUM(COALESCE(fee.amount_paid, fee.amount)), 0)::NUMERIC AS total_paid,
        COALESCE(SUM(COALESCE(fee.outstanding_amount, 0)), 0)::NUMERIC AS total_outstanding
      FROM finance_expense_entries fee
      WHERE ${scope === "personal" ? `fee.institution_id IS NULL AND fee.created_by = ${user.id}` : scope === "institution" && institutionId ? `fee.institution_id = ${institutionId}` : scope === "platform" ? "fee.scope_type = 'platform'" : `fee.institution_id IS NULL AND fee.created_by = ${user.id}`}
        AND COALESCE(fee.transaction_status, 'completed') != 'cancelled'
    `;

    const [incomeMetricsRes, expenseMetricsRes] = await Promise.all([
      db.query(incomeMetricsQuery),
      db.query(expenseMetricsQuery),
    ]);

    const totalIncome = Number(incomeMetricsRes.rows[0]?.total_amount || 0);
    const totalExpenses = Number(expenseMetricsRes.rows[0]?.total_amount || 0);
    const incomeReceived = Number(incomeMetricsRes.rows[0]?.total_received || 0);
    const expensePaid = Number(expenseMetricsRes.rows[0]?.total_paid || 0);
    const incomePending = Number(incomeMetricsRes.rows[0]?.total_pending || 0);
    const expensePending = Number(expenseMetricsRes.rows[0]?.total_outstanding || 0);
    const incomeCount = Number(incomeMetricsRes.rows[0]?.count || 0);
    const expenseCount = Number(expenseMetricsRes.rows[0]?.count || 0);

    const summary = {
      totalIncome,
      totalExpenses,
      netBalance: totalIncome - totalExpenses,
      paidAmount: incomeReceived + expensePaid,
      pendingAmount: incomePending + expensePending,
      incomeCount,
      expenseCount,
      totalTransactions: incomeCount + expenseCount,
    };

    // Query for List Data
    let incomeQuery = "";
    if (type === "all" || type === "income") {
      incomeQuery = `
        SELECT 
          'TXN-INC-' || fie.id AS transaction_id,
          fie.id AS raw_id,
          'income' AS transaction_type,
          fie.income_date AS transaction_date,
          COALESCE(fie.payer_name, fie.paid_by_label, 'Customer') AS party_name,
          fie.customer_phone AS party_phone,
          fie.customer_email AS party_email,
          fic.name AS category_name,
          fie.category_id,
          fie.payment_method,
          COALESCE(fie.payment_status, 'paid') AS payment_status,
          COALESCE(fie.transaction_status, 'completed') AS transaction_status,
          fie.amount AS total_amount,
          COALESCE(fie.amount_received, fie.amount) AS amount_settled,
          COALESCE(fie.pending_amount, 0) AS balance_pending,
          fie.subtotal,
          fie.discount_amount,
          fie.tax_amount,
          fie.description,
          fie.reference_no,
          inv.invoice_number AS bill_number,
          inv.id AS invoice_id,
          fie.invoice_url AS document_url,
          fie.items,
          COALESCE(u.full_name, 'Admin') AS created_by_name,
          fie.created_at
        FROM finance_income_entries fie
        LEFT JOIN finance_income_categories fic ON fic.id = fie.category_id
        LEFT JOIN finance_invoices inv ON inv.income_id = fie.id
        LEFT JOIN users u ON u.id = fie.created_by
        WHERE ${incomeConditions.join(" AND ")}
      `;
    }

    let expenseQuery = "";
    if (type === "all" || type === "expense") {
      expenseQuery = `
        SELECT 
          'TXN-EXP-' || fee.id AS transaction_id,
          fee.id AS raw_id,
          'expense' AS transaction_type,
          fee.expense_date AS transaction_date,
          COALESCE(fee.vendor_name, fee.paid_to_label, 'Vendor') AS party_name,
          fee.vendor_phone AS party_phone,
          fee.vendor_email AS party_email,
          fec.name AS category_name,
          fee.category_id,
          fee.payment_method,
          COALESCE(fee.payment_status, 'paid') AS payment_status,
          COALESCE(fee.transaction_status, 'completed') AS transaction_status,
          fee.amount AS total_amount,
          COALESCE(fee.amount_paid, fee.amount) AS amount_settled,
          COALESCE(fee.outstanding_amount, 0) AS balance_pending,
          fee.subtotal,
          fee.discount_amount,
          fee.tax_amount,
          fee.description,
          COALESCE(fee.reference_no, fee.invoice_no) AS reference_no,
          fee.invoice_no AS bill_number,
          NULL::BIGINT AS invoice_id,
          fee.invoice_url AS document_url,
          fee.items,
          COALESCE(u.full_name, 'Admin') AS created_by_name,
          fee.created_at
        FROM finance_expense_entries fee
        LEFT JOIN finance_expense_categories fec ON fec.id = fee.category_id
        LEFT JOIN users u ON u.id = fee.created_by
        WHERE ${expenseConditions.join(" AND ")}
      `;
    }

    let combinedQuery = "";
    let combinedParams: any[] = [];

    if (type === "income") {
      combinedQuery = `${incomeQuery} ORDER BY transaction_date DESC, raw_id DESC LIMIT $${incomeParams.length + 1} OFFSET $${incomeParams.length + 2}`;
      combinedParams = [...incomeParams, limit, offset];
    } else if (type === "expense") {
      combinedQuery = `${expenseQuery} ORDER BY transaction_date DESC, raw_id DESC LIMIT $${expenseParams.length + 1} OFFSET $${expenseParams.length + 2}`;
      combinedParams = [...expenseParams, limit, offset];
    } else {
      combinedQuery = `
        (${incomeQuery})
        UNION ALL
        (${expenseQuery})
        ORDER BY transaction_date DESC, created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
      // When combining without parameter collision, we can run parameterized if we offset indexes
      // Or run individually and slice
    }

    let transactions: any[] = [];
    let totalRecords = 0;

    if (type === "income") {
      const countRes = await db.query(`SELECT COUNT(*)::INT as total FROM finance_income_entries fie LEFT JOIN finance_income_categories fic ON fic.id = fie.category_id LEFT JOIN finance_invoices inv ON inv.income_id = fie.id WHERE ${incomeConditions.join(" AND ")}`, incomeParams);
      totalRecords = countRes.rows[0]?.total || 0;
      const dataRes = await db.query(combinedQuery, combinedParams);
      transactions = dataRes.rows;
    } else if (type === "expense") {
      const countRes = await db.query(`SELECT COUNT(*)::INT as total FROM finance_expense_entries fee LEFT JOIN finance_expense_categories fec ON fec.id = fee.category_id WHERE ${expenseConditions.join(" AND ")}`, expenseParams);
      totalRecords = countRes.rows[0]?.total || 0;
      const dataRes = await db.query(combinedQuery, combinedParams);
      transactions = dataRes.rows;
    } else {
      const [incomeRes, expenseRes] = await Promise.all([
        db.query(incomeQuery, incomeParams),
        db.query(expenseQuery, expenseParams),
      ]);
      const allRows = [...incomeRes.rows, ...expenseRes.rows];
      allRows.sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
      totalRecords = allRows.length;
      transactions = allRows.slice(offset, offset + limit);
    }

    const isPlatformScope = scope === "platform";
    const isPersonalScope = scope === "personal";
    const hasInstScope = scope === "institution" && Boolean(institutionId);
    const catWhereSql = isPlatformScope
      ? `scope_type = 'platform'`
      : isPersonalScope
        ? `(scope_type = 'platform' OR (scope_type = 'institution' AND institution_id IS NULL AND created_by = $1))`
        : hasInstScope
          ? `(scope_type = 'platform' OR (scope_type = 'institution' AND institution_id = $1))`
          : `scope_type = 'platform'`;
    const catParams = isPersonalScope ? [user.id] : isPlatformScope || !hasInstScope ? [] : [institutionId];

    const payMethodWhereSql = isPlatformScope
      ? `scope_type = 'platform'`
      : hasInstScope
        ? `scope_type = 'institution' AND institution_id = $1`
        : `1=0`;
    const payMethodParams = isPlatformScope || !hasInstScope ? [] : [institutionId];

    const clientWhereSql = hasInstScope
      ? `institution_id = $1 AND COALESCE(LOWER(status), 'active') != 'deleted'`
      : isPlatformScope
        ? `(institution_id IS NULL OR institution_id = 1) AND COALESCE(LOWER(status), 'active') != 'deleted'`
        : `1=0`;
    const clientParams = hasInstScope ? [institutionId] : [];

    const vendorWhereSql = hasInstScope
      ? `institution_id = $1 AND COALESCE(LOWER(status), 'active') != 'deleted'`
      : isPlatformScope
        ? `institution_id IS NULL AND COALESCE(LOWER(status), 'active') != 'deleted'`
        : `1=0`;
    const vendorParams = hasInstScope ? [institutionId] : [];

    const nowDate = new Date();
    const todayDatePart = `${nowDate.getFullYear()}${String(nowDate.getMonth() + 1).padStart(2, "0")}${String(nowDate.getDate()).padStart(2, "0")}`;

    const [incCatRes, expCatRes, clientsRes, vendorsRes, inventoryRes, payMethodsRes, exportFlagRes, nextSeqRes] = await Promise.all([
      db.query(
        `SELECT DISTINCT ON (LOWER(TRIM(name))) id, TRIM(name) AS name
         FROM finance_income_categories
         WHERE is_active = TRUE AND (${catWhereSql})
         ORDER BY LOWER(TRIM(name)) ASC, (scope_type = 'institution') DESC, id ASC`,
        catParams
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT DISTINCT ON (LOWER(TRIM(name))) id, TRIM(name) AS name
         FROM finance_expense_categories
         WHERE is_active = TRUE AND (${catWhereSql})
         ORDER BY LOWER(TRIM(name)) ASC, (scope_type = 'institution') DESC, id ASC`,
        catParams
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT DISTINCT ON (
           LOWER(TRIM(COALESCE(NULLIF(name, ''), NULLIF(company_name, ''), NULLIF(contact_person, ''), id::text))),
           LOWER(TRIM(COALESCE(phone, ''))),
           LOWER(TRIM(COALESCE(email, '')))
         )
           id, name, company_name, contact_person, email, phone, address
         FROM clients
         WHERE ${clientWhereSql}
         ORDER BY
           LOWER(TRIM(COALESCE(NULLIF(name, ''), NULLIF(company_name, ''), NULLIF(contact_person, ''), id::text))) ASC,
           LOWER(TRIM(COALESCE(phone, ''))) ASC,
           LOWER(TRIM(COALESCE(email, ''))) ASC,
           id DESC
         LIMIT 500`,
        clientParams
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT DISTINCT ON (
           LOWER(TRIM(COALESCE(NULLIF(name, ''), NULLIF(company_name, ''), NULLIF(contact_person, ''), id::text))),
           LOWER(TRIM(COALESCE(phone, ''))),
           LOWER(TRIM(COALESCE(email, '')))
         )
           id, name, company_name, contact_person, email, phone, address
         FROM vendors
         WHERE ${vendorWhereSql}
         ORDER BY
           LOWER(TRIM(COALESCE(NULLIF(name, ''), NULLIF(company_name, ''), NULLIF(contact_person, ''), id::text))) ASC,
           LOWER(TRIM(COALESCE(phone, ''))) ASC,
           LOWER(TRIM(COALESCE(email, ''))) ASC,
           id DESC
         LIMIT 500`,
        vendorParams
      ).catch(() => ({ rows: [] })),
      institutionId ? db.query(`SELECT id, name, sku, unit, unit_price, quantity FROM inventory_items WHERE institution_id = $1 ORDER BY name ASC LIMIT 200`, [institutionId]).catch(() => ({ rows: [] })) : { rows: [] },
      db.query(
        `SELECT id, COALESCE(title, method_type, 'Payment Method') AS method_name, method_type AS method_key, method_type AS category
         FROM finance_payment_methods
         WHERE is_active = TRUE AND (${payMethodWhereSql})
         ORDER BY id ASC`,
        payMethodParams
      ).catch(() => ({ rows: [] })),
      isPlatformScope
        ? Promise.resolve({ rows: [{ allow_finance_export: true }] })
        : hasInstScope
          ? db.query<{ allow_finance_export: boolean }>(
              `SELECT COALESCE(allow_finance_export, FALSE) AS allow_finance_export FROM institution_profiles WHERE id = $1 LIMIT 1`,
              [institutionId]
            ).catch(() => ({ rows: [{ allow_finance_export: false }] }))
          : Promise.resolve({ rows: [{ allow_finance_export: false }] }),
      db.query<{ next_seq: number }>(
        `SELECT (COALESCE(MAX(id), 0) + 1)::int AS next_seq FROM finance_income_entries`
      ).catch(() => ({ rows: [{ next_seq: 1 }] })),
    ]);

    let candidateSeq = Number(nextSeqRes.rows[0]?.next_seq || 1);
    let nextInvoiceNumber = `INV-${todayDatePart}-${String(candidateSeq).padStart(4, "0")}`;
    for (let attempt = 0; attempt < 15; attempt++) {
      const collision = await db
        .query<{ id: number }>(
          `SELECT id FROM finance_invoices WHERE LOWER(TRIM(invoice_number)) = LOWER($1) LIMIT 1`,
          [nextInvoiceNumber]
        )
        .catch(() => ({ rows: [] }));
      if (!collision.rows[0]) break;
      candidateSeq += 1;
      nextInvoiceNumber = `INV-${todayDatePart}-${String(candidateSeq).padStart(4, "0")}`;
    }

    const allowFinanceExport = Boolean(exportFlagRes.rows[0]?.allow_finance_export);

    return NextResponse.json({
      success: true,
      allowFinanceExport,
      nextInvoiceNumber,
      summary,
      transactions,
      pagination: {
        page,
        limit,
        total: totalRecords,
        totalPages: Math.ceil(totalRecords / limit) || 1,
      },
      lookups: {
        incomeCategories: incCatRes.rows,
        expenseCategories: expCatRes.rows,
        customers: clientsRes.rows,
        vendors: vendorsRes.rows,
        inventoryItems: inventoryRes.rows,
        paymentMethods: payMethodsRes.rows,
      },
    });
  } catch (error: any) {
    console.error("GET /api/admin/finance/transactions error:", error);
    return NextResponse.json({ error: error.message || "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  await ensureFinanceIncomeSchema(db).catch(() => {});
  const client = await db.connect();
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      type, // 'income' | 'expense'
      institutionId: reqInstitutionId,
      transactionDate,
      categoryId,
      description,
      referenceNo,
      paymentMethod = "cash",
      items = [],
      subtotal: rawSubtotal,
      discountAmount: rawDiscount = 0,
      taxAmount: rawTax = 0,
      totalAmount: rawTotal,
      amountSettled: rawSettled,
      notes,
      documentUrl,
      // Income specific
      customerId,
      customerName,
      customerPhone,
      customerEmail,
      customerAddress,
      invoiceNumber: rawInvoiceNumber,
      // Expense specific
      vendorId,
      vendorName,
      vendorPhone,
      vendorEmail,
      supplierInvoiceNo,
      updateInventory = false,
    } = body;

    const { scope, institutionId } = await resolveEffectiveScope(
      client,
      user,
      reqInstitutionId ? Number(reqInstitutionId) : null
    );
    const dbScope: "platform" | "institution" = scope === "personal" ? "institution" : scope;
    const effectiveInstId = scope === "personal" ? null : institutionId;
    const receiverIdStr = String(body.paidTo || user.id);
    const receiverLabel = String(body.paidToLabel || (user as any)?.full_name || (user as any)?.email || "Admin").trim();
    const subtotal = Number(rawSubtotal || 0);
    const discount = Number(rawDiscount || 0);
    const tax = Number(rawTax || 0);
    const total = Number(rawTotal || (subtotal - discount + tax));
    const settled = Number(rawSettled ?? total);
    const pending = Math.max(0, total - settled);

    let paymentStatus = "paid";
    if (settled <= 0) {
      paymentStatus = "unpaid";
    } else if (settled < total) {
      paymentStatus = "partially_paid";
    }

    await client.query("BEGIN");

    if (type === "income") {
      const customInvoiceNumber = typeof rawInvoiceNumber === "string" ? rawInvoiceNumber.trim() : "";
      if (customInvoiceNumber) {
        const dupInv = await client.query<{ id: number }>(
          `SELECT id FROM finance_invoices WHERE LOWER(TRIM(invoice_number)) = LOWER($1) LIMIT 1`,
          [customInvoiceNumber]
        );
        if (dupInv.rows[0]) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            { error: `Invoice number "${customInvoiceNumber}" already exists. Duplicates are not allowed.` },
            { status: 409 }
          );
        }
      }

      let finalCustomerId = customerId ? Number(customerId) : null;
      let finalCustomerName = customerName?.trim() || "";
      let finalCustomerPhone = customerPhone?.trim() || "";
      let finalCustomerEmail = customerEmail?.trim() || "";

      // If customer is selected from existing clients, pull details; otherwise reuse matching client or create once
      if (finalCustomerId) {
        const cRes = await client.query(`SELECT id, name, phone, email, address FROM clients WHERE id = $1 LIMIT 1`, [finalCustomerId]);
        if (cRes.rows[0]) {
          finalCustomerName = finalCustomerName || cRes.rows[0].name;
          finalCustomerPhone = finalCustomerPhone || cRes.rows[0].phone || "";
          finalCustomerEmail = finalCustomerEmail || cRes.rows[0].email || "";
        }
      } else if (finalCustomerName && institutionId) {
        const existingClientRes = await client.query<{ id: number }>(
          `SELECT id
           FROM clients
           WHERE institution_id = $1
             AND COALESCE(LOWER(status), 'active') != 'deleted'
             AND LOWER(TRIM(COALESCE(name, ''))) = LOWER(TRIM($2))
             AND ($3::text IS NULL OR COALESCE(NULLIF(TRIM(phone), ''), $3) = $3)
             AND ($4::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(email), ''), $4)) = LOWER($4))
           ORDER BY id ASC
           LIMIT 1`,
          [institutionId, finalCustomerName, finalCustomerPhone || null, finalCustomerEmail || null]
        );
        if (existingClientRes.rows[0]?.id) {
          finalCustomerId = existingClientRes.rows[0].id;
        } else {
          const newClientRes = await client.query(
            `INSERT INTO clients (name, phone, email, address, institution_id, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
             RETURNING id`,
            [finalCustomerName, finalCustomerPhone || null, finalCustomerEmail || null, customerAddress || null, institutionId]
          );
          finalCustomerId = newClientRes.rows[0]?.id || null;
        }
      }

      // Insert into finance_income_entries
      const incomeRes = await client.query(
        `INSERT INTO finance_income_entries (
          scope_type, institution_id, category_id, payment_method, payment_status,
          paid_to, paid_to_label, paid_by, paid_by_label,
          amount, income_date, description, reference_no, notes,
          customer_id, customer_phone, customer_email, payer_name,
          subtotal, discount_amount, tax_amount, amount_received, pending_amount,
          items, invoice_url, transaction_status, created_by, updated_by, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9,
          $10, $11, $12, $13, $14,
          $15, $16, $17, $18,
          $19, $20, $21, $22, $23,
          $24, $25, 'completed', $26, $26, NOW(), NOW()
        ) RETURNING id`,
        [
          dbScope, effectiveInstId, categoryId || null, paymentMethod, paymentStatus,
          receiverIdStr, receiverLabel,
          finalCustomerId ? String(finalCustomerId) : (finalCustomerName || "Customer"),
          finalCustomerName || "Customer",
          total, transactionDate || new Date().toISOString().slice(0, 10), description || null, referenceNo || null, notes || null,
          finalCustomerId, finalCustomerPhone || null, finalCustomerEmail || null, finalCustomerName || "Customer",
          subtotal, discount, tax, settled, pending,
          JSON.stringify(items || []), documentUrl || null, user.id
        ]
      );

      const incomeId = incomeRes.rows[0].id;

      // Mandatory Automatic Bill / Invoice Generation (supports custom non-duplicate invoice number or unique auto-generation)
      let invoiceNumber = customInvoiceNumber;
      if (!invoiceNumber) {
        const refDate = transactionDate && /^\d{4}-\d{2}-\d{2}$/.test(String(transactionDate))
          ? String(transactionDate).replace(/-/g, "")
          : (() => {
              const now = new Date();
              return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
            })();
        let seqNum = Number(incomeId);
        invoiceNumber = `INV-${refDate}-${String(seqNum).padStart(4, "0")}`;
        for (let attempt = 0; attempt < 25; attempt++) {
          const dupCheck = await client.query<{ id: number }>(
            `SELECT id FROM finance_invoices WHERE LOWER(TRIM(invoice_number)) = LOWER($1) LIMIT 1`,
            [invoiceNumber]
          );
          if (!dupCheck.rows[0]) break;
          seqNum += 1;
          invoiceNumber = `INV-${refDate}-${String(seqNum).padStart(4, "0")}`;
        }
      }

      let catName = "Income";
      if (categoryId) {
        const catRes = await client.query(`SELECT name FROM finance_income_categories WHERE id = $1 LIMIT 1`, [categoryId]);
        if (catRes.rows[0]) catName = catRes.rows[0].name;
      }

      let institutionName = scope === "personal" ? ((user as any)?.full_name || "Personal Account") : "EduBird Business";
      let institutionAddress = "";
      if (effectiveInstId) {
        const instRes = await client.query(
          `SELECT ip.name, COALESCE(loc.name, '') AS address, ip.phone, ip.email
           FROM institution_profiles ip
           LEFT JOIN locations loc ON loc.id = ip.location_id
           WHERE ip.id = $1 LIMIT 1`,
          [effectiveInstId]
        );
        if (instRes.rows[0]) {
          institutionName = instRes.rows[0].name || institutionName;
          institutionAddress = instRes.rows[0].address || "";
        }
      }

      await client.query(
        `INSERT INTO finance_invoices (
          invoice_number, scope_type, institution_id, income_id, source_type,
          payer_name, receiver_name, category_name, payment_method,
          amount, tax_amount, total_amount, subtotal, discount_amount,
          customer_phone, customer_email, customer_address, items,
          invoice_date, status, notes, created_by, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, 'income',
          $5, $6, $7, $8,
          $9, $10, $11, $12, $13,
          $14, $15, $16, $17,
          $18, $19, $20, $21, NOW(), NOW()
        )`,
        [
          invoiceNumber, dbScope, effectiveInstId, incomeId,
          finalCustomerName || "Customer", institutionName, catName, paymentMethod,
          subtotal, tax, total, subtotal, discount,
          finalCustomerPhone || null, finalCustomerEmail || null, customerAddress || null, JSON.stringify(items || []),
          transactionDate || new Date().toISOString().slice(0, 10), paymentStatus, notes || null, user.id
        ]
      );

      // Record initial payment record in finance_transaction_payments
      if (settled > 0) {
        await client.query(
          `INSERT INTO finance_transaction_payments (
            transaction_type, transaction_id, payment_date, amount, payment_method, reference_no, notes, created_by
          ) VALUES ('income', $1, $2, $3, $4, $5, 'Initial payment upon entry', $6)`,
          [incomeId, transactionDate || new Date().toISOString().slice(0, 10), settled, paymentMethod, referenceNo || null, user.id]
        );
      }

      await client.query("COMMIT");
      return NextResponse.json({
        success: true,
        message: "Income transaction created and invoice generated successfully.",
        transactionId: `TXN-INC-${incomeId}`,
        rawId: incomeId,
        invoiceNumber,
      });

    } else if (type === "expense") {
      let finalVendorId = vendorId ? Number(vendorId) : null;
      let finalVendorName = vendorName?.trim() || "";
      let finalVendorPhone = vendorPhone?.trim() || "";
      let finalVendorEmail = vendorEmail?.trim() || "";

      // If vendor is selected from existing vendors, pull details; otherwise reuse matching vendor or create once
      if (finalVendorId) {
        const vRes = await client.query(`SELECT id, name, phone, email, address FROM vendors WHERE id = $1 LIMIT 1`, [finalVendorId]);
        if (vRes.rows[0]) {
          finalVendorName = finalVendorName || vRes.rows[0].name;
          finalVendorPhone = finalVendorPhone || vRes.rows[0].phone || "";
          finalVendorEmail = finalVendorEmail || vRes.rows[0].email || "";
        }
      } else if (finalVendorName && institutionId) {
        const existingVendorRes = await client.query<{ id: number }>(
          `SELECT id
           FROM vendors
           WHERE institution_id = $1
             AND COALESCE(LOWER(status), 'active') != 'deleted'
             AND LOWER(TRIM(COALESCE(name, ''))) = LOWER(TRIM($2))
             AND ($3::text IS NULL OR COALESCE(NULLIF(TRIM(phone), ''), $3) = $3)
             AND ($4::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(email), ''), $4)) = LOWER($4))
           ORDER BY id ASC
           LIMIT 1`,
          [institutionId, finalVendorName, finalVendorPhone || null, finalVendorEmail || null]
        );
        if (existingVendorRes.rows[0]?.id) {
          finalVendorId = existingVendorRes.rows[0].id;
        } else {
          const newVendorRes = await client.query(
            `INSERT INTO vendors (name, category, phone, email, institution_id, created_at, updated_at)
             VALUES ($1, 'General', $2, $3, $4, NOW(), NOW())
             RETURNING id`,
            [finalVendorName, finalVendorPhone || null, finalVendorEmail || null, institutionId]
          );
          finalVendorId = newVendorRes.rows[0]?.id || null;
        }
      }

      // Insert into finance_expense_entries
      const expenseRes = await client.query(
        `INSERT INTO finance_expense_entries (
          scope_type, institution_id, category_id, payment_method, payment_status,
          paid_by, paid_by_label, paid_to, paid_to_label,
          amount, expense_date, description, reference_no, invoice_no, notes,
          vendor_id, vendor_name, vendor_phone, vendor_email,
          subtotal, discount_amount, tax_amount, amount_paid, outstanding_amount,
          items, invoice_url, transaction_status, created_by, updated_by, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9,
          $10, $11, $12, $13, $14, $15,
          $16, $17, $18, $19,
          $20, $21, $22, $23, $24,
          $25, $26, 'completed', $27, $27, NOW(), NOW()
        ) RETURNING id`,
        [
          dbScope, effectiveInstId, categoryId || null, paymentMethod, paymentStatus,
          receiverIdStr, receiverLabel,
          finalVendorId ? String(finalVendorId) : (finalVendorName || "Vendor"),
          finalVendorName || "Vendor",
          total, transactionDate || new Date().toISOString().slice(0, 10), description || null, referenceNo || null, supplierInvoiceNo || null, notes || null,
          finalVendorId, finalVendorName || "Vendor", finalVendorPhone || null, finalVendorEmail || null,
          subtotal, discount, tax, settled, pending,
          JSON.stringify(items || []), documentUrl || null, user.id
        ]
      );

      const expenseId = expenseRes.rows[0].id;

      // Update Inventory Items if requested
      if (updateInventory && Array.isArray(items) && items.length > 0 && institutionId) {
        for (const item of items) {
          const qty = Number(item.quantity || 0);
          if (qty > 0) {
            if (item.inventoryId) {
              await client.query(
                `UPDATE inventory_items 
                 SET quantity = quantity + $1, updated_at = NOW() 
                 WHERE id = $2 AND institution_id = $3`,
                [qty, Number(item.inventoryId), institutionId]
              );
            } else if (item.name) {
              // Try matching by name
              await client.query(
                `UPDATE inventory_items 
                 SET quantity = quantity + $1, updated_at = NOW() 
                 WHERE LOWER(name) = LOWER($2) AND institution_id = $3`,
                [qty, item.name.trim(), institutionId]
              );
            }
          }
        }
      }

      // Record initial payment record in finance_transaction_payments
      if (settled > 0) {
        await client.query(
          `INSERT INTO finance_transaction_payments (
            transaction_type, transaction_id, payment_date, amount, payment_method, reference_no, notes, created_by
          ) VALUES ('expense', $1, $2, $3, $4, $5, 'Initial payment upon entry', $6)`,
          [expenseId, transactionDate || new Date().toISOString().slice(0, 10), settled, paymentMethod, referenceNo || supplierInvoiceNo || null, user.id]
        );
      }

      await client.query("COMMIT");
      return NextResponse.json({
        success: true,
        message: "Expense transaction recorded successfully.",
        transactionId: `TXN-EXP-${expenseId}`,
        rawId: expenseId,
      });
    } else {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Invalid transaction type" }, { status: 400 });
    }
  } catch (error: any) {
    await client.query("ROLLBACK");
    console.error("POST /api/admin/finance/transactions error:", error);
    return NextResponse.json({ error: error.message || "Failed to create transaction" }, { status: 500 });
  } finally {
    client.release();
  }
}

