import React from "react";
import Link from "next/link";
import { Building2, ChevronRight, Globe, Hash, MapPin, Search, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { LocationSeoResolution } from "@/lib/queries/location-seo";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";

interface Props {
  data: LocationSeoResolution;
}

export function LocationSeoLandingView({ data }: Props) {
  const { location, postalCode, isPostalPage, breadcrumbs, children, postalCodes, businesses, categories } = data;
  if (!location) return null;

  const heading = isPostalPage && postalCode
    ? `${postalCode.code_type === "pin" ? "PIN Code" : "ZIP Code"} ${postalCode.code} — ${postalCode.primary_city || postalCode.place_name || location.name}`
    : `${location.name}`;

  const subtitle = isPostalPage && postalCode
    ? postalCode.description || `Explore local businesses, services, and verified directories serving ${postalCode.code_type?.toUpperCase()} code ${postalCode.code} in ${[postalCode.place_name, postalCode.primary_city, postalCode.county_or_district, postalCode.state_name, postalCode.country_name].filter(Boolean).join(", ")}.`
    : location.description || `Discover trusted local businesses, services, professionals, courses, and listings across ${[location.name, location.city, location.state, location.country].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i).join(", ")}.`;

  const currentUrl = breadcrumbs[breadcrumbs.length - 1]?.url?.replace(/\/$/, "") || `/${location.slug}`;
  const exploreCityQuery = isPostalPage
    ? postalCode?.primary_city || postalCode?.code || ""
    : location.type === "country"
      ? ""
      : location.city || location.name;

  const itemListEntries = businesses.map((b: any) => ({
    name: b.name,
    url: buildBusinessSeoUrl(b),
  }));

  return (
    <div className="min-h-screen bg-background text-foreground pb-16">
      <PageStructuredData
        payload={{
          pageType: "location",
          url: currentUrl,
          title: `${heading} Businesses & Services | 143Panda`,
          description: subtitle,
          location: {
            name: location.name,
            type: isPostalPage ? "postal_code" : location.type,
            country: location.country,
            state: location.state,
            county: (location as any).county,
            city: isPostalPage ? postalCode?.primary_city || location.city : location.city,
            neighborhood: (location as any).neighborhood || (location as any).area,
            postalCode: isPostalPage ? postalCode?.code : (location as any).postal_code || (location as any).pincode,
            latitude: isPostalPage ? postalCode?.latitude ?? location.latitude : location.latitude,
            longitude: isPostalPage ? postalCode?.longitude ?? location.longitude : location.longitude,
          },
          items: itemListEntries,
          breadcrumbs: breadcrumbs.map((crumb) => ({
            name: crumb.name,
            url: crumb.url,
          })),
        }}
      />
      {/* Breadcrumb + Hero */}
      <section className="bg-gradient-to-b from-primary/10 via-background to-background border-b py-10 sm:py-14">
        <div className="container mx-auto px-4 max-w-6xl space-y-5">
          <nav className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Link href="/" className="hover:text-primary transition-colors">Home</Link>
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={crumb.url}>
                <ChevronRight className="size-3.5 opacity-50" />
                {idx === breadcrumbs.length - 1 ? (
                  <span className="text-foreground font-bold">{crumb.name}</span>
                ) : (
                  <Link href={crumb.url} className="hover:text-primary transition-colors">
                    {crumb.name}
                  </Link>
                )}
              </React.Fragment>
            ))}
          </nav>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-[11px] font-bold uppercase border-primary/30 text-primary">
                  <Globe className="size-3 mr-1" />
                  {isPostalPage ? (postalCode?.code_type === "pin" ? "India PIN Code" : "USPS ZIP Code") : location.type}
                </Badge>
                {location.country && (
                  <Badge variant="secondary" className="text-[11px] font-semibold">
                    {location.country}
                  </Badge>
                )}
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                {heading}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">{subtitle}</p>
            </div>

            <Button asChild className="rounded-xl font-bold text-xs shrink-0">
              <Link href={`/explore${exploreCityQuery ? `?city=${encodeURIComponent(exploreCityQuery)}` : ""}`}>
                <Search className="size-3.5 mr-1.5" />
                Explore Listings Here
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-6xl mt-8 space-y-10">
        {/* Sub-locations or Mapped Cities */}
        {children.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <MapPin className="size-4 text-primary" />
              {isPostalPage ? "Covered Geographical Locations" : `Explore Places in ${location.name}`}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {children.map((child) => (
                <Link
                  key={child.id}
                  href={isPostalPage ? (child.canonical_url || `/${location.slug}/${child.slug}/`) : `${currentUrl}/${child.slug}/`}
                  className="p-3.5 rounded-xl border bg-card hover:border-primary/50 hover:shadow-xs transition-all flex items-center justify-between gap-2 group"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-xs sm:text-sm text-foreground truncate group-hover:text-primary">
                      {child.name}
                    </div>
                    <div className="text-[10px] text-muted-foreground uppercase font-semibold mt-0.5">
                      {child.type}
                    </div>
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Linked Postal Codes (ZIP / PIN) */}
        {!isPostalPage && postalCodes.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Hash className="size-4 text-primary" />
              Postal Codes (ZIP / PIN) in {location.name}
            </h2>
            <div className="flex flex-wrap gap-2">
              {postalCodes.map((pc: any) => (
                <Link
                  key={pc.id}
                  href={`/${breadcrumbs[0]?.slug || "usa"}/postal-code/${pc.code}/`}
                  className="px-3 py-1.5 rounded-lg border bg-card hover:border-primary text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <span className="text-primary">{pc.code}</span>
                  {pc.place_name && (
                    <span className="text-muted-foreground font-normal truncate max-w-[140px]">
                      {pc.place_name}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Categories in this Location */}
        {categories.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold">Popular Categories in {heading}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {categories.map((cat: any) => (
                <Link
                  key={cat.id}
                  href={`/businesses/${cat.slug}${exploreCityQuery ? `-in-${encodeURIComponent(exploreCityQuery.toLowerCase().replace(/\s+/g, "-"))}` : ""}`}
                  className="p-3 rounded-xl border bg-card hover:border-primary/40 text-xs font-semibold text-center truncate hover:text-primary transition-colors"
                >
                  {cat.name}
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Businesses in this Location */}
        {businesses.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Building2 className="size-4 text-primary" />
              Featured Businesses in {heading}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {businesses.map((biz: any) => (
                <Card key={biz.id} className="rounded-xl border shadow-2xs hover:shadow-md transition-shadow">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={buildBusinessSeoUrl(biz)}
                        className="font-bold text-sm text-foreground hover:text-primary line-clamp-1"
                      >
                        {biz.name}
                      </Link>
                      <ShieldCheck className="size-4 text-emerald-500 shrink-0" />
                    </div>
                    {biz.category_name && (
                      <Badge variant="secondary" className="text-[10px]">
                        {biz.category_name}
                      </Badge>
                    )}
                    <div className="text-xs text-muted-foreground line-clamp-1">
                      {[biz.city, biz.state].filter(Boolean).join(", ") || biz.address}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
