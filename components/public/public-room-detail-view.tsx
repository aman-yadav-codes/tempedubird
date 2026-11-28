"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  BedDouble,
  Building2,
  MapPin,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  Share2,
  Phone,
  MessageCircle,
  Users,
  Maximize2,
  Wifi,
  Sparkles,
  Calendar,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { useAuthStore, checkAuthOrPrompt } from "@/store";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";

interface Props {
  room: any;
  hotel?: any;
}

export function PublicRoomDetailView({ room, hotel }: Props) {
  const { user } = useAuthStore();

  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: user?.full_name || "",
    email: user?.email || "",
    phone: user?.phone || "",
    checkInDate: "",
    checkOutDate: "",
    guests: "2",
    notes: `Hi, I am interested in booking "${room.name || room.title}". Please confirm availability and tariff details.`,
  });
  const [submitting, setSubmitting] = useState(false);

  const price = Number(room.price || room.price_per_night || 0);
  const hotelName = hotel?.name || room.business_name || "Verified Local Hotel";
  const hotelLocation = [room.business_locality || hotel?.locality, room.business_city || hotel?.city, room.business_state || hotel?.state].filter(Boolean).join(", ") || "Varanasi";
  const hotelPhone = hotel?.phone || room.business_phone || "+91 9415887766";
  const hotelWhatsapp = hotel?.whatsapp || room.business_whatsapp || hotelPhone.replace(/[^0-9]/g, "");
  const businessSlug = hotel?.slug || room.business_slug || room.business_id;
  const businessUrl = businessSlug ? `/business/${businessSlug}` : (hotel ? buildBusinessSeoUrl(hotel) : "#");

  const imageUrl = room.image_url || room.default_image_url || room.featured_image || "https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80";

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator.share({
        title: room.name || room.title,
        text: `Check out ${room.name || room.title} at ${hotelName} in ${hotelLocation}`,
        url: window.location.href,
      }).catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Room URL copied to clipboard!");
    }
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.phone.trim()) {
      toast.error("Please provide your phone number");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business_id: room.business_id || hotel?.id,
          name: form.name.trim() || "Guest",
          phone: form.phone.trim(),
          email: form.email.trim() || undefined,
          message: form.notes.trim(),
          source: "room_detail_page",
          metadata: {
            room_id: room.id,
            room_title: room.name || room.title,
            price_per_night: price,
            check_in: form.checkInDate,
            check_out: form.checkOutDate,
            guests: form.guests,
          },
        }),
      });
      const data = await res.json();
      if (res.ok && (data.success || data.id)) {
        toast.success("Booking enquiry sent successfully! The hotel reservation team will contact you shortly.");
        setBookingModalOpen(false);
      } else {
        toast.error(data.error || "Failed to submit enquiry. Please call directly.");
      }
    } catch {
      toast.error("Network error. Please call the hotel directly.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/50 pb-16">
      {/* Top Breadcrumb */}
      <div className="bg-background border-b border-border/60 py-3 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center flex-wrap gap-2 text-xs text-muted-foreground font-medium">
          <Link href="/" className="hover:text-foreground transition-colors">Home</Link>
          <ChevronRight className="size-3.5" />
          <Link href="/explore?type=rooms" className="hover:text-foreground transition-colors">Hotel Rooms & Stays</Link>
          <ChevronRight className="size-3.5" />
          <Link href={`/explore?type=rooms&city=${encodeURIComponent(room.business_city || "Varanasi")}`} className="hover:text-foreground transition-colors">
            {room.business_city || "Varanasi"}
          </Link>
          <ChevronRight className="size-3.5" />
          <span className="text-foreground font-semibold truncate max-w-[200px] sm:max-w-xs">{room.name || room.title}</span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* LEFT COLUMN: Room Image & Highlights (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="relative rounded-2xl overflow-hidden border border-border/80 bg-background shadow-xs aspect-4/3 w-full">
              <Image
                src={imageUrl}
                alt={room.name || room.title}
                fill
                priority
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 40vw"
              />
              <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 z-10">
                <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm">
                  <CheckCircle2 className="size-3" /> Verified Accommodation
                </Badge>
                {room.is_featured && (
                  <Badge className="bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm">
                    <Sparkles className="size-3" /> Featured Stay
                  </Badge>
                )}
              </div>
            </div>

            {/* Quick Metrics Cards */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-border/70 bg-background p-3 flex items-center gap-3">
                <div className="size-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <Users className="size-5" />
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground font-medium">Capacity</div>
                  <div className="text-sm font-bold text-foreground">
                    {room.max_adults ? `${room.max_adults} Adults` : "2 Guests"}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-background p-3 flex items-center gap-3">
                <div className="size-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Maximize2 className="size-5" />
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground font-medium">Room Size</div>
                  <div className="text-sm font-bold text-foreground">
                    {room.room_size_sqft ? `${room.room_size_sqft} sq.ft` : "Spacious Suite"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Room Details & Actions (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <Badge variant="outline" className="border-indigo-200 text-indigo-600 bg-indigo-50/50 text-xs font-semibold px-2.5 py-0.5">
                  <BedDouble className="size-3 mr-1" />
                  {room.room_type_name || room.category_name || "Hotel Room"}
                </Badge>
                <Button variant="ghost" size="sm" onClick={handleShare} className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                  <Share2 className="size-3.5" /> Share
                </Button>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                {room.name || room.title}
              </h1>

              {/* Price */}
              <div className="flex items-baseline gap-3 pt-2">
                <span className="text-3xl sm:text-4xl font-black text-indigo-600 tracking-tight">
                  ₹{price.toFixed(0)}
                </span>
                <span className="text-sm text-muted-foreground font-medium">/ night + taxes</span>
              </div>
            </div>

            {/* Description */}
            <div className="space-y-2 border-t border-border/60 pt-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Room Overview</h2>
              <p className="text-sm sm:text-base text-foreground/90 leading-relaxed whitespace-pre-line">
                {room.description || "Well-appointed guest room featuring comfortable bedding, climate control, complimentary high-speed Wi-Fi, and personalized hospitality service."}
              </p>
            </div>

            {/* Check-in / Check-out */}
            <div className="grid grid-cols-2 gap-3 border-t border-border/60 pt-4">
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground font-medium">Check-In Time</span>
                <p className="text-sm font-semibold text-foreground">{room.check_in_time || "14:00 (2:00 PM)"}</p>
              </div>
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground font-medium">Check-Out Time</span>
                <p className="text-sm font-semibold text-foreground">{room.check_out_time || "11:00 (11:00 AM)"}</p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                size="lg"
                onClick={(e) => {
                  if (!checkAuthOrPrompt("Please sign in to book or enquire about this room", e)) return;
                  setBookingModalOpen(true);
                }}
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md h-12 gap-2"
              >
                <BedDouble className="size-4" /> Book Room / Enquire
              </Button>
              {hotelPhone && (
                <Button
                  size="lg"
                  variant="outline"
                  asChild
                  className="border-border hover:bg-muted/60 font-semibold text-sm h-12 gap-2"
                >
                  <a
                    href={`tel:${hotelPhone}`}
                    onClick={(e) => {
                      if (!checkAuthOrPrompt("Please sign in to contact or call the hotel", e)) return;
                    }}
                  >
                    <Phone className="size-4 text-emerald-600" /> Call Hotel
                  </a>
                </Button>
              )}
              {hotelWhatsapp && (
                <Button
                  size="lg"
                  variant="outline"
                  asChild
                  className="border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/50 text-emerald-700 font-semibold text-sm h-12 gap-2"
                >
                  <a
                    href={`https://wa.me/${hotelWhatsapp}?text=${encodeURIComponent(`Hi, I am interested in booking "${room.name || room.title}".`)}`}
                    onClick={(e) => {
                      if (!checkAuthOrPrompt("Please sign in to message on WhatsApp", e)) return;
                    }}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="size-4 text-emerald-600" /> WhatsApp
                  </a>
                </Button>
              )}
            </div>

            {/* Hotel Profile Card */}
            <Card className="rounded-2xl border border-border/80 shadow-xs overflow-hidden mt-6 bg-background">
              <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Building2 className="size-4 text-indigo-600" />
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Property & Host</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-foreground">
                    {hotelName}
                  </h3>
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="size-3.5 text-muted-foreground/70 shrink-0" />
                    {hotelLocation}
                  </p>
                </div>
                {businessUrl !== "#" && (
                  <Button asChild variant="secondary" size="sm" className="gap-1.5 font-semibold text-xs shrink-0">
                    <Link href={businessUrl}>
                      View Hotel Profile <ArrowRight className="size-3.5" />
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>

          </div>
        </div>
      </div>

      {/* Booking Dialog */}
      <Dialog open={bookingModalOpen} onOpenChange={setBookingModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <BedDouble className="size-5 text-indigo-600" />
              Book / Enquire: {room.name || room.title}
            </DialogTitle>
            <DialogDescription>
              Submit your booking enquiry to <strong>{hotelName}</strong>. The reservation desk will contact you to confirm.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleBookingSubmit} className="space-y-3.5 py-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Guest Full Name *</label>
              <Input
                placeholder="e.g. Rahul Sharma"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                className="text-xs h-9"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Phone Number *</label>
                <Input
                  type="tel"
                  placeholder="e.g. 9876543210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  required
                  className="text-xs h-9"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Number of Guests</label>
                <Input
                  type="number"
                  min="1"
                  value={form.guests}
                  onChange={(e) => setForm({ ...form, guests: e.target.value })}
                  className="text-xs h-9"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Check-in Date</label>
                <Input
                  type="date"
                  value={form.checkInDate}
                  onChange={(e) => setForm({ ...form, checkInDate: e.target.value })}
                  className="text-xs h-9"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Check-out Date</label>
                <Input
                  type="date"
                  value={form.checkOutDate}
                  onChange={(e) => setForm({ ...form, checkOutDate: e.target.value })}
                  className="text-xs h-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Special Requests</label>
              <Textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="text-xs resize-none"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setBookingModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-1.5">
                {submitting ? "Sending..." : "Confirm & Send Enquiry"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
