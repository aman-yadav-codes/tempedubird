import { redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { parseDiscoverySeoSlug, buildDiscoverySeoUrl } from "@/lib/utils/seo-slug";
import CustomerExplorePage from "@/app/(public)/explore/page";
import { extractStaffUserIdFromSlug } from "@/lib/queries/professional-detail";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }> | { id: string };
}): Promise<Metadata> {
  const resolved = await params;
  const rawId = resolved.id;
  const { categorySlug, categoryName, city } = parseDiscoverySeoSlug(rawId);
  const locationText = city ? ` in ${city.charAt(0).toUpperCase() + city.slice(1)}` : "";
  const catText = categoryName || (categorySlug ? categorySlug.replace(/-/g, " ") : "Professionals & Consultants");
  return {
    title: `${catText}${locationText} | 143Panda`,
    description: `Discover verified experts, doctors, tutors, and consultants${locationText}.`,
  };
}

export default async function ProfessionalsAliasOrListingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }> | { id: string };
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolvedParams = await params;
  const rawId = resolvedParams.id;
  if (rawId.toLowerCase().startsWith("in-") && rawId.length > 3) {
    redirect(`/professionals-in-${rawId.slice(3).toLowerCase()}`);
  }
  const numId = /^\d+$/.test(rawId) ? parseInt(rawId, 10) : 0;

  // 1. If it's a numeric ID or single-person slug (doesn't contain "-in-" and not a listing category)
  if (extractStaffUserIdFromSlug(rawId)) {
    redirect(`/professional/${rawId}`);
  }
  if (numId > 0) {
    const profCheck = await db.query(
      `SELECT id, slug FROM professional_profiles WHERE id = $1 AND COALESCE(is_active, TRUE) = TRUE LIMIT 1`,
      [numId]
    );
    if (profCheck.rows.length > 0) {
      redirect(`/professional/${profCheck.rows[0].slug || profCheck.rows[0].id}`);
    }
    const staffCheck = await db.query(
      `SELECT professional_slug FROM user_profiles WHERE user_id = $1 AND NULLIF(TRIM(professional_slug), '') IS NOT NULL LIMIT 1`,
      [numId]
    );
    if (staffCheck.rows.length > 0) {
      redirect(`/professional/${staffCheck.rows[0].professional_slug}`);
    }
  } else if (!rawId.includes("-in-") && !rawId.startsWith("all-") && !rawId.startsWith("in-")) {
    const profCheck = await db.query(
      `SELECT id, slug FROM professional_profiles WHERE LOWER(slug) = LOWER($1) AND COALESCE(is_active, TRUE) = TRUE LIMIT 1`,
      [rawId]
    );
    if (profCheck.rows.length > 0) {
      redirect(`/professional/${profCheck.rows[0].slug || profCheck.rows[0].id}`);
    }
    const staffCheck = await db.query(
      `SELECT professional_slug FROM user_profiles WHERE LOWER(professional_slug) = LOWER($1) LIMIT 1`,
      [rawId]
    );
    if (staffCheck.rows.length > 0) {
      redirect(`/professional/${staffCheck.rows[0].professional_slug}`);
    }
  }

  // 2. Otherwise it's a category/location listing SEO URL (e.g. "doctors-and-healthcare-in-varanasi")
  const { categorySlug, categoryName, city } = parseDiscoverySeoSlug(rawId);
  const sp = searchParams ? await searchParams : {};
  const query = typeof sp.q === "string" ? sp.q : "";
  const canonicalUrl = buildDiscoverySeoUrl({ type: "professional", category: categorySlug, location: city });
  if (canonicalUrl) {
    redirect(query ? `${canonicalUrl}?q=${encodeURIComponent(query)}` : canonicalUrl);
  }

  return (
    <CustomerExplorePage
      initialType="professional"
      initialCategory={categorySlug}
      initialCategoryName={categoryName}
      initialCity={city}
      initialQuery={query}
    />
  );
}

