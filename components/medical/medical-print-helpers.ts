import type { MedicalBill } from "@/lib/queries/medical-staff";

function formatMoney(n: number) {
  return `₹${Number(n || 0).toFixed(2)}`;
}

function escapeHtml(text: string | null | undefined): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function printThermalReceipt(bill: MedicalBill, storeName = "Medical Store & Pharmacy") {
  const win = window.open("", "_blank", "width=380,height=720");
  if (!win) return;

  const rowsHtml = (bill.items || [])
    .map(
      (it) => `
      <tr>
        <td style="padding:4px 0;border-bottom:1px dashed #ccc;">
          <div style="font-weight:600;">${escapeHtml(it.medicine_name)}</div>
          <div style="font-size:10px;color:#555;">Batch: ${escapeHtml(it.batch_number)} | Exp: ${escapeHtml(it.expiry_date)} | GST ${it.gst_percent}%</div>
        </td>
        <td style="text-align:right;vertical-align:top;padding:4px 4px;border-bottom:1px dashed #ccc;">${it.quantity}</td>
        <td style="text-align:right;vertical-align:top;padding:4px 0;border-bottom:1px dashed #ccc;">${Number(it.line_total).toFixed(2)}</td>
      </tr>
    `
    )
    .join("");

  win.document.write(`
    <!doctype html>
    <html>
      <head>
        <title>Receipt ${escapeHtml(bill.bill_number)}</title>
        <style>
          @page { size: 80mm auto; margin: 4mm; }
          body { font-family: 'Courier New', monospace; font-size: 12px; color: #000; width: 72mm; margin: 0 auto; }
          h2 { margin: 0 0 4px; font-size: 15px; text-align: center; }
          .center { text-align: center; }
          .line { border-top: 1px dashed #000; margin: 6px 0; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          .totals td { padding: 2px 0; }
          .bold { font-weight: 700; }
        </style>
      </head>
      <body>
        <h2>${escapeHtml(storeName)}</h2>
        <div class="center" style="font-size:11px;">PHARMACY THERMAL RECEIPT</div>
        <div class="line"></div>
        <div><b>Bill #:</b> ${escapeHtml(bill.bill_number)}</div>
        <div><b>Date:</b> ${new Date(bill.created_at).toLocaleString()}</div>
        <div><b>Patient:</b> ${escapeHtml(bill.customer_name)}</div>
        ${bill.customer_phone ? `<div><b>Phone:</b> ${escapeHtml(bill.customer_phone)}</div>` : ""}
        ${bill.doctor_name ? `<div><b>Doctor:</b> ${escapeHtml(bill.doctor_name)}</div>` : ""}
        <div class="line"></div>
        <table>
          <thead>
            <tr>
              <th style="text-align:left;border-bottom:1px solid #000;">Item</th>
              <th style="text-align:right;border-bottom:1px solid #000;">Qty</th>
              <th style="text-align:right;border-bottom:1px solid #000;">Amt</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="line"></div>
        <table class="totals">
          <tr><td>Subtotal:</td><td style="text-align:right;">${formatMoney(bill.subtotal_amount)}</td></tr>
          ${bill.discount_amount > 0 ? `<tr><td>Discount:</td><td style="text-align:right;">-${formatMoney(bill.discount_amount)}</td></tr>` : ""}
          <tr><td>GST (CGST+SGST):</td><td style="text-align:right;">${formatMoney(bill.gst_amount)}</td></tr>
          <tr class="bold" style="font-size:14px;"><td>TOTAL:</td><td style="text-align:right;">${formatMoney(bill.total_amount)}</td></tr>
          <tr><td>Paid (${escapeHtml(bill.payment_method)}):</td><td style="text-align:right;">${formatMoney(bill.paid_amount)}</td></tr>
          ${bill.due_amount > 0 ? `<tr class="bold"><td>Balance Due:</td><td style="text-align:right;">${formatMoney(bill.due_amount)}</td></tr>` : ""}
        </table>
        <div class="line"></div>
        <div class="center" style="font-size:10px;margin-top:6px;">Get Well Soon! Thank you for visiting.</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
    </html>
  `);
  win.document.close();
}

export function printPdfInvoice(bill: MedicalBill, storeName = "Medical Store & Pharmacy") {
  const win = window.open("", "_blank", "width=900,height=800");
  if (!win) return;

  const rowsHtml = (bill.items || [])
    .map(
      (it, idx) => `
      <tr>
        <td style="padding:8px;border:1px solid #e2e8f0;text-align:center;">${idx + 1}</td>
        <td style="padding:8px;border:1px solid #e2e8f0;">
          <div style="font-weight:600;color:#0f172a;">${escapeHtml(it.medicine_name)}</div>
          ${it.generic_name ? `<div style="font-size:11px;color:#64748b;">${escapeHtml(it.generic_name)}</div>` : ""}
        </td>
        <td style="padding:8px;border:1px solid #e2e8f0;">${escapeHtml(it.batch_number)}</td>
        <td style="padding:8px;border:1px solid #e2e8f0;">${escapeHtml(it.expiry_date)}</td>
        <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${it.quantity}${it.returned_qty ? ` <span style="color:#dc2626;font-size:11px;">(-${it.returned_qty} ret)</span>` : ""}</td>
        <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${formatMoney(it.unit_price)}</td>
        <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${it.gst_percent}% (${formatMoney(it.gst_amount)})</td>
        <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;font-weight:600;">${formatMoney(it.line_total)}</td>
      </tr>
    `
    )
    .join("");

  const halfGst = Number((Number(bill.gst_amount || 0) / 2).toFixed(2));

  win.document.write(`
    <!doctype html>
    <html>
      <head>
        <title>Tax Invoice - ${escapeHtml(bill.bill_number)}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          body { font-family: Arial, Helvetica, sans-serif; color: #1e293b; margin: 0; padding: 24px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 18px; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 12px; }
          th { background: #f8fafc; padding: 8px; border: 1px solid #cbd5e1; text-align: left; font-size: 12px; text-transform: uppercase; }
          .summary { width: 320px; margin-left: auto; margin-top: 16px; }
          .summary td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
          .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; background: #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 style="margin:0;font-size:22px;color:#0f172a;">${escapeHtml(storeName)}</h1>
            <p style="margin:4px 0 0;font-size:12px;color:#64748b;">PHARMACY & MEDICAL GST TAX INVOICE</p>
          </div>
          <div style="text-align:right;">
            <div style="font-size:16px;font-weight:700;">#${escapeHtml(bill.bill_number)}</div>
            <div style="font-size:12px;color:#475569;margin-top:2px;">Date: ${new Date(bill.created_at).toLocaleString()}</div>
            <div style="margin-top:6px;"><span class="badge">${escapeHtml(bill.payment_status)}</span></div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;background:#f8fafc;padding:12px;border-radius:6px;border:1px solid #e2e8f0;font-size:13px;">
          <div>
            <div><strong>Patient / Customer:</strong> ${escapeHtml(bill.customer_name)}</div>
            <div><strong>Phone:</strong> ${escapeHtml(bill.customer_phone || "N/A")}</div>
          </div>
          <div style="text-align:right;">
            <div><strong>Prescribed By:</strong> ${escapeHtml(bill.doctor_name || "Walk-in / Self")}</div>
            <div><strong>Payment Mode:</strong> ${escapeHtml(bill.payment_method)}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="text-align:center;">#</th>
              <th>Medicine Name</th>
              <th>Batch</th>
              <th>Expiry</th>
              <th style="text-align:right;">Qty</th>
              <th style="text-align:right;">Rate</th>
              <th style="text-align:right;">GST</th>
              <th style="text-align:right;">Total</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>

        <table class="summary">
          <tr><td>Subtotal (Taxable):</td><td style="text-align:right;">${formatMoney(bill.subtotal_amount)}</td></tr>
          <tr><td>Discount:</td><td style="text-align:right;">-${formatMoney(bill.discount_amount)}</td></tr>
          <tr><td>CGST:</td><td style="text-align:right;">${formatMoney(halfGst)}</td></tr>
          <tr><td>SGST:</td><td style="text-align:right;">${formatMoney(halfGst)}</td></tr>
          <tr style="font-size:16px;font-weight:700;background:#f1f5f9;">
            <td>Grand Total:</td>
            <td style="text-align:right;">${formatMoney(bill.total_amount)}</td>
          </tr>
          <tr><td>Paid Amount:</td><td style="text-align:right;color:#15803d;font-weight:600;">${formatMoney(bill.paid_amount)}</td></tr>
          <tr><td>Balance Due:</td><td style="text-align:right;color:#b91c1c;font-weight:600;">${formatMoney(bill.due_amount)}</td></tr>
          ${bill.refunded_amount > 0 ? `<tr><td>Refunded:</td><td style="text-align:right;color:#7c3aed;">${formatMoney(bill.refunded_amount)}</td></tr>` : ""}
        </table>

        <div style="margin-top:32px;display:flex;justify-content:space-between;font-size:12px;color:#64748b;border-top:1px solid #cbd5e1;padding-top:12px;">
          <div>Note: Verify batch & expiry before consumption. Medicines returned only with original invoice.</div>
          <div><strong>Authorized Pharmacist Signatory</strong></div>
        </div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
    </html>
  `);
  win.document.close();
}

export function buildWhatsAppInvoiceUrl(bill: MedicalBill, storeName = "Medical Store & Pharmacy"): string {
  const cleanPhone = String(bill.customer_phone || "").replace(/[^0-9]/g, "");
  const phonePrefix = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  const lines = [
    `*${storeName}*`,
    `Pharmacy Invoice: *${bill.bill_number}*`,
    `Patient: ${bill.customer_name}`,
    bill.doctor_name ? `Doctor: ${bill.doctor_name}` : "",
    `Date: ${new Date(bill.created_at).toLocaleDateString()}`,
    "",
    "*Medicines:*",
    ...(bill.items || []).map(
      (it, idx) =>
        `${idx + 1}. ${it.medicine_name} (Batch ${it.batch_number}, Exp ${it.expiry_date}) x${it.quantity} = ₹${Number(
          it.line_total
        ).toFixed(2)}`
    ),
    "",
    `Subtotal: ₹${Number(bill.subtotal_amount).toFixed(2)}`,
    bill.discount_amount > 0 ? `Discount: -₹${Number(bill.discount_amount).toFixed(2)}` : "",
    `GST: ₹${Number(bill.gst_amount).toFixed(2)}`,
    `*Total Payable: ₹${Number(bill.total_amount).toFixed(2)}*`,
    `Paid (${bill.payment_method}): ₹${Number(bill.paid_amount).toFixed(2)}`,
    bill.due_amount > 0 ? `*Balance Due: ₹${Number(bill.due_amount).toFixed(2)}*` : "Status: PAID ✅",
  ].filter(Boolean);

  const encoded = encodeURIComponent(lines.join("\n"));
  return phonePrefix ? `https://wa.me/${phonePrefix}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
