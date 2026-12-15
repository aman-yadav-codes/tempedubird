"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  ExternalLink,
  Plus,
  Store,
  User,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OpenSalesChatButton } from "@/components/sales/open-sales-chat-button";
import { cn } from "@/lib/utils";

export interface CalendarBookingItem {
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
  status: string;
  total_price: number;
  store_name?: string;
  business_name?: string;
  professional_name?: string;
  seller_name?: string;
  buyer_business_name?: string | null;
  source_url?: string;
  direction?: "received" | "sent";
}

interface BookingsCalendarBoardProps {
  bookings: CalendarBookingItem[];
  onSelectBooking: (booking: CalendarBookingItem) => void;
  onAddBookingOnDate?: (isoDate: string) => void;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function normalizeBookingIsoDate(raw?: string | null): string {
  if (!raw) return "";
  const str = String(raw).trim();
  const m = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return "";
  return toLocalIsoDate(parsed);
}

function getStatusChipClass(status: string): string {
  const s = (status || "").toLowerCase();
  if (s === "confirmed") {
    return "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100";
  }
  if (s === "pending") {
    return "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100";
  }
  if (s === "completed") {
    return "bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100";
  }
  if (s === "cancelled") {
    return "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100 line-through opacity-75";
  }
  return "bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100";
}

function getStatusBadge(status: string) {
  const s = (status || "").toLowerCase();
  if (s === "confirmed") {
    return <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 border-0 text-[10px]">Confirmed</Badge>;
  }
  if (s === "pending") {
    return <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-0 text-[10px]">Pending</Badge>;
  }
  if (s === "completed") {
    return <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100 border-0 text-[10px]">Completed</Badge>;
  }
  if (s === "cancelled") {
    return <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100 border-0 text-[10px]">Cancelled</Badge>;
  }
  return <Badge variant="secondary" className="text-[10px]">{status}</Badge>;
}

export function BookingsCalendarBoard({
  bookings,
  onSelectBooking,
  onAddBookingOnDate,
}: BookingsCalendarBoardProps) {
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);

  const initialAnchor = useMemo(() => {
    const dated = bookings.find((b) => normalizeBookingIsoDate(b.booking_date));
    if (dated) {
      const iso = normalizeBookingIsoDate(dated.booking_date);
      const hasThisMonth = bookings.some((b) =>
        normalizeBookingIsoDate(b.booking_date).startsWith(todayIso.slice(0, 7))
      );
      if (hasThisMonth) return new Date();
      const [y, m] = iso.split("-").map(Number);
      if (y && m) return new Date(y, m - 1, 1);
    }
    return new Date();
  }, [bookings, todayIso]);

  const [viewMonth, setViewMonth] = useState<Date>(
    () => new Date(initialAnchor.getFullYear(), initialAnchor.getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const bookingsByDate = useMemo(() => {
    const map = new Map<string, CalendarBookingItem[]>();
    for (const b of bookings) {
      const iso = normalizeBookingIsoDate(b.booking_date);
      if (!iso) continue;
      const list = map.get(iso) || [];
      list.push(b);
      map.set(iso, list);
    }
    return map;
  }, [bookings]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthLastDay = new Date(year, month, 0).getDate();

    const cells: Array<{
      date: Date;
      iso: string;
      inCurrentMonth: boolean;
      dayNum: number;
    }> = [];

    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthLastDay - i);
      cells.push({ date: d, iso: toLocalIsoDate(d), inCurrentMonth: false, dayNum: d.getDate() });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ date: d, iso: toLocalIsoDate(d), inCurrentMonth: true, dayNum: day });
    }
    const remaining = 42 - cells.length;
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i);
      cells.push({ date: d, iso: toLocalIsoDate(d), inCurrentMonth: false, dayNum: d.getDate() });
    }
    return cells;
  }, [viewMonth]);

  const selectedDayBookings = useMemo(
    () => bookingsByDate.get(selectedDate) || [],
    [bookingsByDate, selectedDate]
  );

  const monthTitle = viewMonth.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const selectedDateLabel = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return selectedDate;
    return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }, [selectedDate]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Monthly Grid */}
      <Card className="lg:col-span-8 rounded-xl border shadow-xs overflow-hidden">
        <CardHeader className="px-4 py-3 border-b bg-muted/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 space-y-0">
          <div className="flex items-center gap-2">
            <Calendar className="size-4 text-primary" />
            <CardTitle className="text-sm font-bold">{monthTitle}</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground mr-2">
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-emerald-500" />Confirmed</span>
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-amber-500" />Pending</span>
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-blue-500" />Completed</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
            >
              <ChevronLeft className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs font-semibold"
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
              className="h-7 px-2 text-xs"
              onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-2 sm:p-3">
          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell) => {
              const items = bookingsByDate.get(cell.iso) || [];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDate;
              return (
                <div
                  key={cell.iso}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedDate(cell.iso)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedDate(cell.iso);
                    }
                  }}
                  className={cn(
                    "min-h-[82px] sm:min-h-[96px] rounded-lg border p-1.5 text-left transition-all cursor-pointer flex flex-col gap-1",
                    cell.inCurrentMonth ? "bg-background" : "bg-muted/25 opacity-55",
                    isSelected
                      ? "border-primary ring-2 ring-primary/20 bg-primary/5"
                      : "border-border/60 hover:border-primary/40"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "inline-flex items-center justify-center size-5 rounded-full text-[11px] font-bold",
                        isToday
                          ? "bg-rose-600 text-white"
                          : isSelected
                          ? "bg-primary text-primary-foreground"
                          : "text-foreground"
                      )}
                    >
                      {cell.dayNum}
                    </span>
                    {items.length > 0 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-primary/10 text-primary">
                        {items.length}
                      </span>
                    )}
                  </div>

                  <div className="space-y-0.5 overflow-hidden flex-1">
                    {items.slice(0, 2).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(cell.iso);
                          onSelectBooking(b);
                        }}
                        className={cn(
                          "w-full text-left px-1 py-0.5 rounded border text-[10px] font-semibold truncate flex items-center gap-1 cursor-pointer transition-colors",
                          getStatusChipClass(b.status)
                        )}
                        title={`${b.service_name} • ${b.customer_name} (${b.booking_time || "TBD"})`}
                      >
                        {b.direction === "sent" ? (
                          <ArrowUpRight className="size-2.5 shrink-0" />
                        ) : (
                          <ArrowDownLeft className="size-2.5 shrink-0" />
                        )}
                        <span className="truncate">{b.customer_name || b.service_name}</span>
                      </button>
                    ))}
                    {items.length > 2 && (
                      <div className="text-[9px] font-bold text-primary pl-1">
                        +{items.length - 2} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Selected Day Agenda */}
      <Card className="lg:col-span-4 rounded-xl border shadow-xs flex flex-col overflow-hidden">
        <CardHeader className="px-4 py-3 border-b bg-muted/30 flex flex-row items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="text-sm font-bold flex items-center gap-1.5">
              <CalendarCheck2 className="size-4 text-primary" />
              <span>{selectedDateLabel}</span>
            </CardTitle>
            <CardDescription className="text-[11px] mt-0.5">
              {selectedDayBookings.length} booking{selectedDayBookings.length === 1 ? "" : "s"} scheduled
            </CardDescription>
          </div>
          {onAddBookingOnDate && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onAddBookingOnDate(selectedDate)}
              className="h-7 px-2.5 text-[11px] font-semibold gap-1 shrink-0"
            >
              <Plus className="size-3" /> Add
            </Button>
          )}
        </CardHeader>

        <CardContent className="p-3 space-y-2.5 flex-1 overflow-y-auto max-h-[540px]">
          {selectedDayBookings.length === 0 ? (
            <div className="py-14 text-center text-muted-foreground space-y-2">
              <Calendar className="size-8 mx-auto opacity-30" />
              <p className="text-xs font-semibold text-foreground">No bookings on this date</p>
              <p className="text-[11px] max-w-[220px] mx-auto">
                Pick another date on the calendar or add a new appointment for {selectedDate}.
              </p>
            </div>
          ) : (
            selectedDayBookings.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl border bg-card hover:border-primary/40 transition-colors space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[11px] font-bold text-primary">
                        {item.booking_number}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[9px] font-bold px-1.5 py-0 h-4",
                          item.direction === "sent"
                            ? "border-sky-200 bg-sky-50 text-sky-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        )}
                      >
                        {item.direction === "sent" ? "Booked / Sent" : "Received"}
                      </Badge>
                    </div>
                    <h4 className="text-xs font-bold text-foreground mt-1 line-clamp-2">
                      {item.service_name}
                    </h4>
                  </div>
                  {getStatusBadge(item.status)}
                </div>

                <div className="space-y-1 text-[11px] text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <Clock className="size-3 text-primary shrink-0" />
                    <span className="font-medium text-foreground">{item.booking_time || "Time TBD"}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <User className="size-3 shrink-0" />
                    <span className="truncate">{item.customer_name}</span>
                  </div>
                  {(item.store_name || item.business_name) && (
                    <div className="flex items-center gap-1.5">
                      <Store className="size-3 shrink-0" />
                      <span className="truncate">
                        {item.store_name || item.business_name}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-foreground">
                    {item.total_price ? `₹${Number(item.total_price).toLocaleString("en-IN")}` : "Free"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {item.source_url && (
                      <a
                        href={item.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline px-1.5 py-1"
                        title="Open source listing"
                      >
                        <Globe className="size-3" />
                        <ExternalLink className="size-2.5" />
                      </a>
                    )}
                    <OpenSalesChatButton
                      sourceType="booking"
                      sourceId={item.id}
                      size="sm"
                      variant="outline"
                      label="Chat"
                      className="h-7 px-2 text-[11px]"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => onSelectBooking(item)}
                      className="h-7 px-2.5 text-[11px] font-semibold"
                    >
                      Manage
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
