import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/db";
import { MasterSellersDirectory } from "@/components/public/master-sellers-directory";
import { LISTING_TYPE_TO_ROUTE } from "@/lib/queries/universal-master";

export async function generateMetadata({ params }: { params: Promise<{ masterId: string }> }): Promise<Metadata> {
  const { masterId } = await params;
  const res = await db.query(
    `SELECT title, description, canonical_url FROM master_listings WHERE master_id = $1 OR slug = $1 LIMIT 1`,
    [masterId]
  );
  if (res.rows.length === 0) return { title: "Master Listing Not Found" };
  const m = res.rows[0];
  return {
    title: `${m.title} | 143Panda`,
    description: m.description || `Compare verified local sellers offering ${m.title}.`,
    alternates: { canonical: m.canonical_url },
  };
}

export default async function UniversalMasterPublicPage({ params }: { params: Promise<{ masterId: string }> }) {
  const { masterId } = await params;
  const masterRes = await db.query(
    `SELECT ml.*, c.name AS category_name
     FROM master_listings ml
     LEFT JOIN categories c ON c.id = ml.category_id
     WHERE (ml.master_id = $1 OR ml.slug = $1) AND ml.status = 'active'
     LIMIT 1`,
    [masterId]
  );
  if (masterRes.rows.length === 0) notFound();
  const master = masterRes.rows[0];
  const baseRoute = LISTING_TYPE_TO_ROUTE[master.listing_type] || `/${master.listing_type}s`;

  const sellersRes = await db.query(
    `SELECT sl.store_listing_id,
            COALESCE(sl.inheritance_code, LPAD(sl.sequence_no::text, 3, '0')) AS inheritance_code,
            COALESCE(sl.inherited_slug, $2 || '-' || LPAD(sl.sequence_no::text, 3, '0')) AS inherited_slug,
            sl.price, sl.stock_quantity, sl.is_available,
            bp.id AS store_id, bp.name AS store_name, bp.slug AS store_slug,
            bp.city, bp.locality, bp.state, bp.phone, bp.is_verified, bp.latitude, bp.longitude
     FROM store_listings sl
     JOIN business_profiles bp ON bp.id = sl.store_id
     WHERE sl.master_id = $1 AND sl.listing_status = 'active'
     ORDER BY sl.sequence_no ASC NULLS LAST, sl.id ASC`,
    [master.master_id, master.slug]
  );

  return (
    <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="bg-white rounded-2xl border p-6 space-y-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="uppercase font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">{master.listing_type}</span>
          {master.category_name && <span>• {master.category_name}</span>}
          <span>• Master ID: {master.master_id}</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">{master.title}</h1>
        {master.description && <p className="text-sm text-slate-600">{master.description}</p>}
      </div>

      <MasterSellersDirectory
        sellers={sellersRes.rows}
        baseRoute={baseRoute}
        title={`Available Sellers for ${master.title}`}
        emptyText="No active sellers currently offer this master listing."
      />
    </main>
  );
}
