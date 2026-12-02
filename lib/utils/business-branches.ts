import { getCatalogCountryMeta } from "@/lib/config/country-config";
import { resolveCountryFromLocation } from "@/lib/utils/geo-location";

export interface NormalizedBusinessBranch {
  id: string;
  name: string;
  is_main: boolean;
  country_code: string;
  address: string;
  locality: string;
  city: string;
  district: string;
  state: string;
  postal_code: string;
  latitude: string;
  longitude: string;
  map_url: string;
  phone: string;
  whatsapp: string;
  email: string;
  branch_type: string;
  manager_name: string;
}

function cleanStr(val: unknown): string {
  return typeof val === "string" ? val.trim() : val != null ? String(val).trim() : "";
}

function inferBranchCountryCode(raw: Record<string, unknown>, fallbackCountryCode?: string | null): string {
  const explicit = cleanStr(raw.country_code || raw.countryCode || raw.country).toUpperCase();
  if (explicit && explicit.length <= 3) return explicit;

  const locCandidate = [
    cleanStr(raw.country),
    cleanStr(raw.state),
    cleanStr(raw.city),
    cleanStr(raw.address),
    cleanStr(raw.location_search),
  ]
    .filter(Boolean)
    .join(", ");

  const resolved = locCandidate ? resolveCountryFromLocation(locCandidate) : null;
  if (resolved) return resolved.toUpperCase();

  return cleanStr(fallbackCountryCode || "IN").toUpperCase() || "IN";
}

function normalizeRawBranch(
  raw: Record<string, unknown>,
  idx: number,
  fallbackCountryCode?: string | null
): NormalizedBusinessBranch {
  const isMain = Boolean(raw.is_main ?? raw.is_headquarters ?? raw.is_primary ?? idx === 0);
  const name =
    cleanStr(raw.name || raw.branch_name) ||
    (isMain ? "Main Branch / Head Office" : `Branch ${idx + 1}`);
  const address = cleanStr(raw.address || raw.street_address);
  const locality = cleanStr(raw.locality || raw.area);
  const city = cleanStr(raw.city);
  const district = cleanStr(raw.district);
  const state = cleanStr(raw.state);
  const postalCode = cleanStr(raw.postal_code || raw.pincode || raw.zip);
  const countryCode = inferBranchCountryCode(raw, fallbackCountryCode);

  const phonesArr = Array.isArray(raw.phones) ? raw.phones : [];
  const emailsArr = Array.isArray(raw.emails) ? raw.emails : [];
  const p0 = phonesArr[0] as Record<string, unknown> | string | undefined;
  const e0 = emailsArr[0] as Record<string, unknown> | string | undefined;
  const firstPhone = cleanStr(raw.phone || (typeof p0 === "object" && p0 ? p0.phone : p0));
  const firstEmail = cleanStr(raw.email || (typeof e0 === "object" && e0 ? e0.email : e0));

  return {
    id: cleanStr(raw.id) || `branch-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    name,
    is_main: isMain,
    country_code: countryCode,
    address,
    locality,
    city,
    district,
    state,
    postal_code: postalCode,
    latitude: cleanStr(raw.latitude || raw.lat),
    longitude: cleanStr(raw.longitude || raw.lng),
    map_url: cleanStr(raw.map_url),
    phone: firstPhone,
    whatsapp: cleanStr(raw.whatsapp),
    email: firstEmail,
    branch_type: cleanStr(raw.branch_type) || (isMain ? "Headquarters" : "Branch Office"),
    manager_name: cleanStr(raw.manager_name),
  };
}

function hasAnyLocationData(b: NormalizedBusinessBranch): boolean {
  return Boolean(b.address || b.city || b.state || b.postal_code || b.locality || (b.latitude && b.longitude));
}

export function normalizeBusinessBranches(
  business: Record<string, unknown> | null | undefined,
  extraBranches?: unknown[]
): NormalizedBusinessBranch[] {
  const fallbackCountry = cleanStr(business?.country_code || "IN").toUpperCase() || "IN";
  const combinedRaw: Record<string, unknown>[] = [];

  if (business?.branches) {
    let parsed: unknown = business.branches;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        parsed = [];
      }
    }
    if (Array.isArray(parsed)) {
      combinedRaw.push(
        ...parsed.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      );
    }
  }

  if (Array.isArray(extraBranches)) {
    combinedRaw.push(
      ...extraBranches.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    );
  }

  const deduped: NormalizedBusinessBranch[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < combinedRaw.length; i++) {
    const normalized = normalizeRawBranch(combinedRaw[i], i, fallbackCountry);
    if (!hasAnyLocationData(normalized) && !cleanStr(normalized.name)) continue;

    const dedupKey = [
      normalized.country_code.toLowerCase(),
      normalized.city.toLowerCase(),
      normalized.state.toLowerCase(),
      normalized.address.toLowerCase(),
      normalized.name.toLowerCase(),
    ].join("|");

    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    deduped.push(normalized);
  }

  if (business) {
    const mainFromBusiness = normalizeRawBranch(
      {
        id: "main-office",
        name: "Main Branch / Head Office",
        is_main: true,
        country_code: business.country_code || fallbackCountry,
        address: business.address,
        locality: business.locality,
        city: business.city,
        district: business.district,
        state: business.state,
        postal_code: business.postal_code,
        latitude: business.latitude,
        longitude: business.longitude,
        phone: business.phone || business.owner_phone,
        whatsapp: business.whatsapp || business.owner_whatsapp,
        email: business.email || business.owner_email,
      },
      0,
      fallbackCountry
    );

    if (deduped.length === 0) {
      if (hasAnyLocationData(mainFromBusiness)) {
        deduped.push(mainFromBusiness);
      }
    } else if (hasAnyLocationData(mainFromBusiness)) {
      const alreadyHasMainLocation = deduped.some(
        (b) =>
          b.country_code === mainFromBusiness.country_code &&
          ((b.city && mainFromBusiness.city && b.city.toLowerCase() === mainFromBusiness.city.toLowerCase()) ||
            (b.address && mainFromBusiness.address && b.address.toLowerCase() === mainFromBusiness.address.toLowerCase()))
      );
      if (!alreadyHasMainLocation) {
        deduped.unshift(mainFromBusiness);
      }
    }
  }

  // Sort primary first while keeping order
  return deduped.sort((a, b) => Number(b.is_main) - Number(a.is_main));
}

export function formatBranchAddress(
  branch: Partial<NormalizedBusinessBranch> | null | undefined,
  includeCountry = true
): string {
  if (!branch) return "";
  const parts = [
    branch.address,
    branch.locality,
    branch.city,
    branch.district && branch.district.toLowerCase() !== (branch.city || "").toLowerCase()
      ? branch.district
      : "",
    branch.state,
    branch.postal_code,
  ]
    .map((p) => (typeof p === "string" ? p.trim() : ""))
    .filter(Boolean);

  if (includeCountry && branch.country_code) {
    const meta = getCatalogCountryMeta(branch.country_code);
    const countryName = meta?.name || branch.country_code;
    const joinedLower = parts.join(", ").toLowerCase();
    if (countryName && !joinedLower.includes(countryName.toLowerCase())) {
      parts.push(countryName);
    }
  }

  return parts.join(", ");
}

export function buildBranchMapsUrl(
  branch: Partial<NormalizedBusinessBranch> | null | undefined,
  businessName: string,
  fallbackAddress?: string
): string {
  if (branch?.map_url && /^https?:\/\//i.test(branch.map_url)) {
    return branch.map_url;
  }
  const lat = cleanStr(branch?.latitude);
  const lng = cleanStr(branch?.longitude);
  if (lat && lng && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng))) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  }
  const addr = formatBranchAddress(branch, true) || cleanStr(fallbackAddress);
  const query = [businessName, addr].filter(Boolean).join(" ").trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || businessName || "Location")}`;
}

export function pickBranchForContext(
  branches: NormalizedBusinessBranch[],
  opts?: {
    countryCode?: string | null;
    city?: string | null;
    location?: string | null;
    state?: string | null;
    branchId?: string | null;
  }
): NormalizedBusinessBranch | null {
  if (!branches || branches.length === 0) return null;

  if (opts?.branchId) {
    const exact = branches.find((b) => b.id === opts.branchId);
    if (exact) return exact;
  }

  const targetCountry = cleanStr(opts?.countryCode).toUpperCase();
  const cityToken = cleanStr(opts?.city || opts?.location).toLowerCase();
  const stateToken = cleanStr(opts?.state).toLowerCase();

  let bestBranch: NormalizedBusinessBranch | null = null;
  let bestScore = -1;

  for (const branch of branches) {
    let score = 0;

    if (targetCountry && targetCountry !== "ALL") {
      if (branch.country_code.toUpperCase() === targetCountry) {
        score += 100;
      }
    }

    if (cityToken && cityToken !== "all locations" && cityToken !== "all") {
      const hay = [branch.city, branch.locality, branch.address, branch.district, branch.state, branch.name]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (branch.city.toLowerCase() === cityToken) {
        score += 60;
      } else if (hay.includes(cityToken)) {
        score += 40;
      }
    }

    if (stateToken) {
      if (branch.state.toLowerCase().includes(stateToken)) {
        score += 30;
      }
    }

    if (branch.is_main) {
      score += 5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestBranch = branch;
    }
  }

  return bestBranch || branches[0];
}
