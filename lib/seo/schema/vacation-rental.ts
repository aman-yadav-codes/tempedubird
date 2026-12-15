import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteUrl,
  toPositivePrice,
} from "./site-config";
import { buildOfferSchema } from "./offer";

export interface PropertyAccommodationInput {
  property: Record<string, any>;
  owner?: Record<string, any> | null;
  canonicalUrl: string;
  origin?: string;
  defaultCurrency?: string;
}

/**
 * Determines whether a property record qualifies as a Google VacationRental / Residence
 * (residential / stay with bedrooms or stay intent) vs a commercial RealEstateListing.
 */
export function resolvePropertySchemaType(property: Record<string, any>): {
  primaryType: "VacationRental" | "Apartment" | "House" | "RealEstateListing";
  accommodationType?: "Apartment" | "House" | "Room" | "Accommodation";
} {
  const txt = [
    property.property_type,
    property.category_name,
    property.subcategory_name,
    property.title,
    property.name,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const hasRooms =
    Number(property.bedrooms || 0) > 0 ||
    txt.includes("vacation") ||
    txt.includes("holiday") ||
    txt.includes("villa") ||
    txt.includes("homestay") ||
    txt.includes("cottage");

  if (txt.includes("vacation") || txt.includes("holiday") || txt.includes("homestay")) {
    return {
      primaryType: "VacationRental",
      accommodationType: txt.includes("house") || txt.includes("villa") ? "House" : "Apartment",
    };
  }
  if (hasRooms && (txt.includes("apartment") || txt.includes("flat") || txt.includes("bhk"))) {
    return { primaryType: "Apartment", accommodationType: "Apartment" };
  }
  if (hasRooms && (txt.includes("house") || txt.includes("villa") || txt.includes("bungalow"))) {
    return { primaryType: "House", accommodationType: "House" };
  }
  return { primaryType: "RealEstateListing" };
}

/**
 * Builds structured data for Real Estate / Accommodation listings without fabricating
 * VacationRental-only properties on commercial floor/land listings.
 */
export function buildPropertyOrAccommodationSchema(
  input: PropertyAccommodationInput
): SchemaNode {
  const { property, owner, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const currency = (property.currency || input.defaultCurrency || "INR").toUpperCase();

  const { primaryType, accommodationType } = resolvePropertySchemaType(property);
  const images = collectAbsoluteImages(
    [property.image_url, property.default_image_url, property.featured_image],
    origin,
    8
  );

  const price = toPositivePrice(property.price ?? property.rental_amount);
  const lat = Number(property.latitude);
  const lng = Number(property.longitude);
  const hasGeo =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0);

  const amenitiesList: SchemaNode[] = Array.isArray(property.amenities)
    ? property.amenities
        .filter((a: unknown) => typeof a === "string" && a.trim())
        .map((a: string) => ({
          "@type": "LocationFeatureSpecification",
          name: a.trim(),
          value: true,
        }))
    : [];

  const addressNode =
    property.address || property.city || property.state
      ? {
          "@type": "PostalAddress",
          streetAddress: property.address || undefined,
          addressLocality: property.locality || property.suburb || property.city || undefined,
          addressRegion: property.state || undefined,
          addressCountry: property.country || "IN",
        }
      : undefined;

  const geoNode = hasGeo
    ? {
        "@type": "GeoCoordinates",
        latitude: lat,
        longitude: lng,
      }
    : undefined;

  const builtUpArea = Number(property.built_up_area || property.area_sqft);
  const floorSize =
    Number.isFinite(builtUpArea) && builtUpArea > 0
      ? {
          "@type": "QuantitativeValue",
          value: builtUpArea,
          unitCode:
            String(property.area_unit || "").toLowerCase().includes("meter") ||
            String(property.area_unit || "").toLowerCase().includes("sqm")
              ? "MTK"
              : "FTK",
        }
      : undefined;

  if (primaryType === "VacationRental") {
    return {
      "@type": "VacationRental",
      "@id": `${absUrl}#vacation-rental`,
      identifier: String(property.id),
      name: String(property.name || property.title || "Vacation Rental").trim(),
      description: stripHtmlForSchema(property.description, 1000),
      url: absUrl,
      ...(images ? { image: images } : {}),
      ...(addressNode ? { address: addressNode } : {}),
      ...(geoNode ? { geo: geoNode } : {}),
      containsPlace: {
        "@type": accommodationType || "Accommodation",
        ...(property.bedrooms ? { numberOfBedrooms: Number(property.bedrooms) } : {}),
        ...(property.bathrooms ? { numberOfBathroomsTotal: Number(property.bathrooms) } : {}),
        ...(floorSize ? { floorSize } : {}),
        ...(amenitiesList.length > 0 ? { amenityFeature: amenitiesList } : {}),
      },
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

  return {
    "@type": primaryType,
    "@id": `${absUrl}#property`,
    name: String(property.name || property.title || "Property Listing").trim(),
    description: stripHtmlForSchema(property.description, 1000),
    url: absUrl,
    ...(images ? { image: images } : {}),
    ...(addressNode ? { address: addressNode } : {}),
    ...(geoNode ? { geo: geoNode } : {}),
    ...(property.bedrooms ? { numberOfBedrooms: Number(property.bedrooms) } : {}),
    ...(property.bathrooms ? { numberOfBathroomsTotal: Number(property.bathrooms) } : {}),
    ...(floorSize ? { floorSize } : {}),
    ...(amenitiesList.length > 0 ? { amenityFeature: amenitiesList } : {}),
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
