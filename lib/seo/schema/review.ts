import type { SchemaNode } from "./types";
import { stripHtmlForSchema } from "./site-config";

export interface RawReviewRecord {
  id?: number | string;
  rating?: number | string | null;
  title?: string | null;
  review?: string | null;
  comment?: string | null;
  user_name?: string | null;
  reviewer_name?: string | null;
  created_at?: string | Date | null;
  status?: string | null;
  is_approved?: boolean | null;
}

const APPROVED_STATUSES = new Set(["approved", "active", "published", ""]);

/**
 * Filters reviews strictly to approved/public DB rows with valid 1-5 ratings.
 * Never fabricates or includes unapproved/deleted/hidden reviews.
 */
export function filterPublicValidReviews(
  reviews: RawReviewRecord[] = []
): Array<RawReviewRecord & { numericRating: number }> {
  const valid: Array<RawReviewRecord & { numericRating: number }> = [];
  const seenKeys = new Set<string>();

  for (const r of reviews) {
    if (!r) continue;
    if (r.is_approved === false) continue;
    const statusNorm = String(r.status || "").trim().toLowerCase();
    if (statusNorm && !APPROVED_STATUSES.has(statusNorm)) continue;

    const ratingNum = Number(r.rating);
    if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) continue;

    const dedupeKey = r.id
      ? `id:${r.id}`
      : `txt:${(r.user_name || r.reviewer_name || "").toLowerCase()}|${ratingNum}|${(r.comment || r.review || "").slice(0, 40).toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    valid.push({ ...r, numericRating: Number(ratingNum.toFixed(1)) });
  }

  return valid;
}

/**
 * Computes accurate AggregateRating & Review JSON-LD blocks strictly from published DB rows.
 * Respects Google's self-serving review restriction for LocalBusiness & Organization when enabled.
 */
export function buildReviewsAndAggregateRating(
  reviews: RawReviewRecord[] = [],
  options?: {
    targetSchemaType?: string;
    enforceGoogleSelfServingPolicy?: boolean;
    maxReviews?: number;
  }
): {
  aggregateRating?: SchemaNode;
  review?: SchemaNode[];
  eligible: boolean;
  reason?: string;
} {
  const enforcePolicy = options?.enforceGoogleSelfServingPolicy !== false;
  const schemaType = (options?.targetSchemaType || "").toLowerCase();

  const selfServingBlockedRoots = [
    "localbusiness",
    "organization",
    "restaurant",
    "hotel",
    "lodgingbusiness",
    "hospital",
    "dentist",
    "school",
    "collegeoruniversity",
    "realestateagent",
    "autodealer",
    "travelagency",
    "sportsactivitylocation",
    "beautysalon",
    "hairsalon",
    "bankorcreditunion",
    "insuranceagency",
    "veterinarycare",
    "professionalservice",
    "store",
    "cafeorcoffeeshop",
  ];

  if (
    enforcePolicy &&
    selfServingBlockedRoots.some((t) => schemaType === t)
  ) {
    return {
      eligible: false,
      reason:
        "Google prohibits self-serving Review snippets directly on LocalBusiness/Organization entities.",
    };
  }

  const valid = filterPublicValidReviews(reviews);
  if (valid.length === 0) {
    return { eligible: false, reason: "No published approved reviews in database." };
  }

  const total = valid.reduce((sum, r) => sum + r.numericRating, 0);
  const avg = Number((total / valid.length).toFixed(2));

  const maxReviews = options?.maxReviews ?? 10;
  const reviewNodes: SchemaNode[] = valid.slice(0, maxReviews).map((r) => {
    const body = stripHtmlForSchema(r.review || r.comment || r.title, 1000);
    const authorName = (r.user_name || r.reviewer_name || "Verified Customer").trim();
    const published =
      r.created_at && !isNaN(new Date(r.created_at).getTime())
        ? new Date(r.created_at).toISOString().split("T")[0]
        : undefined;

    return {
      "@type": "Review",
      author: {
        "@type": "Person",
        name: authorName,
      },
      ...(published ? { datePublished: published } : {}),
      ...(r.title ? { name: stripHtmlForSchema(r.title, 120) } : {}),
      ...(body ? { reviewBody: body } : {}),
      reviewRating: {
        "@type": "Rating",
        ratingValue: r.numericRating,
        bestRating: 5,
        worstRating: 1,
      },
    };
  });

  return {
    eligible: true,
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: avg,
      reviewCount: valid.length,
      bestRating: 5,
      worstRating: 1,
    },
    review: reviewNodes,
  };
}
