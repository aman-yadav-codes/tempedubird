"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  SlidersHorizontal,
  User,
  Users,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { BookingsCalendarBoard, type CalendarBookingItem } from "@/components/sales/bookings-calendar-board";
import { SalesDirectionTabs, type SalesDirectionFilter } from "@/components/sales/sales-direction-tabs";
import { OpenSalesChatButton } from "@/components/sales/open-sales-chat-button";
import { useAuthStore } from "@/store";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { ALLOWED_SLOT_DURATION_OPTIONS, generateTimeSlots } from "@/lib/db/booking-slot-settings";
import { toast } from "sonner";

interface BookingDetail extends CalendarBookingItem {
  booking_mode?: string | null;
  guests_or_attendees?: number | null;
  notes?: string;
  payment_status?: string;
  payment_method?: string;
  created_at?: string;
  business_city?: string;
  business_phone?: string;
  institution_name?: string;
  is_seller?: boolean;
}

interface BookingsCalendarManagementPageProps {
  scope?: "admin" | "workspace";
}

function formatHourLabel(h: number): string {
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:00 ${period}`;
}

export function BookingsCalendarManagementPage({ scope = "workspace" }: BookingsCalendarManagementPageProps) {
  const pathname = usePathname();
  const { user, accessToken } = useAuthStore();
  const isPlatformAdmin = isPlatformAdminUser(user);

  const bookingsBasePath = useMemo(() => {
    if (pathname?.startsWith("/platformadmin")) return "/platformadmin/sales/bookings";
    if (pathname?.startsWith("/workspace") || scope === "workspace") return "/workspace/sales/bookings";
    return "/admin/sales/bookings";
  }, [pathname, scope]);

  const endpoint = scope === "workspace" ? "/api/business/bookings" : "/api/admin/sales/bookings";

  const authHeaders = useMemo(() => {
    const h: Record<string, string> = {};
    if (accessToken) h.Authorization = `Bearer ${accessToken}`;
    return h;
  }, [accessToken]);

  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState<BookingDetail[]>([]);
  const [directionFilter, setDirectionFilter] = useState<SalesDirectionFilter>(
    scope === "workspace" ? "received" : "all"
  );
  const [typeFilter, setTypeFilter] = useState<"all" | "service" | "meeting" | "consultation" | "other">("all");
  const [search, setSearch] = useState("");
  const [selectedBooking, setSelectedBooking] = useState<BookingDetail | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Slot Settings State (beside the calendar)
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [slotDurationMinutes, setSlotDurationMinutes] = useState<number>(60);
  const [maxBookingsPerSlot, setMaxBookingsPerSlot] = useState<number>(1);
  const [startHour, setStartHour] = useState<number>(9);
  const [endHour, setEndHour] = useState<number>(19);

  // Quick Add Booking modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creatingBooking, setCreatingBooking] = useState(false);
  const [formCustomerName, setFormCustomerName] = useState("");
  const [formCustomerPhone, setFormCustomerPhone] = useState("");
  const [formCustomerEmail, setFormCustomerEmail] = useState("");
  const [formVerticalType, setFormVerticalType] = useState("service");
  const [formServiceName, setFormServiceName] = useState("");
  const [formBookingDate, setFormBookingDate] = useState("");
  const [formBookingTime, setFormBookingTime] = useState("");
  const [formTotalPrice, setFormTotalPrice] = useState("");
  const [formNotes, setFormNotes] = useState("");

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${endpoint}?direction=${directionFilter}`, {
        headers: authHeaders,
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok && Array.isArray(json.bookings)) {
        setBookings(json.bookings);
      } else {
        setBookings([]);
      }
    } catch {
      toast.error("Failed to load calendar bookings");
    } finally {
      setLoading(false);
    }
  }, [endpoint, directionFilter, authHeaders]);

  const loadSlotSettings = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const res = await fetch("/api/business/booking-settings", {
        headers: authHeaders,
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok && json.settings) {
        setSlotDurationMinutes(Number(json.settings.slot_duration_minutes) || 60);
        setMaxBookingsPerSlot(Math.max(1, Number(json.settings.max_bookings_per_slot) || 1));
        setStartHour(Number.isInteger(Number(json.settings.start_hour)) ? Number(json.settings.start_hour) : 9);
        setEndHour(Number.isInteger(Number(json.settings.end_hour)) ? Number(json.settings.end_hour) : 19);
      }
    } catch {
      // Keep sensible defaults if user has no scoped business yet
    } finally {
      setLoadingSettings(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (!accessToken) return;
    void loadBookings();
  }, [accessToken, loadBookings]);

  useEffect(() => {
    if (!accessToken) return;
    void loadSlotSettings();
  }, [accessToken, loadSlotSettings]);

  const previewSlots = useMemo(
    () =>
      generateTimeSlots({
        slot_duration_minutes: slotDurationMinutes,
        max_bookings_per_slot: maxBookingsPerSlot,
        start_hour: startHour,
        end_hour: endHour,
      }),
    [slotDurationMinutes, maxBookingsPerSlot, startHour, endHour]
  );

  const handleSaveSlotSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (maxBookingsPerSlot < 1) {
      toast.error("Maximum bookings per slot must be at least 1.");
      return;
    }
    if (slotDurationMinutes !== 1440 && endHour <= startHour) {
      toast.error("End time must be later than start time.");
      return;
    }
    setSavingSettings(true);
    try {
      const res = await fetch("/api/business/booking-settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          slot_duration_minutes: slotDurationMinutes,
          max_bookings_per_slot: maxBookingsPerSlot,
          start_hour: startHour,
          end_hour: endHour,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to save slot settings");
      }
      toast.success("Slot duration and max bookings per slot saved!");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save slot settings");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateStatus = async (status: string) => {
    if (!selectedBooking) return;
    setUpdatingStatus(true);
    try {
      const targetEndpoint =
        selectedBooking.direction === "sent" && selectedBooking.is_seller === false
          ? "/api/customer/bookings"
          : endpoint;
      const res = await fetch(targetEndpoint, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ id: selectedBooking.id, status }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(`Booking marked as ${status}`);
        setSelectedBooking(null);
        void loadBookings();
      } else {
        toast.error(data.error || "Failed to update booking status");
      }
    } catch {
      toast.error("Network error while updating status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCustomerName.trim() || !formServiceName.trim()) {
      toast.error("Customer name and service/meeting title are required");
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
          booking_time: formBookingTime.trim() || previewSlots[0] || null,
          total_price: formTotalPrice ? Number(formTotalPrice) : 0,
          notes: formNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create booking");
      toast.success("Booking added to calendar");
      setCreateOpen(false);
      setFormCustomerName("");
      setFormCustomerPhone("");
      setFormCustomerEmail("");
      setFormServiceName("");
      setFormBookingTime("");
      setFormTotalPrice("");
      setFormNotes("");
      void loadBookings();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to create booking");
    } finally {
      setCreatingBooking(false);
    }
  };

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      const vt = String(b.vertical_type || "service").toLowerCase();
      const sName = String(b.service_name || "").toLowerCase();
      const notes = String(b.notes || "").toLowerCase();
      const isMeeting = vt === "meeting" || sName.includes("meeting") || notes.includes("meeting");
      const isConsultation =
        vt === "consultation" || sName.includes("consultation") || notes.includes("consultation");

      if (typeFilter === "meeting" && !isMeeting) return false;
      if (typeFilter === "consultation" && !isConsultation) return false;
      if (typeFilter === "service" && (vt !== "service" || isMeeting || isConsultation)) return false;
      if (typeFilter === "other" && ["service", "meeting", "consultation"].includes(vt)) return false;

      if (!q) return true;
      return (
        String(b.booking_number || "").toLowerCase().includes(q) ||
        String(b.customer_name || "").toLowerCase().includes(q) ||
        String(b.customer_phone || "").toLowerCase().includes(q) ||
        sName.includes(q)
      );
    });
  }, [bookings, typeFilter, search]);

  const meetingAndConsultationCount = useMemo(
    () =>
      bookings.filter((b) => {
        const vt = String(b.vertical_type || "").toLowerCase();
        const text = `${b.service_name || ""} ${b.notes || ""}`.toLowerCase();
        return vt === "meeting" || vt === "consultation" || text.includes("meeting") || text.includes("consultation");
      }).length,
    [bookings]
  );

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="ghost" className="h-8 px-2 text-xs text-muted-foreground">
              <Link href={bookingsBasePath}>
                <ArrowLeft className="size-3.5 mr-1" />
                Back to Bookings
              </Link>
            </Button>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Calendar className="size-5 text-rose-600" />
            Bookings &amp; Meetings Calendar
          </h1>
          <p className="text-xs text-muted-foreground">
            View all scheduled bookings &amp; meeting requests and configure your storefront slot duration and booking capacity.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isPlatformAdmin && (
            <Button
              size="sm"
              onClick={() => setCreateOpen(true)}
              className="h-9 text-xs bg-rose-600 hover:bg-rose-700 text-white"
            >
              <Plus className="size-3.5 mr-1.5" /> Add Booking / Meeting
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void loadBookings();
              void loadSlotSettings();
            }}
            className="h-9 text-xs"
          >
            <RefreshCw className={`size-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {/* Direction + Type Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <SalesDirectionTabs
          value={directionFilter}
          onChange={setDirectionFilter}
          receivedLabel="Bookings & Meetings Received"
          sentLabel="Booked / Sent"
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bookings or meetings..."
              className="pl-8 h-8 text-xs"
            />
          </div>
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as typeof typeFilter)}>
            <SelectTrigger className="w-48 h-8 text-xs">
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All Bookings &amp; Meetings ({bookings.length})</SelectItem>
              <SelectItem value="meeting" className="text-xs">Meetings Requested</SelectItem>
              <SelectItem value="consultation" className="text-xs">Consultations</SelectItem>
              <SelectItem value="service" className="text-xs">Service Bookings</SelectItem>
              <SelectItem value="other" className="text-xs">Products / Visits / Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Main Split: Calendar (Left) + Slot Settings Beside Calendar (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-4">
          {loading ? (
            <Card className="rounded-xl border shadow-xs py-20 text-center text-xs text-muted-foreground">
              <Loader2 className="size-6 animate-spin mx-auto mb-2 text-primary" />
              Loading bookings &amp; meeting requests...
            </Card>
          ) : (
            <BookingsCalendarBoard
              bookings={filteredBookings}
              onSelectBooking={(b) => setSelectedBooking(b as BookingDetail)}
              onAddBookingOnDate={
                !isPlatformAdmin
                  ? (isoDate) => {
                      setFormBookingDate(isoDate);
                      setCreateOpen(true);
                    }
                  : undefined
              }
            />
          )}
        </div>

        {/* Right Side Beside Calendar: Summary */}
        <div className="xl:col-span-4 space-y-4">
          {false && (
          <Card className="rounded-xl border shadow-xs overflow-hidden">
            <CardHeader className="pb-3 border-b bg-muted/30">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <SlidersHorizontal className="size-4 text-rose-600" />
                <span>Booking Slot Configuration</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Choose the duration per booking slot and maximum bookings allowed in each slot.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-4">
              {loadingSettings ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Loading slot configuration...
                </div>
              ) : (
                <form onSubmit={handleSaveSlotSettings} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold flex items-center gap-1.5">
                      <Clock className="size-3.5 text-primary" />
                      Slot Duration per Booking
                    </Label>
                    <Select
                      value={String(slotDurationMinutes)}
                      onValueChange={(v) => setSlotDurationMinutes(Number(v))}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Choose slot duration" />
                      </SelectTrigger>
                      <SelectContent>
                        {ALLOWED_SLOT_DURATION_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={String(opt.value)} className="text-xs">
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="max-bookings-slot" className="text-xs font-bold flex items-center gap-1.5">
                      <Users className="size-3.5 text-primary" />
                      Max Bookings Allowed per Slot
                    </Label>
                    <Input
                      id="max-bookings-slot"
                      type="number"
                      min={1}
                      max={1000}
                      value={maxBookingsPerSlot}
                      onChange={(e) => setMaxBookingsPerSlot(Math.max(1, Number(e.target.value) || 1))}
                      className="h-9 text-xs"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Customers cannot book a slot once {maxBookingsPerSlot}{" "}
                      {maxBookingsPerSlot === 1 ? "booking is" : "bookings are"} placed in that time slot.
                    </p>
                  </div>

                  {slotDurationMinutes !== 1440 && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Start Time</Label>
                        <Select value={String(startHour)} onValueChange={(v) => setStartHour(Number(v))}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Array.from({ length: 16 }, (_, i) => i + 6).map((h) => (
                              <SelectItem key={h} value={String(h)} className="text-xs">
                                {formatHourLabel(h)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">End Time</Label>
                        <Select value={String(endHour)} onValueChange={(v) => setEndHour(Number(v))}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Array.from({ length: 15 }, (_, i) => i + 9)
                              .filter((h) => h > startHour)
                              .map((h) => (
                                <SelectItem key={h} value={String(h)} className="text-xs">
                                  {formatHourLabel(h)}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {/* Live Storefront Preview */}
                  <div className="rounded-xl border bg-muted/30 p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-foreground">Generated Daily Slots Preview</span>
                      <Badge variant="secondary" className="text-[10px]">
                        {previewSlots.length} {previewSlots.length === 1 ? "slot" : "slots"}/day
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {previewSlots.slice(0, 12).map((s) => (
                        <Badge key={s} variant="outline" className="text-[10px] font-medium bg-background">
                          {s}
                        </Badge>
                      ))}
                      {previewSlots.length > 12 && (
                        <Badge variant="outline" className="text-[10px] text-muted-foreground">
                          +{previewSlots.length - 12} more slots
                        </Badge>
                      )}
                    </div>
                  </div>

                  {!isPlatformAdmin && (
                    <Button
                      type="submit"
                      disabled={savingSettings}
                      className="w-full h-9 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white gap-1.5"
                    >
                      {savingSettings ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Save className="size-3.5" />
                      )}
                      <span>Save Slot Settings</span>
                    </Button>
                  )}
                </form>
              )}
            </CardContent>
          </Card>
          )}

          {/* Summary Card for Requested Meetings & Consultations */}
          <Card className="rounded-xl border shadow-xs">
            <CardHeader className="pb-2.5">
              <CardTitle className="text-sm font-bold flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <CalendarCheck2 className="size-4 text-primary" />
                  Bookings &amp; Meetings Summary
                </span>
                <Badge variant="outline" className="text-[10px]">
                  {filteredBookings.length} total
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-1 border-b">
                <span className="text-muted-foreground">Meetings &amp; Consultations</span>
                <span className="font-bold">{meetingAndConsultationCount}</span>
              </div>
              <div className="flex items-center justify-between py-1 border-b">
                <span className="text-muted-foreground">Pending Requests</span>
                <span className="font-bold text-amber-600">
                  {bookings.filter((b) => b.status === "pending").length}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">Confirmed Slots</span>
                <span className="font-bold text-emerald-600">
                  {bookings.filter((b) => b.status === "confirmed").length}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Selected Booking Details Modal */}
      <Dialog open={Boolean(selectedBooking)} onOpenChange={(o) => !o && setSelectedBooking(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          {selectedBooking && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-bold flex items-center justify-between gap-2">
                  <span>{selectedBooking.booking_number || `Booking #${selectedBooking.id}`}</span>
                  <Badge variant="outline" className="capitalize text-xs">
                    {selectedBooking.status}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {selectedBooking.service_name}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-xs py-2">
                <div className="rounded-xl border bg-muted/30 p-3 space-y-1.5">
                  <div className="flex items-center gap-2 font-bold text-foreground">
                    <User className="size-3.5 text-primary" />
                    <span>{selectedBooking.customer_name}</span>
                  </div>
                  {selectedBooking.customer_phone && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Phone className="size-3.5" />
                      <span>{selectedBooking.customer_phone}</span>
                    </div>
                  )}
                  {selectedBooking.customer_email && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Mail className="size-3.5" />
                      <span>{selectedBooking.customer_email}</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border p-2.5">
                    <span className="text-[10px] text-muted-foreground block">Scheduled Date</span>
                    <span className="font-bold">{String(selectedBooking.booking_date || "").slice(0, 10) || "TBD"}</span>
                  </div>
                  <div className="rounded-lg border p-2.5">
                    <span className="text-[10px] text-muted-foreground block">Time Slot</span>
                    <span className="font-bold">{selectedBooking.booking_time || "Flexible"}</span>
                  </div>
                </div>

                {selectedBooking.notes && (
                  <div className="rounded-lg border p-2.5 bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block mb-1">Details / Notes</span>
                    <p className="text-foreground whitespace-pre-line">{selectedBooking.notes}</p>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <OpenSalesChatButton
                    sourceType="booking"
                    sourceId={selectedBooking.id}
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                  />
                  {selectedBooking.source_url && (
                    <Button asChild size="sm" variant="ghost" className="h-8 text-xs">
                      <a href={selectedBooking.source_url} target="_blank" rel="noopener noreferrer">
                        Origin Page <ExternalLink className="size-3 ml-1" />
                      </a>
                    </Button>
                  )}
                </div>
              </div>

              {!isPlatformAdmin && (
                <DialogFooter className="flex flex-wrap gap-2">
                  {selectedBooking.status !== "confirmed" && (
                    <Button
                      size="sm"
                      disabled={updatingStatus}
                      onClick={() => handleUpdateStatus("confirmed")}
                      className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <Check className="size-3.5 mr-1" /> Confirm
                    </Button>
                  )}
                  {selectedBooking.status !== "completed" && (
                    <Button
                      size="sm"
                      disabled={updatingStatus}
                      onClick={() => handleUpdateStatus("completed")}
                      className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      <CheckCircle2 className="size-3.5 mr-1" /> Mark Completed
                    </Button>
                  )}
                  {selectedBooking.status !== "cancelled" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={updatingStatus}
                      onClick={() => handleUpdateStatus("cancelled")}
                      className="h-8 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                    >
                      <XCircle className="size-3.5 mr-1" /> Cancel
                    </Button>
                  )}
                </DialogFooter>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Quick Add Booking / Meeting Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Add Booking or Meeting</DialogTitle>
            <DialogDescription className="text-xs">
              Schedule a new service booking, consultation, or meeting onto your business calendar.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateBooking} className="space-y-3 text-xs py-1">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Booking / Request Type</Label>
              <Select value={formVerticalType} onValueChange={setFormVerticalType}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="service" className="text-xs">Service Booking</SelectItem>
                  <SelectItem value="meeting" className="text-xs">Meeting</SelectItem>
                  <SelectItem value="consultation" className="text-xs">Consultation</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Service / Meeting Title *</Label>
              <Input
                value={formServiceName}
                onChange={(e) => setFormServiceName(e.target.value)}
                placeholder="e.g. Project Kickoff Meeting"
                className="h-9 text-xs"
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Customer Name *</Label>
              <Input
                value={formCustomerName}
                onChange={(e) => setFormCustomerName(e.target.value)}
                placeholder="e.g. Rahul Verma"
                className="h-9 text-xs"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Phone</Label>
                <Input
                  value={formCustomerPhone}
                  onChange={(e) => setFormCustomerPhone(e.target.value)}
                  placeholder="+91..."
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Email</Label>
                <Input
                  value={formCustomerEmail}
                  onChange={(e) => setFormCustomerEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Date</Label>
                <Input
                  type="date"
                  value={formBookingDate}
                  onChange={(e) => setFormBookingDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Time Slot</Label>
                <Select value={formBookingTime || previewSlots[0]} onValueChange={setFormBookingTime}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Choose slot" />
                  </SelectTrigger>
                  <SelectContent>
                    {previewSlots.map((slot) => (
                      <SelectItem key={slot} value={slot} className="text-xs">
                        {slot}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Fee / Price (₹)</Label>
                <Input
                  type="number"
                  value={formTotalPrice}
                  onChange={(e) => setFormTotalPrice(e.target.value)}
                  placeholder="0"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Notes</Label>
                <Input
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Agenda or notes"
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={creatingBooking} className="h-9 text-xs bg-rose-600 hover:bg-rose-700 text-white">
                {creatingBooking && <Loader2 className="size-3.5 mr-1.5 animate-spin" />}
                Save to Calendar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
