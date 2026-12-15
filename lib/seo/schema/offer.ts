import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  toAbsoluteUrl,
  toPositivePrice,
} from "./site-config";

export interface OfferSchemaInput {
  price?: unknown;
  lowPrice?: unknown;
  highPrice?: unknown;
  offerCount?: number;
  currency?: string | null;
  url: string;
  origin?: string;
  availability?: "InStock" | "OutOfStock" | "PreOrder" | "LimitedAvailability" | null;
  stockQuantity?: unknown;
  itemCondition?: "NewCondition" | "UsedCondition" | "RefurbishedCondition" | null;
  validFrom?: string | Date | null;
  priceValidUntil?: string | Date | null;
  seller?: {
    name?: string | null;
    url?: string | null;
  } | null;
  shippingDetails?: {
    shippingRate?: unknown;
    currency?: string | null;
    destinationCountry?: string | null;
    handlingMinDays?: number;
    handlingMaxDays?: number;
    transitMinDays?: number;
    transitMaxDays?: number;
  } | null;
  returnPolicy?: {
    returnPolicyCategory?:
      | "MerchantReturnFiniteReturnWindow"
      | "MerchantReturnNotPermitted"
      | "MerchantReturnUnlimitedWindow";
    merchantReturnDays?: number;
    applicableCountry?: string | null;
    returnMethod?: "ReturnByMail" | "ReturnInStore" | "ReturnAtKiosk";
    returnFees?: "FreeReturn" | "ReturnShippingFees";
  } | null;
}

export function resolveSchemaAvailability(
  stockQuantity: unknown,
  explicitAvailability?: OfferSchemaInput["availability"]
): string {
  if (explicitAvailability) {
    return `https://schema.org/${explicitAvailability}`;
  }
  if (stockQuantity !== undefined && stockQuantity !== null && stockQuantity !== "") {
    const qty = Number(stockQuantity);
    if (Number.isFinite(qty) && qty <= 0) {
      return "https://schema.org/OutOfStock";
    }
  }
  return "https://schema.org/InStock";
}

export function buildOfferShippingDetails(
  input: NonNullable<OfferSchemaInput["shippingDetails"]>,
  fallbackCurrency: string = "INR"
): SchemaNode | undefined {
  const rate = input.shippingRate !== undefined ? Number(input.shippingRate) : undefined;
  const hasRate = rate !== undefined && Number.isFinite(rate) && rate >= 0;
  const hasDeliveryTime =
    input.transitMaxDays !== undefined || input.handlingMaxDays !== undefined;

  if (!hasRate && !hasDeliveryTime && !input.destinationCountry) {
    return undefined;
  }

  return {
    "@type": "OfferShippingDetails",
    ...(hasRate
      ? {
          shippingRate: {
            "@type": "MonetaryAmount",
            value: rate,
            currency: (input.currency || fallbackCurrency).toUpperCase(),
          },
        }
      : {}),
    ...(input.destinationCountry
      ? {
          shippingDestination: {
            "@type": "DefinedRegion",
            addressCountry: input.destinationCountry.toUpperCase(),
          },
        }
      : {}),
    ...(hasDeliveryTime
      ? {
          deliveryTime: {
            "@type": "ShippingDeliveryTime",
            ...(input.handlingMaxDays !== undefined
              ? {
                  handlingTime: {
                    "@type": "QuantitativeValue",
                    minValue: input.handlingMinDays ?? 0,
                    maxValue: input.handlingMaxDays,
                    unitCode: "DAY",
                  },
                }
              : {}),
            ...(input.transitMaxDays !== undefined
              ? {
                  transitTime: {
                    "@type": "QuantitativeValue",
                    minValue: input.transitMinDays ?? 1,
                    maxValue: input.transitMaxDays,
                    unitCode: "DAY",
                  },
                }
              : {}),
          },
        }
      : {}),
  };
}

export function buildMerchantReturnPolicy(
  input: NonNullable<OfferSchemaInput["returnPolicy"]>
): SchemaNode {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: (input.applicableCountry || "IN").toUpperCase(),
    returnPolicyCategory: `https://schema.org/${
      input.returnPolicyCategory || "MerchantReturnFiniteReturnWindow"
    }`,
    ...(input.merchantReturnDays !== undefined
      ? { merchantReturnDays: input.merchantReturnDays }
      : {}),
    ...(input.returnMethod ? { returnMethod: `https://schema.org/${input.returnMethod}` } : {}),
    ...(input.returnFees ? { returnFees: `https://schema.org/${input.returnFees}` } : {}),
  };
}

/**
 * Builds Schema.org Offer or AggregateOffer when genuine pricing data is present.
 * Never invents missing prices or fabricated shipping/return details.
 */
export function buildOfferSchema(input: OfferSchemaInput): SchemaNode | undefined {
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const currency = (input.currency || "INR").toUpperCase();
  const absUrl = toAbsoluteUrl(input.url, origin) || origin;

  const low = toPositivePrice(input.lowPrice);
  const high = toPositivePrice(input.highPrice);
  const singlePrice = toPositivePrice(input.price);

  if (low !== undefined && high !== undefined && high > low && (input.offerCount ?? 1) > 1) {
    return {
      "@type": "AggregateOffer",
      priceCurrency: currency,
      lowPrice: low,
      highPrice: high,
      offerCount: input.offerCount,
      url: absUrl,
      availability: resolveSchemaAvailability(input.stockQuantity, input.availability),
    };
  }

  if (singlePrice === undefined) {
    return undefined;
  }

  return {
    "@type": "Offer",
    url: absUrl,
    priceCurrency: currency,
    price: singlePrice,
    availability: resolveSchemaAvailability(input.stockQuantity, input.availability),
    ...(input.itemCondition
      ? { itemCondition: `https://schema.org/${input.itemCondition}` }
      : {}),
    ...(input.validFrom ? { validFrom: new Date(input.validFrom).toISOString() } : {}),
    ...(input.priceValidUntil
      ? { priceValidUntil: new Date(input.priceValidUntil).toISOString().split("T")[0] }
      : {}),
    ...(input.seller?.name
      ? {
          seller: {
            "@type": "Organization",
            name: input.seller.name.trim(),
            ...(input.seller.url ? { url: toAbsoluteUrl(input.seller.url, origin) } : {}),
          },
        }
      : {}),
    ...(input.shippingDetails
      ? {
          shippingDetails: buildOfferShippingDetails(input.shippingDetails, currency),
        }
      : {}),
    ...(input.returnPolicy
      ? {
          hasMerchantReturnPolicy: buildMerchantReturnPolicy(input.returnPolicy),
        }
      : {}),
  };
}
