import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCountryConfig, formatCountryCurrency } from "@/lib/config/country-config";
import { normalizeBusinessBranches, pickBranchForContext } from "@/lib/utils/business-branches";
import { db } from "@/lib/db/db";
import { buildDiscoverySeoUrl, inferListingTypeFromCategorySlug, parseCategoryVerticalSlug, parseVerticalLocationSlug } from "@/lib/utils/seo-slug";
import { Search, MapPin, Building2, Briefcase, Star, Phone, MessageSquare, ExternalLink, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PortalBannerAd } from "@/components/public/portal-banner-ad";
import { SeoDiscoveryLinks } from "@/components/public/seo-discovery-links";
import { resolveLocationSeoPath } from "@/lib/queries/location-seo";
import { LocationSeoLandingView } from "@/components/public/location-seo-landing-view";
import CustomerExplorePage from "@/app/(public)/explore/page";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { buildBusinessSeoUrl, buildProfessionalSeoUrl, resolveBusinessBaseSlug } from "@/lib/utils/seo-slug";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params }: Props) {
  const { category } = await params;
  const upper = category.toUpperCase();
  if (upper === "IN" || upper === "US") {
    const config = getCountryConfig(upper);
    return {
      title: config.seoMetadata.title,
      description: config.seoMetadata.description,
      keywords: config.seoMetadata.keywords,
    };
  }

  const locData = await resolveLocationSeoPath([category]);
  if (locData.found) {
    if (!locData.seoEnabled || !locData.location) {
      return { title: "Not Found", robots: { index: false, follow: false } };
    }
    return {
      title: locData.location.seo_title || `${locData.location.name} Businesses & Services | 143Panda`,
      description:
        locData.location.seo_description ||
        `Discover verified businesses, services, and directories in ${locData.location.name} on 143Panda.`,
      keywords: locData.location.seo_keywords || undefined,
      alternates: locData.location.canonical_url
        ? { canonical: locData.location.canonical_url }
        : undefined,
    };
  }

  const vertLocMeta = parseVerticalLocationSlug(category);
  if (vertLocMeta) {
    return {
      title: `${vertLocMeta.label} in ${vertLocMeta.city} | 143Panda`,
      description: `Discover verified ${vertLocMeta.label.toLowerCase()} in ${vertLocMeta.city}. Compare ratings, pricing, reviews, and book or enquire online.`,
      alternates: { canonical: `${vertLocMeta.prefix}-in-${vertLocMeta.locationSlug}` },
    };
  }

  const rawCatLower = category.toLowerCase().trim();
  const beforeInMeta = rawCatLower.includes("-in-") ? rawCatLower.split("-in-")[0] : rawCatLower;
  const exactCatRes = await db.query(
    `SELECT id, name, slug, category_type FROM categories WHERE LOWER(slug) = $1 LIMIT 1`,
    [beforeInMeta]
  );

  if (exactCatRes.rows.length > 0) {
    const cat = exactCatRes.rows[0];
    return {
      title: `${cat.name} Listings & Services | 143Panda`,
      description: `Explore top-rated businesses, professionals, products, and services in ${cat.name}. Verified local providers with authentic reviews.`,
    };
  }

  const catVertMeta = parseCategoryVerticalSlug(category);
  if (catVertMeta) {
    const catTitle = catVertMeta.categoryName || catVertMeta.categorySlug.replace(/-/g, " ");
    const locTitle = catVertMeta.city ? ` in ${catVertMeta.city}` : "";
    const canonical = buildDiscoverySeoUrl({
      type: catVertMeta.vertical,
      category: catVertMeta.categorySlug,
      location: catVertMeta.locationSlug,
    });
    return {
      title: `${catTitle} ${catVertMeta.label}${locTitle} | 143Panda`,
      description: `Discover verified ${catTitle.toLowerCase()} ${catVertMeta.label.toLowerCase()}${locTitle}. Compare ratings, pricing, reviews, and book or enquire online.`,
      alternates: canonical ? { canonical } : undefined,
    };
  }

  const catRes = await db.query(
    `SELECT id, name, slug FROM categories WHERE slug = $1 OR name ILIKE $2 LIMIT 1`,
    [rawCatLower, `%${category.replace(/-/g, " ")}%`]
  );

  if (catRes.rows.length > 0) {
    const cat = catRes.rows[0];
    return {
      title: `${cat.name} Listings & Services | EduBird Marketplace`,
      description: `Explore top-rated businesses, professionals, products, and services in ${cat.name}. Verified local providers with authentic reviews.`,
    };
  }

  return {
    title: "Marketplace Directory | EduBird",
    description: "Explore top verified local businesses, products, and services.",
  };
}

export default async function CategoryOrCountryPage({ params, searchParams }: Props) {
  const { category } = await params;
  const upper = category.toUpperCase();

  if (upper !== "IN" && upper !== "US") {
    const rawCat = (category || "").toLowerCase().trim();
    const locData = await resolveLocationSeoPath([rawCat]);
    if (locData.found) {
      if (!locData.seoEnabled) {
        notFound();
      }
      return <LocationSeoLandingView data={locData} />;
    }

    const sp = await searchParams;
    const loc =
      sp?.city && typeof sp.city === "string"
        ? sp.city
        : sp?.location && typeof sp.location === "string"
        ? sp.location
        : null;

    const vertLoc = parseVerticalLocationSlug(rawCat);
    if (vertLoc) {
      const canonicalPath = `${vertLoc.prefix}-in-${vertLoc.locationSlug}`;
      if (`/${rawCat}` !== canonicalPath) {
        redirect(canonicalPath);
      }
      const queryStr = sp?.q && typeof sp.q === "string" ? sp.q : "";
      return (
        <>
          <PageStructuredData
            payload={{
              pageType: "category",
              url: canonicalPath,
              title: `${vertLoc.label} in ${vertLoc.city} | 143Panda`,
              description: `Browse verified ${vertLoc.label.toLowerCase()} in ${vertLoc.city} on 143Panda.`,
              location: { name: vertLoc.city, type: "city", city: vertLoc.city },
              breadcrumbs: [
                { name: vertLoc.label, url: vertLoc.prefix },
                { name: `${vertLoc.label} in ${vertLoc.city}`, url: canonicalPath },
              ],
            }}
          />
          <CustomerExplorePage
            key={`cat-vert-loc-${vertLoc.vertical}-${vertLoc.locationSlug}`}
            initialType={vertLoc.vertical}
            initialCity={vertLoc.city}
            initialQuery={queryStr}
          />
        </>
      );
    }

    const beforeInRaw = rawCat.includes("-in-") ? rawCat.split("-in-")[0] : rawCat;
    const exactDbCatRes = await db.query(
      `SELECT id, name, slug, category_type FROM categories
       WHERE LOWER(slug) = $1
       ORDER BY (CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END), (CASE WHEN category_type = 'academic' THEN 1 ELSE 0 END)
       LIMIT 1`,
      [beforeInRaw]
    );

    if (exactDbCatRes.rows.length > 0) {
      const cat = exactDbCatRes.rows[0];
      const targetType =
        sp?.type && typeof sp.type === "string"
          ? sp.type
          : cat.category_type || "business";
      const cityFromSlug = rawCat.includes("-in-") ? rawCat.split("-in-").pop() || "" : "";
      const dest = buildDiscoverySeoUrl({
        type: targetType,
        category: cat.slug || cat.name,
        location: loc || cityFromSlug,
      });
      if (dest && dest.toLowerCase() !== `/${rawCat}`) {
        redirect(dest);
      }
      const queryStr = sp?.q && typeof sp.q === "string" ? sp.q : "";
      return (
        <CustomerExplorePage
          key={`cat-exact-${targetType}-${cat.slug}-${loc || cityFromSlug}`}
          initialType={targetType}
          initialCategory={cat.slug}
          initialCategoryName={cat.name}
          initialCity={loc || cityFromSlug}
          initialQuery={queryStr}
        />
      );
    }

    const catVert = parseCategoryVerticalSlug(rawCat);
    if (catVert) {
      const canonicalPath = buildDiscoverySeoUrl({
        type: catVert.vertical,
        category: catVert.categorySlug,
        location: loc || catVert.locationSlug,
      });
      const queryStr = sp?.q && typeof sp.q === "string" ? sp.q : "";
      const qSuffix = queryStr ? `?q=${encodeURIComponent(queryStr)}` : "";
      if (canonicalPath && canonicalPath.toLowerCase() !== `/${rawCat}`) {
        redirect(`${canonicalPath}${qSuffix}`);
      }
      const pageTitle = `${catVert.categoryName || catVert.categorySlug.replace(/-/g, " ")} ${catVert.label}${catVert.city ? ` in ${catVert.city}` : ""}`;
      return (
        <>
          <PageStructuredData
            payload={{
              pageType: "category",
              url: canonicalPath,
              title: `${pageTitle} | 143Panda`,
              description: `Browse verified ${pageTitle.toLowerCase()} on 143Panda.`,
              location: catVert.city ? { name: catVert.city, type: "city", city: catVert.city } : null,
              breadcrumbs: [
                { name: catVert.label, url: catVert.prefix },
                { name: pageTitle, url: canonicalPath },
              ],
            }}
          />
          <CustomerExplorePage
            key={`cat-vert-${catVert.vertical}-${catVert.categorySlug}-${catVert.locationSlug || ""}`}
            initialType={catVert.vertical}
            initialCategory={catVert.categorySlug}
            initialCategoryName={catVert.categoryName}
            initialCity={catVert.city || loc || ""}
            initialQuery={queryStr}
          />
        </>
      );
    }

    const inferredVertical = inferListingTypeFromCategorySlug(rawCat);
    if (inferredVertical) {
      const topLevelAliases = new Set([
        "property", "properties", "all-properties",
        "vehicle", "vehicles", "all-vehicles",
        "event", "all-events",
        "financial", "finance", "all-financial-services",
        "dish", "dishes", "all-dishes",
        "room", "rooms", "all-rooms",
        "places", "place", "all-places-to-visit",
      ]);
      const catSlug = topLevelAliases.has(rawCat) ? "" : rawCat;
      const dest = buildDiscoverySeoUrl({
        type: inferredVertical,
        category: catSlug,
        location: loc,
      });
      if (dest !== `/${rawCat}` && !loc) {
        redirect(dest);
      }
      if (loc && dest !== `/${rawCat}`) {
        redirect(dest);
      }
      const queryStr = sp?.q && typeof sp.q === "string" ? sp.q : "";
      return (
        <CustomerExplorePage
          key={`cat-root-${inferredVertical}-${catSlug}-${loc || ""}`}
          initialType={inferredVertical}
          initialCategory={catSlug}
          initialCity={loc || ""}
          initialQuery={queryStr}
        />
      );
    }

  const catRes = await db.query(
      `SELECT id, name, slug, category_type FROM categories
       WHERE slug = $1
          OR slug = ('property-' || $1)
          OR slug = ('vehicle-' || $1)
          OR slug = ('event-' || $1)
          OR slug = ('finance-' || $1)
          OR slug = ('dish-' || $1)
          OR slug = ('room-' || $1)
          OR name ILIKE $2
       ORDER BY (CASE WHEN slug = $1 THEN 0 WHEN slug LIKE ('%-' || $1) THEN 1 ELSE 2 END),
                (CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END),
                (CASE WHEN category_type = 'academic' THEN 1 ELSE 0 END)
       LIMIT 1`,
      [rawCat, `%${rawCat.replace(/-/g, " ")}%`]
    );

    if (catRes.rows.length > 0) {
      const cat = catRes.rows[0];
      const targetType =
        sp?.type && typeof sp.type === "string"
          ? sp.type
          : cat.category_type || "business";
      const dest = buildDiscoverySeoUrl({
        type: targetType,
        category: cat.slug || cat.name,
        location: loc,
      });
      redirect(dest);
    }

    // Default fallback to businesses/{slug}
    redirect(
      buildDiscoverySeoUrl({
        type: sp?.type && typeof sp.type === "string" ? sp.type : "business",
        category: rawCat,
        location: loc,
      })
    );
  }

  const country = upper;
  const config = getCountryConfig(country);

  const catRes = await db.query(
    `SELECT id, name, slug, icon, type FROM categories WHERE parent_id IS NULL AND is_active = true ORDER BY name ASC LIMIT 12`
  );

  // Fetch featured / top verified listings in this country (including multi-branch businesses)
  const businessRes = await db.query(
    `SELECT 
       bp.id, bp.name, bp.slug, bp.business_type, bp.city, bp.state, bp.address, bp.country_code, bp.branches, bp.phone, bp.whatsapp, bp.logo_url,
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object(
           'id', pb.id, 'name', pb.branch_name, 'city', pb.city, 'state', pb.state,
           'country_code', pb.country_code, 'address', pb.address, 'is_main', pb.is_headquarters
         ))
         FROM platform_branches pb
         WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
           AND COALESCE(pb.status, 'active') = 'active'
       ), '[]'::jsonb) AS platform_branches_list,
       c.name AS category_name,
       (SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 5.0) FROM platform_reviews WHERE business_id = bp.id) AS avg_rating,
       (SELECT COUNT(*)::INT FROM platform_reviews WHERE business_id = bp.id) AS reviews_count
     FROM business_profiles bp
     LEFT JOIN categories c ON c.id = bp.category_id
     WHERE bp.is_active = true
       AND (
         bp.country_code = $1
         OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bp.branches) = 'array' THEN bp.branches ELSE '[]'::jsonb END) br
           WHERE UPPER(COALESCE(br->>'country_code', '')) = $1
         )
         OR EXISTS (
           SELECT 1 FROM platform_branches pb
           WHERE (pb.business_id = bp.id OR (bp.institution_profile_id IS NOT NULL AND pb.institution_id = bp.institution_profile_id))
             AND COALESCE(pb.status, 'active') = 'active'
             AND UPPER(COALESCE(pb.country_code, '')) = $1
         )
       )
     ORDER BY bp.is_featured DESC, bp.id DESC LIMIT 6`,
    [upper]
  );

  const profRes = await db.query(
    `SELECT 
       pp.id, pp.name, pp.slug, pp.professional_title, pp.profession_type, pp.city, pp.state, pp.phone, pp.whatsapp, pp.avatar_url,
       c.name AS category_name,
       (SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 5.0) FROM platform_reviews WHERE professional_id = pp.id) AS avg_rating,
       (SELECT COUNT(*)::INT FROM platform_reviews WHERE professional_id = pp.id) AS reviews_count
     FROM professional_profiles pp
     LEFT JOIN categories c ON c.id = pp.category_id
     WHERE pp.country_code = $1 AND pp.is_active = true
     ORDER BY pp.is_featured DESC, pp.id DESC LIMIT 6`,
    [upper]
  );

  return (
    <div className="min-h-screen bg-background text-foreground space-y-12">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-primary/10 via-background to-background py-16 sm:py-24 border-b">
        <div className="container mx-auto px-4 max-w-5xl text-center space-y-6">
          <Badge variant="outline" className="text-xs px-3 py-1 font-semibold border-primary/30 text-primary">
            {config.countryName} Edition • {config.currencyCode} ({config.currencySymbol})
          </Badge>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-foreground">
            {config.seoMetadata.title}
          </h1>

          <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto">
            {config.seoMetadata.description}
          </p>

          {/* Search box linking to explore */}
          <div className="max-w-2xl mx-auto pt-4">
            <form action={`/explore`} method="GET" className="flex flex-col sm:flex-row gap-2">
              <input type="hidden" name="country" value={upper} />
              <div className="relative flex-1">
                <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
                <input
                  name="q"
                  placeholder={`Search businesses, professionals, services in ${config.countryName}...`}
                  className="w-full h-11 pl-10 pr-4 text-sm rounded-lg border bg-background shadow-xs focus:outline-primary"
                />
              </div>
              <div className="relative sm:w-48">
                <MapPin className="absolute left-3 top-3 size-4 text-muted-foreground" />
                <input
                  name="city"
                  placeholder={`City / ${config.postalCodeLabel}...`}
                  className="w-full h-11 pl-10 pr-4 text-sm rounded-lg border bg-background shadow-xs focus:outline-primary"
                />
              </div>
              <Button type="submit" className="h-11 px-6 font-semibold">
                Explore
              </Button>
            </form>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-6xl">
        <PortalBannerAd section="general" placement="top" pageKind="listing" hideFallback />
      </div>

      {/* Popular Categories */}
      <section className="container mx-auto px-4 max-w-6xl space-y-6">
        <div className="flex justify-between items-center border-b pb-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Browse by Category</h2>
            <p className="text-xs text-muted-foreground">Discover verified listings by industry</p>
          </div>
          <Link href={`/${country}/restaurants`} className="text-xs font-semibold text-primary hover:underline">
            View All Categories →
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {catRes.rows.map((cat: any) => (
            <Link
              key={cat.id}
              href={`/${country}/${cat.slug}`}
              className="p-3.5 rounded-xl border bg-card hover:bg-muted/30 hover:border-primary/40 transition-all flex flex-col items-center text-center gap-2 group"
            >
              <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold group-hover:scale-105 transition-transform">
                {cat.type === "business" ? <Building2 className="size-5" /> : <Briefcase className="size-5" />}
              </div>
              <span className="text-xs font-semibold text-foreground line-clamp-1">{cat.name}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Businesses in Country */}
      <section className="container mx-auto px-4 max-w-6xl space-y-6">
        <div className="flex justify-between items-center border-b pb-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Top Businesses in {config.countryName}</h2>
            <p className="text-xs text-muted-foreground">Local retailers, stores, clinics, and firms</p>
          </div>
          <Link href={`/businesses?country=${upper}`} className="text-xs font-semibold text-primary hover:underline">
            View All Businesses →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {businessRes.rows.map((b: any) => {
            const allBranches = normalizeBusinessBranches(b, b.platform_branches_list);
            const matchedBranch = pickBranchForContext(allBranches, { countryCode: upper });
            const displayCity = matchedBranch?.city || b.city;
            const displayState = matchedBranch?.state || b.state;
            const citySlug = (displayCity || "local").toLowerCase().replace(/[^a-z0-9]+/g, "-");
            const businessSlug = resolveBusinessBaseSlug({ id: b.id, name: b.name, slug: b.slug, city: displayCity, state: displayState });

            return (
              <div key={b.id} className="rounded-xl border bg-card p-4 space-y-3 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={b.logo_url || "https://images.unsplash.com/photo-1556742049-0a67c5574f73?w=100"}
                      alt={b.name}
                      className="size-12 rounded-lg object-cover border"
                    />
                    <div>
                      <Link
                        href={buildBusinessSeoUrl({
                          id: b.id,
                          name: b.name,
                          slug: b.slug,
                          category_name: b.category_name || b.business_type,
                          locality: matchedBranch?.locality || b.locality,
                          city: displayCity,
                          state: displayState,
                        })}
                        className="font-bold text-sm text-foreground hover:text-primary transition-colors"
                      >
                        {b.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">{b.category_name || b.business_type}</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px] gap-1">
                    <Star className="size-3 fill-amber-400 text-amber-400" /> {b.avg_rating}
                  </Badge>
                </div>

                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="size-3.5 text-primary" />
                  <span>{displayCity || "City"}, {displayState || config.countryName}</span>
                </div>

                <div className="flex items-center justify-between border-t pt-2.5 text-xs">
                  {b.whatsapp ? (
                    <a
                      href={`https://wa.me/${b.whatsapp.replace(/[^0-9]/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-600 hover:underline flex items-center gap-1"
                    >
                      <MessageSquare className="size-3" /> WhatsApp
                    </a>
                  ) : (
                    <span className="text-muted-foreground">Local Listing</span>
                  )}
                  <Link
                    href={buildBusinessSeoUrl({
                      id: b.id,
                      name: b.name,
                      slug: b.slug,
                      category_name: b.category_name || b.business_type,
                      locality: matchedBranch?.locality || b.locality,
                      city: displayCity,
                      state: displayState,
                    })}
                  >
                    <Button size="sm" variant="ghost" className="h-7 text-xs font-semibold">
                      Details →
                    </Button>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Featured Professionals in Country */}
      <section className="container mx-auto px-4 max-w-6xl space-y-6">
        <div className="flex justify-between items-center border-b pb-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Certified Professionals in {config.countryName}</h2>
            <p className="text-xs text-muted-foreground">Lawyers, accountants, engineers, tutors, and consultants</p>
          </div>
          <Link href={`/professionals?country=${upper}`} className="text-xs font-semibold text-primary hover:underline">
            View All Professionals →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {profRes.rows.map((p: any) => {
            const citySlug = (p.city || "local").toLowerCase().replace(/[^a-z0-9]+/g, "-");
            const proSlug = p.slug || p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

            return (
              <div key={p.id} className="rounded-xl border bg-card p-4 space-y-3 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={p.avatar_url || "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100"}
                      alt={p.name}
                      className="size-12 rounded-full object-cover border"
                    />
                    <div>
                      <Link
                        href={buildProfessionalSeoUrl({
                          id: p.id,
                          name: p.name,
                          slug: p.slug,
                          profession_type: p.profession_type,
                          category_name: p.category_name,
                          city: p.city,
                          state: p.state,
                        })}
                        className="font-bold text-sm text-foreground hover:text-primary transition-colors"
                      >
                        {p.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">{p.professional_title || p.category_name}</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px] gap-1">
                    <Star className="size-3 fill-amber-400 text-amber-400" /> {p.avg_rating}
                  </Badge>
                </div>

                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="size-3.5 text-purple-600" />
                  <span>{p.city || "City"}, {p.state || config.countryName}</span>
                </div>

                <div className="flex items-center justify-between border-t pt-2.5 text-xs">
                  {p.phone ? (
                    <a href={`tel:${p.phone}`} className="text-primary hover:underline flex items-center gap-1">
                      <Phone className="size-3" /> Call {p.phone}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">Verified Pro</span>
                  )}
                  <Link
                    href={buildProfessionalSeoUrl({
                      id: p.id,
                      name: p.name,
                      slug: p.slug,
                      profession_type: p.profession_type,
                      category_name: p.category_name,
                      city: p.city,
                      state: p.state,
                    })}
                  >
                    <Button size="sm" variant="ghost" className="h-7 text-xs font-semibold">
                      Consult →
                    </Button>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-6xl">
        <PortalBannerAd section="general" placement="middle" pageKind="listing" spotIndex={1} hideFallback />
      </div>

      <SeoDiscoveryLinks activeType="business" countryCode={upper} />
      <PageStructuredData
        payload={{
          pageType: "location",
          url: `/${country}`,
          title: config.seoMetadata.title,
          description: config.seoMetadata.description,
          location: {
            name: config.countryName,
            type: "country",
            country: upper,
          },
          items: businessRes.rows.map((b: any) => ({
            name: b.name,
            url: buildBusinessSeoUrl(b),
          })),
          breadcrumbs: [{ name: config.countryName, url: `/${country}` }],
        }}
      />
    </div>
  );
}

