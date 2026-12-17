"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Store, MapPin, Search, CheckCircle2, Phone, RotateCcw, Map, LayoutGrid } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export interface MasterSellerItem {
  store_listing_id?: string;
  inheritance_code: string;
  inherited_slug: string;
  price?: number | string | null;
  stock_quantity?: number | null;
  inventory_count?: number | null;
  is_available?: boolean;
  store_id: number;
  store_name: string;
  store_slug?: string | null;
  city?: string | null;
  locality?: string | null;
  state?: string | null;
  phone?: string | null;
  is_verified?: boolean;
  latitude?: number | string | null;
  longitude?: number | string | null;
}

interface Props {
  sellers: MasterSellerItem[];
  baseRoute: string; // e.g. "/products", "/services", "/courses", "/properties", "/vehicles", "/rooms", "/dishes", "/events", "/jobs"
  fallbackPrice?: number | null;
  title?: string;
  emptyText?: string;
}

export function MasterSellersDirectory({
  sellers,
  baseRoute,
  fallbackPrice = null,
  title = "Available Sellers & Stores",
  emptyText = "No active sellers currently offer this listing.",
}: Props) {
  const [selectedCity, setSelectedCity] = useState<string>("all");
  const [selectedArea, setSelectedArea] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [viewMode, setViewMode] = useState<"grid" | "map">("grid");
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [activeMapSeller, setActiveMapSeller] = useState<MasterSellerItem | null>(null);

  useEffect(() => {
    const readCoords = () => {
      try {
        const raw =
          localStorage.getItem("edubird_user_coords") ||
          localStorage.getItem("143panda_user_coords");
        if (raw) {
          const parsed = JSON.parse(raw);
          const lat = Number(parsed?.lat);
          const lng = Number(parsed?.lng);
          if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
            setUserCoords({ lat, lng });
            return true;
          }
        }
      } catch {
        // ignore storage errors
      }
      return false;
    };

    const hasStored = readCoords();
    if (!hasStored && typeof window !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (readCoords()) return;
          setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => {},
        { enableHighAccuracy: false, timeout: 6000 }
      );
    }

    const handleLocationEvent = (e: any) => {
      if (e?.detail?.coords !== undefined) {
        const c = e.detail.coords;
        if (c && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng))) {
          setUserCoords({ lat: Number(c.lat), lng: Number(c.lng) });
        } else {
          setUserCoords(null);
        }
      } else {
        readCoords();
      }
    };

    const handleStorage = () => {
      readCoords();
    };

    window.addEventListener("edubird-location-change", handleLocationEvent);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("edubird-location-change", handleLocationEvent);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const calcDistanceLabel = (s: MasterSellerItem): string => {
    const bLat = Number(s.latitude);
    const bLng = Number(s.longitude);
    if (!userCoords || !Number.isFinite(bLat) || !Number.isFinite(bLng) || (bLat === 0 && bLng === 0)) {
      return "-- km";
    }
    const R = 6371;
    const dLat = ((bLat - userCoords.lat) * Math.PI) / 180;
    const dLng = ((bLng - userCoords.lng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((userCoords.lat * Math.PI) / 180) *
        Math.cos((bLat * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
  };

  const cities = useMemo(() => {
    const set = new Set<string>();
    for (const s of sellers) {
      if (s.city?.trim()) set.add(s.city.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sellers]);

  const areas = useMemo(() => {
    const set = new Set<string>();
    for (const s of sellers) {
      if (selectedCity !== "all" && (s.city || "").trim().toLowerCase() !== selectedCity.toLowerCase()) {
        continue;
      }
      if (s.locality?.trim()) set.add(s.locality.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sellers, selectedCity]);

  const filteredSellers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return sellers.filter((s) => {
      if (selectedCity !== "all" && (s.city || "").trim().toLowerCase() !== selectedCity.toLowerCase()) {
        return false;
      }
      if (selectedArea !== "all" && (s.locality || "").trim().toLowerCase() !== selectedArea.toLowerCase()) {
        return false;
      }
      if (q) {
        const hay = `${s.store_name || ""} ${s.inheritance_code || ""} ${s.locality || ""} ${s.city || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sellers, selectedCity, selectedArea, searchTerm]);

  const hasActiveFilter = selectedCity !== "all" || selectedArea !== "all" || searchTerm.trim() !== "";

  const resetFilters = () => {
    setSelectedCity("all");
    setSelectedArea("all");
    setSearchTerm("");
  };

  const cleanBase = baseRoute.startsWith("/") ? baseRoute.replace(/\/$/, "") : `/${baseRoute.replace(/\/$/, "")}`;

  return (
    <Card id="master-sellers-list" className="rounded-2xl border shadow-xs bg-card">
      <CardHeader className="p-6 pb-4 border-b space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <Store className="size-4.5 text-indigo-600" />
            <span>
              {title} ({filteredSellers.length}
              {hasActiveFilter ? ` of ${sellers.length}` : ""})
            </span>
          </CardTitle>
          <div className="flex items-center gap-3">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="size-3" /> Reset Filters
              </button>
            )}
            <div className="inline-flex items-center rounded-lg border bg-muted/40 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("map")}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 font-medium cursor-pointer transition-colors ${
                  viewMode === "map" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Map className="size-3.5" /> Map View
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 font-medium cursor-pointer transition-colors ${
                  viewMode === "grid" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LayoutGrid className="size-3.5" /> Grid View
              </button>
            </div>
          </div>
        </div>

        {/* Area & Location Filters */}
        {sellers.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search store name or #001..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border bg-background focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div className="relative">
              <select
                value={selectedCity}
                onChange={(e) => {
                  setSelectedCity(e.target.value);
                  setSelectedArea("all");
                }}
                aria-label="Filter sellers by location or city"
                className="w-full h-9 px-3 text-xs rounded-lg border bg-background focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="all">All Locations / Cities ({cities.length})</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <select
                value={selectedArea}
                onChange={(e) => setSelectedArea(e.target.value)}
                aria-label="Filter sellers by area or locality"
                className="w-full h-9 px-3 text-xs rounded-lg border bg-background focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="all">All Areas / Localities ({areas.length})</option>
                {areas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="p-6">
        {sellers.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        ) : filteredSellers.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <p className="text-sm text-muted-foreground">No sellers match the selected location or area filter.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Show all {sellers.length} sellers
            </button>
          </div>
        ) : viewMode === "map" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-xl border overflow-hidden bg-muted/20 min-h-[360px]">
              {(() => {
                const target = activeMapSeller || filteredSellers[0];
                const hasCoords = target && Number.isFinite(Number(target.latitude)) && Number.isFinite(Number(target.longitude)) && (Number(target.latitude) !== 0 || Number(target.longitude) !== 0);
                const mapQuery = hasCoords
                  ? `${target.latitude},${target.longitude}`
                  : encodeURIComponent([target?.store_name, target?.locality, target?.city, target?.state].filter(Boolean).join(", ") || "Varanasi, India");
                return (
                  <iframe
                    title="Sellers Map View"
                    src={`https://maps.google.com/maps?q=${mapQuery}&z=13&output=embed`}
                    className="w-full h-[380px] border-0"
                    loading="lazy"
                  />
                );
              })()}
            </div>
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {filteredSellers.map((s) => {
                const dist = calcDistanceLabel(s);
                const isSelected = (activeMapSeller?.store_listing_id || activeMapSeller?.store_id) === (s.store_listing_id || s.store_id);
                return (
                  <div
                    key={s.store_listing_id || `${s.store_id}-${s.inheritance_code}`}
                    onClick={() => setActiveMapSeller(s)}
                    className={`p-3 rounded-xl border cursor-pointer transition-all ${
                      isSelected ? "border-primary bg-primary/5" : "bg-muted/20 hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-foreground truncate">
                        #{s.inheritance_code} {s.store_name}
                      </span>
                      <span className="text-xs font-bold text-indigo-600 shrink-0">
                        {s.price != null ? `₹${Number(s.price).toLocaleString("en-IN")}` : "Enquire"}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center justify-between mt-1">
                      <span className="truncate">{[s.locality, s.city].filter(Boolean).join(", ")}</span>
                      <span className="font-medium text-slate-700 shrink-0 ml-2">{dist}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredSellers.map((s) => {
              const stockVal = s.stock_quantity ?? s.inventory_count;
              const priceVal = s.price != null ? Number(s.price) : fallbackPrice;
              const locStr = [s.locality, s.city, s.state].filter(Boolean).join(", ");
              return (
                <div
                  key={s.store_listing_id || `${s.store_id}-${s.inheritance_code}`}
                  className="p-4 rounded-xl border bg-muted/20 hover:bg-muted/40 hover:border-primary/40 transition-all flex items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-800 font-bold">
                        #{s.inheritance_code}
                      </span>
                      <Link
                        href={`${cleanBase}/${s.inherited_slug}`}
                        className="font-bold text-sm text-foreground hover:text-primary hover:underline truncate"
                      >
                        {s.store_name}
                      </Link>
                      {s.is_verified && <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />}
                    </div>
                    {locStr && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                        <MapPin className="size-3 shrink-0 text-indigo-500" />
                        <span className="truncate">{locStr}</span>
                      </p>
                    )}
                    <div className="flex items-center gap-3 text-[11px]">
                      <span className="text-emerald-600 font-medium">
                        {stockVal != null ? `${stockVal} available` : s.is_available === false ? "Unavailable" : "Available"}
                      </span>
                      {s.phone && (
                        <a href={`tel:${s.phone}`} className="text-slate-600 hover:text-primary inline-flex items-center gap-1">
                          <Phone className="size-2.5" /> Call
                        </a>
                      )}
                      <span className="text-slate-600 font-medium inline-flex items-center gap-1">
                        • {calcDistanceLabel(s)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className="text-base font-bold text-indigo-600">
                      {priceVal != null && Number.isFinite(Number(priceVal)) && Number(priceVal) > 0
                        ? `₹${Number(priceVal).toLocaleString("en-IN")}`
                        : "Enquire"}
                    </div>
                    <Link
                      href={`${cleanBase}/${s.inherited_slug}`}
                      className="inline-block text-[11px] text-primary font-semibold hover:underline"
                    >
                      View Offer →
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
