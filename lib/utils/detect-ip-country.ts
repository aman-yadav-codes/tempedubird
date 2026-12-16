const HEADER_COUNTRY_KEYS = [
  "cf-ipcountry",
  "x-vercel-ip-country",
  "cloudfront-viewer-country",
  "x-country-code",
  "x-geo-country",
];

const IP_CACHE_TTL_MS = 60 * 60 * 1000;
const ipCountryCache = new Map<string, { code: string; expiresAt: number }>();

function isValidIso2(code: string | null | undefined): code is string {
  if (!code) return false;
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return false;
  if (upper === "XX" || upper === "T1") return false;
  return true;
}

function normalizeClientIp(rawIp: string | null | undefined): string {
  if (!rawIp) return "";
  const first = rawIp.split(",")[0]?.trim() || "";
  return first.replace(/^::ffff:/i, "");
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip) return true;
  const lower = ip.toLowerCase();
  if (
    lower === "::1" ||
    lower === "localhost" ||
    lower.startsWith("127.") ||
    lower.startsWith("10.") ||
    lower.startsWith("192.168.") ||
    lower.startsWith("169.254.") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80")
  ) {
    return true;
  }
  const m = /^172\.(\d{1,3})\./.exec(lower);
  if (m) {
    const oct2 = Number(m[1]);
    if (oct2 >= 16 && oct2 <= 31) return true;
  }
  return false;
}

/**
 * Detect visitor country ISO-2 code from CDN/proxy headers or IP lookup.
 * Falls back safely to "IN" when IP geolocation is unavailable.
 */
export async function detectCountryFromRequestHeaders(
  headerStore: Headers,
  fallbackCode = "IN"
): Promise<string> {
  for (const key of HEADER_COUNTRY_KEYS) {
    const val = headerStore.get(key);
    if (isValidIso2(val)) {
      return val.trim().toUpperCase();
    }
  }

  const candidateIp = normalizeClientIp(
    headerStore.get("cf-connecting-ip") ||
      headerStore.get("x-forwarded-for") ||
      headerStore.get("x-real-ip")
  );
  const publicIp = candidateIp && !isPrivateOrLocalIp(candidateIp) ? candidateIp : "";
  const cacheKey = publicIp || "__self__";
  const now = Date.now();
  const cached = ipCountryCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.code;
  }

  try {
    const endpoint = publicIp
      ? `https://ipwho.is/${encodeURIComponent(publicIp)}?fields=success,country_code`
      : "https://ipwho.is/?fields=success,country_code";
    const res = await fetch(endpoint, {
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });
    if (res.ok) {
      const json = (await res.json()) as { success?: boolean; country_code?: string };
      if (json?.success !== false && isValidIso2(json?.country_code)) {
        const resolved = json.country_code.trim().toUpperCase();
        ipCountryCache.set(cacheKey, { code: resolved, expiresAt: now + IP_CACHE_TTL_MS });
        return resolved;
      }
    }
  } catch {
    // Offline or timeout — fall back cleanly
  }

  ipCountryCache.set(cacheKey, { code: fallbackCode, expiresAt: now + 5 * 60 * 1000 });
  return fallbackCode;
}
