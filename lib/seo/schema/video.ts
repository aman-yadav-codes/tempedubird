import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  stripHtmlForSchema,
  toAbsoluteImageUrl,
  toAbsoluteUrl,
} from "./site-config";

export interface VideoSchemaInput {
  name: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  contentUrl?: string | null;
  embedUrl?: string | null;
  uploadDate?: string | Date | null;
  duration?: string | null;
  pageUrl: string;
  origin?: string;
}

/**
 * Builds VideoObject JSON-LD strictly when real video media exists on the page.
 */
export function buildVideoObjectSchema(input: VideoSchemaInput): SchemaNode | null {
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const contentAbs = toAbsoluteUrl(input.contentUrl, origin);
  const embedAbs = toAbsoluteUrl(input.embedUrl, origin);
  if (!contentAbs && !embedAbs) return null;

  const pageAbs = toAbsoluteUrl(input.pageUrl, origin) || origin;
  const thumbAbs = toAbsoluteImageUrl(input.thumbnailUrl, origin);
  const uploadIso =
    input.uploadDate && !isNaN(new Date(input.uploadDate).getTime())
      ? new Date(input.uploadDate).toISOString()
      : undefined;

  return {
    "@type": "VideoObject",
    "@id": `${pageAbs}#video`,
    name: stripHtmlForSchema(input.name, 140),
    description: stripHtmlForSchema(input.description, 400) || stripHtmlForSchema(input.name, 140),
    ...(thumbAbs ? { thumbnailUrl: [thumbAbs] } : {}),
    ...(contentAbs ? { contentUrl: contentAbs } : {}),
    ...(embedAbs ? { embedUrl: embedAbs } : {}),
    ...(uploadIso ? { uploadDate: uploadIso } : {}),
    ...(input.duration ? { duration: input.duration } : {}),
  };
}
