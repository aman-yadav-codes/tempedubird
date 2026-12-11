export type ParsedBillTextResult = {
  transaction_date: string;
  party_name: string;
  party_phone: string;
  party_email: string;
  party_address: string;
  invoice_number: string;
  reference_no: string;
  payment_method: string;
  amount_settled: number;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  grand_total: number;
  category_hint: string;
  notes: string;
  items: Array<{
    name: string;
    quantity: number;
    unit_price: number;
    tax_rate: number;
    discount: number;
    total: number;
  }>;
};

export function normalizeBillDate(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const mon = dmy[2].padStart(2, "0");
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    if (Number(mon) <= 12 && Number(day) <= 31) {
      return `${yr}-${mon}-${day}`;
    }
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return "";
}

export function normalizeBillPaymentMethod(raw: unknown): string {
  const v = String(raw ?? "").toLowerCase();
  if (!v) return "";
  if (v.includes("upi") || v.includes("gpay") || v.includes("phonepe") || v.includes("paytm") || v.includes("qr")) {
    return "upi";
  }
  if (v.includes("neft") || v.includes("rtgs") || v.includes("imps") || v.includes("bank") || v.includes("transfer")) {
    return "net_banking";
  }
  if (v.includes("card") || v.includes("visa") || v.includes("master") || v.includes("pos") || v.includes("debit") || v.includes("credit")) {
    return "card";
  }
  if (v.includes("cheque") || v.includes("check")) {
    return "cheque";
  }
  if (v.includes("cash")) {
    return "cash";
  }
  return "";
}

function parseMoneyNumber(raw: string): number {
  const num = Number(raw.replace(/,/g, "").trim());
  return Number.isFinite(num) ? num : 0;
}

/**
 * Deterministic invoice/bill OCR text parser used for text PDFs and client-side
 * Tesseract OCR fallback when cloud Vision API credentials are unavailable.
 */
export function parseRawBillText(
  rawText: string,
  mode: "income" | "expense"
): ParsedBillTextResult | null {
  const cleanedText = rawText.replace(/\r/g, "\n").trim();
  if (cleanedText.length < 10) return null;

  const lines = cleanedText
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  // 1. Extract email & phone
  const emailMatch = cleanedText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const party_email = emailMatch ? emailMatch[0] : "";

  const phoneMatch = cleanedText.match(/(?:\+91[\-\s]?)?[6-9]\d{9}\b|\b\d{3,5}[\-\s]\d{6,8}\b/);
  const party_phone = phoneMatch ? phoneMatch[0].trim() : "";

  // 2. Extract date
  let transaction_date = "";
  const dateLabelMatch = cleanedText.match(
    /(?:date|dated|bill date|invoice date)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i
  );
  if (dateLabelMatch) {
    transaction_date = normalizeBillDate(dateLabelMatch[1]);
  }
  if (!transaction_date) {
    const anyDate = cleanedText.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})\b/);
    if (anyDate) transaction_date = normalizeBillDate(anyDate[1]);
  }

  // 3. Extract Invoice / Bill Number & Txn Reference
  const invMatch = cleanedText.match(
    /\b(?:invoice|inv|bill|receipt|voucher)\s*(?:no\.?|number|#)\s*[:\-#]?\s*([A-Z0-9][A-Z0-9\-\/]{2,24})/i
  );
  const invoice_number = invMatch ? invMatch[1].trim() : "";

  const refMatch = cleanedText.match(
    /\b(?:utr|upi\s*ref|txn\s*(?:id|no)|ref(?:erence)?\s*(?:no|id)|cheque\s*no)\s*[:\-#]?\s*([A-Z0-9][A-Z0-9\-\/]{3,28})/i
  );
  const reference_no = (refMatch ? refMatch[1].trim() : "") || invoice_number;

  // 4. Extract Party Name
  let party_name = "";
  const partyRegex =
    mode === "income"
      ? /(?:bill\s*to|customer|buyer|client|payer|received\s*from|name)\s*[:\-]\s*([^\n,;]{2,80})/i
      : /(?:vendor|supplier|seller|store|merchant|billed\s*by|from)\s*[:\-]\s*([^\n,;]{2,80})/i;
  const labeledParty = cleanedText.match(partyRegex);
  if (labeledParty) {
    party_name = labeledParty[1]
      .replace(/(?:phone|tel|mob|email|gst|gstin|date|inv).*$/i, "")
      .trim();
  }
  if (!party_name && mode === "expense") {
    // Top prominent heading on a supplier receipt is usually the vendor/store name
    const headerCandidate = lines.find(
      (l) =>
        l.length >= 3 &&
        l.length <= 65 &&
        !/^(?:tax invoice|invoice|bill|receipt|cash memo|gstin|date|phone|tel|page)/i.test(l)
    );
    if (headerCandidate) party_name = headerCandidate;
  }

  // 5. Payment method
  const payment_method = normalizeBillPaymentMethod(cleanedText);

  // 6. Totals & Taxes
  const grandTotalMatch =
    cleanedText.match(
      /\b(?:grand\s*total|net\s*(?:amount|payable)|total\s*(?:amount|payable|due)|amount\s*(?:paid|received))\b\s*[:\-₹RsINR.\s]*([0-9,]+(?:\.\d{1,2})?)/i
    ) ||
    cleanedText.match(/^\s*total\s*[:\-₹RsINR.\s]+([0-9,]+(?:\.\d{1,2})?)/im);
  const subtotalMatch = cleanedText.match(
    /\b(?:sub\s*total|taxable\s*(?:value|amount))\b\s*[:\-₹RsINR.\s]*([0-9,]+(?:\.\d{1,2})?)/i
  );
  const taxMatch = cleanedText.match(
    /\b(?:total\s*tax|tax\s*gst|gst|cgst|sgst|igst|vat)\b(?:\s*@?\s*\d+(?:\.\d+)?%?)?\s*[:\-₹RsINR.\s]+([0-9,]+(?:\.\d{1,2})?)/i
  );

  let grand_total = grandTotalMatch ? parseMoneyNumber(grandTotalMatch[1]) : 0;
  const subtotalParsed = subtotalMatch ? parseMoneyNumber(subtotalMatch[1]) : 0;
  const tax_amount = taxMatch ? parseMoneyNumber(taxMatch[1]) : 0;

  // 7. Line items extraction
  const items: ParsedBillTextResult["items"] = [];
  for (const line of lines) {
    if (
      /(?:grand\s*total|sub\s*total|taxable|cgst|sgst|igst|invoice\s*no|gstin|phone|email|date|payment)/i.test(
        line
      ) &&
      !/\bx\s*\d+/i.test(line)
    ) {
      continue;
    }

    // Pattern A: "Item Name x Qty Price 200 Total 1000" or "Item Name   2   450.00   900.00"
    const mCols = line.match(
      /^(?:\d+[\).\s]+)?([A-Za-z][A-Za-z0-9\s\-&\/(),.]{2,60}?)\s+(?:x\s*)?(\d+(?:\.\d+)?)\s+(?:@\s*|price\s*)?(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s+(?:total\s*)?(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)$/i
    );
    if (mCols) {
      const qty = Math.max(1, Number(mCols[2]) || 1);
      const unitPrice = parseMoneyNumber(mCols[3]);
      const lineTotal = parseMoneyNumber(mCols[4]);
      if (unitPrice > 0 || lineTotal > 0) {
        items.push({
          name: mCols[1].trim(),
          quantity: qty,
          unit_price: unitPrice || Number((lineTotal / qty).toFixed(2)),
          tax_rate: 0,
          discount: 0,
          total: lineTotal || Number((qty * unitPrice).toFixed(2)),
        });
        continue;
      }
    }

    // Pattern B: "Item Name   500.00" (single price/amount on a line)
    const mSimple = line.match(
      /^(?:\d+[\).\s]+)?([A-Za-z][A-Za-z0-9\s\-&\/(),.]{2,55}?)\s+(?:₹|rs\.?)\s*(\d[\d,]*(?:\.\d{1,2})?)$/i
    );
    if (mSimple) {
      const price = parseMoneyNumber(mSimple[2]);
      if (price > 0) {
        items.push({
          name: mSimple[1].trim(),
          quantity: 1,
          unit_price: price,
          tax_rate: 0,
          discount: 0,
          total: price,
        });
      }
    }
  }

  if (grand_total === 0 && items.length > 0) {
    grand_total = items.reduce((s, it) => s + it.total, 0);
  }
  if (items.length === 0 && grand_total > 0) {
    const base = subtotalParsed > 0 ? subtotalParsed : Math.max(0, grand_total - tax_amount);
    const taxRate = base > 0 && tax_amount > 0 ? Number(((tax_amount / base) * 100).toFixed(2)) : 0;
    items.push({
      name: mode === "income" ? (invoice_number ? `Billed Services (${invoice_number})` : "Billed Item / Service") : (party_name ? `${party_name} Bill` : "Purchased Supplies"),
      quantity: 1,
      unit_price: base > 0 ? base : grand_total,
      tax_rate: taxRate,
      discount: 0,
      total: grand_total,
    });
  }

  const gstinMatch = cleanedText.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/);
  const notesParts = [
    invoice_number ? `Bill/Inv: ${invoice_number}` : "",
    gstinMatch ? `GSTIN: ${gstinMatch[0]}` : "",
  ].filter(Boolean);

  if (!party_name && !invoice_number && grand_total === 0 && items.length === 0) {
    return null;
  }

  return {
    transaction_date,
    party_name,
    party_phone,
    party_email,
    party_address: "",
    invoice_number,
    reference_no,
    payment_method,
    amount_settled: grand_total,
    subtotal: subtotalParsed || items.reduce((s, it) => s + it.quantity * it.unit_price, 0),
    tax_amount,
    discount_amount: 0,
    grand_total,
    category_hint: "",
    notes: notesParts.join(" | "),
    items,
  };
}
