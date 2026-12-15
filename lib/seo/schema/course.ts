import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  collectAbsoluteImages,
  stripHtmlForSchema,
  toAbsoluteUrl,
  toPositivePrice,
} from "./site-config";
import { buildReviewsAndAggregateRating, type RawReviewRecord } from "./review";

export interface CourseSchemaInput {
  course: Record<string, any>;
  institution?: Record<string, any> | null;
  reviews?: RawReviewRecord[];
  canonicalUrl: string;
  origin?: string;
  defaultCurrency?: string;
}

export function buildCourseSchema(input: CourseSchemaInput): SchemaNode {
  const { course, institution, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const currency = (input.defaultCurrency || "INR").toUpperCase();

  const images = collectAbsoluteImages(
    [course.thumbnail_url, course.thumbnail, course.icon_url, institution?.logo_url],
    origin,
    5
  );

  const fee = toPositivePrice(course.fee_amount ?? course.fee ?? course.price);
  const instName =
    institution?.name ||
    course.institute ||
    course.institution_name ||
    course.business_name ||
    course.university_name;

  const reviewData = buildReviewsAndAggregateRating(input.reviews || [], {
    targetSchemaType: "Course",
    enforceGoogleSelfServingPolicy: false,
  });

  const teachingMethod = String(course.teachingMethod || course.delivery_mode || "").toLowerCase();
  const courseMode = teachingMethod.includes("online")
    ? "online"
    : teachingMethod.includes("hybrid")
      ? "blended"
      : "onsite";

  return {
    "@type": "Course",
    "@id": `${absUrl}#course`,
    name: String(
      course.programName || course.course_name || course.name || course.title || "Course"
    ).trim(),
    description: stripHtmlForSchema(course.description || course.about, 1000),
    url: absUrl,
    ...(course.code ? { courseCode: String(course.code) } : {}),
    ...(images ? { image: images } : {}),
    ...(instName
      ? {
          provider: {
            "@type": "EducationalOrganization",
            name: String(instName).trim(),
            ...(institution?.slug
              ? { url: toAbsoluteUrl(`/business/${institution.slug}`, origin) }
              : {}),
          },
        }
      : {}),
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode,
      ...(course.duration || course.duration_unit
        ? {
            courseWorkload: String(
              course.duration ||
                `${course.duration_value || 1} ${course.duration_unit || "Year"}`
            ),
          }
        : {}),
      ...(institution?.city
        ? {
            location: {
              "@type": "Place",
              name: instName || institution.city,
              address: {
                "@type": "PostalAddress",
                addressLocality: institution.city,
                addressRegion: institution.state || undefined,
                addressCountry: "IN",
              },
            },
          }
        : {}),
    },
    ...(fee !== undefined
      ? {
          offers: {
            "@type": "Offer",
            category: "Paid",
            price: fee,
            priceCurrency: currency,
            availability: "https://schema.org/InStock",
            url: absUrl,
          },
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
