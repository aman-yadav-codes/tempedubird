"use client";

declare global {
  interface Window {
    google?: any;
    L?: any;
  }
}

import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import { Globe, Loader2, MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type PlaceSuggestion = {
  id: string;
  place_id: string;
  name: string;
  description: string;
  secondary_text?: string;
  area?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;
  lat?: string | number;
  lng?: string | number;
  source?: string;
};

export type PickedLocation = {
  latitude: string;
  longitude: string;
  country: string;
  state: string;
  city: string;
  area: string;
  pincode: string;
  full_address: string;
  formatted_address: string;
  place_id?: string;
};

export type StandardLocationProps = {
  value: PickedLocation | null | undefined;
  onChange: (location: PickedLocation) => void;
  apiKey?: string;
  countryRestriction?: string;
  showStructuredInputs?: boolean;
  showCoordinates?: boolean;
  className?: string;
  layout?: "stacked" | "side-by-side";
};

const DEFAULT_CENTER = {
  lat: 25.3176, // Varanasi / Central India default
  lng: 82.9739,
};

export function GoogleLocationPicker({
  value,
  onChange,
  apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
  countryRestriction = "all",
  showStructuredInputs = true,
  showCoordinates = true,
  className = "",
  layout = "side-by-side",
}: StandardLocationProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const suppressAutocompleteRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [googleError, setGoogleError] = useState(false);
  const [leafletReady, setLeafletReady] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);

  // Map instance references
  const mapInstanceRef = useRef<any>(null);
  const markerInstanceRef = useRef<any>(null);
  const isGoogleInstance = useRef(false);

  const latNum = value?.latitude ? parseFloat(String(value.latitude)) : DEFAULT_CENTER.lat;
  const lngNum = value?.longitude ? parseFloat(String(value.longitude)) : DEFAULT_CENTER.lng;

  // 1. Try loading Google Maps if API key is present
  useEffect(() => {
    if (!apiKey) {
      setGoogleError(true);
      return;
    }

    if (typeof window !== "undefined" && typeof window.google?.maps?.Map === "function") {
      setGoogleReady(true);
    } else {
      setGoogleError(true);
    }
  }, [apiKey]);

  // 2. Load Leaflet as reliable fallback / default engine
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ((window as any).L) {
      setLeafletReady(true);
      return;
    }

    if (!document.getElementById("leaflet-css")) {
      const link = document.createElement("link");
      link.id = "leaflet-css";
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }

    if (!document.getElementById("leaflet-js")) {
      const script = document.createElement("script");
      script.id = "leaflet-js";
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.onload = () => setLeafletReady(true);
      document.head.appendChild(script);
    } else {
      const interval = setInterval(() => {
        if ((window as any).L) {
          clearInterval(interval);
          setLeafletReady(true);
        }
      }, 100);
      return () => clearInterval(interval);
    }
  }, []);

  // Reverse geocoding helper (OpenStreetMap Nominatim)
  const reverseGeocode = useCallback(
    async (lat: string, lng: string, placeId = "") => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`
        );
        const data = await res.json();
        const address = data?.address || {};

        const area =
          address.suburb ||
          address.neighbourhood ||
          address.residential ||
          address.road ||
          address.quarter ||
          "";
        const city =
          address.city ||
          address.town ||
          address.village ||
          address.state_district ||
          address.county ||
          "";
        const state = address.state || "";
        const country = address.country || value?.country || "India";
        const pincode = address.postcode || "";
        const formatted = data?.display_name || "";

        onChange({
          latitude: lat,
          longitude: lng,
          country,
          state,
          city,
          area,
          pincode,
          full_address: value?.full_address || formatted,
          formatted_address: formatted,
          place_id: placeId || String(data?.place_id || ""),
        });
      } catch {
        onChange({
          latitude: lat,
          longitude: lng,
          country: value?.country || "India",
          state: value?.state || "",
          city: value?.city || "",
          area: value?.area || "",
          pincode: value?.pincode || "",
          full_address: value?.full_address || "",
          formatted_address: value?.formatted_address || "",
          place_id: placeId,
        });
      }
    },
    [onChange, value]
  );

  // Initialize Map Engine (Google Maps or Leaflet)
  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    // A) If Google Maps is available, functional, and no error
    if (
      googleReady &&
      !googleError &&
      typeof window !== "undefined" &&
      typeof window.google?.maps?.Map === "function" &&
      typeof window.google?.maps?.Marker === "function"
    ) {
      try {
        const google = window.google;
        const initialPos = { lat: latNum, lng: lngNum };

        const map = new google.maps.Map(mapRef.current, {
          center: initialPos,
          zoom: value?.latitude && value?.longitude ? 15 : 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });

        const marker = new google.maps.Marker({
          position: initialPos,
          map,
          draggable: true,
          visible: Boolean(value?.latitude && value?.longitude),
        });

        isGoogleInstance.current = true;
        mapInstanceRef.current = map;
        markerInstanceRef.current = marker;

        marker.addListener("dragend", () => {
          const pos = marker.getPosition();
          if (pos) {
            const lat = typeof pos.lat === "function" ? pos.lat().toFixed(4) : Number(pos.lat).toFixed(4);
            const lng = typeof pos.lng === "function" ? pos.lng().toFixed(4) : Number(pos.lng).toFixed(4);
            reverseGeocode(lat, lng);
          }
        });

        map.addListener("click", (e: any) => {
          if (!e.latLng) return;
          const lat = typeof e.latLng.lat === "function" ? e.latLng.lat().toFixed(4) : Number(e.latLng.lat).toFixed(4);
          const lng = typeof e.latLng.lng === "function" ? e.latLng.lng().toFixed(4) : Number(e.latLng.lng).toFixed(4);

          marker.setPosition(e.latLng);
          marker.setVisible(true);
          reverseGeocode(lat, lng);
        });

        setMapLoaded(true);
        return;
      } catch (err) {
        console.warn("Google Maps init failed, falling back to Leaflet:", err);
        setGoogleError(true);
      }
    }

    // B) Leaflet Map Engine
    if (leafletReady) {
      const L = (window as any).L;
      if (!L) return;

      const map = L.map(mapRef.current, {
        center: [latNum, lngNum],
        zoom: value?.latitude && value?.longitude ? 14 : 11,
        zoomControl: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);

      const pinIcon = L.divIcon({
        className: "custom-pin",
        html: `
          <div style="
            width: 32px;
            height: 32px;
            background: #e11d48;
            border: 2.5px solid #ffffff;
            border-radius: 50% 50% 50% 0;
            transform: rotate(-45deg);
            box-shadow: 0 4px 12px rgba(0,0,0,0.4);
            display: flex;
            align-items: center;
            justify-content: center;
          ">
            <div style="width: 10px; height: 10px; background: #ffffff; border-radius: 50%;"></div>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 32],
      });

      if (value?.latitude && value?.longitude) {
        const marker = L.marker([latNum, lngNum], { icon: pinIcon, draggable: true }).addTo(map);
        markerInstanceRef.current = marker;

        marker.on("dragend", (e: any) => {
          const pos = e.target.getLatLng();
          reverseGeocode(pos.lat.toFixed(4), pos.lng.toFixed(4));
        });
      }

      map.on("click", (e: any) => {
        const lat = e.latlng.lat.toFixed(4);
        const lng = e.latlng.lng.toFixed(4);

        if (markerInstanceRef.current) {
          markerInstanceRef.current.setLatLng(e.latlng);
        } else {
          const marker = L.marker(e.latlng, { icon: pinIcon, draggable: true }).addTo(map);
          markerInstanceRef.current = marker;

          marker.on("dragend", (ev: any) => {
            const p = ev.target.getLatLng();
            reverseGeocode(p.lat.toFixed(4), p.lng.toFixed(4));
          });
        }

        reverseGeocode(lat, lng);
      });

      isGoogleInstance.current = false;
      mapInstanceRef.current = map;
      setMapLoaded(true);

      // Invalidate size after layout settles to prevent duplicate/tiled rendering in modals
      const initTimer = setTimeout(() => {
        try {
          map.invalidateSize();
        } catch {}
      }, 200);

      let resizeObserver = null;
      if (typeof ResizeObserver !== "undefined" && mapRef.current) {
        resizeObserver = new ResizeObserver(() => {
          try {
            map.invalidateSize();
          } catch {}
        });
        resizeObserver.observe(mapRef.current);
      }

      return () => {
        clearTimeout(initTimer);
        resizeObserver?.disconnect();
        map.remove();
        mapInstanceRef.current = null;
        markerInstanceRef.current = null;
      };
    }
  }, [googleReady, googleError, leafletReady, latNum, lngNum, reverseGeocode, value?.latitude, value?.longitude]);

  // Sync marker position when coordinates change externally
  useEffect(() => {
    if (!mapInstanceRef.current || !value?.latitude || !value?.longitude) return;
    const lat = parseFloat(String(value.latitude));
    const lng = parseFloat(String(value.longitude));
    if (isNaN(lat) || isNaN(lng)) return;

    if (isGoogleInstance.current && window.google?.maps) {
      const pos = { lat, lng };
      markerInstanceRef.current?.setPosition(pos);
      markerInstanceRef.current?.setVisible(true);
      mapInstanceRef.current?.panTo(pos);
    } else {
      mapInstanceRef.current?.panTo([lat, lng]);
      if (markerInstanceRef.current) {
        markerInstanceRef.current.setLatLng([lat, lng]);
      }
    }
  }, [value?.latitude, value?.longitude]);

  const moveMapPin = useCallback((latStr: string, lngStr: string) => {
    const latNumParsed = parseFloat(latStr);
    const lngNumParsed = parseFloat(lngStr);
    if (isNaN(latNumParsed) || isNaN(lngNumParsed) || !mapInstanceRef.current) return;

    if (isGoogleInstance.current && typeof mapInstanceRef.current.panTo === "function") {
      const pos = { lat: latNumParsed, lng: lngNumParsed };
      mapInstanceRef.current.panTo(pos);
      mapInstanceRef.current.setZoom(15);
      markerInstanceRef.current?.setPosition(pos);
      markerInstanceRef.current?.setVisible(true);
    } else if ((window as any).L) {
      const L = (window as any).L;
      mapInstanceRef.current.panTo([latNumParsed, lngNumParsed]);
      mapInstanceRef.current.setZoom(15);

      if (markerInstanceRef.current) {
        markerInstanceRef.current.setLatLng([latNumParsed, lngNumParsed]);
      } else {
        const pinIcon = L.divIcon({
          className: "custom-pin",
          html: `
            <div style="
              width: 32px;
              height: 32px;
              background: #e11d48;
              border: 2.5px solid #ffffff;
              border-radius: 50% 50% 50% 0;
              transform: rotate(-45deg);
              box-shadow: 0 4px 12px rgba(0,0,0,0.4);
              display: flex;
              align-items: center;
              justify-content: center;
            ">
              <div style="width: 10px; height: 10px; background: #ffffff; border-radius: 50%;"></div>
            </div>
          `,
          iconSize: [32, 32],
          iconAnchor: [16, 32],
        });
        const marker = L.marker([latNumParsed, lngNumParsed], {
          icon: pinIcon,
          draggable: true,
        }).addTo(mapInstanceRef.current);
        markerInstanceRef.current = marker;
      }
    }
  }, []);

  // Close Google suggestions on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch debounced Google Places suggestions while typing
  useEffect(() => {
    if (suppressAutocompleteRef.current) {
      suppressAutocompleteRef.current = false;
      return;
    }

    const q = searchQuery.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoadingSuggestions(true);
      try {
        const res = await fetch(
          `/api/public/places/autocomplete?input=${encodeURIComponent(q)}&country=${encodeURIComponent(
            countryRestriction || "all"
          )}`,
          { signal: controller.signal }
        );
        const data = await res.json();
        const preds = Array.isArray(data?.predictions) ? data.predictions : [];
        setSuggestions(preds);
        setShowSuggestions(preds.length > 0);
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setSuggestions([]);
        }
      } finally {
        setLoadingSuggestions(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, countryRestriction]);

  const handleSelectSuggestion = async (item: PlaceSuggestion) => {
    suppressAutocompleteRef.current = true;
    setSearchQuery(item.description || item.name);
    setShowSuggestions(false);
    setSearching(true);

    try {
      let resolved: {
        lat?: number | string;
        lng?: number | string;
        country?: string;
        state?: string;
        city?: string;
        area?: string;
        pincode?: string;
        formatted_address?: string;
      } | null = null;

      if (item.source !== "nominatim" && item.place_id) {
        try {
          const detailRes = await fetch(
            `/api/public/places/autocomplete?action=details&place_id=${encodeURIComponent(item.place_id)}`
          );
          if (detailRes.ok) {
            const detailData = await detailRes.json();
            if (detailData?.success && detailData.lat != null && detailData.lng != null) {
              resolved = detailData;
            }
          }
        } catch (err) {
          console.warn("Place details lookup failed", err);
        }
      }

      // Nominatim fallback if Google details were unavailable or suggestion came from Nominatim
      if (!resolved && item.lat != null && item.lng != null) {
        resolved = {
          lat: item.lat,
          lng: item.lng,
          country: item.country,
          state: item.state,
          city: item.city,
          area: item.area,
          pincode: item.pincode,
          formatted_address: item.description,
        };
      }

      if (resolved && resolved.lat != null && resolved.lng != null) {
        const lat = parseFloat(String(resolved.lat)).toFixed(4);
        const lng = parseFloat(String(resolved.lng)).toFixed(4);
        moveMapPin(lat, lng);

        let area = resolved.area || item.area || "";
        let city = resolved.city || item.city || "";
        let state = resolved.state || item.state || "";
        let country = resolved.country || item.country || value?.country || "India";
        let pincode = resolved.pincode || item.pincode || "";
        let fullAddress = resolved.formatted_address || item.description || value?.full_address || "";

        // Enrich missing area / pincode via Nominatim reverse lookup when needed
        if (!area || !pincode || !city) {
          try {
            const revRes = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`
            );
            const revData = await revRes.json();
            const addr = revData?.address || {};
            if (!area) {
              area = addr.suburb || addr.neighbourhood || addr.residential || addr.road || addr.quarter || "";
            }
            if (!city) {
              city = addr.city || addr.town || addr.village || addr.state_district || addr.county || "";
            }
            if (!state) state = addr.state || "";
            if (!country) country = addr.country || "India";
            if (!pincode) pincode = addr.postcode || "";
          } catch {
            // Non-blocking enrichment
          }
        }

        if (!area && item.name && item.name !== city && item.name !== state && item.name !== country) {
          area = item.name;
        }

        onChange({
          latitude: lat,
          longitude: lng,
          country,
          state,
          city,
          area,
          pincode,
          full_address: fullAddress,
          formatted_address: fullAddress,
          place_id: item.place_id || "",
        });
      }
    } catch (err) {
      console.error("Failed to select place suggestion", err);
    } finally {
      setSearching(false);
    }
  };

  // Search Address / Landmark
  const handleSearchSubmit = async (e?: React.FormEvent | React.KeyboardEvent) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    if (!searchQuery.trim()) return;

    if (suggestions.length > 0 && showSuggestions) {
      await handleSelectSuggestion(suggestions[0]);
      return;
    }

    setShowSuggestions(false);
    setSearching(true);
    try {
      const acRes = await fetch(
        `/api/public/places/autocomplete?input=${encodeURIComponent(
          searchQuery.trim()
        )}&country=${encodeURIComponent(countryRestriction || "all")}`
      );
      const acData = await acRes.json();
      if (Array.isArray(acData?.predictions) && acData.predictions.length > 0) {
        setSearching(false);
        await handleSelectSuggestion(acData.predictions[0]);
        return;
      }

      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          searchQuery.trim()
        )}&limit=1&addressdetails=1`
      );
      const data = await res.json();
      if (data && data.length > 0) {
        const item = data[0];
        const lat = parseFloat(item.lat).toFixed(4);
        const lng = parseFloat(item.lon).toFixed(4);
        moveMapPin(lat, lng);

        const address = item.address || {};
        const area =
          address.suburb ||
          address.neighbourhood ||
          address.residential ||
          address.road ||
          address.quarter ||
          "";
        const city =
          address.city ||
          address.town ||
          address.village ||
          address.state_district ||
          address.county ||
          "";
        const state = address.state || "";
        const country = address.country || value?.country || "India";
        const pincode = address.postcode || "";

        onChange({
          latitude: lat,
          longitude: lng,
          country,
          state,
          city,
          area,
          pincode,
          full_address: item.display_name || value?.full_address || "",
          formatted_address: item.display_name || "",
          place_id: String(item.place_id || ""),
        });
      }
    } catch (err) {
      console.error("Geocoding failed", err);
    } finally {
      setSearching(false);
    }
  };

  const handleFieldChange = (field: keyof PickedLocation, val: string) => {
    onChange({
      latitude: value?.latitude || "",
      longitude: value?.longitude || "",
      country: value?.country || "India",
      state: value?.state || "",
      city: value?.city || "",
      area: value?.area || "",
      pincode: value?.pincode || "",
      full_address: value?.full_address || "",
      formatted_address: value?.formatted_address || "",
      place_id: value?.place_id || "",
      [field]: val,
    });
  };

  const isSideBySide = layout === "side-by-side";

  return (
    <div className={`space-y-3.5 ${className}`}>
      {/* Standard Header */}
      <div className="flex items-center justify-between">
        <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-rose-600 shrink-0" />
          <span>Address & Map Pin Location</span>
        </Label>
        <span className="text-[11px] text-muted-foreground">Select on map or search address</span>
      </div>

      <div className={isSideBySide ? "grid grid-cols-1 sm:grid-cols-2 gap-4 items-start" : "space-y-3"}>
        {/* Map Surface (Left Column in side-by-side layout) */}
        <div className="space-y-2">
          <div className="relative">
            <div className={`relative rounded-2xl overflow-hidden border border-border/80 shadow-xs ${isSideBySide ? "h-[250px] sm:h-[285px]" : "h-64"} bg-muted/30`}>
              <div ref={mapRef} className="w-full h-full z-0 cursor-crosshair" />

              {!mapLoaded && (
                <div className="absolute inset-0 bg-background/80 backdrop-blur-xs flex items-center justify-center gap-2 z-10">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <span className="text-xs font-semibold text-muted-foreground">Loading interactive map...</span>
                </div>
              )}
            </div>

            {/* Floating Google Places Search & Dropdown (outside map overflow-hidden) */}
            <div
              ref={searchContainerRef}
              className={`absolute left-3 right-3 top-3 z-[600] ${isSideBySide ? "sm:left-3 sm:right-3 max-w-[320px]" : "sm:left-4 sm:right-auto sm:w-[380px]"}`}
            >
              <div className="flex items-center shadow-lg rounded-xl overflow-hidden border bg-white dark:bg-slate-900">
                <div className="pl-3 text-muted-foreground">
                  {searching || loadingSuggestions ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  ) : (
                    <Search className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => {
                    if (suggestions.length > 0) setShowSuggestions(true);
                  }}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSearchSubmit(e);
                    } else if (e.key === "Escape") {
                      setShowSuggestions(false);
                    }
                  }}
                  placeholder="Search location..."
                  className="w-full pl-2.5 pr-3 py-2 text-xs bg-transparent text-foreground outline-none font-medium placeholder:text-muted-foreground/70"
                />
              </div>

              {showSuggestions && suggestions.length > 0 && (
                <div className="mt-1.5 rounded-xl border bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
                  <div className="flex items-center justify-between px-3 py-1.5 border-b bg-muted/30">
                    <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-600">
                      <Globe className="h-3 w-3" />
                      Worldwide Suggestions
                    </span>
                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                      {suggestions[0]?.source === "nominatim" ? "OpenStreetMap" : "Google Places"}
                    </span>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-border/50">
                    {suggestions.map((item) => (
                      <button
                        key={item.id || item.place_id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleSelectSuggestion(item);
                        }}
                        className="w-full flex items-start gap-2.5 px-3 py-2 text-left hover:bg-muted/60 transition-colors cursor-pointer"
                      >
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 border border-amber-200/70">
                          <MapPin className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-foreground truncate">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {item.secondary_text || item.description}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Location Info Banner */}
          {value?.latitude && value?.longitude ? (
            <div className="flex items-center gap-2 p-2.5 rounded-xl border bg-muted/20 text-xs text-foreground">
              <MapPin className="h-4 w-4 text-rose-600 shrink-0" />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 flex-1">
                <span className="font-bold text-foreground truncate">
                  {[value.area, value.city, value.state, value.country].filter(Boolean).join(", ") || "Pinned Location"}
                </span>
                <span className="text-[11px] font-mono text-muted-foreground">
                  ({value.latitude}, {value.longitude})
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 p-2.5 rounded-xl border border-dashed text-xs text-muted-foreground bg-muted/10">
              <MapPin className="h-4 w-4 text-muted-foreground/60 shrink-0" />
              <span>Pick a location from search or the map.</span>
            </div>
          )}
        </div>

        {/* Structured Address Fields (Right Column in side-by-side layout) */}
        {showStructuredInputs && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground font-medium">Country</Label>
                <Input
                  value={value?.country || ""}
                  onChange={(e) => handleFieldChange("country", e.target.value)}
                  placeholder="e.g. India"
                  className="text-xs h-9 bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground font-medium">State</Label>
                <Input
                  value={value?.state || ""}
                  onChange={(e) => handleFieldChange("state", e.target.value)}
                  placeholder="e.g. Uttar Pradesh"
                  className="text-xs h-9 bg-background"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground font-medium">City *</Label>
                <Input
                  value={value?.city || ""}
                  onChange={(e) => handleFieldChange("city", e.target.value)}
                  placeholder="e.g. Varanasi, Delhi"
                  className="text-xs h-9 bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground font-medium">Pincode</Label>
                <Input
                  value={value?.pincode || ""}
                  onChange={(e) => handleFieldChange("pincode", e.target.value)}
                  placeholder="e.g. 221005"
                  className="text-xs h-9 font-mono bg-background"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground font-medium">Area / Locality</Label>
              <Input
                value={value?.area || ""}
                onChange={(e) => handleFieldChange("area", e.target.value)}
                placeholder="e.g. Lanka, Mahmoorganj"
                className="text-xs h-9 bg-background"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground font-medium">Full Street Address & Landmark</Label>
              <Input
                value={value?.full_address || value?.formatted_address || ""}
                onChange={(e) => handleFieldChange("full_address", e.target.value)}
                placeholder="e.g. Building 4B, Near City Library, University Road"
                className="text-xs h-9 bg-background font-medium"
              />
            </div>

            {showCoordinates && (
              <div className="grid grid-cols-2 gap-3 pt-0.5">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground font-mono">Latitude (auto-filled)</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={value?.latitude || ""}
                    onChange={(e) => handleFieldChange("latitude", e.target.value)}
                    placeholder="e.g. 25.3176"
                    className="text-xs font-mono h-8 bg-muted/20"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground font-mono">Longitude (auto-filled)</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={value?.longitude || ""}
                    onChange={(e) => handleFieldChange("longitude", e.target.value)}
                    placeholder="e.g. 82.9739"
                    className="text-xs font-mono h-8 bg-muted/20"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {apiKey && !googleReady && !googleError && (
        <Script
          id="google-maps-places"
          src={`https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&loading=async`}
          strategy="afterInteractive"
          onReady={() => setGoogleReady(true)}
          onError={() => setGoogleError(true)}
        />
      )}
    </div>
  );
}
