import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteUrl,
  toPositivePrice,
} from "./site-config";
import { buildOfferSchema } from "./offer";

export interface HotelRoomSchemaInput {
  room: Record<string, any>;
  hotel?: Record<string, any> | null;
  canonicalUrl: string;
  origin?: string;
  defaultCurrency?: string;
}

/**
 * Resolves the most appropriate accommodation container @type (Hotel / Hostel / Resort / BedAndBreakfast / LodgingBusiness).
 */
export function resolveLodgingSchemaType(
  source: {
    category_name?: string | null;
    subcategory_name?: string | null;
    business_type?: string | null;
    name?: string | null;
    title?: string | null;
  }
): string {
  const txt = [
    source.category_name,
    source.subcategory_name,
    source.business_type,
    source.name,
    source.title,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (txt.includes("hostel") || txt.includes("dorm")) return "Hostel";
  if (txt.includes("resort")) return "Resort";
  if (txt.includes("camp")) return "Campground";
  if (txt.includes("bed & breakfast") || txt.includes("bed and breakfast") || txt.includes("guest house")) {
    return "BedAndBreakfast";
  }
  if (txt.includes("safari") || txt.includes("lodge") || txt.includes("pg")) return "LodgingBusiness";
  return "Hotel";
}

/**
 * Builds structured data for Hotel / Room stays (linking Hotel -> containsPlace HotelRoom + nightly Offer).
 */
export function buildHotelAndRoomSchema(input: HotelRoomSchemaInput): SchemaNode {
  const { room, hotel, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const currency = (room.currency || input.defaultCurrency || "INR").toUpperCase();

  const images = collectAbsoluteImages(
    [room.image_url, room.default_image_url, room.featured_image, hotel?.logo_url],
    origin,
    10
  );

  const nightlyPrice = toPositivePrice(room.price_per_night ?? room.price ?? room.regular_price);
  const maxGuests =
    (Number(room.max_adults || 0) || 0) + (Number(room.max_children || 0) || 0);

  const amenitiesArr: SchemaNode[] = Array.isArray(room.amenities)
    ? room.amenities
        .filter((a: unknown) => typeof a === "string" && a.trim())
        .map((name: string) => ({
          "@type": "LocationFeatureSpecification",
          name: name.trim(),
          value: true,
        }))
    : [];

  const roomEntity: SchemaNode = {
    "@type": "HotelRoom",
    "@id": `${absUrl}#room`,
    name: String(room.name || room.title || "Hotel Room").trim(),
    description: stripHtmlForSchema(room.description, 800),
    ...(images ? { image: images } : {}),
    ...(room.room_size_sqft
      ? {
          floorSize: {
            "@type": "QuantitativeValue",
            value: Number(room.room_size_sqft),
            unitCode: "FTK",
          },
        }
      : {}),
    ...(maxGuests > 0
      ? {
          occupancy: {
            "@type": "QuantitativeValue",
            maxValue: maxGuests,
          },
        }
      : {}),
    ...(room.number_of_beds ? { bed: { "@type": "BedDetails", numberOfBeds: Number(room.number_of_beds) } } : {}),
    ...(amenitiesArr.length > 0 ? { amenityFeature: amenitiesArr } : {}),
    ...(nightlyPrice !== undefined
      ? {
          offers: buildOfferSchema({
            price: nightlyPrice,
            currency,
            url: absUrl,
            origin,
          }),
        }
      : {}),
  };

  const hotelCity = hotel?.city || room.business_city;
  const hotelLocality = hotel?.locality || room.business_locality;
  const hotelState = hotel?.state || room.business_state;
  const lodgingType = resolveLodgingSchemaType({
    category_name: room.category_name || hotel?.category_name,
    subcategory_name: room.subcategory_name,
    business_type: hotel?.business_type,
    name: hotel?.name || room.business_name,
    title: room.title || room.name,
  });

  if (!hotel?.name && !room.business_name) {
    return roomEntity;
  }

  return {
    "@type": lodgingType,
    "@id": `${absUrl}#lodging`,
    name: String(hotel?.name || room.business_name).trim(),
    url: absUrl,
    ...(images ? { image: images } : {}),
    ...(hotel?.phone || room.business_phone
      ? { telephone: String(hotel?.phone || room.business_phone).trim() }
      : {}),
    ...(hotelCity || hotelLocality || hotelState
      ? {
          address: {
            "@type": "PostalAddress",
            addressLocality: hotelLocality || hotelCity || undefined,
            addressRegion: hotelState || undefined,
            addressCountry: "IN",
          },
        }
      : {}),
    ...(room.check_in_time ? { checkinTime: String(room.check_in_time) } : {}),
    ...(room.check_out_time ? { checkoutTime: String(room.check_out_time) } : {}),
    ...(nightlyPrice !== undefined ? { priceRange: `${currency} ${nightlyPrice}` } : {}),
    containsPlace: roomEntity,
  };
}
