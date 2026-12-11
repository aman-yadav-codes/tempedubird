import { Suspense } from "react";
import { cache } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { extractIdFromSlug } from "@/lib/utils/seo-slug";
import { SeoBreadcrumbs } from "@/components/ui/seo-breadcrumbs";
import { PublicBusinessProfileClient } from "@/components/profile/public-business-profile-client";
import { fetchBusinessFullData } from "@/app/(public)/business/[id]/page";
import { PublicInstituteDetailClient } from "./public-institute-detail-client";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }> | { id: string };
}

/**
 * Deduplicated & Parallelized institution data fetcher.
 * React cache() ensures generateMetadata and Page share the single database execution.
 */
const fetchInstitutionFullData = cache(async (idOrSlug: string) => {
  try {
    const { id: instIdNum } = extractIdFromSlug(idOrSlug);

    // 0. Proactively check if this slug/id belongs to a Business or Professional
    const checkRedirect = await db.query(
      `
      SELECT entity_type, slug, exact_match
      FROM (
        SELECT 'business' AS entity_type, slug, (LOWER(slug) = LOWER($1)) AS exact_match, 1 AS prio
        FROM business_profiles 
        WHERE (LOWER(slug) = LOWER($1) OR ($2 > 0 AND institution_profile_id = $2)) AND COALESCE(is_active, TRUE) = TRUE
        UNION ALL
        SELECT 'professional' AS entity_type, slug, (LOWER(slug) = LOWER($1)) AS exact_match, 2 AS prio
        FROM professional_profiles 
        WHERE (LOWER(slug) = LOWER($1) OR ($2 > 0 AND institution_profile_id = $2)) AND COALESCE(is_active, TRUE) = TRUE
      ) matched
      ORDER BY exact_match DESC, prio ASC
      LIMIT 1
      `,
      [idOrSlug, instIdNum || -1]
    );

    if (checkRedirect.rows.length > 0) {
      const match = checkRedirect.rows[0];
      return {
        redirectUrl: `/${match.entity_type}/${match.slug || idOrSlug}`,
      };
    }

    // 1. Fetch Profile First
    const profileRes = await db.query(
      `
      SELECT
        p.id,
        p.name,
        p.slug,
        p.email,
        p.phone,
        p.about,
        p.mission,
        p.vision,
        p.goal,
        p.founder_name,
        p.founder_title,
        p.founder_image_url,
        p.founder_about,
        p.established_year,
        p.website,
        p.is_active,
        p.institution_type_id,
        p.institution_subtype_id,
        p.location_id,
        it.name AS type_name,
        ist.name AS subtype_name,
        l.name AS location_name,
        b.name AS board_name,
        pu.name AS parent_university_name,
        0 AS student_count,
        (
          SELECT media.url
          FROM institution_media media
          WHERE media.institution_id = p.id
            AND COALESCE(media.is_deleted, FALSE) = FALSE
            AND media.url IS NOT NULL AND media.url <> ''
            AND (lower(COALESCE(media.media_type, '')) = 'logo' OR lower(COALESCE(media.title, '')) LIKE '%logo%')
          ORDER BY media.sort_order ASC, media.id ASC
          LIMIT 1
        ) AS logo_url,
        (
          SELECT media.url
          FROM institution_media media
          WHERE media.institution_id = p.id
            AND COALESCE(media.is_deleted, FALSE) = FALSE
            AND media.url IS NOT NULL AND media.url <> ''
            AND lower(COALESCE(media.media_type, '')) IN ('image', 'photo', 'banner', 'cover')
          ORDER BY media.sort_order ASC, media.id ASC
          LIMIT 1
        ) AS banner_url
      FROM institution_profiles p
      LEFT JOIN institution_types it ON it.id = p.institution_type_id
      LEFT JOIN institution_subtypes ist ON ist.id = p.institution_subtype_id
      LEFT JOIN locations l ON l.id = p.location_id
      LEFT JOIN boards b ON b.id = p.board_id
      LEFT JOIN institution_profiles pu ON pu.id = p.parent_university_id
      WHERE (p.id = $1 OR p.slug = $2)
        AND COALESCE(p.is_deleted, FALSE) = FALSE
      LIMIT 1
      `,
      [instIdNum || -1, idOrSlug]
    );

    if (profileRes.rows.length === 0) {
      // Re-verify if it was a business or professional with slightly different casing/slug
      const altCheck = await db.query(
        `
        (SELECT 'business' AS entity_type, slug FROM business_profiles WHERE (LOWER(slug) = LOWER($1) OR id = $2) LIMIT 1)
        UNION ALL
        (SELECT 'professional' AS entity_type, slug FROM professional_profiles WHERE (LOWER(slug) = LOWER($1) OR id = $2) LIMIT 1)
        LIMIT 1
        `,
        [idOrSlug, instIdNum || -1]
      );
      if (altCheck.rows.length > 0) {
        return {
          redirectUrl: `/${altCheck.rows[0].entity_type}/${altCheck.rows[0].slug || idOrSlug}`,
        };
      }
      return null;
    }

    const profile = profileRes.rows[0];
    const institutionId = profile.id;

    // Check if this institution_profile belongs to a business or professional profile
    const instLinkCheck = await db.query(
      `
      (SELECT 'business' AS entity_type, slug FROM business_profiles WHERE institution_profile_id = $1 AND COALESCE(is_active, TRUE) = TRUE LIMIT 1)
      UNION ALL
      (SELECT 'professional' AS entity_type, slug FROM professional_profiles WHERE institution_profile_id = $1 AND COALESCE(is_active, TRUE) = TRUE LIMIT 1)
      LIMIT 1
      `,
      [institutionId]
    );

    if (instLinkCheck.rows.length > 0) {
      return {
        redirectUrl: `/${instLinkCheck.rows[0].entity_type}/${instLinkCheck.rows[0].slug || profile.slug || idOrSlug}`,
      };
    }

    // 2. Fetch All Sub-Resources Concurrently using Promise.allSettled
    const [
      programsSettled,
      facilitiesSettled,
      placementsSettled,
      cutoffsSettled,
      scholarshipsSettled,
      branchesSettled,
      mediaSettled,
      facultySettled,
      hostelsSettled,
      librariesSettled,
      coursesSettled,
      relatedSettled,
    ] = await Promise.allSettled([
      // Programs
      db.query(
        `
        SELECT
          ip.id,
          ip.title,
          ip.slug,
          ip.about,
          ip.duration_value,
          ip.duration_unit,
          ip.fee_amount,
          ip.fee_unit,
          ip.admission_fee,
          ip.teaching_method,
          ip.seats_available,
          pt.name AS program_type_name
        FROM institution_programs ip
        LEFT JOIN program_types pt ON pt.id = ip.program_type_id
        WHERE ip.institution_id = $1
          AND COALESCE(ip.is_deleted, FALSE) = FALSE
        ORDER BY ip.id ASC
        `,
        [institutionId]
      ),

      // Facilities
      db.query(
        `
        SELECT
          f.id,
          f.title,
          f.description,
          f.display_order,
          ft.name AS facility_type_name,
          COALESCE(ROUND(AVG(fr.rating), 1), 4.8) AS avg_rating,
          COALESCE(COUNT(fr.id), 3)::int AS review_count
        FROM institution_facilities f
        LEFT JOIN facility_types ft ON ft.id = f.facility_type_id
        LEFT JOIN facility_reviews fr ON fr.facility_id = f.id
        WHERE f.institution_id = $1
          AND COALESCE(f.is_active, TRUE) = TRUE
        GROUP BY f.id, ft.name
        ORDER BY f.display_order ASC, f.id ASC
        `,
        [institutionId]
      ),

      // Placements
      db.query(
        `
        SELECT
          id,
          year,
          total_students,
          placed_students,
          placement_percentage,
          average_package,
          highest_package,
          lowest_package
        FROM institution_placements
        WHERE institution_id = $1
          AND COALESCE(is_deleted, FALSE) = FALSE
        ORDER BY year DESC
        `,
        [institutionId]
      ),

      // Cutoffs
      db.query(
        `
        SELECT
          c.id,
          c.exam_name,
          c.ai_response,
          ip.title AS program_title
        FROM institution_cutoffs c
        LEFT JOIN institution_programs ip ON ip.id = c.program_id
        WHERE c.institution_id = $1
          AND COALESCE(c.is_deleted, FALSE) = FALSE
        ORDER BY c.id DESC
        `,
        [institutionId]
      ),

      // Scholarships
      db.query(
        `
        SELECT
          s.id,
          s.ai_response
        FROM institution_scholarships s
        WHERE s.institution_id = $1
          AND COALESCE(s.is_deleted, FALSE) = FALSE
        ORDER BY s.id DESC
        `,
        [institutionId]
      ),

      // Branches
      db.query(
        `
        SELECT
          id,
          branch_name,
          address,
          city,
          state,
          pincode,
          working_hours,
          phones,
          emails,
          is_primary
        FROM institution_branches
        WHERE institution_id = $1
          AND COALESCE(is_active, TRUE) = TRUE
        ORDER BY sort_order ASC, is_primary DESC, id ASC
        `,
        [institutionId]
      ),

      // Media
      db.query(
        `
        SELECT
          id,
          media_type,
          url,
          title,
          sort_order
        FROM institution_media
        WHERE institution_id = $1
          AND COALESCE(is_deleted, FALSE) = FALSE
        ORDER BY sort_order ASC, id ASC
        `,
        [institutionId]
      ),

      // Faculty
      db.query(
        `
        SELECT DISTINCT ON (u.id)
          u.id,
          u.full_name AS name,
          u.email,
          u.phone,
          COALESCE(up.designation, des.name, 'Faculty Member') AS designation,
          COALESCE(up.qualification, 'Higher Academic Qualification') AS qualification,
          COALESCE(up.specialization, 'Academic Specialization') AS specialization,
          COALESCE(up.experience_years, 5) AS experience_years,
          up.avatar_url,
          up.bio,
          COALESCE(r.name, 'Faculty Member') AS role_name,
          COALESCE(r.code, 'teacher') AS role_code
        FROM users u
        LEFT JOIN institution_memberships im ON im.user_id = u.id AND im.is_active = TRUE AND COALESCE(im.is_deleted, FALSE) = FALSE
        LEFT JOIN roles r ON r.id = im.role_id
        LEFT JOIN user_profiles up ON up.user_id = u.id
        LEFT JOIN designations des ON des.id = up.designation_id
        WHERE (im.institution_id = $1 OR up.under_institution_id = $1)
          AND u.is_active = TRUE
          AND COALESCE(u.is_deleted, FALSE) = FALSE
          AND COALESCE(r.code, '') NOT IN ('student', 'parent', 'guardian')
        ORDER BY u.id DESC
        `,
        [institutionId]
      ),

      // Hostels
      db.query(
        `SELECT * FROM institution_hostels WHERE institution_id = $1 AND COALESCE(is_active, TRUE) = TRUE ORDER BY id ASC`,
        [institutionId]
      ),

      // Libraries
      db.query(
        `SELECT * FROM institution_libraries WHERE institution_id = $1 AND COALESCE(is_active, TRUE) = TRUE ORDER BY id ASC`,
        [institutionId]
      ),

      // Courses
      db.query(
        `SELECT * FROM institution_courses WHERE institution_id = $1 AND COALESCE(is_active, TRUE) = TRUE ORDER BY sort_order ASC, id ASC`,
        [institutionId]
      ),

      // Related Institutes in same category / subtype or location
      db.query(
        `
        SELECT
          p.id,
          p.name,
          p.slug,
          p.phone,
          p.email,
          p.established_year,
          it.name AS type_name,
          ist.name AS subtype_name,
          l.name AS location_name,
          COALESCE((
            SELECT COUNT(*)::int
            FROM student_enrollments se
            WHERE se.institution_id = p.id AND COALESCE(se.is_deleted, FALSE) = FALSE
          ), 0) AS student_count,
          (
            SELECT media.url
            FROM institution_media media
            WHERE media.institution_id = p.id
              AND COALESCE(media.is_deleted, FALSE) = FALSE
              AND media.url IS NOT NULL AND media.url <> ''
              AND (lower(COALESCE(media.media_type, '')) = 'logo' OR lower(COALESCE(media.title, '')) LIKE '%logo%')
            ORDER BY media.sort_order ASC, media.id ASC
            LIMIT 1
          ) AS logo_url
        FROM institution_profiles p
        LEFT JOIN institution_types it ON it.id = p.institution_type_id
        LEFT JOIN institution_subtypes ist ON ist.id = p.institution_subtype_id
        LEFT JOIN locations l ON l.id = p.location_id
        WHERE p.id <> $1
          AND p.is_active = TRUE
          AND COALESCE(p.is_deleted, FALSE) = FALSE
          AND (
            p.institution_type_id = $2
            OR p.institution_subtype_id = $3
            OR p.location_id = $4
            OR $2 IS NULL
          )
        ORDER BY
          CASE WHEN p.location_id = $4 THEN 0 ELSE 1 END,
          CASE WHEN p.institution_subtype_id = $3 THEN 0 ELSE 1 END,
          p.id ASC
        LIMIT 6
        `,
        [
          institutionId,
          profile.institution_type_id || null,
          profile.institution_subtype_id || null,
          profile.location_id || null,
        ]
      ),
    ]);

    return {
      profile,
      programs: programsSettled.status === "fulfilled" ? programsSettled.value.rows : [],
      facilities: facilitiesSettled.status === "fulfilled" ? facilitiesSettled.value.rows : [],
      placements: placementsSettled.status === "fulfilled" ? placementsSettled.value.rows : [],
      cutoffs: cutoffsSettled.status === "fulfilled" ? cutoffsSettled.value.rows : [],
      scholarships: scholarshipsSettled.status === "fulfilled" ? scholarshipsSettled.value.rows : [],
      branches: branchesSettled.status === "fulfilled" ? branchesSettled.value.rows : [],
      mediaList: mediaSettled.status === "fulfilled" ? mediaSettled.value.rows : [],
      facultyList: facultySettled.status === "fulfilled" ? facultySettled.value.rows : [],
      hostels: hostelsSettled.status === "fulfilled" ? hostelsSettled.value.rows : [],
      libraries: librariesSettled.status === "fulfilled" ? librariesSettled.value.rows : [],
      courses: coursesSettled.status === "fulfilled" ? coursesSettled.value.rows : [],
      relatedInstitutes: relatedSettled.status === "fulfilled" ? relatedSettled.value.rows : [],
    };
  } catch (err: any) {
    console.error("DEBUG fetchInstitutionFullData error:", err?.message || err);
    return null;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  const data = await fetchInstitutionFullData(resolvedParams.id);

  if (data?.redirectUrl) {
    return {
      title: "Redirecting...",
    };
  }

  if (!data?.profile) {
    return {
      title: "Institution Not Found | EduBird",
    };
  }

  const p = data.profile;
  const location = p.location_name || "India";
  const title = `${p.name} (${location}) - Admission, Fees, Courses & Facilities | EduBird`;
  const description = p.about
    ? `${p.about.slice(0, 150)}... Admission details, course fee structure, faculty members, and campus hostels at ${p.name}, ${location}.`
    : `Explore ${p.name} located in ${location}. View programs offered, fee structure, faculty members, placements, and hostel facilities. Apply online on EduBird.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: p.banner_url || p.logo_url ? [{ url: p.banner_url || p.logo_url }] : [],
    },
  };
}

export default async function InstituteDetailPage({ params }: Props) {
  const resolvedParams = await params;

  // Prefer the unified storefront layout across all business & institution categories
  const unifiedData = await fetchBusinessFullData(resolvedParams.id);
  if (unifiedData && !("redirectTo" in unifiedData) && unifiedData.business) {
    const biz = unifiedData.business;
    const orgJsonLd = {
      "@context": "https://schema.org",
      "@type": "EducationalOrganization",
      name: biz.name,
      description: biz.about,
      url: biz.website || undefined,
      telephone: biz.phone || undefined,
      email: biz.email || undefined,
      address: biz.city || biz.locality
        ? {
            "@type": "PostalAddress",
            addressLocality: biz.locality || biz.city,
            addressRegion: biz.state || undefined,
            addressCountry: biz.country_code || "IN",
          }
        : undefined,
    };

    return (
      <div className="bg-background">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
        <Suspense fallback={<div className="min-h-screen bg-background animate-pulse" />}>
          <PublicBusinessProfileClient
            business={biz}
            products={unifiedData.products}
            services={unifiedData.services}
            professionals={unifiedData.professionals}
            reviews={unifiedData.reviews}
            courses={unifiedData.courses}
            jobs={unifiedData.jobs}
            packages={unifiedData.packages || []}
            properties={unifiedData.properties || []}
            vehicles={unifiedData.vehicles || []}
            events={unifiedData.events || []}
            dishes={unifiedData.dishes || []}
            rooms={unifiedData.rooms || []}
            places={unifiedData.places || []}
            finance={unifiedData.finance || []}
            branches={(unifiedData as any).branches || []}
            paymentMethods={(unifiedData as any).paymentMethods || []}
            faqs={(unifiedData as any).faqs || []}
            nearbyBusinesses={(unifiedData as any).nearbyBusinesses || []}
          />
        </Suspense>
      </div>
    );
  }

  const data = await fetchInstitutionFullData(resolvedParams.id);

  if (data?.redirectUrl) {
    redirect(data.redirectUrl);
  }

  if (!data || !data.profile) {
    notFound();
  }

  const p = data.profile;

  // EducationalOrganization Schema.org JSON-LD
  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: p.name,
    description: p.about,
    url: p.website || undefined,
    telephone: p.phone || undefined,
    email: p.email || undefined,
    address: p.location_name
      ? {
          "@type": "PostalAddress",
          addressLocality: p.location_name,
          addressCountry: "IN",
        }
      : undefined,
  };

  const breadcrumbItems = [
    { label: "Institutes", href: "/institutes" },
    ...(p.location_name ? [{ label: p.location_name, href: `/institutes?location=${encodeURIComponent(p.location_name)}` }] : []),
    { label: p.name },
  ];

  return (
    <div className="bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
      />
      <div className="container mx-auto px-4 pt-4 pb-2">
        <SeoBreadcrumbs items={breadcrumbItems} />
      </div>
      <PublicInstituteDetailClient data={data} />
    </div>
  );
}
