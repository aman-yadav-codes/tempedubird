import { db } from "@/lib/db/db";
import { buildStaffProfessionalSlug } from "@/lib/queries/professional-detail";

export async function fetchBusinessTeamMembers(
  business: Record<string, any>,
  bizId: number,
  instId: number,
  userId: number,
): Promise<any[]> {
  const instIdsSet = new Set<number>();
  if (instId > 0) instIdsSet.add(instId);

  try {
    const slugVal = String(business.slug || "").trim();
    const nameVal = String(business.name || "").trim();
    if (slugVal || (userId > 0 && nameVal)) {
      const linkedInstRes = await db.query<{ id: number }>(
        `SELECT id
         FROM institution_profiles
         WHERE COALESCE(is_deleted, FALSE) = FALSE
           AND (
             ($1 <> '' AND LOWER(slug) = LOWER($1))
             OR ($2 > 0 AND created_by = $2 AND $3 <> '' AND LOWER(TRIM(name)) = LOWER(TRIM($3)))
           )`,
        [slugVal, userId > 0 ? userId : -1, nameVal],
      );
      for (const row of linkedInstRes.rows) {
        if (Number(row.id) > 0) instIdsSet.add(Number(row.id));
      }
    }
  } catch (err) {
    console.warn("[fetchBusinessTeamMembers] inst lookup:", err);
  }

  const instIds = Array.from(instIdsSet);
  const team: any[] = [];
  const seenUserIds = new Set<number>();
  const seenEmails = new Set<string>();

  const trackIdentity = (uid?: number | null, email?: string | null) => {
    if (uid && uid > 0) seenUserIds.add(uid);
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (cleanEmail) seenEmails.add(cleanEmail);
  };

  // 1. Business Owner / Founder (always listed first)
  let ownerAdded = false;
  if (userId > 0) {
    try {
      const ownerRes = await db.query(
        `SELECT
           u.id AS user_id,
           u.full_name,
           u.email,
           u.avatar_url AS user_avatar,
           up.avatar_url AS profile_avatar,
           up.designation,
           up.experience_years,
           d.name AS designation_name,
           up.professional_slug,
           COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, '')) AS full_address,
           ul_area.name AS area,
           ul_city.name AS user_city,
           ul_state.name AS user_state,
           ul.pincode,
           ul_country.name AS country
         FROM users u
         LEFT JOIN user_profiles up ON up.user_id = u.id
         LEFT JOIN designations d ON d.id = up.designation_id
         LEFT JOIN user_locations ul ON ul.user_id = u.id
         LEFT JOIN locations ul_country ON ul_country.id = ul.country_id
         LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
         LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
         LEFT JOIN locations ul_area ON ul_area.id = ul.area_id
         WHERE u.id = $1 AND COALESCE(u.is_deleted, FALSE) = FALSE
         LIMIT 1`,
        [userId],
      );
      const ownerRow = ownerRes.rows[0];
      if (ownerRow) {
        const displayName =
          String(business.founder_name || business.owner_name || ownerRow.full_name || "").trim() ||
          String(ownerRow.email || "Business Owner");
        const hasOwnLocation = Boolean(
          ownerRow.full_address ||
          ownerRow.area ||
          ownerRow.user_city ||
          ownerRow.user_state ||
          ownerRow.pincode ||
          ownerRow.country
        );
        team.push({
          id: `owner-${ownerRow.user_id}`,
          user_id: Number(ownerRow.user_id),
          name: displayName,
          slug: ownerRow.professional_slug || buildStaffProfessionalSlug(displayName, ownerRow.user_id),
          professional_slug: ownerRow.professional_slug || null,
          designation: String(
            business.founder_title ||
              ownerRow.designation_name ||
              ownerRow.designation ||
              "Founder & Business Owner",
          ).trim(),
          profession_type: "Owner",
          avatar_url:
            business.founder_image_url ||
            ownerRow.profile_avatar ||
            ownerRow.user_avatar ||
            null,
          experience_years: ownerRow.experience_years ? String(ownerRow.experience_years) : "",
          full_address: hasOwnLocation ? (ownerRow.full_address || "") : (business.full_address || business.address || ""),
          address: hasOwnLocation ? (ownerRow.full_address || "") : (business.address || business.full_address || ""),
          area: hasOwnLocation ? (ownerRow.area || "") : (business.locality || business.area || ""),
          locality: hasOwnLocation ? (ownerRow.area || "") : (business.locality || business.area || ""),
          city: hasOwnLocation ? (ownerRow.user_city || "") : (business.city || ""),
          state: hasOwnLocation ? (ownerRow.user_state || "") : (business.state || ""),
          pincode: hasOwnLocation ? (ownerRow.pincode || "") : (business.pincode || business.postal_code || ""),
          country: hasOwnLocation ? (ownerRow.country || "") : (business.country || business.country_code || ""),
          branch_id: null,
          branch_name: null,
          member_type: "owner",
          is_owner: true,
          sort_order: 0,
        });
        trackIdentity(Number(ownerRow.user_id), ownerRow.email);
        ownerAdded = true;
      }
    } catch (err) {
      console.warn("[fetchBusinessTeamMembers] owner lookup:", err);
    }
  }

  if (!ownerAdded && (business.founder_name || business.owner_name)) {
    const founderName = String(business.founder_name || business.owner_name).trim();
    if (founderName) {
      team.push({
        id: "owner-founder",
        name: founderName,
        slug: "",
        designation: String(business.founder_title || business.owner_designation || "Founder & Owner").trim(),
        profession_type: "Owner",
        avatar_url: business.founder_image_url || business.owner_image_url || null,
        experience_years: "",
        city: business.city || "",
        state: business.state || "",
        branch_id: null,
        branch_name: null,
        member_type: "owner",
        is_owner: true,
        sort_order: 0,
      });
    }
  }

  // 2. Registered Professional Profiles
  try {
    const profRes = await db.query(
      `SELECT
         pp.id::text AS id,
         pp.user_id,
         pp.email,
         pp.name,
         COALESCE(pp.slug, 'prof-' || pp.id) AS slug,
         COALESCE(pp.designation, pp.profession_type, 'Professional Specialist') AS designation,
         COALESCE(pp.profession_type, 'Professional') AS profession_type,
         pp.avatar_url,
         COALESCE(pp.experience_years::text, '') AS experience_years,
         COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, ''), pp.address, '') AS full_address,
         COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, ''), pp.address, '') AS address,
         COALESCE(NULLIF(ul_area.name, ''), pp.locality, '') AS area,
         COALESCE(NULLIF(ul_area.name, ''), pp.locality, '') AS locality,
         COALESCE(NULLIF(ul_city.name, ''), pp.city, '') AS city,
         COALESCE(NULLIF(ul_state.name, ''), pp.state, '') AS state,
         COALESCE(NULLIF(ul.pincode, ''), pp.postal_code, '') AS pincode,
         COALESCE(NULLIF(ul_country.name, ''), pp.country_code, '') AS country,
         pp.branch_id,
         pp.branch_name
       FROM professional_profiles pp
       LEFT JOIN user_locations ul ON ul.user_id = pp.user_id
       LEFT JOIN locations ul_country ON ul_country.id = ul.country_id
       LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
       LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
       LEFT JOIN locations ul_area ON ul_area.id = ul.area_id
       WHERE (
         pp.business_profile_id = $1
         OR ($2::int[] IS NOT NULL AND array_length($2::int[], 1) > 0 AND pp.institution_profile_id = ANY($2::int[]))
       )
         AND COALESCE(pp.is_active, TRUE) = TRUE
       ORDER BY pp.name ASC`,
      [bizId, instIds.length > 0 ? instIds : null],
    );
    for (const row of profRes.rows) {
      const uid = row.user_id ? Number(row.user_id) : null;
      const emailKey = String(row.email || "").trim().toLowerCase();
      if ((uid && seenUserIds.has(uid)) || (emailKey && seenEmails.has(emailKey))) {
        if (uid && row.slug) {
          const existing = team.find((m) => m.user_id === uid);
          if (existing) existing.slug = row.slug;
        }
        continue;
      }
      team.push({
        ...row,
        member_type: "professional",
        is_owner: Boolean(uid && uid === userId),
        sort_order: 1,
      });
      trackIdentity(uid, row.email);
    }
  } catch (err) {
    console.warn("[fetchBusinessTeamMembers] prof lookup:", err);
  }

  // 3. All Staff Members from institution_memberships & user_profiles
  try {
    const staffRes = await db.query(
      `SELECT DISTINCT ON (u.id)
         u.id AS user_id,
         COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) AS name,
         u.email,
         COALESCE(d.name, up.designation, r.name, up.department, 'Staff Member') AS designation,
         COALESCE(r.name, up.department, 'Staff') AS profession_type,
         r.code AS role_code,
         up.professional_slug,
         COALESCE(up.avatar_url, u.avatar_url) AS avatar_url,
         COALESCE(up.experience_years::text, '') AS experience_years,
         up.branch_name,
         COALESCE(NULLIF(ul.full_address, ''), NULLIF(ul.formatted_address, '')) AS full_address,
         ul_area.name AS area,
         ul_city.name AS city,
         ul_state.name AS state,
         ul.pincode,
         ul_country.name AS country
       FROM users u
       LEFT JOIN institution_memberships im
         ON im.user_id = u.id
        AND im.is_active = TRUE
        AND COALESCE(im.is_deleted, FALSE) = FALSE
       LEFT JOIN roles r ON r.id = im.role_id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN designations d ON d.id = up.designation_id
       LEFT JOIN user_locations ul ON ul.user_id = u.id
       LEFT JOIN locations ul_country ON ul_country.id = ul.country_id
       LEFT JOIN locations ul_state ON ul_state.id = ul.state_id
       LEFT JOIN locations ul_city ON ul_city.id = ul.city_id
       LEFT JOIN locations ul_area ON ul_area.id = ul.area_id
       WHERE COALESCE(u.is_deleted, FALSE) = FALSE
         AND COALESCE(u.is_active, TRUE) = TRUE
         AND COALESCE(r.code, '') NOT IN ('student', 'guardian', 'parent', 'customer', 'client')
         AND (
           ($1::int[] IS NOT NULL AND array_length($1::int[], 1) > 0 AND (im.institution_id = ANY($1::int[]) OR up.under_institution_id = ANY($1::int[])))
           OR up.under_institution_id = $2
         )
       ORDER BY u.id, CASE WHEN r.code = 'institution_admin' THEN 0 ELSE 1 END`,
      [instIds.length > 0 ? instIds : null, bizId],
    );
    for (const row of staffRes.rows) {
      const uid = Number(row.user_id);
      const emailKey = String(row.email || "").trim().toLowerCase();
      if ((uid > 0 && seenUserIds.has(uid)) || (emailKey && seenEmails.has(emailKey))) {
        continue;
      }
      const hasStaffLoc = Boolean(
        row.full_address || row.area || row.city || row.state || row.pincode || row.country
      );
      team.push({
        id: `staff-${uid}`,
        user_id: uid,
        name: row.name,
        slug: row.professional_slug || buildStaffProfessionalSlug(row.name, uid),
        professional_slug: row.professional_slug || null,
        designation: row.designation,
        profession_type: row.profession_type || "Staff",
        avatar_url: row.avatar_url,
        experience_years: row.experience_years || "",
        full_address: hasStaffLoc ? (row.full_address || "") : (business.full_address || business.address || ""),
        address: hasStaffLoc ? (row.full_address || "") : (business.address || business.full_address || ""),
        area: hasStaffLoc ? (row.area || "") : (business.locality || business.area || ""),
        locality: hasStaffLoc ? (row.area || "") : (business.locality || business.area || ""),
        city: hasStaffLoc ? (row.city || "") : (business.city || ""),
        state: hasStaffLoc ? (row.state || "") : (business.state || ""),
        pincode: hasStaffLoc ? (row.pincode || "") : (business.pincode || business.postal_code || ""),
        country: hasStaffLoc ? (row.country || "") : (business.country || business.country_code || ""),
        branch_id: null,
        branch_name: row.branch_name || null,
        member_type: "staff",
        is_owner: uid === userId,
        sort_order: 2,
      });
      trackIdentity(uid, row.email);
    }
  } catch (err) {
    console.warn("[fetchBusinessTeamMembers] staff lookup:", err);
  }

  // 4. Internal Team Members table fallback
  try {
    const teamRes = await db.query(
      `SELECT id, name, email, role_title, department, profile_image
       FROM internal_team_members
       WHERE COALESCE(status, 'active') <> 'inactive'
         AND (
           institution_id = $2
           OR ($1::int[] IS NOT NULL AND array_length($1::int[], 1) > 0 AND institution_id = ANY($1::int[]))
         )
       ORDER BY name ASC`,
      [instIds.length > 0 ? instIds : null, bizId],
    );
    for (const row of teamRes.rows) {
      const emailKey = String(row.email || "").trim().toLowerCase();
      if (emailKey && seenEmails.has(emailKey)) continue;
      team.push({
        id: `team-${row.id}`,
        name: row.name,
        slug: "",
        designation: row.role_title || row.department || "Team Member",
        profession_type: row.department || "Staff",
        avatar_url: row.profile_image || null,
        experience_years: "",
        city: business.city || "",
        state: business.state || "",
        branch_id: null,
        branch_name: null,
        member_type: "staff",
        is_owner: false,
        sort_order: 3,
      });
      trackIdentity(null, row.email);
    }
  } catch (err) {
    console.warn("[fetchBusinessTeamMembers] internal_team_members lookup:", err);
  }

  return team.sort(
    (a, b) =>
      (a.sort_order ?? 9) - (b.sort_order ?? 9) ||
      String(a.name || "").localeCompare(String(b.name || "")),
  );
}
