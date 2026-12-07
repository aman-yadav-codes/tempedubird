"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Barcode,
  CalendarX2,
  CheckCircle2,
  Clock,
  CreditCard,
  FileDown,
  FileUp,
  IndianRupee,
  Loader2,
  MessageCircle,
  Package,
  Pill,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
} from "lucide-react";

import { useAuthStore } from "@/store";
import { useActiveInstitution } from "@/hooks/use-active-institution";
import type {
  MedicalBill,
  MedicalDashboardStats,
  MedicalReturnRecord,
  MedicineWithBatches,
} from "@/lib/queries/medical-staff";
import {
  buildWhatsAppInvoiceUrl,
  printPdfInvoice,
  printThermalReceipt,
} from "@/components/medical/medical-print-helpers";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

type CartItem = {
  medicine_id: number;
  batch_id: number;
  medicine_name: string;
  generic_name: string | null;
  batch_number: string;
  expiry_date: string;
  unit_price: number;
  gst_percent: number;
  available_qty: number;
  quantity: number;
};

const EMPTY_MED_FORM = {
  medicine_id: "",
  medicine_name: "",
  generic_name: "",
  category: "Tablet",
  manufacturer: "",
  batch_number: "",
  mfg_date: "",
  expiry_date: "",
  purchase_price: "",
  selling_price: "",
  gst_percent: "12",
  available_qty: "",
  min_stock_alert: "10",
  rack_location: "",
  barcode: "",
  supplier_name: "",
  supplier_phone: "",
  supplier_gst: "",
};

const CATEGORIES = [
  "Tablet",
  "Capsule",
  "Syrup",
  "Injection",
  "Ointment",
  "Drops",
  "Antibiotic",
  "Analgesic",
  "Cardiac",
  "Diabetes",
  "Vitamins & Supplements",
  "Surgical & First Aid",
  "General",
];

function money(val: number) {
  return `₹${Number(val || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function MedicalStaffWorkspace() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const { activeInstitution } = useActiveInstitution();
  const storeName = activeInstitution?.name || "Medical Store & Pharmacy";

  const [activeTab, setActiveTab] = useState("pos");
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<MedicalDashboardStats>({
    dispensed_today_units: 0,
    dispensed_today_bills: 0,
    low_stock_count: 0,
    expired_count: 0,
    expiring_soon_count: 0,
    pending_orders_count: 0,
    today_sales_total: 0,
    today_collected_total: 0,
    total_medicines: 0,
    total_batches: 0,
  });
  const [medicines, setMedicines] = useState<MedicineWithBatches[]>([]);
  const [bills, setBills] = useState<MedicalBill[]>([]);
  const [returns, setReturns] = useState<MedicalReturnRecord[]>([]);

  // Inventory filters
  const [invSearch, setInvSearch] = useState("");
  const [invFilter, setInvFilter] = useState<"all" | "low_stock" | "expired" | "expiring_soon" | "in_stock">("all");

  // Add/Edit Medicine Batch Modal
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editingBatchId, setEditingBatchId] = useState<number | null>(null);
  const [savingMed, setSavingMed] = useState(false);
  const [medForm, setMedForm] = useState(EMPTY_MED_FORM);

  // POS Billing state
  const [posSearch, setPosSearch] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("Walk-in Patient");
  const [customerPhone, setCustomerPhone] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [discountPercent, setDiscountPercent] = useState("0");
  const [discountFlat, setDiscountFlat] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [paidAmountInput, setPaidAmountInput] = useState<string>("");
  const [billNotes, setBillNotes] = useState("");
  const [prescriptionUrl, setPrescriptionUrl] = useState<string | null>(null);
  const [prescriptionText, setPrescriptionText] = useState("");
  const [submittingBill, setSubmittingBill] = useState(false);
  const [lastGeneratedBill, setLastGeneratedBill] = useState<MedicalBill | null>(null);

  // Prescription Upload & Auto-Bill Dialog / Panel
  const [rxFile, setRxFile] = useState<File | null>(null);
  const [scanningRx, setScanningRx] = useState(false);
  const [rxMatchSummary, setRxMatchSummary] = useState<
    Array<{ medicine_query: string; matched: boolean; medicine_name?: string; batch_number?: string; quantity: number; reason?: string }>
  >([]);

  // Bills tab filter & modals
  const [billFilter, setBillFilter] = useState("all");
  const [billSearch, setBillSearch] = useState("");
  const [payDialogBill, setPayDialogBill] = useState<MedicalBill | null>(null);
  const [collectAmount, setCollectAmount] = useState("");
  const [collectMethod, setCollectMethod] = useState("Cash");
  const [savingPayment, setSavingPayment] = useState(false);

  // Return & Refund modal
  const [returnBill, setReturnBill] = useState<MedicalBill | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<number, number>>({});
  const [returnMethod, setReturnMethod] = useState("Cash");
  const [returnReason, setReturnReason] = useState("");
  const [processingReturn, setProcessingReturn] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {};
    if (accessToken) h.Authorization = `Bearer ${accessToken}`;
    if (activeInstitution?.id) h["x-institution-id"] = String(activeInstitution.id);
    return h;
  }, [accessToken, activeInstitution?.id]);

  const fetchAll = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (activeInstitution?.id) qs.set("institutionId", String(activeInstitution.id));
      const res = await fetch(`/api/admin/medical-staff?${qs.toString()}`, {
        headers: authHeaders(),
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load medical store data");
      setStats(json.stats);
      setMedicines(json.medicines || []);
      setBills(json.bills || []);
      setReturns(json.returns || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load medical store data");
    } finally {
      setLoading(false);
    }
  }, [accessToken, activeInstitution?.id, authHeaders]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  // Flatten batches for easy inventory filtering & barcode search
  const allBatches = useMemo(() => {
    return medicines.flatMap((m) => m.batches);
  }, [medicines]);

  const filteredBatches = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return allBatches.filter((b) => {
      if (invFilter === "low_stock" && (b.is_expired || !b.is_low_stock)) return false;
      if (invFilter === "expired" && !(b.is_expired && b.available_qty > 0)) return false;
      if (invFilter === "expiring_soon" && !(b.is_expiring_soon && !b.is_expired && b.available_qty > 0)) return false;
      if (invFilter === "in_stock" && (b.is_expired || b.available_qty <= 0)) return false;
      if (!q) return true;
      return (
        b.medicine_name.toLowerCase().includes(q) ||
        (b.generic_name || "").toLowerCase().includes(q) ||
        (b.category || "").toLowerCase().includes(q) ||
        (b.manufacturer || "").toLowerCase().includes(q) ||
        b.batch_number.toLowerCase().includes(q) ||
        (b.barcode || "").toLowerCase().includes(q) ||
        (b.rack_location || "").toLowerCase().includes(q) ||
        (b.supplier_name || "").toLowerCase().includes(q)
      );
    });
  }, [allBatches, invFilter, invSearch]);

  const posMatchingBatches = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    const sellable = allBatches.filter((b) => !b.is_expired && b.available_qty > 0);
    if (!q) return sellable.slice(0, 12);
    return sellable.filter(
      (b) =>
        b.medicine_name.toLowerCase().includes(q) ||
        (b.generic_name || "").toLowerCase().includes(q) ||
        b.batch_number.toLowerCase().includes(q) ||
        (b.barcode || "").toLowerCase().includes(q)
    );
  }, [allBatches, posSearch]);

  const addBatchToCart = (batch: MedicineWithBatches["batches"][number], qtyToAdd = 1) => {
    if (batch.is_expired) {
      toast.error(`Batch ${batch.batch_number} is expired`);
      return;
    }
    if (batch.available_qty <= 0) {
      toast.error(`Batch ${batch.batch_number} is out of stock`);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.batch_id === batch.id);
      if (idx >= 0) {
        const nextQty = Math.min(batch.available_qty, prev[idx].quantity + qtyToAdd);
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: nextQty };
        return copy;
      }
      return [
        ...prev,
        {
          medicine_id: batch.medicine_id,
          batch_id: batch.id,
          medicine_name: batch.medicine_name,
          generic_name: batch.generic_name,
          batch_number: batch.batch_number,
          expiry_date: batch.expiry_date,
          unit_price: Number(batch.selling_price || 0),
          gst_percent: Number(batch.gst_percent || 0),
          available_qty: batch.available_qty,
          quantity: Math.min(batch.available_qty, Math.max(1, qtyToAdd)),
        },
      ];
    });
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    const q = posSearch.trim().toLowerCase();
    if (!q) return;
    const exactBarcode = allBatches.find(
      (b) => !b.is_expired && b.available_qty > 0 && (b.barcode || "").toLowerCase() === q
    );
    if (exactBarcode) {
      e.preventDefault();
      addBatchToCart(exactBarcode, 1);
      setPosSearch("");
      toast.success(`Added ${exactBarcode.medicine_name} (Batch ${exactBarcode.batch_number})`);
    } else if (posMatchingBatches.length === 1) {
      e.preventDefault();
      addBatchToCart(posMatchingBatches[0], 1);
      setPosSearch("");
    }
  };

  // Cart Totals
  const cartTotals = useMemo(() => {
    let subtotal = 0;
    let rawGst = 0;
    for (const it of cart) {
      const base = it.unit_price * it.quantity;
      const gst = (base * it.gst_percent) / 100;
      subtotal += base;
      rawGst += gst;
    }
    subtotal = Number(subtotal.toFixed(2));
    const discPct = Math.min(100, Math.max(0, Number(discountPercent || 0)));
    const discFlat = Math.max(0, Number(discountFlat || 0));
    const discAmount = Math.min(subtotal, Number(((subtotal * discPct) / 100 + discFlat).toFixed(2)));
    const ratio = subtotal > 0 ? (subtotal - discAmount) / subtotal : 1;
    const gstAmount = Number((rawGst * ratio).toFixed(2));
    const grandTotal = Number((subtotal - discAmount + gstAmount).toFixed(2));
    return { subtotal, discAmount, gstAmount, grandTotal };
  }, [cart, discountPercent, discountFlat]);

  const openAddMedicine = (prefillMed?: MedicineWithBatches) => {
    setEditingBatchId(null);
    setMedForm({
      ...EMPTY_MED_FORM,
      medicine_id: prefillMed ? String(prefillMed.id) : "",
      medicine_name: prefillMed?.medicine_name || "",
      generic_name: prefillMed?.generic_name || "",
      category: prefillMed?.category || "Tablet",
      manufacturer: prefillMed?.manufacturer || "",
      gst_percent: prefillMed ? String(prefillMed.gst_percent) : "12",
      min_stock_alert: prefillMed ? String(prefillMed.min_stock_alert) : "10",
      rack_location: prefillMed?.rack_location || "",
      barcode: prefillMed?.barcode || "",
      supplier_name: prefillMed?.supplier_name || "",
      supplier_phone: prefillMed?.supplier_phone || "",
      supplier_gst: prefillMed?.supplier_gst || "",
    });
    setAddDialogOpen(true);
  };

  const openEditBatch = (batch: MedicineWithBatches["batches"][number]) => {
    setEditingBatchId(batch.id);
    setMedForm({
      medicine_id: String(batch.medicine_id),
      medicine_name: batch.medicine_name,
      generic_name: batch.generic_name || "",
      category: batch.category || "Tablet",
      manufacturer: batch.manufacturer || "",
      batch_number: batch.batch_number,
      mfg_date: batch.mfg_date || "",
      expiry_date: batch.expiry_date || "",
      purchase_price: String(batch.purchase_price),
      selling_price: String(batch.selling_price),
      gst_percent: String(batch.gst_percent),
      available_qty: String(batch.available_qty),
      min_stock_alert: String(batch.min_stock_alert),
      rack_location: batch.rack_location || "",
      barcode: batch.barcode || "",
      supplier_name: batch.supplier_name || "",
      supplier_phone: batch.supplier_phone || "",
      supplier_gst: batch.supplier_gst || "",
    });
    setAddDialogOpen(true);
  };

  const handleSaveMedicine = async () => {
    if (!medForm.medicine_name.trim() || !medForm.batch_number.trim() || !medForm.expiry_date.trim()) {
      toast.error("Medicine name, batch number, and expiry date are required");
      return;
    }
    setSavingMed(true);
    try {
      const method = editingBatchId ? "PATCH" : "POST";
      const payload = {
        ...(editingBatchId ? { batch_id: editingBatchId } : {}),
        medicine_id: medForm.medicine_id ? Number(medForm.medicine_id) : null,
        medicine_name: medForm.medicine_name.trim(),
        generic_name: medForm.generic_name.trim() || null,
        category: medForm.category,
        manufacturer: medForm.manufacturer.trim() || null,
        batch_number: medForm.batch_number.trim(),
        mfg_date: medForm.mfg_date || null,
        expiry_date: medForm.expiry_date,
        purchase_price: Number(medForm.purchase_price || 0),
        selling_price: Number(medForm.selling_price || 0),
        gst_percent: Number(medForm.gst_percent || 0),
        available_qty: Number(medForm.available_qty || 0),
        min_stock_alert: Number(medForm.min_stock_alert || 10),
        rack_location: medForm.rack_location.trim() || null,
        barcode: medForm.barcode.trim() || null,
        supplier_name: medForm.supplier_name.trim() || null,
        supplier_phone: medForm.supplier_phone.trim() || null,
        supplier_gst: medForm.supplier_gst.trim() || null,
      };
      const res = await fetch("/api/admin/medical-staff/medicines", {
        method,
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save medicine batch");
      toast.success(editingBatchId ? "Batch updated successfully" : "Medicine batch added to stock");
      setAddDialogOpen(false);
      await fetchAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save medicine");
    } finally {
      setSavingMed(false);
    }
  };

  const handleDeleteBatch = async (batchId: number) => {
    try {
      const res = await fetch(`/api/admin/medical-staff/medicines?batchId=${batchId}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to remove batch");
      toast.success("Batch removed");
      await fetchAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove batch");
    }
  };

  const handleGenerateBill = async () => {
    if (cart.length === 0) {
      toast.error("Add at least one medicine batch to the billing cart");
      return;
    }
    setSubmittingBill(true);
    try {
      const parsedPaid =
        paidAmountInput.trim() === "" ? cartTotals.grandTotal : Math.max(0, Number(paidAmountInput));
      const res = await fetch("/api/admin/medical-staff/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          customer_name: customerName.trim() || "Walk-in Patient",
          customer_phone: customerPhone.trim() || null,
          doctor_name: doctorName.trim() || null,
          prescription_url: prescriptionUrl,
          prescription_text: prescriptionText || null,
          items: cart.map((c) => ({ batch_id: c.batch_id, quantity: c.quantity })),
          discount_percent: Number(discountPercent || 0),
          discount_flat: Number(discountFlat || 0),
          payment_method: paymentMethod,
          paid_amount: parsedPaid,
          notes: billNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to generate invoice");
      toast.success(`Invoice ${json.bill.bill_number} generated!`);
      setLastGeneratedBill(json.bill);
      setCart([]);
      setPaidAmountInput("");
      setDiscountPercent("0");
      setDiscountFlat("0");
      setBillNotes("");
      setPrescriptionUrl(null);
      setPrescriptionText("");
      setRxFile(null);
      await fetchAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate invoice");
    } finally {
      setSubmittingBill(false);
    }
  };

  const handlePrescriptionScan = async (autoGenerateBill: boolean) => {
    if (!rxFile && !prescriptionText.trim()) {
      toast.error("Upload a prescription image/PDF or type prescription medicines first");
      return;
    }
    setScanningRx(true);
    setRxMatchSummary([]);
    try {
      const fd = new FormData();
      if (rxFile) fd.append("file", rxFile);
      fd.append("prescription_text", prescriptionText);
      fd.append("customer_name", customerName);
      fd.append("customer_phone", customerPhone);
      fd.append("doctor_name", doctorName);
      fd.append("payment_method", paymentMethod);
      fd.append("auto_generate_bill", autoGenerateBill ? "true" : "false");

      const res = await fetch("/api/admin/medical-staff/scan-prescription", {
        method: "POST",
        headers: authHeaders(),
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Prescription scan failed");

      if (json.patient_name) setCustomerName(json.patient_name);
      if (json.doctor_name) setDoctorName(json.doctor_name);
      if (json.prescription_url) setPrescriptionUrl(json.prescription_url);
      setRxMatchSummary(json.matched_items || []);

      if (autoGenerateBill && json.generated_bill) {
        toast.success(`Prescription scanned & Invoice ${json.generated_bill.bill_number} generated automatically!`);
        setLastGeneratedBill(json.generated_bill);
        setRxFile(null);
        setPrescriptionText("");
        await fetchAll();
        return;
      }

      const matched = (json.matched_items || []).filter((m: any) => m.matched && m.batch_id);
      if (matched.length === 0) {
        toast.warning("Prescription scanned, but no matching in-stock batches were found. Add medicine stock first.");
        return;
      }

      setCart(
        matched.map((m: any) => ({
          medicine_id: Number(m.medicine_id),
          batch_id: Number(m.batch_id),
          medicine_name: m.medicine_name,
          generic_name: m.generic_name || null,
          batch_number: m.batch_number,
          expiry_date: m.expiry_date,
          unit_price: Number(m.selling_price || 0),
          gst_percent: Number(m.gst_percent || 0),
          available_qty: Number(m.available_qty || 0),
          quantity: Number(m.quantity || 1),
        }))
      );
      toast.success(`Loaded ${matched.length} prescribed medicine(s) into billing cart!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to process prescription");
    } finally {
      setScanningRx(false);
    }
  };

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return bills.filter((b) => {
      if (billFilter === "pending" && !(b.payment_status === "unpaid" || b.payment_status === "partial" || b.order_status === "pending")) {
        return false;
      } else if (billFilter === "returned" && !["returned", "partial_return"].includes(b.order_status)) {
        return false;
      } else if (!["all", "pending", "returned"].includes(billFilter) && b.payment_status !== billFilter) {
        return false;
      }
      if (!q) return true;
      return (
        b.bill_number.toLowerCase().includes(q) ||
        b.customer_name.toLowerCase().includes(q) ||
        (b.customer_phone || "").toLowerCase().includes(q) ||
        (b.doctor_name || "").toLowerCase().includes(q)
      );
    });
  }, [bills, billFilter, billSearch]);

  const handleCollectPayment = async () => {
    if (!payDialogBill) return;
    const amt = Number(collectAmount || 0);
    if (amt <= 0) {
      toast.error("Enter a valid payment amount");
      return;
    }
    setSavingPayment(true);
    try {
      const res = await fetch("/api/admin/medical-staff/bills", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          bill_id: payDialogBill.id,
          add_payment: amt,
          payment_method: collectMethod,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update payment");
      toast.success(`Payment collected for ${payDialogBill.bill_number}`);
      setPayDialogBill(null);
      await fetchAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to collect payment");
    } finally {
      setSavingPayment(false);
    }
  };

  const openReturnModal = (bill: MedicalBill) => {
    setReturnBill(bill);
    const initial: Record<number, number> = {};
    for (const it of bill.items || []) {
      initial[it.batch_id] = 0;
    }
    setReturnQtys(initial);
    setReturnReason("");
    setReturnMethod(bill.payment_method || "Cash");
  };

  const handleProcessReturn = async () => {
    if (!returnBill) return;
    const itemsToReturn = Object.entries(returnQtys)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([batchId, qty]) => ({ batch_id: Number(batchId), return_qty: Number(qty) }));

    if (itemsToReturn.length === 0) {
      toast.error("Specify return quantity for at least one medicine batch");
      return;
    }

    setProcessingReturn(true);
    try {
      const res = await fetch("/api/admin/medical-staff/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          bill_id: returnBill.id,
          items: itemsToReturn,
          refund_method: returnMethod,
          reason: returnReason.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to process return");
      toast.success("Return processed & batch stock restored");
      setReturnBill(null);
      await fetchAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to process return");
    } finally {
      setProcessingReturn(false);
    }
  };

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Pill className="size-6 text-rose-600" />
            Medical Staff & Pharmacy POS
          </h1>
          <p className="text-sm text-muted-foreground">
            Batch-wise medicine inventory, prescription auto-billing, GST invoicing, WhatsApp & thermal receipts, and returns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void fetchAll()} disabled={loading}>
            <RefreshCw className={`size-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" className="bg-rose-600 hover:bg-rose-700 text-white" onClick={() => openAddMedicine()}>
            <Plus className="size-4 mr-1.5" />
            Add Medicine / Batch
          </Button>
        </div>
      </div>

      {/* 5 Dashboard KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card
          className="cursor-pointer hover:border-rose-300 transition-colors"
          onClick={() => {
            setActiveTab("bills");
            setBillFilter("all");
          }}
        >
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              Medicines Dispensed Today
              <Pill className="size-4 text-rose-600" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold">{stats.dispensed_today_units}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">{stats.dispensed_today_bills} bills generated today</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer hover:border-amber-300 transition-colors"
          onClick={() => {
            setActiveTab("inventory");
            setInvFilter("low_stock");
          }}
        >
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              Low-Stock Medicines
              <AlertTriangle className="size-4 text-amber-600" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-amber-600">{stats.low_stock_count}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">Batches at or below alert qty</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer hover:border-red-300 transition-colors"
          onClick={() => {
            setActiveTab("inventory");
            setInvFilter("expired");
          }}
        >
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              Expired Medicines
              <CalendarX2 className="size-4 text-red-600" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-red-600">{stats.expired_count}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">{stats.expiring_soon_count} batches expiring within 30d</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer hover:border-orange-300 transition-colors"
          onClick={() => {
            setActiveTab("bills");
            setBillFilter("pending");
          }}
        >
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              Pending Medicine Orders
              <Clock className="size-4 text-orange-600" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-orange-600">{stats.pending_orders_count}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">Unpaid & partially paid bills</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer hover:border-emerald-300 transition-colors"
          onClick={() => setActiveTab("bills")}
        >
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              Today&apos;s Pharmacy Sales
              <IndianRupee className="size-4 text-emerald-600" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-emerald-600">{money(stats.today_sales_total)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">Collected: {money(stats.today_collected_total)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Main Workspace Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 md:grid-cols-4 h-auto">
          <TabsTrigger value="pos" className="py-2 gap-1.5">
            <ShoppingCart className="size-4" />
            POS Billing &amp; Rx Scan
          </TabsTrigger>
          <TabsTrigger value="inventory" className="py-2 gap-1.5">
            <Package className="size-4" />
            Batch Inventory ({stats.total_batches})
          </TabsTrigger>
          <TabsTrigger value="bills" className="py-2 gap-1.5">
            <Receipt className="size-4" />
            Bills &amp; Payments ({bills.length})
          </TabsTrigger>
          <TabsTrigger value="returns" className="py-2 gap-1.5">
            <RotateCcw className="size-4" />
            Returns &amp; Refunds ({returns.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: POS BILLING & PRESCRIPTION AUTO-BILL */}
        <TabsContent value="pos" className="space-y-4">
          {/* Upload Prescription -> Auto-Generate Bill Card */}
          <Card className="border-rose-200 bg-rose-50/30">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="size-4 text-rose-600" />
                Upload Prescription &amp; Auto-Generate Bill
              </CardTitle>
              <CardDescription>
                Upload a doctor prescription photo/PDF or paste medicine lines (e.g. &ldquo;Paracetamol 500mg x10, Azithromycin 500mg x5&rdquo;) to auto-pick active non-expired batches (FEFO) and create the bill.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Prescription File (Image / PDF)</Label>
                  <Input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setRxFile(e.target.files?.[0] || null)}
                    className="bg-white"
                  />
                </div>
                <div className="md:col-span-2 space-y-1.5">
                  <Label className="text-xs font-medium">Or Paste / Type Prescription Medicines</Label>
                  <Textarea
                    rows={2}
                    placeholder="Example:&#10;Paracetamol 500mg x10&#10;Azithromycin 500mg x5"
                    value={prescriptionText}
                    onChange={(e) => setPrescriptionText(e.target.value)}
                    className="bg-white"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={scanningRx}
                  onClick={() => void handlePrescriptionScan(false)}
                >
                  {scanningRx ? <Loader2 className="size-4 mr-1.5 animate-spin" /> : <FileUp className="size-4 mr-1.5" />}
                  Scan Rx &amp; Fill Cart
                </Button>
                <Button
                  size="sm"
                  className="bg-rose-600 hover:bg-rose-700 text-white"
                  disabled={scanningRx}
                  onClick={() => void handlePrescriptionScan(true)}
                >
                  {scanningRx ? <Loader2 className="size-4 mr-1.5 animate-spin" /> : <Sparkles className="size-4 mr-1.5" />}
                  Upload Prescription &amp; Auto-Generate Bill
                </Button>
              </div>
              {rxMatchSummary.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {rxMatchSummary.map((m, i) => (
                    <Badge key={i} variant={m.matched ? "default" : "destructive"} className="text-xs">
                      {m.matched
                        ? `Matched: ${m.medicine_name} (${m.batch_number}) x${m.quantity}`
                        : `Unmatched: ${m.medicine_query} (${m.reason})`}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Last generated bill quick action bar */}
          {lastGeneratedBill && (
            <Card className="border-emerald-300 bg-emerald-50/50">
              <CardContent className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-medium text-emerald-900">
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  <span>
                    Invoice <strong>{lastGeneratedBill.bill_number}</strong> created ({money(lastGeneratedBill.total_amount)}) —{" "}
                    <Badge variant="outline" className="uppercase">{lastGeneratedBill.payment_status}</Badge>
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => printThermalReceipt(lastGeneratedBill, storeName)}>
                    <Printer className="size-4 mr-1" />
                    Thermal Receipt
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => printPdfInvoice(lastGeneratedBill, storeName)}>
                    <FileDown className="size-4 mr-1" />
                    PDF Invoice
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-emerald-700 border-emerald-300"
                    onClick={() => window.open(buildWhatsAppInvoiceUrl(lastGeneratedBill, storeName), "_blank")}
                  >
                    <MessageCircle className="size-4 mr-1" />
                    Send WhatsApp
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Two-column POS layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Medicine & Batch Search */}
            <Card className="lg:col-span-6">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Barcode className="size-4 text-rose-600" />
                  Search Medicine or Scan Barcode
                </CardTitle>
                <div className="relative mt-2">
                  <Search className="size-4 text-muted-foreground absolute left-3 top-2.5" />
                  <Input
                    placeholder="Type medicine name, generic, batch #, or scan barcode & press Enter..."
                    value={posSearch}
                    onChange={(e) => setPosSearch(e.target.value)}
                    onKeyDown={handleBarcodeEnter}
                    className="pl-9"
                  />
                </div>
              </CardHeader>
              <CardContent className="space-y-2 max-h-[520px] overflow-y-auto">
                {posMatchingBatches.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">
                    No active non-expired medicine batches match your search.{" "}
                    <button
                      type="button"
                      className="text-rose-600 underline font-medium"
                      onClick={() => openAddMedicine()}
                    >
                      Add Medicine / Batch
                    </button>
                  </div>
                ) : (
                  posMatchingBatches.map((batch) => (
                    <div
                      key={batch.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-lg border hover:bg-muted/40 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sm truncate">
                          {batch.medicine_name}
                          {batch.generic_name ? (
                            <span className="font-normal text-xs text-muted-foreground ml-1.5">
                              ({batch.generic_name})
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mt-0.5">
                          <Badge variant="outline" className="text-[11px]">
                            Batch: {batch.batch_number}
                          </Badge>
                          <span>Exp: {batch.expiry_date}</span>
                          <span>Rack: {batch.rack_location || "-"}</span>
                          <span className={batch.is_low_stock ? "text-amber-600 font-semibold" : "text-emerald-700 font-medium"}>
                            Stock: {batch.available_qty}
                          </span>
                          <span>GST {batch.gst_percent}%</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="font-bold text-sm">{money(batch.selling_price)}</div>
                        </div>
                        <Button size="sm" onClick={() => addBatchToCart(batch, 1)}>
                          <Plus className="size-3.5 mr-1" />
                          Add
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Right: Billing Cart & Checkout */}
            <Card className="lg:col-span-6">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <ShoppingCart className="size-4 text-rose-600" />
                    Billing Cart ({cart.length} items)
                  </span>
                  {cart.length > 0 && (
                    <Button variant="ghost" size="sm" className="text-xs text-red-600" onClick={() => setCart([])}>
                      Clear
                    </Button>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Patient & Doctor info */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">Patient / Customer Name</Label>
                    <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">WhatsApp / Phone</Label>
                    <Input
                      placeholder="10-digit mobile"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Prescribed By (Doctor)</Label>
                    <Input placeholder="Dr. Name" value={doctorName} onChange={(e) => setDoctorName(e.target.value)} />
                  </div>
                </div>

                {/* Cart Items */}
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/60">
                      <tr>
                        <th className="text-left p-2">Medicine &amp; Batch</th>
                        <th className="text-center p-2 w-20">Qty</th>
                        <th className="text-right p-2">Rate+GST</th>
                        <th className="text-right p-2">Total</th>
                        <th className="p-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {cart.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="text-center py-6 text-muted-foreground">
                            Cart is empty. Search by name/barcode or scan a prescription.
                          </td>
                        </tr>
                      ) : (
                        cart.map((item) => {
                          const base = item.unit_price * item.quantity;
                          const gst = (base * item.gst_percent) / 100;
                          const lineTotal = base + gst;
                          return (
                            <tr key={item.batch_id} className="border-t">
                              <td className="p-2">
                                <div className="font-medium">{item.medicine_name}</div>
                                <div className="text-[11px] text-muted-foreground">
                                  Batch {item.batch_number} · Exp {item.expiry_date} · Max {item.available_qty}
                                </div>
                              </td>
                              <td className="p-2 text-center">
                                <Input
                                  type="number"
                                  min={1}
                                  max={item.available_qty}
                                  value={item.quantity}
                                  onChange={(e) => {
                                    const val = Math.max(1, Math.min(item.available_qty, Number(e.target.value || 1)));
                                    setCart((prev) =>
                                      prev.map((c) => (c.batch_id === item.batch_id ? { ...c, quantity: val } : c))
                                    );
                                  }}
                                  className="h-7 w-16 text-center mx-auto"
                                />
                              </td>
                              <td className="p-2 text-right">
                                <div>{money(item.unit_price)}</div>
                                <div className="text-[10px] text-muted-foreground">+{item.gst_percent}% GST</div>
                              </td>
                              <td className="p-2 text-right font-semibold">{money(lineTotal)}</td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  className="text-red-500 hover:text-red-700"
                                  onClick={() => setCart((prev) => prev.filter((c) => c.batch_id !== item.batch_id))}
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Discounts & Payment */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <Label className="text-xs">Discount (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={discountPercent}
                      onChange={(e) => setDiscountPercent(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Flat Discount (₹)</Label>
                    <Input type="number" min={0} value={discountFlat} onChange={(e) => setDiscountFlat(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Payment Method</Label>
                    <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Cash">Cash</SelectItem>
                        <SelectItem value="UPI">UPI / QR</SelectItem>
                        <SelectItem value="Card">Debit / Credit Card</SelectItem>
                        <SelectItem value="NetBanking">NetBanking</SelectItem>
                        <SelectItem value="Credit">Credit / Pay Later</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Paid Amount (₹)</Label>
                    <Input
                      type="number"
                      min={0}
                      placeholder={String(cartTotals.grandTotal)}
                      value={paidAmountInput}
                      onChange={(e) => setPaidAmountInput(e.target.value)}
                    />
                  </div>
                </div>

                {/* Summary & Generate */}
                <div className="bg-muted/40 rounded-lg p-3 space-y-1 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Subtotal</span>
                    <span>{money(cartTotals.subtotal)}</span>
                  </div>
                  {cartTotals.discAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount</span>
                      <span>-{money(cartTotals.discAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-muted-foreground">
                    <span>GST (CGST + SGST)</span>
                    <span>{money(cartTotals.gstAmount)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-base pt-1 border-t">
                    <span>Payable Total</span>
                    <span className="text-rose-600">{money(cartTotals.grandTotal)}</span>
                  </div>
                </div>

                <Button
                  className="w-full bg-rose-600 hover:bg-rose-700 text-white"
                  disabled={submittingBill || cart.length === 0}
                  onClick={() => void handleGenerateBill()}
                >
                  {submittingBill ? (
                    <Loader2 className="size-4 mr-2 animate-spin" />
                  ) : (
                    <Receipt className="size-4 mr-2" />
                  )}
                  Generate Invoice ({money(cartTotals.grandTotal)})
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: BATCH-WISE MEDICINE INVENTORY */}
        <TabsContent value="inventory" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "All Batches"],
                  ["in_stock", "In Stock"],
                  ["low_stock", "Low Stock"],
                  ["expiring_soon", "Expiring Soon"],
                  ["expired", "Expired"],
                ] as const
              ).map(([key, label]) => (
                <Button
                  key={key}
                  size="sm"
                  variant={invFilter === key ? "default" : "outline"}
                  className={invFilter === key ? "bg-rose-600 hover:bg-rose-700 text-white" : ""}
                  onClick={() => setInvFilter(key)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <div className="relative w-full sm:w-80">
              <Search className="size-4 text-muted-foreground absolute left-3 top-2.5" />
              <Input
                placeholder="Search medicine, batch, barcode, supplier..."
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/60 border-b">
                  <tr>
                    <th className="text-left p-3">Medicine &amp; Generic</th>
                    <th className="text-left p-3">Category / Mfr</th>
                    <th className="text-left p-3">Batch No.</th>
                    <th className="text-left p-3">Mfg / Expiry</th>
                    <th className="text-right p-3">Buy / Sell</th>
                    <th className="text-right p-3">GST</th>
                    <th className="text-right p-3">Qty / Alert</th>
                    <th className="text-left p-3">Rack / Barcode</th>
                    <th className="text-left p-3">Supplier</th>
                    <th className="text-left p-3">Status</th>
                    <th className="text-right p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBatches.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="text-center py-10 text-muted-foreground">
                        No batch records found. Click &ldquo;Add Medicine / Batch&rdquo; to add stock.
                      </td>
                    </tr>
                  ) : (
                    filteredBatches.map((b) => (
                      <tr key={b.id} className="border-b hover:bg-muted/30">
                        <td className="p-3">
                          <div className="font-semibold text-sm">{b.medicine_name}</div>
                          {b.generic_name && <div className="text-muted-foreground">{b.generic_name}</div>}
                        </td>
                        <td className="p-3">
                          <div>{b.category || "General"}</div>
                          <div className="text-muted-foreground">{b.manufacturer || "-"}</div>
                        </td>
                        <td className="p-3 font-mono font-semibold">{b.batch_number}</td>
                        <td className="p-3">
                          <div>Exp: {b.expiry_date}</div>
                          {b.mfg_date && <div className="text-muted-foreground">Mfg: {b.mfg_date}</div>}
                        </td>
                        <td className="p-3 text-right">
                          <div className="font-semibold">{money(b.selling_price)}</div>
                          <div className="text-muted-foreground">Cost: {money(b.purchase_price)}</div>
                        </td>
                        <td className="p-3 text-right">{b.gst_percent}%</td>
                        <td className="p-3 text-right">
                          <div className="font-bold text-sm">{b.available_qty}</div>
                          <div className="text-muted-foreground">Min: {b.min_stock_alert}</div>
                        </td>
                        <td className="p-3">
                          <div>{b.rack_location || "-"}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">{b.barcode || "-"}</div>
                        </td>
                        <td className="p-3">
                          <div>{b.supplier_name || "-"}</div>
                          {b.supplier_phone && <div className="text-muted-foreground">{b.supplier_phone}</div>}
                        </td>
                        <td className="p-3">
                          {b.is_expired ? (
                            <Badge variant="destructive">Expired</Badge>
                          ) : b.available_qty <= 0 ? (
                            <Badge variant="secondary">Out of Stock</Badge>
                          ) : b.is_low_stock ? (
                            <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Low Stock</Badge>
                          ) : b.is_expiring_soon ? (
                            <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100">Expiring Soon</Badge>
                          ) : (
                            <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">In Stock</Badge>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex justify-end gap-1">
                            {!b.is_expired && b.available_qty > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                onClick={() => {
                                  addBatchToCart(b, 1);
                                  setActiveTab("pos");
                                  toast.success(`Added ${b.medicine_name} (${b.batch_number}) to POS cart`);
                                }}
                              >
                                Bill
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => openEditBatch(b)}>
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-red-600"
                              onClick={() => void handleDeleteBatch(b.id)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: BILLS, PAYMENTS, PRINT & WHATSAPP */}
        <TabsContent value="bills" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "All Bills"],
                  ["paid", "Paid"],
                  ["partial", "Partially Paid"],
                  ["unpaid", "Unpaid"],
                  ["pending", "Pending Orders"],
                  ["returned", "Returned"],
                ] as const
              ).map(([key, label]) => (
                <Button
                  key={key}
                  size="sm"
                  variant={billFilter === key ? "default" : "outline"}
                  className={billFilter === key ? "bg-rose-600 hover:bg-rose-700 text-white" : ""}
                  onClick={() => setBillFilter(key)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="size-4 text-muted-foreground absolute left-3 top-2.5" />
              <Input
                placeholder="Search bill #, patient, doctor..."
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/60 border-b">
                  <tr>
                    <th className="text-left p-3">Bill # &amp; Date</th>
                    <th className="text-left p-3">Patient / Doctor</th>
                    <th className="text-left p-3">Items (Batch)</th>
                    <th className="text-right p-3">Total / GST</th>
                    <th className="text-right p-3">Paid / Due</th>
                    <th className="text-left p-3">Status</th>
                    <th className="text-right p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBills.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-muted-foreground">
                        No bills found for this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredBills.map((bill) => (
                      <tr key={bill.id} className="border-b hover:bg-muted/30">
                        <td className="p-3">
                          <div className="font-mono font-semibold">{bill.bill_number}</div>
                          <div className="text-muted-foreground">{new Date(bill.created_at).toLocaleString()}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-medium">{bill.customer_name}</div>
                          <div className="text-muted-foreground">
                            {bill.customer_phone || "-"} {bill.doctor_name ? `· ${bill.doctor_name}` : ""}
                          </div>
                        </td>
                        <td className="p-3 max-w-xs">
                          {(bill.items || []).map((it, idx) => (
                            <div key={idx} className="truncate">
                              {it.medicine_name} <span className="text-muted-foreground">({it.batch_number})</span> x{it.quantity}
                            </div>
                          ))}
                        </td>
                        <td className="p-3 text-right">
                          <div className="font-bold">{money(bill.total_amount)}</div>
                          <div className="text-muted-foreground">GST {money(bill.gst_amount)}</div>
                        </td>
                        <td className="p-3 text-right">
                          <div className="text-emerald-700 font-medium">Paid: {money(bill.paid_amount)}</div>
                          {bill.due_amount > 0 && (
                            <div className="text-red-600 font-semibold">Due: {money(bill.due_amount)}</div>
                          )}
                          {bill.refunded_amount > 0 && (
                            <div className="text-purple-600">Ref: {money(bill.refunded_amount)}</div>
                          )}
                        </td>
                        <td className="p-3 space-y-1">
                          <Badge
                            variant={
                              bill.payment_status === "paid"
                                ? "default"
                                : bill.payment_status === "unpaid"
                                  ? "destructive"
                                  : "secondary"
                            }
                            className="uppercase"
                          >
                            {bill.payment_status}
                          </Badge>
                          {bill.order_status !== "completed" && (
                            <div className="text-[10px] text-muted-foreground uppercase">{bill.order_status}</div>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex flex-wrap justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2"
                              title="Print Thermal Receipt"
                              onClick={() => printThermalReceipt(bill, storeName)}
                            >
                              <Printer className="size-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2"
                              title="PDF Invoice"
                              onClick={() => printPdfInvoice(bill, storeName)}
                            >
                              <FileDown className="size-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-emerald-700"
                              title="Send WhatsApp"
                              onClick={() => window.open(buildWhatsAppInvoiceUrl(bill, storeName), "_blank")}
                            >
                              <MessageCircle className="size-3.5" />
                            </Button>
                            {bill.due_amount > 0 && (
                              <Button
                                size="sm"
                                className="h-7 px-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                                onClick={() => {
                                  setPayDialogBill(bill);
                                  setCollectAmount(String(bill.due_amount));
                                  setCollectMethod(bill.payment_method || "Cash");
                                }}
                              >
                                <CreditCard className="size-3.5 mr-1" />
                                Pay
                              </Button>
                            )}
                            {bill.order_status !== "returned" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-amber-700"
                                onClick={() => openReturnModal(bill)}
                              >
                                <RotateCcw className="size-3.5 mr-1" />
                                Return
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: RETURNS & REFUNDS LOG */}
        <TabsContent value="returns">
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/60 border-b">
                  <tr>
                    <th className="text-left p-3">Date</th>
                    <th className="text-left p-3">Bill #</th>
                    <th className="text-left p-3">Returned Medicines &amp; Batch</th>
                    <th className="text-right p-3">Refund Amount</th>
                    <th className="text-left p-3">Refund Method</th>
                    <th className="text-left p-3">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {returns.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-10 text-muted-foreground">
                        No medicine returns processed yet.
                      </td>
                    </tr>
                  ) : (
                    returns.map((ret) => (
                      <tr key={ret.id} className="border-b">
                        <td className="p-3">{new Date(ret.created_at).toLocaleString()}</td>
                        <td className="p-3 font-mono font-semibold">{ret.bill_number}</td>
                        <td className="p-3">
                          {(ret.items || []).map((it, idx) => (
                            <div key={idx}>
                              {it.medicine_name} (Batch {it.batch_number}) x{it.return_qty}
                            </div>
                          ))}
                        </td>
                        <td className="p-3 text-right font-bold text-rose-600">{money(ret.total_refund_amount)}</td>
                        <td className="p-3">{ret.refund_method}</td>
                        <td className="p-3 text-muted-foreground">{ret.reason || "-"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* DIALOG: ADD / EDIT MEDICINE BATCH */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingBatchId ? "Edit Medicine Batch" : "Add Medicine & Batch Stock"}</DialogTitle>
            <DialogDescription>
              Stock is tracked batch-wise (e.g. Paracetamol 500mg Batch P101 &amp; P102 are tracked separately with their own expiry &amp; quantity).
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 py-2">
            <div>
              <Label className="text-xs">Medicine Name &amp; Brand *</Label>
              <Input
                placeholder="e.g. Paracetamol 500mg (Dolo)"
                value={medForm.medicine_name}
                onChange={(e) => setMedForm({ ...medForm, medicine_name: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Generic Medicine Name</Label>
              <Input
                placeholder="e.g. Acetaminophen"
                value={medForm.generic_name}
                onChange={(e) => setMedForm({ ...medForm, generic_name: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Medicine Category</Label>
              <Select value={medForm.category} onValueChange={(v) => setMedForm({ ...medForm, category: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Manufacturer / Company</Label>
              <Input
                placeholder="e.g. Cipla / Micro Labs"
                value={medForm.manufacturer}
                onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Batch Number *</Label>
              <Input
                placeholder="e.g. P101"
                value={medForm.batch_number}
                onChange={(e) => setMedForm({ ...medForm, batch_number: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Manufacturing Date</Label>
              <Input
                type="date"
                value={medForm.mfg_date}
                onChange={(e) => setMedForm({ ...medForm, mfg_date: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Expiry Date *</Label>
              <Input
                type="date"
                value={medForm.expiry_date}
                onChange={(e) => setMedForm({ ...medForm, expiry_date: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Purchase Price (₹)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={medForm.purchase_price}
                onChange={(e) => setMedForm({ ...medForm, purchase_price: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Selling Price (₹) *</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={medForm.selling_price}
                onChange={(e) => setMedForm({ ...medForm, selling_price: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">GST Percentage (%)</Label>
              <Select value={medForm.gst_percent} onValueChange={(v) => setMedForm({ ...medForm, gst_percent: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">0% (Exempt)</SelectItem>
                  <SelectItem value="5">5% GST</SelectItem>
                  <SelectItem value="12">12% GST</SelectItem>
                  <SelectItem value="18">18% GST</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Available Quantity *</Label>
              <Input
                type="number"
                min={0}
                value={medForm.available_qty}
                onChange={(e) => setMedForm({ ...medForm, available_qty: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Minimum Stock Alert</Label>
              <Input
                type="number"
                min={0}
                value={medForm.min_stock_alert}
                onChange={(e) => setMedForm({ ...medForm, min_stock_alert: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Rack / Shelf Location</Label>
              <Input
                placeholder="e.g. Rack A-12"
                value={medForm.rack_location}
                onChange={(e) => setMedForm({ ...medForm, rack_location: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Barcode / QR Code</Label>
              <Input
                placeholder="Scan or enter barcode"
                value={medForm.barcode}
                onChange={(e) => setMedForm({ ...medForm, barcode: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Supplier Name</Label>
              <Input
                placeholder="Distributor / Agency name"
                value={medForm.supplier_name}
                onChange={(e) => setMedForm({ ...medForm, supplier_name: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Supplier Phone</Label>
              <Input
                placeholder="Supplier contact"
                value={medForm.supplier_phone}
                onChange={(e) => setMedForm({ ...medForm, supplier_phone: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">Supplier GSTIN</Label>
              <Input
                placeholder="Optional GSTIN"
                value={medForm.supplier_gst}
                onChange={(e) => setMedForm({ ...medForm, supplier_gst: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button className="bg-rose-600 hover:bg-rose-700 text-white" disabled={savingMed} onClick={() => void handleSaveMedicine()}>
              {savingMed && <Loader2 className="size-4 mr-1.5 animate-spin" />}
              {editingBatchId ? "Save Changes" : "Save Medicine Batch"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG: COLLECT PAYMENT */}
      <Dialog open={Boolean(payDialogBill)} onOpenChange={(o) => !o && setPayDialogBill(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Collect Payment — {payDialogBill?.bill_number}</DialogTitle>
            <DialogDescription>
              Balance due: {money(payDialogBill?.due_amount || 0)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs">Amount Received (₹)</Label>
              <Input type="number" min={1} value={collectAmount} onChange={(e) => setCollectAmount(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Payment Method</Label>
              <Select value={collectMethod} onValueChange={setCollectMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cash">Cash</SelectItem>
                  <SelectItem value="UPI">UPI / QR</SelectItem>
                  <SelectItem value="Card">Card</SelectItem>
                  <SelectItem value="NetBanking">NetBanking</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayDialogBill(null)}>
              Cancel
            </Button>
            <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" disabled={savingPayment} onClick={() => void handleCollectPayment()}>
              {savingPayment && <Loader2 className="size-4 mr-1.5 animate-spin" />}
              Record Payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG: PROCESS MEDICINE RETURN & REFUND */}
      <Dialog open={Boolean(returnBill)} onOpenChange={(o) => !o && setReturnBill(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Return &amp; Refund — {returnBill?.bill_number}</DialogTitle>
            <DialogDescription>
              Returning medicines automatically restores available stock back into the original batch.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {(returnBill?.items || []).map((it) => {
              const maxRet = Math.max(0, Number(it.quantity) - Number(it.returned_qty || 0));
              return (
                <div key={it.batch_id} className="flex items-center justify-between gap-3 border p-2.5 rounded-lg">
                  <div className="text-xs">
                    <div className="font-semibold">{it.medicine_name}</div>
                    <div className="text-muted-foreground">
                      Batch {it.batch_number} · Billed: {it.quantity} · Returnable: {maxRet}
                    </div>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    max={maxRet}
                    value={returnQtys[it.batch_id] ?? 0}
                    onChange={(e) =>
                      setReturnQtys((prev) => ({
                        ...prev,
                        [it.batch_id]: Math.max(0, Math.min(maxRet, Number(e.target.value || 0))),
                      }))
                    }
                    className="w-20 text-center"
                  />
                </div>
              );
            })}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Refund Method</Label>
                <Select value={returnMethod} onValueChange={setReturnMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Card">Card</SelectItem>
                    <SelectItem value="Store Credit">Store Credit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Return Reason</Label>
                <Input
                  placeholder="Optional reason"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReturnBill(null)}>
              Cancel
            </Button>
            <Button className="bg-amber-600 hover:bg-amber-700 text-white" disabled={processingReturn} onClick={() => void handleProcessReturn()}>
              {processingReturn && <Loader2 className="size-4 mr-1.5 animate-spin" />}
              Confirm Return &amp; Refund
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
