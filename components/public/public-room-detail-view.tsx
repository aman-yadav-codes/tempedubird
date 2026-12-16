"use client";

import React, { useState } from "react";
import {
  BedDouble,
  Building2,
  CheckCircle2,
  Users,
  Maximize2,
  Sparkles,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import {
  UnifiedListingDetailShell,
  type DetailQuickStat,
} from "@/components/public/unified-listing-detail-shell";

interface Props {
  room: any;
  hotel?: any;
}

export function PublicRoomDetailView({ room, hotel }: Props) {
  const [bookingModalOpen, setBookingModalOpen] = useState(false);

  const roomTitle = room.name || room.title || "Guest Room";
  const price = Number(room.price || room.price_per_night || 0);
  const hotelName = hotel?.name || room.business_name || "Verified Local Hotel";
  const hotelLocation =
    [room.business_locality || hotel?.locality, room.business_city || hotel?.city, room.business_state || hotel?.state]
      .filter(Boolean)
      .join(", ") || "Varanasi";
  const hotelPhone = hotel?.phone || room.business_phone || "+91 9415887766";
  const hotelWhatsapp = hotel?.whatsapp || room.business_whatsapp || hotelPhone.replace(/[^0-9]/g, "");
  const businessSlug = hotel?.slug || room.business_slug || room.business_id;
  const businessUrl =
    hotel && (hotel.category_slug || hotel.category_name)
      ? buildBusinessSeoUrl(hotel)
      : businessSlug
      ? `/business/${businessSlug}`
      : "#";

  const imageUrl =
    room.image_url ||
    room.default_image_url ||
    room.featured_image ||
    "https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80";

  const citySlug = (room.business_city || hotel?.city || "varanasi")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-");

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: roomTitle,
          text: `Check out ${roomTitle} at ${hotelName} in ${hotelLocation}`,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Room URL copied to clipboard!");
    }
  };

  const quickStats: DetailQuickStat[] = [
    {
      label: "Capacity",
      value: room.max_adults ? `${room.max_adults} Adults` : "2 Guests",
      icon: <Users className="size-4" />,
      iconWrapClassName: "bg-indigo-500/10 text-indigo-600",
    },
    {
      label: "Room Size",
      value: room.room_size_sqft ? `${room.room_size_sqft} sq.ft` : "Spacious Suite",
      icon: <Maximize2 className="size-4" />,
      iconWrapClassName: "bg-emerald-500/10 text-emerald-600",
    },
    {
      label: "Check-In",
      value: room.check_in_time || "14:00 (2:00 PM)",
      icon: <Clock className="size-4" />,
      iconWrapClassName: "bg-blue-500/10 text-blue-600",
    },
    {
      label: "Check-Out",
      value: room.check_out_time || "11:00 (11:00 AM)",
      icon: <Clock className="size-4" />,
      iconWrapClassName: "bg-amber-500/10 text-amber-600",
    },
  ];

  return (
    <UnifiedListingDetailShell
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Hotel Rooms & Stays", href: "/rooms" },
        { label: room.business_city || hotel?.city || "Varanasi", href: `/rooms-in-${citySlug}` },
        { label: roomTitle, className: "text-indigo-600 font-semibold truncate max-w-[240px]" },
      ]}
      adContext={{
        section: "room",
        city: room.business_city || hotel?.city || null,
        area: room.locality || hotel?.locality || null,
        businessCategoryId: hotel?.category_id || room.business_category_id || null,
        categoryId: room.category_id || null,
        subcategoryId: room.subcategory_id || null,
      }}
      title={roomTitle}
      onShare={handleShare}
      imageUrl={imageUrl}
      imageAlt={roomTitle}
      imageTopLeftBadges={
        <>
          <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
            <CheckCircle2 className="size-3" /> Verified Accommodation
          </Badge>
          {room.is_featured && (
            <Badge className="bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
              <Sparkles className="size-3" /> Featured Stay
            </Badge>
          )}
        </>
      }
      stats={quickStats}
      topBadges={
        <>
          <Badge variant="outline" className="border-indigo-200 text-indigo-600 bg-indigo-50/70 text-xs font-bold px-2.5 py-0.5">
            <BedDouble className="size-3 mr-1" />
            {room.room_type_name || room.category_name || "Hotel Room"}
          </Badge>
          <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-300 bg-emerald-50/60 font-semibold">
            Available for Booking
          </Badge>
        </>
      }
      providerPrefix="Hosted by"
      providerName={hotelName}
      providerUrl={businessUrl}
      providerIcon={<Building2 className="size-3.5 text-indigo-600 shrink-0" />}
      isVerified={Boolean(hotel?.is_verified)}
      verifiedAt={hotel?.verified_at}
      verifiedLabel="Verified Stay"
      locationText={hotelLocation}
      locationIconClassName="text-indigo-600"
      priceLabel="Room Tariff"
      priceValue={`₹${price.toFixed(0)}`}
      priceValueClassName="text-indigo-600"
      priceUnit="/ night + taxes"
      priceCaption="Complimentary Wi-Fi, housekeeping & flexible check-in"
      primaryActions={
        <Button
          size="lg"
          onClick={(e) => {
            if (!checkBuyerActionAllowed("Please sign in to book or enquire about this room", "make bookings or send enquiries", e)) return;
            setBookingModalOpen(true);
          }}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-sm h-11 gap-2 cursor-pointer"
        >
          <BedDouble className="size-4" /> Book Room / Enquire
        </Button>
      }
      quickActions={{
        phone: hotelPhone,
        whatsapp: hotelWhatsapp,
        email: hotel?.email || room.business_email,
        whatsappText: `Hi, I am interested in booking "${roomTitle}".`,
        emailSubject: `Room Booking Enquiry: ${roomTitle}`,
        onEnquiryEmailFallback: () => setBookingModalOpen(true),
        cartItem: {
          id: `room_${room.id}`,
          name: roomTitle,
          price: price,
          image_url: imageUrl,
          brand: hotelName,
          unit: "Night",
          business_id: room.business_id || hotel?.id || null,
          business_name: hotelName,
          business_slug: businessSlug ? String(businessSlug) : null,
          item_type: "service",
          vertical_type: "room",
        },
      }}
      belowSplitContent={
        <div className="space-y-3">
          <h2 className="text-base font-bold text-foreground">Room Overview</h2>
          <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
            {room.description ||
              "Well-appointed guest room featuring comfortable bedding, climate control, complimentary high-speed Wi-Fi, and personalized hospitality service."}
          </p>
        </div>
      }
      modalContent={
        <UnifiedActionDialog
          open={bookingModalOpen}
          onOpenChange={setBookingModalOpen}
          item={{
            id: room.id,
            name: roomTitle,
            verticalType: "room",
            price: price,
            providerName: hotelName,
            providerAddress: hotelLocation,
            providerPhone: hotelPhone,
            businessId: room.business_id || hotel?.id || null,
            institutionId: hotel?.institution_id || room.institution_id || null,
            sellerUserId: hotel?.user_id || room.user_id || null,
            defaultNotes: `Hi, I would like to book "${roomTitle}". Please confirm availability and tariff details.`,
          }}
        />
      }
    />
  );
}
