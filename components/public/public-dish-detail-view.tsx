"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  UtensilsCrossed,
  Store,
  MapPin,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  Share2,
  Phone,
  MessageCircle,
  Clock,
  Flame,
  Sparkles,
  ArrowRight,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { useAuthStore, checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import { ListingQuickActions } from "@/components/public/listing-quick-actions";
import { PortalBannerAd } from "@/components/public/portal-banner-ad";

interface Props {
  dish: any;
  restaurant?: any;
}

export function PublicDishDetailView({ dish, restaurant }: Props) {
  const { user } = useAuthStore();

  const [orderModalOpen, setOrderModalOpen] = useState(false);

  const price = Number(dish.price || dish.discounted_price || 0);
  const regularPrice = dish.regular_price ? Number(dish.regular_price) : null;
  const hasDiscount = Boolean(regularPrice && regularPrice > price);
  const discountPercent = hasDiscount && regularPrice ? Math.round(((regularPrice - price) / regularPrice) * 100) : 0;

  const restName = restaurant?.name || dish.business_name || "Verified Local Restaurant";
  const restLocation = [dish.business_locality || restaurant?.locality, dish.business_city || restaurant?.city, dish.business_state || restaurant?.state].filter(Boolean).join(", ") || "Varanasi";
  const restPhone = restaurant?.phone || dish.business_phone || "+91 9415887766";
  const restWhatsapp = restaurant?.whatsapp || dish.business_whatsapp || restPhone.replace(/[^0-9]/g, "");
  const businessSlug = restaurant?.slug || dish.business_slug || dish.business_id;
  const businessUrl = businessSlug ? `/business/${businessSlug}` : (restaurant ? buildBusinessSeoUrl(restaurant) : "#");

  const imageUrl = dish.image_url || dish.default_image_url || dish.featured_image || "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=800&q=80";

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator.share({
        title: dish.name || dish.title,
        text: `Check out ${dish.name || dish.title} at ${restName} in ${restLocation}`,
        url: window.location.href,
      }).catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Dish URL copied to clipboard!");
    }
  };

  return (
    <div className="flex-1 bg-slate-50/50">
      {/* Top Breadcrumb */}
      <div className="bg-background border-b border-border/60 py-3 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center flex-wrap gap-2 text-xs text-muted-foreground font-medium">
          <Link href="/" className="hover:text-foreground transition-colors">Home</Link>
          <ChevronRight className="size-3.5" />
          <Link href="/dishes" className="hover:text-foreground transition-colors">Dishes & Menu</Link>
          <ChevronRight className="size-3.5" />
          <Link href={`/dishes-in-${(dish.business_city || "varanasi").toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-")}`} className="hover:text-foreground transition-colors">
            {dish.business_city || "Varanasi"}
          </Link>
          <ChevronRight className="size-3.5" />
          <span className="text-foreground font-semibold truncate max-w-[200px] sm:max-w-xs">{dish.name || dish.title}</span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4 sm:pt-8">
        <PortalBannerAd
          section="dish"
          placement="top"
          pageKind="detail"
          city={dish.business_city || restaurant?.city || null}
          area={dish.locality || restaurant?.locality || null}
          businessCategoryId={restaurant?.category_id || dish.business_category_id || null}
          categoryId={dish.category_id || null}
          subcategoryId={dish.subcategory_id || null}
          hideFallback
          className="mb-6"
        />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* LEFT COLUMN: Dish Image & Highlights (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="relative rounded-2xl overflow-hidden border border-border/80 bg-background shadow-xs aspect-4/3 w-full">
              <Image
                src={imageUrl}
                alt={dish.name || dish.title}
                fill
                priority
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 40vw"
              />
              {/* Overlay Badges */}
              <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 z-10">
                <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm">
                  <CheckCircle2 className="size-3" /> Freshly Prepared
                </Badge>
                {dish.is_featured && (
                  <Badge className="bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm">
                    <Sparkles className="size-3" /> Chef's Special
                  </Badge>
                )}
              </div>

              {hasDiscount && (
                <div className="absolute top-3 right-3 z-10">
                  <Badge className="bg-rose-600 text-white font-bold text-xs px-2.5 py-1 shadow-sm">
                    {discountPercent}% OFF
                  </Badge>
                </div>
              )}
            </div>

            {/* Quick Metrics Cards */}
            <div className="grid grid-cols-2 gap-3">
              {dish.prep_time_minutes ? (
                <div className="rounded-xl border border-border/70 bg-background p-3 flex items-center gap-3">
                  <div className="size-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <Clock className="size-5" />
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground font-medium">Prep Time</div>
                    <div className="text-sm font-bold text-foreground">{dish.prep_time_minutes} mins</div>
                  </div>
                </div>
              ) : null}

              {dish.spice_level ? (
                <div className="rounded-xl border border-border/70 bg-background p-3 flex items-center gap-3">
                  <div className="size-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <Flame className="size-5" />
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground font-medium">Spice Level</div>
                    <div className="text-sm font-bold text-foreground">{dish.spice_level}</div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* RIGHT COLUMN: Dish Information & Actions (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Header info */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <Badge variant="outline" className="border-rose-200 text-rose-600 bg-rose-50/50 text-xs font-semibold px-2.5 py-0.5">
                  <UtensilsCrossed className="size-3 mr-1" />
                  {dish.menu_category_name || "Specialty Dish"}
                </Badge>
                <Button variant="ghost" size="sm" onClick={handleShare} className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                  <Share2 className="size-3.5" /> Share
                </Button>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                {dish.name || dish.title}
              </h1>

              {/* Price Display */}
              <div className="flex items-baseline gap-3 pt-2">
                <span className="text-3xl sm:text-4xl font-black text-rose-600 tracking-tight">
                  ₹{price.toFixed(0)}
                </span>
                {hasDiscount && (
                  <span className="text-lg sm:text-xl font-medium text-muted-foreground line-through">
                    ₹{regularPrice?.toFixed(0)}
                  </span>
                )}
                <span className="text-xs text-muted-foreground font-medium">inclusive of taxes</span>
              </div>
            </div>

            {/* Description */}
            <div className="space-y-2 border-t border-border/60 pt-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">About this Dish</h2>
              <p className="text-sm sm:text-base text-foreground/90 leading-relaxed whitespace-pre-line">
                {dish.description || "Authentic freshly prepared specialty dish made with premium culinary ingredients, traditional recipes, and authentic flavor profiles."}
              </p>
            </div>

            {/* Ingredients & Allergens if available */}
            {(dish.ingredients || dish.portion_size) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-border/60 pt-4">
                {dish.portion_size && (
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Portion Size</span>
                    <p className="text-sm font-semibold text-foreground">{dish.portion_size}</p>
                  </div>
                )}
                {dish.ingredients && (
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Key Ingredients</span>
                    <p className="text-sm font-semibold text-foreground">{dish.ingredients}</p>
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons Bar */}
            <div className="space-y-3 pt-2">
              <Button
                size="lg"
                onClick={(e) => {
                  if (!checkBuyerActionAllowed("Please sign in to order or enquire about this dish", "place orders or enquiries", e)) return;
                  setOrderModalOpen(true);
                }}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow-md h-12 gap-2"
              >
                <UtensilsCrossed className="size-4" /> Order / Enquire Now
              </Button>
              <ListingQuickActions
                phone={restPhone}
                whatsapp={restWhatsapp}
                email={restaurant?.email || dish.business_email}
                whatsappText={`Hi, I am interested in ordering "${dish.name || dish.title}".`}
                emailSubject={`Dish Order Enquiry: ${dish.name || dish.title}`}
                onEnquiryEmailFallback={() => setOrderModalOpen(true)}
                cartItem={{
                  id: `dish_${dish.id}`,
                  name: dish.name || dish.title,
                  price: price,
                  regular_price: regularPrice,
                  image_url: imageUrl,
                  brand: restName,
                  unit: "Plate",
                  business_id: dish.business_id || restaurant?.id || null,
                  business_name: restName,
                  business_slug: businessSlug ? String(businessSlug) : null,
                  item_type: "product",
                  vertical_type: "dish",
                }}
              />
            </div>

            {/* Restaurant Profile Card */}
            <Card className="rounded-2xl border border-border/80 shadow-xs overflow-hidden mt-6 bg-background">
              <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Store className="size-4 text-rose-600" />
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Served By</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-foreground">
                    {restName}
                  </h3>
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="size-3.5 text-muted-foreground/70 shrink-0" />
                    {restLocation}
                  </p>
                </div>
                {businessUrl !== "#" && (
                  <Button asChild variant="secondary" size="sm" className="gap-1.5 font-semibold text-xs shrink-0">
                    <Link href={businessUrl}>
                      View Restaurant & Menu <ArrowRight className="size-3.5" />
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>

            <PortalBannerAd
              section="dish"
              placement="middle"
              pageKind="detail"
              city={dish.business_city || restaurant?.city || null}
              area={dish.locality || restaurant?.locality || null}
              businessCategoryId={restaurant?.category_id || dish.business_category_id || null}
              categoryId={dish.category_id || null}
              subcategoryId={dish.subcategory_id || null}
              spotIndex={1}
              hideFallback
              className="mt-6"
            />
            <PortalBannerAd
              section="dish"
              placement="right_sidebar"
              pageKind="detail"
              city={dish.business_city || restaurant?.city || null}
              area={dish.locality || restaurant?.locality || null}
              businessCategoryId={restaurant?.category_id || dish.business_category_id || null}
              categoryId={dish.category_id || null}
              subcategoryId={dish.subcategory_id || null}
              spotIndex={2}
              hideFallback
              className="mt-4"
            />
          </div>
        </div>
      </div>

      {/* Unified Dish Order Dialog */}
      <UnifiedActionDialog
        open={orderModalOpen}
        onOpenChange={setOrderModalOpen}
        item={{
          id: dish.id,
          name: dish.name || dish.title || "Dish",
          verticalType: "dish",
          price: price,
          regularPrice: regularPrice,
          providerName: restName,
          providerAddress: restLocation,
          providerPhone: restPhone,
          businessId: dish.business_id || restaurant?.id || null,
          institutionId: restaurant?.institution_id || dish.institution_id || null,
          sellerUserId: restaurant?.user_id || dish.user_id || null,
          defaultNotes: `Hi, I would like to order "${dish.name || dish.title}".`,
        }}
      />
    </div>
  );
}
