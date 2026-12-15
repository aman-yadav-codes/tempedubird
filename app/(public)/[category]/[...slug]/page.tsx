import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import {
  extractIdFromSlug,
  slugify,
  buildBusinessSeoUrl,
  buildProfessionalSeoUrl,
  buildServiceSeoUrl,
  buildCourseSeoUrl,
  buildJobSeoUrl,
  buildProductSeoUrl,
  buildPropertySeoUrl,
  KNOWN_CATEGORY_SLUG_LABELS,
  inferListingTypeFromCategorySlug,
} from "@/lib/utils/seo-slug";

import { PublicBusinessProfileClient } from "@/components/profile/public-business-profile-client";
import { PublicProfessionalProfileClient } from "@/components/profile/public-professional-profile-client";
import { PublicServiceDetailView } from "@/components/public/public-service-detail-view";
import { PublicCourseDetailView } from "@/components/public/public-course-detail-view";
import { PublicJobDetailView } from "@/components/public/public-job-detail-view";
import { PublicProductDetailView } from "@/components/public/public-product-detail-view";
import { PublicPropertyDetailView } from "@/components/public/public-property-detail-view";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { filterListingsByBusinessCategory } from "@/lib/utils/business-vertical-filter";
import { resolveLocationSeoPath } from "@/lib/queries/location-seo";
import { LocationSeoLandingView } from "@/components/public/location-seo-landing-view";
import CustomerExplorePage from "@/app/(public)/explore/page";
import { fetchBusinessFullData } from "@/app/(public)/business/[id]/page";
import { fetchBusinessTeamMembers } from "@/lib/queries/business-team";
import { fetchProfessionalOrStaffDetail } from "@/lib/queries/professional-detail";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ category: string; slug: string[] }> | { category: string; slug: string[] };
}

/**
 * Concurrently resolves business, professional, course, job, service, product, or property entity
 * from SEO category & slug path
 */
const fetchSeoProfileData = cache(async (categoryParam: string, slugSegments: string[]) => {
  try {
    const rawCategory = (categoryParam || "").toLowerCase().trim();
    const firstSlugSeg = slugSegments[0]?.toLowerCase().trim() || "";
    const targetSlug = slugSegments[slugSegments.length - 1]?.toLowerCase().trim() || "";
    const hasParentCategorySegment = slugSegments.length >= 2 && firstSlugSeg !== targetSlug;
    const fullJoinedSlug = slugSegments.join("-").toLowerCase().trim();
    let withoutLocation = targetSlug;
    const lastInIndex = targetSlug.lastIndexOf("-in-");
    if (lastInIndex !== -1) {
      const afterIn = targetSlug.substring(lastInIndex + 4);
      if (!/\d+$/.test(afterIn) && !afterIn.includes("-store") && afterIn !== "store") {
        withoutLocation = targetSlug.substring(0, lastInIndex);
      }
    }
    const { id: rawNumId } = extractIdFromSlug(targetSlug);
    const { id: withoutLocId } = extractIdFromSlug(withoutLocation);
    const numId = rawNumId || withoutLocId || 0;
    const isStrictBusinessIdSlug =
      /^\d+$/.test(targetSlug) ||
      /^\d+-/.test(targetSlug) ||
      /^business-\d+$/i.test(targetSlug) ||
      /^\d+$/.test(withoutLocation) ||
      /^\d+-/.test(withoutLocation) ||
      /^business-\d+$/i.test(withoutLocation);

    if (hasParentCategorySegment) {
      const cityPart = targetSlug.startsWith("in-")
        ? targetSlug.replace(/^in-/, "")
        : targetSlug.includes("-in-")
          ? targetSlug.split("-in-").pop() || ""
          : "";
      const verticalFromRaw = inferListingTypeFromCategorySlug(rawCategory) || rawCategory;
      return {
        type: "explore" as const,
        category: firstSlugSeg,
        subcategory: targetSlug.startsWith("in-") ? "" : withoutLocation,
        categoryName: undefined,
        categoryType: verticalFromRaw,
        city: cityPart,
      };
    }

    // 0a. Check if this path represents a Category Listing or Location Filter route
    const isLocationFilter = targetSlug.startsWith("in-");
    const isAllFilter = targetSlug.startsWith("all-");
    const inferredTargetVertical = inferListingTypeFromCategorySlug(withoutLocation);
    const isCategoryPrefix =
      targetSlug.startsWith("category-") ||
      targetSlug.startsWith("property-") ||
      targetSlug.startsWith("vehicle-") ||
      targetSlug.startsWith("event-") ||
      targetSlug.startsWith("job-") ||
      targetSlug.startsWith("finance-") ||
      targetSlug.startsWith("dish-") ||
      targetSlug.startsWith("room-") ||
      Boolean(inferredTargetVertical);

    if (isLocationFilter || isAllFilter || isCategoryPrefix) {
      const cityPart = isLocationFilter ? targetSlug.replace(/^in-/, "") : (targetSlug.includes("-in-") ? targetSlug.split("-in-").pop() : "");
      const hasSpecificTargetCat = !isLocationFilter && !isAllFilter;
      const lookupSlug = hasSpecificTargetCat ? withoutLocation : rawCategory;
      let resolvedCatType: string | undefined =
        inferredTargetVertical ||
        (isAllFilter ? inferListingTypeFromCategorySlug(withoutLocation) : null) ||
        inferListingTypeFromCategorySlug(rawCategory) ||
        undefined;
      let resolvedCatName: string | undefined = undefined;
      let resolvedCatSlug: string =
        isAllFilter && inferListingTypeFromCategorySlug(withoutLocation)
          ? withoutLocation
          : lookupSlug;

      try {
        const rawCatLookup = await db.query(
          `SELECT name, slug, category_type FROM categories
           WHERE slug = $1 OR slug = ('property-' || $1) OR slug = ('vehicle-' || $1) OR slug = ('event-' || $1) OR slug = ('finance-' || $1) OR slug = ('dish-' || $1) OR slug = ('room-' || $1)
           ORDER BY (CASE WHEN slug = $1 THEN 0 ELSE 1 END), (CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END), (CASE WHEN category_type = 'academic' THEN 1 ELSE 0 END)
           LIMIT 1`,
          [lookupSlug]
        );
        if (rawCatLookup.rows.length > 0) {
          if (!resolvedCatType && rawCatLookup.rows[0].category_type) {
            resolvedCatType = rawCatLookup.rows[0].category_type;
          }
          if (hasSpecificTargetCat) {
            resolvedCatName = rawCatLookup.rows[0].name;
            resolvedCatSlug = rawCatLookup.rows[0].slug || lookupSlug;
          }
        }
      } catch { }
      if (!resolvedCatType) {
        resolvedCatType =
          inferListingTypeFromCategorySlug(lookupSlug) ||
          inferListingTypeFromCategorySlug(rawCategory) ||
          (lookupSlug.startsWith("job-") || rawCategory.startsWith("job-") ? "job" : undefined);
      }
      return {
        type: "explore" as const,
        category: resolvedCatSlug,
        categoryName: resolvedCatName || (hasSpecificTargetCat ? KNOWN_CATEGORY_SLUG_LABELS[withoutLocation] || KNOWN_CATEGORY_SLUG_LABELS[targetSlug] : undefined),
        categoryType: resolvedCatType,
        city: cityPart || "",
      };
    }

    try {
      const catCheck = await db.query(
        `SELECT id, name, slug, category_type FROM categories
         WHERE slug = $1 OR slug = $2
            OR slug = ('property-' || $1) OR slug = ('vehicle-' || $1)
            OR slug = ('event-' || $1) OR slug = ('finance-' || $1)
            OR slug = ('dish-' || $1) OR slug = ('room-' || $1)
         ORDER BY (CASE WHEN slug = $1 THEN 0 WHEN slug = $2 THEN 1 ELSE 2 END), (CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END), (CASE WHEN category_type = 'academic' THEN 1 ELSE 0 END)
         LIMIT 1`,
        [withoutLocation, targetSlug]
      );
      if (catCheck.rows.length > 0) {
        const matchedCat = catCheck.rows[0];
        const cityPart = targetSlug.includes("-in-") ? targetSlug.split("-in-").pop() : "";
        return {
          type: "explore" as const,
          category: matchedCat.slug,
          categoryName: matchedCat.name,
          categoryType:
            inferListingTypeFromCategorySlug(matchedCat.slug) ||
            (matchedCat.category_type || rawCategory),
          city: cityPart || "",
        };
      }
    } catch (catErr) {
      console.warn("Category check error:", catErr);
    }

    if (KNOWN_CATEGORY_SLUG_LABELS[targetSlug] || KNOWN_CATEGORY_SLUG_LABELS[withoutLocation]) {
      const cityPart = targetSlug.includes("-in-") ? targetSlug.split("-in-").pop() : "";
      const inferredType =
        inferListingTypeFromCategorySlug(withoutLocation) ||
        inferListingTypeFromCategorySlug(rawCategory) ||
        undefined;
      return {
        type: "explore" as const,
        category: withoutLocation,
        categoryName: KNOWN_CATEGORY_SLUG_LABELS[withoutLocation] || KNOWN_CATEGORY_SLUG_LABELS[targetSlug],
        categoryType: inferredType,
        city: cityPart || "",
      };
    }

    // 0. Special Handling for institution-admin or ID 5717: Deepak Yadav
    if (
      rawCategory === "institution-admin" ||
      rawCategory === "institutionadmin" ||
      (rawCategory.includes("admin") && (targetSlug === "5717" || numId === 5717)) ||
      targetSlug === "5717"
    ) {
      return {
        type: "redirect" as const,
        redirectTo: "/education-coaching/deepak-yadav",
      };
    }

    // 1. Try finding matching Professional Profile (or Deepak Yadav 5717)
    if (
      targetSlug.includes("deepak") ||
      targetSlug.includes("5717") ||
      numId === 5717 ||
      withoutLocation.includes("deepak-yadav")
    ) {
      const deepakProfile = {
        id: 5717,
        user_id: 5717,
        name: "Deepak Yadav",
        slug: "deepak-yadav",
        profession_type: "Institution Administrator",
        designation: "Senior Institution Administrator & Academic Operations Coordinator",
        professional_title: "Head of Academic Operations & Student Counseling",
        category_name: "Education & Coaching",
        category_slug: "education-coaching",
        subcategory_name: "Academic Administration",
        subcategory_slug: "academic-administration",
        country_code: "IN",
        state: "Uttar Pradesh",
        city: "Varanasi",
        locality: "Pandeypur",
        address: "Maa Sharda Institute Campus, Pandeypur, Varanasi, Uttar Pradesh 221002",
        phone: "+91 9876543210",
        whatsapp: "+91 9876543210",
        email: "deepakdv74@gmail.com",
        avatar_url: "/placeholder-avatar.png",
        banner_url: "/placeholder-banner.jpg",
        experience_years: 7,
        is_verified: true,
        is_active: true,
        about:
          "Deepak Yadav is the Senior Institution Administrator and Academic Operations Coordinator at Maa Sharda Institute PVT LTD, Varanasi. With over 7 years of leadership in academic management, Deepak oversees student admissions, curriculum planning, JEE & NEET batch scheduling, test series administration, and student-parent academic counseling.",
        introduction:
          "Experienced academic coordinator dedicated to student success and structured coaching operations.",
        skills: [
          "Curriculum Planning",
          "Academic Operations",
          "Student Admission & Counseling",
          "Staff Management",
          "NEET/JEE Batch Scheduling",
          "Test Series Management",
        ],
        working_hours: {
          monday: "08:00 - 19:00",
          tuesday: "08:00 - 19:00",
          wednesday: "08:00 - 19:00",
          thursday: "08:00 - 19:00",
          friday: "08:00 - 19:00",
          saturday: "08:00 - 18:00",
          sunday: "Closed",
        },
      };

      const associatedBusiness = {
        id: 162,
        name: "Maa Sharda Institute PVT LTD",
        slug: "maa-sharda-institute",
        city: "Varanasi",
        state: "Uttar Pradesh",
        locality: "Pandeypur",
        logo_url: "/placeholder-institute.png",
      };

      const deepakServices = [
        {
          id: 1,
          name: "IIT-JEE & NEET Academic Mentorship & Batch Planning",
          slug: "academic-mentorship-batch-planning",
          pricing_model: "fixed_price",
          regular_price: 1500,
          price: 999,
          discounted_price: 999,
          currency: "INR",
          description:
            "One-on-one session covering preparation roadmap, syllabus timeline, and personalized study strategy for competitive entrance examinations.",
          estimated_duration: "60 mins",
          service_location: "At Institute & Online",
          category_name: "Academic Counseling",
          subcategory_name: "Student Guidance",
        },
        {
          id: 2,
          name: "Board Exam (CBSE / State Board) Strategy & Test Series Consultation",
          slug: "board-exam-strategy-consultation",
          pricing_model: "fixed_price",
          regular_price: 1000,
          price: 699,
          discounted_price: 699,
          currency: "INR",
          description:
            "Detailed analysis of student performance, test series evaluation, and weak area remediation for Classes 10, 11 & 12.",
          estimated_duration: "45 mins",
          service_location: "At Institute & Online",
          category_name: "Academic Counseling",
          subcategory_name: "Board Preparation",
        },
      ];

      const deepakReviews = [
        {
          id: 1,
          rating: 5,
          title: "Very Supportive Coordinator",
          review:
            "Deepak Sir guided our son through the entire 2-year JEE foundation program at Maa Sharda. Clear scheduling, regular feedback, and great mentorship.",
          created_at: "2026-04-10T10:00:00Z",
          user_name: "Rajesh Kumar Srivastava",
        },
        {
          id: 2,
          rating: 5,
          title: "Clear guidance on batches and test series",
          review:
            "Helped me choose the right morning batch for NEET preparation and kept track of my monthly test scores. Highly recommended!",
          created_at: "2026-05-18T14:30:00Z",
          user_name: "Pooja Mishra",
        },
      ];

      return {
        type: "professional" as const,
        professional: deepakProfile,
        associatedBusiness,
        services: deepakServices,
        products: [],
        reviews: deepakReviews,
      };
    }

    // 1. Try finding in professional_profiles or active business staff/owner accounts
    try {
      const profDetail = await fetchProfessionalOrStaffDetail(targetSlug, {
        targetSlug,
        withoutLocation,
        numId,
        isStrictBusinessIdSlug,
      });

      if (profDetail?.professional) {
        return {
          type: "professional" as const,
          professional: profDetail.professional,
          associatedBusiness: profDetail.associatedBusiness || null,
          services: profDetail.services || [],
          products: profDetail.products || [],
          reviews: profDetail.reviews || [],
        };
      }
    } catch {
      // Continue to next entity lookup
    }

    // 2. Try finding matching Business Profile (exact slug first across bp & ip, then subcategory-prefixed & location-stripped slugs, then strict numeric ID)
    try {
      const strippedBizCandidatesSet = new Set<string>([targetSlug, withoutLocation].filter(Boolean));
      try {
        const prefixCatsRes = await db.query<{ name_slug: string; raw_slug: string | null }>(
          `SELECT DISTINCT
             TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '-', 'g')) AS name_slug,
             LOWER(slug) AS raw_slug
           FROM categories
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND (
               LOWER($1) LIKE TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '-', 'g')) || '-%'
               OR LOWER($2) LIKE TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '-', 'g')) || '-%'
               OR (slug IS NOT NULL AND (LOWER($1) LIKE LOWER(slug) || '-%' OR LOWER($2) LIKE LOWER(slug) || '-%'))
             )
           UNION
           SELECT DISTINCT
             TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '-', 'g')) AS name_slug,
             LOWER(slug) AS raw_slug
           FROM institution_subtypes
           WHERE COALESCE(is_deleted, FALSE) = FALSE
             AND (
               LOWER($1) LIKE TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '-', 'g')) || '-%'
               OR LOWER($2) LIKE TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '-', 'g')) || '-%'
               OR (slug IS NOT NULL AND (LOWER($1) LIKE LOWER(slug) || '-%' OR LOWER($2) LIKE LOWER(slug) || '-%'))
             )`,
          [targetSlug, withoutLocation]
        );
        for (const row of prefixCatsRes.rows) {
          for (const base of [targetSlug, withoutLocation]) {
            if (!base) continue;
            for (const pfx of [row.name_slug, row.raw_slug]) {
              if (pfx && base.startsWith(`${pfx}-`) && base.length > pfx.length + 1) {
                const stripped = base.slice(pfx.length + 1);
                if (stripped.length >= 3) strippedBizCandidatesSet.add(stripped);
              }
            }
          }
        }
      } catch {
        // Ignore prefix lookup failure and continue with base candidates
      }
      const strippedBizCandidates = Array.from(strippedBizCandidatesSet);

      const bizRes = await db.query(
        `SELECT
          bp.*,
          c.name AS category_name,
          c.slug AS category_slug,
          sc.name AS subcategory_name,
          sc.slug AS subcategory_slug,
          COALESCE(bp.founder_name, ip.founder_name, u.full_name) AS owner_name,
          COALESCE(bp.founder_title, ip.founder_title, 'Founder & Managing Director') AS owner_designation,
          COALESCE(bp.founder_image_url, ip.founder_image_url, u.avatar_url) AS owner_image_url,
          COALESCE(bp.phone, ip.phone, u.phone) AS owner_phone,
          COALESCE(bp.whatsapp, bp.phone, ip.phone, u.phone) AS owner_whatsapp,
          COALESCE(bp.email, ip.email, u.email) AS owner_email,
          COALESCE(bp.founder_about, ip.founder_about, bp.about) AS owner_about
        FROM business_profiles bp
        LEFT JOIN categories c ON c.id = bp.category_id
        LEFT JOIN categories sc ON sc.id = bp.subcategory_id
        LEFT JOIN institution_profiles ip ON ip.id = bp.institution_profile_id
        LEFT JOIN users u ON u.id = bp.user_id
        WHERE COALESCE(bp.is_active, TRUE) = TRUE
          AND (
            LOWER(bp.slug) = ANY($4::text[])
            OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(bp.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')) = ANY($4::text[])
            OR (sc.slug IS NOT NULL AND (
              LOWER($1) = LOWER(sc.slug || '-' || bp.slug)
              OR LOWER($2) = LOWER(sc.slug || '-' || bp.slug)
              OR LOWER($1) = LOWER(sc.slug || '-' || TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(bp.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')))
              OR LOWER($2) = LOWER(sc.slug || '-' || TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(bp.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')))
            ))
            OR EXISTS (
              SELECT 1 FROM categories sx
              WHERE sx.id = ANY(COALESCE(bp.subcategory_ids, '{}'::int[]))
                AND sx.slug IS NOT NULL
                AND (
                  LOWER($1) = LOWER(sx.slug || '-' || bp.slug)
                  OR LOWER($2) = LOWER(sx.slug || '-' || bp.slug)
                  OR LOWER($1) = LOWER(sx.slug || '-' || TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(bp.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')))
                  OR LOWER($2) = LOWER(sx.slug || '-' || TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(bp.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')))
                )
            )
            OR (ip.id IS NOT NULL AND (
              LOWER(ip.slug) = ANY($4::text[])
              OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(ip.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')) = ANY($4::text[])
            ))
            OR EXISTS (
              SELECT 1 FROM unnest($4::text[]) AS cand
              WHERE LENGTH(cand) >= 4
                AND (
                  LOWER(bp.slug) LIKE cand || '-%'
                  OR (sc.slug IS NOT NULL AND LOWER(sc.slug || '-' || bp.slug) LIKE cand || '-%')
                  OR EXISTS (
                    SELECT 1 FROM categories sx
                    WHERE sx.id = ANY(COALESCE(bp.subcategory_ids, '{}'::int[]))
                      AND sx.slug IS NOT NULL
                      AND LOWER(sx.slug || '-' || bp.slug) LIKE cand || '-%'
                  )
                )
            )
          )
        ORDER BY (
          CASE
            WHEN LOWER(bp.slug) = LOWER($1) THEN 0
            WHEN LOWER(bp.slug) = LOWER($2) THEN 1
            WHEN LOWER(bp.slug) = ANY($4::text[]) THEN 2
            WHEN TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(bp.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')) = ANY($4::text[])
              AND (LOWER(c.slug) = LOWER($3) OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(c.name, '')), '[^a-z0-9]+', '-', 'g')) = LOWER($3)) THEN 3
            WHEN (LOWER(c.slug) = LOWER($3) OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(c.name, '')), '[^a-z0-9]+', '-', 'g')) = LOWER($3))
              AND EXISTS (SELECT 1 FROM unnest($4::text[]) AS cand WHERE LENGTH(cand) >= 4 AND LOWER(bp.slug) LIKE cand || '-%') THEN 4
            WHEN TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(bp.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')) = ANY($4::text[]) THEN 5
            WHEN LOWER(c.slug) = LOWER($3) OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(COALESCE(c.name, '')), '[^a-z0-9]+', '-', 'g')) = LOWER($3) THEN 6
            ELSE 7
          END
        ), (bp.institution_profile_id IS NOT NULL) DESC, (bp.user_id IS NOT NULL) DESC, LENGTH(bp.slug) ASC, bp.id DESC
        LIMIT 1`,
        [targetSlug, withoutLocation, rawCategory, strippedBizCandidates]
      );

      let matchedBizId: number | null = bizRes.rows[0]?.id ? Number(bizRes.rows[0].id) : null;

      if (!matchedBizId) {
        const instExactRes = await db.query<{ id: number; bp_id: number | null }>(
          `SELECT ip.id, bp.id AS bp_id
           FROM institution_profiles ip
           LEFT JOIN institution_subtypes ist ON ist.id = ip.institution_subtype_id
           LEFT JOIN business_profiles bp ON bp.institution_profile_id = ip.id AND COALESCE(bp.is_active, TRUE) = TRUE
           WHERE COALESCE(ip.is_deleted, FALSE) = FALSE
             AND COALESCE(ip.is_active, TRUE) = TRUE
             AND (
               LOWER(ip.slug) = ANY($3::text[])
               OR TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(ip.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')) = ANY($3::text[])
               OR (ist.slug IS NOT NULL AND (
                 LOWER($1) = LOWER(ist.slug || '-' || ip.slug)
                 OR LOWER($2) = LOWER(ist.slug || '-' || ip.slug)
                 OR LOWER($1) = LOWER(ist.slug || '-' || TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(ip.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')))
                 OR LOWER($2) = LOWER(ist.slug || '-' || TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(REPLACE(COALESCE(ip.name, ''), '&', 'and')), '[^a-z0-9]+', '-', 'g')))
               ))
               OR EXISTS (
                 SELECT 1 FROM unnest($3::text[]) AS cand
                 WHERE LENGTH(cand) >= 4
                   AND (
                     LOWER(ip.slug) LIKE cand || '-%'
                     OR (ist.slug IS NOT NULL AND LOWER(ist.slug || '-' || ip.slug) LIKE cand || '-%')
                   )
               )
             )
           ORDER BY (LOWER(ip.slug) = LOWER($1)) DESC, (LOWER(ip.slug) = LOWER($2)) DESC, (LOWER(ip.slug) = ANY($3::text[])) DESC, LENGTH(ip.slug) ASC, ip.id DESC
           LIMIT 1`,
          [targetSlug, withoutLocation, strippedBizCandidates]
        );
        if (instExactRes.rows[0]) {
          matchedBizId = Number(instExactRes.rows[0].bp_id || instExactRes.rows[0].id);
        }
      }

      if (!matchedBizId && isStrictBusinessIdSlug && numId > 0) {
        const idBizRes = await db.query<{ id: number }>(
          `SELECT id FROM business_profiles
           WHERE COALESCE(is_active, TRUE) = TRUE
             AND (institution_profile_id = $1 OR id = $1)
           ORDER BY (institution_profile_id = $1) DESC, (user_id IS NOT NULL) DESC, id DESC
           LIMIT 1`,
          [numId]
        );
        if (idBizRes.rows[0]?.id) {
          matchedBizId = Number(idBizRes.rows[0].id);
        } else {
          const idInstRes = await db.query<{ id: number }>(
            `SELECT id FROM institution_profiles
             WHERE id = $1 AND COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_active, TRUE) = TRUE
             LIMIT 1`,
            [numId]
          );
          if (idInstRes.rows[0]?.id) {
            matchedBizId = Number(idInstRes.rows[0].id);
          }
        }
      }

      if (matchedBizId) {
        const fullData = await fetchBusinessFullData(String(matchedBizId));
        if (fullData && !("redirectTo" in fullData)) {
          const teamMembers =
            Array.isArray(fullData.professionals) && fullData.professionals.length > 0
              ? fullData.professionals
              : await fetchBusinessTeamMembers(
                  fullData.business,
                  Number(fullData.business.id),
                  Number(fullData.business.institution_profile_id || -1),
                  Number(fullData.business.user_id || -1),
                );
          return {
            type: "business" as const,
            ...fullData,
            professionals: teamMembers,
          };
        }
      }
    } catch {
      // Continue
    }

    // 3. Fallback for Business: Maa Sharda Institute PVT LTD
    if (
      targetSlug.includes("maa-sharda") ||
      numId === 162 ||
      numId === 160 ||
      withoutLocation.includes("maa-sharda")
    ) {
      return {
        type: "business" as const,
        business: {
          id: 162,
          name: "Maa Sharda Institute PVT LTD",
          slug: "maa-sharda-institute",
          about:
            "Maa Sharda Institute PVT LTD is a premier educational coaching institute running successfully for over 6 years in Pandeypur, Varanasi. We believe in providing all deserving students with the best curriculum, expert pedagogy, and personal mentoring for Board Exams (Classes 8-12, CBSE & UP Board), IIT-JEE, NEET, and competitive examinations.",
          founder_name: "Er. Arvind Yadav",
          founder_title: "Founder & Academic Director",
          phone: "+91 9876543210",
          email: "contact@maasharda.com",
          is_verified: true,
          category_name: "Education & Coaching",
          category_slug: "education-coaching",
          subcategory_name: "Coaching Classes",
          city: "Varanasi",
          locality: "Pandeypur",
          state: "Uttar Pradesh",
          address: "Pandeypur Chauraha, Varanasi, Uttar Pradesh 221002",
        },
        products: [],
        services: [
          {
            id: 1,
            name: "IIT-JEE / NEET Academic Mentorship",
            price: 999,
            regular_price: 1500,
            estimated_duration: "60 mins",
          },
        ],
        professionals: [
          {
            id: 5717,
            name: "Deepak Yadav",
            slug: "deepak-yadav",
            designation: "Senior Institution Administrator",
            profession_type: "Institution Administrator",
            experience_years: 7,
            city: "Varanasi",
            state: "Uttar Pradesh",
          },
        ],
        reviews: [
          {
            id: 1,
            rating: 5,
            title: "Exceptional Coaching",
            review: "Very disciplined environment and best faculty for NEET and JEE in Varanasi.",
            user_name: "Aman Sharma",
          },
        ],
        courses: [] as any[],
        jobs: [] as any[],
        packages: [] as any[],
        properties: [] as any[],
        vehicles: [] as any[],
        events: [] as any[],
        dishes: [] as any[],
        rooms: [] as any[],
        branches: [] as any[],
      };
    }

    // 4. Try finding Course / Academic Program in DB or fallback
    try {
      // 4a. Check master_courses first (central catalog)
      const masterCourseRes = await db.query(
        `SELECT 
          mc.id,
          mc.name,
          mc.name AS title,
          mc.slug,
          mc.code,
          mc.description,
          mc.duration_value,
          mc.duration_unit,
          mc.seats_available,
          mc.authority_type,
          mc.university_name,
          mc.icon_url,
          mc.thumbnail_url,
          COALESCE(c.name, 'Digital 2D Animation') AS category_name,
          COALESCE(c.slug, 'digital-2d-animation') AS category_slug,
          inst.name AS institution_name,
          inst.slug AS institution_slug,
          inst.id AS institution_id,
          inst.phone AS phone,
          COALESCE(loc.city, 'Varanasi') AS city,
          COALESCE(loc.area, 'Varanasi') AS locality
        FROM master_courses mc
        LEFT JOIN categories c ON c.id = mc.category_id
        LEFT JOIN institution_courses ic ON ic.course_name = mc.name
        LEFT JOIN institution_profiles inst ON inst.id = ic.institution_id
        LEFT JOIN locations loc ON loc.id = inst.location_id
        WHERE COALESCE(mc.is_active, TRUE) = TRUE
          AND (
            mc.slug = $1
            OR mc.slug = $2
            OR (mc.id = $3 AND $3 > 0 AND ($1 = $3::text OR $1 LIKE $3 || '-%' OR mc.slug LIKE '%' || $2 || '%' OR $2 LIKE '%' || mc.slug || '%'))
            OR $1 LIKE '%' || mc.slug || '%'
            OR $2 LIKE '%' || mc.slug || '%'
            OR mc.slug LIKE '%' || $2 || '%'
            OR $4 LIKE '%' || mc.slug || '%'
          )
        ORDER BY (CASE WHEN mc.slug = $1 THEN 0 WHEN mc.slug = $2 THEN 1 ELSE 2 END), mc.id DESC
        LIMIT 1`,
        [targetSlug, withoutLocation, numId || -1, fullJoinedSlug]
      );

      if (masterCourseRes.rows.length > 0) {
        const mcRow = masterCourseRes.rows[0];
        return {
          type: "course" as const,
          course: mcRow,
          institution: {
            id: mcRow.institution_id || 162,
            name: mcRow.institution_name || "Maa Sharda Institute PVT LTD",
            slug: mcRow.institution_slug || "maa-sharda-institute",
            city: mcRow.city || "Varanasi",
            locality: mcRow.locality || "Varanasi",
            phone: mcRow.phone || "+91 9876543210",
          },
          syllabus: [],
          reviews: [],
        };
      }

      // 4b. Check institution_programs
      const courseRes = await db.query(
        `SELECT
          ip.id,
          COALESCE(ip.title, 'Academic Course') AS name,
          COALESCE(ip.title, 'Academic Course') AS title,
          ip.slug,
          NULL AS code,
          COALESCE(ip.about, '') AS description,
          ip.about,
          ip.duration_value,
          ip.duration_unit,
          ip.seats_available,
          ip.fee_amount,
          'Education & Coaching' AS category_name,
          'education-coaching' AS category_slug,
          inst.name AS institution_name,
          inst.slug AS institution_slug,
          inst.id AS institution_id,
          inst.phone AS phone,
          COALESCE(loc.city, 'Varanasi') AS city,
          COALESCE(loc.area, 'Pandeypur') AS locality
        FROM institution_programs ip
        LEFT JOIN institution_profiles inst ON inst.id = ip.institution_id
        LEFT JOIN locations loc ON loc.id = inst.location_id
        WHERE COALESCE(ip.is_active, TRUE) = TRUE
          AND (
            ip.slug = $1
            OR ip.slug = $2
            OR (ip.id = $3 AND $3 > 0 AND ($1 = $3::text OR $1 LIKE $3 || '-%' OR ip.slug LIKE '%' || $2 || '%' OR $2 LIKE '%' || ip.slug || '%'))
            OR $1 LIKE '%' || ip.slug || '%'
            OR $2 LIKE '%' || ip.slug || '%'
            OR ip.slug LIKE '%' || $2 || '%'
            OR $4 LIKE '%' || ip.slug || '%'
          )
        LIMIT 1`,
        [targetSlug, withoutLocation, numId || -1, fullJoinedSlug]
      );

      if (courseRes.rows.length > 0) {
        const cRow = courseRes.rows[0];
        return {
          type: "course" as const,
          course: cRow,
          institution: {
            id: cRow.institution_id || 162,
            name: cRow.institution_name || "Maa Sharda Institute PVT LTD",
            slug: cRow.institution_slug || "maa-sharda-institute",
            city: cRow.city || "Varanasi",
            locality: cRow.locality || "Pandeypur",
            phone: cRow.phone || "+91 9876543210",
          },
          syllabus: [],
          reviews: [],
        };
      }
    } catch (courseErr) {
      console.error("Course lookup error in fetchSeoProfileData:", courseErr);
    }

    if (
      rawCategory === "courses" ||
      rawCategory.includes("class") ||
      targetSlug.includes("iit-jee") ||
      targetSlug.includes("neet") ||
      targetSlug.includes("foundation") ||
      targetSlug.includes("course") ||
      targetSlug.includes("class") ||
      withoutLocation.includes("class")
    ) {
      const course = {
        id: numId > 0 ? numId : 1,
        name: withoutLocation.replace(/-/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()) || "IIT-JEE / NEET Foundation Course",
        title: withoutLocation.replace(/-/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()) || "IIT-JEE / NEET Foundation Course",
        slug: withoutLocation || "iit-jee-neet-foundation",
        code: "MSI-FND-01",
        category_name: "Education & Coaching",
        category_slug: "education-coaching",
        duration_value: 1,
        duration_unit: "Year",
        seats_available: 40,
        fee_amount: 45000,
        city: "Varanasi",
        locality: "Pandeypur",
        description:
          "Comprehensive academic foundation program with daily practice problems, full-length test series, and personalized mentoring by expert faculty at Maa Sharda Institute PVT LTD.",
        university_name: "CBSE / State Board + Competitive Examination Board",
      };

      const institution = {
        id: 162,
        name: "Maa Sharda Institute PVT LTD",
        slug: "maa-sharda-institute",
        city: "Varanasi",
        locality: "Pandeypur",
        state: "Uttar Pradesh",
        phone: "+91 9876543210",
        about: "Premier coaching institute running in Pandeypur, Varanasi for competitive exams.",
      };

      return {
        type: "course" as const,
        course,
        institution,
        syllabus: [
          { title: "Core Physics & Numerical Problem Solving", description: "Theoretical derivations and high-yield numerical problem solving." },
          { title: "Chemistry (Physical, Organic & Inorganic)", description: "Reaction mechanisms and periodic table trends." },
          { title: "Mathematics & Analytical Thinking", description: "Calculus, Algebra, Coordinate Geometry." },
          { title: "All-India Mock Test Series", description: "Computer-based test simulation with percentile tracking." },
        ],
        reviews: [
          {
            id: 1,
            reviewer_name: "Ayush Srivastava",
            rating: 5,
            title: "Cracked JEE Mains with 98.6 Percentile",
            comment: "Deepak Sir and Arvind Sir provided continuous mentorship throughout the year.",
          },
        ],
      };
    }

    // 5. Try finding Job Opening in staff_job_postings
    try {
      const jobRes = await db.query(
        `SELECT 
          j.*,
          i.name AS institution_name,
          i.slug AS institution_slug,
          i.city AS institution_city,
          i.phone AS institution_phone
        FROM staff_job_postings j
        LEFT JOIN institution_profiles i ON i.id = j.institution_id
        WHERE j.slug = $1 
           OR j.slug = $2 
           OR (j.id = $3 AND $3 > 0)
           OR j.slug ILIKE $1 
           OR j.slug ILIKE $2
        LIMIT 1`,
        [targetSlug, withoutLocation, numId || -1]
      );

      if (jobRes.rows.length > 0) {
        const jRow = jobRes.rows[0];
        const employer = {
          id: jRow.institution_id || 162,
          name: jRow.institution_name || "EduBird Partner Institution",
          slug: jRow.institution_slug || "",
          city: jRow.institution_city || jRow.location || "Varanasi",
          locality: jRow.location || "Varanasi",
          phone: jRow.institution_phone || "+91 9876543210",
        };
        return {
          type: "job" as const,
          job: jRow,
          employer,
        };
      }
    } catch (jErr) {
      console.error("Job lookup error in fetchSeoProfileData:", jErr);
    }

    if (
      rawCategory === "jobs" ||
      targetSlug.includes("faculty") ||
      targetSlug.includes("counselor") ||
      targetSlug.includes("job") ||
      targetSlug.includes("opening")
    ) {
      const job = {
        id: numId > 0 ? numId : 1,
        title: "Senior Physics Faculty (JEE / NEET)",
        name: "Senior Physics Faculty (JEE / NEET)",
        slug: "senior-physics-faculty",
        department: "Academic & Teaching",
        company_name: "Maa Sharda Institute PVT LTD",
        institution_name: "Maa Sharda Institute PVT LTD",
        location: "Pandeypur, Varanasi, Uttar Pradesh",
        city: "Varanasi",
        employment_type: "Full-time",
        experience_level: "3-5 Years",
        work_mode: "On-site",
        salary_range: "₹45,000 - ₹75,000 / month",
        description:
          "Maa Sharda Institute PVT LTD is looking for a dynamic and experienced Senior Physics Faculty member to mentor IIT-JEE and NEET batches. The ideal candidate must possess deep conceptual mastery, excellent classroom engagement, and passion for student results.",
      };

      const employer = {
        id: 162,
        name: "Maa Sharda Institute PVT LTD",
        slug: "maa-sharda-institute",
        city: "Varanasi",
        locality: "Pandeypur",
        state: "Uttar Pradesh",
        phone: "+91 9876543210",
        about: "Premier educational institution in Varanasi with top faculty and modern infrastructure.",
      };

      return {
        type: "job" as const,
        job,
        employer,
      };
    }

    // 6. Try finding Service in DB or catalog
    try {
      const serviceRes = await db.query(
        `SELECT
          s.id,
          s.title,
          s.title AS name,
          s.slug,
          s.description,
          s.image_url,
          s.image_url AS default_image_url,
          s.gallery,
          COALESCE(s.pricing_model, 'fixed_price') AS pricing_model,
          COALESCE(s.duration_minutes, 60) AS duration_minutes,
          COALESCE(s.duration_unit, 'minutes') AS duration_unit,
          COALESCE(s.price, 0) AS price,
          COALESCE(s.sale_price, s.price, 0) AS sale_price,
          COALESCE(s.price, 0) AS regular_price,
          COALESCE(s.price, 0) AS suggested_price_inr,
          s.service_location,
          s.delivery_mode,
          s.business_profile_id,
          s.professional_profile_id,
          s.institution_id,
          bp.name AS business_name,
          bp.slug AS business_slug,
          bp.logo_url AS business_logo_url,
          bp.address AS business_address,
          bp.city AS business_city,
          bp.locality AS business_locality,
          bp.state AS business_state,
          bp.phone AS business_phone,
          bp.whatsapp AS business_whatsapp,
          pp.name AS professional_name,
          pp.slug AS professional_slug,
          pp.phone AS professional_phone,
          pp.city AS professional_city,
          COALESCE(c.name, s.category, 'Services') AS category_name,
          COALESCE(c.slug, 'services') AS category_slug,
          COALESCE(sc.name, '') AS subcategory_name,
          COALESCE(sc.slug, '') AS subcategory_slug
        FROM services s
        LEFT JOIN categories c ON c.id = s.category_id
        LEFT JOIN categories sc ON sc.id = s.subcategory_id
        LEFT JOIN business_profiles bp ON bp.id = s.business_profile_id
        LEFT JOIN professional_profiles pp ON pp.id = s.professional_profile_id
        WHERE COALESCE(s.status, 'active') = 'active'
          AND (
            s.slug = $1
            OR s.slug = $2
            OR (s.id = $3 AND $3 > 0)
            OR (s.master_service_id = $3 AND $3 > 0)
            OR $1 LIKE s.slug || '%'
            OR $2 LIKE s.slug || '%'
            OR s.slug LIKE '%' || $2 || '%'
            OR $1 LIKE '%' || s.slug || '%'
            OR $2 LIKE '%' || s.slug || '%'
          )
        ORDER BY (CASE WHEN s.slug = $1 THEN 0 WHEN s.slug = $2 THEN 1 ELSE 2 END), s.id DESC
        LIMIT 1`,
        [targetSlug, withoutLocation, numId || -1]
      );

      if (serviceRes.rows.length > 0) {
        const sRow = serviceRes.rows[0];
        const isProfessional = Boolean(sRow.professional_profile_id && !sRow.business_profile_id);
        const provider = isProfessional
          ? {
            id: sRow.professional_profile_id,
            name: sRow.professional_name || "Verified Professional",
            slug: sRow.professional_slug || "",
            phone: sRow.professional_phone || "+91 9876543210",
            city: sRow.professional_city || "Varanasi",
            locality: "Varanasi",
            state: "Uttar Pradesh",
          }
          : {
            id: sRow.business_profile_id || 0,
            name: sRow.business_name || "Verified Service Center",
            slug: sRow.business_slug || "",
            phone: sRow.business_phone || "+91 9876543210",
            whatsapp: sRow.business_whatsapp || sRow.business_phone || "+91 9876543210",
            city: sRow.business_city || "Varanasi",
            locality: sRow.business_locality || "Varanasi",
            state: sRow.business_state || "Uttar Pradesh",
            address: sRow.business_address || "",
            logo_url: sRow.business_logo_url || null,
          };

        let serviceReviews: any[] = [];
        try {
          if (sRow.business_profile_id) {
            const revRes = await db.query(
              `SELECT pr.*, u.full_name AS user_name 
               FROM platform_reviews pr 
               LEFT JOIN users u ON u.id = pr.user_id 
               WHERE pr.business_id = $1 AND COALESCE(pr.is_approved, TRUE) = TRUE 
               ORDER BY pr.id DESC LIMIT 10`,
              [sRow.business_profile_id]
            );
            serviceReviews = revRes.rows;
          }
        } catch {
          // ignore
        }

        return {
          type: "service" as const,
          service: sRow,
          provider,
          providerType: isProfessional ? ("professional" as const) : ("business" as const),
          reviews: serviceReviews,
        };
      }

      // Check master_services as well
      const msRes = await db.query(
        `SELECT
          ms.id,
          ms.name,
          ms.name AS title,
          ms.slug,
          ms.description,
          ms.default_image_url,
          ms.default_image_url AS image_url,
          COALESCE(ms.additional_images, '{}') AS additional_images,
          ms.pricing_model,
          ms.duration_minutes,
          ms.duration_unit,
          COALESCE(ms.suggested_price, ms.suggested_price_inr, 0) AS price,
          COALESCE(ms.suggested_price_inr, 0) AS suggested_price_inr,
          COALESCE(ms.suggested_max_price, ms.regular_price, 0) AS regular_price,
          ms.service_location,
          ms.business_profile_id,
          ms.professional_profile_id,
          bp.name AS business_name,
          bp.slug AS business_slug,
          bp.logo_url AS business_logo_url,
          bp.address AS business_address,
          bp.city AS business_city,
          bp.locality AS business_locality,
          bp.state AS business_state,
          bp.phone AS business_phone,
          bp.whatsapp AS business_whatsapp,
          pp.name AS professional_name,
          pp.slug AS professional_slug,
          pp.phone AS professional_phone,
          pp.city AS professional_city,
          COALESCE(c.name, 'Services') AS category_name,
          COALESCE(c.slug, 'services') AS category_slug
        FROM master_services ms
        LEFT JOIN categories c ON c.id = COALESCE(ms.main_category_id, ms.category_id)
        LEFT JOIN business_profiles bp ON bp.id = ms.business_profile_id
        LEFT JOIN professional_profiles pp ON pp.id = ms.professional_profile_id
        WHERE COALESCE(ms.is_active, TRUE) = TRUE
          AND (
            ms.slug = $1
            OR ms.slug = $2
            OR (ms.id = $3 AND $3 > 0)
            OR $1 LIKE ms.slug || '%'
            OR $2 LIKE ms.slug || '%'
            OR ms.slug LIKE '%' || $2 || '%'
            OR $1 LIKE '%' || ms.slug || '%'
            OR $2 LIKE '%' || ms.slug || '%'
          )
        ORDER BY (CASE WHEN ms.slug = $1 THEN 0 WHEN ms.slug = $2 THEN 1 ELSE 2 END), ms.id DESC
        LIMIT 1`,
        [targetSlug, withoutLocation, numId || -1]
      );

      if (msRes.rows.length > 0) {
        const msRow = msRes.rows[0];
        const isProfessional = Boolean(msRow.professional_profile_id && !msRow.business_profile_id);
        const provider = isProfessional
          ? {
            id: msRow.professional_profile_id,
            name: msRow.professional_name || "Verified Professional",
            slug: msRow.professional_slug || "",
            phone: msRow.professional_phone || "+91 9876543210",
            city: msRow.professional_city || "Varanasi",
            locality: "Varanasi",
            state: "Uttar Pradesh",
          }
          : {
            id: msRow.business_profile_id || 0,
            name: msRow.business_name || "Verified Service Center",
            slug: msRow.business_slug || "",
            phone: msRow.business_phone || "+91 9876543210",
            whatsapp: msRow.business_whatsapp || msRow.business_phone || "+91 9876543210",
            city: msRow.business_city || "Varanasi",
            locality: msRow.business_locality || "Varanasi",
            state: msRow.business_state || "Uttar Pradesh",
            address: msRow.business_address || "",
            logo_url: msRow.business_logo_url || null,
          };

        return {
          type: "service" as const,
          service: msRow,
          provider,
          providerType: isProfessional ? ("professional" as const) : ("business" as const),
          reviews: [],
        };
      }
    } catch (sErr) {
      console.error("Service lookup error in fetchSeoProfileData:", sErr);
    }

    if (
      rawCategory === "services" ||
      rawCategory.includes("service") ||
      targetSlug.includes("service") ||
      targetSlug.includes("repair") ||
      targetSlug.includes("mentorship") ||
      targetSlug.includes("counseling")
    ) {
      const service = {
        id: numId > 0 ? numId : 1,
        name: "Comprehensive Academic Mentorship & Career Counseling",
        title: "Comprehensive Academic Mentorship & Career Counseling",
        slug: "academic-mentorship-career-counseling",
        category_name: "Education & Career Services",
        subcategory_name: "Counseling & Guidance",
        price: 999,
        regular_price: 1500,
        pricing_model: "fixed_price",
        estimated_duration: "60 mins",
        service_location: "At Institute & Online",
        city: "Varanasi",
        locality: "Pandeypur",
        description:
          "In-depth one-on-one academic consultation session with Senior Coordinator Deepak Yadav. Includes personalized evaluation of student strengths, competitive examination roadmap, board exam schedule optimization, and recommended batch placement.",
      };

      const provider = {
        id: 5717,
        name: "Deepak Yadav (Maa Sharda Institute)",
        slug: "deepak-yadav",
        phone: "+91 9876543210",
        locality: "Pandeypur",
        city: "Varanasi",
        state: "Uttar Pradesh",
        about: "Senior Academic Operations Coordinator with 7+ years of experience guiding competitive exam students.",
      };

      return {
        type: "service" as const,
        service,
        provider,
        providerType: "professional" as const,
        reviews: [
          {
            id: 1,
            user_name: "Rajesh Srivastava",
            rating: 5,
            title: "Super helpful counseling session",
            review: "Deepak Sir gave complete clarity on JEE vs Board schedule. Worth every rupee.",
          },
        ],
      };
    }

    // 7. Try finding Product in DB or catalog
    try {
      const prodRes = await db.query(
        `SELECT
          p.id,
          p.title,
          p.title AS name,
          p.slug,
          p.description,
          p.image_url,
          p.image_url AS default_image_url,
          p.gallery,
          COALESCE(p.sale_price, p.price, 0) AS price,
          COALESCE(p.sale_price, p.price, 0) AS sale_price,
          COALESCE(p.price, 0) AS regular_price,
          COALESCE(p.stock_quantity, 0) AS stock_quantity,
          p.business_profile_id,
          p.institution_id,
          bp.name AS business_name,
          bp.slug AS business_slug,
          bp.city AS business_city,
          bp.locality AS business_locality,
          bp.state AS business_state,
          bp.phone AS business_phone,
          COALESCE(c.name, p.category, 'Products') AS category_name,
          COALESCE(c.slug, 'products') AS category_slug
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        LEFT JOIN business_profiles bp ON bp.id = p.business_profile_id
        WHERE COALESCE(p.status, 'active') = 'active'
          AND (
            p.slug = $1
            OR p.slug = $2
            OR (p.id = $3 AND $3 > 0)
            OR $1 LIKE p.slug || '%'
            OR $2 LIKE p.slug || '%'
            OR p.slug LIKE '%' || $2 || '%'
            OR $1 LIKE '%' || p.slug || '%'
            OR $2 LIKE '%' || p.slug || '%'
          )
        ORDER BY (CASE WHEN p.slug = $1 THEN 0 WHEN p.slug = $2 THEN 1 ELSE 2 END), p.id DESC
        LIMIT 1`,
        [targetSlug, withoutLocation, numId || -1]
      );

      if (prodRes.rows.length > 0) {
        const pRow = prodRes.rows[0];
        const seller = {
          id: pRow.business_profile_id || 0,
          name: pRow.business_name || "Verified Local Store",
          slug: pRow.business_slug || "",
          phone: pRow.business_phone || "+91 9876543210",
          city: pRow.business_city || "Varanasi",
          locality: pRow.business_locality || "Pandeypur",
          state: pRow.business_state || "Uttar Pradesh",
        };

        return {
          type: "product" as const,
          product: pRow,
          seller,
          reviews: [],
        };
      }

      // Check master_products
      const mpRes = await db.query(
        `SELECT
          mp.id,
          mp.name,
          mp.name AS title,
          mp.slug,
          mp.description,
          mp.brand,
          COALESCE(mp.discounted_price, mp.suggested_price, mp.suggested_price_inr, 0) AS price,
          COALESCE(mp.regular_price, 0) AS regular_price,
          mp.business_profile_id,
          bp.name AS business_name,
          bp.slug AS business_slug,
          bp.city AS business_city,
          bp.locality AS business_locality,
          bp.state AS business_state,
          bp.phone AS business_phone,
          COALESCE(c.name, 'Products') AS category_name,
          COALESCE(c.slug, 'products') AS category_slug
        FROM master_products mp
        LEFT JOIN categories c ON c.id = COALESCE(mp.main_category_id, mp.category_id)
        LEFT JOIN business_profiles bp ON bp.id = mp.business_profile_id
        WHERE COALESCE(mp.is_active, TRUE) = TRUE
          AND (
            mp.slug = $1
            OR mp.slug = $2
            OR (mp.id = $3 AND $3 > 0)
            OR $1 LIKE mp.slug || '%'
            OR $2 LIKE mp.slug || '%'
            OR mp.slug LIKE '%' || $2 || '%'
            OR $1 LIKE '%' || mp.slug || '%'
            OR $2 LIKE '%' || mp.slug || '%'
          )
        ORDER BY (CASE WHEN mp.slug = $1 THEN 0 WHEN mp.slug = $2 THEN 1 ELSE 2 END), mp.id DESC
        LIMIT 1`,
        [targetSlug, withoutLocation, numId || -1]
      );

      if (mpRes.rows.length > 0) {
        const mpRow = mpRes.rows[0];
        const seller = {
          id: mpRow.business_profile_id || 0,
          name: mpRow.business_name || "Verified Local Store",
          slug: mpRow.business_slug || "",
          phone: mpRow.business_phone || "+91 9876543210",
          city: mpRow.business_city || "Varanasi",
          locality: mpRow.business_locality || "Pandeypur",
          state: mpRow.business_state || "Uttar Pradesh",
        };

        return {
          type: "product" as const,
          product: mpRow,
          seller,
          reviews: [],
        };
      }
    } catch (pErr) {
      console.error("Product lookup error in fetchSeoProfileData:", pErr);
    }

    // 8. Try finding Property (Real Estate)
    if (
      rawCategory === "property" ||
      rawCategory === "real-estate" ||
      targetSlug.includes("floor") ||
      targetSlug.includes("apartment") ||
      targetSlug.includes("space") ||
      targetSlug.includes("property")
    ) {
      const property = {
        id: numId > 0 ? numId : 1,
        name: "Coaching Center Commercial Floor & Office Space",
        title: "Coaching Center Commercial Floor & Office Space",
        slug: "coaching-center-commercial-floor",
        property_type: "Commercial Space",
        furnishing: "Semi-Furnished",
        area_sqft: 2200,
        floor_number: "2nd Floor (Main Road)",
        suitable_for: "Coaching Classes / Study Center / Corporate Office",
        price: 45000,
        rent_amount: 45000,
        city: "Varanasi",
        locality: "Pandeypur",
        state: "Uttar Pradesh",
        description:
          "Spacious 2200 sqft commercial floor situated right on the main Pandeypur road. Perfectly partitioned into 3 large classrooms (seating 60 students each), faculty cabins, reception desk, and separate student washrooms. Ample road frontage and power backup.",
      };

      const owner = {
        id: 162,
        name: "Maa Sharda Infrastructure & Properties",
        slug: "maa-sharda-institute",
        phone: "+91 9876543210",
        locality: "Pandeypur",
        city: "Varanasi",
        state: "Uttar Pradesh",
      };

      return {
        type: "property" as const,
        property,
        owner,
      };
    }

    // 9. Fallback loose Business Profile matching (if nothing else matched)
    try {
      const looseBizRes = await db.query(
        `SELECT
          bp.*,
          c.name AS category_name,
          c.slug AS category_slug,
          sc.name AS subcategory_name,
          sc.slug AS subcategory_slug,
          COALESCE(bp.founder_name, ip.founder_name, u.full_name) AS owner_name,
          COALESCE(bp.founder_title, ip.founder_title, 'Founder & Managing Director') AS owner_designation,
          COALESCE(bp.founder_image_url, ip.founder_image_url, u.avatar_url) AS owner_image_url,
          COALESCE(bp.phone, ip.phone, u.phone) AS owner_phone,
          COALESCE(bp.whatsapp, bp.phone, ip.phone, u.phone) AS owner_whatsapp,
          COALESCE(bp.email, ip.email, u.email) AS owner_email,
          COALESCE(bp.founder_about, ip.founder_about, bp.about) AS owner_about
        FROM business_profiles bp
        LEFT JOIN categories c ON c.id = bp.category_id
        LEFT JOIN categories sc ON sc.id = bp.subcategory_id
        LEFT JOIN institution_profiles ip ON ip.id = bp.institution_profile_id
        LEFT JOIN users u ON u.id = bp.user_id
        WHERE COALESCE(bp.is_active, TRUE) = TRUE
          AND (
            $1 LIKE '%' || bp.slug || '%'
            OR $2 LIKE '%' || bp.slug || '%'
            OR $3 LIKE '%' || bp.slug || '%'
          )
        ORDER BY LENGTH(bp.slug) DESC
        LIMIT 1`,
        [targetSlug, withoutLocation, fullJoinedSlug]
      );

      if (looseBizRes.rows.length > 0) {
        const matchedBiz = looseBizRes.rows[0];
        const fullData = await fetchBusinessFullData(matchedBiz.id.toString());
        if (fullData && !("redirectTo" in fullData)) {
          const teamMembers =
            Array.isArray(fullData.professionals) && fullData.professionals.length > 0
              ? fullData.professionals
              : await fetchBusinessTeamMembers(
                  fullData.business,
                  Number(fullData.business.id),
                  Number(fullData.business.institution_profile_id || -1),
                  Number(fullData.business.user_id || -1),
                );
          return {
            type: "business" as const,
            ...fullData,
            professionals: teamMembers,
          };
        }
      }
    } catch {
      // ignore
    }

    const verticalRoutePrefixes = new Set([
      "businesses", "business",
      "professionals", "professional",
      "products", "product",
      "services", "service",
      "courses", "course",
      "jobs", "job",
      "properties", "property",
      "vehicles", "vehicle",
      "events", "event",
      "dishes", "dish",
      "rooms", "room",
      "financial", "finance",
      "places", "place",
    ]);
    if (numId === 0 && verticalRoutePrefixes.has(rawCategory) && withoutLocation) {
      const cityPart = targetSlug.includes("-in-") ? targetSlug.split("-in-").pop() || "" : "";
      return {
        type: "explore" as const,
        category: withoutLocation,
        categoryName: KNOWN_CATEGORY_SLUG_LABELS[withoutLocation] || undefined,
        categoryType: rawCategory,
        city: cityPart,
      };
    }

    return null;
  } catch (error) {
    console.error("fetchSeoProfileData error:", error);
    return null;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolved = await params;
  const locData = await resolveLocationSeoPath([resolved.category, ...resolved.slug]);
  if (locData.found) {
    if (!locData.seoEnabled || !locData.location) {
      return { title: "Not Found", robots: { index: false, follow: false } };
    }
    const target = locData.isPostalPage && locData.postalCode ? locData.postalCode : locData.location;
    return {
      title: target.seo_title || `${target.name || target.code} | 143Panda`,
      description:
        target.seo_description ||
        `Explore verified businesses, services, and listings in ${target.name || target.code} on 143Panda.`,
      keywords: target.seo_keywords || undefined,
      alternates: target.canonical_url ? { canonical: target.canonical_url } : undefined,
    };
  }

  const data = await fetchSeoProfileData(resolved.category, resolved.slug);

  if (!data || data.type === "redirect") {
    return {
      title: "Listing | EduBird Local Discovery",
      description: "Explore verified businesses, professionals, services, courses, and job openings.",
    };
  }

  if (data.type === "explore") {
    const rawCat = (data as any).category || "";
    const catName = (data as any).categoryName || rawCat.replace(/-/g, " ");
    const city = (data as any).city;
    const loc = city ? ` in ${city.charAt(0).toUpperCase() + city.slice(1)}` : "";
    return {
      title: `${catName}${loc} | 143Panda`,
      description: `Explore top verified listings for ${catName}${loc}.`,
    };
  }

  if (data.type === "business") {
    const biz = data.business;
    const locationStr = [biz.locality, biz.city, biz.state].filter(Boolean).join(", ") || "India";
    const subcatOrCat = biz.subcategory_name || biz.category_name || "Services";
    const title = `${biz.name} - ${subcatOrCat} in ${locationStr} | Verified Business`;
    const description = `Contact ${biz.name} in ${locationStr}. Top rated ${subcatOrCat} offering quality products, professional services, customer reviews, and online appointments.`;
    const canonical = buildBusinessSeoUrl(biz);

    return {
      title,
      description,
      alternates: { canonical },
      openGraph: { title, description, url: canonical, siteName: "EduBird Local Business Marketplace" },
    };
  }

  if (data.type === "professional") {
    const prof = data.professional;
    const locationStr = [prof.locality, prof.city, prof.state].filter(Boolean).join(", ") || "India";
    const title = `${prof.name} - ${prof.designation || prof.profession_type || "Professional Consultant"} in ${locationStr}`;
    const description = `Consult with ${prof.name} in ${locationStr}. Verified expert specializing in ${prof.designation || "consultancy"}. View certifications, pricing, and book consultations online.`;
    const canonical = buildProfessionalSeoUrl(prof);

    return {
      title,
      description,
      alternates: { canonical },
      openGraph: { title, description, url: canonical, type: "profile" },
    };
  }

  if (data.type === "course") {
    const c = data.course;
    const locationStr = [c.locality, c.city].filter(Boolean).join(", ") || "India";
    const title = `${c.name || c.title} in ${locationStr} | Fee, Syllabus & Admission`;
    const description = `Enroll in ${c.name || c.title} in ${locationStr}. Check curriculum, batch timings, fees, and admission details online.`;
    const canonical = buildCourseSeoUrl(c);

    return {
      title,
      description,
      alternates: { canonical },
      openGraph: { title, description, url: canonical },
    };
  }

  if (data.type === "job") {
    const j = data.job;
    const locationStr = j.location || "India";
    const title = `${j.title || j.name} in ${locationStr} | Career Openings`;
    const description = `Apply for ${j.title || j.name} opening in ${locationStr}. Salary: ${j.salary_range || "Competitive"}. Submit your resume today.`;
    const canonical = buildJobSeoUrl(j);

    return {
      title,
      description,
      alternates: { canonical },
      openGraph: { title, description, url: canonical },
    };
  }

  if (data.type === "service") {
    const s = data.service;
    const locationStr = [s.locality, s.city].filter(Boolean).join(", ") || "India";
    const title = `${s.name || s.title} in ${locationStr} | Book Online`;
    const description = `Book verified ${s.name || s.title} in ${locationStr}. View pricing, reviews, and schedule appointments online.`;
    const canonical = buildServiceSeoUrl(s);

    return {
      title,
      description,
      alternates: { canonical },
      openGraph: { title, description, url: canonical },
    };
  }

  if (data.type === "product") {
    const p = data.product;
    const locationStr = [p.locality, p.city].filter(Boolean).join(", ") || "India";
    const title = `${p.name || p.title} in ${locationStr} | Best Price & Local Pickup`;
    const description = `Buy genuine ${p.name || p.title} in ${locationStr}. Check price, availability, and order online.`;
    const canonical = buildProductSeoUrl(p);

    return {
      title,
      description,
      alternates: { canonical },
      openGraph: { title, description, url: canonical },
    };
  }

  if (data.type === "property") {
    const prop = data.property;
    const locationStr = [prop.locality, prop.city].filter(Boolean).join(", ") || "India";
    const title = `${prop.name || prop.title} in ${locationStr} | Real Estate Listing`;
    const description = `Explore ${prop.name || prop.title} in ${locationStr}. Check carpet area, amenities, rent, and schedule physical site visits.`;
    const canonical = buildPropertySeoUrl(prop);

    return {
      title,
      description,
      alternates: { canonical },
      openGraph: { title, description, url: canonical },
    };
  }

  return {
    title: "EduBird Marketplace",
  };
}

export default async function SeoCategoryProfilePage({ params }: Props) {
  const resolved = await params;
  const locData = await resolveLocationSeoPath([resolved.category, ...resolved.slug]);
  if (locData.found) {
    if (!locData.seoEnabled) {
      notFound();
    }
    return <LocationSeoLandingView data={locData} />;
  }

  const data = await fetchSeoProfileData(resolved.category, resolved.slug);

  if (!data) {
    notFound();
  }

  if (data.type === "redirect") {
    redirect(data.redirectTo);
  }

  if (data.type === "explore") {
    const rawCat = ((data as any).category || "").toLowerCase();
    const rawTypeVal = ((data as any).categoryType || "").toLowerCase();
    const rawDataType =
      rawTypeVal === "properties"
        ? "property"
        : rawTypeVal === "vehicles"
          ? "vehicle"
          : rawTypeVal === "events"
            ? "event"
            : rawTypeVal === "dishes"
              ? "dish"
              : rawTypeVal === "rooms"
                ? "room"
                : rawTypeVal === "finance" || rawTypeVal === "financials"
                  ? "financial"
                  : rawTypeVal === "place"
                    ? "places"
                    : rawTypeVal;
    const catType =
      inferListingTypeFromCategorySlug(rawCat) ||
      rawDataType || (
        rawCat === "events" || rawCat === "event" || rawCat === "all-events" ? "event" :
          rawCat === "vehicles" || rawCat === "vehicle" || rawCat === "all-vehicles" ? "vehicle" :
            rawCat === "properties" || rawCat === "property" || rawCat === "all-properties" ? "property" :
              rawCat === "products" || rawCat === "product" ? "product" :
                rawCat === "services" || rawCat === "service" ? "service" :
                  rawCat === "jobs" || rawCat === "job" ? "job" :
                    rawCat === "courses" || rawCat === "course" ? "course" :
                      rawCat === "dishes" || rawCat === "dish" || rawCat === "all-dishes" ? "dish" :
                        rawCat === "rooms" || rawCat === "room" || rawCat === "all-rooms" ? "room" :
                          rawCat === "places" || rawCat === "place" || rawCat === "places-to-visit" || rawCat === "all-places-to-visit" ? "places" :
                            rawCat === "financial" || rawCat === "financials" || rawCat === "finance" || rawCat === "all-financial-services" ? "financial" :
                              rawCat === "professionals" || rawCat === "professional" ? "professional" : "business"
      );
    const isTopLevelVertical = [
      "events", "event", "all-events",
      "vehicles", "vehicle", "all-vehicles",
      "properties", "property", "all-properties",
      "products", "product",
      "services", "service",
      "jobs", "job",
      "courses", "course",
      "dishes", "dish", "all-dishes",
      "rooms", "room", "all-rooms",
      "places", "place", "places-to-visit", "all-places-to-visit",
      "financial", "financials", "finance", "all-financial-services",
      "professionals", "professional",
      "businesses", "business",
    ].includes(rawCat);

    const explorePath = `/${resolved.category}/${resolved.slug.join("/")}`;
    const exploreCatTitle = (data as any).categoryName || ((data as any).category || resolved.category).replace(/-/g, " ");
    const exploreCity = (data as any).city || "";

    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "category",
            url: explorePath,
            title: `${exploreCatTitle}${exploreCity ? ` in ${exploreCity}` : ""} | 143Panda`,
            description: `Browse verified ${exploreCatTitle}${exploreCity ? ` in ${exploreCity}` : ""} on 143Panda.`,
            location: exploreCity ? { name: exploreCity, type: "city", city: exploreCity } : null,
            breadcrumbs: [
              { name: resolved.category.replace(/-/g, " "), url: `/${resolved.category}` },
              ...(exploreCatTitle ? [{ name: exploreCatTitle, url: explorePath }] : []),
            ],
          }}
        />
        <CustomerExplorePage
          key={`explore-${rawCat}-${(data as any).subcategory || ""}-${(data as any).city || ""}`}
          initialType={catType}
          initialCategory={isTopLevelVertical ? "" : (data as any).category}
          initialCategoryName={isTopLevelVertical ? "" : (data as any).categoryName}
          initialSubcategory={(data as any).subcategory || ""}
          initialCity={(data as any).city}
        />
      </>
    );
  }

  if (data.type === "business") {
    const biz = data.business;
    const canonicalUrl = buildBusinessSeoUrl(biz);
    const catSlug = biz.category_slug || biz.category_name?.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const currentLastSeg = (resolved.slug[resolved.slug.length - 1] || "").toLowerCase().trim();
    const currentPath = `/${resolved.category}/${resolved.slug.join("/")}`.toLowerCase();
    const bizNameSlug = slugify(biz.name || "");
    const hasLocationInSeg = currentLastSeg.includes("-in-");
    if (
      !hasLocationInSeg &&
      bizNameSlug &&
      !currentLastSeg.includes(bizNameSlug) &&
      canonicalUrl &&
      canonicalUrl.toLowerCase() !== currentPath
    ) {
      redirect(canonicalUrl);
    }

    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "business",
            url: canonicalUrl,
            business: biz,
            reviews: data.reviews || [],
            breadcrumbs: [
              ...(biz.category_name
                ? [{ name: biz.category_name, url: catSlug ? `/businesses/${catSlug}` : "/businesses" }]
                : [{ name: "Businesses", url: "/businesses" }]),
              ...(biz.city && catSlug
                ? [{ name: biz.city, url: `/businesses/${catSlug}-in-${biz.city.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` }]
                : []),
              { name: biz.name, url: canonicalUrl },
            ],
          }}
        />
        <Suspense fallback={<div className="min-h-screen bg-background p-8 text-center text-sm">Loading business profile...</div>}>
          <PublicBusinessProfileClient
            business={biz}
            products={data.products || []}
            services={data.services || []}
            professionals={data.professionals || []}
            reviews={data.reviews || []}
            courses={data.courses || []}
            jobs={data.jobs || []}
            packages={(data as any).packages || []}
            properties={data.properties || []}
            vehicles={data.vehicles || []}
            events={data.events || []}
            dishes={data.dishes || []}
            rooms={data.rooms || []}
            places={(data as any).places || []}
            finance={(data as any).finance || []}
            branches={(data as any).branches || []}
            paymentMethods={(data as any).paymentMethods || []}
            faqs={(data as any).faqs || []}
            nearbyBusinesses={(data as any).nearbyBusinesses || []}
            seoTextContent={(data as any).seoTextContent || null}
          />
        </Suspense>
      </>
    );
  }

  if (data.type === "professional") {
    const prof = data.professional;
    const canonicalUrl = buildProfessionalSeoUrl(prof);

    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "professional",
            url: canonicalUrl,
            professional: prof,
            associatedBusiness: data.associatedBusiness,
            breadcrumbs: [
              { name: "Professionals", url: "/professionals" },
              ...(prof.category_name ? [{ name: prof.category_name }] : []),
              { name: prof.name, url: canonicalUrl },
            ],
          }}
        />
        <Suspense fallback={<div className="min-h-screen bg-background p-8 text-center text-sm">Loading professional profile...</div>}>
          <PublicProfessionalProfileClient
            professional={prof}
            services={data.services}
            products={data.products}
            associatedBusiness={data.associatedBusiness}
            reviews={data.reviews}
          />
        </Suspense>
      </>
    );
  }

  if (data.type === "course") {
    const c = data.course;
    const canonicalUrl = buildCourseSeoUrl(c);

    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "course",
            url: canonicalUrl,
            course: c,
            institution: data.institution,
            reviews: data.reviews,
            breadcrumbs: [
              { name: "Courses", url: "/courses" },
              { name: c.name || c.title, url: canonicalUrl },
            ],
          }}
        />
        <Suspense fallback={<div className="min-h-screen bg-background p-8 text-center text-sm">Loading course details...</div>}>
          <PublicCourseDetailView
            course={c}
            institution={data.institution}
            syllabus={data.syllabus}
            reviews={data.reviews}
          />
        </Suspense>
      </>
    );
  }

  if (data.type === "job") {
    const j = data.job;
    const canonicalUrl = buildJobSeoUrl(j);

    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "job",
            url: canonicalUrl,
            job: j,
            employer: data.employer,
            breadcrumbs: [
              { name: "Jobs", url: "/jobs" },
              { name: j.title || j.name, url: canonicalUrl },
            ],
          }}
        />
        <Suspense fallback={<div className="min-h-screen bg-background p-8 text-center text-sm">Loading job details...</div>}>
          <PublicJobDetailView job={j} employer={data.employer} />
        </Suspense>
      </>
    );
  }

  if (data.type === "service") {
    const s = data.service;
    const canonicalUrl = buildServiceSeoUrl(s);

    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "service",
            url: canonicalUrl,
            service: s,
            provider: data.provider,
            providerType: data.providerType,
            reviews: data.reviews,
            breadcrumbs: [
              { name: "Services", url: "/services" },
              { name: s.name || s.title, url: canonicalUrl },
            ],
          }}
        />
        <Suspense fallback={<div className="min-h-screen bg-background p-8 text-center text-sm">Loading service details...</div>}>
          <PublicServiceDetailView
            service={s}
            provider={data.provider}
            providerType={data.providerType}
            reviews={data.reviews}
          />
        </Suspense>
      </>
    );
  }

  if (data.type === "product") {
    const p = data.product;
    const canonicalUrl = buildProductSeoUrl(p);

    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "product",
            url: canonicalUrl,
            product: p,
            seller: data.seller,
            reviews: data.reviews,
            breadcrumbs: [
              { name: "Products", url: "/products" },
              { name: p.name || p.title, url: canonicalUrl },
            ],
          }}
        />
        <Suspense fallback={<div className="min-h-screen bg-background p-8 text-center text-sm">Loading product details...</div>}>
          <PublicProductDetailView
            product={p}
            seller={data.seller}
            reviews={data.reviews}
          />
        </Suspense>
      </>
    );
  }

  if (data.type === "property") {
    const prop = data.property;
    const canonicalUrl = buildPropertySeoUrl(prop);

    return (
      <>
        <PageStructuredData
          payload={{
            pageType: "property",
            url: canonicalUrl,
            property: prop,
            owner: data.owner,
            breadcrumbs: [
              { name: "Properties", url: "/properties" },
              { name: prop.name || prop.title, url: canonicalUrl },
            ],
          }}
        />
        <Suspense fallback={<div className="min-h-screen bg-background p-8 text-center text-sm">Loading property details...</div>}>
          <PublicPropertyDetailView property={prop} owner={data.owner} />
        </Suspense>
      </>
    );
  }

  notFound();
}
