"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Calendar,
  Maximize2,
  Layers,
  Home,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl, slugify, buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import {
  UnifiedListingDetailShell,
  type DetailQuickStat,
} from "@/components/public/unified-listing-detail-shell";

interface Props {
  property: any;
  owner?: any;
}

export function PublicPropertyDetailView({ property, owner }: Props) {
  const [visitOpen, setVisitOpen] = useState(false);

  const propTitle = property.name || property.title || "Property Listing";
  const ownerName = owner?.name || property.seller_name || property.agency_name || "Maa Sharda Real Estate & Infrastructure";
  const propLocation = [property.locality, property.city, property.state].filter(Boolean).join(", ") || "Pandeypur, Varanasi";
  const ownerPhone = owner?.phone || property.phone || "+91 9876543210";
  const ownerWhatsapp = owner?.whatsapp || ownerPhone.replace(/[^0-9]/g, "");
  const businessSlug = owner?.slug || property.business_slug || property.business_id;
  const businessUrl =
    owner && (owner.category_slug || owner.category_name)
      ? buildBusinessSeoUrl(owner)
      : businessSlug
      ? `/business/${businessSlug}`
      : "#";

  const price = Number(property.price || property.rent_amount || 0);
  const imageUrl = property.image_url || property.default_image_url || "/placeholder-property.jpg";

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: propTitle,
          text: `Check out this listing for ${propTitle} in ${propLocation}`,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Property listing URL copied to clipboard!");
    }
  };

  const quickStats: DetailQuickStat[] = [
    {
      label: "Carpet Area",
      value: `${Number(property.area_sqft || property.built_up_area || 1800).toLocaleString("en-IN")} Sq. Ft.`,
      icon: <Maximize2 className="size-4" />,
      iconWrapClassName: "bg-emerald-500/10 text-emerald-600",
    },
    {
      label: "Floor Level",
      value: property.floor_number || "Ground Level",
      icon: <Layers className="size-4" />,
      iconWrapClassName: "bg-blue-500/10 text-blue-600",
    },
    {
      label: "Suitable For",
      value: property.suitable_for || "Commercial / Residential",
      icon: <Home className="size-4" />,
      iconWrapClassName: "bg-indigo-500/10 text-indigo-600",
    },
    {
      label: "Possession",
      value: "Immediate",
      icon: <ShieldCheck className="size-4" />,
      iconWrapClassName: "bg-amber-500/10 text-amber-600",
    },
  ];

  const categoryBreadcrumbHref = property.category_name
    ? buildDiscoverySeoUrl({
        type: "property",
        category: property.category_slug || property.category_name,
        location: property.city,
      })
    : undefined;

  return (
    <UnifiedListingDetailShell
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "Properties", href: "/properties" },
        ...(property.category_name ? [{ label: property.category_name, href: categoryBreadcrumbHref }] : []),
        { label: propTitle, className: "text-emerald-600 font-semibold truncate max-w-[240px]" },
      ]}
      adContext={{
        section: "property",
        city: property.city || owner?.city || null,
        area: property.locality || owner?.locality || null,
        businessCategoryId: owner?.category_id || property.business_category_id || null,
        categoryId: property.category_id || null,
        subcategoryId: property.subcategory_id || null,
      }}
      title={propTitle}
      onShare={handleShare}
      imageUrl={imageUrl}
      imageAlt={propTitle}
      imageTopLeftBadges={
        <>
          <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
            <CheckCircle2 className="size-3" /> {property.furnishing || "Ready for Possession"}
          </Badge>
        </>
      }
      stats={quickStats}
      topBadges={
        <>
          <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 font-bold text-xs">
            {property.property_type || property.category_name || "Commercial Space"}
          </Badge>
          <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-300 bg-emerald-50/60 font-semibold">
            Verified Listing
          </Badge>
        </>
      }
      providerPrefix="Listed by"
      providerName={ownerName}
      providerUrl={businessUrl}
      providerIcon={<Building2 className="size-3.5 text-emerald-600 shrink-0" />}
      isVerified={Boolean(owner?.is_verified)}
      verifiedAt={owner?.verified_at}
      verifiedLabel="Verified Partner"
      locationText={propLocation}
      locationIconClassName="text-emerald-600"
      priceLabel="Pricing / Rent"
      priceValue={price > 0 ? `₹${price.toLocaleString("en-IN")}` : "₹45,000 / month"}
      priceValueClassName="text-emerald-600"
      priceCaption="Negotiable for long-term commercial lease & direct visits"
      primaryActions={
        <Button
          size="lg"
          onClick={(e) => {
            if (!checkBuyerActionAllowed("Please sign in to schedule a site visit", "make bookings", e)) return;
            setVisitOpen(true);
          }}
          className="w-full text-sm font-bold h-11 cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm gap-2"
        >
          <Calendar className="size-4" /> Schedule Site Visit
        </Button>
      }
      quickActions={{
        phone: ownerPhone,
        whatsapp: ownerWhatsapp,
        email: owner?.email || property.email,
        whatsappText: `Hi, I am interested in ${propTitle} in ${propLocation}.`,
        emailSubject: `Property Enquiry: ${propTitle}`,
        onEnquiryEmailFallback: () => setVisitOpen(true),
        cartItem: {
          id: `prop_${property.id}`,
          name: propTitle,
          price: price,
          brand: ownerName,
          unit: "Site Visit",
          business_id: owner?.id || property.business_id || null,
          institution_id: owner?.institution_id || property.institution_id || null,
          business_name: ownerName,
          item_type: "service",
          vertical_type: "property",
        },
      }}
      belowSplitContent={
        <>
          <div className="space-y-3">
            <h3 className="text-base font-bold text-foreground">Property Overview</h3>
            <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
              {property.description ||
                `${propTitle} is prominently located in ${propLocation}. Ideally structured for educational institutes, coaching classes, corporate offices, or residential/clinical setups with wide road frontage and dedicated parking.`}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t">
            <h3 className="text-base font-bold text-foreground">Key Amenities &amp; Infrastructure</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {[
                "24x7 Power Backup with Generator connection",
                "High-speed elevator & wide staircase access",
                "Separate washrooms for staff and visitors",
                "Dedicated covered vehicle parking space",
                "Fire fighting equipment & safety certification",
                "Water purifier & 24hr continuous water supply",
              ].map((item, idx) => (
                <div key={idx} className="flex items-start gap-2 text-foreground/80">
                  <CheckCircle2 className="size-4 text-emerald-600 shrink-0 mt-0.5" />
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
              Looking for more properties in {property.city || "Varanasi"}?
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Browse commercial spaces, retail showrooms, luxury apartments, and plots.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Button asChild variant="outline" size="sm" className="text-xs">
              <Link href={`/properties-in-${property.city ? slugify(property.city) : "varanasi"}`}>
                Properties in {property.city || "Varanasi"}
              </Link>
            </Button>
            <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">
              <Link href="/properties">
                Browse All Properties <ArrowRight className="size-3.5 ml-1" />
              </Link>
            </Button>
          </div>
        </div>
      }
      modalContent={
        <UnifiedActionDialog
          open={visitOpen}
          onOpenChange={setVisitOpen}
          item={{
            id: property.id,
            name: propTitle,
            verticalType: "property",
            price: price,
            providerName: ownerName,
            providerAddress: propLocation,
            providerPhone: ownerPhone,
            businessId: owner?.id || property.business_id || null,
            institutionId: owner?.institution_id || property.institution_id || null,
            sellerUserId: owner?.user_id || property.user_id || null,
            defaultNotes: `Hi, I am interested in scheduling a site visit for ${propTitle}.`,
          }}
        />
      }
    />
  );
}
