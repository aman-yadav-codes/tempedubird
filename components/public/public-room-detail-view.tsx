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
import { toast } from "sonner";
import { useAuthStore, checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import { ListingQuickActions } from "@/components/public/listing-quick-actions";
import { PortalBannerAd } from "@/components/public/portal-banner-ad";

interface Props {
  room: any;
  hotel?: any;
}

export function PublicRoomDetailView({ room, hotel }: Props) {
  const { user } = useAuthStore();

  const [bookingModalOpen, setBookingModalOpen] = useState(false);

  const price = Number(room.price || room.price_per_night || 0);
  const hotelName = hotel?.name || room.business_name || "Verified Local Hotel";
  const hotelLocation = [room.business_locality || hotel?.locality, room.business_city || hotel?.city, room.business_state || hotel?.state].filter(Boolean).join(", ") || "Varanasi";
  const hotelPhone = hotel?.phone || room.business_phone || "+91 9415887766";
  const hotelWhatsapp = hotel?.whatsapp || room.business_whatsapp || hotelPhone.replace(/[^0-9]/g, "");
  const businessSlug = hotel?.slug || room.business_slug || room.business_id;
  const businessUrl =
    hotel && (hotel.category_slug || hotel.category_name)
      ? buildBusinessSeoUrl(hotel)
      : businessSlug
      ? `/business/${businessSlug}`
      : "#";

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

  return (
    <div className="flex-1 bg-slate-50/50">
      {/* Top Breadcrumb */}
      <div className="bg-background border-b border-border/60 py-3 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center flex-wrap gap-2 text-xs text-muted-foreground font-medium">
          <Link href="/" className="hover:text-foreground transition-colors">Home</Link>
          <ChevronRight className="size-3.5" />
          <Link href="/rooms" className="hover:text-foreground transition-colors">Hotel Rooms & Stays</Link>
          <ChevronRight className="size-3.5" />
          <Link href={`/rooms-in-${(room.business_city || "varanasi").toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-")}`} className="hover:text-foreground transition-colors">
            {room.business_city || "Varanasi"}
          </Link>
          <ChevronRight className="size-3.5" />
          <span className="text-foreground font-semibold truncate max-w-[200px] sm:max-w-xs">{room.name || room.title}</span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4 sm:pt-8">
        <PortalBannerAd
          section="room"
          placement="top"
          pageKind="detail"
          city={room.business_city || hotel?.city || null}
          area={room.locality || hotel?.locality || null}
          businessCategoryId={hotel?.category_id || room.business_category_id || null}
          categoryId={room.category_id || null}
          subcategoryId={room.subcategory_id || null}
          hideFallback
          className="mb-6"
        />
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
            <div className="space-y-3 pt-2">
              <Button
                size="lg"
                onClick={(e) => {
                  if (!checkBuyerActionAllowed("Please sign in to book or enquire about this room", "make bookings or send enquiries", e)) return;
                  setBookingModalOpen(true);
                }}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md h-12 gap-2"
              >
                <BedDouble className="size-4" /> Book Room / Enquire
              </Button>
              <ListingQuickActions
                phone={hotelPhone}
                whatsapp={hotelWhatsapp}
                email={hotel?.email || room.business_email}
                whatsappText={`Hi, I am interested in booking "${room.name || room.title}".`}
                emailSubject={`Room Booking Enquiry: ${room.name || room.title}`}
                onEnquiryEmailFallback={() => setBookingModalOpen(true)}
                cartItem={{
                  id: `room_${room.id}`,
                  name: room.name || room.title,
                  price: price,
                  image_url: imageUrl,
                  brand: hotelName,
                  unit: "Night",
                  business_id: room.business_id || hotel?.id || null,
                  business_name: hotelName,
                  business_slug: businessSlug ? String(businessSlug) : null,
                  item_type: "service",
                  vertical_type: "room",
                }}
              />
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

            <PortalBannerAd
              section="room"
              placement="middle"
              pageKind="detail"
              city={room.business_city || hotel?.city || null}
              area={room.locality || hotel?.locality || null}
              businessCategoryId={hotel?.category_id || room.business_category_id || null}
              categoryId={room.category_id || null}
              subcategoryId={room.subcategory_id || null}
              spotIndex={1}
              hideFallback
              className="mt-6"
            />
            <PortalBannerAd
              section="room"
              placement="right_sidebar"
              pageKind="detail"
              city={room.business_city || hotel?.city || null}
              area={room.locality || hotel?.locality || null}
              businessCategoryId={hotel?.category_id || room.business_category_id || null}
              categoryId={room.category_id || null}
              subcategoryId={room.subcategory_id || null}
              spotIndex={2}
              hideFallback
              className="mt-4"
            />
          </div>
        </div>
      </div>

      {/* Unified Room Booking Dialog */}
      <UnifiedActionDialog
        open={bookingModalOpen}
        onOpenChange={setBookingModalOpen}
        item={{
          id: room.id,
          name: room.name || room.title || "Room",
          verticalType: "room",
          price: price,
          providerName: hotelName,
          providerAddress: hotelLocation,
          providerPhone: hotelPhone,
          businessId: room.business_id || hotel?.id || null,
          institutionId: hotel?.institution_id || room.institution_id || null,
          sellerUserId: hotel?.user_id || room.user_id || null,
          defaultNotes: `Hi, I would like to book "${room.name || room.title}". Please confirm availability and tariff details.`,
        }}
      />
    </div>
  );
}
