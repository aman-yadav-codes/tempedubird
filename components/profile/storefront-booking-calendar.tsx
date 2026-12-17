"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarCheck2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  Lock,
  Sparkles,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { checkBuyerActionAllowed } from "@/store";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { BookingServiceItem } from "@/components/checkout/service-booking-dialog";

export interface PublicBookingSlotRecord {
  id: number;
  service_name: string;
  vertical_type: string;
  booking_date: string;
  check_out_date?: string | null;
  booking_time: string;
  status: string;
}

interface StorefrontBookingCalendarProps {
  business: any;
  products?: any[];
  services?: any[];
  rooms?: any[];
  events?: any[];
  properties?: any[];
  vehicles?: any[];
  fullAddress?: string;
  isOwner?: boolean;
  compact?: boolean;
  onOpenFullCalendar?: () => void;
  onBookSlot: (serviceItem: BookingServiceItem) => void;
  refreshSignal?: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type BookingPurpose = "service" | "product" | "consultation" | "meeting" | "other";

const PURPOSE_LABELS: Array<{ value: BookingPurpose; label: string }> = [
  { value: "service", label: "Select Service" },
  { value: "product", label: "For Shopping Visit" },
  { value: "consultation", label: "Consultation" },
  { value: "meeting", label: "Meeting" },
];

const DEFAULT_TIME_SLOTS = [
  "09:00 AM - 10:00 AM",
  "10:00 AM - 11:00 AM",
  "11:00 AM - 12:00 PM",
  "12:00 PM - 01:00 PM",
  "01:00 PM - 02:00 PM",
  "02:00 PM - 03:00 PM",
  "03:00 PM - 04:00 PM",
  "04:00 PM - 05:00 PM",
  "05:00 PM - 06:00 PM",
  "06:00 PM - 07:00 PM",
];

function formatDurationBadge(minutes: number): string {
  if (minutes === 1440) return "1 day slot";
  if (minutes >= 60 && minutes % 60 === 0) {
    const hrs = minutes / 60;
    return `${hrs} ${hrs === 1 ? "hour" : "hours"} slot`;
  }
  return `${minutes} mins slot`;
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function StorefrontBookingCalendar({
  business,
  products = [],
  services = [],
  rooms = [],
  events = [],
  properties = [],
  vehicles = [],
  fullAddress = "",
  isOwner = false,
  compact = false,
  onOpenFullCalendar,
  onBookSlot,
  refreshSignal = 0,
}: StorefrontBookingCalendarProps) {
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const [viewMonth, setViewMonth] = useState<Date>(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [timeSlots, setTimeSlots] = useState<string[]>(DEFAULT_TIME_SLOTS);
  const [maxBookingsPerSlot, setMaxBookingsPerSlot] = useState<number>(1);
  const [slotDurationMinutes, setSlotDurationMinutes] = useState<number>(60);
  const [selectedSlot, setSelectedSlot] = useState<string>(DEFAULT_TIME_SLOTS[0]);
  const [slots, setSlots] = useState<PublicBookingSlotRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const serviceOptions = useMemo(
    () =>
      services.map((s) => ({
        key: `service-${s.id}`,
        id: s.id,
        name: s.name || s.title || "Service",
        price: Number(s.discounted_price || s.regular_price || s.price || 0),
        verticalType: "service" as const,
      })),
    [services]
  );

  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        key: `product-${p.id}`,
        id: p.id,
        name: p.name || p.title || "Product",
        price: Number(p.discounted_price || p.regular_price || p.price || 0),
        verticalType: "product" as const,
      })),
    [products]
  );

  const otherVerticalOptions = useMemo(() => {
    const opts: Array<{
      key: string;
      id: number | string;
      name: string;
      price: number;
      verticalType: "room" | "event" | "property" | "vehicle";
    }> = [];
    for (const r of rooms) {
      opts.push({
        key: `room-${r.id}`,
        id: r.id,
        name: r.title || r.name || "Room Stay",
        price: Number(r.price_per_night || r.price || 0),
        verticalType: "room",
      });
    }
    for (const ev of events) {
      opts.push({
        key: `event-${ev.id}`,
        id: ev.id,
        name: ev.title || ev.name || "Event",
        price: Number(ev.price || 0),
        verticalType: "event",
      });
    }
    for (const p of properties) {
      opts.push({
        key: `property-${p.id}`,
        id: p.id,
        name: `${p.title || p.name || "Property"} — Site Visit`,
        price: 0,
        verticalType: "property",
      });
    }
    for (const v of vehicles) {
      opts.push({
        key: `vehicle-${v.id}`,
        id: v.id,
        name: `${v.title || v.name || "Vehicle"} — Test Drive`,
        price: 0,
        verticalType: "vehicle",
      });
    }
    return opts;
  }, [rooms, events, properties, vehicles]);

  const [bookingPurpose, setBookingPurpose] = useState<BookingPurpose>(() =>
    services.length > 0 ? "service" : "consultation"
  );
  const [selectedServiceKey, setSelectedServiceKey] = useState<string>("");
  const [serviceLocationMode, setServiceLocationMode] = useState<"store" | "customer">("store");
  const [customerAddress, setCustomerAddress] = useState<string>("");
  const [selectedProductKey, setSelectedProductKey] = useState<string>("");
  const [selectedOtherKey, setSelectedOtherKey] = useState<string>("");

  useEffect(() => {
    if (serviceOptions.length > 0 && !serviceOptions.some((o) => o.key === selectedServiceKey)) {
      setSelectedServiceKey(serviceOptions[0].key);
    }
  }, [serviceOptions, selectedServiceKey]);

  useEffect(() => {
    if (productOptions.length > 0 && !productOptions.some((o) => o.key === selectedProductKey)) {
      setSelectedProductKey(productOptions[0].key);
    }
  }, [productOptions, selectedProductKey]);

  useEffect(() => {
    if (otherVerticalOptions.length > 0 && !otherVerticalOptions.some((o) => o.key === selectedOtherKey)) {
      setSelectedOtherKey(otherVerticalOptions[0].key);
    }
  }, [otherVerticalOptions, selectedOtherKey]);

  const fetchSlots = useCallback(async () => {
    if (!business?.id) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ businessId: String(business.id) });
      if (business.institution_profile_id) {
        qs.set("institutionId", String(business.institution_profile_id));
      }
      const res = await fetch(`/api/public/storefront/bookings?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok) {
        if (Array.isArray(json.slots)) {
          setSlots(json.slots);
        }
        if (Array.isArray(json.generatedSlots) && json.generatedSlots.length > 0) {
          setTimeSlots(json.generatedSlots);
          setSelectedSlot((prev) => (json.generatedSlots.includes(prev) ? prev : json.generatedSlots[0]));
        }
        if (json.slotSettings) {
          setMaxBookingsPerSlot(Math.max(1, Number(json.slotSettings.max_bookings_per_slot) || 1));
          setSlotDurationMinutes(Number(json.slotSettings.slot_duration_minutes) || 60);
        }
      }
    } catch {
      // Keep graceful empty calendar state
    } finally {
      setLoading(false);
    }
  }, [business?.id, business?.institution_profile_id]);

  useEffect(() => {
    void fetchSlots();
  }, [fetchSlots, refreshSignal]);

  const slotsByDate = useMemo(() => {
    const map = new Map<string, PublicBookingSlotRecord[]>();
    for (const slot of slots) {
      if (!slot.booking_date) continue;
      const list = map.get(slot.booking_date) || [];
      list.push(slot);
      map.set(slot.booking_date, list);
    }
    return map;
  }, [slots]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthLastDay = new Date(year, month, 0).getDate();

    const cells: Array<{
      iso: string;
      dayNum: number;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthLastDay - i);
      cells.push({ iso: toLocalIsoDate(d), dayNum: d.getDate(), inCurrentMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ iso: toLocalIsoDate(d), dayNum: day, inCurrentMonth: true });
    }
    const targetCount = cells.length <= 35 ? 35 : 42;
    const rem = targetCount - cells.length;
    for (let i = 1; i <= rem; i++) {
      const d = new Date(year, month + 1, i);
      cells.push({ iso: toLocalIsoDate(d), dayNum: d.getDate(), inCurrentMonth: false });
    }
    return cells;
  }, [viewMonth]);

  const selectedDateBookings = useMemo(
    () => slotsByDate.get(selectedDate) || [],
    [slotsByDate, selectedDate]
  );

  const monthTitle = viewMonth.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const selectedDatePretty = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return selectedDate;
    return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }, [selectedDate]);

  const isPastSelected = selectedDate < todayIso;

  const selectedBookingItem = useMemo((): {
    id: number | string;
    name: string;
    price: number;
    verticalType: BookingServiceItem["verticalType"];
  } | null => {
    if (bookingPurpose === "product") {
      const p = productOptions.find((o) => o.key === selectedProductKey) || productOptions[0];
      return p || null;
    }
    if (bookingPurpose === "consultation") {
      return {
        id: business?.id || 0,
        name: `Consultation with ${business?.name || "Business"}`,
        price: 0,
        verticalType: "consultation",
      };
    }
    if (bookingPurpose === "meeting") {
      return {
        id: business?.id || 0,
        name: `Meeting Request with ${business?.name || "Business"}`,
        price: 0,
        verticalType: "meeting",
      };
    }
    if (bookingPurpose === "other") {
      const o = otherVerticalOptions.find((opt) => opt.key === selectedOtherKey) || otherVerticalOptions[0];
      return o || null;
    }
    // "service"
    const s = serviceOptions.find((o) => o.key === selectedServiceKey) || serviceOptions[0];
    if (s) return s;
    return {
      id: business?.id || 0,
      name: `Service Request with ${business?.name || "Business"}`,
      price: 0,
      verticalType: "service",
    };
  }, [
    bookingPurpose,
    productOptions,
    selectedProductKey,
    serviceOptions,
    selectedServiceKey,
    otherVerticalOptions,
    selectedOtherKey,
    business?.id,
    business?.name,
  ]);

  const slotCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of selectedDateBookings) {
      const key = (b.booking_time || "").trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [selectedDateBookings]);

  const isSelectedSlotFull = useMemo(() => {
    const c = slotCountMap.get(selectedSlot.trim().toLowerCase()) || 0;
    return c >= maxBookingsPerSlot;
  }, [slotCountMap, selectedSlot, maxBookingsPerSlot]);

  const handleConfirmBookSlot = (slotTime: string) => {
    if (isOwner) {
      toast.info("Manage incoming appointments from your Bookings workspace.");
      return;
    }
    if (bookingPurpose === "product" && productOptions.length === 0) {
      toast.error("No products are listed by this business yet.");
      return;
    }
    if (!checkBuyerActionAllowed("Please sign in to book an appointment slot", "make bookings")) return;
    if (!selectedBookingItem) return;

    onBookSlot({
      id: selectedBookingItem.id,
      name: selectedBookingItem.name,
      verticalType: selectedBookingItem.verticalType,
      price: selectedBookingItem.price,
      provider_name: business?.name,
      provider_address: fullAddress,
      business_id: business?.id,
      institution_id: business?.institution_profile_id || null,
      default_date: selectedDate,
      default_time: slotTime,
      availableTimeSlots: timeSlots,
    });
  };

  if (compact) {
    return (
      <Card className="rounded-2xl border shadow-xs overflow-hidden">
        <CardHeader className="pb-2.5 flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <CalendarDays className="size-4 text-primary" />
              <span>Booking Calendar</span>
            </CardTitle>
            <CardDescription className="text-[11px] mt-0.5">
              Live appointments &amp; slot availability
            </CardDescription>
          </div>
          <Badge variant="outline" className="text-[10px] font-bold bg-primary/5 text-primary border-primary/20">
            {slots.length} Booked
          </Badge>
        </CardHeader>

        <CardContent className="space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-foreground">{monthTitle}</span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 w-6 p-0"
                onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
                aria-label="Previous month"
              >
                <ChevronLeft className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 w-6 p-0"
                onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
                aria-label="Next month"
              >
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((wd) => (
              <span key={wd} className="text-[10px] font-bold text-muted-foreground">
                {wd.slice(0, 2)}
              </span>
            ))}
            {calendarCells.map((cell) => {
              const count = (slotsByDate.get(cell.iso) || []).length;
              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === todayIso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso)}
                  className={cn(
                    "relative h-8 rounded-lg text-[11px] font-semibold transition-all cursor-pointer flex flex-col items-center justify-center",
                    !cell.inCurrentMonth && "opacity-35",
                    isSelected
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : isToday
                      ? "bg-rose-50 text-rose-700 border border-rose-200"
                      : "hover:bg-muted text-foreground"
                  )}
                >
                  <span>{cell.dayNum}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "size-1 rounded-full mt-0.5",
                        isSelected ? "bg-white" : "bg-emerald-500"
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-foreground">{selectedDatePretty}</span>
              <span className="text-[10px] font-semibold text-muted-foreground">
                {selectedDateBookings.length} booked
              </span>
            </div>
            {selectedDateBookings.length > 0 ? (
              <div className="space-y-1">
                {selectedDateBookings.slice(0, 2).map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 text-[11px] bg-background rounded-md px-2 py-1 border border-border/50"
                  >
                    <span className="truncate font-medium text-foreground">{b.service_name}</span>
                    <span className="shrink-0 text-[10px] text-primary font-semibold">
                      {b.booking_time}
                    </span>
                  </div>
                ))}
                {selectedDateBookings.length > 2 && (
                  <p className="text-[10px] text-primary font-semibold">
                    +{selectedDateBookings.length - 2} more appointments
                  </p>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-emerald-700 font-medium">
                All appointment slots available on this date
              </p>
            )}
          </div>

          {onOpenFullCalendar && (
            <Button
              type="button"
              size="sm"
              className="w-full h-8 text-xs font-bold gap-1.5 cursor-pointer"
              onClick={onOpenFullCalendar}
            >
              <CalendarCheck2 className="size-3.5" />
              <span>Open Full Booking Calendar</span>
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Interactive Monthly Calendar */}
        <Card className="lg:col-span-7 rounded-2xl border shadow-xs overflow-hidden">
          <CardHeader className="pb-3 border-b bg-muted/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <CalendarDays className="size-4 text-primary" />
                <span>{business?.name} — Booking Calendar</span>
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Pick any date to check booked sessions and reserve an available time slot.
              </CardDescription>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void fetchSlots()}
                className="h-8 px-2.5 text-xs gap-1"
              >
                <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
                <span>Refresh</span>
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-foreground">{monthTitle}</h3>
              <div className="flex items-center gap-2">
                <div className="hidden sm:flex items-center gap-2 text-[11px] text-muted-foreground mr-2">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-full bg-emerald-500" /> Has Bookings
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-full bg-rose-600" /> Today
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-2"
                  onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 text-xs font-semibold"
                  onClick={() => {
                    const now = new Date();
                    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    setSelectedDate(todayIso);
                  }}
                >
                  Today
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-2"
                  onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground py-1"
                >
                  {wd}
                </div>
              ))}
              {calendarCells.map((cell) => {
                const dayBookings = slotsByDate.get(cell.iso) || [];
                const isSelected = cell.iso === selectedDate;
                const isToday = cell.iso === todayIso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso)}
                    className={cn(
                      "min-h-[68px] sm:min-h-[78px] rounded-xl border p-1.5 text-left transition-all cursor-pointer flex flex-col justify-between",
                      cell.inCurrentMonth ? "bg-background" : "bg-muted/20 opacity-45",
                      isSelected
                        ? "border-primary ring-2 ring-primary/20 bg-primary/5"
                        : "border-border/70 hover:border-primary/40"
                    )}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={cn(
                          "inline-flex items-center justify-center size-6 rounded-full text-xs font-bold",
                          isToday
                            ? "bg-rose-600 text-white"
                            : isSelected
                            ? "bg-primary text-primary-foreground"
                            : "text-foreground"
                        )}
                      >
                        {cell.dayNum}
                      </span>
                      {dayBookings.length > 0 && (
                        <span className="size-2 rounded-full bg-emerald-500 shrink-0" />
                      )}
                    </div>

                    <div className="w-full space-y-0.5">
                      {dayBookings.length > 0 ? (
                        <span className="block truncate rounded px-1 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                          {dayBookings.length} booked
                        </span>
                      ) : cell.inCurrentMonth && cell.iso >= todayIso ? (
                        <span className="block truncate text-[10px] text-muted-foreground font-medium">
                          Open
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Right: Time Slots & Instant Booking */}
        <Card className="lg:col-span-5 rounded-2xl border shadow-xs flex flex-col overflow-hidden">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <CardTitle className="text-base font-bold flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Clock className="size-4 text-primary" />
                <span>{selectedDatePretty}</span>
              </span>
              <Badge variant="secondary" className="text-[11px] font-bold">
                {selectedDateBookings.length} Scheduled
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs">
              Select a service/consultation and choose an open slot.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-4 space-y-4 flex-1">
            {/* 1. Purpose Selector: Select Service / Buy Product / Consultation / Meeting */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground block">
                Booking Type (Service / Shopping Visit / Consultation / Meeting)
              </label>
              <Select
                value={bookingPurpose}
                onValueChange={(v) => setBookingPurpose(v as BookingPurpose)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose booking option" />
                </SelectTrigger>
                <SelectContent>
                  {PURPOSE_LABELS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                      {opt.label}
                    </SelectItem>
                  ))}
                  {otherVerticalOptions.length > 0 && (
                    <SelectItem value="other" className="text-xs">
                      Rooms / Events / Visits ({otherVerticalOptions.length})
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* 2. Conditional Sub-Selector when Select Service, Buy Product, or Other is chosen */}
            {bookingPurpose === "service" && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground block">
                  Select Service Listed by {business?.name || "Business"}
                </label>
                {serviceOptions.length > 0 ? (
                  <Select value={selectedServiceKey} onValueChange={setSelectedServiceKey}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Choose a service" />
                    </SelectTrigger>
                    <SelectContent>
                      {serviceOptions.map((opt) => (
                        <SelectItem key={opt.key} value={opt.key} className="text-xs">
                          {opt.name} {opt.price > 0 ? `(₹${opt.price.toLocaleString("en-IN")})` : "(On Request)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <p className="text-[11px] text-muted-foreground rounded-lg border bg-muted/30 px-3 py-2">
                    No individual services listed yet — you can still reserve a general service request slot below.
                  </p>
                )}

                <div className="pt-2 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setServiceLocationMode("store")}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                        serviceLocationMode === "store"
                          ? "bg-rose-50 border-rose-500 text-rose-700"
                          : "bg-background border-border text-muted-foreground hover:bg-muted/40"
                      }`}
                    >
                      I will visit the store
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setServiceLocationMode("customer");
                        if (!customerAddress && user) {
                          const uAny = user as unknown as Record<string, unknown>;
                          const savedAddr = String(uAny.address || uAny.location || uAny.city || "").trim();
                          if (savedAddr) setCustomerAddress(savedAddr);
                        }
                      }}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                        serviceLocationMode === "customer"
                          ? "bg-rose-50 border-rose-500 text-rose-700"
                          : "bg-background border-border text-muted-foreground hover:bg-muted/40"
                      }`}
                    >
                      Service at my location
                    </button>
                  </div>

                  {serviceLocationMode === "customer" && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground block">
                        Your Service Address / Location
                      </label>
                      <input
                        type="text"
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        placeholder="Enter your full address for service..."
                        className="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {bookingPurpose === "other" && otherVerticalOptions.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground block">
                  Select Listing / Visit
                </label>
                <Select value={selectedOtherKey} onValueChange={setSelectedOtherKey}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Choose item" />
                  </SelectTrigger>
                  <SelectContent>
                    {otherVerticalOptions.map((opt) => (
                      <SelectItem key={opt.key} value={opt.key} className="text-xs">
                        {opt.name} {opt.price > 0 ? `(₹${opt.price.toLocaleString("en-IN")})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {selectedDateBookings.length > 0 && (
              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                  Scheduled on {selectedDatePretty}
                </span>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {selectedDateBookings.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-muted/40 border border-border/60 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{b.service_name}</p>
                        <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                          <Clock className="size-3 text-primary" />
                          <span>{b.booking_time}</span>
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] font-bold shrink-0 capitalize",
                          b.status === "confirmed"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        )}
                      >
                        {b.status === "confirmed" ? "Booked" : b.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                  {isPastSelected ? "Time Slots (Past Date)" : "Available Time Slots"}
                </span>
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-muted-foreground">
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                    {formatDurationBadge(slotDurationMinutes)}
                  </Badge>
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                    Max {maxBookingsPerSlot}/slot
                  </Badge>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5">
                {timeSlots.map((slot) => {
                  const bookedCount = slotCountMap.get(slot.trim().toLowerCase()) || 0;
                  const isBooked = bookedCount >= maxBookingsPerSlot;
                  const isChosen = selectedSlot === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={isBooked || isPastSelected}
                      onClick={() => setSelectedSlot(slot)}
                      className={cn(
                        "flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-all",
                        isBooked
                          ? "bg-muted/60 border-border text-muted-foreground cursor-not-allowed opacity-70"
                          : isPastSelected
                          ? "bg-muted/30 border-border text-muted-foreground cursor-not-allowed opacity-60"
                          : isChosen
                          ? "bg-primary/10 border-primary text-primary ring-2 ring-primary/20 cursor-pointer"
                          : "bg-background border-border hover:border-primary/50 text-foreground cursor-pointer"
                      )}
                    >
                      <span className="truncate">{slot}</span>
                      {isBooked ? (
                        <Lock className="size-3 shrink-0 text-amber-600" />
                      ) : maxBookingsPerSlot > 1 && bookedCount > 0 ? (
                        <span className="text-[10px] font-bold text-amber-600 shrink-0">
                          {maxBookingsPerSlot - bookedCount} left
                        </span>
                      ) : isChosen ? (
                        <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            {isOwner ? (
              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 flex items-center justify-between gap-3">
                <div className="text-xs">
                  <p className="font-bold text-blue-950">You own this storefront</p>
                  <p className="text-[11px] text-blue-800">
                    Manage customer appointments &amp; slot settings in Bookings Calendar.
                  </p>
                </div>
                <Button asChild size="sm" className="h-8 text-xs font-bold shrink-0">
                  <Link href="/workspace/sales/bookings/calendar">
                    Calendar <ExternalLink className="size-3 ml-1" />
                  </Link>
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                disabled={isPastSelected || isSelectedSlotFull || (bookingPurpose === "product" && productOptions.length === 0)}
                onClick={() => handleConfirmBookSlot(selectedSlot)}
                className="w-full h-10 text-xs font-bold gap-2 cursor-pointer"
              >
                <Sparkles className="size-4" />
                <span>
                  {isPastSelected
                    ? "Select Today or an Upcoming Date to Book"
                    : isSelectedSlotFull
                    ? "Selected Slot is Full"
                    : bookingPurpose === "product"
                    ? `Buy / Schedule ${selectedSlot} on ${selectedDatePretty}`
                    : bookingPurpose === "meeting"
                    ? `Request Meeting (${selectedSlot}) on ${selectedDatePretty}`
                    : `Book ${selectedSlot} on ${selectedDatePretty}`}
                </span>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
