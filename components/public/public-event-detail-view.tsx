"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Calendar,
  Clock,
  MapPin,
  Building2,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  Share2,
  Phone,
  MessageCircle,
  ArrowRight,
  Ticket,
  Users,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { useAuthStore, checkBuyerActionAllowed } from "@/store";
import { buildDiscoverySeoUrl, slugify } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import { ListingQuickActions } from "@/components/public/listing-quick-actions";
import { PortalBannerAd } from "@/components/public/portal-banner-ad";

interface Props {
  event: any;
  owner?: any;
}

export function PublicEventDetailView({ event, owner }: Props) {
  const { user } = useAuthStore();

  const [registerOpen, setRegisterOpen] = useState(false);

  const ownerName =
    owner?.name ||
    event.organizer_name ||
    event.business_name ||
    "Event Organizer";
  const eventLocation =
    [event.venue_name, event.city, event.state].filter(Boolean).join(", ") ||
    event.address ||
    "Varanasi, India";
  const ownerPhone = owner?.phone || event.phone || "+91 94152 20304";
  const ownerWhatsapp =
    owner?.whatsapp ||
    event.whatsapp ||
    ownerPhone.replace(/[^0-9]/g, "");
  const businessSlug = owner?.slug || event.business_slug || event.business_id;

  const price = Number(event.price || 0);
  const isFree = Boolean(event.is_free || price === 0);

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: event.title || event.name,
          text: `Check out ${event.title || event.name} in ${eventLocation}`,
          url: window.location.href,
        })
        .catch(() => { });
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

  return (
    <div className="flex-1 bg-muted/20">
      {/* Breadcrumb Header */}
      <div className="border-b bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <Link href="/" className="hover:text-primary transition-colors">
              Home
            </Link>
            <ChevronRight className="size-3" />
            <Link
              href="/events"
              className="hover:text-primary transition-colors"
            >
              Events
            </Link>
            {event.category_name && (
              <>
                <ChevronRight className="size-3" />
                <Link
                  href={buildDiscoverySeoUrl({
                    type: "event",
                    category: event.category_slug || event.category_name,
                    location: event.city,
                  })}
                  className="hover:text-primary font-medium transition-colors"
                >
                  {event.category_name}
                </Link>
              </>
            )}
            <ChevronRight className="size-3" />
            <span className="text-purple-600 font-semibold truncate max-w-[240px]">
              {event.title || event.name}
            </span>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4 sm:pt-8">
        <PortalBannerAd
          section="event"
          placement="top"
          pageKind="detail"
          city={event.city || owner?.city || null}
          area={event.locality || owner?.locality || null}
          businessCategoryId={owner?.category_id || event.business_category_id || null}
          categoryId={event.category_id || null}
          subcategoryId={event.subcategory_id || null}
          hideFallback
          className="mb-6"
        />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Event Content (2 Cols) */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="rounded-2xl border shadow-xs overflow-hidden bg-card">
              <div className="relative aspect-video sm:aspect-21/9 bg-muted overflow-hidden">
                <Image
                  src={
                    event.image_url ||
                    event.default_image_url ||
                    "/placeholder-event.jpg"
                  }
                  alt={event.title || event.name}
                  fill
                  priority
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <div className="absolute top-4 left-4 flex gap-2">
                  <Badge
                    className={
                      isFree
                        ? "bg-emerald-600 text-white font-bold text-xs shadow-sm"
                        : "bg-purple-600 text-white font-bold text-xs shadow-sm"
                    }
                  >
                    {isFree ? "Free Entry" : `₹${price.toLocaleString("en-IN")}`}
                  </Badge>
                  {event.category_name && (
                    <Badge
                      variant="secondary"
                      className="bg-black/60 text-white backdrop-blur-xs text-xs"
                    >
                      {event.category_name}
                    </Badge>
                  )}
                </div>
                <div className="absolute top-4 right-4">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="size-8 p-0 rounded-full bg-black/60 text-white hover:bg-black/80 backdrop-blur-xs border-0"
                    onClick={handleShare}
                  >
                    <Share2 className="size-3.5" />
                  </Button>
                </div>
                <div className="absolute bottom-4 left-4 right-4 text-white">
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {event.title || event.name}
                  </h1>
                  <p className="text-xs sm:text-sm text-white/85 mt-1 flex items-center gap-2">
                    <MapPin className="size-3.5 text-purple-400 shrink-0" />
                    <span>{eventLocation}</span>
                  </p>
                </div>
              </div>

              <CardContent className="p-6 space-y-6">
                {/* Date & Time Highlights */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-purple-50/50 border border-purple-100">
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">
                      Date
                    </span>
                    <span suppressHydrationWarning className="text-xs font-bold text-foreground flex items-center gap-1 mt-0.5">
                      <Calendar className="size-3.5 text-purple-600" />
                      {formattedDate || "Announced Soon"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">
                      Timings
                    </span>
                    <span className="text-xs font-bold text-foreground flex items-center gap-1 mt-0.5">
                      <Clock className="size-3.5 text-purple-600" />
                      {event.start_time
                        ? `${event.start_time}${event.end_time ? ` - ${event.end_time}` : ""}`
                        : "Full Day"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">
                      Entry Access
                    </span>
                    <span className="text-xs font-bold text-foreground truncate mt-0.5 block">
                      {isFree ? "Free Registration" : "Entry Pass Required"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">
                      Status
                    </span>
                    <span className="text-xs font-bold text-emerald-600 flex items-center gap-1 mt-0.5">
                      <ShieldCheck className="size-3.5" />
                      Verified Event
                    </span>
                  </div>
                </div>

                {/* Event Overview */}
                <div className="space-y-3">
                  <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                    <Sparkles className="size-4 text-purple-600" />
                    About This Event
                  </h3>
                  <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
                    {event.description ||
                      `${event.title || event.name} brings together top participants, industry leaders, and guests at ${eventLocation}. Join us for an engaging program, networking opportunities, and memorable experiences.`}
                  </div>
                </div>

                {/* Key Highlights */}
                <div className="space-y-3 pt-2 border-t">
                  <h3 className="text-base font-bold text-foreground">
                    Event Highlights & Inclusions
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      "Official attendee badge & welcome kit",
                      "Full access to keynote sessions and exhibition pavilions",
                      "Exclusive networking lounge with industry experts",
                      "Complimentary refreshment and tea breaks",
                      "Digital event guide & schedule walkthrough",
                      "Participation certificate (where applicable)",
                    ].map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2 text-foreground/80"
                      >
                        <CheckCircle2 className="size-4 text-purple-600 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Venue Details */}
                {event.venue_name && (
                  <div className="p-4 rounded-xl bg-muted/40 border space-y-1">
                    <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <MapPin className="size-3.5 text-purple-600" /> Venue &
                      Directions
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      {event.venue_name}
                      {event.address && ` — ${event.address}`}
                      {event.city && `, ${event.city}`}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
            <PortalBannerAd
              section="event"
              placement="middle"
              pageKind="detail"
              city={event.city || owner?.city || null}
              area={event.locality || owner?.locality || null}
              businessCategoryId={owner?.category_id || event.business_category_id || null}
              categoryId={event.category_id || null}
              subcategoryId={event.subcategory_id || null}
              spotIndex={1}
              hideFallback
            />
          </div>

          {/* Right Column (Registration & Organizer) */}
          <div className="space-y-6 sticky-right-sidebar">
            <Card className="py-0 gap-0 rounded-2xl border shadow-md bg-card overflow-hidden">
              <div className="p-5 space-y-5">
                <div>
                  <span className="text-xs text-muted-foreground font-semibold">
                    Pass Price
                  </span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-3xl font-black text-foreground">
                      {isFree
                        ? "Free"
                        : `₹${price.toLocaleString("en-IN")}`}
                    </span>
                    {!isFree && (
                      <span className="text-xs text-muted-foreground">
                        / attendee
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {isFree
                      ? "Complimentary entry with prior online registration"
                      : "Includes all access pass and event materials"}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Button
                    onClick={(e) => {
                      if (!checkBuyerActionAllowed("Please sign in to register or book passes for this event", "make bookings", e)) return;
                      setRegisterOpen(true);
                    }}
                    className="w-full text-xs font-bold py-5 cursor-pointer bg-purple-600 hover:bg-purple-700 text-white shadow-sm"
                  >
                    <Ticket className="size-4 mr-2" />
                    {isFree ? "Register for Free Pass" : "Book Event Pass"}
                  </Button>
                </div>

                {/* Direct Contact & Add to Cart Buttons */}
                <div className="pt-2 border-t">
                  <ListingQuickActions
                    phone={ownerPhone}
                    whatsapp={ownerWhatsapp}
                    email={owner?.email || event.email}
                    whatsappText={`Hi, I have a query regarding "${event.title || event.name}" at ${eventLocation}.`}
                    emailSubject={`Event Pass Enquiry: ${event.title || event.name}`}
                    onEnquiryEmailFallback={() => setRegisterOpen(true)}
                    cartItem={{
                      id: `evt_${event.id}`,
                      name: event.title || event.name,
                      price: isFree ? 0 : price,
                      brand: ownerName,
                      unit: "Pass",
                      business_id: owner?.id || event.business_id || null,
                      institution_id: owner?.institution_id || event.institution_id || null,
                      business_name: ownerName,
                      item_type: "service",
                      vertical_type: "event",
                    }}
                  />
                </div>

                {/* Organizer Info Box */}
                <div className="p-4 rounded-xl bg-muted/40 border space-y-3">
                  <div className="flex items-center gap-2">
                    {businessSlug ? (
                      <Link href={`/business/${businessSlug}`} className="block cursor-pointer">
                        <div className="size-9 rounded-lg bg-purple-100 hover:bg-purple-200 transition-colors flex items-center justify-center text-purple-700">
                          <Building2 className="size-5" />
                        </div>
                      </Link>
                    ) : (
                      <div className="size-9 rounded-lg bg-purple-100 flex items-center justify-center text-purple-700">
                        <Building2 className="size-5" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <span className="text-[10px] text-muted-foreground block uppercase tracking-wider font-semibold">
                        Organized By
                      </span>
                      {businessSlug ? (
                        <Link
                          href={`/business/${businessSlug}`}
                          className="text-xs font-bold text-foreground hover:text-purple-600 hover:underline truncate block"
                        >
                          {ownerName}
                        </Link>
                      ) : (
                        <span className="text-xs font-bold text-foreground truncate block">
                          {ownerName}
                        </span>
                      )}
                    </div>
                  </div>
                  {businessSlug && (
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="w-full text-xs text-purple-700 hover:text-purple-800 hover:bg-purple-50 font-semibold"
                    >
                      <Link href={`/business/${businessSlug}`}>
                        View Business Profile & Other Events →
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            </Card>
            <PortalBannerAd
              section="event"
              placement="right_sidebar"
              pageKind="detail"
              city={event.city || owner?.city || null}
              area={event.locality || owner?.locality || null}
              businessCategoryId={owner?.category_id || event.business_category_id || null}
              categoryId={event.category_id || null}
              subcategoryId={event.subcategory_id || null}
              spotIndex={2}
              hideFallback
            />
          </div>
        </div>

        {/* Explore More Events CTA */}
        <div className="mt-10 p-6 rounded-2xl bg-card border shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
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
              <Link href={`/events-in-${event.city ? slugify(event.city) : 'varanasi'}`}>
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
      </div>

      {/* Unified Event Registration Dialog */}
      <UnifiedActionDialog
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        item={{
          id: event.id,
          name: event.title || event.name || "Event",
          verticalType: "event",
          price: isFree ? 0 : price,
          providerName: ownerName,
          providerAddress: eventLocation,
          providerPhone: ownerPhone,
          businessId: owner?.id || event.business_id || null,
          institutionId: owner?.institution_id || event.institution_id || null,
          sellerUserId: owner?.user_id || event.user_id || null,
          defaultNotes: `Hi, I am interested in attending "${event.title || event.name}". Please confirm my registration and pass details.`,
        }}
      />
    </div>
  );
}
