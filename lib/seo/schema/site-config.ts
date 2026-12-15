import type { SchemaNode } from "./types";

export const DEFAULT_PRODUCTION_SITE_URL = "https://www.143panda.com";
export const DEFAULT_BRAND_NAME = "143Panda";
export const DEFAULT_ORG_LEGAL_NAME = "143 Panda PVT LTD";

/**
 * Resolves the canonical public origin for structured data and canonical tags.
 * Honors custom non-local tenant hosts when provided, and defaults to https://www.143panda.com.
 */
export function resolveCanonicalOrigin(options?: {
  requestHost?: string | null;
  configuredSiteUrl?: string | null;
  preferredDomain?: string | null;
  forceHttps?: boolean;
}): string {
  const host = (options?.requestHost || "").split(",")[0].trim();
  const configured = (
    options?.configuredSiteUrl ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    ""
  ).trim();

  const applyDomainPrefs = (rawUrl: string): string => {
    try {
      const u = new URL(rawUrl);
      const lowerHost = u.hostname.toLowerCase();
      const isLocal =
        lowerHost === "localhost" ||
        lowerHost === "127.0.0.1" ||
        /^\d{1,3}(\.\d{1,3}){3}$/.test(lowerHost);
      if (!isLocal) {
        if (options?.forceHttps !== false) {
          u.protocol = "https:";
        }
        if (options?.preferredDomain === "www" && !lowerHost.startsWith("www.")) {
          u.hostname = `www.${u.hostname}`;
        } else if (options?.preferredDomain === "non-www" && lowerHost.startsWith("www.")) {
          u.hostname = u.hostname.replace(/^www\./i, "");
        }
      }
      return u.toString().replace(/\/+$/, "");
    } catch {
      return DEFAULT_PRODUCTION_SITE_URL;
    }
  };

  if (host) {
    const bareHost = host.split(":")[0].toLowerCase();
    const isLocalOrStaging =
      bareHost === "localhost" ||
      bareHost === "127.0.0.1" ||
      bareHost.startsWith("staging.") ||
      bareHost.startsWith("crm.") ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(bareHost);

    if (!isLocalOrStaging) {
      return applyDomainPrefs(`https://${host}`);
    }
  }

  if (configured && /^https?:\/\//i.test(configured)) {
    try {
      const cu = new URL(configured);
      if (!cu.hostname.includes("edubird")) {
        return applyDomainPrefs(configured);
      }
    } catch {
      // fall through
    }
  }

  return DEFAULT_PRODUCTION_SITE_URL;
}

/**
 * Converts a relative path or URL into a canonical absolute HTTPS URL on `origin`.
 */
export function toAbsoluteUrl(
  pathOrUrl: string | null | undefined,
  origin: string = DEFAULT_PRODUCTION_SITE_URL
): string | undefined {
  if (!pathOrUrl) return undefined;
  const trimmed = String(pathOrUrl).trim();
  if (!trimmed || trimmed === "#") return undefined;

  const cleanOrigin = origin.replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      // Normalize legacy placeholder hosts inside stored canonical_url if needed
      if (parsed.hostname.toLowerCase().includes("edubird")) {
        return `${cleanOrigin}${parsed.pathname}${parsed.search}`;
      }
      return parsed.toString();
    } catch {
      return undefined;
    }
  }

  if (trimmed.startsWith("//")) {
    return `https:${trimmed}`;
  }

  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${cleanOrigin}${normalizedPath}`;
}

/**
 * Resolves relative media URLs to absolute URLs (skipping invalid placeholders).
 */
export function toAbsoluteImageUrl(
  url: string | null | undefined,
  origin: string = DEFAULT_PRODUCTION_SITE_URL
): string | undefined {
  if (!url) return undefined;
  const trimmed = String(url).trim();
  if (
    !trimmed ||
    trimmed.startsWith("data:") ||
    trimmed.includes("placeholder-")
  ) {
    return undefined;
  }
  return toAbsoluteUrl(trimmed, origin);
}

/**
 * Deduplicates and converts an image array / scalar into valid absolute image URLs.
 */
export function collectAbsoluteImages(
  sources: Array<string | null | undefined | Array<string | null | undefined>>,
  origin: string = DEFAULT_PRODUCTION_SITE_URL,
  maxItems: number = 10
): string[] | undefined {
  const out: string[] = [];
  const seen = new Set<string>();

  const push = (val: string | null | undefined) => {
    const abs = toAbsoluteImageUrl(val, origin);
    if (abs && !seen.has(abs)) {
      seen.add(abs);
      out.push(abs);
    }
  };

  for (const src of sources) {
    if (Array.isArray(src)) {
      for (const item of src) push(item);
    } else {
      push(src);
    }
  }

  return out.length > 0 ? out.slice(0, maxItems) : undefined;
}

/**
 * Recursively removes undefined, null, empty strings, and empty arrays/objects
 * so emitted JSON-LD contains zero invalid empty properties.
 */
export function compactSchema<T>(value: T): T {
  if (Array.isArray(value)) {
    const filtered = value
      .map((item) => compactSchema(item))
      .filter((item) => {
        if (item === undefined || item === null || item === "") return false;
        if (Array.isArray(item) && item.length === 0) return false;
        if (typeof item === "object" && !Array.isArray(item) && Object.keys(item as object).length === 0) {
          return false;
        }
        return true;
      });
    return filtered as unknown as T;
  }

  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const cleaned = compactSchema(v);
      if (cleaned === undefined || cleaned === null || cleaned === "") continue;
      if (Array.isArray(cleaned) && cleaned.length === 0) continue;
      if (
        typeof cleaned === "object" &&
        !Array.isArray(cleaned) &&
        Object.keys(cleaned as object).length === 0
      ) {
        continue;
      }
      out[k] = cleaned;
    }
    return out as unknown as T;
  }

  return value;
}

/**
 * Strips HTML tags and normalizes whitespace for clean schema text fields.
 */
export function stripHtmlForSchema(
  text: string | null | undefined,
  maxLength?: number
): string | undefined {
  if (!text) return undefined;
  const plain = String(text)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return undefined;
  if (maxLength && plain.length > maxLength) {
    return `${plain.slice(0, maxLength - 3).trim()}...`;
  }
  return plain;
}

/**
 * Converts a string/number price cleanly to a positive number or returns undefined.
 */
export function toPositivePrice(val: unknown): number | undefined {
  if (val === null || val === undefined || val === "") return undefined;
  const n = Number(String(val).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : undefined;
}

/**
 * Safe XSS-hardened JSON-LD serializer per Next.js official documentation.
 */
export function serializeJsonLd(payload: SchemaNode): string {
  return JSON.stringify(compactSchema(payload)).replace(/</g, "\\u003c");
}
