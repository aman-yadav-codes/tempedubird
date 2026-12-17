import React from "react";
import Link from "next/link";
import { Store, MapPin, Phone, CheckCircle2, Tag, ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MasterSellersDirectory } from "@/components/public/master-sellers-directory";
import type { UniversalMasterResolution } from "@/lib/queries/universal-master";

interface Props {
  resolution: UniversalMasterResolution;
  baseRoute: string;
  verticalLabel: string;
}

export function UniversalMasterVerticalView({ resolution, baseRoute, verticalLabel }: Props) {
  const { isMasterListing, master, seller, storeListing, sellers } = resolution;
  const cleanBase = baseRoute.startsWith("/") ? baseRoute : `/${baseRoute}`;
  const title = storeListing?.overrides?.title || master.title;
  const description = storeListing?.overrides?.description || master.description;
  const price = storeListing?.price ?? master.specifications?.suggested_price ?? null;

  return (
    <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Link href={cleanBase} className="inline-flex items-center gap-1 hover:text-primary">
          <ArrowLeft className="size-3.5" /> {verticalLabel}
        </Link>
        <span>/</span>
        {!isMasterListing && (
          <>
            <Link href={`${cleanBase}/${master.slug}`} className="hover:text-primary">
              {master.title}
            </Link>
            <span>/</span>
            <span className="font-mono font-semibold text-foreground">#{storeListing?.inheritance_code}</span>
          </>
        )}
        {isMasterListing && <span className="font-semibold text-foreground">{master.title}</span>}
      </div>

      <Card className="rounded-2xl border shadow-xs bg-card">
        <CardContent className="p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="uppercase text-xs font-bold">
              {master.listing_type}
            </Badge>
            {master.category_name && (
              <Badge variant="secondary" className="text-xs font-medium inline-flex items-center gap-1">
                <Tag className="size-3" /> {master.category_name}
              </Badge>
            )}
            <Badge variant="outline" className="text-xs font-mono">
              Master ID: {master.master_id}
            </Badge>
            {!isMasterListing && storeListing?.inheritance_code && (
              <Badge className="text-xs font-mono bg-indigo-600 text-white">
                #{storeListing.inheritance_code}
              </Badge>
            )}
          </div>

          <h1 className="text-2xl font-bold text-foreground">{title}</h1>

          {description && <p className="text-sm text-muted-foreground leading-relaxed">{description}</p>}

          {price != null && Number(price) > 0 && (
            <div className="text-2xl font-bold text-indigo-600">
              ₹{Number(price).toLocaleString("en-IN")}
            </div>
          )}

          {isMasterListing ? (
            <div className="p-3 rounded-xl bg-slate-50 border text-xs text-slate-700 flex items-center justify-between">
              <span>Master Catalog Listing (Not assigned to any single seller)</span>
              <span className="font-semibold text-emerald-700">{sellers.length} Active Sellers Below</span>
            </div>
          ) : seller ? (
            <div className="p-4 rounded-xl bg-muted/30 border flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                  Offered &amp; Listed by
                </div>
                <div className="flex items-center gap-2">
                  <Store className="size-4 text-indigo-600" />
                  <Link href={`/business/${seller.slug || seller.id}`} className="font-bold text-base text-foreground hover:underline">
                    {seller.name}
                  </Link>
                  {seller.is_verified && <CheckCircle2 className="size-4 text-emerald-600" />}
                </div>
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <MapPin className="size-3.5 text-indigo-500" />
                  {[seller.locality, seller.city, seller.state].filter(Boolean).join(", ")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {seller.phone && (
                  <a
                    href={`tel:${seller.phone}`}
                    className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Phone className="size-3.5" /> Call Seller
                  </a>
                )}
                <Link
                  href={`/business/${seller.slug || seller.id}`}
                  className="px-4 py-2 rounded-lg border bg-background text-xs font-semibold hover:bg-muted"
                >
                  Visit Storefront
                </Link>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {isMasterListing && (
        <MasterSellersDirectory
          sellers={sellers}
          baseRoute={cleanBase}
          fallbackPrice={price != null ? Number(price) : null}
          title={`All Sellers for ${master.title}`}
          emptyText={`No active sellers currently offer this ${verticalLabel.toLowerCase()} listing.`}
        />
      )}
    </main>
  );
}
