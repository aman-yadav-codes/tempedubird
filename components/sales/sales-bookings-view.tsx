"use client";

import React, { useCallback, useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarCheck2,
  Search,
  Filter,
  RefreshCw,
  Building2,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  IndianRupee,
  User,
  Phone,
  Mail,
  MoreVertical,
  MoreHorizontal,
  Eye,
  Check,
  AlertCircle,
  ExternalLink,
  Store,
  Globe,
  Plus,
  Loader2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OpenSalesChatButton } from "@/components/sales/open-sales-chat-button";
import { SalesDirectionTabs, type SalesDirectionFilter } from "@/components/sales/sales-direction-tabs";
import { BookingsCalendarBoard } from "@/components/sales/bookings-calendar-board";
import { Textarea } from "@/components/ui/textarea";
import { isCustomerUser, isPlatformAdminUser, isPortalUserWithoutBusiness } from "@/lib/auth/permissions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuthStore } from "@/store";
import { toast } from "sonner";

interface Booking {
  id: number;
  booking_number: string;
  customer_name: string;
  customer_email?: string;
  customer_phone?: string;
  service_name: string;
  vertical_type?: string;
  booking_date: string;
  check_out_date?: string | null;
  booking_time?: string;
  booking_mode?: string | null;
  guests_or_attendees?: number | null;
  notes?: string;
  status: string;
  total_price: number;
  payment_status: string;
  payment_method?: string;
  created_at: string;
  business_name?: string;
  business_city?: string;
  business_phone?: string;
  professional_name?: string;
  institution_name?: string;
  store_name?: string;
  seller_name?: string;
  buyer_user_name?: string | null;
  buyer_user_email?: string | null;
  buyer_business_id?: number | null;
  buyer_business_name?: string | null;
  source_url?: string;
  direction?: "received" | "sent";
  is_seller?: boolean;
}

const BOOKING_VERTICAL_LABELS: Record<string, string> = {
  service: "Service",
  consultation: "Consultation",
  meeting: "Meeting Request",
  product: "Product Order",
  vehicle: "Test Drive",
  property: "Site Visit",
  event: "Event",
  room: "Room Stay",
  course: "Course / Admission",
  job: "Job Application",
};

interface SalesBookingsViewProps {
  scope?: "admin" | "workspace";
}

export function SalesBookingsView({ scope = "admin" }: SalesBookingsViewProps) {
  const pathname = usePathname();
  const { user, accessToken } = useAuthStore();
  const isPlatformAdmin = isPlatformAdminUser(user);
  const calendarHref = useMemo(() => {
    if (pathname?.startsWith("/platformadmin")) return "/platformadmin/sales/bookings/calendar";
    if (pathname?.startsWith("/workspace") || scope === "workspace") return "/workspace/sales/bookings/calendar";
    return "/admin/sales/bookings/calendar";
  }, [pathname, scope]);
  const isCustomerOnly = Boolean(
    user && !isPlatformAdmin && (isPortalUserWithoutBusiness(user) || isCustomerUser(user))
  );
  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [directionFilter, setDirectionFilter] = useState<SalesDirectionFilter>(
    scope === "workspace" ? "received" : isCustomerOnly ? "sent" : "all"
  );
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [updatingBookingId, setUpdatingBookingId] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"table" | "calendar">("table");

  useEffect(() => {
    if (isCustomerOnly) {
      setDirectionFilter("sent");
    }
  }, [isCustomerOnly]);

  // Add Booking modal states matching service_bookings columns
  const [createOpen, setCreateOpen] = useState(false);
  const [creatingBooking, setCreatingBooking] = useState(false);
  const [formCustomerName, setFormCustomerName] = useState("");
  const [formCustomerPhone, setFormCustomerPhone] = useState("");
  const [formCustomerEmail, setFormCustomerEmail] = useState("");
  const [formVerticalType, setFormVerticalType] = useState("service");
  const [formServiceName, setFormServiceName] = useState("");
  const [formBookingDate, setFormBookingDate] = useState("");
  const [formCheckOutDate, setFormCheckOutDate] = useState("");
  const [formBookingTime, setFormBookingTime] = useState("");
  const [formBookingMode, setFormBookingMode] = useState("In-Person / Venue");
  const [formGuests, setFormGuests] = useState("1");
  const [formTotalPrice, setFormTotalPrice] = useState("");
  const [formStatus, setFormStatus] = useState("pending");
  const [formPaymentStatus, setFormPaymentStatus] = useState("pending");
  const [formPaymentMethod, setFormPaymentMethod] = useState("Pay at Venue / Appointment");
  const [formNotes, setFormNotes] = useState("");

  const endpoint = scope === "workspace" ? "/api/business/bookings" : "/api/admin/sales/bookings";

  const authHeaders = useMemo(() => {
    const headers: Record<string, string> = {};
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    return headers;
  }, [accessToken]);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${endpoint}?direction=${directionFilter}`, { headers: authHeaders });
      const json = await res.json();
      if (res.ok && json.bookings) {
        setBookings(json.bookings);
      } else {
        setBookings([]);
      }
    } catch {
      toast.error("Failed to load bookings");
    } finally {
      setLoading(false);
    }
  }, [endpoint, authHeaders, directionFilter]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    const run = async () => {
      if (!active) return;
      await loadBookings();
    };
    void run();
    return () => {
      active = false;
    };
  }, [accessToken, loadBookings]);

  const resetCreateForm = () => {
    setFormCustomerName("");
    setFormCustomerPhone("");
    setFormCustomerEmail("");
    setFormVerticalType("service");
    setFormServiceName("");
    setFormBookingDate("");
    setFormCheckOutDate("");
    setFormBookingTime("");
    setFormBookingMode("In-Person / Venue");
    setFormGuests("1");
    setFormTotalPrice("");
    setFormStatus("pending");
    setFormPaymentStatus("pending");
    setFormPaymentMethod("Pay at Venue / Appointment");
    setFormNotes("");
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCustomerName.trim() || !formServiceName.trim()) {
      toast.error("Customer name and service / booking item name are required");
      return;
    }

    setCreatingBooking(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          customer_name: formCustomerName.trim(),
          customer_phone: formCustomerPhone.trim() || null,
          customer_email: formCustomerEmail.trim() || null,
          vertical_type: formVerticalType,
          service_name: formServiceName.trim(),
          booking_date: formBookingDate || null,
          check_out_date: formCheckOutDate || null,
          booking_time: formBookingTime.trim() || null,
          booking_mode: formBookingMode.trim() || null,
          guests_or_attendees: formGuests ? Number(formGuests) : null,
          total_price: formTotalPrice ? Number(formTotalPrice) : 0,
          status: formStatus,
          payment_status: formPaymentStatus,
          payment_method: formPaymentMethod,
          notes: formNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to add booking");
      }
      toast.success("Booking added successfully");
      setCreateOpen(false);
      resetCreateForm();
      loadBookings();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add booking");
    } finally {
      setCreatingBooking(false);
    }
  };

  const handleUpdateStatus = async (status: string, targetBooking?: Booking) => {
    const booking = targetBooking || selectedBooking;
    if (!booking) return;
    setUpdatingStatus(true);
    setUpdatingBookingId(booking.id);
    try {
      const targetEndpoint =
        booking.direction === "sent" && booking.is_seller === false
          ? "/api/customer/bookings"
          : endpoint;
      const res = await fetch(targetEndpoint, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ id: booking.id, status }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(`Booking status marked as ${status}`);
        if (!targetBooking || selectedBooking?.id === booking.id) {
          setSelectedBooking(null);
        }
        loadBookings();
      } else {
        toast.error(data.error || "Failed to update booking status");
      }
    } catch {
      toast.error("Network error while updating status");
    } finally {
      setUpdatingStatus(false);
      setUpdatingBookingId(null);
    }
  };

  const filtered = useMemo(() => {
    return bookings.filter((b) => {
      const q = search.toLowerCase();
      const matchSearch =
        (b.booking_number || "").toLowerCase().includes(q) ||
        (b.customer_name || "").toLowerCase().includes(q) ||
        (b.customer_phone || "").toLowerCase().includes(q) ||
        (b.service_name || "").toLowerCase().includes(q) ||
        (b.business_name || "").toLowerCase().includes(q);

      const matchStatus = statusFilter === "all" || b.status.toLowerCase() === statusFilter.toLowerCase();
      return matchSearch && matchStatus;
    });
  }, [bookings, search, statusFilter]);

  const stats = useMemo(() => {
    const total = bookings.length;
    const confirmed = bookings.filter((b) => b.status === "confirmed").length;
    const pending = bookings.filter((b) => b.status === "pending").length;
    const completed = bookings.filter((b) => b.status === "completed").length;
    const revenue = bookings.reduce((sum, b) => sum + (Number(b.total_price) || 0), 0);
    return { total, confirmed, pending, completed, revenue };
  }, [bookings]);

  const getStatusBadge = (status: string) => {
    const s = (status || "").toLowerCase();
    if (s === "confirmed") {
      return (
        <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-xs gap-1">
          <CheckCircle2 className="size-3" /> Confirmed
        </Badge>
      );
    }
    if (s === "pending") {
      return (
        <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20 text-xs gap-1">
          <Clock className="size-3" /> Pending
        </Badge>
      );
    }
    if (s === "completed") {
      return (
        <Badge variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-500/20 text-xs gap-1">
          <CheckCircle2 className="size-3" /> Completed
        </Badge>
      );
    }
    if (s === "cancelled") {
      return (
        <Badge variant="outline" className="bg-rose-500/10 text-rose-600 border-rose-500/20 text-xs gap-1">
          <XCircle className="size-3" /> Cancelled
        </Badge>
      );
    }
    return <Badge variant="outline" className="text-xs">{status}</Badge>;
  };

  const renderStatusOrActions = (item: Booking, isIncoming: boolean) => {
    const isPending = (item.status || "").toLowerCase() === "pending";
    if (!isPending) return getStatusBadge(item.status);

    const isRowUpdating = updatingBookingId === item.id;
    if (isRowUpdating) {
      return <Loader2 className="size-4 animate-spin text-muted-foreground" />;
    }

    return (
      <div className="inline-flex items-center gap-1.5">
        {isIncoming && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            title="Confirm booking"
            aria-label="Confirm booking"
            disabled={updatingStatus}
            onClick={(e) => {
              e.stopPropagation();
              handleUpdateStatus("confirmed", item);
            }}
            className="size-7 rounded-full border-emerald-500/40 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 cursor-pointer"
          >
            <CheckCircle2 className="size-4" />
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="icon"
          title="Cancel booking"
          aria-label="Cancel booking"
          disabled={updatingStatus}
          onClick={(e) => {
            e.stopPropagation();
            handleUpdateStatus("cancelled", item);
          }}
          className="size-7 rounded-full border-rose-500/40 bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
        >
          <XCircle className="size-4" />
        </Button>
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <CalendarCheck2 className="size-5 text-primary" />{" "}
            {isCustomerOnly ? "My Bookings & Appointments" : "Service Bookings & Appointments"}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isCustomerOnly
              ? "View all your scheduled service bookings, appointments, and calendar dates."
              : scope === "admin"
              ? "Oversee all customer service bookings, appointments, and consultations across Varanasi businesses."
              : "Manage incoming customer bookings, appointments, and schedules for your business."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isCustomerOnly && (
            <>
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-9 text-xs gap-1.5 font-semibold"
              >
                <Link href={calendarHref.replace(/\/sales\/bookings\/calendar$/, "/company?tab=working-hours")}>
                  <span>Booking Slot Configuration</span>
                </Link>
              </Button>
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-9 text-xs gap-1.5 border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800 font-semibold"
              >
                <Link href={calendarHref}>
                  <Calendar className="size-3.5" />
                  <span>Calendar</span>
                </Link>
              </Button>
            </>
          )}
          {!isCustomerOnly && !isPlatformAdmin && (
            <Button
              size="sm"
              onClick={() => setCreateOpen(true)}
              className="h-9 text-xs bg-rose-600 hover:bg-rose-700 text-white"
            >
              <Plus className="size-3.5 mr-1.5" /> Add Booking
            </Button>
          )}
        </div>
      </div>

      {!isCustomerOnly && (
        <SalesDirectionTabs
          value={directionFilter}
          onChange={setDirectionFilter}
          receivedLabel="Bookings Received"
          sentLabel="Booked / Sent"
        />
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="rounded-xl border shadow-2xs p-3.5">
          <span className="text-[11px] font-semibold text-muted-foreground block">Total Bookings</span>
          <span className="text-xl font-extrabold text-foreground">{stats.total}</span>
        </Card>
        <Card className="rounded-xl border shadow-2xs p-3.5">
          <span className="text-[11px] font-semibold text-amber-600 block">Pending Confirmation</span>
          <span className="text-xl font-extrabold text-amber-600">{stats.pending}</span>
        </Card>
        <Card className="rounded-xl border shadow-2xs p-3.5">
          <span className="text-[11px] font-semibold text-emerald-600 block">Confirmed Appointments</span>
          <span className="text-xl font-extrabold text-emerald-600">{stats.confirmed}</span>
        </Card>
        <Card className="rounded-xl border shadow-2xs p-3.5">
          <span className="text-[11px] font-semibold text-primary block">Total Value</span>
          <span className="text-xl font-extrabold text-primary">₹{stats.revenue.toLocaleString("en-IN")}</span>
        </Card>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Search booking #, customer, phone, or service..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-xs h-9"
          />
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={viewMode === "calendar" ? "default" : "outline"}
            onClick={() => setViewMode((v) => (v === "calendar" ? "table" : "calendar"))}
            className="h-9 text-xs gap-1.5"
          >
            <Calendar className="size-3.5" />
            <span>{viewMode === "calendar" ? "Show Table" : "Show on Calendar"}</span>
          </Button>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36 text-xs h-9">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="confirmed">Confirmed</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {viewMode === "calendar" && !loading ? (
        <BookingsCalendarBoard
          bookings={filtered}
          onSelectBooking={(b) => setSelectedBooking(b as Booking)}
          onAddBookingOnDate={(isoDate) => {
            resetCreateForm();
            setFormBookingDate(isoDate);
            setCreateOpen(true);
          }}
        />
      ) : (
      /* Bookings Table */
      <Card className="rounded-xl border shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-xs text-muted-foreground">
            <RefreshCw className="size-5 animate-spin mx-auto mb-2 text-primary" />
            Loading service bookings...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-muted-foreground">
            <CalendarCheck2 className="size-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm font-semibold text-foreground">No bookings found</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              When customers book appointments or service consultations, they will appear here.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-border">
              {filtered.map((item) => {
                const isIncoming = item.direction ? item.direction !== "sent" : item.is_seller !== false;
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 space-y-2 transition-colors ${
                      isIncoming
                        ? "bg-emerald-50/75 hover:bg-emerald-100/80 dark:bg-emerald-950/25 dark:hover:bg-emerald-950/40"
                        : "bg-rose-50/75 hover:bg-rose-100/80 dark:bg-rose-950/25 dark:hover:bg-rose-950/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-xs font-bold text-primary block truncate">
                          {item.booking_number}
                        </span>
                        <span className="text-xs font-semibold text-foreground block mt-0.5">
                          {item.service_name}
                        </span>
                      </div>
                      {renderStatusOrActions(item, isIncoming)}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">
                        {item.store_name || item.business_name || item.professional_name || "—"}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs bg-background/80"
                          onClick={() => setSelectedBooking(item)}
                        >
                          <Eye className="size-3.5 mr-1" /> View Details
                        </Button>
                        <OpenSalesChatButton
                          sourceType="booking"
                          sourceId={item.id}
                          size="sm"
                          variant="outline"
                          label="Chat"
                          className="h-7 px-2.5 text-xs bg-background/80"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop & Tablet Responsive Table */}
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="text-xs font-semibold whitespace-nowrap">Booking #</TableHead>
                    <TableHead className="text-xs font-semibold">Service Name</TableHead>
                    <TableHead className="text-xs font-semibold">Seller &amp; Store</TableHead>
                    <TableHead className="text-xs font-semibold whitespace-nowrap">Status</TableHead>
                    <TableHead className="text-xs font-semibold text-right whitespace-nowrap">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((item) => {
                    const isIncoming = item.direction ? item.direction !== "sent" : item.is_seller !== false;
                    return (
                      <TableRow
                        key={item.id}
                        className={`transition-colors ${
                          isIncoming
                            ? "bg-emerald-50/75 hover:bg-emerald-100/80 dark:bg-emerald-950/25 dark:hover:bg-emerald-950/40"
                            : "bg-rose-50/75 hover:bg-rose-100/80 dark:bg-rose-950/25 dark:hover:bg-rose-950/40"
                        }`}
                      >
                        <TableCell className="font-mono text-xs font-semibold text-primary whitespace-nowrap">
                          {item.booking_number}
                        </TableCell>
                        <TableCell className="text-xs font-medium">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{item.service_name}</span>
                            {item.vertical_type && (
                              <Badge variant="secondary" className="text-[10px] font-semibold">
                                {BOOKING_VERTICAL_LABELS[item.vertical_type] || item.vertical_type}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="flex items-center gap-1.5 font-bold text-foreground">
                            <Store className="size-3.5 text-primary shrink-0" />
                            <span className="truncate max-w-[180px]">{item.store_name || item.business_name || item.professional_name || "—"}</span>
                          </div>
                          <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
                            <User className="size-3 shrink-0" />
                            <span className="truncate max-w-[180px]">Seller: {item.seller_name || "Business Owner"}</span>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{renderStatusOrActions(item, isIncoming)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="size-8 cursor-pointer" title="Actions" aria-label="Actions">
                                <MoreHorizontal className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-64">
                              <DropdownMenuLabel className="text-[11px] font-normal space-y-1 py-1.5">
                                <div className="font-semibold text-foreground truncate">
                                  Customer: {item.customer_name || "—"}
                                </div>
                                {(item.customer_phone || item.customer_email) && (
                                  <div className="text-[10px] text-muted-foreground truncate">
                                    {[item.customer_phone, item.customer_email].filter(Boolean).join(" • ")}
                                  </div>
                                )}
                                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                                  <span className="text-muted-foreground">
                                    {item.booking_date ? String(item.booking_date).slice(0, 10) : "TBD"}
                                    {item.booking_time ? ` • ${item.booking_time}` : ""}
                                  </span>
                                  <span className="font-bold text-foreground shrink-0">
                                    {item.total_price ? `₹${Number(item.total_price).toLocaleString("en-IN")}` : "Free"}
                                  </span>
                                </div>
                              </DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setSelectedBooking(item)}
                                className="text-xs cursor-pointer"
                              >
                                <Eye className="size-3.5 mr-2 text-primary" />
                                View Details
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={(e) => e.preventDefault()}
                                className="p-0 focus:bg-accent"
                              >
                                <OpenSalesChatButton
                                  sourceType="booking"
                                  sourceId={item.id}
                                  size="sm"
                                  variant="ghost"
                                  label="Chat"
                                  className="w-full justify-start h-8 px-2 text-xs font-normal rounded-sm"
                                />
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </Card>
      )}

      {/* Booking Details & Status Management Dialog */}
      <Dialog open={Boolean(selectedBooking)} onOpenChange={(open) => !open && setSelectedBooking(null)}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-md p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CalendarCheck2 className="size-4 text-primary" /> Booking #{selectedBooking?.booking_number}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Review booking details and update appointment confirmation status.
            </DialogDescription>
          </DialogHeader>

          {selectedBooking && (
            <div className="space-y-3.5 text-xs">
              <div className="p-3 rounded-lg bg-muted/50 border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground text-sm">{selectedBooking.service_name}</span>
                  {getStatusBadge(selectedBooking.status)}
                </div>
                <div className="flex items-center justify-between gap-2 text-muted-foreground pt-1 border-t border-border/40">
                  <div className="flex items-center gap-1.5">
                    <Store className="size-3.5 text-primary shrink-0" />
                    <span className="font-bold text-foreground">{selectedBooking.store_name || selectedBooking.business_name || selectedBooking.professional_name || "Provider"}</span>
                    <span className="text-[11px] text-muted-foreground">· Seller: {selectedBooking.seller_name || "Business Owner"}</span>
                  </div>
                  {selectedBooking.source_url && (
                    <a
                      href={selectedBooking.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline shrink-0"
                    >
                      <Globe className="size-3" />
                      <span>View Page ↗</span>
                    </a>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-lg border bg-card space-y-2">
                <span className="text-[11px] font-semibold text-muted-foreground block">Customer Information</span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Name:</span>
                    <span className="font-semibold text-foreground">{selectedBooking.customer_name}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Phone:</span>
                    <span className="font-medium text-foreground">{selectedBooking.customer_phone || "—"}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-muted-foreground block text-[11px]">Email:</span>
                    <span className="font-medium text-foreground">{selectedBooking.customer_email || "—"}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 p-3 rounded-lg border bg-card">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Scheduled Date:</span>
                  <span className="font-medium text-foreground">
                    {selectedBooking.booking_date ? String(selectedBooking.booking_date).slice(0, 10) : "TBD"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Time Slot:</span>
                  <span className="font-medium text-foreground">{selectedBooking.booking_time || "Flexible"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Total Fee:</span>
                  <span className="font-bold text-foreground">
                    {selectedBooking.total_price ? `₹${Number(selectedBooking.total_price).toLocaleString("en-IN")}` : "Free"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Payment Mode:</span>
                  <span className="font-medium text-foreground uppercase">{selectedBooking.payment_status || "Pending"}</span>
                </div>
              </div>

              {selectedBooking.notes && (
                <div className="p-2.5 rounded-lg border bg-muted/40">
                  <span className="text-muted-foreground block text-[11px] font-semibold">Customer Notes:</span>
                  <p className="mt-0.5 text-foreground">{selectedBooking.notes}</p>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="pt-3 flex flex-wrap gap-2 items-center justify-between border-t">
            <div className="flex items-center gap-1.5 flex-wrap">
              {selectedBooking?.is_seller !== false && selectedBooking?.direction !== "sent" ? (
                <>
                  <Button
                    size="sm"
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => handleUpdateStatus("confirmed")}
                    disabled={updatingStatus}
                  >
                    Confirm
                  </Button>
                  <Button
                    size="sm"
                    className="text-xs bg-blue-600 hover:bg-blue-700 text-white"
                    onClick={() => handleUpdateStatus("completed")}
                    disabled={updatingStatus}
                  >
                    Complete
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="text-xs"
                    onClick={() => handleUpdateStatus("cancelled")}
                    disabled={updatingStatus}
                  >
                    Cancel
                  </Button>
                </>
              ) : selectedBooking && selectedBooking.status !== "cancelled" && selectedBooking.status !== "completed" ? (
                <Button
                  size="sm"
                  variant="destructive"
                  className="text-xs"
                  onClick={() => handleUpdateStatus("cancelled")}
                  disabled={updatingStatus}
                >
                  Cancel Booking
                </Button>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5">
              {selectedBooking?.id && (
                <OpenSalesChatButton
                  sourceType="booking"
                  sourceId={selectedBooking.id}
                  label="Open Chat"
                  className="h-8 text-xs"
                />
              )}
              <Button
                variant="outline"
                size="sm"
                className="text-xs"
                onClick={() => setSelectedBooking(null)}
              >
                Close
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Add Booking Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CalendarCheck2 className="size-4 text-primary" />
              Add New Booking
            </DialogTitle>
            <DialogDescription className="text-xs">
              Create a booking or appointment record directly in your bookings table.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateBooking} className="space-y-4 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Customer Name *</label>
                <Input
                  value={formCustomerName}
                  onChange={(e) => setFormCustomerName(e.target.value)}
                  placeholder="e.g. Rahul Verma"
                  className="text-xs h-9"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Customer Phone</label>
                <Input
                  type="tel"
                  value={formCustomerPhone}
                  onChange={(e) => setFormCustomerPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Customer Email</label>
                <Input
                  type="email"
                  value={formCustomerEmail}
                  onChange={(e) => setFormCustomerEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Booking Type</label>
                <Select value={formVerticalType} onValueChange={setFormVerticalType}>
                  <SelectTrigger className="w-full text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(BOOKING_VERTICAL_LABELS).map(([val, label]) => (
                      <SelectItem key={val} value={val} className="text-xs">
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-foreground">Service / Appointment Item *</label>
                <Input
                  value={formServiceName}
                  onChange={(e) => setFormServiceName(e.target.value)}
                  placeholder="e.g. Career Counseling Session / Deluxe Room / Site Visit"
                  className="text-xs h-9"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Booking / Check-in Date</label>
                <Input
                  type="date"
                  value={formBookingDate}
                  onChange={(e) => setFormBookingDate(e.target.value)}
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Check-out / End Date (Optional)</label>
                <Input
                  type="date"
                  value={formCheckOutDate}
                  onChange={(e) => setFormCheckOutDate(e.target.value)}
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Time Slot</label>
                <Input
                  value={formBookingTime}
                  onChange={(e) => setFormBookingTime(e.target.value)}
                  placeholder="e.g. 10:30 AM - 11:30 AM"
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Booking Mode</label>
                <Select value={formBookingMode} onValueChange={setFormBookingMode}>
                  <SelectTrigger className="w-full text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="In-Person / Venue" className="text-xs">In-Person / Venue</SelectItem>
                    <SelectItem value="Online / Virtual" className="text-xs">Online / Virtual</SelectItem>
                    <SelectItem value="Home Visit" className="text-xs">Home Visit</SelectItem>
                    <SelectItem value="Phone Consultation" className="text-xs">Phone Consultation</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Guests / Attendees</label>
                <Input
                  type="number"
                  min="1"
                  value={formGuests}
                  onChange={(e) => setFormGuests(e.target.value)}
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Total Price (₹)</label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formTotalPrice}
                  onChange={(e) => setFormTotalPrice(e.target.value)}
                  placeholder="0.00"
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Booking Status</label>
                <Select value={formStatus} onValueChange={setFormStatus}>
                  <SelectTrigger className="w-full text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending" className="text-xs">Pending</SelectItem>
                    <SelectItem value="confirmed" className="text-xs">Confirmed</SelectItem>
                    <SelectItem value="completed" className="text-xs">Completed</SelectItem>
                    <SelectItem value="cancelled" className="text-xs">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Payment Status</label>
                <Select value={formPaymentStatus} onValueChange={setFormPaymentStatus}>
                  <SelectTrigger className="w-full text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending" className="text-xs">Pending</SelectItem>
                    <SelectItem value="paid" className="text-xs">Paid</SelectItem>
                    <SelectItem value="partial" className="text-xs">Partial</SelectItem>
                    <SelectItem value="refunded" className="text-xs">Refunded</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-foreground">Payment Method</label>
                <Select value={formPaymentMethod} onValueChange={setFormPaymentMethod}>
                  <SelectTrigger className="w-full text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Pay at Venue / Appointment" className="text-xs">Pay at Venue / Appointment</SelectItem>
                    <SelectItem value="Cash" className="text-xs">Cash</SelectItem>
                    <SelectItem value="UPI" className="text-xs">UPI</SelectItem>
                    <SelectItem value="Card" className="text-xs">Card</SelectItem>
                    <SelectItem value="Online Payment" className="text-xs">Online Payment</SelectItem>
                    <SelectItem value="Bank Transfer" className="text-xs">Bank Transfer</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-foreground">Notes / Special Requests</label>
                <Textarea
                  rows={3}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Additional details, address, or appointment instructions..."
                  className="text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-2 border-t gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-xs"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={creatingBooking}
                className="text-xs bg-rose-600 hover:bg-rose-700 text-white"
              >
                {creatingBooking && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
                Save Booking
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
