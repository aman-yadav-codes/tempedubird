import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteImageUrl,
  toAbsoluteUrl,
  toPositivePrice,
} from "./site-config";
import { buildOfferSchema } from "./offer";
import { buildReviewsAndAggregateRating, type RawReviewRecord } from "./review";
import { extractSocialSameAsUrls } from "./organization";

export function buildProfessionalSchema(input: {
  professional: Record<string, any>;
  associatedBusiness?: Record<string, any> | null;
  canonicalUrl: string;
  origin?: string;
}): { profilePageNode: SchemaNode; personNode: SchemaNode } {
  const { professional, associatedBusiness, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const personId = `${absUrl}#person`;

  const avatarAbs = toAbsoluteImageUrl(professional.avatar_url, origin);
  const skills = Array.isArray(professional.skills)
    ? professional.skills.filter((s: unknown) => typeof s === "string" && s.trim())
    : [];

  const personNode: SchemaNode = {
    "@type": "Person",
    "@id": personId,
    name: String(professional.name || "Professional").trim(),
    jobTitle: professional.designation || professional.profession_type || undefined,
    description: stripHtmlForSchema(professional.about || professional.introduction, 600),
    url: absUrl,
    ...(avatarAbs ? { image: avatarAbs } : {}),
    ...(professional.phone ? { telephone: String(professional.phone).trim() } : {}),
    ...(professional.email ? { email: String(professional.email).trim() } : {}),
    ...(skills.length > 0 ? { knowsAbout: skills.slice(0, 12) } : {}),
    ...(professional.city || professional.state
      ? {
          address: {
            "@type": "PostalAddress",
            addressLocality: professional.locality || professional.city || undefined,
            addressRegion: professional.state || undefined,
            addressCountry: professional.country_code || "IN",
          },
        }
      : {}),
    ...(associatedBusiness?.name
      ? {
          worksFor: {
            "@type": "Organization",
            name: String(associatedBusiness.name).trim(),
            ...(associatedBusiness.slug
              ? { url: toAbsoluteUrl(`/business/${associatedBusiness.slug}`, origin) }
              : {}),
          },
        }
      : {}),
    sameAs: extractSocialSameAsUrls(null, professional.website),
  };

  const profilePageNode: SchemaNode = {
    "@type": "ProfilePage",
    "@id": `${absUrl}#webpage`,
    url: absUrl,
    name: `${professional.name} — Profile`,
    isPartOf: { "@id": `${origin}/#website` },
    mainEntity: { "@id": personId },
  };

  return { profilePageNode, personNode };
}

export function buildServiceSchema(input: {
  service: Record<string, any>;
  provider?: Record<string, any> | null;
  providerType?: "business" | "professional";
  reviews?: RawReviewRecord[];
  canonicalUrl: string;
  origin?: string;
  defaultCurrency?: string;
}): SchemaNode {
  const { service, provider, providerType = "business", canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const currency = (service.currency || input.defaultCurrency || "INR").toUpperCase();

  const images = collectAbsoluteImages(
    [service.image_url, service.default_image_url, service.images, service.additional_images],
    origin,
    6
  );

  const price = toPositivePrice(
    service.sale_price ?? service.discounted_price ?? service.price ?? service.suggested_price ?? service.suggested_price_inr
  );

  const reviewData = buildReviewsAndAggregateRating(input.reviews || [], {
    targetSchemaType: "Service",
    enforceGoogleSelfServingPolicy: false,
  });

  const providerCity = provider?.city || service.city;
  const providerState = provider?.state || service.state;

  return {
    "@type": "Service",
    "@id": `${absUrl}#service`,
    name: String(service.name || service.title || "Service").trim(),
    serviceType: service.category_name || service.subcategory_name || undefined,
    description: stripHtmlForSchema(service.description, 800),
    url: absUrl,
    ...(images ? { image: images } : {}),
    ...(provider?.name
      ? {
          provider: {
            "@type": providerType === "professional" ? "Person" : "LocalBusiness",
            name: String(provider.name).trim(),
            ...(provider.phone ? { telephone: String(provider.phone).trim() } : {}),
            ...(providerCity || providerState
              ? {
                  address: {
                    "@type": "PostalAddress",
                    addressLocality: provider.locality || providerCity || undefined,
                    addressRegion: providerState || undefined,
                    addressCountry: "IN",
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(providerCity
      ? {
          areaServed: {
            "@type": "City",
            name: String(providerCity).trim(),
          },
        }
      : {}),
    ...(price !== undefined
      ? {
          offers: buildOfferSchema({
            price,
            currency,
            url: absUrl,
            origin,
          }),
        }
      : {}),
    ...(reviewData.eligible && reviewData.aggregateRating
      ? {
          aggregateRating: reviewData.aggregateRating,
          review: reviewData.review,
        }
      : {}),
  };
}

export function buildVehicleSchema(input: {
  vehicle: Record<string, any>;
  owner?: Record<string, any> | null;
  canonicalUrl: string;
  origin?: string;
  defaultCurrency?: string;
}): SchemaNode {
  const { vehicle, owner, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const currency = (vehicle.currency || input.defaultCurrency || "INR").toUpperCase();

  const images = collectAbsoluteImages(
    [vehicle.image_url, vehicle.default_image_url, vehicle.featured_image],
    origin,
    8
  );
  const price = toPositivePrice(vehicle.price);
  const kmDriven = Number(vehicle.kilometers_driven);

  const schemaType = String(vehicle.category_name || vehicle.title || "")
    .toLowerCase()
    .includes("car")
    ? "Car"
    : "Vehicle";

  return {
    "@type": schemaType,
    "@id": `${absUrl}#vehicle`,
    name: String(vehicle.title || vehicle.name || "Vehicle Listing").trim(),
    description: stripHtmlForSchema(vehicle.description, 800),
    url: absUrl,
    ...(images ? { image: images } : {}),
    ...(vehicle.color ? { color: String(vehicle.color).trim() } : {}),
    ...(vehicle.manufacturing_year
      ? { vehicleModelDate: String(vehicle.manufacturing_year) }
      : {}),
    ...(vehicle.vin_chassis_number
      ? { vehicleIdentificationNumber: String(vehicle.vin_chassis_number).trim() }
      : {}),
    ...(vehicle.seating_capacity
      ? { vehicleSeatingCapacity: Number(vehicle.seating_capacity) }
      : {}),
    ...(Number.isFinite(kmDriven) && kmDriven >= 0
      ? {
          mileageFromOdometer: {
            "@type": "QuantitativeValue",
            value: kmDriven,
            unitCode: "KMT",
          },
        }
      : {}),
    ...(price !== undefined
      ? {
          offers: buildOfferSchema({
            price,
            currency,
            url: absUrl,
            origin,
            seller: owner?.name ? { name: owner.name } : undefined,
          }),
        }
      : {}),
  };
}

export function buildDishMenuItemSchema(input: {
  dish: Record<string, any>;
  restaurant?: Record<string, any> | null;
  canonicalUrl: string;
  origin?: string;
  defaultCurrency?: string;
}): SchemaNode {
  const { dish, restaurant, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const currency = (dish.currency || input.defaultCurrency || "INR").toUpperCase();

  const images = collectAbsoluteImages(
    [dish.image_url, dish.default_image_url, dish.featured_image],
    origin,
    5
  );
  const price = toPositivePrice(dish.price ?? dish.discounted_price ?? dish.regular_price);

  return {
    "@type": "MenuItem",
    "@id": `${absUrl}#dish`,
    name: String(dish.name || dish.title || "Dish").trim(),
    description: stripHtmlForSchema(dish.description, 600),
    url: absUrl,
    ...(images ? { image: images } : {}),
    ...(dish.calories
      ? {
          nutrition: {
            "@type": "NutritionInformation",
            calories: `${dish.calories} calories`,
          },
        }
      : {}),
    ...(price !== undefined
      ? {
          offers: buildOfferSchema({
            price,
            currency,
            url: absUrl,
            origin,
            availability: dish.is_available === false ? "OutOfStock" : "InStock",
            seller: restaurant?.name ? { name: restaurant.name } : undefined,
          }),
        }
      : {}),
  };
}
