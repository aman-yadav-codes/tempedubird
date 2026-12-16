"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  UtensilsCrossed,
  Store,
  MapPin,
  ChevronRight,
  CheckCircle2,
  Share2,
  Clock,
  Flame,
  Sparkles,
  ArrowRight,
  AlertTriangle,
  Soup,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { checkBuyerActionAllowed } from "@/store";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";
import { UnifiedActionDialog } from "@/components/checkout/unified-action-dialog";
import { ListingQuickActions } from "@/components/public/listing-quick-actions";
import { PortalBannerAd } from "@/components/public/portal-banner-ad";
import { VerifiedBadge } from "@/components/shared/verified-badge";

interface DishRecord {
  id: number;
  name?: string;
  title?: string;
  slug?: string;
  description?: string | null;
  price?: number | string | null;
  regular_price?: number | string | null;
  discounted_price?: number | string | null;
  image_url?: string | null;
  default_image_url?: string | null;
  featured_image?: string | null;
  is_featured?: boolean;
  is_available?: boolean;
  prep_time_minutes?: number | null;
  spice_level?: string | null;
  portion_size?: string | null;
  calories?: number | string | null;
  ingredients?: unknown;
  allergens?: unknown;
  menu_category_name?: string | null;
  category_id?: number | null;
  subcategory_id?: number | null;
  business_id?: number | null;
  business_category_id?: number | null;
  business_name?: string | null;
  business_slug?: string | null;
  business_city?: string | null;
  business_locality?: string | null;
  business_state?: string | null;
  business_phone?: string | null;
  business_whatsapp?: string | null;
  business_email?: string | null;
  locality?: string | null;
  institution_id?: number | null;
  user_id?: number | null;
}

interface RestaurantInfo {
  id?: number | null;
  institution_id?: number | null;
  user_id?: number | null;
  category_id?: number | null;
  category_name?: string | null;
  category_slug?: string | null;
  name?: string | null;
  slug?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  city?: string | null;
  locality?: string | null;
  state?: string | null;
  logo_url?: string | null;
  is_verified?: boolean;
  verified_at?: string | null;
}

interface RelatedDishItem {
  id: number;
  name: string;
  slug?: string | null;
  image_url?: string | null;
  price?: number | string | null;
  regular_price?: number | string | null;
  spice_level?: string | null;
  prep_time_minutes?: number | null;
  business_name?: string | null;
}

interface Props {
  dish: DishRecord;
  restaurant?: RestaurantInfo;
  relatedDishes?: RelatedDishItem[];
}

function normalizeTagList(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  if (typeof raw === "string") {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function PublicDishDetailView({ dish, restaurant, relatedDishes = [] }: Props) {
  const [orderModalOpen, setOrderModalOpen] = useState(false);

  const dishTitle = dish.name || dish.title || "Specialty Dish";
  const price = Number(dish.price || dish.discounted_price || 0);
  const regularPrice = dish.regular_price ? Number(dish.regular_price) : null;
  const hasDiscount = Boolean(regularPrice && regularPrice > price);
  const discountPercent =
    hasDiscount && regularPrice ? Math.round(((regularPrice - price) / regularPrice) * 100) : 0;
  const savingsAmount = hasDiscount && regularPrice ? Math.round(regularPrice - price) : 0;

  const restName = restaurant?.name || dish.business_name || "Verified Local Restaurant";
  const restLocation =
    [dish.business_locality || restaurant?.locality, dish.business_city || restaurant?.city, dish.business_state || restaurant?.state]
      .filter(Boolean)
      .join(", ") || "Varanasi";
  const restPhone = restaurant?.phone || dish.business_phone || "+91 9415887766";
  const restWhatsapp = restaurant?.whatsapp || dish.business_whatsapp || restPhone.replace(/[^0-9]/g, "");
  const businessSlug = restaurant?.slug || dish.business_slug || dish.business_id;
  const businessUrl =
    restaurant && (restaurant.category_slug || restaurant.category_name)
      ? buildBusinessSeoUrl(restaurant)
      : businessSlug
      ? `/business/${businessSlug}`
      : "#";

  const imageUrl =
    dish.image_url ||
    dish.default_image_url ||
    dish.featured_image ||
    "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=800&q=80";

  const ingredientsList = normalizeTagList(dish.ingredients);
  const allergensList = normalizeTagList(dish.allergens);
  const isAvailable = dish.is_available !== false;
  const citySlug = (dish.business_city || restaurant?.city || "varanasi")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-");

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator
        .share({
          title: dishTitle,
          text: `Check out ${dishTitle} at ${restName} in ${restLocation}`,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Dish URL copied to clipboard!");
    }
  };

  return (
    <div className="flex-1 bg-muted/20 pb-12 sm:pb-16">
      {/* Breadcrumb Header */}
      <div className="border-b bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <Link href="/" className="hover:text-primary transition-colors">
              Home
            </Link>
            <ChevronRight className="size-3" />
            <Link href="/dishes" className="hover:text-primary transition-colors">
              Dishes &amp; Menu
            </Link>
            <ChevronRight className="size-3" />
            <Link href={`/dishes-in-${citySlug}`} className="hover:text-primary transition-colors">
              {dish.business_city || restaurant?.city || "Varanasi"}
            </Link>
            <ChevronRight className="size-3" />
            <span className="text-rose-600 font-semibold truncate max-w-[240px]">{dishTitle}</span>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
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
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Main Column (2 Cols) */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="rounded-2xl border shadow-xs overflow-hidden bg-card p-6 sm:p-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8 items-start">
                {/* Left: Image & Quick Culinary Highlights */}
                <div className="space-y-4">
                  <div className="relative aspect-[4/3] sm:aspect-square rounded-2xl overflow-hidden border bg-muted shadow-xs">
                    <Image
                      src={imageUrl}
                      alt={dishTitle}
                      fill
                      priority
                      className="object-cover"
                      sizes="(max-width: 768px) 100vw, 420px"
                    />
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 z-10">
                      <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
                        <CheckCircle2 className="size-3" /> Freshly Prepared
                      </Badge>
                      {dish.is_featured && (
                        <Badge className="bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm border-0">
                          <Sparkles className="size-3" /> Chef&apos;s Special
                        </Badge>
                      )}
                    </div>
                    {hasDiscount && (
                      <Badge className="absolute top-3 right-3 z-10 bg-rose-600 text-white font-bold text-xs px-2.5 py-1 shadow-sm border-0">
                        {discountPercent}% OFF
                      </Badge>
                    )}
                  </div>

                  {(dish.prep_time_minutes || dish.spice_level || dish.portion_size || dish.calories) && (
                    <div className="grid grid-cols-2 gap-2.5">
                      {dish.prep_time_minutes ? (
                        <div className="rounded-xl border border-border/70 bg-muted/30 p-3 flex items-center gap-2.5">
                          <div className="size-8 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
                            <Clock className="size-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-muted-foreground font-medium">Prep Time</div>
                            <div className="text-xs sm:text-sm font-bold text-foreground truncate">
                              {dish.prep_time_minutes} mins
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {dish.spice_level ? (
                        <div className="rounded-xl border border-border/70 bg-muted/30 p-3 flex items-center gap-2.5">
                          <div className="size-8 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0">
                            <Flame className="size-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-muted-foreground font-medium">Spice Level</div>
                            <div className="text-xs sm:text-sm font-bold text-foreground truncate">
                              {dish.spice_level}
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {dish.portion_size ? (
                        <div className="rounded-xl border border-border/70 bg-muted/30 p-3 flex items-center gap-2.5">
                          <div className="size-8 rounded-lg bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
                            <Soup className="size-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-muted-foreground font-medium">Portion</div>
                            <div className="text-xs sm:text-sm font-bold text-foreground truncate">
                              {dish.portion_size}
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {dish.calories ? (
                        <div className="rounded-xl border border-border/70 bg-muted/30 p-3 flex items-center gap-2.5">
                          <div className="size-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                            <Sparkles className="size-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-muted-foreground font-medium">Calories</div>
                            <div className="text-xs sm:text-sm font-bold text-foreground truncate">
                              {dish.calories} kcal
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>

                {/* Right: Dish Details, Pricing & Primary Actions */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant="outline"
                        className="border-rose-200 text-rose-600 bg-rose-50/70 text-xs font-bold px-2.5 py-0.5"
                      >
                        <UtensilsCrossed className="size-3 mr-1" />
                        {dish.menu_category_name || "Specialty Dish"}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={
                          isAvailable
                            ? "text-xs text-emerald-600 border-emerald-300 bg-emerald-50/60 font-semibold"
                            : "text-xs text-amber-600 border-amber-300 bg-amber-50/60 font-semibold"
                        }
                      >
                        {isAvailable ? "Available Today" : "Currently Unavailable"}
                      </Badge>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleShare}
                      className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <Share2 className="size-3.5" /> Share
                    </Button>
                  </div>

                  <div>
                    <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight leading-tight">
                      {dishTitle}
                    </h1>
                    <p className="text-xs text-muted-foreground font-medium mt-1.5 flex items-center gap-1.5">
                      <Store className="size-3.5 text-rose-500 shrink-0" />
                      <span>Prepared by {restName}</span>
                    </p>
                  </div>

                  {/* Price Card */}
                  <div className="p-4 rounded-xl bg-muted/40 border space-y-1">
                    <span className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider block">
                      Dish Price
                    </span>
                    <div className="flex items-baseline flex-wrap gap-2.5">
                      <span className="text-3xl font-black text-rose-600 tracking-tight">
                        ₹{price.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                      </span>
                      {hasDiscount && regularPrice && (
                        <span className="text-sm font-medium text-muted-foreground line-through">
                          ₹{regularPrice.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                        </span>
                      )}
                      {savingsAmount > 0 && (
                        <Badge className="bg-emerald-500/15 text-emerald-700 border-0 text-[11px] font-bold">
                          Save ₹{savingsAmount.toLocaleString("en-IN")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">Inclusive of standard kitchen packaging</p>
                  </div>

                  {/* Order & Quick Actions */}
                  <div className="space-y-3 pt-1">
                    <Button
                      size="lg"
                      onClick={(e) => {
                        if (
                          !checkBuyerActionAllowed(
                            "Please sign in to order or enquire about this dish",
                            "place orders or enquiries",
                            e
                          )
                        )
                          return;
                        setOrderModalOpen(true);
                      }}
                      className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow-sm h-11 gap-2 cursor-pointer"
                    >
                      <UtensilsCrossed className="size-4" /> Order / Enquire Now
                    </Button>
                    <ListingQuickActions
                      phone={restPhone}
                      whatsapp={restWhatsapp}
                      email={restaurant?.email || dish.business_email}
                      whatsappText={`Hi, I am interested in ordering "${dishTitle}".`}
                      emailSubject={`Dish Order Enquiry: ${dishTitle}`}
                      onEnquiryEmailFallback={() => setOrderModalOpen(true)}
                      cartItem={{
                        id: `dish_${dish.id}`,
                        name: dishTitle,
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
                </div>
              </div>

              {/* Description & Culinary Details */}
              <div className="space-y-4 mt-8 pt-6 border-t">
                <div className="space-y-2">
                  <h2 className="text-base font-bold text-foreground">About this Dish</h2>
                  <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                    {dish.description ||
                      "Authentic freshly prepared specialty dish made with premium culinary ingredients, traditional recipes, and authentic flavor profiles."}
                  </p>
                </div>

                {(ingredientsList.length > 0 || allergensList.length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    {ingredientsList.length > 0 && (
                      <div className="p-4 rounded-xl bg-muted/30 border space-y-2">
                        <span className="text-xs font-bold text-foreground uppercase tracking-wider block">
                          Key Ingredients
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {ingredientsList.map((ing, i) => (
                            <Badge key={i} variant="secondary" className="text-[11px] font-medium">
                              {ing}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                    {allergensList.length > 0 && (
                      <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200/70 space-y-2">
                        <span className="text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
                          <AlertTriangle className="size-3.5" /> Allergen Information
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {allergensList.map((al, i) => (
                            <Badge
                              key={i}
                              variant="outline"
                              className="text-[11px] border-amber-300 text-amber-800 bg-white"
                            >
                              {al}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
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
            />

            {/* More Dishes Section */}
            {relatedDishes.length > 0 && (
              <Card className="rounded-2xl border shadow-xs bg-card">
                <CardHeader className="p-6 pb-3 border-b flex flex-row items-center justify-between">
                  <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                    <UtensilsCrossed className="size-4 text-rose-600" />
                    <span>More Popular Dishes</span>
                  </CardTitle>
                  <Link href="/dishes" className="text-xs font-semibold text-primary hover:underline">
                    View All Dishes →
                  </Link>
                </CardHeader>
                <CardContent className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {relatedDishes.map((rd) => {
                    const rdImg =
                      rd.image_url ||
                      "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80";
                    const rdPrice = Number(rd.price || 0);
                    return (
                      <Link
                        key={rd.id}
                        href={`/dishes/${rd.slug || rd.id}`}
                        className="group flex items-center gap-3.5 p-3 rounded-xl border bg-muted/20 hover:bg-card hover:border-rose-300 hover:shadow-xs transition-all"
                      >
                        <div className="relative size-16 rounded-xl overflow-hidden bg-muted shrink-0 border">
                          <Image src={rdImg} alt={rd.name} fill className="object-cover" sizes="64px" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <h3 className="text-sm font-bold text-foreground group-hover:text-rose-600 transition-colors truncate">
                            {rd.name}
                          </h3>
                          {rd.business_name && (
                            <p className="text-[11px] text-muted-foreground truncate">{rd.business_name}</p>
                          )}
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-rose-600">
                              ₹{rdPrice.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                            </span>
                            {rd.spice_level && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                {rd.spice_level}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right Sticky Sidebar (1 Col) */}
          <div className="space-y-6 lg:sticky lg:top-20">
            <Card className="py-0 gap-0 rounded-2xl border shadow-md bg-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                  Served By
                </span>
                {restaurant?.is_verified && (
                  <VerifiedBadge
                    verifiedAt={restaurant.verified_at}
                    label="Verified Kitchen"
                    variant="outline"
                  />
                )}
              </div>

              <div className="flex items-start gap-3">
                <Link
                  href={businessUrl}
                  className="relative size-12 rounded-xl overflow-hidden border bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
                  title={`Visit ${restName}`}
                >
                  {restaurant?.logo_url ? (
                    <Image
                      src={restaurant.logo_url}
                      alt={restName}
                      fill
                      className="object-cover"
                      sizes="48px"
                    />
                  ) : (
                    <Store className="size-6" />
                  )}
                </Link>
                <div className="min-w-0 flex-1 space-y-1">
                  <Link href={businessUrl} className="block group">
                    <h3 className="text-base font-bold text-foreground group-hover:text-rose-600 transition-colors leading-snug">
                      {restName}
                    </h3>
                  </Link>
                  <p className="text-xs text-muted-foreground flex items-start gap-1">
                    <MapPin className="size-3.5 text-muted-foreground/70 shrink-0 mt-0.5" />
                    <span>{restLocation}</span>
                  </p>
                </div>
              </div>

              {businessUrl !== "#" && (
                <Button asChild variant="outline" size="sm" className="w-full gap-1.5 font-semibold text-xs">
                  <Link href={businessUrl}>
                    <span>View Restaurant &amp; Full Menu</span>
                    <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              )}
            </Card>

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
          name: dishTitle,
          verticalType: "dish",
          price: price,
          regularPrice: regularPrice,
          providerName: restName,
          providerAddress: restLocation,
          providerPhone: restPhone,
          businessId: dish.business_id || restaurant?.id || null,
          institutionId: restaurant?.institution_id || dish.institution_id || null,
          sellerUserId: restaurant?.user_id || dish.user_id || null,
          defaultNotes: `Hi, I would like to order "${dishTitle}".`,
        }}
      />
    </div>
  );
}
