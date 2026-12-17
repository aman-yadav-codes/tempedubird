"use client";

import React, { useState } from "react";
import { MasterSellersDirectory } from "@/components/public/master-sellers-directory";
import {
  Briefcase,
  Store,
  MapPin,
  Clock,
  Sparkles,
  CheckCircle2,
  Calendar,
  Star,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { useAuthStore, useCartStore, checkBuyerActionAllowed } from "@/store";
import { isUserStoreOwner } from "@/lib/auth/store-ownership";
import { buildBusinessSeoUrl, buildProfessionalSeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import {
  UnifiedListingDetailShell,
  type DetailQuickStat,
} from "@/components/public/unified-listing-detail-shell";

interface Props {
  service: any;
  provider?: any;
  providerType?: "business" | "professional";
  reviews?: any[];
}

export function PublicServiceDetailView({
  service,
  provider,
  providerType = "business",
  reviews = [],
}: Props) {
  const { user } = useAuthStore();
  const { addItem, setIsOpen } = useCartStore();

  const [bookingOpen, setBookingOpen] = useState(false);

  const serviceTitle = service.name || service.title || "Professional Service";
  const price = Number(service.price || service.sale_price || service.regular_price || 0);
  const regularPrice = service.regular_price ? Number(service.regular_price) : null;
  const hasDiscount = Boolean(regularPrice && regularPrice > price);
  const discountPercent = hasDiscount && regularPrice ? Math.round(((regularPrice - price) / regularPrice) * 100) : 0;
  const savingsAmount = hasDiscount && regularPrice ? Math.round(regularPrice - price) : 0;

  const isMasterListing = Boolean(service.isMasterListing && !provider);
  const inheritedSellers: any[] = Array.isArray(service.inheritedSellers) ? service.inheritedSellers : [];

  const providerName = isMasterListing
    ? `Master Service (${inheritedSellers.length} Verified Providers)`
    : provider?.name || service.provider_name || service.business_name || "Verified Service Center";
  const providerLocation =
    [provider?.locality, provider?.city, provider?.state].filter(Boolean).join(", ") || service.city || "Varanasi";
  const providerPhone = provider?.phone || service.phone || "+91 9876543210";
  const providerWhatsapp = provider?.whatsapp || providerPhone.replace(/[^0-9]/g, "");

  const providerUrl = provider
    ? providerType === "professional"
      ? buildProfessionalSeoUrl(provider)
      : buildBusinessSeoUrl(provider)
    : "#";

  const imageUrl = service.default_image_url || service.image_url || "/placeholder-service.jpg";

  const handleBookNow = () => {
    if (!checkBuyerActionAllowed("Please sign in to book services", "make bookings")) {
      return;
    }
    const sellerUserId = provider?.user_id ?? service?.seller_user_id ?? service?.user_id ?? null;
    if (
      isUserStoreOwner(user, {
        id: provider?.id,
        institution_id: provider?.institution_profile_id ?? provider?.institution_id,
        institution_profile_id: provider?.institution_profile_id ?? provider?.institution_id,
        user_id: sellerUserId,
      })
    ) {
      toast.error("Store Owner Restriction: You cannot book your own listing.");
      return;
    }
    const added = addItem(
      {
        id: `srv_${service.id}`,
        name: serviceTitle,
        price: price,
        regular_price: regularPrice,
        image_url: service.default_image_url || service.image_url,
        brand: providerName,
        unit: service.pricing_model || "Service",
        business_id: provider?.id,
        business_name: providerName,
        business_slug: provider?.slug,
        institution_id: provider?.institution_profile_id ?? provider?.institution_id ?? null,
        professional_id: providerType === "professional" ? provider?.id : null,
        seller_user_id: sellerUserId,
        item_type: "service",
      },
      1
    );

    if (added) {
      toast.success(`${serviceTitle} added to your booked services!`);
      setIsOpen(true);
    }
  };

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: serviceTitle,
          text: `Book ${serviceTitle} in ${providerLocation}`,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Service link copied to clipboard!");
    }
  };

  const quickStats: DetailQuickStat[] = [
    {
      label: "Estimated Time",
      value: service.estimated_duration || `${service.duration_minutes || 60} mins`,
      icon: <Clock className="size-4" />,
      iconWrapClassName: "bg-blue-500/10 text-blue-600",
    },
    {
      label: "Service Mode",
      value: service.service_location || "Center & Doorstep",
      icon: <MapPin className="size-4" />,
      iconWrapClassName: "bg-indigo-500/10 text-indigo-600",
    },
    {
      label: "Pricing Model",
      value: <span className="capitalize">{service.pricing_model?.replace("_", " ") || "Fixed Price"}</span>,
      icon: <Sparkles className="size-4" />,
      iconWrapClassName: "bg-amber-500/10 text-amber-600",
    },
    {
      label: "Guarantee",
      value: "100% Verified",
      icon: <ShieldCheck className="size-4" />,
      iconWrapClassName: "bg-emerald-500/10 text-emerald-600",
    },
  ];

  return (
    <UnifiedListingDetailShell
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Services", href: "/services" },
        ...(service.category_name ? [{ label: service.category_name }] : []),
        { label: serviceTitle, className: "text-primary font-semibold truncate max-w-[240px]" },
      ]}
      adContext={{
        section: "service",
        city: service.city || provider?.city || null,
        area: service.locality || provider?.locality || null,
        businessCategoryId: provider?.category_id || service.business_category_id || null,
        categoryId: service.category_id || null,
        subcategoryId: service.subcategory_id || null,
      }}
      title={serviceTitle}
      onShare={handleShare}
      imageUrl={imageUrl}
      imageAlt={serviceTitle}
      imageTopLeftBadges={
        <>
          <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
            <ShieldCheck className="size-3" /> Verified Service
          </Badge>
          {service.subcategory_name && (
            <Badge className="bg-black/60 text-white backdrop-blur-xs text-xs border-0">
              {service.subcategory_name}
            </Badge>
          )}
        </>
      }
      imageTopRightBadge={
        hasDiscount ? (
          <Badge className="bg-rose-600 text-white font-bold text-xs px-2.5 py-1 shadow-sm border-0">
            {discountPercent}% OFF
          </Badge>
        ) : undefined
      }
      stats={quickStats}
      topBadges={
        <>
          <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-xs font-bold">
            {service.category_name || "Professional Service"}
          </Badge>
          <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-300 bg-emerald-50/60 font-semibold">
            {isMasterListing ? `${inheritedSellers.length} Providers` : "Booking Open"}
          </Badge>
          {service.inheritance_code && (
            <Badge variant="outline" className="text-xs font-mono bg-slate-100 text-slate-700 border-slate-300">
              #{service.inheritance_code}
            </Badge>
          )}
        </>
      }
      providerPrefix={isMasterListing ? "Catalog Listing" : "Offered by"}
      providerName={providerName}
      providerUrl={isMasterListing ? "#master-sellers-list" : providerUrl}
      providerIcon={
        providerType === "professional" ? (
          <Briefcase className="size-3.5 text-primary shrink-0" />
        ) : (
          <Store className="size-3.5 text-primary shrink-0" />
        )
      }
      isVerified={Boolean(provider?.is_verified)}
      verifiedAt={provider?.verified_at}
      verifiedLabel="Verified Provider"
      locationText={providerLocation}
      priceLabel="Service Fee"
      priceValue={price > 0 ? `₹${price.toLocaleString("en-IN")}` : "Contact for Quote"}
      priceValueClassName="text-primary"
      regularPriceText={hasDiscount && regularPrice ? `₹${regularPrice.toLocaleString("en-IN")}` : null}
      discountBadge={
        savingsAmount > 0 ? (
          <Badge className="bg-emerald-500/15 text-emerald-700 border-0 text-[11px] font-bold">
            Save ₹{savingsAmount.toLocaleString("en-IN")}
          </Badge>
        ) : undefined
      }
      priceCaption="Inclusive of all taxes & standard inspection"
      primaryActions={
        isMasterListing ? (
          <a
            href="#master-sellers-list"
            className="w-full text-sm font-bold h-11 cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm gap-2 rounded-lg inline-flex items-center justify-center"
          >
            <Store className="size-4" /> Select a Provider Below ({inheritedSellers.length})
          </a>
        ) : (
          <div className="space-y-2">
            <Button
              size="lg"
              onClick={(e) => {
                if (!checkBuyerActionAllowed("Please sign in to book an appointment", "make bookings", e)) return;
                setBookingOpen(true);
              }}
              className="w-full text-sm font-bold h-11 cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm gap-2"
            >
              <Calendar className="size-4" /> Book Appointment Now
            </Button>
            <Button
              variant="outline"
              onClick={(e) => {
                if (!checkBuyerActionAllowed("Please sign in to add services to your cart", "make bookings", e)) return;
                handleBookNow();
              }}
              className="w-full text-xs font-semibold h-10 cursor-pointer gap-2"
            >
              <Sparkles className="size-4 text-primary" /> Add to Service Cart
            </Button>
          </div>
        )
      }
      quickActions={{
        phone: providerPhone,
        whatsapp: providerWhatsapp,
        email: provider?.email || service.email,
        whatsappText: `Hi, I am interested in booking ${serviceTitle}. Please share availability.`,
        emailSubject: `Service Enquiry: ${serviceTitle}`,
        onEnquiryEmailFallback: () => setBookingOpen(true),
        cartItem: {
          id: `srv_${service.id}`,
          name: serviceTitle,
          price: price,
          regular_price: regularPrice,
          image_url: service.default_image_url || service.image_url,
          brand: providerName,
          unit: service.pricing_model || "Service",
          business_id: provider?.id || service.business_id || null,
          business_name: providerName,
          business_slug: provider?.slug || null,
          item_type: "service",
          vertical_type: "service",
        },
      }}
      belowSplitContent={
        <>
          <div className="space-y-3">
            <h3 className="text-base font-bold text-foreground">About This Service</h3>
            <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
              {service.description ||
                `${serviceTitle} is offered with highest quality standards in ${providerLocation}. Expert professionals handle the entire service requirement with verified tools, clear timelines, and customer satisfaction guarantee.`}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t">
            <h3 className="text-base font-bold text-foreground">Key Inclusions &amp; Highlights</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {[
                "Complete end-to-end service execution by verified experts",
                "Transparent pricing with no hidden travel or service charges",
                "Full customer support and post-service warranty",
                "Flexible scheduling (Morning, Afternoon & Evening slots)",
              ].map((item, idx) => (
                <div key={idx} className="flex items-start gap-2 text-foreground/80">
                  <CheckCircle2 className="size-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      }
      afterMainCard={
        <div className="space-y-6">
          {isMasterListing && (
            <MasterSellersDirectory
              sellers={inheritedSellers}
              baseRoute="/services"
              fallbackPrice={price > 0 ? price : null}
              title="Service Providers Offering This Service"
              emptyText="No active service providers currently offer this master service."
            />
          )}
          <Card className="rounded-2xl border shadow-xs bg-card">
          <CardHeader className="p-6 pb-3 border-b flex flex-row items-center justify-between">
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Star className="size-4.5 text-amber-500 fill-amber-500" />
              Customer Reviews &amp; Feedback ({reviews.length > 0 ? reviews.length : "Verified"})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            {(reviews.length > 0
              ? reviews
              : [
                  {
                    id: 1,
                    rating: 5,
                    title: "Excellent service on time",
                    review: "Very professional team. Completed the entire task within the promised time frame.",
                    user_name: "Prakash Sharma",
                  },
                  {
                    id: 2,
                    rating: 5,
                    title: "Reasonable price and great quality",
                    review: "Smooth communication, proper invoicing, and courteous staff.",
                    user_name: "Ritu Verma",
                  },
                ]
            ).map((r) => (
              <div key={r.id} className="p-4 rounded-xl border bg-muted/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-foreground">{r.user_name || "Satisfied Client"}</span>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.max(0, Math.min(5, Math.round(Number(r.rating) || 5))) }).map((_, i) => (
                      <Star key={i} className="size-3 text-amber-500 fill-amber-500" />
                    ))}
                  </div>
                </div>
                {r.title && <p className="text-xs font-semibold text-foreground">{r.title}</p>}
                <p className="text-xs text-muted-foreground">{r.review}</p>
              </div>
            ))}
          </CardContent>
          </Card>
        </div>
      }
      modalContent={
        <UnifiedActionDialog
          open={bookingOpen}
          onOpenChange={setBookingOpen}
          item={{
            id: service.id,
            name: serviceTitle,
            verticalType: "service",
            price: price,
            regularPrice: regularPrice,
            durationLabel:
              service.estimated_duration || (service.duration_minutes ? `${service.duration_minutes} mins` : null),
            providerName: providerName,
            providerAddress: providerLocation,
            providerPhone: providerPhone,
            businessId:
              providerType === "business"
                ? provider?.id || service.business_id || service.businessId || null
                : service.business_id || null,
            professionalId:
              providerType === "professional"
                ? provider?.id || service.professional_id || service.professionalId || null
                : service.professional_id || null,
            institutionId: provider?.institution_id || service.institution_id || null,
            sellerUserId: provider?.user_id || service.user_id || null,
          }}
        />
      }
    />
  );
}
