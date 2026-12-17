"use client";

import React, { useEffect, useRef, useState } from "react";
import { BookmarkPlus, Check, Loader2, LocateFixed, MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthStore } from "@/store";
import { toast } from "sonner";

interface PlaceSuggestion {
  id: string;
  place_id: string;
  name: string;
  description: string;
  secondary_text?: string;
  area?: string;
  city?: string;
  pincode?: string;
  source?: string;
}

interface SavedAddress {
  id: number;
  label: string;
  address_line: string;
  city?: string | null;
  postal_code?: string | null;
  is_default?: boolean;
}

interface CompactDeliveryAddressFieldProps {
  label: string;
  address: string;
  city: string;
  postalCode: string;
  onAddressChange: (val: string) => void;
  onCityChange: (val: string) => void;
  onPostalCodeChange: (val: string) => void;
  required?: boolean;
}

export function CompactDeliveryAddressField({
  label,
  address,
  city,
  postalCode,
  onAddressChange,
  onCityChange,
  onPostalCodeChange,
  required = true,
}: CompactDeliveryAddressFieldProps) {
  const { user, accessToken } = useAuthStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const isUserTypingRef = useRef(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [locating, setLocating] = useState(false);

  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedSavedId, setSelectedSavedId] = useState<string>("");
  const [savingAddress, setSavingAddress] = useState(false);
  const [saveDetailAddress, setSaveDetailAddress] = useState("");
  const [saveLabel, setSaveLabel] = useState("");
  const [showSaveTagPrompt, setShowSaveTagPrompt] = useState(false);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Load user's saved addresses for 1-click checkout selection
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const headers: Record<string, string> = {};
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    fetch("/api/user/addresses", { headers })
      .then((res) => res.json())
      .then((data) => {
        if (!active || !Array.isArray(data?.addresses)) return;
        setSavedAddresses(data.addresses);
        if (!address.trim() && data.addresses.length > 0) {
          const def =
            data.addresses.find((a: SavedAddress) => a.is_default) || data.addresses[0];
          isUserTypingRef.current = false;
          setSelectedSavedId(String(def.id));
          onAddressChange(def.address_line);
          if (def.city) onCityChange(def.city);
          if (def.postal_code) onPostalCodeChange(def.postal_code);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [user?.id, accessToken]);

  // Only fetch Google Places / Nominatim suggestions while the user is actively typing
  useEffect(() => {
    if (!isUserTypingRef.current) {
      return;
    }
    const q = address.trim();
    if (q.length < 3) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const timer = setTimeout(async () => {
      if (!isUserTypingRef.current) return;
      setLoadingSuggestions(true);
      try {
        const res = await fetch(
          `/api/public/places/autocomplete?input=${encodeURIComponent(q)}&country=all`
        );
        const data = await res.json();
        if (isUserTypingRef.current && Array.isArray(data?.predictions) && data.predictions.length > 0) {
          setSuggestions(data.predictions);
          setShowSuggestions(true);
        } else {
          setSuggestions([]);
          setShowSuggestions(false);
        }
      } catch {
        setSuggestions([]);
        setShowSuggestions(false);
      } finally {
        setLoadingSuggestions(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [address]);

  const handleSelectSuggestion = async (s: PlaceSuggestion) => {
    isUserTypingRef.current = false;
    setShowSuggestions(false);
    setSuggestions([]);
    setSelectedSavedId("");

    if (s.source === "nominatim") {
      onAddressChange(s.description || s.name);
      if (s.city) onCityChange(s.city);
      if (s.pincode) onPostalCodeChange(s.pincode);
      return;
    }

    onAddressChange(s.description || s.name);
    try {
      const res = await fetch(
        `/api/public/places/autocomplete?action=details&place_id=${encodeURIComponent(s.place_id)}`
      );
      const details = await res.json();
      if (details?.success) {
        isUserTypingRef.current = false;
        setShowSuggestions(false);
        setSuggestions([]);
        if (details.formatted_address) onAddressChange(details.formatted_address);
        if (details.city) onCityChange(details.city);
        if (details.pincode) onPostalCodeChange(details.pincode);
      }
    } catch {
      // Keep description if details lookup fails
    }
  };

  const handleUseCurrentLocation = () => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser.");
      return;
    }
    isUserTypingRef.current = false;
    setShowSuggestions(false);
    setSuggestions([]);
    setSelectedSavedId("");
    setLocating(true);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`
          );
          if (res.ok) {
            const data = await res.json();
            const addr = data.address || {};
            const streetParts = [
              addr.house_number,
              addr.road,
              addr.suburb || addr.neighbourhood || addr.quarter,
            ].filter(Boolean);
            const resolvedCity =
              addr.city || addr.town || addr.village || addr.state_district || addr.county || "";
            const resolvedState = addr.state || "";
            const resolvedPin = addr.postcode || "";
            const fullParts = [
              ...streetParts,
              resolvedCity,
              resolvedState,
              resolvedPin,
            ].filter(Boolean);
            const resolvedAddress =
              data.display_name ||
              (fullParts.length > 0
                ? fullParts.join(", ")
                : `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);

            isUserTypingRef.current = false;
            setShowSuggestions(false);
            setSuggestions([]);
            onAddressChange(resolvedAddress);
            onCityChange(resolvedCity);
            onPostalCodeChange(resolvedPin);
            toast.success("Current location applied to address.");
          } else {
            throw new Error("Reverse lookup failed");
          }
        } catch {
          isUserTypingRef.current = false;
          setShowSuggestions(false);
          setSuggestions([]);
          onAddressChange(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
          toast.success("Coordinates applied. You can add landmark details.");
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          toast.error("Location permission denied. Please allow access or search your address.");
        } else {
          toast.error("Unable to fetch current location. Please type your address.");
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSelectSavedAddress = (idStr: string) => {
    setSelectedSavedId(idStr);
    isUserTypingRef.current = false;
    setShowSuggestions(false);
    setSuggestions([]);
    if (!idStr) return;
    if (idStr === "__new__") {
      onAddressChange("");
      onCityChange("");
      onPostalCodeChange("");
      setShowSaveTagPrompt(true);
      return;
    }
    const found = savedAddresses.find((a) => String(a.id) === idStr);
    if (found) {
      onAddressChange(found.address_line);
      onCityChange(found.city || "");
      onPostalCodeChange(found.postal_code || "");
    }
  };

  const isAlreadySaved = savedAddresses.some(
    (a) => a.address_line.trim().toLowerCase() === address.trim().toLowerCase()
  );

  const handleSaveAddressForFuture = async () => {
    const detailPart = saveDetailAddress.trim();
    const mapPart = address.trim();
    const combinedAddress =
      detailPart && mapPart
        ? `${detailPart}, ${mapPart}`
        : detailPart || mapPart;

    if (!combinedAddress || combinedAddress.length < 4) {
      toast.error("Please enter your flat/house details or search a location first.");
      return;
    }
    if (!user?.id) {
      toast.error("Please sign in to save addresses.");
      return;
    }
    setSavingAddress(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const res = await fetch("/api/user/addresses", {
        method: "POST",
        headers,
        body: JSON.stringify({
          label: saveLabel.trim() || "Home",
          address: combinedAddress,
          city: city.trim() || null,
          postalCode: postalCode.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.address) {
        throw new Error(data?.error || "Failed to save address");
      }
      setSavedAddresses((prev) => {
        const filtered = prev.filter((a) => a.id !== data.address.id);
        return [data.address, ...filtered];
      });
      setSelectedSavedId(String(data.address.id));
      onAddressChange(data.address.address_line || combinedAddress);
      setSaveDetailAddress("");
      setSaveLabel("");
      setShowSaveTagPrompt(false);
      toast.success(`Saved as "${data.address.label}" for future orders!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not save address");
    } finally {
      setSavingAddress(false);
    }
  };

  return (
    <div ref={containerRef} className="space-y-1.5 p-2.5 bg-muted/30 rounded-xl border relative">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-[11px] font-bold text-foreground">{label}</Label>

        <div className="flex items-center gap-1.5">
          {savedAddresses.length > 0 && (
            <select
              value={selectedSavedId}
              onChange={(e) => handleSelectSavedAddress(e.target.value)}
              className="h-6 rounded-md border border-input bg-background px-2 text-[11px] font-medium text-foreground max-w-[190px] outline-none cursor-pointer"
              title="Choose a saved address"
            >
              <option value="">Saved addresses ({savedAddresses.length})</option>
              {savedAddresses.map((sa) => (
                <option key={sa.id} value={String(sa.id)}>
                  {sa.label}: {sa.address_line.slice(0, 32)}{sa.address_line.length > 32 ? "…" : ""}
                </option>
              ))}
              <option value="__new__">+ Add New Address</option>
            </select>
          )}

          {address.trim().length >= 4 && !isAlreadySaved && (
            <button
              type="button"
              onClick={() => setShowSaveTagPrompt((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-500/10 border border-emerald-500/30 rounded-md px-2 h-6 cursor-pointer"
            >
              <BookmarkPlus className="size-3" /> Save Address
            </button>
          )}
        </div>
      </div>

      {showSaveTagPrompt && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 bg-background p-1.5 rounded-lg border text-xs">
          <Input
            placeholder="Actual address (flat / nearby famous)"
            value={saveDetailAddress}
            onChange={(e) => setSaveDetailAddress(e.target.value)}
            className="h-7 text-[11px] flex-1 min-w-0"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <Input
              placeholder="Home"
              value={saveLabel}
              onChange={(e) => setSaveLabel(e.target.value)}
              className="h-7 text-[11px] w-24 sm:w-28"
            />
            <button
              type="button"
              onClick={handleSaveAddressForFuture}
              disabled={savingAddress}
              className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 shrink-0"
            >
              {savingAddress ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
              Save
            </button>
          </div>
        </div>
      )}

      <div className="relative">
        <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          placeholder="Search location or type flat, street, landmark..."
          value={address}
          onChange={(e) => {
            isUserTypingRef.current = true;
            setSelectedSavedId("");
            onAddressChange(e.target.value);
            if (e.target.value.trim().length >= 3) setShowSuggestions(true);
            else setShowSuggestions(false);
          }}
          onFocus={() => {
            if (isUserTypingRef.current && suggestions.length > 0) setShowSuggestions(true);
          }}
          required={required}
          className="text-xs h-8 pl-8 pr-9 bg-background"
        />
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          title="Set My Current Location"
          aria-label="Set My Current Location"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 size-6 rounded-md flex items-center justify-center text-sky-600 hover:bg-sky-500/10 hover:text-sky-700 disabled:opacity-60 cursor-pointer"
        >
          {locating || loadingSuggestions ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <LocateFixed className="size-3.5" />
          )}
        </button>

        {showSuggestions && suggestions.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-lg border bg-popover shadow-lg max-h-40 overflow-y-auto divide-y">
            {suggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleSelectSuggestion(s)}
                className="w-full px-2.5 py-1.5 text-left hover:bg-muted/60 flex items-start gap-2 text-xs cursor-pointer"
              >
                <MapPin className="size-3.5 text-sky-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-medium text-foreground truncate">{s.name}</div>
                  {s.description && (
                    <div className="text-[10px] text-muted-foreground truncate">
                      {s.description}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
