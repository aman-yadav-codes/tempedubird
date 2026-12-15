import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  stripHtmlForSchema,
  toAbsoluteUrl,
} from "./site-config";

export interface CollectionListItem {
  name: string;
  url: string;
  description?: string | null;
}

export interface CollectionLocationPageInput {
  origin?: string;
  url: string;
  title: string;
  description?: string | null;
  breadcrumbId?: string;
  location?: {
    name: string;
    type?: string | null;
    country?: string | null;
    state?: string | null;
    county?: string | null;
    city?: string | null;
    neighborhood?: string | null;
    postalCode?: string | null;
    latitude?: number | string | null;
    longitude?: number | string | null;
  } | null;
  items?: CollectionListItem[];
}

function resolvePlaceSchemaType(locType?: string | null): string {
  switch ((locType || "").toLowerCase()) {
    case "country":
      return "Country";
    case "state":
      return "State";
    case "county":
    case "town":
    case "neighborhood":
      return "AdministrativeArea";
    case "city":
      return "City";
    case "postal_code":
    default:
      return "Place";
  }
}

/**
 * Builds CollectionPage + optional Geographic Place & ItemList for location/category directories.
 */
export function buildCollectionAndLocationSchema(
  input: CollectionLocationPageInput
): {
  collectionPage: SchemaNode;
  placeNode?: SchemaNode;
  itemListNode?: SchemaNode;
} {
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(input.url, origin) || origin;

  let placeNode: SchemaNode | undefined;
  if (input.location?.name) {
    const loc = input.location;
    const lat = Number(loc.latitude);
    const lng = Number(loc.longitude);
    const hasGeo =
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180 &&
      (lat !== 0 || lng !== 0);

    placeNode = {
      "@type": resolvePlaceSchemaType(loc.type),
      "@id": `${absUrl}#place`,
      name: loc.name,
      url: absUrl,
      ...(loc.country || loc.state || loc.city || loc.postalCode
        ? {
            address: {
              "@type": "PostalAddress",
              addressLocality: loc.neighborhood || loc.city || undefined,
              addressRegion: loc.state || undefined,
              postalCode: loc.postalCode || undefined,
              addressCountry: loc.country || undefined,
            },
          }
        : {}),
      ...(hasGeo
        ? {
            geo: {
              "@type": "GeoCoordinates",
              latitude: lat,
              longitude: lng,
            },
          }
        : {}),
    };
  }

  let itemListNode: SchemaNode | undefined;
  if (Array.isArray(input.items) && input.items.length > 0) {
    const validItems = input.items.filter((i) => i.name && i.url).slice(0, 30);
    if (validItems.length > 0) {
      itemListNode = {
        "@type": "ItemList",
        "@id": `${absUrl}#itemlist`,
        numberOfItems: validItems.length,
        itemListElement: validItems.map((item, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name: item.name.trim(),
          url: toAbsoluteUrl(item.url, origin),
        })),
      };
    }
  }

  const collectionPage: SchemaNode = {
    "@type": "CollectionPage",
    "@id": `${absUrl}#webpage`,
    url: absUrl,
    name: stripHtmlForSchema(input.title, 160),
    description: stripHtmlForSchema(input.description, 320),
    isPartOf: { "@id": `${origin}/#website` },
    ...(input.breadcrumbId ? { breadcrumb: { "@id": input.breadcrumbId } } : {}),
    ...(placeNode ? { about: { "@id": `${absUrl}#place` } } : {}),
    ...(itemListNode ? { mainEntity: { "@id": `${absUrl}#itemlist` } } : {}),
  };

  return { collectionPage, placeNode, itemListNode };
}

/**
 * Builds FAQPage structured data strictly from genuine visible Q&A items.
 */
export function buildFaqPageSchema(
  faqs: Array<{ question?: string | null; answer?: string | null }>,
  url: string,
  origin: string = DEFAULT_PRODUCTION_SITE_URL
): SchemaNode | null {
  const validFaqs = faqs
    .map((f) => ({
      q: stripHtmlForSchema(f.question, 300),
      a: stripHtmlForSchema(f.answer, 2000),
    }))
    .filter((f): f is { q: string; a: string } => Boolean(f.q && f.a));

  if (validFaqs.length === 0) return null;

  const absUrl = toAbsoluteUrl(url, origin) || origin;
  return {
    "@type": "FAQPage",
    "@id": `${absUrl}#faq`,
    url: absUrl,
    mainEntity: validFaqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.a,
      },
    })),
  };
}
