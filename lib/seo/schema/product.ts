import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteUrl,
  toPositivePrice,
} from "./site-config";
import { buildOfferSchema } from "./offer";
import { buildReviewsAndAggregateRating, type RawReviewRecord } from "./review";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";

export interface ProductSchemaInput {
  product: Record<string, any>;
  seller?: Record<string, any> | null;
  reviews?: RawReviewRecord[];
  canonicalUrl: string;
  origin?: string;
  defaultCurrency?: string;
}

/**
 * Builds Google Search Product Snippets & Merchant Listing compliant Product JSON-LD.
 * Uses only factual database fields (never invents price, SKU, return policies, or reviews).
 */
export function buildProductSchema(input: ProductSchemaInput): SchemaNode {
  const { product, seller, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const entityId = `${absUrl}#product`;
  const currency = (product.currency || input.defaultCurrency || "INR").toUpperCase();

  let galleryArr: string[] = [];
  if (Array.isArray(product.images)) {
    galleryArr = product.images;
  } else if (Array.isArray(product.additional_images)) {
    galleryArr = product.additional_images;
  } else if (Array.isArray(product.gallery)) {
    galleryArr = product.gallery.map((g: any) => (typeof g === "string" ? g : g?.url)).filter(Boolean);
  }

  const images = collectAbsoluteImages(
    [product.image_url, product.default_image_url, ...galleryArr],
    origin,
    10
  );

  const brandName = (
    product.brand_name ||
    product.brand ||
    seller?.name ||
    ""
  ).trim();

  const price = toPositivePrice(
    product.sale_price ?? product.discounted_price ?? product.price ?? product.suggested_price ?? product.suggested_price_inr
  );

  const sellerUrl = seller?.slug
    ? buildBusinessSeoUrl({
        id: seller.id,
        name: seller.name,
        slug: seller.slug,
        category_name: seller.category_name,
        category_slug: seller.category_slug,
        locality: seller.locality,
        city: seller.city,
        state: seller.state,
      })
    : undefined;

  const variants = Array.isArray(product.variants) ? product.variants : [];
  const variantPrices = variants
    .map((v: any) => toPositivePrice(v?.sale_price ?? v?.price))
    .filter((p): p is number => p !== undefined);

  const offer =
    variantPrices.length > 1
      ? buildOfferSchema({
          lowPrice: Math.min(...variantPrices),
          highPrice: Math.max(...variantPrices),
          offerCount: variantPrices.length,
          currency,
          url: absUrl,
          origin,
          stockQuantity: product.stock_quantity,
        })
      : buildOfferSchema({
          price,
          currency,
          url: absUrl,
          origin,
          stockQuantity: product.stock_quantity,
          itemCondition: "NewCondition",
          seller: seller?.name
            ? { name: seller.name, url: sellerUrl }
            : undefined,
        });

  const reviewData = buildReviewsAndAggregateRating(input.reviews || [], {
    targetSchemaType: "Product",
    enforceGoogleSelfServingPolicy: false,
  });

  return {
    "@type": "Product",
    "@id": entityId,
    name: String(product.name || product.title || "Product").trim(),
    description: stripHtmlForSchema(product.description, 1000),
    ...(images ? { image: images } : {}),
    ...(product.sku ? { sku: String(product.sku).trim() } : {}),
    ...(product.model ? { mpn: String(product.model).trim() } : {}),
    ...(product.category_name ? { category: String(product.category_name).trim() } : {}),
    ...(brandName
      ? {
          brand: {
            "@type": "Brand",
            name: brandName,
          },
        }
      : {}),
    url: absUrl,
    ...(offer ? { offers: offer } : {}),
    ...(reviewData.eligible && reviewData.aggregateRating
      ? {
          aggregateRating: reviewData.aggregateRating,
          review: reviewData.review,
        }
      : {}),
  };
}
