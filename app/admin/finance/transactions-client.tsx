"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  IndianRupee,
  Landmark,
  Loader2,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  ScanLine,
  Search,
  Sparkles,
  Trash2,
  User,
  WalletCards,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { useSearchParams } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DocumentFileUpload, type UploadedDocumentFile } from "@/components/shared/document-file-upload";
import { useAuthStore } from "@/store";
import { useActiveInstitution } from "@/hooks/use-active-institution";
import { isPersonalTransactionUser, isPlatformAdminUser } from "@/lib/auth/permissions";
import { parseRawBillText } from "@/lib/finance/parse-bill-text";

type Transaction = {
  transaction_id: string;
  raw_id: number;
  transaction_type: "income" | "expense";
  transaction_date: string;
  party_name: string;
  party_phone?: string;
  party_email?: string;
  category_name?: string;
  category_id?: number;
  payment_method: string;
  payment_status: "paid" | "partially_paid" | "unpaid" | "cancelled";
  transaction_status: "completed" | "pending" | "cancelled";
  total_amount: number | string;
  amount_settled: number | string;
  balance_pending: number | string;
  subtotal?: number | string;
  discount_amount?: number | string;
  tax_amount?: number | string;
  description?: string;
  reference_no?: string;
  bill_number?: string;
  invoice_id?: number;
  document_url?: string;
  items?: any;
  created_by_name?: string;
  created_at: string;
};

type Summary = {
  totalIncome: number;
  totalExpenses: number;
  netBalance: number;
  paidAmount: number;
  pendingAmount: number;
  incomeCount: number;
  expenseCount: number;
  totalTransactions: number;
};

type LineItem = {
  id: string;
  name: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  taxRate: number;
  discount: number;
  total: number;
  inventoryId?: number;
};

function buildSuggestedInvoiceNumber(dateStr?: string) {
  const cleanDate = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? dateStr.replace(/-/g, "")
    : format(new Date(), "yyyyMMdd");
  return `INV-${cleanDate}-0001`;
}

function formatCurrency(amount: number | string) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

type TransactionsClientProps = {
  initialType?: "all" | "income" | "expense";
  defaultAction?: "add-income" | "add-expense";
};

export function TransactionsClient({ initialType, defaultAction }: TransactionsClientProps = {}) {
  const searchParams = useSearchParams();
  const urlType = searchParams?.get("type") as "all" | "income" | "expense" | null;
  const urlAction = searchParams?.get("action");
  const { accessToken, user } = useAuthStore();
  const { activeInstitutionId } = useActiveInstitution();
  const isPersonalTxnScope = isPersonalTransactionUser(user);
  const isPlatformAdmin = isPlatformAdminUser(user);
  const authHeader = useMemo<Record<string, string>>(
    () => (accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    [accessToken]
  );
  const [expenseFiles, setExpenseFiles] = useState<UploadedDocumentFile[]>([]);
  const [incomeFiles, setIncomeFiles] = useState<UploadedDocumentFile[]>([]);
  const [scanningBillMode, setScanningBillMode] = useState<"income" | "expense" | null>(null);
  const [scanSummary, setScanSummary] = useState<{ income?: string; expense?: string }>({});
  const [customerSuggestionsOpen, setCustomerSuggestionsOpen] = useState(false);
  const [vendorSuggestionsOpen, setVendorSuggestionsOpen] = useState(false);
  const [allowFinanceExport, setAllowFinanceExport] = useState(false);
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState("");
  const [quickAddCustomerOpen, setQuickAddCustomerOpen] = useState(false);
  const [savingQuickCustomer, setSavingQuickCustomer] = useState(false);
  const [quickCustomerForm, setQuickCustomerForm] = useState({
    name: "",
    companyName: "",
    phone: "",
    email: "",
    address: "",
  });
  const incomeBillInputRef = useRef<HTMLInputElement | null>(null);
  const expenseBillInputRef = useRef<HTMLInputElement | null>(null);
  const customerInputContainerRef = useRef<HTMLDivElement | null>(null);
  const vendorInputContainerRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<Summary>({
    totalIncome: 0,
    totalExpenses: 0,
    netBalance: 0,
    paidAmount: 0,
    pendingAmount: 0,
    incomeCount: 0,
    expenseCount: 0,
    totalTransactions: 0,
  });

  // Lookups
  const [incomeCategories, setIncomeCategories] = useState<{ id: number; name: string }[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<{ id: number; name: string }[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [inventoryItems, setInventoryItems] = useState<any[]>([]);

  // Filters
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">(initialType || (urlType === "income" || urlType === "expense" ? urlType : "all"));
  const [searchQuery, setSearchQuery] = useState("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("all");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Dialog states
  const [addIncomeOpen, setAddIncomeOpen] = useState(false);
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState<Transaction | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialType) {
      setTypeFilter(initialType);
    }
  }, [initialType]);

  useEffect(() => {
    if (defaultAction === "add-income" || urlAction === "add-income") {
      setAddIncomeOpen(true);
    } else if (defaultAction === "add-expense" || urlAction === "add-expense") {
      setAddExpenseOpen(true);
    }
  }, [defaultAction, urlAction]);

  // Form states - Income
  const [incomeForm, setIncomeForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    invoiceNumber: "",
    customerId: "",
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    customerAddress: "",
    categoryId: "",
    referenceNo: "",
    description: "",
    paymentMethod: "cash",
    amountReceived: "",
    notes: "",
    documentUrl: "",
    items: [
      { id: "1", name: "", quantity: 1, unit: "", unitPrice: 0, taxRate: 0, discount: 0, total: 0 },
    ] as LineItem[],
  });

  // Form states - Expense
  const [expenseForm, setExpenseForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    vendorId: "",
    vendorName: "",
    vendorPhone: "",
    vendorEmail: "",
    categoryId: "",
    referenceNo: "",
    supplierInvoiceNo: "",
    description: "",
    paymentMethod: "cash",
    amountPaid: "",
    updateInventory: false,
    notes: "",
    documentUrl: "",
    items: [
      { id: "1", name: "", quantity: 1, unit: "", unitPrice: 0, taxRate: 0, discount: 0, total: 0 },
    ] as LineItem[],
  });

  // Partial Payment Form
  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    paymentDate: new Date().toISOString().slice(0, 10),
    paymentMethod: "cash",
    referenceNo: "",
    notes: "",
  });

  // Fetch Transactions Data
  const fetchTransactions = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (searchQuery) params.set("search", searchQuery);
      if (paymentStatusFilter !== "all") params.set("paymentStatus", paymentStatusFilter);
      if (paymentMethodFilter !== "all") params.set("paymentMethod", paymentMethodFilter);
      if (fromDate) params.set("fromDate", fromDate);
      if (toDate) params.set("toDate", toDate);
      if (activeInstitutionId) params.set("institutionId", String(activeInstitutionId));
      params.set("page", String(currentPage));
      params.set("limit", "20");

      const res = await fetch(`/api/admin/finance/transactions?${params.toString()}`, {
        headers: authHeader,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to load transactions");
      }
      const data = await res.json();

      setTransactions(data.transactions || []);
      setAllowFinanceExport(Boolean(data.allowFinanceExport));
      if (data.nextInvoiceNumber) setNextInvoiceNumber(String(data.nextInvoiceNumber));
      if (data.summary) setSummary(data.summary);
      if (data.pagination) setTotalPages(data.pagination.totalPages || 1);

      if (data.lookups) {
        const dedupeCategories = (rows: any[]) => {
          const seen = new Set<string>();
          const out: { id: number; name: string }[] = [];
          for (const row of rows || []) {
            const cleanName = String(row?.name || "").trim();
            const key = cleanName.toLowerCase();
            if (!cleanName || seen.has(key)) continue;
            seen.add(key);
            out.push({ id: Number(row.id), name: cleanName });
          }
          return out;
        };

        setIncomeCategories(dedupeCategories(data.lookups.incomeCategories || []));
        setExpenseCategories(dedupeCategories(data.lookups.expenseCategories || []));
        setCustomers(data.lookups.customers || []);
        setVendors(data.lookups.vendors || []);
        setInventoryItems(data.lookups.inventoryItems || []);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load transactions");
    } finally {
      setLoading(false);
    }
  }, [typeFilter, searchQuery, paymentStatusFilter, paymentMethodFilter, fromDate, toDate, currentPage, activeInstitutionId, authHeader]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        customerInputContainerRef.current &&
        !customerInputContainerRef.current.contains(event.target as Node)
      ) {
        setCustomerSuggestionsOpen(false);
      }
      if (
        vendorInputContainerRef.current &&
        !vendorInputContainerRef.current.contains(event.target as Node)
      ) {
        setVendorSuggestionsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filterPartySuggestions = useCallback((records: any[], queryText: string) => {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    const seen = new Set<string>();
    const matches: any[] = [];
    for (const item of records) {
      const primaryName = String(item.name || item.company_name || item.contact_person || "").trim();
      const companyName = String(item.company_name || "").trim();
      const contactPerson = String(item.contact_person || "").trim();
      const phone = String(item.phone || "").trim();
      const email = String(item.email || "").trim();
      const haystack = `${primaryName} ${companyName} ${contactPerson} ${phone} ${email}`.toLowerCase();
      if (!haystack.includes(q)) continue;
      const dedupeKey = `${primaryName.toLowerCase()}|${phone.toLowerCase()}|${email.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      matches.push(item);
    }
    return matches.slice(0, 20);
  }, []);

  const filteredCustomerSuggestions = useMemo(
    () => filterPartySuggestions(customers, incomeForm.customerName),
    [customers, filterPartySuggestions, incomeForm.customerName]
  );

  const filteredVendorSuggestions = useMemo(
    () => filterPartySuggestions(vendors, expenseForm.vendorName),
    [vendors, filterPartySuggestions, expenseForm.vendorName]
  );

  const isDuplicateInvoiceNumber = useMemo(() => {
    const clean = incomeForm.invoiceNumber.trim().toLowerCase();
    if (!clean) return false;
    return transactions.some(
      (txn) => String(txn.bill_number || "").trim().toLowerCase() === clean
    );
  }, [incomeForm.invoiceNumber, transactions]);

  useEffect(() => {
    if (addIncomeOpen && !incomeForm.invoiceNumber.trim()) {
      setIncomeForm((prev) => ({
        ...prev,
        invoiceNumber: nextInvoiceNumber || buildSuggestedInvoiceNumber(prev.date),
      }));
    }
  }, [addIncomeOpen, incomeForm.invoiceNumber, nextInvoiceNumber]);

  // Line item calculations helper
  const calculateTotals = (items: LineItem[]) => {
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;

    items.forEach((item) => {
      const lineBase = item.quantity * item.unitPrice;
      const lineDisc = item.discount || 0;
      const afterDisc = Math.max(0, lineBase - lineDisc);
      const lineTax = (afterDisc * (item.taxRate || 0)) / 100;
      subtotal += lineBase;
      totalDiscount += lineDisc;
      totalTax += lineTax;
    });

    const grandTotal = Math.max(0, subtotal - totalDiscount + totalTax);
    return { subtotal, totalDiscount, totalTax, grandTotal };
  };

  const incomeCalculations = useMemo(() => calculateTotals(incomeForm.items), [incomeForm.items]);
  const expenseCalculations = useMemo(() => calculateTotals(expenseForm.items), [expenseForm.items]);

  // Handle line item update for income
  const updateIncomeItem = (index: number, field: keyof LineItem, value: any) => {
    setIncomeForm((prev) => {
      const newItems = [...prev.items];
      const item = { ...newItems[index], [field]: value };
      const base = item.quantity * item.unitPrice;
      const disc = Number(item.discount) || 0;
      const afterDisc = Math.max(0, base - disc);
      const tax = (afterDisc * (Number(item.taxRate) || 0)) / 100;
      item.total = afterDisc + tax;
      newItems[index] = item;
      return { ...prev, items: newItems };
    });
  };

  const addIncomeItem = () => {
    setIncomeForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        { id: String(Date.now()), name: "", quantity: 1, unit: "", unitPrice: 0, taxRate: 0, discount: 0, total: 0 },
      ],
    }));
  };

  const removeIncomeItem = (index: number) => {
    if (incomeForm.items.length <= 1) return;
    setIncomeForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  // Handle line item update for expense
  const updateExpenseItem = (index: number, field: keyof LineItem, value: any) => {
    setExpenseForm((prev) => {
      const newItems = [...prev.items];
      const item = { ...newItems[index], [field]: value };
      const base = item.quantity * item.unitPrice;
      const disc = Number(item.discount) || 0;
      const afterDisc = Math.max(0, base - disc);
      const tax = (afterDisc * (Number(item.taxRate) || 0)) / 100;
      item.total = afterDisc + tax;
      newItems[index] = item;
      return { ...prev, items: newItems };
    });
  };

  const addExpenseItem = () => {
    setExpenseForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        { id: String(Date.now()), name: "", quantity: 1, unit: "", unitPrice: 0, taxRate: 0, discount: 0, total: 0 },
      ],
    }));
  };

  const removeExpenseItem = (index: number) => {
    if (expenseForm.items.length <= 1) return;
    setExpenseForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const handleScanBillFile = async (file: File | null | undefined, mode: "income" | "expense") => {
    if (!file) return;
    setScanningBillMode(mode);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", mode);
      if (activeInstitutionId) {
        formData.append("institutionId", String(activeInstitutionId));
      }

      const res = await fetch("/api/admin/finance/scan-bill", {
        method: "POST",
        headers: authHeader,
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to scan uploaded bill/invoice");
      }

      const uploadedFileObj: UploadedDocumentFile = {
        url: json.bill_image_url || "",
        publicId: json.bill_image_url || "",
        resourceType: file.type.includes("pdf") ? "raw" : "image",
        fileType: file.type || "image/jpeg",
        name: json.original_filename || file.name,
        size: file.size,
      };

      let scannedOk = Boolean(json.scanned && json.data);
      let d: Record<string, any> = json.data || {};

      // Local browser OCR fallback via Tesseract.js when Vision API key is missing/expired
      if (!scannedOk && file.type.startsWith("image/")) {
        try {
          toast.info("Running local OCR scan on uploaded image...");
          const Tesseract = await import("tesseract.js");
          const ocrRes = await Tesseract.recognize(file, "eng");
          const rawOcrText = ocrRes?.data?.text || "";
          const parsedLocal = parseRawBillText(rawOcrText, mode);
          if (parsedLocal) {
            scannedOk = true;
            d = {
              ...parsedLocal,
              amount_settled: parsedLocal.amount_settled > 0 ? String(parsedLocal.amount_settled) : "",
              items: parsedLocal.items.map((it, idx) => ({
                id: `ocr-${Date.now()}-${idx + 1}`,
                name: it.name,
                quantity: it.quantity,
                unitPrice: it.unit_price,
                taxRate: it.tax_rate,
                discount: it.discount,
                total: it.total,
              })),
            };
          }
        } catch (ocrErr) {
          console.warn("[Finance Scan Bill] Local Tesseract OCR fallback error:", ocrErr);
        }
      }

      const extractedItems: LineItem[] = Array.isArray(d.items)
        ? d.items.map((it: any, idx: number) => ({
            id: it.id || `scan-${Date.now()}-${idx + 1}`,
            name: String(it.name || ""),
            quantity: Math.max(1, Number(it.quantity) || 1),
            unitPrice: Number(it.unitPrice ?? it.unit_price) || 0,
            taxRate: Number(it.taxRate ?? it.tax_rate) || 0,
            discount: Number(it.discount) || 0,
            total: Number(it.total) || 0,
          }))
        : [];

      const partyLower = String(d.party_name || "").toLowerCase().trim();
      const phoneClean = String(d.party_phone || "").replace(/\D/g, "").slice(-10);
      const emailLower = String(d.party_email || "").toLowerCase().trim();

      if (mode === "income") {
        if (uploadedFileObj.url) setIncomeFiles([uploadedFileObj]);
        if (scannedOk) {
          const matchedCust = customers.find((c) => {
            const cPhone = String(c.phone || "").replace(/\D/g, "").slice(-10);
            const cEmail = String(c.email || "").toLowerCase().trim();
            const cName = String(c.name || "").toLowerCase().trim();
            return (
              (phoneClean && cPhone === phoneClean) ||
              (emailLower && cEmail === emailLower) ||
              (partyLower && cName === partyLower)
            );
          });

          setIncomeForm((prev) => ({
            ...prev,
            date: d.transaction_date || prev.date,
            customerId: matchedCust ? String(matchedCust.id) : "",
            customerName: d.party_name || prev.customerName,
            customerPhone: d.party_phone || prev.customerPhone,
            customerEmail: d.party_email || prev.customerEmail,
            customerAddress: d.party_address || prev.customerAddress,
            categoryId: d.matched_category_id || prev.categoryId,
            paymentMethod: d.payment_method || prev.paymentMethod,
            amountReceived: d.amount_settled || prev.amountReceived,
            referenceNo: d.reference_no || d.invoice_number || prev.referenceNo,
            notes: d.notes || prev.notes,
            documentUrl: json.bill_image_url || prev.documentUrl,
            items: extractedItems.length > 0 ? extractedItems : prev.items,
          }));
          setScanSummary((prev) => ({
            ...prev,
            income: `Auto-filled from ${uploadedFileObj.name} (${extractedItems.length} item${extractedItems.length === 1 ? "" : "s"})`,
          }));
          toast.success(`Bill scanned! Auto-filled ${extractedItems.length} item(s). Review fields & save.`);
        } else {
          setIncomeForm((prev) => ({ ...prev, documentUrl: json.bill_image_url || prev.documentUrl }));
          toast.warning(json.warning || "Bill attached. Please review and complete the fields manually.");
        }
      } else {
        if (uploadedFileObj.url) setExpenseFiles([uploadedFileObj]);
        if (scannedOk) {
          const matchedVend = vendors.find((v) => {
            const vPhone = String(v.phone || "").replace(/\D/g, "").slice(-10);
            const vEmail = String(v.email || "").toLowerCase().trim();
            const vName = String(v.name || "").toLowerCase().trim();
            return (
              (phoneClean && vPhone === phoneClean) ||
              (emailLower && vEmail === emailLower) ||
              (partyLower && vName === partyLower)
            );
          });

          setExpenseForm((prev) => ({
            ...prev,
            date: d.transaction_date || prev.date,
            vendorId: matchedVend ? String(matchedVend.id) : "",
            vendorName: d.party_name || prev.vendorName,
            vendorPhone: d.party_phone || prev.vendorPhone,
            vendorEmail: d.party_email || prev.vendorEmail,
            supplierInvoiceNo: d.invoice_number || prev.supplierInvoiceNo,
            referenceNo: d.reference_no || prev.referenceNo,
            categoryId: d.matched_category_id || prev.categoryId,
            paymentMethod: d.payment_method || prev.paymentMethod,
            amountPaid: d.amount_settled || prev.amountPaid,
            notes: d.notes || prev.notes,
            documentUrl: json.bill_image_url || prev.documentUrl,
            items: extractedItems.length > 0 ? extractedItems : prev.items,
          }));
          setScanSummary((prev) => ({
            ...prev,
            expense: `Auto-filled from ${uploadedFileObj.name} (${extractedItems.length} item${extractedItems.length === 1 ? "" : "s"})`,
          }));
          toast.success(`Expense bill scanned! Auto-filled ${extractedItems.length} item(s). Review fields & save.`);
        } else {
          setExpenseForm((prev) => ({ ...prev, documentUrl: json.bill_image_url || prev.documentUrl }));
          toast.warning(json.warning || "Bill attached. Please review and complete the fields manually.");
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to scan bill/invoice");
    } finally {
      setScanningBillMode(null);
      if (incomeBillInputRef.current) incomeBillInputRef.current.value = "";
      if (expenseBillInputRef.current) expenseBillInputRef.current.value = "";
    }
  };

  // Submit Quick Add Customer
  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = quickCustomerForm.name.trim();
    if (!cleanName) {
      toast.error("Customer name is required");
      return;
    }
    try {
      setSavingQuickCustomer(true);
      const res = await fetch("/api/admin/sales/clients", {
        method: "POST",
        headers: {
          ...authHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: cleanName,
          company_name: quickCustomerForm.companyName.trim() || null,
          phone: quickCustomerForm.phone.trim() || null,
          email: quickCustomerForm.email.trim() || null,
          address: quickCustomerForm.address.trim() || null,
          institution_id: activeInstitutionId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add customer");

      const created = data.client;
      if (created) {
        setCustomers((prev) => [created, ...prev]);
        setIncomeForm((prev) => ({
          ...prev,
          customerId: String(created.id),
          customerName: created.name || cleanName,
          customerPhone: created.phone || prev.customerPhone,
          customerEmail: created.email || prev.customerEmail,
          customerAddress: created.address || prev.customerAddress,
        }));
        setCustomerSuggestionsOpen(false);
      }
      toast.success(`Customer "${cleanName}" added!`);
      setQuickCustomerForm({ name: "", companyName: "", phone: "", email: "", address: "" });
      setQuickAddCustomerOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to add customer");
    } finally {
      setSavingQuickCustomer(false);
    }
  };

  // Submit Income
  const handleSubmitIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDuplicateInvoiceNumber) {
      toast.error(`Invoice number "${incomeForm.invoiceNumber.trim()}" already exists. Use a unique number.`);
      return;
    }
    try {
      setSubmitting(true);
      const totalAmount = incomeCalculations.grandTotal;
      const received = incomeForm.amountReceived ? Number(incomeForm.amountReceived) : totalAmount;

      const payload = {
        type: "income",
        transactionDate: incomeForm.date,
        invoiceNumber: incomeForm.invoiceNumber.trim() || undefined,
        customerId: incomeForm.customerId && incomeForm.customerId !== "new" ? incomeForm.customerId : null,
        customerName: incomeForm.customerName,
        customerPhone: incomeForm.customerPhone,
        customerEmail: incomeForm.customerEmail,
        customerAddress: incomeForm.customerAddress,
        categoryId: incomeForm.categoryId ? Number(incomeForm.categoryId) : null,
        description: incomeForm.description,
        referenceNo: incomeForm.referenceNo,
        paymentMethod: incomeForm.paymentMethod,
        items: incomeForm.items.filter((i) => i.name.trim()),
        subtotal: incomeCalculations.subtotal,
        discountAmount: incomeCalculations.totalDiscount,
        taxAmount: incomeCalculations.totalTax,
        totalAmount,
        amountSettled: received,
        notes: incomeForm.notes,
        documentUrl: incomeForm.documentUrl,
      };

      const res = await fetch("/api/admin/finance/transactions", {
        method: "POST",
        headers: {
          ...authHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...payload,
          institutionId: activeInstitutionId || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create income entry");

      toast.success(`Income created! Invoice ${data.invoiceNumber} generated.`);
      setIncomeFiles([]);
      setScanSummary((prev) => ({ ...prev, income: undefined }));
      setCustomerSuggestionsOpen(false);
      setIncomeForm({
        date: new Date().toISOString().slice(0, 10),
        invoiceNumber: "",
        customerId: "",
        customerName: "",
        customerPhone: "",
        customerEmail: "",
        customerAddress: "",
        categoryId: "",
        referenceNo: "",
        description: "",
        paymentMethod: "cash",
        amountReceived: "",
        notes: "",
        documentUrl: "",
        items: [{ id: "1", name: "", quantity: 1, unit: "", unitPrice: 0, taxRate: 0, discount: 0, total: 0 }],
      });
      setAddIncomeOpen(false);
      fetchTransactions();
    } catch (err: any) {
      toast.error(err.message || "Failed to submit income transaction");
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Expense
  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const totalAmount = expenseCalculations.grandTotal;
      const paid = expenseForm.amountPaid ? Number(expenseForm.amountPaid) : totalAmount;

      const payload = {
        type: "expense",
        transactionDate: expenseForm.date,
        vendorId: expenseForm.vendorId && expenseForm.vendorId !== "new" ? expenseForm.vendorId : null,
        vendorName: expenseForm.vendorName,
        vendorPhone: expenseForm.vendorPhone,
        vendorEmail: expenseForm.vendorEmail,
        categoryId: expenseForm.categoryId ? Number(expenseForm.categoryId) : null,
        description: expenseForm.description,
        referenceNo: expenseForm.referenceNo,
        supplierInvoiceNo: expenseForm.supplierInvoiceNo,
        paymentMethod: expenseForm.paymentMethod,
        items: expenseForm.items.filter((i) => i.name.trim()),
        subtotal: expenseCalculations.subtotal,
        discountAmount: expenseCalculations.totalDiscount,
        taxAmount: expenseCalculations.totalTax,
        totalAmount,
        amountSettled: paid,
        updateInventory: expenseForm.updateInventory,
        notes: expenseForm.notes,
        documentUrl: expenseForm.documentUrl,
      };

      const res = await fetch("/api/admin/finance/transactions", {
        method: "POST",
        headers: {
          ...authHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...payload,
          institutionId: activeInstitutionId || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to record expense");

      toast.success("Expense recorded successfully.");
      setExpenseFiles([]);
      setScanSummary((prev) => ({ ...prev, expense: undefined }));
      setVendorSuggestionsOpen(false);
      setAddExpenseOpen(false);
      fetchTransactions();
    } catch (err: any) {
      toast.error(err.message || "Failed to submit expense transaction");
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Partial Payment
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTxn) return;
    try {
      setSubmitting(true);
      const res = await fetch(`/api/admin/finance/transactions/${selectedTxn.transaction_id}`, {
        method: "POST",
        headers: {
          ...authHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(paymentForm),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to record payment");

      toast.success("Payment recorded successfully.");
      setRecordPaymentOpen(false);
      fetchTransactions();
    } catch (err: any) {
      toast.error(err.message || "Failed to record payment");
    } finally {
      setSubmitting(false);
    }
  };

  // Cancel Transaction
  const handleCancelTransaction = async (txn: Transaction) => {
    if (!confirm(`Are you sure you want to cancel transaction ${txn.transaction_id}? This preserves audit history while updating status to cancelled.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/finance/transactions/${txn.transaction_id}`, {
        method: "DELETE",
        headers: authHeader,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to cancel transaction");
      toast.success("Transaction cancelled successfully.");
      fetchTransactions();
    } catch (err: any) {
      toast.error(err.message || "Failed to cancel transaction");
    }
  };

  // Export CSV (only enabled when approved by Platform Admin)
  const handleExportCSV = () => {
    if (!allowFinanceExport) {
      toast.error("CSV export requires Platform Admin approval for this business.");
      return;
    }
    if (!transactions.length) {
      toast.error("No transactions to export");
      return;
    }
    const headers = ["Transaction ID", "Type", "Date", "Party Name", "Phone", "Invoice / Bill #", "Total Amount", "Settled Amount", "Pending Balance", "Payment Status", "Payment Method", "Status"];
    const rows = transactions.map((t) => [
      t.transaction_id,
      t.transaction_type.toUpperCase(),
      t.transaction_date,
      `"${t.party_name.replace(/"/g, '""')}"`,
      t.party_phone || "",
      t.bill_number || "",
      t.total_amount,
      t.amount_settled,
      t.balance_pending,
      t.payment_status,
      t.payment_method,
      t.transaction_status,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Transactions_${format(new Date(), "yyyyMMdd_HHmmss")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <WalletCards className="size-4 text-primary" />
            {isPersonalTxnScope ? "Personal Finance" : isPlatformAdmin && !activeInstitutionId ? "Platform Finance" : "Institution Finance"}
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Transactions</h1>
          <p className="text-sm text-muted-foreground">
            Manage both income and expenses with automatic invoice generation and balance tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowFinanceExport && (
            <Button variant="outline" size="sm" onClick={handleExportCSV}>
              <FileSpreadsheet className="size-4 mr-2 text-emerald-600" />
              Export CSV
            </Button>
          )}
          <Button
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-sm"
            onClick={() => {
              setIncomeForm((prev) => ({
                ...prev,
                invoiceNumber: prev.invoiceNumber.trim()
                  ? prev.invoiceNumber
                  : nextInvoiceNumber || buildSuggestedInvoiceNumber(prev.date),
              }));
              setAddIncomeOpen(true);
            }}
          >
            <Plus className="size-4 mr-1.5" />
            Add Income
          </Button>
          <Button
            size="sm"
            className="bg-rose-600 hover:bg-rose-700 text-white font-medium shadow-sm"
            onClick={() => setAddExpenseOpen(true)}
          >
            <Plus className="size-4 mr-1.5" />
            Add Expense
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Income */}
        <Card className="border-l-4 border-l-emerald-500 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Total Income</p>
                <h3 className="mt-1 text-2xl font-bold text-emerald-600">{formatCurrency(summary.totalIncome)}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">{summary.incomeCount} total entries</p>
              </div>
              <div className="rounded-full bg-emerald-50 p-2.5 text-emerald-600 dark:bg-emerald-950/40">
                <ArrowUpRight className="size-5" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Total Expenses */}
        <Card className="border-l-4 border-l-rose-500 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Total Expenses</p>
                <h3 className="mt-1 text-2xl font-bold text-rose-600">{formatCurrency(summary.totalExpenses)}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">{summary.expenseCount} total entries</p>
              </div>
              <div className="rounded-full bg-rose-50 p-2.5 text-rose-600 dark:bg-rose-950/40">
                <ArrowDownRight className="size-5" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Net Balance */}
        <Card className={`border-l-4 shadow-sm ${summary.netBalance >= 0 ? "border-l-blue-500" : "border-l-amber-500"}`}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Net Balance</p>
                <h3 className={`mt-1 text-2xl font-bold ${summary.netBalance >= 0 ? "text-blue-600" : "text-amber-600"}`}>
                  {formatCurrency(summary.netBalance)}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {summary.netBalance >= 0 ? "Profitable / Surplus" : "Deficit / High Spend"}
                </p>
              </div>
              <div className="rounded-full bg-blue-50 p-2.5 text-blue-600 dark:bg-blue-950/40">
                <IndianRupee className="size-5" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Paid vs Pending */}
        <Card className="border-l-4 border-l-purple-500 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Settled vs Pending</p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-lg font-bold text-slate-800 dark:text-slate-100">{formatCurrency(summary.paidAmount)}</span>
                </div>
                <p className="text-xs text-amber-600 font-medium mt-0.5">
                  Due/Pending: {formatCurrency(summary.pendingAmount)}
                </p>
              </div>
              <div className="rounded-full bg-purple-50 p-2.5 text-purple-600 dark:bg-purple-950/40">
                <Clock className="size-5" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="shadow-sm">
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Type Tabs */}
            <div className="flex items-center rounded-lg border bg-muted/40 p-1 w-fit">
              <button
                type="button"
                onClick={() => { setTypeFilter("all"); setCurrentPage(1); }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                  typeFilter === "all" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                All Transactions ({summary.totalTransactions})
              </button>
              <button
                type="button"
                onClick={() => { setTypeFilter("income"); setCurrentPage(1); }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                  typeFilter === "income" ? "bg-emerald-600 text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Income ({summary.incomeCount})
              </button>
              <button
                type="button"
                onClick={() => { setTypeFilter("expense"); setCurrentPage(1); }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                  typeFilter === "expense" ? "bg-rose-600 text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Expenses ({summary.expenseCount})
              </button>
            </div>

            {/* Search Input */}
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                placeholder="Search party, invoice #, ref no..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-sm"
              />
            </div>
          </div>

          {/* Secondary Filters */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4 pt-1">
            {/* Payment Status */}
            <div>
              <Label className="text-xs text-muted-foreground">Payment Status</Label>
              <Select value={paymentStatusFilter} onValueChange={(val) => { setPaymentStatusFilter(val); setCurrentPage(1); }}>
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="partially_paid">Partially Paid</SelectItem>
                  <SelectItem value="unpaid">Unpaid / Due</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Payment Method */}
            <div>
              <Label className="text-xs text-muted-foreground">Payment Method</Label>
              <Select value={paymentMethodFilter} onValueChange={(val) => { setPaymentMethodFilter(val); setCurrentPage(1); }}>
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="All Methods" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Methods</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="upi">UPI / QR</SelectItem>
                  <SelectItem value="net_banking">Net Banking / Transfer</SelectItem>
                  <SelectItem value="card">Debit / Credit Card</SelectItem>
                  <SelectItem value="cheque">Cheque</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* From Date */}
            <div>
              <Label className="text-xs text-muted-foreground">From Date</Label>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => { setFromDate(e.target.value); setCurrentPage(1); }}
                className="h-8 text-xs mt-1"
              />
            </div>

            {/* To Date */}
            <div>
              <Label className="text-xs text-muted-foreground">To Date</Label>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => { setToDate(e.target.value); setCurrentPage(1); }}
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Transactions Table */}
      <div className="rounded-lg border bg-card shadow-sm overflow-hidden">
        {/* Mobile Responsive Card View */}
        <div className="md:hidden divide-y divide-border">
          {loading ? (
            <div className="py-12 text-center text-muted-foreground text-sm">
              <Loader2 className="size-6 animate-spin mx-auto text-primary mb-2" />
              Loading transactions...
            </div>
          ) : transactions.length === 0 ? (
            <div className="py-12 px-4 text-center text-muted-foreground text-sm">
              <WalletCards className="size-8 mx-auto text-muted-foreground/40 mb-2" />
              No transactions found. Use <strong>+ Add Income</strong> or <strong>+ Add Expense</strong> above to record transactions.
            </div>
          ) : (
            transactions.map((txn) => {
              const isIncome = txn.transaction_type === "income";
              return (
                <div
                  key={txn.transaction_id}
                  className={`p-3.5 space-y-2.5 transition-colors ${
                    isIncome
                      ? "bg-emerald-50/75 hover:bg-emerald-100/75 dark:bg-emerald-950/25 dark:hover:bg-emerald-950/40"
                      : "bg-rose-50/75 hover:bg-rose-100/75 dark:bg-rose-950/25 dark:hover:bg-rose-950/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-primary truncate">
                        {txn.transaction_id}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {txn.transaction_date ? format(new Date(txn.transaction_date), "dd MMM yyyy") : "-"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge
                        variant="secondary"
                        className={
                          txn.payment_status === "paid"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                            : txn.payment_status === "partially_paid"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                            : txn.payment_status === "cancelled"
                            ? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            : "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"
                        }
                      >
                        {txn.payment_status === "paid" && <CheckCircle2 className="size-3 mr-1" />}
                        {(txn.payment_status || "unpaid").replace(/_/g, " ").toUpperCase()}
                      </Badge>
                    </div>
                  </div>

                  <div>
                    <div className="font-semibold text-sm text-foreground">{txn.party_name}</div>
                    {txn.party_phone && (
                      <div className="text-xs text-muted-foreground">{txn.party_phone}</div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Total</span>
                      <span className="font-bold text-foreground">{formatCurrency(txn.total_amount)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Settled</span>
                      <span className="font-semibold text-emerald-600">{formatCurrency(txn.amount_settled)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Balance Due</span>
                      {Number(txn.balance_pending) > 0 ? (
                        <span className="font-bold text-rose-600">{formatCurrency(txn.balance_pending)}</span>
                      ) : (
                        <span className="text-muted-foreground">₹0</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs px-2.5 bg-background/80"
                      onClick={() => { setSelectedTxn(txn); setDetailsOpen(true); }}
                    >
                      <FileText className="size-3.5 mr-1" /> View Details
                    </Button>
                    {isIncome && txn.bill_number && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs px-2.5 bg-background/80"
                        onClick={() => { setSelectedTxn(txn); setBillModalOpen(true); }}
                      >
                        <Printer className="size-3.5 mr-1 text-primary" /> Invoice
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop & Tablet Responsive Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
                <th className="px-3 py-3 whitespace-nowrap">Txn ID</th>
                <th className="px-3 py-3 whitespace-nowrap">Date</th>
                <th className="px-3 py-3">Customer / Vendor</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">Total Amount</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">Settled</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">Balance Due</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">Payment Status</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted-foreground">
                    <Loader2 className="size-6 animate-spin mx-auto text-primary mb-2" />
                    Loading transactions...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted-foreground">
                    <WalletCards className="size-8 mx-auto text-muted-foreground/40 mb-2" />
                    No transactions found. Use <strong>+ Add Income</strong> or <strong>+ Add Expense</strong> above to record transactions.
                  </td>
                </tr>
              ) : (
                transactions.map((txn) => {
                  const isIncome = txn.transaction_type === "income";
                  return (
                    <tr
                      key={txn.transaction_id}
                      className={`transition-colors ${
                        isIncome
                          ? "bg-emerald-50/75 hover:bg-emerald-100/80 dark:bg-emerald-950/25 dark:hover:bg-emerald-950/40"
                          : "bg-rose-50/75 hover:bg-rose-100/80 dark:bg-rose-950/25 dark:hover:bg-rose-950/40"
                      }`}
                    >
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-primary whitespace-nowrap">
                        {txn.transaction_id}
                      </td>
                      <td className="px-3 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {txn.transaction_date ? format(new Date(txn.transaction_date), "dd MMM yyyy") : "-"}
                      </td>
                      <td className="px-3 py-3 min-w-[160px]">
                        <div className="font-medium text-foreground">{txn.party_name}</div>
                        {txn.party_phone && (
                          <div className="text-xs text-muted-foreground">{txn.party_phone}</div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-foreground whitespace-nowrap">
                        {formatCurrency(txn.total_amount)}
                      </td>
                      <td className="px-3 py-3 text-right text-emerald-600 font-medium whitespace-nowrap">
                        {formatCurrency(txn.amount_settled)}
                      </td>
                      <td className="px-3 py-3 text-right font-medium whitespace-nowrap">
                        {Number(txn.balance_pending) > 0 ? (
                          <span className="text-rose-600 font-bold">{formatCurrency(txn.balance_pending)}</span>
                        ) : (
                          <span className="text-muted-foreground">₹0</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <Badge
                          variant="secondary"
                          className={
                            txn.payment_status === "paid"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                              : txn.payment_status === "partially_paid"
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                              : txn.payment_status === "cancelled"
                              ? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              : "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"
                          }
                        >
                          {txn.payment_status === "paid" && <CheckCircle2 className="size-3 mr-1" />}
                          {(txn.payment_status || "unpaid").replace(/_/g, " ").toUpperCase()}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="size-8">
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => { setSelectedTxn(txn); setDetailsOpen(true); }}>
                              <FileText className="size-4 mr-2" />
                              View Details
                            </DropdownMenuItem>

                            {/* View / Print Bill */}
                            {isIncome && txn.bill_number && (
                              <DropdownMenuItem onClick={() => { setSelectedTxn(txn); setBillModalOpen(true); }}>
                                <Printer className="size-4 mr-2 text-primary" />
                                View / Print Invoice
                              </DropdownMenuItem>
                            )}

                            {/* Record Partial Payment */}
                            {!txn.transaction_id.startsWith("TXN-ORD-") &&
                              !txn.transaction_id.startsWith("TXN-BKG-") &&
                              txn.payment_status !== "paid" &&
                              txn.payment_status !== "cancelled" && (
                              <DropdownMenuItem
                                onClick={() => {
                                  setSelectedTxn(txn);
                                  setPaymentForm({
                                    amount: String(txn.balance_pending || ""),
                                    paymentDate: new Date().toISOString().slice(0, 10),
                                    paymentMethod: txn.payment_method || "cash",
                                    referenceNo: "",
                                    notes: "",
                                  });
                                  setRecordPaymentOpen(true);
                                }}
                              >
                                <CreditCard className="size-4 mr-2 text-emerald-600" />
                                Record Payment
                              </DropdownMenuItem>
                            )}

                            {/* Supplier invoice doc */}
                            {txn.document_url && (
                              <DropdownMenuItem onClick={() => window.open(txn.document_url, "_blank")}>
                                <Download className="size-4 mr-2" />
                                View Supplier Bill
                              </DropdownMenuItem>
                            )}

                            {!txn.transaction_id.startsWith("TXN-ORD-") &&
                              !txn.transaction_id.startsWith("TXN-BKG-") &&
                              txn.transaction_status !== "cancelled" && (
                              <DropdownMenuItem
                                onClick={() => handleCancelTransaction(txn)}
                                className="text-destructive focus:text-destructive"
                              >
                                <Trash2 className="size-4 mr-2" />
                                Cancel Transaction
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination footer */}
        <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
          <div>
            Showing page {currentPage} of {totalPages}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1 || loading}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-7 text-xs"
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages || loading}
              onClick={() => setCurrentPage((p) => p + 1)}
              className="h-7 text-xs"
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {/* ======================= ADD INCOME DIALOG ======================= */}
      <Dialog
        open={addIncomeOpen}
        onOpenChange={(open) => {
          setAddIncomeOpen(open);
          if (!open) setCustomerSuggestionsOpen(false);
        }}
      >
        <DialogContent className="w-[calc(100vw-1rem)] max-w-4xl sm:max-w-4xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-emerald-700">
                  <ArrowUpRight className="size-5" />
                  Add Income Transaction &amp; Generate Bill
                </DialogTitle>
                <DialogDescription className="mt-1">
                  Record an income entry or upload a bill/invoice image to auto-fill all fields below.
                </DialogDescription>
              </div>
              <div className="shrink-0">
                <input
                  ref={incomeBillInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void handleScanBillFile(file, "income");
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={scanningBillMode === "income"}
                  onClick={() => incomeBillInputRef.current?.click()}
                  className="gap-1.5 border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 text-xs font-semibold cursor-pointer"
                >
                  {scanningBillMode === "income" ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Scanning Bill...
                    </>
                  ) : (
                    <>
                      <ScanLine className="size-3.5" />
                      Upload bill/invoice
                    </>
                  )}
                </Button>
              </div>
            </div>
            {(incomeForm.documentUrl || scanSummary.income) && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="size-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate font-medium text-emerald-800 dark:text-emerald-300">
                    {scanSummary.income || incomeFiles[0]?.name || "Bill / Invoice attached"}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {incomeForm.documentUrl && (
                    <a
                      href={incomeForm.documentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline font-semibold"
                    >
                      View Bill
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIncomeFiles([]);
                      setScanSummary((prev) => ({ ...prev, income: undefined }));
                      setIncomeForm((prev) => ({ ...prev, documentUrl: "" }));
                    }}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                    title="Remove uploaded bill"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              </div>
            )}
          </DialogHeader>

          <form onSubmit={handleSubmitIncome} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-semibold">Transaction Date *</Label>
                <Input
                  type="date"
                  required
                  value={incomeForm.date}
                  onChange={(e) => setIncomeForm({ ...incomeForm, date: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1">
                  <Label className="text-xs font-semibold">Invoice Number *</Label>
                  <button
                    type="button"
                    onClick={() =>
                      setIncomeForm((prev) => ({
                        ...prev,
                        invoiceNumber: nextInvoiceNumber || buildSuggestedInvoiceNumber(prev.date),
                      }))
                    }
                    className="text-[10px] font-semibold text-primary hover:underline cursor-pointer"
                    title="Reset to auto-generated unique invoice number"
                  >
                    Auto-generate
                  </button>
                </div>
                <Input
                  required
                  placeholder="e.g. INV-20261212-0001"
                  value={incomeForm.invoiceNumber}
                  onChange={(e) => setIncomeForm({ ...incomeForm, invoiceNumber: e.target.value })}
                  className={`mt-1 h-9 text-sm font-mono ${isDuplicateInvoiceNumber ? "border-destructive focus-visible:ring-destructive" : ""}`}
                />
                {isDuplicateInvoiceNumber && (
                  <p className="mt-1 text-[11px] font-medium text-destructive">
                    Invoice number already exists. Duplicates are not allowed.
                  </p>
                )}
              </div>

              <div ref={customerInputContainerRef} className="relative">
                <div className="flex items-center justify-between gap-1">
                  <Label className="text-xs font-semibold">Customer / Payer Name *</Label>
                  {!isPersonalTxnScope && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCustomerForm({
                          name: incomeForm.customerName.trim(),
                          companyName: "",
                          phone: incomeForm.customerPhone.trim(),
                          email: incomeForm.customerEmail.trim(),
                          address: incomeForm.customerAddress.trim(),
                        });
                        setQuickAddCustomerOpen(true);
                      }}
                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                      title="Add new customer to clients list"
                    >
                      <Plus className="size-3" />
                      Add Customer
                    </button>
                  )}
                </div>
                <div className="relative mt-1 flex items-center">
                  <Input
                    required
                    autoComplete="off"
                    placeholder="Type client name or enter manually..."
                    value={incomeForm.customerName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setIncomeForm((prev) => ({
                        ...prev,
                        customerId: "",
                        customerName: val,
                      }));
                      setCustomerSuggestionsOpen(Boolean(val.trim()));
                    }}
                    onFocus={() => {
                      if (incomeForm.customerName.trim()) {
                        setCustomerSuggestionsOpen(true);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setCustomerSuggestionsOpen(false);
                      }
                    }}
                    className="h-9 text-sm pr-8"
                  />
                  {incomeForm.customerName && (
                    <button
                      type="button"
                      onClick={() => {
                        setIncomeForm((prev) => ({
                          ...prev,
                          customerId: "",
                          customerName: "",
                          customerPhone: "",
                          customerEmail: "",
                          customerAddress: "",
                        }));
                        setCustomerSuggestionsOpen(false);
                      }}
                      className="absolute right-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Clear customer"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                {customerSuggestionsOpen && incomeForm.customerName.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg text-popover-foreground">
                    {filteredCustomerSuggestions.length > 0 ? (
                      <div className="space-y-0.5">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Saved Clients ({filteredCustomerSuggestions.length})
                        </div>
                        {filteredCustomerSuggestions.map((c) => {
                          const displayName = c.name || c.company_name || c.contact_person || "Client";
                          const subParts = [
                            c.company_name && c.company_name !== displayName ? c.company_name : null,
                            c.phone || null,
                            c.email || null,
                          ].filter(Boolean);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setIncomeForm((prev) => ({
                                  ...prev,
                                  customerId: String(c.id),
                                  customerName: displayName,
                                  customerPhone: c.phone || "",
                                  customerEmail: c.email || "",
                                  customerAddress: c.address || "",
                                }));
                                setCustomerSuggestionsOpen(false);
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground cursor-pointer transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Building2 className="size-3.5 text-indigo-500 shrink-0" />
                                <div className="min-w-0 truncate">
                                  <p className="font-medium text-foreground truncate">{displayName}</p>
                                  {subParts.length > 0 && (
                                    <p className="text-[11px] text-muted-foreground truncate">
                                      {subParts.join(" • ")}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400 shrink-0">
                                Client
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="px-2.5 py-2 text-xs text-muted-foreground">
                        No saved client matches &quot;{incomeForm.customerName.trim()}&quot;. Continue typing to add manually.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-semibold">Customer Phone (Optional)</Label>
                <Input
                  placeholder="+91 9876543210"
                  value={incomeForm.customerPhone}
                  onChange={(e) => setIncomeForm({ ...incomeForm, customerPhone: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Customer Email (Optional)</Label>
                <Input
                  type="email"
                  placeholder="customer@example.com"
                  value={incomeForm.customerEmail}
                  onChange={(e) => setIncomeForm({ ...incomeForm, customerEmail: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Income Category (Optional)</Label>
                <Select
                  value={incomeForm.categoryId}
                  onValueChange={(val) => setIncomeForm({ ...incomeForm, categoryId: val })}
                >
                  <SelectTrigger className="mt-1 h-9 text-sm">
                    <SelectValue placeholder="Category..." />
                  </SelectTrigger>
                  <SelectContent>
                    {incomeCategories.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Products / Services Line Items */}
            <div className="border rounded-lg p-3 bg-muted/20 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Products / Services / Line Items
                </span>
              </div>

              <div className="hidden sm:grid sm:grid-cols-[minmax(0,2.2fr)_68px_88px_92px_78px_90px_32px] gap-2 px-0.5 text-[11px] font-semibold text-muted-foreground">
                <span>Item / Service *</span>
                <span className="text-right">Qty</span>
                <span>Unit</span>
                <span className="text-right">Price</span>
                <span className="text-right">Tax %</span>
                <span className="text-right pr-1">Total</span>
                <span />
              </div>

              <div className="space-y-2.5 sm:space-y-2">
                {incomeForm.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-md border bg-background/80 p-2.5 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,2.2fr)_68px_88px_92px_78px_90px_32px] gap-2 items-center text-xs">
                      <div className="col-span-2 sm:col-span-1">
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Item / Service Name *
                        </span>
                        <Input
                          placeholder="Item / Service Name *"
                          required
                          value={item.name}
                          onChange={(e) => updateIncomeItem(idx, "name", e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div>
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Qty
                        </span>
                        <Input
                          type="number"
                          min="1"
                          placeholder="Qty"
                          value={item.quantity}
                          onChange={(e) => updateIncomeItem(idx, "quantity", Number(e.target.value))}
                          className="h-8 text-xs text-left sm:text-right"
                        />
                      </div>
                      <div>
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Unit
                        </span>
                        <Input
                          placeholder="Unit (pcs)"
                          value={item.unit || ""}
                          onChange={(e) => updateIncomeItem(idx, "unit", e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div>
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Price
                        </span>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Price"
                          value={item.unitPrice || ""}
                          onChange={(e) => updateIncomeItem(idx, "unitPrice", Number(e.target.value))}
                          className="h-8 text-xs text-left sm:text-right"
                        />
                      </div>
                      <div>
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Tax %
                        </span>
                        <Input
                          type="number"
                          min="0"
                          placeholder="Tax %"
                          value={item.taxRate || ""}
                          onChange={(e) => updateIncomeItem(idx, "taxRate", Number(e.target.value))}
                          className="h-8 text-xs text-left sm:text-right"
                        />
                      </div>
                      <div className="col-span-2 flex items-center justify-between pt-1.5 border-t sm:border-0 sm:pt-0 sm:contents">
                        <div className="font-mono font-bold sm:text-right sm:pr-1 flex items-center gap-1.5 sm:block">
                          <span className="sm:hidden text-[11px] font-sans font-medium text-muted-foreground">Total:</span>
                          <span>{formatCurrency(item.total)}</span>
                        </div>
                        <div className="text-center flex justify-end sm:justify-center">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7 text-muted-foreground hover:text-destructive"
                            onClick={() => removeIncomeItem(idx)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-1">
                <Button type="button" variant="outline" size="sm" onClick={addIncomeItem} className="h-8 text-xs w-full sm:w-auto">
                  <Plus className="size-3.5 mr-1" /> Add Line Item
                </Button>
              </div>

              {/* Totals Summary */}
              <div className="border-t pt-2 flex flex-col items-end gap-1 text-xs">
                <div className="flex justify-between w-60">
                  <span className="text-muted-foreground">Subtotal:</span>
                  <span className="font-mono">{formatCurrency(incomeCalculations.subtotal)}</span>
                </div>
                {incomeCalculations.totalTax > 0 && (
                  <div className="flex justify-between w-60">
                    <span className="text-muted-foreground">Tax:</span>
                    <span className="font-mono">{formatCurrency(incomeCalculations.totalTax)}</span>
                  </div>
                )}
                <div className="flex justify-between w-60 font-bold text-sm text-foreground border-t pt-1">
                  <span>Grand Total:</span>
                  <span className="text-emerald-700 font-mono">
                    {formatCurrency(incomeCalculations.grandTotal)}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-semibold">Payment Method *</Label>
                <Select
                  value={incomeForm.paymentMethod}
                  onValueChange={(val) => setIncomeForm({ ...incomeForm, paymentMethod: val })}
                >
                  <SelectTrigger className="mt-1 h-9 text-sm">
                    <SelectValue placeholder="Payment method..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="upi">UPI / QR Code</SelectItem>
                    <SelectItem value="net_banking">Net Banking / NEFT</SelectItem>
                    <SelectItem value="card">Card</SelectItem>
                    <SelectItem value="cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Amount Received</Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder={`Default: ₹${incomeCalculations.grandTotal}`}
                  value={incomeForm.amountReceived}
                  onChange={(e) => setIncomeForm({ ...incomeForm, amountReceived: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold">Reference / Txn No.</Label>
                <Input
                  placeholder="e.g. UPI Ref / Cheque No."
                  value={incomeForm.referenceNo}
                  onChange={(e) => setIncomeForm({ ...incomeForm, referenceNo: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold">Notes / Remarks</Label>
              <Textarea
                placeholder="Additional notes for receipt and customer reference..."
                value={incomeForm.notes}
                onChange={(e) => setIncomeForm({ ...incomeForm, notes: e.target.value })}
                className="mt-1 text-xs"
                rows={2}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddIncomeOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || isDuplicateInvoiceNumber} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {submitting ? <Loader2 className="size-4 animate-spin mr-2" /> : <Printer className="size-4 mr-2" />}
                Save & Auto-Generate Invoice
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================= ADD EXPENSE DIALOG ======================= */}
      <Dialog
        open={addExpenseOpen}
        onOpenChange={(open) => {
          setAddExpenseOpen(open);
          if (!open) setVendorSuggestionsOpen(false);
        }}
      >
        <DialogContent className="w-[calc(100vw-1rem)] max-w-4xl sm:max-w-4xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-rose-700">
                  <ArrowDownRight className="size-5" />
                  Add Expense Transaction
                </DialogTitle>
                <DialogDescription className="mt-1">
                  Record an operational expense or upload a supplier bill/invoice to auto-fill all fields below.
                </DialogDescription>
              </div>
              <div className="shrink-0">
                <input
                  ref={expenseBillInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void handleScanBillFile(file, "expense");
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={scanningBillMode === "expense"}
                  onClick={() => expenseBillInputRef.current?.click()}
                  className="gap-1.5 border-rose-300 bg-rose-50/70 text-rose-800 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                >
                  {scanningBillMode === "expense" ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Scanning Bill...
                    </>
                  ) : (
                    <>
                      <ScanLine className="size-3.5" />
                      Upload bill/invoice
                    </>
                  )}
                </Button>
              </div>
            </div>
            {(expenseForm.documentUrl || scanSummary.expense) && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/50 dark:bg-rose-950/20 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="size-3.5 text-rose-600 shrink-0" />
                  <span className="truncate font-medium text-rose-800 dark:text-rose-300">
                    {scanSummary.expense || expenseFiles[0]?.name || "Supplier Bill / Invoice attached"}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {expenseForm.documentUrl && (
                    <a
                      href={expenseForm.documentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline font-semibold"
                    >
                      View Bill
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setExpenseFiles([]);
                      setScanSummary((prev) => ({ ...prev, expense: undefined }));
                      setExpenseForm((prev) => ({ ...prev, documentUrl: "" }));
                    }}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                    title="Remove uploaded bill"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              </div>
            )}
          </DialogHeader>

          <form onSubmit={handleSubmitExpense} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold">Transaction Date *</Label>
                <Input
                  type="date"
                  required
                  value={expenseForm.date}
                  onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>

              <div ref={vendorInputContainerRef} className="relative">
                <Label className="text-xs font-semibold">Vendor / Supplier Name *</Label>
                <div className="relative mt-1 flex items-center">
                  <Input
                    required
                    autoComplete="off"
                    placeholder="Type vendor name or enter manually..."
                    value={expenseForm.vendorName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setExpenseForm((prev) => ({
                        ...prev,
                        vendorId: "",
                        vendorName: val,
                      }));
                      setVendorSuggestionsOpen(Boolean(val.trim()));
                    }}
                    onFocus={() => {
                      if (expenseForm.vendorName.trim()) {
                        setVendorSuggestionsOpen(true);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setVendorSuggestionsOpen(false);
                      }
                    }}
                    className="h-9 text-sm pr-8"
                  />
                  {expenseForm.vendorName && (
                    <button
                      type="button"
                      onClick={() => {
                        setExpenseForm((prev) => ({
                          ...prev,
                          vendorId: "",
                          vendorName: "",
                          vendorPhone: "",
                          vendorEmail: "",
                        }));
                        setVendorSuggestionsOpen(false);
                      }}
                      className="absolute right-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Clear vendor"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                {vendorSuggestionsOpen && expenseForm.vendorName.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg text-popover-foreground">
                    {filteredVendorSuggestions.length > 0 ? (
                      <div className="space-y-0.5">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Saved Vendors ({filteredVendorSuggestions.length})
                        </div>
                        {filteredVendorSuggestions.map((v) => {
                          const displayName = v.name || v.company_name || v.contact_person || "Vendor";
                          const subParts = [
                            v.company_name && v.company_name !== displayName ? v.company_name : null,
                            v.phone || null,
                            v.email || null,
                          ].filter(Boolean);
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setExpenseForm((prev) => ({
                                  ...prev,
                                  vendorId: String(v.id),
                                  vendorName: displayName,
                                  vendorPhone: v.phone || "",
                                  vendorEmail: v.email || "",
                                }));
                                setVendorSuggestionsOpen(false);
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground cursor-pointer transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Building2 className="size-3.5 text-rose-500 shrink-0" />
                                <div className="min-w-0 truncate">
                                  <p className="font-medium text-foreground truncate">{displayName}</p>
                                  {subParts.length > 0 && (
                                    <p className="text-[11px] text-muted-foreground truncate">
                                      {subParts.join(" • ")}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400 shrink-0">
                                Vendor
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="px-2.5 py-2 text-xs text-muted-foreground">
                        No saved vendor matches &quot;{expenseForm.vendorName.trim()}&quot;. Continue typing to add manually.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-semibold">Vendor Phone</Label>
                <Input
                  placeholder="+91 9876543210"
                  value={expenseForm.vendorPhone}
                  onChange={(e) => setExpenseForm({ ...expenseForm, vendorPhone: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Supplier Invoice No.</Label>
                <Input
                  placeholder="e.g. BILL-9821"
                  value={expenseForm.supplierInvoiceNo}
                  onChange={(e) => setExpenseForm({ ...expenseForm, supplierInvoiceNo: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Expense Category</Label>
                <Select
                  value={expenseForm.categoryId}
                  onValueChange={(val) => setExpenseForm({ ...expenseForm, categoryId: val })}
                >
                  <SelectTrigger className="mt-1 h-9 text-sm">
                    <SelectValue placeholder="Category..." />
                  </SelectTrigger>
                  <SelectContent>
                    {expenseCategories.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Purchased Items Table */}
            <div className="border rounded-lg p-3 bg-muted/20 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Purchased Products / Expenses Line Items
                </span>
              </div>

              <div className="hidden sm:grid sm:grid-cols-[minmax(0,2.2fr)_68px_88px_92px_78px_90px_32px] gap-2 px-0.5 text-[11px] font-semibold text-muted-foreground">
                <span>Item / Product *</span>
                <span className="text-right">Qty</span>
                <span>Unit</span>
                <span className="text-right">Price</span>
                <span className="text-right">Tax %</span>
                <span className="text-right pr-1">Total</span>
                <span />
              </div>

              <div className="space-y-2.5 sm:space-y-2">
                {expenseForm.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-md border bg-background/80 p-2.5 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,2.2fr)_68px_88px_92px_78px_90px_32px] gap-2 items-center text-xs">
                      <div className="col-span-2 sm:col-span-1">
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Item / Product Name *
                        </span>
                        <Input
                          placeholder="Item / Product Name *"
                          required
                          value={item.name}
                          onChange={(e) => updateExpenseItem(idx, "name", e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div>
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Qty
                        </span>
                        <Input
                          type="number"
                          min="1"
                          placeholder="Qty"
                          value={item.quantity}
                          onChange={(e) => updateExpenseItem(idx, "quantity", Number(e.target.value))}
                          className="h-8 text-xs text-left sm:text-right"
                        />
                      </div>
                      <div>
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Unit
                        </span>
                        <Input
                          placeholder="Unit (pcs)"
                          value={item.unit || ""}
                          onChange={(e) => updateExpenseItem(idx, "unit", e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div>
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Price
                        </span>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Price"
                          value={item.unitPrice || ""}
                          onChange={(e) => updateExpenseItem(idx, "unitPrice", Number(e.target.value))}
                          className="h-8 text-xs text-left sm:text-right"
                        />
                      </div>
                      <div>
                        <span className="sm:hidden block text-[10px] font-medium text-muted-foreground mb-1">
                          Tax %
                        </span>
                        <Input
                          type="number"
                          min="0"
                          placeholder="Tax %"
                          value={item.taxRate || ""}
                          onChange={(e) => updateExpenseItem(idx, "taxRate", Number(e.target.value))}
                          className="h-8 text-xs text-left sm:text-right"
                        />
                      </div>
                      <div className="col-span-2 flex items-center justify-between pt-1.5 border-t sm:border-0 sm:pt-0 sm:contents">
                        <div className="font-mono font-bold sm:text-right sm:pr-1 flex items-center gap-1.5 sm:block">
                          <span className="sm:hidden text-[11px] font-sans font-medium text-muted-foreground">Total:</span>
                          <span>{formatCurrency(item.total)}</span>
                        </div>
                        <div className="text-center flex justify-end sm:justify-center">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7 text-muted-foreground hover:text-destructive"
                            onClick={() => removeExpenseItem(idx)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-1">
                <Button type="button" variant="outline" size="sm" onClick={addExpenseItem} className="h-8 text-xs w-full sm:w-auto">
                  <Plus className="size-3.5 mr-1" /> Add Line Item
                </Button>
              </div>

              {/* Totals Summary */}
              <div className="border-t pt-2 flex flex-col items-end gap-1 text-xs">
                <div className="flex justify-between w-60">
                  <span className="text-muted-foreground">Subtotal:</span>
                  <span className="font-mono">{formatCurrency(expenseCalculations.subtotal)}</span>
                </div>
                {expenseCalculations.totalTax > 0 && (
                  <div className="flex justify-between w-60">
                    <span className="text-muted-foreground">Tax:</span>
                    <span className="font-mono">{formatCurrency(expenseCalculations.totalTax)}</span>
                  </div>
                )}
                <div className="flex justify-between w-60 font-bold text-sm text-foreground border-t pt-1">
                  <span>Grand Total:</span>
                  <span className="text-rose-700 font-mono">
                    {formatCurrency(expenseCalculations.grandTotal)}
                  </span>
                </div>
              </div>
            </div>

            {/* Inventory Update Toggle */}
            <div className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                id="updateInventory"
                checked={expenseForm.updateInventory}
                onChange={(e) => setExpenseForm({ ...expenseForm, updateInventory: e.target.checked })}
                className="size-4 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <label htmlFor="updateInventory" className="cursor-pointer font-medium text-foreground">
                Update inventory stock automatically for matching items
              </label>
            </div>

            {/* Payment Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold">Payment Method *</Label>
                <Select
                  value={expenseForm.paymentMethod}
                  onValueChange={(val) => setExpenseForm({ ...expenseForm, paymentMethod: val })}
                >
                  <SelectTrigger className="mt-1 h-9 text-sm">
                    <SelectValue placeholder="Payment method..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="upi">UPI / QR Code</SelectItem>
                    <SelectItem value="net_banking">Net Banking / NEFT</SelectItem>
                    <SelectItem value="card">Card</SelectItem>
                    <SelectItem value="cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Amount Paid</Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder={`Default: ₹${expenseCalculations.grandTotal}`}
                  value={expenseForm.amountPaid}
                  onChange={(e) => setExpenseForm({ ...expenseForm, amountPaid: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>
            </div>

            {/* Document / Invoice Upload */}
            <div>
              <Label className="text-xs font-semibold">Upload Supplier Bill / Invoice Receipt</Label>
              <DocumentFileUpload
                accessToken={accessToken}
                files={expenseFiles}
                onFilesChange={(files) => {
                  setExpenseFiles(files);
                  setExpenseForm((prev) => ({ ...prev, documentUrl: files[0]?.url || "" }));
                }}
                maxFiles={1}
                maxSize={10 * 1024 * 1024}
                accept="image/*,application/pdf"
                compact
                buttonLabel="Upload Invoice"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Notes / Description</Label>
              <Textarea
                placeholder="Description or notes about this expense..."
                value={expenseForm.notes}
                onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                className="mt-1 text-xs"
                rows={2}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddExpenseOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="bg-rose-600 hover:bg-rose-700 text-white">
                {submitting ? <Loader2 className="size-4 animate-spin mr-2" /> : <Plus className="size-4 mr-2" />}
                Record Expense
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================= PRINTABLE BILL MODAL ======================= */}
      <Dialog open={billModalOpen} onOpenChange={setBillModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {selectedTxn && (
            <div className="space-y-6 p-2 printable-invoice">
              {/* Header */}
              <div className="flex justify-between items-start border-b pb-4">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-primary">TAX INVOICE</h2>
                  <p className="font-mono text-xs text-muted-foreground mt-0.5">
                    Invoice No: <strong className="text-foreground">{selectedTxn.bill_number || selectedTxn.transaction_id}</strong>
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">
                    Txn Ref: {selectedTxn.transaction_id}
                  </p>
                </div>
                <div className="text-right">
                  <h3 className="font-bold text-foreground">EduBird Institutional Services</h3>
                  <p className="text-xs text-muted-foreground">Date: {format(new Date(selectedTxn.transaction_date), "dd MMMM yyyy")}</p>
                </div>
              </div>

              {/* Bill To */}
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="border rounded p-3 bg-muted/20">
                  <p className="font-bold uppercase text-muted-foreground mb-1">Billed To:</p>
                  <p className="font-semibold text-sm text-foreground">{selectedTxn.party_name}</p>
                  {selectedTxn.party_phone && <p className="text-muted-foreground">Phone: {selectedTxn.party_phone}</p>}
                  {selectedTxn.party_email && <p className="text-muted-foreground">Email: {selectedTxn.party_email}</p>}
                </div>
                <div className="border rounded p-3 bg-muted/20 text-right">
                  <p className="font-bold uppercase text-muted-foreground mb-1">Payment Information:</p>
                  <p>Method: <strong className="uppercase">{selectedTxn.payment_method}</strong></p>
                  <p>Status: <strong className="uppercase text-emerald-700">{selectedTxn.payment_status}</strong></p>
                </div>
              </div>

              {/* Items Table */}
              <table className="w-full text-xs text-left border-collapse border">
                <thead>
                  <tr className="bg-muted border-b">
                    <th className="p-2 border">#</th>
                    <th className="p-2 border">Item Description</th>
                    <th className="p-2 border text-right">Qty</th>
                    <th className="p-2 border text-right">Price</th>
                    <th className="p-2 border text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.isArray(selectedTxn.items) && selectedTxn.items.length > 0 ? (
                    selectedTxn.items.map((it: any, i: number) => (
                      <tr key={i} className="border-b">
                        <td className="p-2 border">{i + 1}</td>
                        <td className="p-2 border font-medium">{it.name}</td>
                        <td className="p-2 border text-right">
                          {it.quantity || 1}
                          {it.unit ? ` ${it.unit}` : ""}
                        </td>
                        <td className="p-2 border text-right">{formatCurrency(it.unitPrice || it.unit_price || 0)}</td>
                        <td className="p-2 border text-right font-bold">{formatCurrency(it.total || it.line_total || (it.quantity * it.unitPrice))}</td>
                      </tr>
                    ))
                  ) : (
                    <tr className="border-b">
                      <td className="p-2 border">1</td>
                      <td className="p-2 border font-medium">{selectedTxn.category_name || "General Service / Products"}</td>
                      <td className="p-2 border text-right">1</td>
                      <td className="p-2 border text-right">{formatCurrency(selectedTxn.total_amount)}</td>
                      <td className="p-2 border text-right font-bold">{formatCurrency(selectedTxn.total_amount)}</td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Calculation Summary */}
              <div className="flex justify-end text-xs">
                <div className="w-64 space-y-1.5 border p-3 rounded bg-muted/20">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal:</span>
                    <span>{formatCurrency(selectedTxn.subtotal || selectedTxn.total_amount)}</span>
                  </div>
                  {Number(selectedTxn.tax_amount) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Tax Amount:</span>
                      <span>{formatCurrency(selectedTxn.tax_amount || 0)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t pt-1 font-bold text-sm text-foreground">
                    <span>Grand Total:</span>
                    <span>{formatCurrency(selectedTxn.total_amount)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Amount Paid:</span>
                    <span>{formatCurrency(selectedTxn.amount_settled)}</span>
                  </div>
                  {Number(selectedTxn.balance_pending) > 0 && (
                    <div className="flex justify-between text-rose-600 font-bold">
                      <span>Balance Due:</span>
                      <span>{formatCurrency(selectedTxn.balance_pending)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Signatures & Footer */}
              <div className="flex justify-between items-end pt-6 border-t text-xs text-muted-foreground">
                <div>
                  <p>Computer generated invoice, valid without physical signature.</p>
                  <p>Thank you for your business!</p>
                </div>
                <div className="text-center">
                  <div className="w-36 border-b border-muted-foreground/40 mb-1"></div>
                  <p className="font-semibold text-foreground">Authorized Signatory</p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 no-print">
                <Button variant="outline" size="sm" onClick={() => setBillModalOpen(false)}>
                  Close
                </Button>
                <Button size="sm" onClick={() => window.print()} className="bg-primary text-white">
                  <Printer className="size-4 mr-1.5" />
                  Print Bill / Invoice
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ======================= RECORD PAYMENT MODAL ======================= */}
      <Dialog open={recordPaymentOpen} onOpenChange={setRecordPaymentOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
            <DialogDescription>
              Record a payment for transaction <strong>{selectedTxn?.transaction_id}</strong>
            </DialogDescription>
          </DialogHeader>

          {selectedTxn && (
            <form onSubmit={handleRecordPayment} className="space-y-4">
              <div className="rounded-lg border p-3 bg-muted/20 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Amount:</span>
                  <span className="font-bold">{formatCurrency(selectedTxn.total_amount)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Already Settled:</span>
                  <span>{formatCurrency(selectedTxn.amount_settled)}</span>
                </div>
                <div className="flex justify-between text-rose-600 font-bold border-t pt-1">
                  <span>Remaining Balance:</span>
                  <span>{formatCurrency(selectedTxn.balance_pending)}</span>
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold">Payment Amount (₹) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  required
                  max={Number(selectedTxn.balance_pending)}
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                  className="mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold">Payment Method *</Label>
                <Select
                  value={paymentForm.paymentMethod}
                  onValueChange={(val) => setPaymentForm({ ...paymentForm, paymentMethod: val })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="upi">UPI / QR Code</SelectItem>
                    <SelectItem value="net_banking">Net Banking / NEFT</SelectItem>
                    <SelectItem value="card">Card</SelectItem>
                    <SelectItem value="cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Payment Date</Label>
                <Input
                  type="date"
                  value={paymentForm.paymentDate}
                  onChange={(e) => setPaymentForm({ ...paymentForm, paymentDate: e.target.value })}
                  className="mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold">Reference / Txn ID</Label>
                <Input
                  placeholder="e.g. UTR / Receipt No."
                  value={paymentForm.referenceNo}
                  onChange={(e) => setPaymentForm({ ...paymentForm, referenceNo: e.target.value })}
                  className="mt-1"
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setRecordPaymentOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? <Loader2 className="size-4 animate-spin mr-1.5" /> : null}
                  Confirm Payment
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* ======================= TRANSACTION DETAILS MODAL ======================= */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-lg p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pr-6">
              <span>Transaction Details</span>
              {selectedTxn && (
                <Badge
                  variant="outline"
                  className={
                    selectedTxn.transaction_type === "income"
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
                  }
                >
                  {selectedTxn.transaction_type === "income" ? "Income" : "Expense"}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          {selectedTxn && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-b pb-3">
                <div>
                  <span className="text-muted-foreground">Txn ID:</span>
                  <p className="font-bold font-mono text-primary break-all">{selectedTxn.transaction_id}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Date:</span>
                  <p className="font-semibold">
                    {selectedTxn.transaction_date ? format(new Date(selectedTxn.transaction_date), "dd MMM yyyy") : "-"}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Customer / Vendor:</span>
                  <p className="font-semibold">{selectedTxn.party_name}</p>
                  {selectedTxn.party_phone && (
                    <p className="text-[11px] text-muted-foreground">{selectedTxn.party_phone}</p>
                  )}
                  {selectedTxn.party_email && (
                    <p className="text-[11px] text-muted-foreground break-all">{selectedTxn.party_email}</p>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground">Invoice / Ref:</span>
                  {selectedTxn.bill_number ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailsOpen(false);
                        setBillModalOpen(true);
                      }}
                      className="font-mono font-semibold text-primary hover:underline flex items-center gap-1 mt-0.5"
                    >
                      <FileText className="size-3.5 text-primary shrink-0" />
                      <span className="break-all">{selectedTxn.bill_number}</span>
                    </button>
                  ) : selectedTxn.reference_no ? (
                    <p className="font-mono font-semibold mt-0.5 break-all">{selectedTxn.reference_no}</p>
                  ) : (
                    <p className="text-muted-foreground mt-0.5">—</p>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground">Payment Method:</span>
                  <p className="font-semibold uppercase mt-0.5">
                    {(selectedTxn.payment_method || "cash").replace(/_/g, " ")}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Payment Status:</span>
                  <p className="font-semibold uppercase mt-0.5">
                    {(selectedTxn.payment_status || "unpaid").replace(/_/g, " ")}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 border-b pb-3">
                <div>
                  <span className="text-muted-foreground">Total:</span>
                  <p className="font-bold text-sm">{formatCurrency(selectedTxn.total_amount)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Settled:</span>
                  <p className="font-bold text-sm text-emerald-600">{formatCurrency(selectedTxn.amount_settled)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Balance Due:</span>
                  <p className="font-bold text-sm text-rose-600">{formatCurrency(selectedTxn.balance_pending)}</p>
                </div>
              </div>

              {selectedTxn.description && (
                <div>
                  <span className="text-muted-foreground">Description:</span>
                  <p className="mt-0.5 break-words">{selectedTxn.description}</p>
                </div>
              )}

              {selectedTxn.reference_no && selectedTxn.bill_number && (
                <div>
                  <span className="text-muted-foreground">Reference Number:</span>
                  <p className="font-mono mt-0.5 break-all">{selectedTxn.reference_no}</p>
                </div>
              )}

              {selectedTxn.document_url && (
                <div className="pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => window.open(selectedTxn.document_url, "_blank")}
                  >
                    <Download className="size-3.5 mr-2" />
                    Open Uploaded Document / Invoice
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ======================= QUICK ADD CUSTOMER MODAL ======================= */}
      <Dialog open={quickAddCustomerOpen} onOpenChange={setQuickAddCustomerOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-md sm:max-w-md p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700">
              <User className="size-4" />
              Add New Customer
            </DialogTitle>
            <DialogDescription>
              Save a customer to your clients list and select them for this invoice.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleQuickAddCustomer} className="space-y-3">
            <div>
              <Label className="text-xs font-semibold">Customer Name *</Label>
              <Input
                required
                placeholder="e.g. Ramesh Kumar"
                value={quickCustomerForm.name}
                onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, name: e.target.value })}
                className="mt-1 h-9 text-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold">Company / Business Name (Optional)</Label>
              <Input
                placeholder="e.g. Kumar Traders"
                value={quickCustomerForm.companyName}
                onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, companyName: e.target.value })}
                className="mt-1 h-9 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold">Phone (Optional)</Label>
                <Input
                  placeholder="+91 9876543210"
                  value={quickCustomerForm.phone}
                  onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, phone: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Email (Optional)</Label>
                <Input
                  type="email"
                  placeholder="client@example.com"
                  value={quickCustomerForm.email}
                  onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, email: e.target.value })}
                  className="mt-1 h-9 text-sm"
                />
              </div>
            </div>
            <div>
              <Label className="text-xs font-semibold">Address (Optional)</Label>
              <Input
                placeholder="Street, city..."
                value={quickCustomerForm.address}
                onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, address: e.target.value })}
                className="mt-1 h-9 text-sm"
              />
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setQuickAddCustomerOpen(false)}
                disabled={savingQuickCustomer}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingQuickCustomer} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {savingQuickCustomer ? <Loader2 className="size-4 animate-spin mr-1.5" /> : <Plus className="size-4 mr-1.5" />}
                Save Customer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

