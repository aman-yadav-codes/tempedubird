import type { SchemaNode } from "./types";
import {
  DEFAULT_ORG_LEGAL_NAME,
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteImageUrl,
  toAbsoluteUrl,
} from "./site-config";

export interface OrganizationSchemaInput {
  origin?: string;
  id?: string;
  name?: string | null;
  legalName?: string | null;
  description?: string | null;
  url?: string | null;
  logoUrl?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: {
    streetAddress?: string | null;
    addressLocality?: string | null;
    addressRegion?: string | null;
    postalCode?: string | null;
    addressCountry?: string | null;
  } | null;
  socialLinks?: Record<string, unknown> | string[] | null;
  googleBusinessProfileUrl?: string | null;
  foundingDate?: string | number | null;
}

export function extractSocialSameAsUrls(
  socialLinks?: Record<string, unknown> | string[] | null,
  extraUrl?: string | null
): string[] | undefined {
  const urls: string[] = [];
  const seen = new Set<string>();

  const pushUrl = (raw: unknown) => {
    if (typeof raw !== "string") return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) return;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      urls.push(trimmed);
    }
  };

  if (Array.isArray(socialLinks)) {
    for (const item of socialLinks) pushUrl(item);
  } else if (socialLinks && typeof socialLinks === "object") {
    for (const [k, v] of Object.entries(socialLinks)) {
      if (k.toLowerCase() === "whatsapp") continue;
      pushUrl(v);
    }
  }

  pushUrl(extraUrl);
  return urls.length > 0 ? urls : undefined;
}

export function buildOrganizationSchema(input: OrganizationSchemaInput): SchemaNode {
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const orgUrl = toAbsoluteUrl(input.url || "/", origin) || origin;
  const orgId = input.id || `${origin}/#organization`;
  const logoAbs = toAbsoluteImageUrl(input.logoUrl, origin);
  const sameAs = extractSocialSameAsUrls(input.socialLinks, input.googleBusinessProfileUrl);

  const addr = input.address;
  const hasAddress = Boolean(
    addr &&
      (addr.streetAddress ||
        addr.addressLocality ||
        addr.addressRegion ||
        addr.postalCode ||
        addr.addressCountry)
  );

  return {
    "@type": "Organization",
    "@id": orgId,
    name: input.name?.trim() || DEFAULT_ORG_LEGAL_NAME,
    legalName: input.legalName?.trim() || undefined,
    description: stripHtmlForSchema(input.description, 500),
    url: orgUrl,
    ...(logoAbs
      ? {
          logo: {
            "@type": "ImageObject",
            "@id": `${origin}/#logo`,
            url: logoAbs,
            contentUrl: logoAbs,
          },
          image: collectAbsoluteImages([logoAbs], origin),
        }
      : {}),
    ...(input.phone || input.email
      ? {
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "customer service",
            telephone: input.phone?.trim() || undefined,
            email: input.email?.trim() || undefined,
            availableLanguage: ["en", "hi"],
          },
        }
      : {}),
    ...(hasAddress
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: addr?.streetAddress || undefined,
            addressLocality: addr?.addressLocality || undefined,
            addressRegion: addr?.addressRegion || undefined,
            postalCode: addr?.postalCode || undefined,
            addressCountry: addr?.addressCountry || "IN",
          },
        }
      : {}),
    ...(input.foundingDate ? { foundingDate: String(input.foundingDate) } : {}),
    ...(sameAs ? { sameAs } : {}),
  };
}
