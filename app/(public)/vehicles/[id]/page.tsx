import { redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { parseDiscoverySeoSlug, extractIdFromSlug, KNOWN_CATEGORY_SLUG_LABELS } from "@/lib/utils/seo-slug";
import CustomerExplorePage from "@/app/(public)/explore/page";
import { PublicVehicleDetailView } from "@/components/public/public-vehicle-detail-view";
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

async function fetchVehicleRecord(idOrSlug: string) {
  try {
    const rawSlug = decodeURIComponent(idOrSlug || "").trim().toLowerCase();
    let withoutLocation = rawSlug;
    const lastInIndex = rawSlug.lastIndexOf("-in-");
    if (lastInIndex !== -1) {
      withoutLocation = rawSlug.substring(0, lastInIndex);
    }

    if (
      rawSlug === "vehicle" ||
      rawSlug === "vehicles" ||
      rawSlug.startsWith("in-") ||
      rawSlug.startsWith("all-") ||
      rawSlug.startsWith("vehicle-") ||
      KNOWN_CATEGORY_SLUG_LABELS[rawSlug] ||
      KNOWN_CATEGORY_SLUG_LABELS[withoutLocation]
    ) {
      return null;
    }

    try {
      const catCheck = await db.query(
        `SELECT 1 FROM categories
         WHERE slug = $1 OR slug = $2
            OR (category_type = 'vehicle' AND (slug = ('vehicle-' || $1) OR slug LIKE ('%-' || $1)))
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
        COALESCE(bp.city, vd.location, 'Varanasi') AS city,
        COALESCE(bp.state, 'Uttar Pradesh') AS state,
        COALESCE(vd.location, bp.address) AS address,
        COALESCE(vd.contact_info, bp.phone, '+91 94152 20302') AS phone,
        bp.whatsapp,
        bp.email,
        c.name AS category_name,
        subc.name AS subcategory_name,
        vd.manufacturing_year,
        vd.color,
        vd.mileage,
        vd.kilometers_driven,
        vd.engine_capacity,
        vd.registration_number
      FROM business_records br
      LEFT JOIN vehicle_details vd ON vd.record_id = br.id
      LEFT JOIN business_profiles bp ON bp.id = br.business_id
      LEFT JOIN master_records c ON c.id = br.category_id
      LEFT JOIN master_records subc ON subc.id = br.subcategory_id
      WHERE (br.vertical_code = 'vehicles' OR br.vertical_code = 'vehicle')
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
      name: row.business_name || "Dealership",
      slug: row.business_slug,
      phone: row.phone,
      whatsapp: row.whatsapp,
      email: row.email,
      city: row.city,
      state: row.state,
    };

    return { vehicle: row, owner };
  } catch (err) {
    console.error("Error fetching vehicle record:", err);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolved = await params;
  const rawId = resolved.id;
  const uni = await resolveUniversalMasterOrSeller(rawId, "vehicle");
  if (uni) {
    return {
      title: `${uni.master.title} | Vehicles & Mobility`,
      description: uni.master.description?.slice(0, 160) || `Inspect ${uni.master.title} on 143Panda.`,
      alternates: { canonical: uni.canonicalUrl },
    };
  }
  const data = await fetchVehicleRecord(rawId);

  if (data?.vehicle) {
    const veh = data.vehicle;
    return {
      title: `${veh.title || veh.name} | Vehicles & Mobility`,
      description: veh.description?.slice(0, 160) || `Inspect ${veh.title} in ${veh.city || "Varanasi"}.`,
    };
  }

  const { city, categorySlug, categoryName } = parseDiscoverySeoSlug(rawId);
  const locationText = city ? ` in ${city.charAt(0).toUpperCase() + city.slice(1)}` : "";
  const catText = categoryName || (categorySlug ? categorySlug.replace(/-/g, " ") : "Vehicles & Mobility");
  return {
    title: `${catText}${locationText} | 143Panda`,
    description: `Discover cars, bikes, and commercial vehicles${locationText}.`,
  };
}

export default async function VehicleAliasOrListingPage({
  params,
  searchParams,
}: Props) {
  const resolvedParams = await params;
  const rawId = resolvedParams.id;

  const uni = await resolveUniversalMasterOrSeller(rawId, "vehicle");
  if (uni) {
    return <UniversalMasterVerticalView resolution={uni} baseRoute="/vehicles" verticalLabel="Vehicles" />;
  }

  // 1. Check if this is a single vehicle detail view
  const data = await fetchVehicleRecord(rawId);
  if (data?.vehicle) {
    const veh = data.vehicle;
    const vehUrl = `/vehicles/${veh.slug || rawId}`;
    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "vehicle",
            url: vehUrl,
            vehicle: veh,
            owner: data.owner,
            breadcrumbs: [
              { name: "Vehicles", url: "/vehicles" },
              ...(veh.category_name
                ? [
                    {
                      name: veh.category_name,
                      url: buildDiscoverySeoUrl({
                        type: "vehicle",
                        category: veh.category_name,
                        location: veh.city,
                      }),
                    },
                  ]
                : []),
              { name: veh.title || veh.name, url: vehUrl },
            ],
          }}
        />
        <PublicVehicleDetailView vehicle={veh} owner={data.owner} />
      </>
    );
  }

  // 2. Otherwise treat as a category/location filter alias
  const { categorySlug, categoryName, city } = parseDiscoverySeoSlug(rawId);
  const sp = searchParams ? await searchParams : {};
  const query = typeof sp.q === "string" ? sp.q : "";
  const isRootVehicleAlias = categorySlug === "vehicle" || categorySlug === "vehicles";
  const canonicalUrl = buildDiscoverySeoUrl({
    type: "vehicle",
    category: isRootVehicleAlias ? "" : categorySlug,
    location: city,
  });
  if (canonicalUrl) {
    redirect(query ? `${canonicalUrl}?q=${encodeURIComponent(query)}` : canonicalUrl);
  }

  return (
    <CustomerExplorePage
      key={`vehicle-${rawId}`}
      initialType="vehicle"
      initialCategory={isRootVehicleAlias ? "" : categorySlug}
      initialCategoryName={isRootVehicleAlias ? "" : categoryName}
      initialCity={city}
      initialQuery={query}
    />
  );
}
