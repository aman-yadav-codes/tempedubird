import { NextResponse } from "next/server";
import { MAJOR_INDIAN_CITIES } from "@/lib/utils/geo-location";

export const dynamic = "force-dynamic";

const GOOGLE_API_KEY =
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
  process.env.GOOGLE_MAPS_API_KEY ||
  "AIzaSyAtKsoYaqKOXMV00f9qLDAgbYYevlxAGsQ";

function normalizeIndianCity(rawCity: string): string {
  const lower = rawCity.trim().toLowerCase();
  if (!lower) return "";
  for (const c of MAJOR_INDIAN_CITIES) {
    if (c.name.toLowerCase() === lower || c.aliases.some((a) => lower.includes(a))) {
      return c.name;
    }
  }
  return rawCity.trim();
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") || "reverse";
    const latStr = url.searchParams.get("lat");
    const lngStr = url.searchParams.get("lng") || url.searchParams.get("lon");

    if (action !== "reverse" || !latStr || !lngStr) {
      return NextResponse.json(
        { success: false, error: "lat and lng are required for reverse geocoding" },
        { status: 400 }
      );
    }

    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ success: false, error: "Invalid coordinates" }, { status: 400 });
    }

    // 1. Primary: Google Geocoding API
    if (GOOGLE_API_KEY) {
      try {
        const gRes = await fetch(
          `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${GOOGLE_API_KEY}`
        );
        const gData = await gRes.json();
        if (gData.status === "OK" && Array.isArray(gData.results) && gData.results.length > 0) {
          const primary = gData.results[0];
          const components: any[] = primary.address_components || [];

          let area = "";
          let subarea = "";
          let city = "";
          let state = "";
          let pincode = "";
          let countryCode = "";
          let countryName = "";

          for (const comp of components) {
            const types: string[] = comp.types || [];
            if (types.includes("sublocality_level_2") || types.includes("neighborhood")) {
              if (!subarea) subarea = comp.long_name;
            }
            if (
              types.includes("sublocality_level_1") ||
              types.includes("sublocality") ||
              types.includes("premise")
            ) {
              if (!area) area = comp.long_name;
            } else if (!area && types.includes("route")) {
              area = comp.long_name;
            }
            if (types.includes("locality")) {
              city = comp.long_name;
            } else if (
              !city &&
              (types.includes("administrative_area_level_2") ||
                types.includes("administrative_area_level_3"))
            ) {
              city = comp.long_name;
            }
            if (types.includes("administrative_area_level_1")) {
              state = comp.long_name;
            }
            if (types.includes("postal_code")) {
              pincode = comp.long_name;
            }
            if (types.includes("country")) {
              countryName = comp.long_name;
              countryCode = (comp.short_name || "").toUpperCase();
            }
          }

          const resolvedArea = area || subarea;
          const cleanCity = countryCode === "IN" || !countryCode ? normalizeIndianCity(city) : city;
          const exactName =
            resolvedArea && cleanCity && resolvedArea.toLowerCase() !== cleanCity.toLowerCase()
              ? `${resolvedArea}, ${cleanCity}`
              : resolvedArea || cleanCity || primary.formatted_address || "";

          return NextResponse.json({
            success: true,
            name: exactName,
            locality: resolvedArea || cleanCity,
            area: resolvedArea,
            city: cleanCity,
            state,
            pincode,
            country: countryName,
            countryCode: countryCode || "IN",
            formatted_address: primary.formatted_address || exactName,
            lat,
            lng,
          });
        }
      } catch (err) {
        console.warn("[Google Reverse Geocode fallback to Nominatim]", err);
      }
    }

    // 2. Fallback: OpenStreetMap Nominatim
    try {
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${lat}&lon=${lng}`,
        { headers: { "User-Agent": "EduBirdPlatform/1.0" } }
      );
      if (nomRes.ok) {
        const nom = await nomRes.json();
        const addr = nom?.address || {};
        const area =
          addr.neighbourhood ||
          addr.suburb ||
          addr.residential ||
          addr.quarter ||
          addr.road ||
          addr.village ||
          "";
        const rawCity =
          addr.city || addr.town || addr.state_district || addr.county || addr.village || "";
        const countryCode = (addr.country_code || "in").toUpperCase();
        const cleanCity = countryCode === "IN" ? normalizeIndianCity(rawCity) : rawCity;
        const exactName =
          area && cleanCity && area.toLowerCase() !== cleanCity.toLowerCase()
            ? `${area}, ${cleanCity}`
            : area || cleanCity || nom?.display_name || "";

        return NextResponse.json({
          success: true,
          name: exactName,
          locality: area || cleanCity,
          area,
          city: cleanCity,
          state: addr.state || "",
          pincode: addr.postcode || "",
          country: addr.country || "",
          countryCode,
          formatted_address: nom?.display_name || exactName,
          lat,
          lng,
        });
      }
    } catch (err) {
      console.error("[Nominatim Reverse Geocode Error]", err);
    }

    return NextResponse.json({ success: false, error: "Reverse geocoding failed" }, { status: 404 });
  } catch (error: any) {
    console.error("[Places Reverse Route Error]", error);
    return NextResponse.json({ success: false, error: error?.message || "Server error" }, { status: 500 });
  }
}
