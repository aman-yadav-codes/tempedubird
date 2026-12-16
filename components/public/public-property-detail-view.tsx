"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Building2,
  Home,
  MapPin,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  Share2,
  Phone,
  MessageCircle,
  ArrowRight,
  IndianRupee,
  Calendar,
  Maximize2,
  Layers,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { useAuthStore, checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl, slugify, buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import { ListingQuickActions } from "@/components/public/listing-quick-actions";
import { PortalBannerAd } from "@/components/public/portal-banner-ad";

interface Props {
  property: any;
  owner?: any;
}

export function PublicPropertyDetailView({ property, owner }: Props) {
  const { user } = useAuthStore();

  const [visitOpen, setVisitOpen] = useState(false);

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

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator.share({
        title: property.name || property.title,
        text: `Check out this listing for ${property.name || property.title} in ${propLocation}`,
        url: window.location.href,
      }).catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Property listing URL copied to clipboard!");
    }
  };

  return (
    <div className="flex-1 bg-muted/20">
      {/* Breadcrumb Header */}
      <div className="border-b bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <Link href="/" className="hover:text-primary transition-colors">Home</Link>
            <ChevronRight className="size-3" />
            <Link href="/properties" className="hover:text-primary transition-colors">Properties</Link>
            {property.category_name && (
              <>
                <ChevronRight className="size-3" />
                <Link
                  href={buildDiscoverySeoUrl({
                    type: "property",
                    category: property.category_slug || property.category_name,
                    location: property.city,
                  })}
                  className="hover:text-primary font-medium transition-colors"
                >
                  {property.category_name}
                </Link>
              </>
            )}
            <ChevronRight className="size-3" />
            <span className="text-primary font-semibold truncate max-w-[240px]">{property.name || property.title}</span>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4 sm:pt-8">
        <PortalBannerAd
          section="property"
          placement="top"
          pageKind="detail"
          city={property.city || owner?.city || null}
          area={property.locality || owner?.locality || null}
          businessCategoryId={owner?.category_id || property.business_category_id || null}
          categoryId={property.category_id || null}
          subcategoryId={property.subcategory_id || null}
          hideFallback
          className="mb-6"
        />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Property Content (2 Cols) */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="rounded-2xl border shadow-xs overflow-hidden bg-card">
              <div className="relative aspect-video sm:aspect-21/9 bg-muted overflow-hidden">
                <Image
                  src={property.image_url || property.default_image_url || "/placeholder-property.jpg"}
                  alt={property.name || property.title}
                  fill
                  priority
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                <div className="absolute top-4 left-4 flex gap-2 flex-wrap">
                  <Badge className="bg-emerald-600 text-white font-bold text-xs shadow-sm">
                    {property.property_type || property.category_name || "Commercial Space"}
                  </Badge>
                  <Badge variant="secondary" className="bg-black/60 text-white backdrop-blur-xs text-xs">
                    {property.furnishing || "Ready for Possession"}
                  </Badge>
                </div>
                <div className="absolute bottom-4 left-4 right-4 text-white">
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {property.name || property.title}
                  </h1>
                  <p className="text-xs sm:text-sm text-white/80 mt-1 flex items-center gap-2">
                    <MapPin className="size-3.5 text-emerald-400" />
                    {propLocation}
                  </p>
                </div>
              </div>

              <CardContent className="p-6 space-y-6">
                {/* Key Metrics Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-muted/40 border">
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">Carpet Area</span>
                    <span className="text-xs font-bold text-foreground flex items-center gap-1 mt-0.5">
                      <Maximize2 className="size-3.5 text-primary" />
                      {Number(property.area_sqft || property.built_up_area || 1800).toLocaleString("en-IN")} Sq. Ft.
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">Floor Level</span>
                    <span className="text-xs font-bold text-foreground flex items-center gap-1 mt-0.5">
                      <Layers className="size-3.5 text-primary" />
                      {property.floor_number || "Ground Level"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">Suitable For</span>
                    <span className="text-xs font-bold text-foreground truncate mt-0.5 block" title={property.suitable_for || "Commercial / Industrial Setup"}>
                      {property.suitable_for || "Commercial / Industrial Setup"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block font-medium">Possession</span>
                    <span className="text-xs font-bold text-emerald-600 flex items-center gap-1 mt-0.5">
                      <ShieldCheck className="size-3.5" />
                      Immediate
                    </span>
                  </div>
                </div>

                {/* Description */}
                <div className="space-y-3">
                  <h3 className="text-base font-bold text-foreground">Property Overview</h3>
                  <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed whitespace-pre-line text-xs sm:text-sm">
                    {property.description ||
                      `${property.name || property.title} is prominently located in ${propLocation}. Ideally structured for educational institutes, coaching classes, corporate offices, or clinical setups with high vehicular footfall, broad road frontage, and ample dedicated parking.`}
                  </div>
                </div>

                {/* Amenities */}
                <div className="space-y-3 pt-2 border-t">
                  <h3 className="text-base font-bold text-foreground">Key Amenities & Infrastructure</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      "24x7 Power Backup with Generator connection",
                      "High-speed elevator & wide staircase access",
                      "Separate washrooms for male and female staff/students",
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
              </CardContent>
            </Card>
            <PortalBannerAd
              section="property"
              placement="middle"
              pageKind="detail"
              city={property.city || owner?.city || null}
              area={property.locality || owner?.locality || null}
              businessCategoryId={owner?.category_id || property.business_category_id || null}
              categoryId={property.category_id || null}
              subcategoryId={property.subcategory_id || null}
              spotIndex={1}
              hideFallback
            />
          </div>

          {/* Right Column (Pricing & Contact) */}
          <div className="space-y-6 sticky-right-sidebar">
            <Card className="py-0 gap-0 rounded-2xl border shadow-md bg-card overflow-hidden">
              <div className="p-6 space-y-5">
                <div>
                  <span className="text-xs text-muted-foreground font-semibold">Pricing / Rent</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-3xl font-black text-foreground">
                      {price > 0 ? `₹${price.toLocaleString("en-IN")}` : "₹45,000 / month"}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Negotiable for long-term commercial lease
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Button
                    onClick={(e) => {
                      if (!checkBuyerActionAllowed("Please sign in to schedule a site visit", "make bookings", e)) return;
                      setVisitOpen(true);
                    }}
                    className="w-full text-xs font-bold py-5 cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                  >
                    <Calendar className="size-4 mr-2" /> Schedule Site Visit
                  </Button>
                </div>

                {/* Direct Contact & Add to Cart Buttons */}
                <div className="pt-2 border-t">
                  <ListingQuickActions
                    phone={ownerPhone}
                    whatsapp={ownerWhatsapp}
                    email={owner?.email || property.email}
                    whatsappText={`Hi, I am interested in ${property.name || property.title} in ${propLocation}.`}
                    emailSubject={`Property Enquiry: ${property.name || property.title}`}
                    onEnquiryEmailFallback={() => setVisitOpen(true)}
                    cartItem={{
                      id: `prop_${property.id}`,
                      name: property.name || property.title,
                      price: price,
                      brand: ownerName,
                      unit: "Site Visit",
                      business_id: owner?.id || property.business_id || null,
                      institution_id: owner?.institution_id || property.institution_id || null,
                      business_name: ownerName,
                      item_type: "service",
                      vertical_type: "property",
                    }}
                  />
                </div>

                {/* Owner / Agency Info Box */}
                <div className="p-4 rounded-xl bg-muted/40 border space-y-3">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                    Listed By
                  </span>
                  <div className="flex items-start gap-3">
                    {businessUrl !== "#" ? (
                      <Link href={businessUrl} className="block cursor-pointer shrink-0">
                        <div className="size-11 rounded-xl bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 transition-colors flex items-center justify-center font-bold text-base">
                          <Building2 className="size-5" />
                        </div>
                      </Link>
                    ) : (
                      <div className="size-11 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold text-base shrink-0">
                        <Building2 className="size-5" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      {businessSlug ? (
                        <Link href={businessUrl} className="hover:text-emerald-600 hover:underline block truncate">
                          <h4 className="font-bold text-sm text-foreground truncate">{ownerName}</h4>
                        </Link>
                      ) : (
                        <h4 className="font-bold text-sm text-foreground truncate">{ownerName}</h4>
                      )}
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <MapPin className="size-3 text-primary shrink-0" />
                        <span className="truncate">{propLocation}</span>
                      </p>
                      <Badge variant="secondary" className="mt-2 text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                        <ShieldCheck className="size-3 mr-1" /> Verified Partner
                      </Badge>
                    </div>
                  </div>

                  {(owner || businessSlug) && (
                    <Button asChild variant="outline" size="sm" className="w-full text-xs font-semibold">
                      <Link href={businessUrl}>
                        View Owner Profile & All Properties <ArrowRight className="size-3.5 ml-1" />
                      </Link>
                    </Button>
                  )}
                </div>

                <div className="pt-2 border-t flex items-center justify-between text-xs text-muted-foreground">
                  <span>Share this listing:</span>
                  <button
                    type="button"
                    onClick={handleShare}
                    className="flex items-center gap-1 hover:text-primary font-semibold transition-colors cursor-pointer"
                  >
                    <Share2 className="size-3.5" /> Share
                  </button>
                </div>
              </div>
            </Card>
            <PortalBannerAd
              section="property"
              placement="right_sidebar"
              pageKind="detail"
              city={property.city || owner?.city || null}
              area={property.locality || owner?.locality || null}
              businessCategoryId={owner?.category_id || property.business_category_id || null}
              categoryId={property.category_id || null}
              subcategoryId={property.subcategory_id || null}
              spotIndex={2}
              hideFallback
            />
          </div>
        </div>

        {/* Explore More Properties CTA */}
        <div className="mt-10 p-6 rounded-2xl bg-card border shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-foreground">
              Looking for more properties in {property.city || "Varanasi"}?
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Browse our complete catalog of commercial spaces, retail showrooms, luxury apartments, and plots.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Button asChild variant="outline" size="sm" className="text-xs">
              <Link href={`/properties-in-${property.city ? slugify(property.city) : 'varanasi'}`}>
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
      </div>

      {/* Unified Site Visit Booking Modal */}
      <UnifiedActionDialog
        open={visitOpen}
        onOpenChange={setVisitOpen}
        item={{
          id: property.id,
          name: property.name || property.title || "Property",
          verticalType: "property",
          price: price,
          providerName: ownerName,
          providerAddress: propLocation,
          providerPhone: ownerPhone,
          businessId: owner?.id || property.business_id || null,
          institutionId: owner?.institution_id || property.institution_id || null,
          sellerUserId: owner?.user_id || property.user_id || null,
          defaultNotes: `Hi, I am interested in scheduling a site visit for ${property.name || property.title}.`,
        }}
      />
    </div>
  );
}
