import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteUrl,
  toPositivePrice,
} from "./site-config";
import { buildOfferSchema } from "./offer";

export interface EventSchemaInput {
  event: Record<string, any>;
  owner?: Record<string, any> | null;
  canonicalUrl: string;
  origin?: string;
  defaultCurrency?: string;
}

export function resolveEventSchemaType(event: Record<string, any>): string {
  const txt = [event.category_name, event.subcategory_name, event.title, event.name]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (txt.includes("music") || txt.includes("concert") || txt.includes("festival")) {
    return "MusicEvent";
  }
  if (txt.includes("sport") || txt.includes("tournament") || txt.includes("marathon") || txt.includes("cricket")) {
    return "SportsEvent";
  }
  if (txt.includes("workshop") || txt.includes("seminar") || txt.includes("webinar") || txt.includes("academic") || txt.includes("exam")) {
    return "EducationEvent";
  }
  if (txt.includes("business") || txt.includes("expo") || txt.includes("conference") || txt.includes("summit") || txt.includes("corporate")) {
    return "BusinessEvent";
  }
  return "Event";
}

function combineIsoDateTime(
  dateVal?: string | Date | null,
  timeVal?: string | null
): string | undefined {
  if (!dateVal) return undefined;
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return undefined;
  const datePart = d.toISOString().split("T")[0];
  if (timeVal && /^\d{1,2}:\d{2}/.test(String(timeVal).trim())) {
    const cleanTime = String(timeVal).trim().slice(0, 5).padStart(5, "0");
    return `${datePart}T${cleanTime}:00`;
  }
  return datePart;
}

export function buildEventSchema(input: EventSchemaInput): SchemaNode {
  const { event, owner, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const currency = (event.currency || input.defaultCurrency || "INR").toUpperCase();
  const schemaType = resolveEventSchemaType(event);

  const images = collectAbsoluteImages(
    [event.image_url, event.default_image_url, event.featured_image],
    origin,
    8
  );

  const startDate = combineIsoDateTime(event.start_date || event.created_at, event.start_time);
  const endDate = combineIsoDateTime(event.end_date || event.start_date, event.end_time);

  const eventCity = event.city || owner?.city;
  const eventState = event.state || owner?.state;
  const eventStreet = event.address || event.complete_address || owner?.address;
  const eventVenueName = event.venue_name || owner?.name || eventCity;

  const hasOnline = Boolean(event.online_meeting_url && /^https?:\/\//i.test(String(event.online_meeting_url)));
  const hasVenue = Boolean(eventVenueName || eventStreet || eventCity || eventState);

  const physicalLocation: SchemaNode | undefined = hasVenue
    ? {
        "@type": "Place",
        name: eventVenueName || "Event Venue",
        address: {
          "@type": "PostalAddress",
          streetAddress: eventStreet || undefined,
          addressLocality: eventCity || undefined,
          addressRegion: eventState || undefined,
          addressCountry: event.country || owner?.country || "IN",
        },
      }
    : undefined;

  const virtualLocation: SchemaNode | undefined = hasOnline
    ? {
        "@type": "VirtualLocation",
        url: String(event.online_meeting_url).trim(),
      }
    : undefined;

  const locationField =
    physicalLocation && virtualLocation
      ? [physicalLocation, virtualLocation]
      : virtualLocation || physicalLocation;

  const attendanceMode =
    physicalLocation && virtualLocation
      ? "https://schema.org/MixedEventAttendanceMode"
      : virtualLocation
        ? "https://schema.org/OnlineEventAttendanceMode"
        : "https://schema.org/OfflineEventAttendanceMode";

  const price = event.is_free ? 0 : toPositivePrice(event.price);
  const organizerName = owner?.name || event.organizer_name || event.business_name;

  return {
    "@type": schemaType,
    "@id": `${absUrl}#event`,
    name: String(event.title || event.name || "Event").trim(),
    description: stripHtmlForSchema(event.description, 1000),
    url: absUrl,
    ...(images ? { image: images } : {}),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    eventAttendanceMode: attendanceMode,
    eventStatus: "https://schema.org/EventScheduled",
    ...(locationField ? { location: locationField } : {}),
    ...(organizerName
      ? {
          organizer: {
            "@type": "Organization",
            name: String(organizerName).trim(),
            ...(owner?.slug ? { url: toAbsoluteUrl(`/business/${owner.slug}`, origin) } : {}),
          },
        }
      : {}),
    ...(event.performers
      ? {
          performer: {
            "@type": "PerformingGroup",
            name: stripHtmlForSchema(event.performers, 120),
          },
        }
      : {}),
    ...(price !== undefined
      ? {
          offers:
            price === 0
              ? {
                  "@type": "Offer",
                  price: 0,
                  priceCurrency: currency,
                  availability: "https://schema.org/InStock",
                  url: absUrl,
                }
              : buildOfferSchema({ price, currency, url: absUrl, origin }),
        }
      : {}),
  };
}
