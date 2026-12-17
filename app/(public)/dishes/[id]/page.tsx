import { redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { parseDiscoverySeoSlug, extractIdFromSlug, KNOWN_CATEGORY_SLUG_LABELS, buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import CustomerExplorePage from "@/app/(public)/explore/page";
import { PublicDishDetailView } from "@/components/public/public-dish-detail-view";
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

async function fetchDishRecord(idOrSlug: string) {
  try {
    const rawSlug = decodeURIComponent(idOrSlug || "").trim().toLowerCase();
    let withoutLocation = rawSlug;
    const lastInIndex = rawSlug.lastIndexOf("-in-");
    if (lastInIndex !== -1) {
      withoutLocation = rawSlug.substring(0, lastInIndex);
    }

    if (
      rawSlug === "dish" ||
      rawSlug === "dishes" ||
      rawSlug.startsWith("in-") ||
      rawSlug.startsWith("all-") ||
      rawSlug.startsWith("dish-") ||
      rawSlug.startsWith("dishes-") ||
      KNOWN_CATEGORY_SLUG_LABELS[rawSlug] ||
      KNOWN_CATEGORY_SLUG_LABELS[withoutLocation]
    ) {
      return null;
    }

    try {
      const catCheck = await db.query(
        `SELECT 1 FROM categories
         WHERE slug = $1 OR slug = $2
            OR (category_type IN ('dish', 'dishes') AND (slug = ('dish-' || $1) OR slug LIKE ('%-' || $1)))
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
        COALESCE(d.discounted_price, br.price) AS price,
        br.price AS regular_price,
        d.discounted_price,
        br.currency,
        br.featured_image AS image_url,
        br.featured_image AS default_image_url,
        br.is_active,
        br.is_featured,
        br.created_at,
        d.id AS dish_id,
        d.prep_time_minutes,
        d.spice_level,
        d.portion_size,
        d.calories,
        d.ingredients,
        d.allergens,
        d.is_available,
        bp.id AS business_id,
        bp.institution_profile_id AS business_institution_id,
        bp.user_id AS business_user_id,
        bp.category_id AS business_category_id,
        c.name AS business_category_name,
        c.slug AS business_category_slug,
        bp.name AS business_name,
        bp.slug AS business_slug,
        bp.city AS business_city,
        bp.locality AS business_locality,
        bp.state AS business_state,
        bp.phone AS business_phone,
        bp.whatsapp AS business_whatsapp,
        bp.email AS business_email,
        bp.logo_url AS business_logo,
        COALESCE(bp.is_verified, FALSE) AS business_is_verified,
        bp.verified_at AS business_verified_at,
        mc.name AS menu_category_name
      FROM business_records br
      LEFT JOIN dishes d ON d.record_id = br.id
      LEFT JOIN menu_categories mc ON mc.id = d.menu_category_id
      LEFT JOIN business_profiles bp ON bp.id = br.business_id
      LEFT JOIN categories c ON c.id = bp.category_id
      WHERE (br.vertical_code = 'restaurants' OR br.vertical_code = 'dishes' OR br.vertical_code = 'dish')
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
    const restaurant = {
      id: row.business_id,
      institution_id: row.business_institution_id || null,
      user_id: row.business_user_id || null,
      category_id: row.business_category_id || null,
      category_name: row.business_category_name || null,
      category_slug: row.business_category_slug || null,
      name: row.business_name || "Verified Local Restaurant",
      slug: row.business_slug,
      phone: row.business_phone,
      whatsapp: row.business_whatsapp,
      email: row.business_email,
      city: row.business_city,
      locality: row.business_locality,
      state: row.business_state,
      logo_url: row.business_logo,
      is_verified: Boolean(row.business_is_verified),
      verified_at: row.business_verified_at ? new Date(row.business_verified_at).toISOString() : null,
    };

    const relatedRes = await db
      .query(
        `SELECT br.id, br.title AS name, br.slug, br.featured_image AS image_url,
                COALESCE(d.discounted_price, br.price) AS price,
                br.price AS regular_price,
                d.spice_level, d.prep_time_minutes,
                bp.name AS business_name
         FROM business_records br
         LEFT JOIN dishes d ON d.record_id = br.id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         WHERE (br.vertical_code = 'restaurants' OR br.vertical_code = 'dishes' OR br.vertical_code = 'dish')
           AND br.id <> $1
           AND (br.is_deleted IS NULL OR br.is_deleted = FALSE)
           AND COALESCE(br.is_active, TRUE) = TRUE
         ORDER BY (CASE WHEN br.business_id = $2 THEN 0 ELSE 1 END), br.is_featured DESC, br.id DESC
         LIMIT 4`,
        [row.id, row.business_id || -1]
      )
      .catch(() => ({ rows: [] }));

    return { dish: row, restaurant, relatedDishes: relatedRes.rows || [] };
  } catch (err) {
    console.error("Error fetching dish record:", err);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolved = await params;
  const rawId = resolved.id;
  const uni = await resolveUniversalMasterOrSeller(rawId, "dish");
  if (uni) {
    return {
      title: `${uni.master.title} | Food & Dishes`,
      description: uni.master.description?.slice(0, 160) || `Order ${uni.master.title} on 143Panda.`,
      alternates: { canonical: uni.canonicalUrl },
    };
  }
  const data = await fetchDishRecord(rawId);

  if (data?.dish) {
    const d = data.dish;
    return {
      title: `${d.name || d.title} at ${d.business_name || "Restaurant"} | Food & Dishes`,
      description: d.description?.slice(0, 160) || `Order ${d.title} in ${d.business_city || "Varanasi"}.`,
    };
  }

  const { city, categorySlug, categoryName } = parseDiscoverySeoSlug(rawId);
  const locationText = city ? ` in ${city.charAt(0).toUpperCase() + city.slice(1)}` : "";
  const catText = categoryName || (categorySlug ? categorySlug.replace(/-/g, " ") : "Dishes & Food Menu");
  return {
    title: `${catText}${locationText} | 143Panda`,
    description: `Discover delicious dishes, restaurant food menus, and culinary specialties${locationText}.`,
  };
}

export default async function DishAliasOrListingPage({
  params,
  searchParams,
}: Props) {
  const resolvedParams = await params;
  const rawId = resolvedParams.id;

  const uni = await resolveUniversalMasterOrSeller(rawId, "dish");
  if (uni) {
    return <UniversalMasterVerticalView resolution={uni} baseRoute="/dishes" verticalLabel="Food & Dishes" />;
  }

  // 1. Check if this is a single dish detail view
  const data = await fetchDishRecord(rawId);
  if (data?.dish) {
    const d = data.dish;
    const dishUrl = `/dishes/${d.slug || rawId}`;
    const cityName = d.business_city || "Varanasi";
    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "dish",
            url: dishUrl,
            dish: d,
            restaurant: data.restaurant,
            breadcrumbs: [
              { name: "Dishes & Menu", url: "/dishes" },
              { name: cityName, url: `/dishes-in-${slugify(cityName)}` },
              { name: d.name || d.title, url: dishUrl },
            ],
          }}
        />
        <PublicDishDetailView
          dish={d}
          restaurant={data.restaurant}
          relatedDishes={data.relatedDishes || []}
        />
      </>
    );
  }

  // 2. Otherwise treat as a category/location filter alias
  const { categorySlug, categoryName, city } = parseDiscoverySeoSlug(rawId);
  const sp = searchParams ? await searchParams : {};
  const query = typeof sp.q === "string" ? sp.q : "";
  const isRootDishAlias = categorySlug === "dish" || categorySlug === "dishes";
  const canonicalUrl = buildDiscoverySeoUrl({
    type: "dish",
    category: isRootDishAlias ? "" : categorySlug,
    location: city,
  });
  if (canonicalUrl) {
    redirect(query ? `${canonicalUrl}?q=${encodeURIComponent(query)}` : canonicalUrl);
  }

  return (
    <CustomerExplorePage
      key={`dish-${rawId}`}
      initialType="dish"
      initialCategory={isRootDishAlias ? "" : categorySlug}
      initialCategoryName={isRootDishAlias ? "" : categoryName}
      initialCity={city}
      initialQuery={query}
    />
  );
}
