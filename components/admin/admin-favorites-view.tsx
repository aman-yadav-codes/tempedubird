"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Heart,
  Search,
  RefreshCw,
  Trash2,
  ExternalLink,
  Store,
  Package,
  Wrench,
  Briefcase,
  GraduationCap,
  Home,
  Car,
  Calendar,
  UtensilsCrossed,
  BedDouble,
  MapPin,
  Landmark,
  Users,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/store";
import { toast } from "sonner";

interface AdminFavoriteRecord {
  id: number;
  user_id: number;
  user_name?: string | null;
  user_email?: string | null;
  user_phone?: string | null;
  target_type: string;
  entity_id?: string | null;
  title?: string | null;
  subtitle?: string | null;
  image_url?: string | null;
  target_url?: string | null;
  price?: string | null;
  business_id?: number | null;
  business_name?: string | null;
  business_slug?: string | null;
  business_city?: string | null;
  created_at: string;
}

interface AdminFavoriteStats {
  total: number;
  businesses: number;
  products: number;
  services: number;
  otherVerticals: number;
  uniqueUsers: number;
}

const VERTICAL_FILTERS = [
  { key: "all", label: "All" },
  { key: "business", label: "Businesses" },
  { key: "product", label: "Products" },
  { key: "service", label: "Services" },
  { key: "financial", label: "Financial" },
  { key: "professional", label: "Professionals" },
  { key: "course", label: "Courses" },
  { key: "job", label: "Jobs" },
  { key: "property", label: "Properties" },
  { key: "vehicle", label: "Vehicles" },
  { key: "event", label: "Events" },
  { key: "dish", label: "Dishes" },
  { key: "room", label: "Rooms" },
  { key: "places", label: "Places" },
];

function getVerticalIcon(type: string) {
  switch (type) {
    case "product":
      return <Package className="size-4 text-rose-500" />;
    case "service":
      return <Wrench className="size-4 text-blue-500" />;
    case "financial":
      return <Landmark className="size-4 text-emerald-600" />;
    case "professional":
    case "job":
      return <Briefcase className="size-4 text-indigo-500" />;
    case "course":
      return <GraduationCap className="size-4 text-violet-500" />;
    case "property":
      return <Home className="size-4 text-emerald-500" />;
    case "vehicle":
      return <Car className="size-4 text-sky-500" />;
    case "event":
      return <Calendar className="size-4 text-amber-500" />;
    case "dish":
      return <UtensilsCrossed className="size-4 text-orange-500" />;
    case "room":
      return <BedDouble className="size-4 text-indigo-500" />;
    case "places":
      return <MapPin className="size-4 text-teal-500" />;
    default:
      return <Store className="size-4 text-primary" />;
  }
}

export function AdminFavoritesView() {
  const { accessToken } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<AdminFavoriteRecord[]>([]);
  const [stats, setStats] = useState<AdminFavoriteStats>({
    total: 0,
    businesses: 0,
    products: 0,
    services: 0,
    otherVerticals: 0,
    uniqueUsers: 0,
  });
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  const loadFavorites = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (typeFilter && typeFilter !== "all") qs.set("type", typeFilter);
      if (search.trim()) qs.set("search", search.trim());

      const res = await fetch(`/api/admin/favorites?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to load favorites");
      }
      setRows(json.data || []);
      if (json.stats) {
        setStats(json.stats);
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to load platform favorites");
    } finally {
      setLoading(false);
    }
  }, [accessToken, typeFilter, search]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadFavorites();
    }, 150);
    return () => clearTimeout(t);
  }, [loadFavorites]);

  const handleDelete = async (id: number) => {
    if (!accessToken) return;
    try {
      const res = await fetch(`/api/admin/favorites?id=${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to remove favorite");
        return;
      }
      toast.success("Removed favorite record");
      setRows((prev) => prev.filter((r) => r.id !== id));
    } catch {
      toast.error("Failed to remove favorite record");
    }
  };

  return (
    <div className="w-full max-w-none space-y-5 p-2 sm:p-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
            <Heart className="size-5 text-rose-500 fill-rose-500" />
            Platform & Business Favorites
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track businesses, products, services, and listings favorited by users across all verticals.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void loadFavorites()}
          disabled={loading}
          className="gap-1.5 self-start sm:self-auto text-xs"
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">Total Favorites</div>
            <div className="text-xl font-bold mt-1">{stats.total}</div>
          </CardContent>
        </Card>
        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">Businesses & Places</div>
            <div className="text-xl font-bold mt-1 text-primary">{stats.businesses}</div>
          </CardContent>
        </Card>
        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">Products</div>
            <div className="text-xl font-bold mt-1 text-rose-600">{stats.products}</div>
          </CardContent>
        </Card>
        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">Services & Finance</div>
            <div className="text-xl font-bold mt-1 text-blue-600">{stats.services}</div>
          </CardContent>
        </Card>
        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">Other Verticals</div>
            <div className="text-xl font-bold mt-1 text-violet-600">{stats.otherVerticals}</div>
          </CardContent>
        </Card>
        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
              <Users className="size-3" /> Unique Users
            </div>
            <div className="text-xl font-bold mt-1 text-emerald-600">{stats.uniqueUsers}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3">
        <div className="relative w-full sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item title, store name, user name or email..."
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {VERTICAL_FILTERS.map((v) => (
            <button
              key={v.key}
              type="button"
              onClick={() => setTypeFilter(v.key)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                typeFilter === v.key
                  ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                  : "bg-background text-muted-foreground hover:text-foreground border-border hover:bg-muted/50"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results Table */}
      <Card className="rounded-xl border shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-xs text-muted-foreground">
            <RefreshCw className="size-5 animate-spin mx-auto mb-2 text-primary" />
            Loading favorites across platform...
          </div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-muted-foreground">
            <Heart className="size-10 mx-auto mb-3 opacity-30 text-rose-500" />
            <p className="text-sm font-semibold text-foreground">No favorites found</p>
            <p className="text-xs text-muted-foreground mt-1">
              Favorites saved by users on businesses, products, services, or vertical listings will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 px-4">Item</th>
                  <th className="py-3 px-4">Vertical</th>
                  <th className="py-3 px-4">Business / Store</th>
                  <th className="py-3 px-4">Favorited By</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((row) => {
                  const title = row.title || row.business_name || "Saved Listing";
                  const showImg = Boolean(row.image_url) && !failedImages[row.id];
                  const href =
                    row.target_url ||
                    (row.business_id ? `/business/${row.business_slug || row.business_id}` : "/explore");
                  return (
                    <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <div className="size-10 rounded-lg border bg-muted/40 overflow-hidden flex items-center justify-center shrink-0">
                            {showImg ? (
                              <img
                                src={row.image_url!}
                                alt={title}
                                className="h-full w-full object-cover"
                                onError={() =>
                                  setFailedImages((prev) => ({ ...prev, [row.id]: true }))
                                }
                              />
                            ) : (
                              getVerticalIcon(row.target_type)
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-foreground line-clamp-1">
                              {title}
                            </div>
                            <div className="text-[11px] text-muted-foreground flex items-center gap-2">
                              {row.subtitle && <span className="truncate max-w-[180px]">{row.subtitle}</span>}
                              {row.price && Number(row.price) > 0 && (
                                <span className="font-bold text-foreground">
                                  ₹{Number(row.price).toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <Badge variant="outline" className="capitalize text-[11px] gap-1">
                          {getVerticalIcon(row.target_type)}
                          <span>{row.target_type}</span>
                        </Badge>
                      </td>
                      <td className="py-3 px-4">
                        {row.business_name ? (
                          <div className="space-y-0.5">
                            <div className="font-medium text-foreground">{row.business_name}</div>
                            {row.business_city && (
                              <div className="text-[11px] text-muted-foreground">{row.business_city}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="space-y-0.5">
                          <div className="font-medium text-foreground">
                            {row.user_name || `User #${row.user_id}`}
                          </div>
                          {row.user_email && (
                            <div className="text-[11px] text-muted-foreground">{row.user_email}</div>
                          )}
                          {row.user_phone && (
                            <div className="text-[11px] text-muted-foreground">{row.user_phone}</div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-muted-foreground">
                        {row.created_at
                          ? new Date(row.created_at).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })
                          : "—"}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button asChild size="sm" variant="outline" className="h-7 text-[11px] gap-1">
                            <Link href={href} target="_blank">
                              View <ExternalLink className="size-3" />
                            </Link>
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                            onClick={() => void handleDelete(row.id)}
                            title="Remove favorite"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
