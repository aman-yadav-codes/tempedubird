import { redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { parseDiscoverySeoSlug, extractIdFromSlug, KNOWN_CATEGORY_SLUG_LABELS, buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import CustomerExplorePage from "@/app/(public)/explore/page";
import { PublicProductDetailView } from "@/components/public/public-product-detail-view";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { buildProductSeoUrl } from "@/lib/utils/seo-slug";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }> | { id: string };
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

async function fetchProductRecord(idOrSlug: string) {
  try {
    const rawSlug = decodeURIComponent(idOrSlug || "").trim().toLowerCase();
    let withoutLocation = rawSlug;
    const lastInIndex = rawSlug.lastIndexOf("-in-");
    if (lastInIndex !== -1) {
      withoutLocation = rawSlug.substring(0, lastInIndex);
    }

    if (
      rawSlug.startsWith("in-") ||
      rawSlug.startsWith("all-") ||
      rawSlug.startsWith("product-") ||
      KNOWN_CATEGORY_SLUG_LABELS[rawSlug] ||
      KNOWN_CATEGORY_SLUG_LABELS[withoutLocation]
    ) {
      return null;
    }

    try {
      const catCheck = await db.query(
        `SELECT 1 FROM categories WHERE slug = $1 OR slug = $2 LIMIT 1`,
        [withoutLocation, rawSlug]
      );
      if (catCheck.rows.length > 0) {
        return null;
      }
    } catch {}
    const { id: rawNumId } = extractIdFromSlug(rawSlug);
    const suffixMatch = rawSlug.match(/^(.*)-(\d{1,5})$/);
    const hasSellerSuffix = Boolean(suffixMatch);
    const baseMasterSlug = suffixMatch ? suffixMatch[1] : rawSlug;
    const sellerSeqNum = suffixMatch ? Math.max(1, parseInt(suffixMatch[2], 10)) : -1;
    const sellerCode = suffixMatch ? suffixMatch[2].padStart(3, "0") : "";
    const { id: withoutLocId } = extractIdFromSlug(withoutLocation);
    const isStrictIdLookup =
      /^\d+$/.test(rawSlug) ||
      /^\d+-/.test(rawSlug) ||
      /^\d+$/.test(withoutLocation) ||
      /^\d+-/.test(withoutLocation);
    const numId = isStrictIdLookup ? (rawNumId || withoutLocId || -1) : -1;

    const slugVariants = Array.from(new Set([rawSlug, withoutLocation])).filter(Boolean);

    // 1. Query products table
    const prodRes = await db.query(
      `SELECT
        p.id,
        p.title,
        p.title AS name,
        p.slug,
        p.description,
        p.image_url,
        p.image_url AS default_image_url,
        p.gallery,
        COALESCE(p.sale_price, p.price, 0) AS price,
        COALESCE(p.sale_price, p.price, 0) AS sale_price,
        COALESCE(p.price, 0) AS regular_price,
        COALESCE(p.stock_quantity, 100) AS stock_quantity,
        p.business_profile_id,
        p.institution_id,
        bp.id AS business_id,
        bp.name AS business_name,
        bp.slug AS business_slug,
        bp.city AS business_city,
        bp.locality AS business_locality,
        bp.state AS business_state,
        bp.phone AS business_phone,
        bp.whatsapp AS business_whatsapp,
        COALESCE(c.name, p.category, 'Products') AS category_name,
        COALESCE(c.slug, 'products') AS category_slug
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN business_profiles bp ON bp.id = p.business_profile_id
      WHERE COALESCE(p.status, 'active') = 'active'
        AND (
          LOWER(p.slug) = ANY($1)
          OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(p.slug, '')), '[^a-z0-9]+', '-', 'g')) = ANY($1)
          OR ($6::boolean = TRUE AND p.id = $2 AND $2 > 0)
          OR (length($3) >= 10 AND length(COALESCE(p.slug, '')) >= 10 AND (
            p.slug ILIKE $3 || '-%'
            OR $3 ILIKE p.slug || '-%'
          ))
        )
      ORDER BY (CASE WHEN LOWER(p.slug) = $4 THEN 0 WHEN LOWER(p.slug) = $5 THEN 1 WHEN TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(p.slug, '')), '[^a-z0-9]+', '-', 'g')) = $4 THEN 2 ELSE 3 END), p.id DESC
      LIMIT 1`,
      [slugVariants, numId, withoutLocation, rawSlug, withoutLocation, isStrictIdLookup]
    );

    if (prodRes.rows.length > 0) {
      const pRow = prodRes.rows[0];
      const seller = {
        id: pRow.business_profile_id || pRow.business_id || 0,
        name: pRow.business_name || "Verified Local Store",
        slug: pRow.business_slug || "",
        phone: pRow.business_phone || "+91 9876543210",
        whatsapp: pRow.business_whatsapp,
        city: pRow.business_city || "Varanasi",
        locality: pRow.business_locality || "Pandeypur",
        state: pRow.business_state || "Uttar Pradesh",
      };
      const reviewsRes = await db
        .query(
          `SELECT pr.id, pr.rating, pr.title, pr.comment AS review, pr.created_at, pr.status,
                  COALESCE(u.full_name, 'Verified Customer') AS user_name
           FROM platform_reviews pr
           LEFT JOIN users u ON u.id = pr.author_user_id
           WHERE pr.product_id = $1
             AND (pr.status = 'approved' OR pr.status = 'active' OR pr.status IS NULL)
           ORDER BY pr.id DESC LIMIT 20`,
          [pRow.id]
        )
        .catch(() => ({ rows: [] }));
      return { product: pRow, seller, reviews: reviewsRes.rows };
    }

    // 2. Query master_products table
    const mpRes = await db.query(
      `SELECT
        mp.id,
        COALESCE(seller_bp.custom_name, mp.name) AS name,
        COALESCE(seller_bp.custom_name, mp.name) AS title,
        mp.slug,
        COALESCE(seller_bp.custom_description, mp.description) AS description,
        mp.brand,
        COALESCE(seller_bp.custom_image_url, mp.default_image_url) AS default_image_url,
        COALESCE(seller_bp.custom_image_url, mp.default_image_url) AS image_url,
        COALESCE(seller_bp.seller_price, mp.discounted_price, mp.suggested_price, mp.suggested_price_inr, 0) AS price,
        COALESCE(seller_bp.seller_price, mp.discounted_price, mp.suggested_price, mp.suggested_price_inr, 0) AS sale_price,
        COALESCE(mp.regular_price, 0) AS regular_price,
        COALESCE(seller_bp.inventory_count, 100) AS stock_quantity,
        seller_bp.inheritance_code,
        seller_bp.inherited_slug,
        COALESCE(mp.business_profile_id, seller_bp.id) AS business_profile_id,
        COALESCE(bp.id, seller_bp.id) AS business_id,
        COALESCE(bp.name, seller_bp.name) AS business_name,
        COALESCE(bp.slug, seller_bp.slug) AS business_slug,
        COALESCE(bp.city, seller_bp.city) AS business_city,
        COALESCE(bp.locality, seller_bp.locality) AS business_locality,
        COALESCE(bp.state, seller_bp.state) AS business_state,
        COALESCE(bp.phone, seller_bp.phone) AS business_phone,
        COALESCE(bp.whatsapp, seller_bp.whatsapp) AS business_whatsapp,
        COALESCE(c.name, 'Products') AS category_name,
        COALESCE(c.slug, 'products') AS category_slug
      FROM master_products mp
      LEFT JOIN categories c ON c.id = COALESCE(mp.main_category_id, mp.category_id)
      LEFT JOIN business_profiles bp ON bp.id = mp.business_profile_id
      LEFT JOIN LATERAL (
        SELECT
          bp2.id, bp2.name, bp2.slug, bp2.city, bp2.locality, bp2.state, bp2.phone, bp2.whatsapp,
          bprod.price AS seller_price, bprod.inventory_count,
          NULLIF(bprod.custom_name, mp.name) AS custom_name,
          NULLIF(bprod.custom_description, mp.description) AS custom_description,
          bprod.custom_image_url, bprod.inheritance_code, bprod.inherited_slug
        FROM business_products bprod
        JOIN business_profiles bp2 ON (bp2.id = bprod.business_profile_id OR bp2.id = bprod.business_id)
        WHERE bprod.master_product_id = mp.id
          AND $8::boolean = TRUE
          AND (bprod.sequence_no = $9 OR bprod.inheritance_code = $10 OR LOWER(COALESCE(bprod.inherited_slug, '')) = $4)
        ORDER BY bprod.id ASC
        LIMIT 1
      ) seller_bp ON TRUE
      WHERE COALESCE(mp.is_active, TRUE) = TRUE
        AND (
          LOWER(mp.slug) = ANY($1)
          OR LOWER(mp.slug) = $7
          OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(mp.slug, '')), '[^a-z0-9]+', '-', 'g')) = ANY($1)
          OR ($6::boolean = TRUE AND mp.id = $2 AND $2 > 0)
          OR (length($3) >= 10 AND length(COALESCE(mp.slug, '')) >= 10 AND (
            mp.slug ILIKE $3 || '-%'
            OR $3 ILIKE mp.slug || '-%'
          ))
        )
      ORDER BY (CASE WHEN LOWER(mp.slug) = $4 THEN 0 WHEN LOWER(mp.slug) = $7 THEN 0 WHEN LOWER(mp.slug) = $5 THEN 1 WHEN TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(mp.slug, '')), '[^a-z0-9]+', '-', 'g')) = $4 THEN 2 ELSE 3 END), mp.id DESC
      LIMIT 1`,
      [slugVariants, numId, withoutLocation, rawSlug, withoutLocation, isStrictIdLookup, baseMasterSlug, hasSellerSuffix, sellerSeqNum, sellerCode]
    );

    if (mpRes.rows.length > 0) {
      const mpRow = mpRes.rows[0];
      // Master listing (no seller suffix) is NOT assigned to any single seller
      if (!hasSellerSuffix && !mpRow.business_profile_id) {
        const sellersRes = await db.query(
          `SELECT
             bprod.id AS store_listing_pk,
             bprod.sequence_no,
             COALESCE(bprod.inheritance_code, LPAD(ROW_NUMBER() OVER (ORDER BY bprod.id)::text, 3, '0')) AS inheritance_code,
             COALESCE(bprod.inherited_slug, mp.slug || '-' || LPAD(ROW_NUMBER() OVER (ORDER BY bprod.id)::text, 3, '0')) AS inherited_slug,
             bprod.price,
             bprod.inventory_count,
             bprod.in_stock,
             bp2.id AS store_id,
             bp2.name AS store_name,
             bp2.slug AS store_slug,
             bp2.city,
             bp2.locality,
             bp2.state,
             bp2.phone,
             bp2.latitude,
             bp2.longitude
           FROM business_products bprod
           JOIN master_products mp ON mp.id = bprod.master_product_id
           JOIN business_profiles bp2 ON (bp2.id = bprod.business_profile_id OR bp2.id = bprod.business_id)
           WHERE bprod.master_product_id = $1 AND COALESCE(bprod.is_available, TRUE) = TRUE
           ORDER BY bprod.sequence_no ASC NULLS LAST, bprod.id ASC`,
          [mpRow.id]
        );
        return {
          product: { ...mpRow, isMasterListing: true, inheritedSellers: sellersRes.rows },
          seller: null,
          reviews: [],
        };
      }

      const seller = {
        id: mpRow.business_profile_id || mpRow.business_id || 0,
        name: mpRow.business_name || "Verified Local Store",
        slug: mpRow.business_slug || "",
        phone: mpRow.business_phone || "+91 9876543210",
        whatsapp: mpRow.business_whatsapp,
        city: mpRow.business_city || "Varanasi",
        locality: mpRow.business_locality || "Pandeypur",
        state: mpRow.business_state || "Uttar Pradesh",
      };
      return { product: mpRow, seller, reviews: [] };
    }

    return null;
  } catch (err) {
    console.error("Error fetching product record:", err);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolved = await params;
  const rawId = resolved.id;
  const data = await fetchProductRecord(rawId);

  if (data?.product) {
    const p = data.product;
    const canonical = buildProductSeoUrl(p);
    return {
      title: `${p.name || p.title} | 143Panda`,
      description: p.description?.slice(0, 160) || `Buy ${p.title} online at best prices.`,
      alternates: { canonical },
    };
  }

  const { city, categorySlug, categoryName } = parseDiscoverySeoSlug(rawId);
  const locationText = city ? ` in ${city.charAt(0).toUpperCase() + city.slice(1)}` : "";
  const catText = categoryName || (categorySlug ? categorySlug.replace(/-/g, " ") : "Products & Shopping");
  return {
    title: `${catText}${locationText} | 143Panda`,
    description: `Browse verified local products and inventory${locationText}.`,
  };
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: Props) {
  const resolvedParams = await params;
  const rawId = resolvedParams.id;

  // 1. Direct product view (renders the 2nd design immediately with zero client redirect)
  const data = await fetchProductRecord(rawId);
  if (data?.product) {
    const p = data.product;
    const canonical = buildProductSeoUrl(p);
    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "product",
            url: canonical,
            product: p,
            seller: data.seller,
            reviews: data.reviews,
            breadcrumbs: [
              { name: "Products", url: "/products" },
              ...(p.category_name ? [{ name: p.category_name }] : []),
              { name: p.name || p.title, url: canonical },
            ],
          }}
        />
        <PublicProductDetailView product={p} seller={data.seller} reviews={data.reviews} />
      </>
    );
  }

  // 2. Otherwise category/location listing alias
  const { categorySlug, categoryName, city } = parseDiscoverySeoSlug(rawId);
  const sp = searchParams ? await searchParams : {};
  const query = typeof sp.q === "string" ? sp.q : "";
  const canonicalUrl = buildDiscoverySeoUrl({ type: "product", category: categorySlug, location: city });
  if (canonicalUrl) {
    redirect(query ? `${canonicalUrl}?q=${encodeURIComponent(query)}` : canonicalUrl);
  }

  return (
    <CustomerExplorePage
      key={`product-${rawId}`}
      initialType="product"
      initialCategory={categorySlug}
      initialCategoryName={categoryName}
      initialCity={city}
      initialQuery={query}
    />
  );
}
