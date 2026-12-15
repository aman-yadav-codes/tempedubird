export const STAGING_ACCESS_COOKIE = "staging_access_verified";
export const STAGING_ROBOTS_HEADER = "noindex, nofollow, noarchive, nosnippet";

const DEFAULT_STAGING_PASSWORD = "123456";

export function getExpectedStagingPassword(): string {
  return (
    process.env.SITE_ACCESS_PASSWORD ||
    process.env.STAGING_ACCESS_PASSWORD ||
    DEFAULT_STAGING_PASSWORD
  ).trim();
}

export function isSitePasswordGateEnabled(rawHost?: string | null): boolean {
  if (isStagingHost(rawHost)) return true;
  const flag = (process.env.SITE_ACCESS_ENABLED ?? "true").trim().toLowerCase();
  return flag !== "false" && flag !== "0" && flag !== "off";
}

export function extractHostname(rawHost?: string | null): string {
  const first = (rawHost || "").split(",")[0].trim();
  return first.split(":")[0].trim().toLowerCase();
}

export function isStagingHost(rawHost?: string | null): boolean {
  const hostname = extractHostname(rawHost);
  if (!hostname || hostname === "localhost" || hostname === "127.0.0.1") {
    return false;
  }
  return hostname === "staging.143panda.com" || hostname.startsWith("staging.");
}

export async function getStagingCookieToken(): Promise<string> {
  const secret = `${getExpectedStagingPassword()}::143panda-staging-access-v1`;
  const data = new TextEncoder().encode(secret);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const BOT_USER_AGENT_RE =
  /(bot|crawl|spider|slurp|mediapartners|bingpreview|facebookexternalhit|twitterbot|whatsapp|telegrambot|linkedinbot|pinterest|applebot|yandex|baidu|duckduckbot|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|gptbot|oai-searchbot|claudebot|anthropic-ai|perplexitybot|ccbot|googlebot|google-inspectiontool|googleother|storebot-google|adsbot-google|lighthouse|headlesschrome|puppeteer|playwright|scrapy|python-requests|python-urllib|aiohttp|httpx|curl\/|wget\/|java\/|go-http-client|node-fetch|undici)/i;

export function isBotUserAgent(userAgent?: string | null): boolean {
  if (!userAgent) return false;
  return BOT_USER_AGENT_RE.test(userAgent);
}

const NON_BUSINESS_VERTICAL_PREFIXES = new Set([
  "products",
  "product",
  "services",
  "service",
  "professionals",
  "professional",
  "jobs",
  "job",
  "courses",
  "course",
  "properties",
  "property",
  "real-estate",
  "vehicles",
  "vehicle",
  "events",
  "event",
  "financial",
  "dishes",
  "dish",
  "rooms",
  "room",
  "places",
  "place",
  "teachers",
  "hostels",
  "libraries",
  "exams",
  "practice",
  "notes",
  "facilities",
]);

const ALLOWED_BOT_EXPLORE_TYPES = new Set(["", "all", "business", "businesses"]);

/**
 * Returns true for any public listing/vertical route other than Business
 * (Shopping/Products, Services, Professionals, Jobs, Courses, Property, Vehicle,
 * Events, Financial, Dishes, Rooms, Places to Visit, etc.).
 */
export function isRestrictedNonBusinessPath(
  pathname: string,
  searchParams?: URLSearchParams | null,
): boolean {
  const segments = pathname.split("/").filter(Boolean);
  const firstSegment = (segments[0] || "").toLowerCase();
  if (!firstSegment) return false;

  if (NON_BUSINESS_VERTICAL_PREFIXES.has(firstSegment)) {
    return true;
  }

  if (firstSegment === "explore" && searchParams) {
    const typeParam = (searchParams.get("type") || "").toLowerCase().trim();
    if (typeParam && !ALLOWED_BOT_EXPLORE_TYPES.has(typeParam)) {
      return true;
    }
  }

  return false;
}
