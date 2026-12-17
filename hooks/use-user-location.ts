"use client";

import { useEffect, useState, useCallback } from "react";
import {
  detectLocationDetails,
  resolveCountryFromLocation,
  readStoredUserCoords,
  writeStoredUserCoords,
  ALL_AVAILABLE_LOCATIONS,
  type GeoCoords,
} from "@/lib/utils/geo-location";
import { getCatalogCountryMeta } from "@/lib/config/country-config";
import { toast } from "sonner";

const STORAGE_KEY_LOCATION = "edubird_user_location";
const STORAGE_KEY_DETECTED = "edubird_location_detected";
const STORAGE_KEY_PROMPTED = "edubird_location_prompted";

export function useUserLocation() {
  const [location, setLocationState] = useState<string>("All Locations");
  const [coords, setCoordsState] = useState<GeoCoords | null>(null);
  const [isDetected, setIsDetected] = useState<boolean>(false);
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [showPrompt, setShowPrompt] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(false);

  // Initialize from localStorage on mount
  useEffect(() => {
    setMounted(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const savedLoc = localStorage.getItem(STORAGE_KEY_LOCATION);
      const savedDet = localStorage.getItem(STORAGE_KEY_DETECTED) === "true";
      const hasPrompted = localStorage.getItem(STORAGE_KEY_PROMPTED) === "true";
      const savedCoords = readStoredUserCoords();
      if (savedCoords) {
        setCoordsState(savedCoords);
      }

      if (savedLoc) {
        setLocationState(savedLoc);
        setIsDetected(savedDet);
      } else if (!hasPrompted) {
        // Automatically show permission request banner after short delay on first visit
        timer = setTimeout(() => {
          setShowPrompt(true);
        }, 1200);
      }
    } catch {
      // Ignore localStorage security errors in sandbox
    }

    const handleSync = (e: any) => {
      if (e?.detail?.location !== undefined) {
        setLocationState(e.detail.location);
        setIsDetected(Boolean(e.detail.detected));
      }
      if (e?.detail?.coords !== undefined) {
        setCoordsState(e.detail.coords || null);
      }
    };
    const handleStorage = () => {
      try {
        const savedLoc = localStorage.getItem(STORAGE_KEY_LOCATION);
        if (savedLoc) setLocationState(savedLoc);
        setCoordsState(readStoredUserCoords());
      } catch {}
    };
    window.addEventListener("edubird-location-change", handleSync);
    window.addEventListener("storage", handleStorage);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("edubird-location-change", handleSync);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setLocation = useCallback(
    (
      newLoc: string,
      detected: boolean = false,
      explicitCountryCode?: string | null,
      nextCoords?: GeoCoords | null
    ) => {
      setLocationState(newLoc);
      setIsDetected(detected);
      setShowPrompt(false);

      const isClearing = !newLoc || newLoc.trim().toLowerCase() === "all locations";
      let resolvedCoords = nextCoords;
      if (isClearing && nextCoords === undefined) {
        resolvedCoords = null;
      }

      if (resolvedCoords !== undefined) {
        setCoordsState(resolvedCoords);
        writeStoredUserCoords(resolvedCoords);
      }

      // Auto-resolve country and currency from location name or explicit country
      const targetCountry = (explicitCountryCode || resolveCountryFromLocation(newLoc) || "").trim().toUpperCase();

      try {
        localStorage.setItem(STORAGE_KEY_LOCATION, newLoc);
        localStorage.setItem(STORAGE_KEY_DETECTED, String(detected));
        localStorage.setItem(STORAGE_KEY_PROMPTED, "true");

        if (targetCountry) {
          localStorage.setItem("edubird_user_country", targetCountry);
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("edubird-country-change", {
                detail: { countryCode: targetCountry },
              })
            );
          }
        }

        if (typeof window !== "undefined") {
          const effectiveCoords =
            resolvedCoords !== undefined ? resolvedCoords : readStoredUserCoords();
          window.dispatchEvent(
            new CustomEvent("edubird-location-change", {
              detail: {
                location: newLoc,
                detected,
                countryCode: targetCountry || undefined,
                coords: effectiveCoords,
              },
            })
          );
        }
      } catch {}
    },
    []
  );

  const requestLocation = useCallback(async (autoPrompt: boolean = false) => {
    if (!navigator.geolocation) {
      if (!autoPrompt) {
        toast.error("Geolocation is not supported by your browser.");
      }
      setShowPrompt(false);
      return;
    }

    setIsDetecting(true);
    try {
      localStorage.setItem(STORAGE_KEY_PROMPTED, "true");
    } catch {}

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        try {
          let exactLabel = "";
          let countryCode = "";
          try {
            const revRes = await fetch(`/api/public/places?action=reverse&lat=${lat}&lng=${lng}`);
            if (revRes.ok) {
              const revJson = await revRes.json();
              exactLabel = revJson?.name || revJson?.locality || revJson?.city || "";
              countryCode = (revJson?.countryCode || "").trim().toUpperCase();
            }
          } catch {}

          if (!exactLabel) {
            const detail = await detectLocationDetails(lat, lng);
            exactLabel = detail.city;
            countryCode = detail.countryCode || "";
          }

          const finalCountryCode = countryCode || resolveCountryFromLocation(exactLabel) || "IN";
          const countryMeta = getCatalogCountryMeta(finalCountryCode);

          setLocation(exactLabel, true, finalCountryCode, { lat, lng });
          toast.success(`Location detected: ${exactLabel} (${countryMeta.flag} ${countryMeta.name})`, {
            description: `Country & currency set to ${countryMeta.currencyCode} (${countryMeta.currencySymbol})`,
          });
        } catch {
          setLocation("Varanasi", true, "IN", { lat, lng });
        } finally {
          setIsDetecting(false);
          setShowPrompt(false);
        }
      },
      (err) => {
        setIsDetecting(false);
        setShowPrompt(false);
        if (!autoPrompt) {
          if (err.code === err.PERMISSION_DENIED) {
            toast.info("Location permission denied. You can select your city manually.");
          } else {
            toast.error("Unable to retrieve your location.");
          }
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  }, [setLocation]);

  const dismissPrompt = useCallback(() => {
    setShowPrompt(false);
    try {
      localStorage.setItem(STORAGE_KEY_PROMPTED, "true");
    } catch {}
  }, []);

  return {
    location: mounted ? location : "All Locations",
    coords: mounted ? coords : null,
    isDetected,
    isDetecting,
    showPrompt,
    setLocation,
    requestLocation,
    dismissPrompt,
    availableLocations: ALL_AVAILABLE_LOCATIONS,
  };
}
