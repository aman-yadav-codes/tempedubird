import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import OpenAI from "openai";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";
import { uploadToOpeninary, isOpeninaryConfigured } from "@/lib/uploads/openinary";
import {
  normalizeBillDate,
  normalizeBillPaymentMethod,
  parseRawBillText,
} from "@/lib/finance/parse-bill-text";

type ScanMode = "income" | "expense";

type VisionCandidate = {
  apiKey: string;
  baseUrl?: string;
  model: string;
  source: string;
};

type ExtractedBillPayload = {
  transaction_date?: string;
  party_name?: string;
  party_phone?: string;
  party_email?: string;
  party_address?: string;
  invoice_number?: string;
  reference_no?: string;
  payment_method?: string;
  amount_settled?: number | string | null;
  subtotal?: number | string | null;
  tax_amount?: number | string | null;
  discount_amount?: number | string | null;
  grand_total?: number | string | null;
  category_hint?: string;
  notes?: string;
  items?: Array<{
    name?: string;
    quantity?: number | string;
    unit_price?: number | string;
    tax_rate?: number | string;
    discount?: number | string;
    total?: number | string;
  }>;
};

function toSafeNumber(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === "") return fallback;
  const cleaned = typeof v === "string" ? v.replace(/[^0-9.\-]/g, "") : v;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function extractTextFromPdfBuffer(buffer: Buffer): string {
  const raw = buffer.toString("latin1");
  const chunks: string[] = [];
  const matches = raw.matchAll(/\(([^()]{2,200})\)/g);
  for (const m of matches) {
    const clean = m[1].replace(/\\[nrtbf()\\]/g, " ").replace(/[^\x20-\x7E]/g, " ").trim();
    if (clean.length >= 2) chunks.push(clean);
  }
  return chunks.join("\n").slice(0, 8000);
}

async function resolveVisionCandidates(institutionId: number | null): Promise<VisionCandidate[]> {
  const candidates: VisionCandidate[] = [];
  if (process.env.OPENAI_API_KEY?.trim()) {
    candidates.push({
      apiKey: process.env.OPENAI_API_KEY.trim(),
      model: "gpt-4o-mini",
      source: "env",
    });
  }

  try {
    const res = await db.query<{
      id: number;
      token: string | null;
      base_url: string | null;
      model_name: string | null;
      provider_scope: string;
    }>(
      `SELECT id, token, base_url, model_name, provider_scope
       FROM ai_providers
       WHERE is_active = TRUE
         AND COALESCE(token, '') ~ '^sk-'
         AND (
           ($1::int IS NOT NULL AND provider_scope = 'institution' AND institution_id = $1)
           OR (provider_scope = 'platform' AND institution_id IS NULL)
         )
       ORDER BY (provider_scope = 'institution') DESC, updated_at DESC NULLS LAST, id DESC`,
      [institutionId]
    );

    for (const row of res.rows) {
      const token = row.token?.trim();
      if (!token) continue;
      const baseUrl = row.base_url?.trim();
      const configuredModel = row.model_name?.trim();
      if (configuredModel) {
        candidates.push({
          apiKey: token,
          baseUrl: baseUrl && baseUrl !== "https://api.openai.com" ? baseUrl : undefined,
          model: configuredModel,
          source: `db:${row.id}:${configuredModel}`,
        });
      }
      if (configuredModel !== "gpt-4o-mini") {
        candidates.push({
          apiKey: token,
          baseUrl: baseUrl && baseUrl !== "https://api.openai.com" ? baseUrl : undefined,
          model: "gpt-4o-mini",
          source: `db:${row.id}:gpt-4o-mini`,
        });
      }
    }
  } catch (err) {
    console.warn("[Finance Scan Bill] Provider lookup warning:", err);
  }

  return candidates;
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const rawMode = String(formData.get("mode") || "expense").toLowerCase();
    const mode: ScanMode = rawMode === "income" ? "income" : "expense";
    const reqInstId = formData.get("institutionId") ? Number(formData.get("institutionId")) : null;
    const institutionId =
      reqInstId && Number.isInteger(reqInstId) && reqInstId > 0
        ? reqInstId
        : (user as any)?.institution_id
          ? Number((user as any).institution_id)
          : null;

    if (!file || file.size === 0) {
      return NextResponse.json({ error: "Please upload a bill or invoice file." }, { status: 400 });
    }
    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json({ error: "File exceeds 15MB size limit." }, { status: 400 });
    }

    const originalFileName = file.name || "bill-invoice.jpg";
    const mimeType = file.type || (originalFileName.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
    const isPdf = mimeType.includes("pdf") || originalFileName.toLowerCase().endsWith(".pdf");
    const isImage = mimeType.startsWith("image/");
    if (!isPdf && !isImage) {
      return NextResponse.json({ error: "Please upload an image (JPG/PNG/WEBP) or PDF bill/invoice." }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const fileBuffer = Buffer.from(bytes);

    // 1. Store uploaded bill/invoice URL so saving attaches it directly
    let billUrl = "";
    if (isOpeninaryConfigured()) {
      try {
        const targetFolder = process.env.OPENINARY_UPLOAD_FOLDER || "maa-sharda";
        const uploadRes = await uploadToOpeninary(fileBuffer, originalFileName, targetFolder, mimeType);
        billUrl = uploadRes.fullUrl || uploadRes.url || "";
      } catch (uploadErr) {
        console.warn("[Finance Scan Bill] Openinary upload fallback:", uploadErr);
      }
    }
    if (!billUrl) {
      const uploadsDir = path.join(process.cwd(), "public", "uploads", "finance-bills");
      await fs.mkdir(uploadsDir, { recursive: true });
      const ext = (originalFileName.split(".").pop() || (isPdf ? "pdf" : "jpg")).replace(/[^a-zA-Z0-9]/g, "") || "jpg";
      const safeName = `fin_bill_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      await fs.writeFile(path.join(uploadsDir, safeName), fileBuffer);
      billUrl = `/uploads/finance-bills/${safeName}`;
    }

    // 2. Fetch existing finance categories for intelligent auto-matching
    const catTable = mode === "income" ? "finance_income_categories" : "finance_expense_categories";
    let categories: Array<{ id: number; name: string }> = [];
    try {
      const catRes = await db.query<{ id: number; name: string }>(
        `SELECT DISTINCT ON (LOWER(TRIM(name))) id, TRIM(name) AS name FROM ${catTable}
         WHERE is_active = TRUE
           AND (scope_type = 'platform' OR ($1::int IS NOT NULL AND scope_type = 'institution' AND institution_id = $1))
         ORDER BY LOWER(TRIM(name)) ASC, (scope_type = 'institution') DESC, id ASC
         LIMIT 150`,
        [institutionId]
      );
      categories = catRes.rows;
    } catch {
      categories = [];
    }
    const categoryNames = categories.map((c) => c.name).join(", ");

    // 3. Run Vision AI OCR extraction
    const candidates = await resolveVisionCandidates(institutionId);
    let extracted: ExtractedBillPayload | null = null;
    let lastAiError = "";

    const systemPrompt = `You are a precision Indian & international finance invoice / receipt OCR extractor.
Context mode: ${mode === "income" ? "INCOME (Sales invoice / receipt issued TO a Customer/Payer)" : "EXPENSE (Purchase bill / receipt received FROM a Vendor/Supplier)"}.
Return ONLY a valid JSON object matching this exact schema:
{
  "transaction_date": "YYYY-MM-DD or empty string",
  "party_name": "${mode === "income" ? "Customer / Buyer / Payer Name" : "Vendor / Supplier / Store Name"}",
  "party_phone": "Phone number if visible, else empty string",
  "party_email": "Email if visible, else empty string",
  "party_address": "Address if visible, else empty string",
  "invoice_number": "Bill / Invoice / Receipt number",
  "reference_no": "UPI Ref / Txn ID / Cheque No / Invoice No",
  "payment_method": "cash" | "upi" | "net_banking" | "card" | "cheque" | "",
  "amount_settled": 0,
  "subtotal": 0,
  "tax_amount": 0,
  "discount_amount": 0,
  "grand_total": 0,
  "category_hint": "Best matching category from: ${categoryNames || "General"}",
  "notes": "Concise summary (GSTIN, bill title, or remarks)",
  "items": [
    {
      "name": "Line item / product / service / fee description",
      "quantity": 1,
      "unit_price": 0,
      "tax_rate": 0,
      "discount": 0,
      "total": 0
    }
  ]
}
Rules:
- Read all actual visible line items carefully. Do NOT invent items if none exist; if only a single total/purpose is shown on the bill, create 1 clear line item with quantity=1 and unit_price=subtotal (or grand_total).
- If CGST+SGST or IGST % is printed, compute total GST percentage in tax_rate (e.g. 9% + 9% = 18).
- Keep numbers numeric (no currency symbols). Dates strictly YYYY-MM-DD.`;

    const base64DataUrl = `data:${mimeType};base64,${fileBuffer.toString("base64")}`;

    for (const candidate of candidates) {
      try {
        const openai = new OpenAI({
          apiKey: candidate.apiKey,
          ...(candidate.baseUrl ? { baseURL: candidate.baseUrl } : {}),
        });

        const userContent: any[] = [
          {
            type: "text",
            text: `Extract every visible invoice header detail, party contact details, line items, taxes, payment mode, and total from this ${mode} bill/invoice.`,
          },
        ];

        if (isPdf) {
          userContent.push({
            type: "file",
            file: {
              filename: originalFileName,
              file_data: base64DataUrl,
            },
          });
        } else {
          userContent.push({
            type: "image_url",
            image_url: { url: base64DataUrl, detail: "high" },
          });
        }

        const completion = await openai.chat.completions.create({
          model: candidate.model,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userContent },
          ],
          temperature: 0.1,
        });

        const raw = completion.choices[0]?.message?.content;
        if (raw) {
          extracted = JSON.parse(raw) as ExtractedBillPayload;
          break;
        }
      } catch (err: any) {
        lastAiError = err?.message || String(err);
        console.warn(`[Finance Scan Bill] Candidate ${candidate.source} failed:`, lastAiError);
        // If PDF file input isn't supported by endpoint and PDF has embedded text, try text-only extraction with same candidate
        if (isPdf) {
          const pdfText = extractTextFromPdfBuffer(fileBuffer);
          if (pdfText.trim().length > 20) {
            try {
              const openai = new OpenAI({
                apiKey: candidate.apiKey,
                ...(candidate.baseUrl ? { baseURL: candidate.baseUrl } : {}),
              });
              const textComp = await openai.chat.completions.create({
                model: candidate.model,
                response_format: { type: "json_object" },
                messages: [
                  { role: "system", content: systemPrompt },
                  { role: "user", content: `Extract invoice fields from this PDF text:\n\n${pdfText}` },
                ],
                temperature: 0.1,
              });
              const rawText = textComp.choices[0]?.message?.content;
              if (rawText) {
                extracted = JSON.parse(rawText) as ExtractedBillPayload;
                break;
              }
            } catch {
              // continue to next candidate
            }
          }
        }
      }
    }

    if (!extracted && isPdf) {
      const pdfText = extractTextFromPdfBuffer(fileBuffer);
      if (pdfText.trim().length >= 10) {
        extracted = parseRawBillText(pdfText, mode);
      }
    }

    if (!extracted) {
      return NextResponse.json(
        {
          success: true,
          scanned: false,
          bill_image_url: billUrl,
          original_filename: originalFileName,
          warning: lastAiError
            ? `File attached, but automatic OCR scan failed (${lastAiError.slice(0, 120)}). Please verify AI API key in Settings -> AI Settings or enter details manually.`
            : "File attached, but no active Vision AI key is configured to auto-scan image fields.",
        },
        { status: 200 }
      );
    }

    // 4. Normalize extracted line items & categories cleanly
    const normalizedItems = (Array.isArray(extracted.items) ? extracted.items : [])
      .map((it, idx) => {
        const name = String(it.name || "").trim();
        const quantity = Math.max(1, toSafeNumber(it.quantity, 1));
        const taxRate = Math.max(0, toSafeNumber(it.tax_rate, 0));
        const discount = Math.max(0, toSafeNumber(it.discount, 0));
        let unitPrice = toSafeNumber(it.unit_price, 0);
        const rawTotal = toSafeNumber(it.total, 0);
        if (unitPrice === 0 && rawTotal > 0) {
          const div = quantity * (1 + taxRate / 100);
          unitPrice = div > 0 ? Number((rawTotal / div).toFixed(2)) : rawTotal;
        }
        const afterDisc = Math.max(0, quantity * unitPrice - discount);
        const computedTotal = rawTotal > 0 ? rawTotal : Number((afterDisc + (afterDisc * taxRate) / 100).toFixed(2));
        return {
          id: `scan-${Date.now()}-${idx + 1}`,
          name,
          quantity,
          unitPrice,
          taxRate,
          discount,
          total: computedTotal,
        };
      })
      .filter((it) => it.name.length > 0);

    if (normalizedItems.length === 0 && toSafeNumber(extracted.grand_total, 0) > 0) {
      const grand = toSafeNumber(extracted.grand_total, 0);
      const sub = toSafeNumber(extracted.subtotal, 0);
      const taxAmt = toSafeNumber(extracted.tax_amount, 0);
      const taxPct = sub > 0 && taxAmt > 0 ? Number(((taxAmt / sub) * 100).toFixed(2)) : 0;
      const baseUnit = sub > 0 ? sub : grand;
      normalizedItems.push({
        id: `scan-${Date.now()}-1`,
        name: extracted.notes ? String(extracted.notes).slice(0, 80) : (mode === "income" ? "Billed Item / Service" : "Purchased Item / Expense"),
        quantity: 1,
        unitPrice: baseUnit,
        taxRate: taxPct,
        discount: toSafeNumber(extracted.discount_amount, 0),
        total: grand,
      });
    }

    const catHintLower = String(extracted.category_hint || "").toLowerCase().trim();
    const matchedCat = catHintLower
      ? categories.find(
          (c) =>
            c.name.toLowerCase() === catHintLower ||
            c.name.toLowerCase().includes(catHintLower) ||
            catHintLower.includes(c.name.toLowerCase())
        )
      : undefined;

    const grandTotal = toSafeNumber(
      extracted.grand_total,
      normalizedItems.reduce((s, it) => s + it.total, 0)
    );
    const settledVal = toSafeNumber(extracted.amount_settled, grandTotal);

    return NextResponse.json({
      success: true,
      scanned: true,
      bill_image_url: billUrl,
      original_filename: originalFileName,
      data: {
        transaction_date: normalizeBillDate(extracted.transaction_date),
        party_name: String(extracted.party_name || "").trim(),
        party_phone: String(extracted.party_phone || "").trim(),
        party_email: String(extracted.party_email || "").trim(),
        party_address: String(extracted.party_address || "").trim(),
        invoice_number: String(extracted.invoice_number || "").trim(),
        reference_no: String(extracted.reference_no || extracted.invoice_number || "").trim(),
        payment_method: normalizeBillPaymentMethod(extracted.payment_method),
        amount_settled: settledVal > 0 ? String(settledVal) : "",
        matched_category_id: matchedCat ? String(matchedCat.id) : "",
        category_hint: String(extracted.category_hint || "").trim(),
        notes: String(extracted.notes || "").trim(),
        items: normalizedItems,
        grand_total: grandTotal,
      },
    });
  } catch (err: any) {
    console.error("[Finance Scan Bill] Error:", err);
    const status = err?.message === "Unauthorized" ? 401 : err?.message?.includes("Forbidden") ? 403 : 500;
    return NextResponse.json(
      { error: err?.message || "Failed to scan bill / invoice" },
      { status }
    );
  }
}
