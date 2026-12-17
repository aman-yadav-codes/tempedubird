"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, MapPin, Share2, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PortalBannerAd, type AdListingSection } from "@/components/public/portal-banner-ad";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { ListingQuickActions, type ListingQuickActionCartItem } from "@/components/public/listing-quick-actions";

export interface DetailBreadcrumbItem {
  label: string;
  href?: string;
  className?: string;
}

export interface DetailQuickStat {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  iconWrapClassName?: string;
}

export interface DetailAdContext {
  section: AdListingSection;
  city?: string | null;
  area?: string | null;
  businessCategoryId?: number | null;
  categoryId?: number | null;
  subcategoryId?: number | null;
}

export interface DetailQuickActionsConfig {
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  whatsappText?: string;
  emailSubject?: string;
  quantity?: number;
  onEnquiry?: () => void;
  onEnquiryEmailFallback?: () => void;
  cartItem?: ListingQuickActionCartItem | null;
}

export interface UnifiedListingDetailShellProps {
  breadcrumbs: DetailBreadcrumbItem[];
  adContext: DetailAdContext;
  title: string;
  subtitle?: React.ReactNode;
  topBadges?: React.ReactNode;
  onShare: () => void;
  imageUrl?: string | null;
  imageAlt?: string;
  imageContain?: boolean;
  fallbackVisual?: React.ReactNode;
  imageTopLeftBadges?: React.ReactNode;
  imageTopRightBadge?: React.ReactNode;
  imageGalleryStrip?: React.ReactNode;
  stats?: DetailQuickStat[];
  providerPrefix: string;
  providerName: string;
  providerUrl?: string | null;
  providerIcon?: React.ReactNode;
  isVerified?: boolean;
  verifiedAt?: string | Date | null;
  verifiedLabel?: string;
  locationText?: string | null;
  locationIconClassName?: string;
  priceLabel: string;
  priceValue: React.ReactNode;
  priceValueClassName?: string;
  regularPriceText?: string | null;
  discountBadge?: React.ReactNode;
  priceUnit?: string | null;
  priceCaption?: React.ReactNode;
  beforePrimaryAction?: React.ReactNode;
  primaryActions?: React.ReactNode;
  quickActions?: DetailQuickActionsConfig;
  belowSplitContent?: React.ReactNode;
  afterMainCard?: React.ReactNode;
  afterMiddleAd?: React.ReactNode;
  rightSidebarExtra?: React.ReactNode;
  modalContent?: React.ReactNode;
}

export function UnifiedListingDetailShell({
  breadcrumbs,
  adContext,
  title,
  subtitle,
  topBadges,
  onShare,
  imageUrl,
  imageAlt,
  imageContain = false,
  fallbackVisual,
  imageTopLeftBadges,
  imageTopRightBadge,
  imageGalleryStrip,
  stats = [],
  providerPrefix,
  providerName,
  providerUrl,
  providerIcon,
  isVerified = false,
  verifiedAt,
  verifiedLabel = "Verified",
  locationText,
  locationIconClassName = "text-primary",
  priceLabel,
  priceValue,
  priceValueClassName = "text-primary",
  regularPriceText,
  discountBadge,
  priceUnit,
  priceCaption,
  beforePrimaryAction,
  primaryActions,
  quickActions,
  belowSplitContent,
  afterMainCard,
  afterMiddleAd,
  rightSidebarExtra,
  modalContent,
}: UnifiedListingDetailShellProps) {
  const hasProviderLink = Boolean(providerUrl && providerUrl !== "#");

  return (
    <div className="flex-1 bg-muted/20 pb-12 sm:pb-16">
      {/* Breadcrumb Header */}
      <div className="border-b bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={`${crumb.label}-${idx}`}>
                {idx > 0 && <ChevronRight className="size-3 shrink-0" />}
                {crumb.href ? (
                  <Link href={crumb.href} className={`hover:text-primary transition-colors ${crumb.className || ""}`}>
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={crumb.className || "text-primary font-semibold truncate max-w-[240px]"}>
                    {crumb.label}
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
        <PortalBannerAd
          section={adContext.section}
          placement="top"
          pageKind="detail"
          city={adContext.city ?? null}
          area={adContext.area ?? null}
          businessCategoryId={adContext.businessCategoryId ?? null}
          categoryId={adContext.categoryId ?? null}
          subcategoryId={adContext.subcategoryId ?? null}
          hideFallback
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Main Left Content (2 Cols) */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="rounded-2xl border shadow-xs overflow-hidden bg-card p-6 sm:p-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8 items-start">
                {/* Inner Left: Image / Visual + Quick Stat Tiles */}
                <div className="space-y-4">
                  <div className="relative aspect-[4/3] sm:aspect-square rounded-2xl overflow-hidden border bg-muted shadow-xs">
                    {imageUrl ? (
                      <Image
                        src={imageUrl}
                        alt={imageAlt || title}
                        fill
                        priority
                        className={imageContain ? "object-contain p-4 bg-white" : "object-cover"}
                        sizes="(max-width: 768px) 100vw, 420px"
                      />
                    ) : (
                      fallbackVisual || (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-muted-foreground">
                          <Store className="size-14 opacity-30" />
                        </div>
                      )
                    )}
                    {imageTopLeftBadges && (
                      <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 z-10">
                        {imageTopLeftBadges}
                      </div>
                    )}
                    {imageTopRightBadge && (
                      <div className="absolute top-3 right-3 z-10">
                        {imageTopRightBadge}
                      </div>
                    )}
                  </div>

                  {imageGalleryStrip}

                  {stats.length > 0 && (
                    <div className="grid grid-cols-2 gap-2.5">
                      {stats.map((st, idx) => (
                        <div
                          key={`${st.label}-${idx}`}
                          className="rounded-xl border border-border/70 bg-muted/30 p-3 flex items-center gap-2.5"
                        >
                          <div
                            className={`size-8 rounded-lg flex items-center justify-center shrink-0 ${
                              st.iconWrapClassName || "bg-primary/10 text-primary"
                            }`}
                          >
                            {st.icon}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-muted-foreground font-medium truncate">
                              {st.label}
                            </div>
                            <div className="text-xs sm:text-sm font-bold text-foreground truncate">
                              {st.value}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Inner Right: Badges, Share, Title, Provider + Location, Price Box, CTAs */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">{topBadges}</div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={onShare}
                      className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <Share2 className="size-3.5" /> Share
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight leading-tight">
                      {title}
                    </h1>
                    {subtitle}
                    <div className="text-xs text-muted-foreground font-medium pt-0.5 flex items-center gap-1.5 flex-wrap">
                      {providerIcon || <Store className="size-3.5 text-primary shrink-0" />}
                      <span>{providerPrefix}</span>
                      {hasProviderLink ? (
                        <Link
                          href={providerUrl!}
                          className="font-semibold text-foreground/90 hover:text-primary hover:underline transition-colors"
                        >
                          {providerName}
                        </Link>
                      ) : (
                        <span className="font-semibold text-foreground/90">{providerName}</span>
                      )}
                      {isVerified && (
                        <VerifiedBadge
                          verifiedAt={verifiedAt}
                          label={verifiedLabel}
                          variant="outline"
                        />
                      )}
                    </div>
                    {locationText && (
                      <p className="text-xs text-muted-foreground font-medium flex items-start gap-1.5">
                        <MapPin className={`size-3.5 shrink-0 mt-0.5 ${locationIconClassName}`} />
                        <span>{locationText}</span>
                      </p>
                    )}
                  </div>

                  {/* Price / Salary / Fee Card */}
                  <div className="p-4 rounded-xl bg-muted/40 border space-y-1">
                    <span className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider block">
                      {priceLabel}
                    </span>
                    <div className="flex items-baseline flex-wrap gap-2.5">
                      <span className={`text-3xl font-black tracking-tight ${priceValueClassName}`}>
                        {priceValue}
                      </span>
                      {regularPriceText && (
                        <span className="text-sm font-medium text-muted-foreground line-through">
                          {regularPriceText}
                        </span>
                      )}
                      {discountBadge}
                      {priceUnit && (
                        <span className="text-xs text-muted-foreground font-medium">{priceUnit}</span>
                      )}
                    </div>
                    {priceCaption && (
                      <p className="text-[11px] text-muted-foreground">{priceCaption}</p>
                    )}
                  </div>

                  {beforePrimaryAction}

                  <div className="space-y-3 pt-1">
                    {primaryActions}
                    {quickActions && (
                      <ListingQuickActions
                        phone={quickActions.phone || undefined}
                        whatsapp={quickActions.whatsapp || undefined}
                        email={quickActions.email || undefined}
                        whatsappText={quickActions.whatsappText}
                        emailSubject={quickActions.emailSubject}
                        quantity={quickActions.quantity}
                        onEnquiry={quickActions.onEnquiry}
                        onEnquiryEmailFallback={quickActions.onEnquiryEmailFallback}
                        cartItem={quickActions.cartItem ?? undefined}
                      />
                    )}
                  </div>
                </div>
              </div>

              {belowSplitContent && (
                <div className="space-y-5 mt-8 pt-6 border-t">{belowSplitContent}</div>
              )}
            </Card>

            {afterMainCard}

            <PortalBannerAd
              section={adContext.section}
              placement="middle"
              pageKind="detail"
              city={adContext.city ?? null}
              area={adContext.area ?? null}
              businessCategoryId={adContext.businessCategoryId ?? null}
              categoryId={adContext.categoryId ?? null}
              subcategoryId={adContext.subcategoryId ?? null}
              spotIndex={1}
              hideFallback
            />

            {afterMiddleAd}
          </div>

          {/* Right Sticky Sidebar: Ad Spot Only */}
          <div className="space-y-6 lg:sticky lg:top-20">
            <PortalBannerAd
              section={adContext.section}
              placement="right_sidebar"
              pageKind="detail"
              city={adContext.city ?? null}
              area={adContext.area ?? null}
              businessCategoryId={adContext.businessCategoryId ?? null}
              categoryId={adContext.categoryId ?? null}
              subcategoryId={adContext.subcategoryId ?? null}
              spotIndex={2}
              hideFallback
            />
            {rightSidebarExtra}
          </div>
        </div>
      </div>

      {modalContent}
    </div>
  );
}
