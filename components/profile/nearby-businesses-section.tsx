"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Building2, CheckCircle2, MapPin, Navigation, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { slugify } from "@/lib/utils/seo-slug";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import type { NearbyBusinessItem } from "@/lib/queries/nearby-businesses";

interface NearbyBusinessesSectionProps {
  currentBusiness: {
    name?: string | null;
    category_name?: string | null;
    category_slug?: string | null;
    subcategory_name?: string | null;
    subcategory_slug?: string | null;
    business_type?: string | null;
    city?: string | null;
    locality?: string | null;
  };
  nearbyBusinesses: NearbyBusinessItem[];
}

export function NearbyBusinessesSection({
  currentBusiness,
  nearbyBusinesses,
}: NearbyBusinessesSectionProps) {
  if (!nearbyBusinesses || nearbyBusinesses.length === 0) {
    return null;
  }

  const label =
    currentBusiness.subcategory_name ||
    currentBusiness.category_name ||
    currentBusiness.business_type ||
    "Similar";

  const exploreSlug = slugify(
    currentBusiness.subcategory_slug ||
      currentBusiness.subcategory_name ||
      currentBusiness.category_slug ||
      currentBusiness.category_name ||
      ""
  );
  const citySlug = slugify(currentBusiness.city || "");
  const exploreMoreHref = exploreSlug
    ? `/businesses/${exploreSlug}${citySlug ? `-in-${citySlug}` : ""}`
    : citySlug
    ? `/businesses-in-${citySlug}`
    : "/explore?type=business";
  const areaLabel = [currentBusiness.locality, currentBusiness.city].filter(Boolean).join(", ");

  return (
    <section className="mt-10 pt-8 border-t border-slate-200/80 dark:border-slate-800/80 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-foreground">
              Other {label} Businesses{currentBusiness.city ? ` in ${currentBusiness.city}` : " Nearby"}
            </h2>
            {areaLabel && (
              <Badge variant="secondary" className="text-[11px] font-semibold gap-1">
                <MapPin className="size-3 text-primary" />
                {areaLabel}
              </Badge>
            )}
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Suggestions in {areaLabel || "your area"} listed in the same or matching categories and subcategories.
          </p>
        </div>

        <Button variant="outline" size="sm" asChild className="self-start sm:self-auto rounded-xl text-xs font-semibold gap-1.5">
          <Link href={exploreMoreHref}>
            <span>Explore More</span>
            <ArrowRight className="size-3.5" />
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {nearbyBusinesses.map((biz) => {
          const locationText = [biz.locality, biz.city, biz.state].filter(Boolean).join(", ");
          const coverImage = biz.banner_url || biz.logo_url;
          return (
            <Card
              key={`${biz.entity_type}-${biz.id}`}
              className="group overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-card hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <Link
                  href={biz.storefront_url}
                  className="relative block h-32 w-full bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 overflow-hidden cursor-pointer"
                >
                  {coverImage ? (
                    <Image
                      src={coverImage}
                      alt={biz.name}
                      fill
                      unoptimized
                      className="object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Building2 className="size-10 text-muted-foreground/40" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                  <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                    {biz.is_verified && (
                      <VerifiedBadge
                        verifiedAt={biz.verified_at}
                        label="Verified"
                        variant="solid"
                        icon="check"
                        className="bg-emerald-600/95 text-white border-0 text-[10px] font-semibold px-2 py-0.5"
                      />
                    )}
                    {biz.same_subcategory && (
                      <Badge className="bg-blue-600/95 text-white border-0 text-[10px] font-semibold px-2 py-0.5">
                        Same Subcategory
                      </Badge>
                    )}
                  </div>
                  {biz.distance_km !== null && (
                    <Badge className="absolute bottom-2.5 right-2.5 bg-black/70 text-white border-0 text-[10px] font-semibold gap-1">
                      <Navigation className="size-2.5" />
                      {biz.distance_km} km
                    </Badge>
                  )}
                </Link>

                <CardContent className="p-4 space-y-2">
                  <div className="flex items-start gap-2.5">
                    <Link
                      href={biz.storefront_url}
                      className="relative size-10 rounded-xl overflow-hidden border bg-muted shrink-0 flex items-center justify-center cursor-pointer"
                    >
                      {biz.logo_url ? (
                        <Image
                          src={biz.logo_url}
                          alt={biz.name}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      ) : (
                        <span className="text-sm font-bold text-primary">
                          {(biz.name || "B").charAt(0).toUpperCase()}
                        </span>
                      )}
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={biz.storefront_url}
                        className="block text-sm font-bold text-foreground line-clamp-1 hover:text-primary hover:underline transition-colors cursor-pointer"
                        title={biz.name}
                      >
                        {biz.name}
                      </Link>
                      <p className="text-[11px] text-muted-foreground line-clamp-1">
                        {[biz.category_name, biz.subcategory_name].filter(Boolean).join(" • ") || "Business"}
                      </p>
                    </div>
                  </div>

                  {locationText && (
                    <div className="text-[11px] text-muted-foreground flex items-center justify-between gap-2 pt-0.5">
                      <p className="flex items-start gap-1.5 line-clamp-1 min-w-0">
                        <MapPin className="size-3.5 shrink-0 text-rose-500 mt-0.5" />
                        <span className="truncate">{locationText}</span>
                      </p>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md shrink-0">
                        {(biz as { distance_km?: number | null }).distance_km != null
                          ? `${Number((biz as { distance_km?: number | null }).distance_km).toFixed(1)} km`
                          : "-- km"}
                      </span>
                    </div>
                  )}

                  {biz.rating && biz.review_count > 0 ? (
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      <Star className="size-3.5 fill-amber-400 text-amber-400" />
                      <span>{biz.rating.toFixed(1)}</span>
                      <span className="text-muted-foreground font-normal">
                        ({biz.review_count} {biz.review_count === 1 ? "review" : "reviews"})
                      </span>
                    </div>
                  ) : null}
                </CardContent>
              </div>

              <CardFooter className="p-4 pt-0">
                <Button asChild size="sm" className="w-full rounded-xl text-xs font-bold bg-[#0070f3] hover:bg-[#0060df] text-white">
                  <Link href={biz.storefront_url}>View Storefront</Link>
                </Button>
              </CardFooter>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
