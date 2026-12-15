import type { SchemaNode } from "./types";
import {
  DEFAULT_BRAND_NAME,
  DEFAULT_PRODUCTION_SITE_URL,
  stripHtmlForSchema,
  toAbsoluteUrl,
} from "./site-config";

export interface WebSiteSchemaInput {
  origin?: string;
  name?: string | null;
  alternateName?: string | null;
  description?: string | null;
  publisherId?: string;
  enableSearchAction?: boolean;
  searchUrlTemplate?: string;
}

/**
 * Builds WebSite Schema.org entity with stable @id and functional Sitelinks SearchAction.
 */
export function buildWebSiteSchema(input: WebSiteSchemaInput = {}): SchemaNode {
  const origin = (input.origin || DEFAULT_PRODUCTION_SITE_URL).replace(/\/+$/, "");
  const siteId = `${origin}/#website`;
  const publisherId = input.publisherId || `${origin}/#organization`;
  const targetTemplate =
    input.searchUrlTemplate || `${origin}/explore?q={search_term_string}`;

  return {
    "@type": "WebSite",
    "@id": siteId,
    url: `${origin}/`,
    name: input.name?.trim() || DEFAULT_BRAND_NAME,
    alternateName: input.alternateName?.trim() || undefined,
    description: stripHtmlForSchema(input.description, 350),
    inLanguage: "en",
    publisher: {
      "@id": publisherId,
    },
    ...(input.enableSearchAction !== false
      ? {
          potentialAction: {
            "@type": "SearchAction",
            target: {
              "@type": "EntryPoint",
              urlTemplate: targetTemplate,
            },
            "query-input": "required name=search_term_string",
          },
        }
      : {}),
  };
}
