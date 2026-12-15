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
  MapPin,
  Briefcase,
  Package,
  Wrench,
  GraduationCap,
  Home,
  Car,
  Calendar,
  UtensilsCrossed,
  BedDouble,
  Landmark,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/store";
import { toast } from "sonner";

interface Favorite {
  id: number;
  target_type: string;
  entity_id?: string | null;
  title?: string | null;
  subtitle?: string | null;
  image_url?: string | null;
  target_url?: string | null;
  price?: string | null;
  business_id?: number;
  business_slug?: string;
  professional_id?: number;
  professional_slug?: string;
  product_id?: number;
  product_slug?: string;
  service_id?: number;
  service_slug?: string;
  business_name?: string;
  business_city?: string;
  business_type?: string;
  business_logo?: string;
  professional_name?: string;
  professional_city?: string;
  profession_type?: string;
  professional_avatar?: string;
  product_name?: string;
  product_image?: string;
  service_name?: string;
  service_image?: string;
  created_at: string;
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

function getVerticalIcon(type?: string) {
  switch (String(type || "").toLowerCase()) {
    case "professional":
    case "job":
      return <Briefcase className="size-5 text-indigo-500" />;
    case "product":
      return <Package className="size-5 text-rose-500" />;
    case "service":
      return <Wrench className="size-5 text-blue-500" />;
    case "financial":
      return <Landmark className="size-5 text-emerald-600" />;
    case "course":
      return <GraduationCap className="size-5 text-violet-500" />;
    case "property":
      return <Home className="size-5 text-emerald-500" />;
    case "vehicle":
      return <Car className="size-5 text-sky-500" />;
    case "event":
      return <Calendar className="size-5 text-amber-500" />;
    case "dish":
      return <UtensilsCrossed className="size-5 text-orange-500" />;
    case "room":
      return <BedDouble className="size-5 text-indigo-500" />;
    case "places":
      return <MapPin className="size-5 text-teal-500" />;
    default:
      return <Store className="size-5 text-primary" />;
  }
}

export function CustomerFavoritesView() {
  const { accessToken } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  const loadFavorites = useCallback(async () => {
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const res = await fetch("/api/customer/favorites", {
        headers,
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok && json.data) {
        setFavorites(json.data);
      } else {
        setFavorites([]);
      }
    } catch {
      toast.error("Failed to load saved favorites");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  const handleRemove = async (id: number) => {
    try {
      const headers: Record<string, string> = {};
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const res = await fetch(`/api/customer/favorites?id=${id}`, {
        method: "DELETE",
        headers,
      });
      if (res.ok) {
        toast.success("Removed from favorites");
        setFavorites((prev) => prev.filter((f) => f.id !== id));
      } else {
        toast.error("Failed to remove item");
      }
    } catch {
      toast.error("Network error while removing favorite");
    }
  };

  const filtered = favorites.filter((f) => {
    const t = String(f.target_type || "").toLowerCase();
    if (typeFilter !== "all" && t !== typeFilter) return false;
    const q = search.toLowerCase().trim();
    if (!q) return true;
    const name = (
      f.title ||
      f.business_name ||
      f.professional_name ||
      f.product_name ||
      f.service_name ||
      ""
    ).toLowerCase();
    const subtitle = (
      f.subtitle ||
      f.business_city ||
      f.professional_city ||
      ""
    ).toLowerCase();
    return name.includes(q) || subtitle.includes(q) || t.includes(q);
  });

  return (
    <div className="w-full max-w-none p-0 sm:p-2 space-y-4 sm:space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <Heart className="size-5 text-rose-500 fill-rose-500" /> My Saved Favorites
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Quickly access your saved businesses, products, services, courses, jobs, properties, vehicles, events, dishes, and rooms.
        </p>
      </div>

      {/* Search Bar & Vertical Filters */}
      <div className="space-y-3">
        <div className="relative w-full sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Search saved favorites by name, vertical or area..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-xs h-9"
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

      {/* Content */}
      {loading ? (
        <Card className="rounded-xl border shadow-xs py-16 text-center text-xs text-muted-foreground">
          <RefreshCw className="size-5 animate-spin mx-auto mb-2 text-primary" />
          Loading your favorites...
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="rounded-xl border shadow-xs py-16 text-center text-muted-foreground">
          <Heart className="size-10 mx-auto mb-3 opacity-30 text-rose-500" />
          <p className="text-sm font-semibold text-foreground">No saved favorites yet</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
            Click the heart icon on any business, product, service, or listing to save it here for quick access anytime.
          </p>
          <Button asChild size="sm" className="mt-4 text-xs bg-primary text-white">
            <Link href="/explore">Discover Listings</Link>
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 w-full">
          {filtered.map((item) => {
            const title =
              item.title ||
              item.business_name ||
              item.professional_name ||
              item.product_name ||
              item.service_name ||
              "Saved Item";
            const imageSrc =
              item.image_url ||
              item.business_logo ||
              item.professional_avatar ||
              item.product_image ||
              item.service_image ||
              "";
            const showImage = Boolean(imageSrc) && !failedImages[item.id];
            const profileHref =
              item.target_url ||
              (item.business_id
                ? `/business/${item.business_slug || item.business_id}`
                : item.professional_id
                ? `/professional/${item.professional_slug || item.professional_id}`
                : item.product_id
                ? `/products/${item.product_slug || item.product_id}`
                : item.service_id
                ? `/services/${item.service_slug || item.service_id}`
                : "/explore");
            const subText =
              item.subtitle ||
              item.business_name ||
              item.business_city ||
              item.professional_city ||
              "India";

            return (
              <Card key={item.id} className="w-full rounded-xl border shadow-xs hover:shadow-md transition-shadow overflow-hidden">
                <CardContent className="p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2.5 min-w-0">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="size-11 rounded-lg bg-primary/10 border overflow-hidden flex items-center justify-center shrink-0">
                        {showImage ? (
                          <img
                            src={imageSrc}
                            alt={title}
                            className="h-full w-full object-cover"
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                            }
                          />
                        ) : (
                          getVerticalIcon(item.target_type)
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-semibold text-sm text-foreground leading-tight line-clamp-2 break-words">
                          {title}
                        </h3>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5 min-w-0">
                          <MapPin className="size-3 shrink-0" />
                          <span className="truncate">{subText}</span>
                        </div>
                      </div>
                    </div>

                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 shrink-0 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                      onClick={() => void handleRemove(item.id)}
                      title="Remove from favorites"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>

                  <div className="pt-2 border-t flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[11px] capitalize">
                        {item.target_type || "Listing"}
                      </Badge>
                      {item.price && Number(item.price) > 0 && (
                        <span className="font-bold text-foreground">
                          ₹{Number(item.price).toLocaleString()}
                        </span>
                      )}
                    </div>

                    <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1 shrink-0">
                      <Link href={profileHref} target="_blank">
                        <span>View</span>
                        <ExternalLink className="size-3 opacity-60" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
