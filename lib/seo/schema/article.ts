import type { SchemaNode } from "./types";
import {
  DEFAULT_BRAND_NAME,
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteUrl,
} from "./site-config";
import { buildVideoObjectSchema } from "./video";

export interface ArticleSchemaInput {
  article: Record<string, any>;
  canonicalUrl: string;
  origin?: string;
  articleType?: "Article" | "BlogPosting" | "NewsArticle";
}

export function buildArticleSchema(input: ArticleSchemaInput): {
  articleNode: SchemaNode;
  videoNode: SchemaNode | null;
} {
  const { article, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const images = collectAbsoluteImages([article.cover_image], origin, 5);

  const datePublished =
    article.published_at && !isNaN(new Date(article.published_at).getTime())
      ? new Date(article.published_at).toISOString()
      : undefined;
  const dateModified =
    (article.updated_at || article.published_at) &&
    !isNaN(new Date(article.updated_at || article.published_at).getTime())
      ? new Date(article.updated_at || article.published_at).toISOString()
      : undefined;

  const publisherId = `${origin}/#organization`;
  const schemaType =
    input.articleType ||
    (String(article.category || "").toLowerCase().includes("news")
      ? "NewsArticle"
      : "BlogPosting");

  const videoNode = article.video_url
    ? buildVideoObjectSchema({
        name: String(article.title || "Article Video"),
        description: article.summary || article.meta_description,
        thumbnailUrl: article.cover_image,
        contentUrl: article.video_url,
        uploadDate: article.published_at,
        pageUrl: absUrl,
        origin,
      })
    : null;

  const articleNode: SchemaNode = {
    "@type": schemaType,
    "@id": `${absUrl}#article`,
    headline: stripHtmlForSchema(article.title, 110),
    description: stripHtmlForSchema(article.meta_description || article.summary, 320),
    ...(images ? { image: images } : {}),
    ...(datePublished ? { datePublished } : {}),
    ...(dateModified ? { dateModified } : {}),
    articleSection: article.category || undefined,
    keywords: article.tags || article.meta_keywords || undefined,
    author: {
      "@type": "Person",
      name: article.author_name || `${DEFAULT_BRAND_NAME} Editorial Team`,
      ...(article.author_role ? { jobTitle: article.author_role } : {}),
    },
    publisher: article.institution_name
      ? {
          "@type": "Organization",
          name: article.institution_name,
          ...(article.institution_logo
            ? {
                logo: {
                  "@type": "ImageObject",
                  url: toAbsoluteUrl(article.institution_logo, origin),
                },
              }
            : {}),
        }
      : { "@id": publisherId },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${absUrl}#webpage`,
    },
    ...(videoNode ? { video: { "@id": `${absUrl}#video` } } : {}),
  };

  return { articleNode, videoNode };
}
