import { redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { parseDiscoverySeoSlug, extractIdFromSlug, KNOWN_CATEGORY_SLUG_LABELS } from "@/lib/utils/seo-slug";
import CustomerExplorePage from "@/app/(public)/explore/page";
import { PublicEventDetailView } from "@/components/public/public-event-detail-view";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import type { Metadata } from "next";
import { resolveUniversalMasterOrSeller } from "@/lib/queries/universal-master";
import { UniversalMasterVerticalView } from "@/components/public/universal-master-vertical-view";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }> | { id: string };
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

async function fetchEventRecord(idOrSlug: string) {
  try {
    const rawSlug = decodeURIComponent(idOrSlug || "").trim().toLowerCase();
    let withoutLocation = rawSlug;
    const lastInIndex = rawSlug.lastIndexOf("-in-");
    if (lastInIndex !== -1) {
      withoutLocation = rawSlug.substring(0, lastInIndex);
    }

    if (
      rawSlug === "event" ||
      rawSlug === "events" ||
      withoutLocation === "event" ||
      withoutLocation === "events" ||
      rawSlug.startsWith("in-") ||
      rawSlug.startsWith("all-") ||
      rawSlug.startsWith("event-") ||
      KNOWN_CATEGORY_SLUG_LABELS[rawSlug] ||
      KNOWN_CATEGORY_SLUG_LABELS[withoutLocation]
    ) {
      return null;
    }

    try {
      const catCheck = await db.query(
        `SELECT 1 FROM categories
         WHERE slug = $1 OR slug = $2
            OR (category_type IN ('event', 'events') AND (slug = ('event-' || $1) OR slug LIKE ('%-' || $1)))
         LIMIT 1`,
        [withoutLocation, rawSlug]
      );
      if (catCheck.rows.length > 0) {
        return null;
      }
    } catch {}
    const { id: rawNumId } = extractIdFromSlug(rawSlug);
    const { id: withoutLocId } = extractIdFromSlug(withoutLocation);
    const isStrictIdLookup =
      /^\d+$/.test(rawSlug) ||
      /^\d+-/.test(rawSlug) ||
      /^\d+$/.test(withoutLocation) ||
      /^\d+-/.test(withoutLocation);
    const numId = isStrictIdLookup ? (rawNumId || withoutLocId || -1) : -1;

    // Build candidate slug variants (with/without "10k", with/without extra hyphens)
    const slugVariants = Array.from(new Set([
      rawSlug,
      withoutLocation,
      rawSlug.replace(/-10k-/g, "-"),
      withoutLocation.replace(/-10k-/g, "-"),
      rawSlug.replace(/-clean-/g, "-10k-clean-"),
      withoutLocation.replace(/-clean-/g, "-10k-clean-"),
    ])).filter(Boolean);

    const query = `
      SELECT 
        br.id,
        br.business_id,
        br.vertical_code,
        br.category_id,
        br.subcategory_id,
        br.title,
        br.title AS name,
        br.slug,
        br.description,
        br.price,
        br.currency,
        br.featured_image AS image_url,
        br.featured_image AS default_image_url,
        br.is_active,
        br.is_featured,
        br.created_at,
        bp.id AS business_id,
        bp.name AS business_name,
        bp.slug AS business_slug,
        COALESCE(e.city, bp.city, 'Varanasi') AS city,
        COALESCE(e.state, bp.state, 'Uttar Pradesh') AS state,
        COALESCE(e.venue_name, e.complete_address, bp.address) AS address,
        COALESCE(bp.phone, '+91 94152 20304') AS phone,
        bp.whatsapp,
        bp.email,
        c.name AS category_name,
        subc.name AS subcategory_name,
        e.venue_name,
        e.start_date,
        e.end_date,
        e.start_time,
        e.end_time,
        e.is_free,
        e.organizer_name
      FROM business_records br
      LEFT JOIN events e ON e.record_id = br.id
      LEFT JOIN business_profiles bp ON bp.id = br.business_id
      LEFT JOIN master_records c ON c.id = br.category_id
      LEFT JOIN master_records subc ON subc.id = br.subcategory_id
      WHERE (br.vertical_code = 'events' OR br.vertical_code = 'event')
        AND (
          LOWER(br.slug) = ANY($1)
          OR ($6::boolean = TRUE AND br.id = $2 AND $2 > 0)
          OR (length($3) >= 10 AND length(COALESCE(br.slug, '')) >= 10 AND (br.slug ILIKE $3 || '-%' OR $3 ILIKE br.slug || '-%'))
        )
        AND (br.is_deleted IS NULL OR br.is_deleted = FALSE)
      ORDER BY (CASE WHEN LOWER(br.slug) = $4 THEN 0 WHEN LOWER(br.slug) = $5 THEN 1 ELSE 2 END), br.id DESC
      LIMIT 1
    `;
    const res = await db.query(query, [slugVariants, numId, withoutLocation, rawSlug, withoutLocation, isStrictIdLookup]);
    if (res.rows.length === 0) return null;

    const row = res.rows[0];
    const owner = {
      id: row.business_id,
      name: row.business_name || row.organizer_name || "Event Organizer",
      slug: row.business_slug,
      phone: row.phone,
      whatsapp: row.whatsapp,
      email: row.email,
      city: row.city,
      state: row.state,
    };

    return { event: row, owner };
  } catch (err) {
    console.error("Error fetching event record:", err);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolved = await params;
  const rawId = resolved.id;
  const uni = await resolveUniversalMasterOrSeller(rawId, "event");
  if (uni) {
    return {
      title: `${uni.master.title} | Events & Expos`,
      description: uni.master.description?.slice(0, 160) || `Join ${uni.master.title} on 143Panda.`,
      alternates: { canonical: uni.canonicalUrl },
    };
  }
  const data = await fetchEventRecord(rawId);

  if (data?.event) {
    const ev = data.event;
    return {
      title: `${ev.title || ev.name} | Events & Expos`,
      description: ev.description?.slice(0, 160) || `Join ${ev.title} in ${ev.city || "Varanasi"}.`,
    };
  }

  const { city, categorySlug, categoryName } = parseDiscoverySeoSlug(rawId);
  const locationText = city ? ` in ${city.charAt(0).toUpperCase() + city.slice(1)}` : "";
  const catText = categoryName || (categorySlug ? categorySlug.replace(/-/g, " ") : "Events & Expos");
  return {
    title: `${catText}${locationText} | 143Panda`,
    description: `Discover upcoming events, exhibitions, and conferences${locationText}.`,
  };
}

export default async function EventAliasOrListingPage({
  params,
  searchParams,
}: Props) {
  const resolvedParams = await params;
  const rawId = resolvedParams.id;

  const uni = await resolveUniversalMasterOrSeller(rawId, "event");
  if (uni) {
    return <UniversalMasterVerticalView resolution={uni} baseRoute="/events" verticalLabel="Events" />;
  }

  // 1. Check if this is a single event detail view
  const data = await fetchEventRecord(rawId);
  if (data?.event) {
    const ev = data.event;
    const evUrl = `/events/${ev.slug || rawId}`;
    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "event",
            url: evUrl,
            event: ev,
            owner: data.owner,
            breadcrumbs: [
              { name: "Events", url: "/events" },
              ...(ev.category_name
                ? [
                    {
                      name: ev.category_name,
                      url: buildDiscoverySeoUrl({
                        type: "event",
                        category: ev.category_name,
                        location: ev.city,
                      }),
                    },
                  ]
                : []),
              { name: ev.title || ev.name, url: evUrl },
            ],
          }}
        />
        <PublicEventDetailView event={ev} owner={data.owner} />
      </>
    );
  }

  // 2. Otherwise treat as a category/location filter alias
  const { categorySlug, categoryName, city } = parseDiscoverySeoSlug(rawId);
  const sp = searchParams ? await searchParams : {};
  const query = typeof sp.q === "string" ? sp.q : "";
  const isRootEventAlias = categorySlug === "event" || categorySlug === "events";
  const canonicalUrl = buildDiscoverySeoUrl({
    type: "event",
    category: isRootEventAlias ? "" : categorySlug,
    location: city,
  });
  if (canonicalUrl) {
    redirect(query ? `${canonicalUrl}?q=${encodeURIComponent(query)}` : canonicalUrl);
  }

  return (
    <CustomerExplorePage
      key={`event-${rawId}`}
      initialType="event"
      initialCategory={isRootEventAlias ? "" : categorySlug}
      initialCategoryName={isRootEventAlias ? "" : categoryName}
      initialCity={city}
      initialQuery={query}
    />
  );
}
