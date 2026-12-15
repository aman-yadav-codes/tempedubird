import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteUrl,
} from "./site-config";

export type WebPageSchemaSubtype =
  | "WebPage"
  | "AboutPage"
  | "ContactPage"
  | "CollectionPage"
  | "ProfilePage"
  | "FAQPage"
  | "SearchResultsPage";

export interface WebPageSchemaInput {
  origin?: string;
  url: string;
  type?: WebPageSchemaSubtype;
  name?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  breadcrumbId?: string;
  mainEntityId?: string;
  mainEntity?: SchemaNode;
  datePublished?: string | Date | null;
  dateModified?: string | Date | null;
}

export function buildWebPageSchema(input: WebPageSchemaInput): SchemaNode {
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const pageUrl = toAbsoluteUrl(input.url, origin) || origin;
  const pageId = `${pageUrl}#webpage`;

  return {
    "@type": input.type || "WebPage",
    "@id": pageId,
    url: pageUrl,
    name: stripHtmlForSchema(input.name, 160),
    description: stripHtmlForSchema(input.description, 320),
    inLanguage: "en",
    isPartOf: {
      "@id": `${origin}/#website`,
    },
    primaryImageOfPage: collectAbsoluteImages([input.imageUrl], origin)?.[0],
    ...(input.breadcrumbId ? { breadcrumb: { "@id": input.breadcrumbId } } : {}),
    ...(input.mainEntityId
      ? { mainEntity: { "@id": input.mainEntityId } }
      : input.mainEntity
        ? { mainEntity: input.mainEntity }
        : {}),
    ...(input.datePublished
      ? { datePublished: new Date(input.datePublished).toISOString() }
      : {}),
    ...(input.dateModified
      ? { dateModified: new Date(input.dateModified).toISOString() }
      : {}),
  };
}
