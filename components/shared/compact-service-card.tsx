"use client";

import { useState, useMemo, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Info, ExternalLink, Calendar, Clock, Sparkles, ShoppingCart, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAuthStore, useCartStore, checkAuthOrPrompt, checkBuyerActionAllowed } from "@/store";
import { toast } from "sonner";
import { FavoriteHeartButton } from "@/components/shared/favorite-heart-button";
import { isUserStoreOwner } from "@/lib/auth/store-ownership";
import { buildServiceSeoUrl } from "@/lib/utils/seo-slug";

interface CompactServiceCardProps {
  service: any;
  business?: any;
  isHighlighted?: boolean;
  onBook?: (service: any) => void;
  onOpenDetails?: (service: any) => void;
  className?: string;
}

export function CompactServiceCard({
  service: s,
  business,
  isHighlighted = false,
  onBook,
  onOpenDetails,
  className = "",
}: CompactServiceCardProps) {
  const router = useRouter();
  const { user } = useAuthStore();
  const { addItem, getItemQuantity, setIsOpen } = useCartStore();

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const effectiveBusiness = business || {
    id: s.business_id || s.seller_info?.business_id || s.business_profile_id,
    name: s.business_name || s.seller_info?.business_name || s.brand_name || "Service Provider",
    slug: s.business_slug || s.seller_info?.business_slug || "",
    institution_profile_id: s.institution_id || s.seller_info?.institution_id,
    user_id: s.business_user_id || s.seller_info?.user_id,
  };

  const isOwner = useMemo(() => isUserStoreOwner(user, effectiveBusiness), [user, effectiveBusiness]);

  const basePrice = Number(
    (s.discounted_price !== undefined && s.discounted_price !== null && Number(s.discounted_price) > 0)
      ? s.discounted_price
      : (s.price !== undefined && s.price !== null && Number(s.price) > 0)
      ? s.price
      : (s.suggested_price_inr !== undefined && s.suggested_price_inr !== null && Number(s.suggested_price_inr) > 0)
      ? s.suggested_price_inr
      : (s.suggested_price !== undefined && s.suggested_price !== null && Number(s.suggested_price) > 0)
      ? s.suggested_price
      : (s.regular_price !== undefined && s.regular_price !== null && Number(s.regular_price) > 0)
      ? s.regular_price
      : 0
  );

  const pricingModel = String(s.pricing_model || "Fixed Price")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch: string) => ch.toUpperCase());
  const durationText = s.duration_minutes
    ? `${s.duration_minutes} ${s.duration_unit || "min"}`
    : s.duration || "";

  const categoryLabel =
    s.subcategory_name ||
    s.category_name ||
    s.category ||
    (effectiveBusiness.name && effectiveBusiness.name !== "Service Provider" ? effectiveBusiness.name : "") ||
    "Service";

  const serviceTitle = s.name || s.title || "Service";
  const imageUrl = s.default_image_url || s.image_url;
  const serviceSlugOrId = s.slug || s.id;
  const serviceDetailUrl = buildServiceSeoUrl({ ...s, seller_info: effectiveBusiness }) || `/services/${serviceSlugOrId}`;

  const handleOpenDetails = (e: React.MouseEvent) => {
    if (onOpenDetails) {
      e.preventDefault();
      onOpenDetails(s);
    }
  };

  const handleBook = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!checkAuthOrPrompt("Please sign in to book services", e)) {
      return;
    }
    if (onBook) {
      onBook(s);
    } else {
      router.push(serviceDetailUrl);
    }
  };

  const cartItemId = `srv_${s.id}`;
  const inCartQty = mounted ? getItemQuantity(cartItemId) : 0;

  const handleAddBookingToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!checkBuyerActionAllowed("Please sign in to add bookings to cart", "make bookings", e)) {
      return;
    }
    const added = addItem(
      {
        id: cartItemId,
        name: serviceTitle,
        price: Number(basePrice) || 0,
        regular_price: s.regular_price ?? null,
        image_url: imageUrl || null,
        brand: effectiveBusiness.name,
        unit: pricingModel || "Service",
        business_id: effectiveBusiness.id ? Number(effectiveBusiness.id) : null,
        business_name: effectiveBusiness.name,
        business_slug: effectiveBusiness.slug || null,
        institution_id: effectiveBusiness.institution_profile_id ?? effectiveBusiness.institution_id ?? null,
        seller_user_id: effectiveBusiness.user_id ?? null,
        item_type: "service",
        vertical_type: "service",
      },
      1
    );
    if (added) {
      toast.success(`${serviceTitle} added to cart!`, {
        action: {
          label: "View Cart",
          onClick: () => setIsOpen(true),
        },
      });
    }
  };

  return (
    <div
      id={`service-compact-${s.id}`}
      onClick={(e) => {
        if (!e.defaultPrevented) {
          if (onOpenDetails) {
            onOpenDetails(s);
          } else {
            router.push(serviceDetailUrl);
          }
        }
      }}
      className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 group relative bg-card hover:bg-muted/20 hover:border-border cursor-pointer ${
        isHighlighted
          ? "ring-2 ring-primary border-primary bg-primary/10 shadow-sm"
          : "shadow-2xs hover:shadow-sm border-border/70"
      } ${className}`}
    >
      {/* 1. Top Row: Thumbnail + Title, Provider & Category */}
      <div className="flex items-start gap-3 min-w-0">
        <Link
          href={serviceDetailUrl}
          onClick={handleOpenDetails}
          className="relative size-16 sm:size-[70px] rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-600 shrink-0 overflow-hidden border flex items-center justify-center cursor-pointer group/img block"
          title={`View ${serviceTitle}`}
        >
          {imageUrl ? (
            <Image
              src={imageUrl}
              alt={serviceTitle}
              fill
              sizes="70px"
              className="object-cover group-hover/img:scale-105 transition-transform"
            />
          ) : (
            <Briefcase className="size-6 text-sky-600" />
          )}
          {isHighlighted && (
            <span className="absolute top-1 right-1 size-2 rounded-full bg-primary ring-2 ring-background" />
          )}
        </Link>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start gap-1">
            <Link
              href={serviceDetailUrl}
              onClick={handleOpenDetails}
              className="text-xs sm:text-[13px] font-bold text-foreground leading-snug line-clamp-2 hover:text-primary transition-colors cursor-pointer flex-1"
              title={serviceTitle}
            >
              {serviceTitle}
            </Link>
            {isHighlighted && (
              <span className="size-1.5 rounded-full bg-primary shrink-0 mt-1.5" title="Selected Item" />
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-[11px] leading-tight">
            {effectiveBusiness.name && effectiveBusiness.name !== "Service Provider" && (
              <span className="text-muted-foreground font-semibold line-clamp-1" title={effectiveBusiness.name}>
                {effectiveBusiness.name}
              </span>
            )}
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-medium">
              {categoryLabel}
            </span>
          </div>

          {(s.short_description || s.description) && (
            <p className="text-[11px] text-muted-foreground line-clamp-1 leading-snug">
              {s.short_description || s.description}
            </p>
          )}
        </div>
      </div>

      {/* 2. Bottom Row: Price, Pricing Type, Duration & Actions */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60 w-full">
        <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
          <span className="text-sm font-black text-foreground whitespace-nowrap">
            ₹{Number(basePrice).toLocaleString()}
          </span>
          <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap">
            ({pricingModel})
          </span>
          {durationText && (
            <span className="text-[10px] text-muted-foreground shrink-0 inline-flex items-center gap-0.5">
              <Clock className="size-2.5" />
              {durationText}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          <FavoriteHeartButton
            targetType={s.vertical_type === "financial" || s.pricing_model === "financial" ? "financial" : "service"}
            targetId={s.id}
            serviceId={Number(s.id) || null}
            businessId={Number(effectiveBusiness?.id) || null}
            title={serviceTitle}
            subtitle={effectiveBusiness?.name}
            imageUrl={imageUrl}
            targetUrl={serviceDetailUrl}
            price={basePrice}
            businessName={effectiveBusiness?.name}
          />
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="size-7 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer border border-border/60 hover:border-border"
                title="Click to view short description"
                aria-label="Short description"
              >
                <Info className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-3 text-xs rounded-xl shadow-xl border bg-background" side="top">
              <div className="space-y-2">
                <div className="font-bold text-foreground text-xs line-clamp-2 border-b pb-1.5 flex items-center justify-between gap-2">
                  <span>{serviceTitle}</span>
                  <span className="text-[10px] text-primary font-extrabold shrink-0">₹{Number(basePrice).toLocaleString()}</span>
                </div>
                <p className="text-muted-foreground text-[11px] leading-relaxed">
                  {s.description || s.short_description || "Professional service package delivered by verified specialists."}
                </p>
                <div className="pt-1.5 border-t flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
                  <span className="bg-muted px-1.5 py-0.5 rounded font-medium">Category: {categoryLabel}</span>
                  <span className="bg-muted px-1.5 py-0.5 rounded font-medium">Model: {pricingModel}</span>
                  {durationText && (
                    <span className="bg-muted px-1.5 py-0.5 rounded font-medium">Duration: {durationText}</span>
                  )}
                </div>
                <div className="pt-1 border-t flex items-center justify-between">
                  <span className="text-[10px] text-muted-foreground font-medium truncate max-w-[150px]">
                    Provider: {effectiveBusiness.name}
                  </span>
                  <Link
                    href={serviceDetailUrl}
                    onClick={handleOpenDetails}
                    className="text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
                  >
                    Full Details <ExternalLink className="size-2.5" />
                  </Link>
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {isOwner ? (
            <Badge variant="outline" className="text-[10px] font-bold text-amber-700 bg-amber-500/10 border-amber-500/30 px-2 py-0.5">
              Owner
            </Badge>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddBookingToCart}
                className={`h-7 text-[11px] font-bold px-2.5 gap-1 cursor-pointer shadow-2xs shrink-0 ${
                  inCartQty > 0
                    ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                    : "border-sky-200 text-[#0066EE] hover:bg-sky-50"
                }`}
                title="Add service booking to cart"
              >
                {inCartQty > 0 ? <Check className="size-3" /> : <ShoppingCart className="size-3" />}
                <span>{inCartQty > 0 ? `In Cart (${inCartQty})` : "Add"}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleBook}
                className="h-7 text-[11px] font-bold px-3 bg-[#0066EE] text-white hover:bg-[#0052CC] cursor-pointer shadow-2xs shrink-0"
              >
                Book
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
