"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Calendar,
  Clock,
  MapPin,
  Building2,
  ShieldCheck,
  CheckCircle2,
  Ticket,
  Users,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl, buildDiscoverySeoUrl, slugify } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import {
  UnifiedListingDetailShell,
  type DetailQuickStat,
} from "@/components/public/unified-listing-detail-shell";

interface Props {
  event: any;
  owner?: any;
}

export function PublicEventDetailView({ event, owner }: Props) {
  const [registerOpen, setRegisterOpen] = useState(false);

  const eventTitle = event.title || event.name || "Featured Event";
  const ownerName = owner?.name || event.organizer_name || event.business_name || "Event Organizer";
  const eventLocation =
    [event.venue_name, event.city, event.state].filter(Boolean).join(", ") || event.address || "Varanasi, India";
  const ownerPhone = owner?.phone || event.phone || "+91 94152 20304";
  const ownerWhatsapp = owner?.whatsapp || event.whatsapp || ownerPhone.replace(/[^0-9]/g, "");
  const businessSlug = owner?.slug || event.business_slug || event.business_id;
  const businessUrl =
    owner && (owner.category_slug || owner.category_name)
      ? buildBusinessSeoUrl(owner)
      : businessSlug
      ? `/business/${businessSlug}`
      : "#";

  const price = Number(event.price || 0);
  const isFree = Boolean(event.is_free || price === 0);
  const imageUrl = event.image_url || event.default_image_url || "/placeholder-event.jpg";

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: eventTitle,
          text: `Check out ${eventTitle} in ${eventLocation}`,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Event link copied to clipboard!");
    }
  };

  const formattedDate = event.start_date
    ? new Date(event.start_date).toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

  const quickStats: DetailQuickStat[] = [
    {
      label: "Event Date",
      value: <span suppressHydrationWarning>{formattedDate || "Announced Soon"}</span>,
      icon: <Calendar className="size-4" />,
      iconWrapClassName: "bg-purple-500/10 text-purple-600",
    },
    {
      label: "Timings",
      value: event.start_time ? `${event.start_time}${event.end_time ? ` - ${event.end_time}` : ""}` : "Full Day",
      icon: <Clock className="size-4" />,
      iconWrapClassName: "bg-indigo-500/10 text-indigo-600",
    },
    {
      label: "Entry Access",
      value: isFree ? "Free Registration" : "Pass Required",
      icon: <Users className="size-4" />,
      iconWrapClassName: "bg-blue-500/10 text-blue-600",
    },
    {
      label: "Status",
      value: "Verified Event",
      icon: <ShieldCheck className="size-4" />,
      iconWrapClassName: "bg-emerald-500/10 text-emerald-600",
    },
  ];

  const categoryBreadcrumbHref = event.category_name
    ? buildDiscoverySeoUrl({
        type: "event",
        category: event.category_slug || event.category_name,
        location: event.city,
      })
    : undefined;

  return (
    <UnifiedListingDetailShell
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Events", href: "/events" },
        ...(event.category_name ? [{ label: event.category_name, href: categoryBreadcrumbHref }] : []),
        { label: eventTitle, className: "text-purple-600 font-semibold truncate max-w-[240px]" },
      ]}
      adContext={{
        section: "event",
        city: event.city || owner?.city || null,
        area: event.locality || owner?.locality || null,
        businessCategoryId: owner?.category_id || event.business_category_id || null,
        categoryId: event.category_id || null,
        subcategoryId: event.subcategory_id || null,
      }}
      title={eventTitle}
      onShare={handleShare}
      imageUrl={imageUrl}
      imageAlt={eventTitle}
      imageTopLeftBadges={
        <Badge className={isFree ? "bg-emerald-600 text-white font-semibold text-xs border-0" : "bg-purple-600 text-white font-semibold text-xs border-0"}>
          {isFree ? "Free Entry" : `₹${price.toLocaleString("en-IN")}`}
        </Badge>
      }
      stats={quickStats}
      topBadges={
        <>
          <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 font-bold text-xs">
            {event.category_name || "Live Event"}
          </Badge>
          <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-300 bg-emerald-50/60 font-semibold">
            {isFree ? "Open Registration" : "Passes Available"}
          </Badge>
        </>
      }
      providerPrefix="Organized by"
      providerName={ownerName}
      providerUrl={businessUrl}
      providerIcon={<Building2 className="size-3.5 text-purple-600 shrink-0" />}
      isVerified={Boolean(owner?.is_verified)}
      verifiedAt={owner?.verified_at}
      verifiedLabel="Verified Organizer"
      locationText={eventLocation}
      locationIconClassName="text-purple-600"
      priceLabel="Pass Price"
      priceValue={isFree ? "Free" : `₹${price.toLocaleString("en-IN")}`}
      priceValueClassName="text-purple-600"
      priceUnit={!isFree ? "/ attendee" : null}
      priceCaption={
        isFree
          ? "Complimentary entry with prior online registration"
          : "Includes all-access pass and event materials"
      }
      primaryActions={
        <Button
          size="lg"
          onClick={(e) => {
            if (!checkBuyerActionAllowed("Please sign in to register or book passes for this event", "make bookings", e)) return;
            setRegisterOpen(true);
          }}
          className="w-full text-sm font-bold h-11 cursor-pointer bg-purple-600 hover:bg-purple-700 text-white shadow-sm gap-2"
        >
          <Ticket className="size-4" />
          {isFree ? "Register for Free Pass" : "Book Event Pass"}
        </Button>
      }
      quickActions={{
        phone: ownerPhone,
        whatsapp: ownerWhatsapp,
        email: owner?.email || event.email,
        whatsappText: `Hi, I have a query regarding "${eventTitle}" at ${eventLocation}.`,
        emailSubject: `Event Pass Enquiry: ${eventTitle}`,
        onEnquiryEmailFallback: () => setRegisterOpen(true),
        cartItem: {
          id: `evt_${event.id}`,
          name: eventTitle,
          price: isFree ? 0 : price,
          brand: ownerName,
          unit: "Pass",
          business_id: owner?.id || event.business_id || null,
          institution_id: owner?.institution_id || event.institution_id || null,
          business_name: ownerName,
          item_type: "service",
          vertical_type: "event",
        },
      }}
      belowSplitContent={
        <>
          <div className="space-y-3">
            <h3 className="text-base font-bold text-foreground">About This Event</h3>
            <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
              {event.description ||
                `${eventTitle} brings together top participants, industry leaders, and guests at ${eventLocation}. Join us for an engaging program, networking opportunities, and memorable experiences.`}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t">
            <h3 className="text-base font-bold text-foreground">Event Highlights &amp; Inclusions</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {[
                "Official attendee badge & welcome kit",
                "Full access to keynote sessions and exhibition pavilions",
                "Exclusive networking lounge with industry experts",
                "Complimentary refreshment and tea breaks",
                "Digital event guide & schedule walkthrough",
                "Participation certificate (where applicable)",
              ].map((item, idx) => (
                <div key={idx} className="flex items-start gap-2 text-foreground/80">
                  <CheckCircle2 className="size-4 text-purple-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          {event.venue_name && (
            <div className="p-4 rounded-xl bg-muted/40 border space-y-1">
              <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <MapPin className="size-3.5 text-purple-600" /> Venue &amp; Directions
              </h4>
              <p className="text-xs text-muted-foreground">
                {event.venue_name}
                {event.address && ` — ${event.address}`}
                {event.city && `, ${event.city}`}
              </p>
            </div>
          )}
        </>
      }
      afterMiddleAd={
        <div className="p-6 rounded-2xl bg-card border shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-foreground">
              Looking for more events &amp; expos in {event.city || "Varanasi"}?
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Discover conferences, festivals, exhibitions, workshops, and trade shows.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Button asChild variant="outline" size="sm" className="text-xs">
              <Link href={`/events-in-${event.city ? slugify(event.city) : "varanasi"}`}>
                Events in {event.city || "Varanasi"}
              </Link>
            </Button>
            <Button asChild size="sm" className="bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold">
              <Link href="/events">
                Browse All Events <ArrowRight className="size-3.5 ml-1" />
              </Link>
            </Button>
          </div>
        </div>
      }
      modalContent={
        <UnifiedActionDialog
          open={registerOpen}
          onOpenChange={setRegisterOpen}
          item={{
            id: event.id,
            name: eventTitle,
            verticalType: "event",
            price: isFree ? 0 : price,
            providerName: ownerName,
            providerAddress: eventLocation,
            providerPhone: ownerPhone,
            businessId: owner?.id || event.business_id || null,
            institutionId: owner?.institution_id || event.institution_id || null,
            sellerUserId: owner?.user_id || event.user_id || null,
            defaultNotes: `Hi, I am interested in attending "${eventTitle}". Please confirm my registration and pass details.`,
          }}
        />
      }
    />
  );
}
