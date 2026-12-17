import { db } from "@/lib/db/db";
import type { MasterSellerItem } from "@/components/public/master-sellers-directory";

export const LISTING_TYPE_TO_ROUTE: Record<string, string> = {
  product: "/products",
  service: "/services",
  course: "/courses",
  job: "/jobs",
  dish: "/dishes",
  event: "/events",
  property: "/properties",
  vehicle: "/vehicles",
  room: "/rooms",
  business: "/business",
};

export interface UniversalMasterResolution {
  isMasterListing: boolean;
  master: any;
  seller: any | null;
  storeListing: any | null;
  sellers: MasterSellerItem[];
  canonicalUrl: string;
}

/**
 * Resolves any vertical slug (`<master_slug>` OR `<master_slug>-001`) against
 * the universal `master_listings` + `store_listings` tables.
 * - Master URL (no `-001` suffix): returns `isMasterListing = true`, `seller = null`, and all active `sellers`.
 * - Inherited URL (`-001` suffix): returns `isMasterListing = false`, exact `seller`, and shared master `canonicalUrl`.
 */
export async function resolveUniversalMasterOrSeller(
  rawSlugInput: string,
  listingType?: string
): Promise<UniversalMasterResolution | null> {
  const rawSlug = decodeURIComponent(rawSlugInput || "").trim().toLowerCase();
  if (!rawSlug) return null;

  const suffixMatch = rawSlug.match(/^(.*)-(\d{1,5})$/);
  const hasSellerSuffix = Boolean(suffixMatch);
  const baseMasterSlug = suffixMatch ? suffixMatch[1] : rawSlug;
  const sellerSeqNum = suffixMatch ? Math.max(1, parseInt(suffixMatch[2], 10)) : -1;
  const sellerCode = suffixMatch ? suffixMatch[2].padStart(3, "0") : "";

  const typeClause = listingType ? "AND ml.listing_type = $4" : "";
  const params: any[] = [rawSlug, baseMasterSlug, hasSellerSuffix];
  if (listingType) params.push(listingType);

  const mRes = await db.query(
    `SELECT ml.*, c.name AS category_name, c.slug AS category_slug
     FROM master_listings ml
     LEFT JOIN categories c ON c.id = ml.category_id
     WHERE COALESCE(ml.status, 'active') = 'active'
       ${typeClause}
       AND (
         LOWER(ml.slug) = $1
         OR ($3::boolean = TRUE AND LOWER(ml.slug) = $2)
       )
     ORDER BY (CASE WHEN LOWER(ml.slug) = $1 THEN 0 ELSE 1 END), ml.id DESC
     LIMIT 1`,
    params
  );

  if (mRes.rows.length === 0) return null;
  const master = mRes.rows[0];
  const baseRoute = LISTING_TYPE_TO_ROUTE[master.listing_type] || `/${master.listing_type}s`;
  const canonicalUrl = master.canonical_url || `${baseRoute}/${master.slug}`;

  if (hasSellerSuffix) {
    const slRes = await db.query(
      `SELECT
         sl.*,
         bp.id AS business_id,
         bp.name AS business_name,
         bp.slug AS business_slug,
         bp.city AS business_city,
         bp.locality AS business_locality,
         bp.state AS business_state,
         bp.phone AS business_phone,
         bp.whatsapp AS business_whatsapp,
         bp.is_verified AS business_is_verified
       FROM store_listings sl
       JOIN business_profiles bp ON bp.id = sl.store_id
       WHERE sl.master_id = $1
         AND sl.listing_status = 'active'
         AND (sl.sequence_no = $2 OR sl.inheritance_code = $3 OR LOWER(COALESCE(sl.inherited_slug, '')) = $4)
       LIMIT 1`,
      [master.master_id, sellerSeqNum, sellerCode, rawSlug]
    );

    if (slRes.rows.length === 0) return null;
    const sl = slRes.rows[0];

    const seller = {
      id: sl.business_id,
      name: sl.business_name,
      slug: sl.business_slug || "",
      phone: sl.business_phone || "+91 9876543210",
      whatsapp: sl.business_whatsapp,
      city: sl.business_city || "Varanasi",
      locality: sl.business_locality || "",
      state: sl.business_state || "Uttar Pradesh",
      is_verified: Boolean(sl.business_is_verified),
    };

    return {
      isMasterListing: false,
      master,
      seller,
      storeListing: sl,
      sellers: [],
      canonicalUrl,
    };
  }

  // Master listing (not assigned to any single seller) -> return all active sellers
  const sellersRes = await db.query(
    `SELECT
       sl.store_listing_id,
       COALESCE(sl.inheritance_code, LPAD(sl.sequence_no::text, 3, '0')) AS inheritance_code,
       COALESCE(sl.inherited_slug, $2 || '-' || LPAD(sl.sequence_no::text, 3, '0')) AS inherited_slug,
       sl.price,
       sl.stock_quantity,
       sl.is_available,
       bp.id AS store_id,
       bp.name AS store_name,
       bp.slug AS store_slug,
       bp.city,
       bp.locality,
       bp.state,
       bp.phone,
       bp.is_verified,
       bp.latitude,
       bp.longitude
     FROM store_listings sl
     JOIN business_profiles bp ON bp.id = sl.store_id
     WHERE sl.master_id = $1 AND sl.listing_status = 'active'
     ORDER BY sl.sequence_no ASC NULLS LAST, sl.id ASC`,
    [master.master_id, master.slug]
  );

  return {
    isMasterListing: true,
    master,
    seller: null,
    storeListing: null,
    sellers: sellersRes.rows,
    canonicalUrl,
  };
}
