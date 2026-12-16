"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Gauge,
  Calendar,
  KeyRound,
  Fuel,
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
  vehicle: any;
  owner?: any;
}

export function PublicVehicleDetailView({ vehicle, owner }: Props) {
  const [enquiryOpen, setEnquiryOpen] = useState(false);

  const vehicleTitle = vehicle.title || vehicle.name || "Vehicle Listing";
  const ownerName = owner?.name || vehicle.business_name || vehicle.dealer_name || "Authorized Dealer";
  const vehicleLocation = [vehicle.locality, vehicle.city, vehicle.state].filter(Boolean).join(", ") || vehicle.address || "Varanasi, India";
  const ownerPhone = owner?.phone || vehicle.phone || "+91 94152 20302";
  const ownerWhatsapp = owner?.whatsapp || vehicle.whatsapp || ownerPhone.replace(/[^0-9]/g, "");
  const businessSlug = owner?.slug || vehicle.business_slug || vehicle.business_id;
  const businessUrl =
    owner && (owner.category_slug || owner.category_name)
      ? buildBusinessSeoUrl(owner)
      : businessSlug
      ? `/business/${businessSlug}`
      : "#";

  const price = Number(vehicle.price || 0);
  const imageUrl = vehicle.image_url || vehicle.default_image_url || "/placeholder-vehicle.jpg";

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: vehicleTitle,
          text: `Check out ${vehicleTitle} in ${vehicleLocation}`,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Vehicle listing link copied to clipboard!");
    }
  };

  const quickStats: DetailQuickStat[] = [
    {
      label: "Model Year",
      value: vehicle.manufacturing_year || "2024",
      icon: <Calendar className="size-4" />,
      iconWrapClassName: "bg-blue-500/10 text-blue-600",
    },
    {
      label: "Odometer",
      value: vehicle.kilometers_driven ? `${Number(vehicle.kilometers_driven).toLocaleString()} km` : "Low Mileage",
      icon: <Gauge className="size-4" />,
      iconWrapClassName: "bg-indigo-500/10 text-indigo-600",
    },
    {
      label: "Fuel / Mileage",
      value: vehicle.fuel_type || vehicle.mileage || "Standard",
      icon: <Fuel className="size-4" />,
      iconWrapClassName: "bg-amber-500/10 text-amber-600",
    },
    {
      label: "Inspection",
      value: "Certified Checked",
      icon: <ShieldCheck className="size-4" />,
      iconWrapClassName: "bg-emerald-500/10 text-emerald-600",
    },
  ];

  const categoryBreadcrumbHref = vehicle.category_name
    ? buildDiscoverySeoUrl({
        type: "vehicle",
        category: vehicle.category_slug || vehicle.category_name,
        location: vehicle.city,
      })
    : undefined;

  return (
    <UnifiedListingDetailShell
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Vehicles", href: "/vehicles" },
        ...(vehicle.category_name ? [{ label: vehicle.category_name, href: categoryBreadcrumbHref }] : []),
        { label: vehicleTitle, className: "text-blue-600 font-semibold truncate max-w-[240px]" },
      ]}
      adContext={{
        section: "vehicle",
        city: vehicle.city || owner?.city || null,
        area: vehicle.locality || owner?.locality || null,
        businessCategoryId: owner?.category_id || vehicle.business_category_id || null,
        categoryId: vehicle.category_id || null,
        subcategoryId: vehicle.subcategory_id || null,
      }}
      title={vehicleTitle}
      onShare={handleShare}
      imageUrl={imageUrl}
      imageAlt={vehicleTitle}
      imageTopLeftBadges={
        <>
          <Badge className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
            <ShieldCheck className="size-3" /> Certified Checked
          </Badge>
          {vehicle.manufacturing_year && (
            <Badge className="bg-black/65 text-white backdrop-blur-xs text-xs border-0">
              {vehicle.manufacturing_year} Model
            </Badge>
          )}
        </>
      }
      stats={quickStats}
      topBadges={
        <>
          <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 font-bold text-xs">
            {vehicle.category_name || "Vehicles & Mobility"}
          </Badge>
          <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-300 bg-emerald-50/60 font-semibold">
            {vehicle.transmission || "Ready Delivery"}
          </Badge>
        </>
      }
      providerPrefix="Offered by"
      providerName={ownerName}
      providerUrl={businessUrl}
      providerIcon={<Building2 className="size-3.5 text-blue-600 shrink-0" />}
      isVerified={Boolean(owner?.is_verified)}
      verifiedAt={owner?.verified_at}
      verifiedLabel="Verified Dealer"
      locationText={vehicleLocation}
      locationIconClassName="text-blue-600"
      priceLabel="Showroom Price"
      priceValue={price > 0 ? `₹${price.toLocaleString("en-IN")}` : "Price on Request"}
      priceValueClassName="text-blue-600"
      priceCaption="Negotiable • Exchange bonus, RTO transfer & financing support available"
      primaryActions={
        <Button
          size="lg"
          onClick={(e) => {
            if (!checkBuyerActionAllowed("Please sign in to book a test drive or enquire", "make bookings or send enquiries", e)) return;
            setEnquiryOpen(true);
          }}
          className="w-full text-sm font-bold h-11 cursor-pointer bg-blue-600 hover:bg-blue-700 text-white shadow-sm gap-2"
        >
          <KeyRound className="size-4" /> Book Test Drive / Enquire
        </Button>
      }
      quickActions={{
        phone: ownerPhone,
        whatsapp: ownerWhatsapp,
        email: owner?.email || vehicle.email,
        whatsappText: `Hi, I am interested in inspecting "${vehicleTitle}" in ${vehicleLocation}.`,
        emailSubject: `Vehicle Enquiry: ${vehicleTitle}`,
        onEnquiryEmailFallback: () => setEnquiryOpen(true),
        cartItem: {
          id: `veh_${vehicle.id}`,
          name: vehicleTitle,
          price: price,
          brand: ownerName,
          unit: "Booking",
          business_id: owner?.id || vehicle.business_id || null,
          institution_id: owner?.institution_id || vehicle.institution_id || null,
          business_name: ownerName,
          item_type: "service",
          vertical_type: "vehicle",
        },
      }}
      belowSplitContent={
        <>
          {(vehicle.color || vehicle.engine_capacity || vehicle.registration_number) && (
            <div className="flex flex-wrap gap-2 text-xs">
              {vehicle.color && (
                <Badge variant="outline" className="px-2.5 py-1">
                  Color: <strong className="ml-1 text-foreground">{vehicle.color}</strong>
                </Badge>
              )}
              {vehicle.engine_capacity && (
                <Badge variant="outline" className="px-2.5 py-1">
                  Engine: <strong className="ml-1 text-foreground">{vehicle.engine_capacity}</strong>
                </Badge>
              )}
              {vehicle.registration_number && (
                <Badge variant="outline" className="px-2.5 py-1">
                  Reg: <strong className="ml-1 text-foreground">{vehicle.registration_number}</strong>
                </Badge>
              )}
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-base font-bold text-foreground">Vehicle Overview</h3>
            <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
              {vehicle.description ||
                `${vehicleTitle} is available for immediate delivery at ${vehicleLocation}. Thoroughly inspected by certified technicians, featuring clean ownership records and complete documentation.`}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t">
            <h3 className="text-base font-bold text-foreground">Dealer Assurance &amp; Guarantee</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {[
                "150-Point comprehensive mechanical inspection passed",
                "Zero accidental history & genuine odometer reading",
                "RC transfer and RTO documentation support included",
                "Complimentary comprehensive roadside assistance",
                "Easy financing and loan approval options available",
                "7-day money-back / exchange guarantee option",
              ].map((item, idx) => (
                <div key={idx} className="flex items-start gap-2 text-foreground/80">
                  <CheckCircle2 className="size-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      }
      afterMiddleAd={
        <div className="p-6 rounded-2xl bg-card border shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-foreground">
              Looking for more cars &amp; vehicles in {vehicle.city || "Varanasi"}?
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Browse verified passenger cars, commercial transport, electric vehicles, and two-wheelers.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Button asChild variant="outline" size="sm" className="text-xs">
              <Link href={`/vehicles-in-${vehicle.city ? slugify(vehicle.city) : "varanasi"}`}>
                Vehicles in {vehicle.city || "Varanasi"}
              </Link>
            </Button>
            <Button asChild size="sm" className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">
              <Link href="/vehicles">
                Browse All Vehicles <ArrowRight className="size-3.5 ml-1" />
              </Link>
            </Button>
          </div>
        </div>
      }
      modalContent={
        <UnifiedActionDialog
          open={enquiryOpen}
          onOpenChange={setEnquiryOpen}
          item={{
            id: vehicle.id,
            name: vehicleTitle,
            verticalType: "vehicle",
            price: price,
            providerName: ownerName,
            providerAddress: vehicleLocation,
            providerPhone: ownerPhone,
            businessId: owner?.id || vehicle.business_id || null,
            institutionId: owner?.institution_id || vehicle.institution_id || null,
            sellerUserId: owner?.user_id || vehicle.user_id || null,
            defaultNotes: `Hi, I am interested in "${vehicleTitle}". Please arrange a test drive and share pricing details.`,
          }}
        />
      }
    />
  );
}
