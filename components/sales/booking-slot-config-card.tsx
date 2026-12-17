"use client";

import React, { useEffect, useState } from "react";
import { Clock, Users, SlidersHorizontal, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const SLOT_DURATION_OPTIONS = [
  { value: 5, label: "5 mins" },
  { value: 10, label: "10 mins" },
  { value: 15, label: "15 mins" },
  { value: 30, label: "30 mins" },
  { value: 60, label: "1 hour" },
  { value: 120, label: "2 hours" },
  { value: 180, label: "3 hours" },
  { value: 1440, label: "1 day" },
];

export function BookingSlotConfigCard() {
  const [slotDuration, setSlotDuration] = useState(60);
  const [maxBookingsPerSlot, setMaxBookingsPerSlot] = useState(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("143panda_booking_slot_config");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.slotDuration) setSlotDuration(Number(parsed.slotDuration));
        if (parsed?.maxBookingsPerSlot) setMaxBookingsPerSlot(Number(parsed.maxBookingsPerSlot));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      localStorage.setItem(
        "143panda_booking_slot_config",
        JSON.stringify({ slotDuration, maxBookingsPerSlot })
      );
      toast.success("Booking slot configuration saved!");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-border shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between border-b bg-card/60 px-6 py-4">
        <div className="space-y-1">
          <CardTitle className="text-xl flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-rose-600" />
            Booking Slot Configuration
          </CardTitle>
          <CardDescription>
            Choose the duration per booking slot and maximum bookings allowed in each slot.
          </CardDescription>
        </div>
        <Button
          type="button"
          onClick={handleSave}
          disabled={saving}
          size="sm"
          className="gap-2 bg-rose-600 hover:bg-rose-700 text-white"
        >
          <Save className="h-4 w-4" />
          Save Slot Settings
        </Button>
      </CardHeader>
      <CardContent className="p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold flex items-center gap-1.5">
              <Clock className="size-3.5 text-rose-600" />
              Slot Duration per Booking
            </Label>
            <select
              value={slotDuration}
              onChange={(e) => setSlotDuration(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-md border bg-background text-xs"
            >
              {SLOT_DURATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold flex items-center gap-1.5">
              <Users className="size-3.5 text-rose-600" />
              Max Bookings Allowed per Slot
            </Label>
            <Input
              type="number"
              min={1}
              max={100}
              value={maxBookingsPerSlot}
              onChange={(e) => setMaxBookingsPerSlot(Math.max(1, Number(e.target.value) || 1))}
              className="h-9 text-xs"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
