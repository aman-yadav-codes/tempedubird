import { redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { parseDiscoverySeoSlug, extractIdFromSlug, KNOWN_CATEGORY_SLUG_LABELS, buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import CustomerExplorePage from "@/app/(public)/explore/page";
import { PublicRoomDetailView } from "@/components/public/public-room-detail-view";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { slugify } from "@/lib/utils/seo-slug";
import type { Metadata } from "next";
import { resolveUniversalMasterOrSeller } from "@/lib/queries/universal-master";
import { UniversalMasterVerticalView } from "@/components/public/universal-master-vertical-view";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }> | { id: string };
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

async function fetchRoomRecord(idOrSlug: string) {
  try {
    const rawSlug = decodeURIComponent(idOrSlug || "").trim().toLowerCase();
    let withoutLocation = rawSlug;
    const lastInIndex = rawSlug.lastIndexOf("-in-");
    if (lastInIndex !== -1) {
      withoutLocation = rawSlug.substring(0, lastInIndex);
    }

    if (
      rawSlug === "room" ||
      rawSlug === "rooms" ||
      rawSlug.startsWith("in-") ||
      rawSlug.startsWith("all-") ||
      rawSlug.startsWith("room-") ||
      rawSlug.startsWith("rooms-") ||
      KNOWN_CATEGORY_SLUG_LABELS[rawSlug] ||
      KNOWN_CATEGORY_SLUG_LABELS[withoutLocation]
    ) {
      return null;
    }

    try {
      const catCheck = await db.query(
        `SELECT 1 FROM categories
         WHERE slug = $1 OR slug = $2
            OR (category_type IN ('room', 'rooms') AND (slug = ('room-' || $1) OR slug LIKE ('%-' || $1)))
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

    const slugVariants = Array.from(new Set([
      rawSlug,
      withoutLocation,
      rawSlug.replace(/-varanasi$/, ""),
      withoutLocation.replace(/-varanasi$/, ""),
      `${rawSlug}-varanasi`,
      `${withoutLocation}-varanasi`,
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
        COALESCE(hr.price_per_night, br.price) AS price,
        br.price AS regular_price,
        hr.price_per_night,
        hr.room_size_sqft,
        hr.max_adults,
        hr.max_children,
        hr.check_in_time,
        hr.check_out_time,
        br.currency,
        br.featured_image AS image_url,
        br.featured_image AS default_image_url,
        br.is_active,
        br.is_featured,
        br.created_at,
        bp.id AS business_id,
        bp.name AS business_name,
        bp.slug AS business_slug,
        bp.city AS business_city,
        bp.locality AS business_locality,
        bp.state AS business_state,
        bp.phone AS business_phone,
        bp.whatsapp AS business_whatsapp,
        bp.email AS business_email,
        bp.logo_url AS business_logo
      FROM business_records br
      LEFT JOIN hotel_rooms hr ON hr.record_id = br.id
      LEFT JOIN business_profiles bp ON bp.id = br.business_id
      WHERE (br.vertical_code = 'hotels' OR br.vertical_code = 'rooms' OR br.vertical_code = 'room')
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
    const hotel = {
      id: row.business_id,
      name: row.business_name || "Verified Local Hotel",
      slug: row.business_slug,
      phone: row.business_phone,
      whatsapp: row.business_whatsapp,
      email: row.business_email,
      city: row.business_city,
      locality: row.business_locality,
      state: row.business_state,
      logo_url: row.business_logo,
    };

    return { room: row, hotel };
  } catch (err) {
    console.error("Error fetching room record:", err);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolved = await params;
  const rawId = resolved.id;
  const uni = await resolveUniversalMasterOrSeller(rawId, "room");
  if (uni) {
    return {
      title: `${uni.master.title} | Stays & Rooms`,
      description: uni.master.description?.slice(0, 160) || `Book ${uni.master.title} on 143Panda.`,
      alternates: { canonical: uni.canonicalUrl },
    };
  }
  const data = await fetchRoomRecord(rawId);

  if (data?.room) {
    const r = data.room;
    return {
      title: `${r.name || r.title} at ${r.business_name || "Hotel"} | Stays & Rooms`,
      description: r.description?.slice(0, 160) || `Book ${r.title} in ${r.business_city || "Varanasi"}.`,
    };
  }

  const { city, categorySlug, categoryName } = parseDiscoverySeoSlug(rawId);
  const locationText = city ? ` in ${city.charAt(0).toUpperCase() + city.slice(1)}` : "";
  const catText = categoryName || (categorySlug ? categorySlug.replace(/-/g, " ") : "Hotel Rooms & Stays");
  return {
    title: `${catText}${locationText} | 143Panda`,
    description: `Browse verified hotel guest rooms, luxury suites, resort cottages, and backpacker dorms${locationText}.`,
  };
}

export default async function RoomAliasOrListingPage({
  params,
  searchParams,
}: Props) {
  const resolvedParams = await params;
  const rawId = resolvedParams.id;

  const uni = await resolveUniversalMasterOrSeller(rawId, "room");
  if (uni) {
    return <UniversalMasterVerticalView resolution={uni} baseRoute="/rooms" verticalLabel="Rooms & Stays" />;
  }

  // 1. Check if this is a single room detail view
  const data = await fetchRoomRecord(rawId);
  if (data?.room) {
    const r = data.room;
    const roomUrl = `/rooms/${r.slug || rawId}`;
    const cityName = r.business_city || "Varanasi";
    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "room",
            url: roomUrl,
            room: r,
            hotel: data.hotel,
            breadcrumbs: [
              { name: "Hotel Rooms & Stays", url: "/rooms" },
              { name: cityName, url: `/rooms-in-${slugify(cityName)}` },
              { name: r.name || r.title, url: roomUrl },
            ],
          }}
        />
        <PublicRoomDetailView room={r} hotel={data.hotel} />
      </>
    );
  }

  // 2. Otherwise treat as a category/location filter alias
  const { categorySlug, categoryName, city } = parseDiscoverySeoSlug(rawId);
  const sp = searchParams ? await searchParams : {};
  const query = typeof sp.q === "string" ? sp.q : "";
  const isRootRoomAlias = categorySlug === "room" || categorySlug === "rooms";
  const canonicalUrl = buildDiscoverySeoUrl({
    type: "room",
    category: isRootRoomAlias ? "" : categorySlug,
    location: city,
  });
  if (canonicalUrl) {
    redirect(query ? `${canonicalUrl}?q=${encodeURIComponent(query)}` : canonicalUrl);
  }

  return (
    <CustomerExplorePage
      key={`room-${rawId}`}
      initialType="room"
      initialCategory={isRootRoomAlias ? "" : categorySlug}
      initialCategoryName={isRootRoomAlias ? "" : categoryName}
      initialCity={city}
      initialQuery={query}
    />
  );
}
