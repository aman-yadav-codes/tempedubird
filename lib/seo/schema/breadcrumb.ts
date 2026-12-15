import type { SchemaBreadcrumbEntry, SchemaNode } from "./types";
import { DEFAULT_PRODUCTION_SITE_URL, toAbsoluteUrl } from "./site-config";

/**
 * Builds canonical Schema.org BreadcrumbList node.
 * Automatically prepends Home if missing, deduplicates adjacent URLs/names,
 * and omits `item` on the final current-page node per Google Search documentation.
 */
export function buildBreadcrumbListSchema(
  entries: SchemaBreadcrumbEntry[],
  options?: {
    origin?: string;
    currentPageUrl?: string | null;
    id?: string;
  }
): SchemaNode | null {
  const origin = options?.origin || DEFAULT_PRODUCTION_SITE_URL;
  const normalized: SchemaBreadcrumbEntry[] = [];
  const seenUrls = new Set<string>();

  const hasHome = entries.some(
    (e) =>
      e.name.trim().toLowerCase() === "home" ||
      (e.url && (e.url === "/" || e.url === origin || e.url === `${origin}/`))
  );

  const sourceList = hasHome
    ? entries
    : [{ name: "Home", url: "/" }, ...entries];

  for (const item of sourceList) {
    const cleanName = String(item.name || "").trim();
    if (!cleanName) continue;
    const absUrl = item.url ? toAbsoluteUrl(item.url, origin) : undefined;
    if (absUrl) {
      if (seenUrls.has(absUrl)) continue;
      seenUrls.add(absUrl);
    }
    normalized.push({ name: cleanName, url: absUrl });
  }

  if (normalized.length === 0) return null;

  const currentAbsUrl = options?.currentPageUrl
    ? toAbsoluteUrl(options.currentPageUrl, origin)
    : normalized[normalized.length - 1]?.url;

  const listId =
    options?.id ||
    (currentAbsUrl ? `${currentAbsUrl}#breadcrumb` : `${origin}/#breadcrumb`);

  return {
    "@type": "BreadcrumbList",
    "@id": listId,
    itemListElement: normalized.map((entry, idx) => {
      const isLast = idx === normalized.length - 1;
      const itemUrl = entry.url || (isLast ? currentAbsUrl : undefined);
      return {
        "@type": "ListItem",
        position: idx + 1,
        name: entry.name,
        ...(itemUrl ? { item: itemUrl } : {}),
      };
    }),
  };
}
