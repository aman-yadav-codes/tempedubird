"use client";

import { useEffect, useState, useCallback, useId } from "react";
import { OpenSalesChatButton } from "@/components/sales/open-sales-chat-button";
import { SalesDirectionTabs, type SalesDirectionFilter } from "@/components/sales/sales-direction-tabs";
import {
  ShoppingCart,
  Search,
  Filter,
  Loader2,
  Mail,
  Phone,
  Calendar,
  Building2,
  TrendingUp,
  CheckCircle2,
  Clock,
  IndianRupee,
  Sparkles,
  RefreshCw,
  Plus,
  Trash2,
  Printer,
  FileText,
  Package,
  Truck,
  AlertCircle,
  MoreVertical,
  X,
  Check,
  CreditCard,
  Receipt,
  User,
  MapPin,
  ExternalLink,
  Store,
  Globe,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useProgressiveSave } from "@/hooks/use-progressive-save";
import { ProgressiveSaveIndicator } from "@/components/shared/progressive-save-indicator";
import { toast } from "sonner";
import { useAuthStore } from "@/store";
import { isCustomerUser, isPortalUserWithoutBusiness } from "@/lib/auth/permissions";
import type { SalesOrder, SalesOrderItem } from "@/lib/queries/orders";

type Stats = {
  totalOrders: number;
  totalRevenue: number;
  paidCount: number;
  pendingCount: number;
  avgOrderValue: number;
};

type InstitutionOption = {
  id: number;
  name: string;
};

export default function SalesOrdersPage() {
  const { user, accessToken } = useAuthStore();
  const isPlatformAdmin = Boolean(user?.role_codes?.includes("platform_admin") || user?.is_super_admin);
  const isCustomerOnly = Boolean(
    user && !isPlatformAdmin && (isPortalUserWithoutBusiness(user) || isCustomerUser(user))
  );

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [stats, setStats] = useState<Stats>({
    totalOrders: 0,
    totalRevenue: 0,
    paidCount: 0,
    pendingCount: 0,
    avgOrderValue: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("all");
  const [fulfillmentStatusFilter, setFulfillmentStatusFilter] = useState("all");
  const [directionFilter, setDirectionFilter] = useState<SalesDirectionFilter>(
    isPlatformAdmin ? "all" : isCustomerOnly ? "sent" : "received"
  );
  const [selectedInstId, setSelectedInstId] = useState<string>("all");
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([]);

  useEffect(() => {
    if (isPlatformAdmin) {
      setDirectionFilter((prev) => (prev === "received" ? "all" : prev));
    } else if (isCustomerOnly) {
      setDirectionFilter("sent");
    }
  }, [isPlatformAdmin, isCustomerOnly]);

  // Dialogs
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [viewOrder, setViewOrder] = useState<SalesOrder | null>(null);
  const [statusModalOrder, setStatusModalOrder] = useState<SalesOrder | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // New Order Form state
  const [formData, setFormData] = useState({
    customer_name: "",
    customer_email: "",
    customer_phone: "",
    shipping_address: "",
    notes: "",
    institution_id: "",
    payment_status: "Paid",
    payment_method: "Online (UPI / Card)",
    fulfillment_status: "Delivered",
    discount_amount: 0,
    tax_amount: 0,
    items: [
      { product_name: "", product_code: "", quantity: 1, unit_price: 0, total_price: 0 },
    ],
  });

  const { saveStatus: orderSaveStatus, clearDraft: clearOrderDraft } = useProgressiveSave({
    formKey: "sales_order:new",
    formState: formData,
    enabled: createDialogOpen,
    onRestore: (draft) => {
      setFormData((prev) => ({
        ...prev,
        ...draft,
        items: Array.isArray(draft.items) && draft.items.length > 0 ? draft.items : prev.items,
      }));
    },
  });

  // Status update state
  const [editPaymentStatus, setEditPaymentStatus] = useState("Paid");
  const [editFulfillmentStatus, setEditFulfillmentStatus] = useState("Delivered");
  const [editNotes, setEditNotes] = useState("");

  const searchInputId = useId();

  // Load institutions list for platform admin
  useEffect(() => {
    if (!isPlatformAdmin) return;
    fetch("/api/admin/institutions?limit=100")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data)) {
          setInstitutions(data.data);
        }
      })
      .catch(() => {});
  }, [isPlatformAdmin]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (paymentStatusFilter !== "all") params.set("paymentStatus", paymentStatusFilter);
      if (fulfillmentStatusFilter !== "all") params.set("fulfillmentStatus", fulfillmentStatusFilter);
      if (!isPlatformAdmin) {
        params.set("direction", directionFilter);
      } else if (directionFilter !== "all") {
        params.set("direction", directionFilter);
      }
      if (isPlatformAdmin && selectedInstId !== "all" && directionFilter !== "sent") {
        params.set("institutionId", selectedInstId);
      }

      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch(`/api/admin/sales/orders?${params.toString()}`, { headers });
      const data = await res.json();
      if (data.success) {
        setOrders(data.data || []);
        if (data.stats) setStats(data.stats);
      } else {
        toast.error(data.error || "Failed to load orders");
      }
    } catch {
      toast.error("Failed to load orders");
    } finally {
      setLoading(false);
    }
  }, [accessToken, search, paymentStatusFilter, fulfillmentStatusFilter, selectedInstId, isPlatformAdmin, directionFilter]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // Handle items calculation in new order
  const handleItemChange = (index: number, field: string, value: any) => {
    const updated = [...formData.items];
    updated[index] = { ...updated[index], [field]: value };
    if (field === "quantity" || field === "unit_price") {
      const q = Number(field === "quantity" ? value : updated[index].quantity) || 1;
      const p = Number(field === "unit_price" ? value : updated[index].unit_price) || 0;
      updated[index].total_price = q * p;
    }
    setFormData((prev) => ({ ...prev, items: updated }));
  };

  const addItemRow = () => {
    setFormData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        { product_name: "", product_code: "", quantity: 1, unit_price: 0, total_price: 0 },
      ],
    }));
  };

  const removeItemRow = (index: number) => {
    if (formData.items.length <= 1) return;
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const subtotal = formData.items.reduce((sum, item) => sum + (Number(item.total_price) || 0), 0);
  const totalAmount = Math.max(0, subtotal - Number(formData.discount_amount || 0) + Number(formData.tax_amount || 0));

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.customer_name.trim() || !formData.customer_email.trim()) {
      toast.error("Customer name and email are required");
      return;
    }
    if (formData.items.some((i) => !i.product_name.trim())) {
      toast.error("Please provide product name for all items");
      return;
    }

    setCreating(true);
    try {
      const payload = {
        customer_name: formData.customer_name,
        customer_email: formData.customer_email,
        customer_phone: formData.customer_phone,
        shipping_address: formData.shipping_address,
        notes: formData.notes,
        institution_id: formData.institution_id ? Number(formData.institution_id) : undefined,
        subtotal_amount: subtotal,
        discount_amount: Number(formData.discount_amount) || 0,
        tax_amount: Number(formData.tax_amount) || 0,
        total_amount: totalAmount,
        payment_status: formData.payment_status,
        payment_method: formData.payment_method,
        fulfillment_status: formData.fulfillment_status,
        items: formData.items,
      };

      const res = await fetch("/api/admin/sales/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Order created successfully!");
        setCreateDialogOpen(false);
        setFormData({
          customer_name: "",
          customer_email: "",
          customer_phone: "",
          shipping_address: "",
          notes: "",
          institution_id: "",
          payment_status: "Paid",
          payment_method: "Online (UPI / Card)",
          fulfillment_status: "Delivered",
          discount_amount: 0,
          tax_amount: 0,
          items: [{ product_name: "", product_code: "", quantity: 1, unit_price: 0, total_price: 0 }],
        });
        loadOrders();
      } else {
        toast.error(data.error || "Failed to create order");
      }
    } catch {
      toast.error("Error creating order");
    } finally {
      setCreating(false);
    }
  };

  const handleOpenStatusModal = (order: SalesOrder) => {
    setStatusModalOrder(order);
    setEditPaymentStatus(order.payment_status);
    setEditFulfillmentStatus(order.fulfillment_status);
    setEditNotes(order.notes || "");
  };

  const handleUpdateStatus = async () => {
    if (!statusModalOrder) return;
    setUpdatingStatus(true);
    try {
      const res = await fetch("/api/admin/sales/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: statusModalOrder.id,
          payment_status: editPaymentStatus,
          fulfillment_status: editFulfillmentStatus,
          notes: editNotes,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Order status updated!");
        setStatusModalOrder(null);
        loadOrders();
      } else {
        toast.error(data.error || "Failed to update order");
      }
    } catch {
      toast.error("Error updating order status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleQuickStatusChange = async (orderId: number, newStatus: string) => {
    try {
      const res = await fetch("/api/admin/sales/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: orderId,
          fulfillment_status: newStatus,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Order status updated to "${newStatus}"`);
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, fulfillment_status: newStatus as any } : o))
        );
      } else {
        toast.error(data.error || "Failed to update order status");
      }
    } catch {
      toast.error("Error updating order status");
    }
  };

  const handleDeleteOrder = async (id: number) => {
    if (!confirm("Are you sure you want to delete this order?")) return;
    try {
      const res = await fetch(`/api/admin/sales/orders?id=${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        toast.success("Order deleted");
        loadOrders();
      } else {
        toast.error(data.error || "Failed to delete");
      }
    } catch {
      toast.error("Error deleting order");
    }
  };

  const handleViewReceipt = async (order: SalesOrder) => {
    try {
      const res = await fetch(`/api/admin/sales/orders/${order.id}`);
      const data = await res.json();
      if (data.success && data.data) {
        setViewOrder(data.data);
      } else {
        setViewOrder(order);
      }
    } catch {
      setViewOrder(order);
    }
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(val);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/80 pb-5">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
            <ShoppingCart className="size-4" />
            <span>Sales & Commerce</span>
          </div>
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl text-foreground">
            {isCustomerOnly ? "My Orders & Purchases" : "Sales Orders & Invoices"}
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {isCustomerOnly
              ? "View all orders you have placed across stores, payment status, and order details."
              : "Track student store purchases, course booksets, identity kits, merchandise, and payment receipts."}
          </p>
        </div>
        {!isCustomerOnly && !isPlatformAdmin && (
          <div className="flex items-center gap-2">
            <Button
              onClick={() => setCreateDialogOpen(true)}
              size="sm"
              className="h-9 gap-1.5 text-xs font-bold shadow-xs"
            >
              <Plus className="size-3.5" />
              New Order
            </Button>
          </div>
        )}
      </div>

      {!isPlatformAdmin && !isCustomerOnly && (
        <SalesDirectionTabs
          value={directionFilter}
          onChange={setDirectionFilter}
          receivedLabel="Orders Received"
          sentLabel="Orders Sent"
        />
      )}

      {/* KPI Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="border-border/80 bg-card">
          <CardHeader className="p-4 pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-bold uppercase">Total Revenue</span>
              <IndianRupee className="size-4 text-emerald-600" />
            </div>
            <CardTitle className="text-2xl font-black text-foreground">
              {formatCurrency(stats.totalRevenue)}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-[11px] text-muted-foreground">All fulfilled and settled orders</p>
          </CardContent>
        </Card>

        <Card className="border-border/80 bg-card">
          <CardHeader className="p-4 pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-bold uppercase">Total Orders</span>
              <ShoppingCart className="size-4 text-primary" />
            </div>
            <CardTitle className="text-2xl font-black text-foreground">
              {stats.totalOrders}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-[11px] text-muted-foreground">Recorded customer transactions</p>
          </CardContent>
        </Card>

        <Card className="border-border/80 bg-card">
          <CardHeader className="p-4 pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-bold uppercase">Paid / Completed</span>
              <CheckCircle2 className="size-4 text-emerald-600" />
            </div>
            <CardTitle className="text-2xl font-black text-emerald-600">
              {stats.paidCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-[11px] text-muted-foreground">Payments received & cleared</p>
          </CardContent>
        </Card>

        <Card className="border-border/80 bg-card">
          <CardHeader className="p-4 pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-bold uppercase">Pending Payment</span>
              <Clock className="size-4 text-amber-500" />
            </div>
            <CardTitle className="text-2xl font-black text-amber-600">
              {stats.pendingCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-[11px] text-muted-foreground">Awaiting bank/cash settlement</p>
          </CardContent>
        </Card>

        <Card className="border-border/80 bg-card">
          <CardHeader className="p-4 pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-bold uppercase">Avg Order Value</span>
              <TrendingUp className="size-4 text-blue-600" />
            </div>
            <CardTitle className="text-2xl font-black text-blue-600">
              {formatCurrency(stats.avgOrderValue)}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-[11px] text-muted-foreground">Average transaction ticket size</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters Bar */}
      <Card className="border-border/80 bg-card">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                id={searchInputId}
                placeholder="Search by Order #, Customer name, email, phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs h-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* Institution Filter (Platform Admin only) */}
              {isPlatformAdmin && institutions.length > 0 && (
                <Select value={selectedInstId} onValueChange={setSelectedInstId}>
                  <SelectTrigger className="w-[180px] h-9 text-xs">
                    <Building2 className="size-3.5 mr-1.5 text-muted-foreground" />
                    <SelectValue placeholder="All Institutions" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Institutions</SelectItem>
                    {institutions.map((inst) => (
                      <SelectItem key={inst.id} value={String(inst.id)}>
                        {inst.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {/* Payment Status Filter */}
              <Select value={paymentStatusFilter} onValueChange={setPaymentStatusFilter}>
                <SelectTrigger className="w-[140px] h-9 text-xs">
                  <SelectValue placeholder="Payment" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Payments</SelectItem>
                  <SelectItem value="Paid">Paid</SelectItem>
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Failed">Failed</SelectItem>
                  <SelectItem value="Refunded">Refunded</SelectItem>
                </SelectContent>
              </Select>

              {/* Fulfillment Status Filter */}
              <Select value={fulfillmentStatusFilter} onValueChange={setFulfillmentStatusFilter}>
                <SelectTrigger className="w-[140px] h-9 text-xs">
                  <SelectValue placeholder="Fulfillment" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Deliveries</SelectItem>
                  <SelectItem value="Received">Received (Pending Accept)</SelectItem>
                  <SelectItem value="Confirmed">Confirmed (Accepted)</SelectItem>
                  <SelectItem value="Processing">Processing</SelectItem>
                  <SelectItem value="Ready for Pickup">Ready for Pickup</SelectItem>
                  <SelectItem value="Shipped">Shipped</SelectItem>
                  <SelectItem value="Delivered">Delivered</SelectItem>
                  <SelectItem value="Cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Orders Table */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-16 text-center">
          <Loader2 className="size-8 animate-spin text-primary mb-3" />
          <p className="text-xs text-muted-foreground">Loading sales orders...</p>
        </div>
      ) : orders.length === 0 ? (
        <Card className="border-dashed p-12 text-center">
          <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground mb-3">
            <ShoppingCart className="size-6" />
          </div>
          <h3 className="font-bold text-sm">No Sales Orders Found</h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1 mb-4">
            No orders match your search criteria. Create a new manual order or adjust your filters.
          </p>
          <Button onClick={() => setCreateDialogOpen(true)} size="sm" className="gap-1.5 text-xs font-bold">
            <Plus className="size-3.5" />
            Create First Order
          </Button>
        </Card>
      ) : (
        <div className="rounded-xl border border-border/80 overflow-hidden bg-card shadow-xs">
          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-border/60">
            {orders.map((ord) => {
              const isPaid = ord.payment_status === "Paid";
              const isPending = ord.payment_status === "Pending";
              const isIncoming = (ord as any).direction
                ? (ord as any).direction !== "sent"
                : (ord as any).is_seller !== false;
              return (
                <div
                  key={ord.id}
                  className={`p-3.5 space-y-2 transition-colors text-xs ${
                    isIncoming
                      ? "bg-emerald-50/75 hover:bg-emerald-100/80 dark:bg-emerald-950/25 dark:hover:bg-emerald-950/40"
                      : "bg-rose-50/75 hover:bg-rose-100/80 dark:bg-rose-950/25 dark:hover:bg-rose-950/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-foreground flex items-center gap-1.5">
                        <Receipt className="size-3.5 text-primary shrink-0" />
                        <span>{ord.order_number}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        {new Date(ord.created_at).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </div>
                    </div>
                    <span className="font-bold font-mono text-sm text-foreground">
                      {formatCurrency(Number(ord.total_amount))}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground truncate">
                      {ord.store_name || ord.business_name || "143Panda Store"}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge
                        className={`text-[10px] font-bold ${
                          isPaid
                            ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                            : isPending
                            ? "bg-amber-500/10 text-amber-600 border-amber-500/20"
                            : "bg-red-500/10 text-red-600 border-red-500/20"
                        }`}
                        variant="outline"
                      >
                        {ord.payment_status}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] font-bold">
                        {ord.fulfillment_status}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleViewReceipt(ord)}
                      className="h-7 px-2.5 text-xs bg-background/80"
                    >
                      <FileText className="size-3.5 mr-1 text-primary" /> View Details
                    </Button>
                    <OpenSalesChatButton
                      sourceType="order"
                      sourceId={ord.id}
                      size="sm"
                      variant="outline"
                      label="Chat"
                      className="h-7 px-2.5 text-xs bg-background/80"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop & Tablet Responsive Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border/80 bg-muted/40 font-bold text-muted-foreground">
                  <th className="p-3 pl-4 whitespace-nowrap">Order #</th>
                  <th className="p-3">Seller &amp; Store</th>
                  <th className="p-3 text-right whitespace-nowrap">Amount</th>
                  <th className="p-3 whitespace-nowrap">Payment</th>
                  <th className="p-3 whitespace-nowrap">Status</th>
                  <th className="p-3 text-right pr-4 whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {orders.map((ord) => {
                  const isPaid = ord.payment_status === "Paid";
                  const isPending = ord.payment_status === "Pending";
                  const isIncoming = (ord as any).direction
                    ? (ord as any).direction !== "sent"
                    : (ord as any).is_seller !== false;
                  const isServiceBooking = Boolean(
                    ord.professional_id ||
                    ord.notes?.toLowerCase().includes("service booking") ||
                    ord.notes?.toLowerCase().includes("service")
                  );

                  return (
                    <tr
                      key={ord.id}
                      className={`transition-colors ${
                        isIncoming
                          ? "bg-emerald-50/75 hover:bg-emerald-100/80 dark:bg-emerald-950/25 dark:hover:bg-emerald-950/40"
                          : "bg-rose-50/75 hover:bg-rose-100/80 dark:bg-rose-950/25 dark:hover:bg-rose-950/40"
                      }`}
                    >
                      <td className="p-3 pl-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-foreground flex items-center gap-1.5">
                          <Receipt className="size-3.5 text-primary shrink-0" />
                          <span>{ord.order_number}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                          <Calendar className="size-3" />
                          {new Date(ord.created_at).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </div>
                        {isServiceBooking ? (
                          <Badge variant="outline" className="mt-1 text-[10px] font-semibold border-violet-200 text-violet-700 bg-violet-50 dark:bg-violet-950/40 dark:border-violet-800 dark:text-violet-300">
                            Service Booking
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="mt-1 text-[10px] font-semibold border-blue-200 text-blue-700 bg-blue-50 dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300">
                            Product Order
                          </Badge>
                        )}
                      </td>

                      <td className="p-3">
                        <div className="font-bold text-foreground flex items-center gap-1.5">
                          <Store className="size-3.5 text-primary shrink-0" />
                          <span className="truncate max-w-[180px]">{ord.store_name || ord.business_name || "143Panda Store"}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                          <User className="size-3 shrink-0" />
                          <span className="truncate max-w-[180px]">Seller: {ord.seller_name || "Store Merchant"}</span>
                        </div>
                      </td>

                      <td className="p-3 text-right font-bold text-foreground font-mono whitespace-nowrap">
                        {formatCurrency(Number(ord.total_amount))}
                      </td>

                      <td className="p-3">
                        <div className="flex flex-col gap-1 items-start">
                          <Badge
                            className={`text-[10px] font-bold ${
                              isPaid
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                                : isPending
                                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                                : "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                            }`}
                            variant="outline"
                          >
                            {ord.payment_status}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground max-w-[140px] truncate">
                            {ord.payment_method}
                          </span>
                        </div>
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        {(ord as any).is_seller === false || (ord as any).direction === "sent" ? (
                          <Badge variant="outline" className="text-[11px] font-bold">
                            {ord.fulfillment_status}
                          </Badge>
                        ) : ord.fulfillment_status === "Received" ? (
                          <div className="flex flex-col gap-1.5 items-start">
                            <Badge
                              variant="outline"
                              className="text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 flex items-center gap-1 animate-pulse"
                            >
                              <span className="size-1.5 rounded-full bg-amber-500 inline-block" />
                              Order Received
                            </Badge>
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                onClick={() => handleQuickStatusChange(ord.id, "Confirmed")}
                                className="h-6 text-[10px] font-bold px-2 bg-emerald-600 hover:bg-emerald-700 text-white gap-1 shadow-xs"
                                title="Accept this order (locks customer cancellation)"
                              >
                                <Check className="size-3" /> Accept
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleQuickStatusChange(ord.id, "Cancelled")}
                                className="h-6 text-[10px] font-bold px-1.5 text-rose-600 border-rose-300 hover:bg-rose-50"
                                title="Reject / Cancel this order"
                              >
                                <X className="size-3" /> Reject
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Select
                              value={ord.fulfillment_status}
                              onValueChange={(val) => handleQuickStatusChange(ord.id, val)}
                            >
                              <SelectTrigger
                                className={`h-7 text-[11px] font-bold border rounded-md px-2 gap-1.5 w-auto min-w-[130px] ${
                                  ord.fulfillment_status === "Confirmed"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300"
                                    : ord.fulfillment_status === "Delivered"
                                    ? "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300"
                                    : ord.fulfillment_status === "Ready for Pickup"
                                    ? "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300"
                                    : ord.fulfillment_status === "Shipped"
                                    ? "bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/40 dark:text-indigo-300"
                                    : ord.fulfillment_status === "Cancelled"
                                    ? "bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300"
                                    : "bg-muted/50 text-foreground border-border"
                                }`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="text-xs">
                                <SelectItem value="Received">Received (Pending Accept)</SelectItem>
                                <SelectItem value="Confirmed">Confirmed (Accepted)</SelectItem>
                                <SelectItem value="Processing">Processing (Preparing)</SelectItem>
                                <SelectItem value="Ready for Pickup">Ready for Pickup</SelectItem>
                                <SelectItem value="Shipped">Shipped (Dispatched)</SelectItem>
                                <SelectItem value="Delivered">Delivered (Completed)</SelectItem>
                                <SelectItem value="Cancelled">Cancelled</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </td>

                      <td className="p-3 text-right pr-4 whitespace-nowrap">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="size-8 cursor-pointer" title="Order actions" aria-label="Order actions">
                              <MoreVertical className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-64 text-xs">
                            <DropdownMenuLabel className="text-[11px] font-normal space-y-1 py-1.5">
                              <div className="font-semibold text-foreground truncate">
                                Customer: {ord.customer_name || "—"}
                              </div>
                              {(ord.customer_email || ord.customer_phone) && (
                                <div className="text-[10px] text-muted-foreground truncate">
                                  {[ord.customer_email, ord.customer_phone].filter(Boolean).join(" • ")}
                                </div>
                              )}
                              {ord.buyer_business_name && (
                                <div className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 truncate">
                                  Made by: {ord.buyer_business_name}
                                </div>
                              )}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => handleViewReceipt(ord)} className="gap-2 cursor-pointer">
                              <FileText className="size-3.5 text-primary" /> View Details / Receipt
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={(e) => e.preventDefault()}
                              className="p-0 focus:bg-accent"
                            >
                              <OpenSalesChatButton
                                sourceType="order"
                                sourceId={ord.id}
                                size="sm"
                                variant="ghost"
                                label="Chat"
                                className="w-full justify-start h-8 px-2 text-xs font-normal rounded-sm"
                              />
                            </DropdownMenuItem>
                            {isIncoming && (
                              <>
                                <DropdownMenuItem onClick={() => handleOpenStatusModal(ord)} className="gap-2 cursor-pointer">
                                  <Truck className="size-3.5" /> Update Status & Notes
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => handleDeleteOrder(ord.id)}
                                  className="gap-2 text-destructive focus:text-destructive cursor-pointer"
                                >
                                  <Trash2 className="size-3.5" /> Delete Order
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE ORDER DIALOG */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Plus className="size-4 text-primary" />
              Create Sales / Product Order
            </DialogTitle>
            <DialogDescription className="text-xs">
              Record a counter purchase, bookstore transaction, student uniform package, or custom order.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateOrder} className="space-y-4 pt-2">
            {/* Campus selection if platform admin */}
            {isPlatformAdmin && institutions.length > 0 && (
              <div>
                <Label className="text-xs font-bold">Campus / Institution</Label>
                <Select
                  value={formData.institution_id}
                  onValueChange={(val) => setFormData((p) => ({ ...p, institution_id: val }))}
                >
                  <SelectTrigger className="h-9 text-xs mt-1">
                    <SelectValue placeholder="Select Institution" />
                  </SelectTrigger>
                  <SelectContent>
                    {institutions.map((inst) => (
                      <SelectItem key={inst.id} value={String(inst.id)}>
                        {inst.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Customer Details */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label className="text-xs font-bold">Customer Name *</Label>
                <Input
                  required
                  placeholder="e.g. Rahul Sharma"
                  value={formData.customer_name}
                  onChange={(e) => setFormData((p) => ({ ...p, customer_name: e.target.value }))}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs font-bold">Customer Email *</Label>
                <Input
                  required
                  type="email"
                  placeholder="e.g. student@gmail.com"
                  value={formData.customer_email}
                  onChange={(e) => setFormData((p) => ({ ...p, customer_email: e.target.value }))}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs font-bold">Phone Number</Label>
                <Input
                  placeholder="+91 98765 43210"
                  value={formData.customer_phone}
                  onChange={(e) => setFormData((p) => ({ ...p, customer_phone: e.target.value }))}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            {/* Order Items */}
            <div className="space-y-2 pt-1 border-t border-border/60">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold">Order Items & Products</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addItemRow}
                  className="h-7 text-xs font-bold gap-1"
                >
                  <Plus className="size-3" /> Add Item
                </Button>
              </div>

              {formData.items.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2 bg-muted/30 p-2 rounded-lg border">
                  <div className="flex-1">
                    <Input
                      placeholder="Product / Kit / Book Name"
                      value={item.product_name}
                      onChange={(e) => handleItemChange(idx, "product_name", e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="w-24">
                    <Input
                      placeholder="Code (Opt)"
                      value={item.product_code || ""}
                      onChange={(e) => handleItemChange(idx, "product_code", e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="w-16">
                    <Input
                      type="number"
                      min="1"
                      placeholder="Qty"
                      value={item.quantity}
                      onChange={(e) => handleItemChange(idx, "quantity", e.target.value)}
                      className="h-8 text-xs text-center"
                    />
                  </div>
                  <div className="w-24">
                    <Input
                      type="number"
                      min="0"
                      placeholder="Price (₹)"
                      value={item.unit_price}
                      onChange={(e) => handleItemChange(idx, "unit_price", e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="w-24 font-bold text-xs text-right pr-1">
                    {formatCurrency(item.total_price)}
                  </div>
                  {formData.items.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => removeItemRow(idx)}
                      className="h-7 w-7 text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>

            {/* Calculations */}
            <div className="grid gap-3 sm:grid-cols-3 bg-muted/40 p-3 rounded-lg border border-border/80">
              <div>
                <Label className="text-xs font-semibold">Discount Amount (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  value={formData.discount_amount}
                  onChange={(e) => setFormData((p) => ({ ...p, discount_amount: Number(e.target.value) || 0 }))}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Tax / GST (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  value={formData.tax_amount}
                  onChange={(e) => setFormData((p) => ({ ...p, tax_amount: Number(e.target.value) || 0 }))}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div className="flex flex-col justify-end text-right">
                <span className="text-[11px] font-bold text-muted-foreground uppercase">Grand Total</span>
                <span className="text-xl font-black text-primary">{formatCurrency(totalAmount)}</span>
              </div>
            </div>

            {/* Payment & Fulfillment details */}
            <div className="grid gap-3 sm:grid-cols-3 pt-1 border-t border-border/60">
              <div>
                <Label className="text-xs font-bold">Payment Method</Label>
                <Select
                  value={formData.payment_method}
                  onValueChange={(val) => setFormData((p) => ({ ...p, payment_method: val }))}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Online (UPI / Card)">Online (UPI / Card)</SelectItem>
                    <SelectItem value="Cash / Counter Receipt">Cash / Counter Receipt</SelectItem>
                    <SelectItem value="Bank NEFT Transfer">Bank NEFT Transfer</SelectItem>
                    <SelectItem value="POS / Swipe Machine">POS / Swipe Machine</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-bold">Payment Status</Label>
                <Select
                  value={formData.payment_status}
                  onValueChange={(val) => setFormData((p) => ({ ...p, payment_status: val }))}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Paid">Paid</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Failed">Failed</SelectItem>
                    <SelectItem value="Refunded">Refunded</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-bold">Fulfillment Status</Label>
                <Select
                  value={formData.fulfillment_status}
                  onValueChange={(val) => setFormData((p) => ({ ...p, fulfillment_status: val }))}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Delivered">Delivered</SelectItem>
                    <SelectItem value="Processing">Processing</SelectItem>
                    <SelectItem value="Shipped">Shipped</SelectItem>
                    <SelectItem value="Ready for Pickup">Ready for Pickup</SelectItem>
                    <SelectItem value="Cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Address & Notes */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs font-bold">Shipping / Delivery Address</Label>
                <Input
                  placeholder="Campus Counter Pickup / Student Hostel Room"
                  value={formData.shipping_address}
                  onChange={(e) => setFormData((p) => ({ ...p, shipping_address: e.target.value }))}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs font-bold">Order Notes / References</Label>
                <Input
                  placeholder="e.g. Admission ID: ADM-2026-104"
                  value={formData.notes}
                  onChange={(e) => setFormData((p) => ({ ...p, notes: e.target.value }))}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <DialogFooter className="flex items-center justify-between sm:justify-between w-full pt-2">
              <ProgressiveSaveIndicator status={orderSaveStatus} />
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCreateDialogOpen(false);
                    clearOrderDraft();
                  }}
                  disabled={creating}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={creating} className="gap-1.5 font-bold">
                  {creating && <Loader2 className="size-3.5 animate-spin" />}
                  Generate Order
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* VIEW ORDER INVOICE / RECEIPT MODAL */}
      <Dialog open={Boolean(viewOrder)} onOpenChange={(open) => !open && setViewOrder(null)}>
        <DialogContent className="max-w-xl">
          {viewOrder && (
            <div className="space-y-4">
              {/* Receipt Header */}
              <div className="border-b pb-4 flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-1.5 text-primary font-black text-lg">
                    <Store className="size-5" />
                    <span>{viewOrder.store_name || viewOrder.business_name || "143Panda Store"}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                    <User className="size-3" />
                    Seller: <span className="font-semibold text-foreground">{viewOrder.seller_name || "Store Merchant"}</span>
                  </p>
                </div>
                <div className="text-right">
                  <span className="font-mono font-bold text-sm text-foreground">{viewOrder.order_number}</span>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {new Date(viewOrder.created_at).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </p>
                  {viewOrder.source_url && (
                    <div className="mt-1.5">
                      <a
                        href={viewOrder.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline bg-primary/5 border border-primary/20 rounded px-2 py-0.5"
                      >
                        <Globe className="size-3" />
                        <span>View Origin Page ↗</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* Billed To & Status */}
              <div className="grid grid-cols-2 gap-4 text-xs bg-muted/30 p-3 rounded-lg border">
                <div>
                  <span className="font-bold text-muted-foreground uppercase text-[10px] block mb-1">
                    Billed To
                  </span>
                  <div className="font-bold text-foreground text-sm">{viewOrder.customer_name}</div>
                  <div className="text-muted-foreground">{viewOrder.customer_email}</div>
                  {viewOrder.customer_phone && (
                    <div className="text-muted-foreground">{viewOrder.customer_phone}</div>
                  )}
                  {viewOrder.shipping_address && (
                    <div className="text-muted-foreground mt-1 flex items-start gap-1">
                      <MapPin className="size-3 shrink-0 mt-0.5 text-primary" />
                      <span>{viewOrder.shipping_address}</span>
                    </div>
                  )}
                </div>

                <div className="text-right">
                  <span className="font-bold text-muted-foreground uppercase text-[10px] block mb-1">
                    Payment Details
                  </span>
                  <div className="font-bold text-emerald-600 text-sm">{viewOrder.payment_status}</div>
                  <div className="text-muted-foreground">{viewOrder.payment_method}</div>
                  <div className="mt-1">
                    <Badge variant="outline" className="text-[10px] font-bold">
                      {viewOrder.fulfillment_status}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-muted/50 font-bold border-b text-muted-foreground">
                      <th className="p-2.5 pl-3">Item Description</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-right">Price</th>
                      <th className="p-2.5 text-right pr-3">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {viewOrder.items && viewOrder.items.length > 0 ? (
                      viewOrder.items.map((item, i) => (
                        <tr key={i}>
                          <td className="p-2.5 pl-3 font-medium text-foreground">
                            {item.product_name}
                            {item.product_code && (
                              <span className="text-[10px] font-mono text-muted-foreground ml-1.5">
                                ({item.product_code})
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-center">{item.quantity}</td>
                          <td className="p-2.5 text-right font-mono">{formatCurrency(Number(item.unit_price))}</td>
                          <td className="p-2.5 text-right pr-3 font-mono font-bold text-foreground">
                            {formatCurrency(Number(item.total_price))}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td className="p-2.5 pl-3 font-medium text-foreground">
                          {viewOrder.items_summary || "General Store Merchandise"}
                        </td>
                        <td className="p-2.5 text-center">1</td>
                        <td className="p-2.5 text-right font-mono">{formatCurrency(Number(viewOrder.total_amount))}</td>
                        <td className="p-2.5 text-right pr-3 font-mono font-bold text-foreground">
                          {formatCurrency(Number(viewOrder.total_amount))}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Totals Summary */}
              <div className="flex justify-end pt-1">
                <div className="w-56 space-y-1 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Subtotal:</span>
                    <span className="font-mono">{formatCurrency(Number(viewOrder.subtotal_amount || viewOrder.total_amount))}</span>
                  </div>
                  {Number(viewOrder.discount_amount) > 0 && (
                    <div className="flex justify-between text-emerald-600">
                      <span>Discount:</span>
                      <span className="font-mono">- {formatCurrency(Number(viewOrder.discount_amount))}</span>
                    </div>
                  )}
                  {Number(viewOrder.tax_amount) > 0 && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>Tax / GST:</span>
                      <span className="font-mono">+ {formatCurrency(Number(viewOrder.tax_amount))}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t pt-1.5 font-bold text-foreground text-sm">
                    <span>Total Paid:</span>
                    <span className="font-black text-primary font-mono">{formatCurrency(Number(viewOrder.total_amount))}</span>
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <DialogFooter className="pt-2 border-t flex-wrap gap-2">
                {viewOrder?.id && (
                  <OpenSalesChatButton
                    sourceType="order"
                    sourceId={viewOrder.id}
                    label="Open Work Chat"
                    className="h-8 text-xs font-bold"
                  />
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.print()}
                  className="gap-1.5 text-xs font-bold"
                >
                  <Printer className="size-3.5" /> Print Receipt
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setViewOrder(null)}
                  className="text-xs font-bold"
                >
                  Close
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* UPDATE STATUS MODAL */}
      <Dialog open={Boolean(statusModalOrder)} onOpenChange={(open) => !open && setStatusModalOrder(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Truck className="size-4 text-primary" />
              Update Order Status ({statusModalOrder?.order_number})
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div>
              <Label className="text-xs font-bold">Payment Status</Label>
              <Select value={editPaymentStatus} onValueChange={setEditPaymentStatus}>
                <SelectTrigger className="h-9 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Paid">Paid</SelectItem>
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Failed">Failed</SelectItem>
                  <SelectItem value="Refunded">Refunded</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-bold">Fulfillment Status</Label>
              <Select value={editFulfillmentStatus} onValueChange={setEditFulfillmentStatus}>
                <SelectTrigger className="h-9 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Received">Received (Pending Accept)</SelectItem>
                  <SelectItem value="Confirmed">Confirmed (Accepted)</SelectItem>
                  <SelectItem value="Processing">Processing</SelectItem>
                  <SelectItem value="Ready for Pickup">Ready for Pickup</SelectItem>
                  <SelectItem value="Shipped">Shipped</SelectItem>
                  <SelectItem value="Delivered">Delivered</SelectItem>
                  <SelectItem value="Cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-bold">Order Notes / Tracking Details</Label>
              <Input
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="e.g. Courier tracking ID, receipt remarks"
                className="h-9 text-xs mt-1"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setStatusModalOrder(null)}
              disabled={updatingStatus}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleUpdateStatus}
              disabled={updatingStatus}
              className="gap-1.5 font-bold"
            >
              {updatingStatus && <Loader2 className="size-3.5 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
