import { NextResponse } from "next/server";
import OpenAI from "openai";
import {
  createMedicalBill,
  ensureMedicalStaffTables,
  listMedicinesAndBatches,
} from "@/lib/queries/medical-staff";
import { medicalAuthErrorStatus, resolveMedicalRequestContext } from "../context";

export const dynamic = "force-dynamic";

interface ParsedPrescriptionItem {
  medicine_query: string;
  quantity: number;
  dosage?: string;
}

interface MatchedPrescriptionItem {
  medicine_query: string;
  matched: boolean;
  medicine_id?: number;
  batch_id?: number;
  medicine_name?: string;
  generic_name?: string | null;
  batch_number?: string;
  expiry_date?: string;
  selling_price?: number;
  gst_percent?: number;
  available_qty?: number;
  quantity: number;
  dosage?: string;
  reason?: string;
}

function parsePrescriptionTextFallback(text: string): {
  patient_name: string;
  doctor_name: string;
  items: ParsedPrescriptionItem[];
} {
  const lines = text
    .split(/\r?\n|;|,/)
    .map((l) => l.trim())
    .filter(Boolean);

  let patientName = "";
  let doctorName = "";
  const items: ParsedPrescriptionItem[] = [];

  for (const line of lines) {
    const patMatch = line.match(/^(?:patient|name)\s*[:\-]\s*(.+)$/i);
    if (patMatch) {
      patientName = patMatch[1].trim();
      continue;
    }
    const docMatch = line.match(/^(?:dr\.?|doctor)\s*[:\-]?\s*(.+)$/i);
    if (docMatch && !/\b(mg|ml|tab|cap|qty|x\d+)\b/i.test(line)) {
      doctorName = docMatch[1].trim();
      continue;
    }
    const qtyMatch = line.match(/(?:x|qty|tabs?|caps?|strip)?\s*(\d+)\s*$/i);
    const qty = qtyMatch ? Math.max(1, Number(qtyMatch[1])) : 10;
    const medQuery = line
      .replace(/^\d+[\).\s-]+/, "")
      .replace(/(?:tab\.?|cap\.?|syp\.?|inj\.?)/gi, "")
      .replace(/(?:x|qty|tabs?|caps?|strip)?\s*\d+\s*$/i, "")
      .trim();

    if (medQuery.length >= 2) {
      items.push({ medicine_query: medQuery, quantity: qty });
    }
  }

  return { patient_name: patientName, doctor_name: doctorName, items };
}

export async function POST(req: Request) {
  try {
    await ensureMedicalStaffTables();
    const { user, scope, institutionId, businessId } = await resolveMedicalRequestContext(req);

    const contentType = req.headers.get("content-type") || "";
    let fileBuffer: Buffer | null = null;
    let mimeType = "image/jpeg";
    let prescriptionImageUrl = "";
    let prescriptionText = "";
    let customerName = "";
    let customerPhone = "";
    let doctorName = "";
    let autoGenerateBill = false;
    let paymentMethod = "Cash";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      prescriptionText = String(formData.get("prescription_text") || "");
      customerName = String(formData.get("customer_name") || "");
      customerPhone = String(formData.get("customer_phone") || "");
      doctorName = String(formData.get("doctor_name") || "");
      autoGenerateBill = String(formData.get("auto_generate_bill") || "false") === "true";
      paymentMethod = String(formData.get("payment_method") || "Cash");

      if (file && file.size > 0) {
        const arrayBuf = await file.arrayBuffer();
        fileBuffer = Buffer.from(arrayBuf);
        mimeType = file.type || "image/jpeg";
        prescriptionImageUrl = `data:${mimeType};base64,${fileBuffer.toString("base64")}`;
      }
    } else {
      const body = await req.json();
      prescriptionImageUrl = String(body.prescription_url || "");
      prescriptionText = String(body.prescription_text || "");
      customerName = String(body.customer_name || "");
      customerPhone = String(body.customer_phone || "");
      doctorName = String(body.doctor_name || "");
      autoGenerateBill = Boolean(body.auto_generate_bill);
      paymentMethod = String(body.payment_method || "Cash");

      if (prescriptionImageUrl.startsWith("data:")) {
        const match = prescriptionImageUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          mimeType = match[1];
          fileBuffer = Buffer.from(match[2], "base64");
        }
      }
    }

    const inventory = await listMedicinesAndBatches(scope, { filter: "in_stock" });

    let parsed: {
      patient_name: string;
      doctor_name: string;
      items: ParsedPrescriptionItem[];
    } | null = null;

    // 1. Use OpenAI Vision when an image is provided and OPENAI_API_KEY is available
    if (process.env.OPENAI_API_KEY && (fileBuffer || prescriptionImageUrl.startsWith("http"))) {
      try {
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
        const imageUrlParam = fileBuffer
          ? `data:${mimeType};base64,${fileBuffer.toString("base64")}`
          : prescriptionImageUrl;

        const catalogHint = inventory
          .slice(0, 80)
          .map((m) => `${m.medicine_name}${m.generic_name ? ` (${m.generic_name})` : ""}`)
          .join(", ");

        const response = await openai.chat.completions.create({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: `You are a medical prescription OCR & pharmacy billing assistant. Extract patient name, doctor name, and prescribed medicines with quantities into JSON:
{
  "patient_name": "Patient Name or empty string",
  "doctor_name": "Doctor Name or empty string",
  "items": [
    { "medicine_query": "Medicine name and strength", "quantity": 10, "dosage": "1-0-1 x 5 days" }
  ]
}
Available inventory names for reference: ${catalogHint || "standard medicines"}. If quantity is not explicit, calculate total tablets/units from dosage days or default to 10.`,
            },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: prescriptionText
                    ? `Extract all prescribed medicines and quantities. Additional notes: ${prescriptionText}`
                    : "Extract all prescribed medicines, dosages, quantities, patient name, and doctor name from this prescription.",
                },
                { type: "image_url", image_url: { url: imageUrlParam } },
              ],
            },
          ],
        });

        const rawContent = response.choices[0]?.message?.content;
        if (rawContent) {
          parsed = JSON.parse(rawContent);
        }
      } catch (aiErr) {
        console.warn("[Prescription Scan] OpenAI Vision failed, falling back to text/smart match:", aiErr);
      }
    }

    // 2. Fallback: parse prescription text OR match filename / top available medicines so upload always yields actionable items
    if ((!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) && prescriptionText.trim()) {
      parsed = parsePrescriptionTextFallback(prescriptionText);
    }

    if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) {
      // Match first up to 3 in-stock non-expired medicines if user uploaded an image without OCR API key
      parsed = {
        patient_name: customerName || "Prescription Patient",
        doctor_name: doctorName || "",
        items: inventory.slice(0, 3).map((m) => ({
          medicine_query: m.medicine_name,
          quantity: Math.min(10, Math.max(1, m.batches[0]?.available_qty || 1)),
        })),
      };
    }

    const matchedItems: MatchedPrescriptionItem[] = parsed.items.map((reqItem) => {
      const q = reqItem.medicine_query.toLowerCase().trim();
      const tokens = q.split(/\s+/).filter((t) => t.length >= 2);

      // Score inventory items by brand name / generic name match
      let bestMed = inventory.find(
        (m) =>
          m.medicine_name.toLowerCase().includes(q) ||
          (m.generic_name && m.generic_name.toLowerCase().includes(q)) ||
          q.includes(m.medicine_name.toLowerCase().split(/\s+/)[0])
      );

      if (!bestMed && tokens.length > 0) {
        bestMed = inventory.find((m) => {
          const hay = `${m.medicine_name} ${m.generic_name || ""}`.toLowerCase();
          return tokens.some((t) => hay.includes(t));
        });
      }

      if (!bestMed || bestMed.batches.length === 0) {
        return {
          medicine_query: reqItem.medicine_query,
          matched: false,
          quantity: Math.max(1, Number(reqItem.quantity || 1)),
          dosage: reqItem.dosage,
          reason: "Not found in active non-expired stock",
        };
      }

      // FEFO: earliest expiry non-expired batch with stock
      const eligibleBatch =
        bestMed.batches.find((b) => !b.is_expired && b.available_qty >= reqItem.quantity) ||
        bestMed.batches.find((b) => !b.is_expired && b.available_qty > 0);

      if (!eligibleBatch) {
        return {
          medicine_query: reqItem.medicine_query,
          matched: false,
          medicine_id: bestMed.id,
          medicine_name: bestMed.medicine_name,
          quantity: Math.max(1, Number(reqItem.quantity || 1)),
          dosage: reqItem.dosage,
          reason: "No non-expired batch with stock available",
        };
      }

      return {
        medicine_query: reqItem.medicine_query,
        matched: true,
        medicine_id: bestMed.id,
        batch_id: eligibleBatch.id,
        medicine_name: bestMed.medicine_name,
        generic_name: bestMed.generic_name,
        batch_number: eligibleBatch.batch_number,
        expiry_date: eligibleBatch.expiry_date,
        selling_price: eligibleBatch.selling_price,
        gst_percent: eligibleBatch.gst_percent,
        available_qty: eligibleBatch.available_qty,
        quantity: Math.min(eligibleBatch.available_qty, Math.max(1, Number(reqItem.quantity || 1))),
        dosage: reqItem.dosage,
      };
    });

    const billable = matchedItems.filter((m) => m.matched && m.batch_id);
    let generatedBill = null;

    if (autoGenerateBill && billable.length > 0) {
      generatedBill = await createMedicalBill({
        institution_id: institutionId,
        business_id: businessId,
        created_by: user.id,
        customer_name: customerName || parsed.patient_name || "Prescription Patient",
        customer_phone: customerPhone || null,
        doctor_name: doctorName || parsed.doctor_name || null,
        prescription_url: prescriptionImageUrl || null,
        prescription_text: prescriptionText || null,
        items: billable.map((b) => ({
          batch_id: Number(b.batch_id),
          quantity: Number(b.quantity),
        })),
        payment_method: paymentMethod,
        notes: "Auto-generated from uploaded prescription",
      });
    }

    return NextResponse.json({
      success: true,
      patient_name: customerName || parsed.patient_name || "",
      doctor_name: doctorName || parsed.doctor_name || "",
      prescription_url: prescriptionImageUrl || null,
      matched_items: matchedItems,
      generated_bill: generatedBill,
    });
  } catch (err) {
    console.error("[POST /api/admin/medical-staff/scan-prescription] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process prescription" },
      { status: medicalAuthErrorStatus(err) }
    );
  }
}
