export type CombinableAddressFields = {
  full_address?: string | null;
  formatted_address?: string | null;
  address?: string | null;
  area?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  postal_code?: string | null;
  country?: string | null;
  country_code?: string | null;
};

function expandCountryName(country?: string | null, countryCode?: string | null): string {
  const raw = String(country || "").trim();
  if (raw) {
    const upper = raw.toUpperCase();
    if (upper === "IN") return "India";
    if (upper === "US" || upper === "USA") return "United States";
    if (upper === "ZA") return "South Africa";
    if (upper === "GB" || upper === "UK") return "United Kingdom";
    return raw;
  }
  const code = String(countryCode || "").trim().toUpperCase();
  if (code === "IN") return "India";
  if (code === "US" || code === "USA") return "United States";
  if (code === "ZA") return "South Africa";
  if (code === "GB" || code === "UK") return "United Kingdom";
  return "";
}

/**
 * Combines Full Street Address & Landmark, Area / Locality, City, State,
 * Pincode / Postal Code, and Country into a clean, deduplicated front-end address.
 */
export function formatCombinedAddress(fields: CombinableAddressFields | null | undefined): string {
  if (!fields) return "";

  const streetRaw = fields.full_address || fields.address || fields.formatted_address || "";
  const areaRaw = fields.area || fields.locality || "";
  const cityRaw = fields.city || "";
  const stateRaw = fields.state || "";
  const pincodeRaw = fields.pincode || fields.postal_code || "";
  const countryRaw = expandCountryName(fields.country, fields.country_code);

  const candidates = [streetRaw, areaRaw, cityRaw, stateRaw, pincodeRaw, countryRaw];
  const segments: string[] = [];
  const seen = new Set<string>();

  for (const part of candidates) {
    const trimmedPart = String(part || "").trim();
    if (!trimmedPart) continue;

    // Split comma-separated segments (e.g. a Google formatted_address in full_address)
    // so City/Area/State/Country aren't repeated verbatim.
    for (const token of trimmedPart.split(",")) {
      const cleaned = token.trim().replace(/\s+/g, " ");
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        segments.push(cleaned);
      }
    }
  }

  return segments.join(", ");
}
