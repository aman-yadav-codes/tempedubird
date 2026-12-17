"use client";

import { useEffect, useState } from "react";

export default function StoreInheritedListingsPage() {
  const [storeId, setStoreId] = useState("10");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const loadListings = async () => {
    if (!storeId) return;
    setLoading(true);
    const res = await fetch(`/api/store/master-inherit?store_id=${storeId}`);
    const json = await res.json();
    if (json.success) setItems(json.data || []);
    setLoading(false);
  };

  useEffect(() => {
    loadListings();
  }, [storeId]);

  const updatePrice = async (storeListingId: string, newPrice: string) => {
    const priceNum = Number(newPrice);
    if (!Number.isFinite(priceNum)) return;
    await fetch("/api/store/master-inherit", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ store_listing_id: storeListingId, price: priceNum }),
    });
    loadListings();
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Store Inherited & Customized Listings</h1>
          <p className="text-sm text-muted-foreground">Customize price, stock, and availability without altering master data.</p>
        </div>
        <input
          value={storeId}
          onChange={(e) => setStoreId(e.target.value)}
          placeholder="Store ID"
          className="border rounded-lg px-3 py-1.5 text-sm w-32"
        />
      </div>

      <div className="bg-white border rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b text-left">
            <tr>
              <th className="p-3">#Code</th>
              <th className="p-3">Store Listing ID</th>
              <th className="p-3">Master ID</th>
              <th className="p-3">Title &amp; URL</th>
              <th className="p-3">Inheritance</th>
              <th className="p-3">Price (₹)</th>
              <th className="p-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Loading...</td></tr>
            ) : items.map((item) => (
              <tr key={item.store_listing_id} className="border-b">
                <td className="p-3 font-mono text-xs font-bold text-slate-700">#{item.inheritance_code || "—"}</td>
                <td className="p-3 font-mono text-xs">{item.store_listing_id}</td>
                <td className="p-3 font-mono text-xs">{item.master_id}</td>
                <td className="p-3">
                  <div className="font-medium">{item.effective_title}</div>
                  {item.inherited_slug && (
                    <div className="text-[11px] font-mono text-blue-600">/{item.listing_type}s/{item.inherited_slug}</div>
                  )}
                </td>
                <td className="p-3">
                  <span className={`text-xs px-2 py-0.5 rounded font-medium ${item.inheritance_type === "customized" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"}`}>
                    {item.inheritance_type}
                  </span>
                </td>
                <td className="p-3">
                  <input
                    type="number"
                    defaultValue={item.price ?? ""}
                    onBlur={(e) => updatePrice(item.store_listing_id, e.target.value)}
                    className="border rounded px-2 py-1 w-24 text-xs"
                  />
                </td>
                <td className="p-3 text-xs">{item.listing_status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
