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

const DEFAULT_TIME_SLOTS = [
  "09:00 AM - 10:00 AM",
  "10:00 AM - 11:00 AM",
  "11:00 AM - 01:00 PM",
  "02:00 PM - 03:30 PM",
  "04:00 PM - 05:30 PM",
  "06:00 PM - 07:00 PM",
];

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function StorefrontBookingCalendar({
  business,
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
  const [selectedSlot, setSelectedSlot] = useState<string>(DEFAULT_TIME_SLOTS[1]);
  const [slots, setSlots] = useState<PublicBookingSlotRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const bookableOptions = useMemo(() => {
    const opts: Array<{
      key: string;
      id: number | string;
      name: string;
      price: number;
      verticalType: "service" | "room" | "event" | "property" | "vehicle";
    }> = [];

    for (const s of services) {
      opts.push({
        key: `service-${s.id}`,
        id: s.id,
        name: s.name || s.title || "Service",
        price: Number(s.discounted_price || s.regular_price || s.price || 0),
        verticalType: "service",
      });
    }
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

    if (opts.length === 0) {
      opts.push({
        key: "general-consultation",
        id: business?.id || 0,
        name: `Appointment & Consultation with ${business?.name || "Business"}`,
        price: 0,
        verticalType: "service",
      });
    }
    return opts;
  }, [services, rooms, events, properties, vehicles, business?.id, business?.name]);

  const [selectedServiceKey, setSelectedServiceKey] = useState<string>("");
  useEffect(() => {
    if (!selectedServiceKey && bookableOptions[0]) {
      setSelectedServiceKey(bookableOptions[0].key);
    }
  }, [bookableOptions, selectedServiceKey]);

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
      if (res.ok && Array.isArray(json.slots)) {
        setSlots(json.slots);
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

  const handleConfirmBookSlot = (slotTime: string) => {
    if (isOwner) {
      toast.info("Manage incoming appointments from your Bookings workspace.");
      return;
    }
    if (!checkBuyerActionAllowed("Please sign in to book an appointment slot", "make bookings")) return;
    const chosenOption =
      bookableOptions.find((o) => o.key === selectedServiceKey) || bookableOptions[0];

    onBookSlot({
      id: chosenOption.id,
      name: chosenOption.name,
      verticalType: chosenOption.verticalType,
      price: chosenOption.price,
      provider_name: business?.name,
      provider_address: fullAddress,
      business_id: business?.id,
      institution_id: business?.institution_profile_id || null,
      default_date: selectedDate,
      default_time: slotTime,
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
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground block">
                Service / Appointment Type
              </label>
              <Select value={selectedServiceKey} onValueChange={setSelectedServiceKey}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose a service or consultation" />
                </SelectTrigger>
                <SelectContent>
                  {bookableOptions.map((opt) => (
                    <SelectItem key={opt.key} value={opt.key} className="text-xs">
                      {opt.name} {opt.price > 0 ? `(₹${opt.price.toLocaleString("en-IN")})` : "(Consultation)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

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
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                {isPastSelected ? "Time Slots (Past Date)" : "Available Time Slots"}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DEFAULT_TIME_SLOTS.map((slot) => {
                  const bookedMatch = selectedDateBookings.find(
                    (b) => (b.booking_time || "").trim().toLowerCase() === slot.toLowerCase()
                  );
                  const isBooked = Boolean(bookedMatch);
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
                    Manage customer appointments &amp; schedules in Workspace Bookings.
                  </p>
                </div>
                <Button asChild size="sm" className="h-8 text-xs font-bold shrink-0">
                  <Link href="/workspace/sales/bookings">
                    Manage <ExternalLink className="size-3 ml-1" />
                  </Link>
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                disabled={isPastSelected}
                onClick={() => handleConfirmBookSlot(selectedSlot)}
                className="w-full h-10 text-xs font-bold gap-2 cursor-pointer"
              >
                <Sparkles className="size-4" />
                <span>
                  {isPastSelected
                    ? "Select Today or an Upcoming Date to Book"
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
