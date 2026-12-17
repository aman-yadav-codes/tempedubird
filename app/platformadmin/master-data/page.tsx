"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function PlatformAdminMasterDataPage() {
  const [items, setItems] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [listingType, setListingType] = useState("all");
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (listingType !== "all") params.set("listing_type", listingType);
    const res = await fetch(`/api/admin/master-listings?${params.toString()}`);
    const json = await res.json();
    if (json.success) setItems(json.data || []);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, [listingType]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Universal Master Data Management</h1>
          <p className="text-sm text-muted-foreground">Manage master listings, canonical URLs, and store inheritance associations.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && loadData()}
            placeholder="Search master_id, title, slug..."
            className="border rounded-lg px-3 py-1.5 text-sm"
          />
          <select
            value={listingType}
            onChange={(e) => setListingType(e.target.value)}
            className="border rounded-lg px-3 py-1.5 text-sm"
          >
            <option value="all">All Types</option>
            <option value="product">Products</option>
            <option value="service">Services</option>
            <option value="property">Property</option>
            <option value="vehicle">Vehicles</option>
            <option value="room">Rooms</option>
            <option value="dish">Dishes</option>
            <option value="job">Jobs</option>
            <option value="course">Courses</option>
            <option value="event">Events</option>
          </select>
          <button onClick={loadData} className="bg-slate-900 text-white px-4 py-1.5 rounded-lg text-sm font-medium">
            Search
          </button>
        </div>
      </div>

      <div className="bg-white border rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b text-left">
            <tr>
              <th className="p-3">Master ID</th>
              <th className="p-3">Title</th>
              <th className="p-3">Type</th>
              <th className="p-3">Category</th>
              <th className="p-3">Active Stores</th>
              <th className="p-3">Inactive</th>
              <th className="p-3">Status</th>
              <th className="p-3">Canonical</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Loading...</td></tr>
            ) : items.map((item) => (
              <tr key={item.master_id} className="border-b hover:bg-slate-50">
                <td className="p-3 font-mono text-xs">{item.master_id}</td>
                <td className="p-3 font-medium">{item.title}</td>
                <td className="p-3 uppercase text-xs">{item.listing_type}</td>
                <td className="p-3 text-xs text-muted-foreground">{item.category_name || "—"}</td>
                <td className="p-3 font-semibold text-emerald-700">{item.active_store_count}</td>
                <td className="p-3 text-slate-500">{item.inactive_store_count}</td>
                <td className="p-3 text-xs">{item.status}</td>
                <td className="p-3 text-xs">
                  <Link href={`/master/${item.master_id}`} className="text-blue-600 hover:underline">
                    View Public
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
