import type { Pool } from "pg";
import { resolveBusinessScopeContext } from "@/lib/tenancy/business-scope";

type Queryable = Pick<Pool, "query">;

export type ResolveEnquiryScopeInput = {
  businessId?: unknown;
  institutionId?: unknown;
  professionalId?: unknown;
  teacherId?: unknown;
  productId?: unknown;
  serviceId?: unknown;
  courseId?: unknown;
  programId?: unknown;
  jobId?: unknown;
  recordId?: unknown;
  refererUrl?: string | null;
};

export type ResolvedEnquiryScope = {
  businessId: number | null;
  institutionId: number | null;
  validInstitutionId: number | null;
  professionalId: number | null;
  storeName: string | null;
  preferredProgram: string | null;
};

export function parsePositiveInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(String(value).trim());
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

async function resolveBusinessFromReferer(
  db: Queryable,
  refererUrl?: string | null
): Promise<{ businessId: number | null; institutionId: number | null; professionalId: number | null }> {
  if (!refererUrl) return { businessId: null, institutionId: null, professionalId: null };
  try {
    const pathname = refererUrl.startsWith("http") ? new URL(refererUrl).pathname : refererUrl.split("?")[0];
    const bizMatch = pathname.match(/\/business\/([^/]+)/i);
    if (bizMatch?.[1]) {
      const seg = decodeURIComponent(bizMatch[1]).trim();
      const num = parsePositiveInt(seg);
      const r = await db.query<{ id: number; institution_profile_id: number | null }>(
        `SELECT id, institution_profile_id FROM business_profiles
         WHERE ($1::int IS NOT NULL AND id = $1::int) OR slug = $2
         LIMIT 1`,
        [num, seg]
      );
      if (r.rows[0]) {
        return {
          businessId: Number(r.rows[0].id),
          institutionId: parsePositiveInt(r.rows[0].institution_profile_id),
          professionalId: null,
        };
      }
    }

    const profMatch = pathname.match(/\/professional\/([^/]+)/i);
    if (profMatch?.[1]) {
      const seg = decodeURIComponent(profMatch[1]).trim();
      const num = parsePositiveInt(seg);
      const r = await db.query<{ id: number; business_profile_id: number | null; institution_profile_id: number | null }>(
        `SELECT id, business_profile_id, institution_profile_id FROM professional_profiles
         WHERE ($1::int IS NOT NULL AND id = $1::int) OR slug = $2
         LIMIT 1`,
        [num, seg]
      );
      if (r.rows[0]) {
        return {
          businessId: parsePositiveInt(r.rows[0].business_profile_id),
          institutionId: parsePositiveInt(r.rows[0].institution_profile_id),
          professionalId: Number(r.rows[0].id),
        };
      }
    }

    const instMatch = pathname.match(/\/institutes\/([^/]+)/i);
    if (instMatch?.[1]) {
      const seg = decodeURIComponent(instMatch[1]).trim();
      const num = parsePositiveInt(seg);
      const r = await db.query<{ id: number }>(
        `SELECT id FROM institution_profiles
         WHERE ($1::int IS NOT NULL AND id = $1::int) OR slug = $2
         LIMIT 1`,
        [num, seg]
      );
      if (r.rows[0]) {
        return {
          businessId: null,
          institutionId: Number(r.rows[0].id),
          professionalId: null,
        };
      }
    }
  } catch {
    // ignore malformed URL
  }
  return { businessId: null, institutionId: null, professionalId: null };
}

/**
 * Resolves consistent (businessId, institutionId, validInstitutionId, professionalId)
 * for any storefront enquiry or lead submission, respecting active BUSINESS_ID mode
 * as well as catalog/listing targets in multi-business / platform admin mode.
 */
export async function resolveEnquiryTargetScope(
  db: Queryable,
  input: ResolveEnquiryScopeInput = {}
): Promise<ResolvedEnquiryScope> {
  let businessId = parsePositiveInt(input.businessId);
  let institutionId = parsePositiveInt(input.institutionId);
  let professionalId = parsePositiveInt(input.professionalId);
  const teacherId = parsePositiveInt(input.teacherId);
  const programId = parsePositiveInt(input.programId);
  const courseId = parsePositiveInt(input.courseId);
  const productId = parsePositiveInt(input.productId);
  const serviceId = parsePositiveInt(input.serviceId);
  const jobId = parsePositiveInt(input.jobId);
  const recordId = parsePositiveInt(input.recordId);

  let preferredProgram: string | null = null;
  let storeName: string | null = null;

  // 1. Catalog item lookups when explicit businessId / institutionId isn't provided
  if (programId && (!institutionId || !businessId)) {
    try {
      const r = await db.query<{ institution_id: number | null; title: string | null }>(
        `SELECT institution_id, title FROM institution_programs WHERE id = $1 LIMIT 1`,
        [programId]
      );
      if (r.rows[0]) {
        institutionId = institutionId ?? parsePositiveInt(r.rows[0].institution_id);
        preferredProgram = preferredProgram ?? r.rows[0].title;
      }
    } catch {}
  }

  if (courseId && (!businessId || !institutionId)) {
    try {
      const r = await db.query<{ business_profile_id: number | null; institution_id: number | null; course_name: string | null }>(
        `SELECT business_profile_id, institution_id, course_name FROM institution_courses
         WHERE id = $1 OR master_course_id = $1
         ORDER BY (id = $1) DESC LIMIT 1`,
        [courseId]
      );
      if (r.rows[0]) {
        businessId = businessId ?? parsePositiveInt(r.rows[0].business_profile_id);
        institutionId = institutionId ?? parsePositiveInt(r.rows[0].institution_id);
        preferredProgram = preferredProgram ?? r.rows[0].course_name;
      } else {
        const ip = await db.query<{ institution_id: number | null; title: string | null }>(
          `SELECT institution_id, title FROM institution_programs WHERE id = $1 LIMIT 1`,
          [courseId]
        );
        if (ip.rows[0]) {
          institutionId = institutionId ?? parsePositiveInt(ip.rows[0].institution_id);
          preferredProgram = preferredProgram ?? ip.rows[0].title;
        }
      }
    } catch {}
  }

  if (productId && (!businessId || !institutionId)) {
    try {
      const bp = await db.query<{ business_id: number | null; business_profile_id: number | null }>(
        `SELECT business_id, business_profile_id FROM business_products WHERE id = $1 LIMIT 1`,
        [productId]
      );
      if (bp.rows[0]) {
        businessId = businessId ?? parsePositiveInt(bp.rows[0].business_profile_id) ?? parsePositiveInt(bp.rows[0].business_id);
      } else {
        const p = await db.query<{ business_profile_id: number | null; institution_id: number | null; professional_profile_id: number | null }>(
          `SELECT business_profile_id, institution_id, professional_profile_id FROM products WHERE id = $1 LIMIT 1`,
          [productId]
        );
        if (p.rows[0]) {
          businessId = businessId ?? parsePositiveInt(p.rows[0].business_profile_id);
          institutionId = institutionId ?? parsePositiveInt(p.rows[0].institution_id);
          professionalId = professionalId ?? parsePositiveInt(p.rows[0].professional_profile_id);
        }
      }
    } catch {}
  }

  if (serviceId && (!businessId || !institutionId)) {
    try {
      const bs = await db.query<{ business_id: number | null }>(
        `SELECT business_id FROM business_services WHERE id = $1 LIMIT 1`,
        [serviceId]
      );
      if (bs.rows[0]) {
        businessId = businessId ?? parsePositiveInt(bs.rows[0].business_id);
      } else {
        const s = await db.query<{ business_profile_id: number | null; institution_id: number | null; professional_profile_id: number | null }>(
          `SELECT business_profile_id, institution_id, professional_profile_id FROM services WHERE id = $1 LIMIT 1`,
          [serviceId]
        );
        if (s.rows[0]) {
          businessId = businessId ?? parsePositiveInt(s.rows[0].business_profile_id);
          institutionId = institutionId ?? parsePositiveInt(s.rows[0].institution_id);
          professionalId = professionalId ?? parsePositiveInt(s.rows[0].professional_profile_id);
        }
      }
    } catch {}
  }

  if (jobId && (!businessId || !institutionId)) {
    try {
      const j = await db.query<{ business_profile_id: number | null; institution_id: number | null; title: string | null }>(
        `SELECT business_profile_id, institution_id, title FROM staff_job_postings WHERE id = $1 LIMIT 1`,
        [jobId]
      );
      if (j.rows[0]) {
        businessId = businessId ?? parsePositiveInt(j.rows[0].business_profile_id);
        institutionId = institutionId ?? parsePositiveInt(j.rows[0].institution_id);
        preferredProgram = preferredProgram ?? j.rows[0].title;
      }
    } catch {}
  }

  if (recordId && (!businessId || !institutionId)) {
    try {
      const rec = await db.query<{ business_id: number | null; institution_id: number | null; title: string | null }>(
        `SELECT business_id, institution_id, title FROM business_records WHERE id = $1 LIMIT 1`,
        [recordId]
      );
      if (rec.rows[0]) {
        businessId = businessId ?? parsePositiveInt(rec.rows[0].business_id);
        institutionId = institutionId ?? parsePositiveInt(rec.rows[0].institution_id);
        preferredProgram = preferredProgram ?? rec.rows[0].title;
      }
    } catch {}
  }

  const profLookupId = professionalId ?? teacherId;
  if (profLookupId && (!businessId || !institutionId || !professionalId)) {
    try {
      const pp = await db.query<{ id: number; business_profile_id: number | null; institution_profile_id: number | null }>(
        `SELECT id, business_profile_id, institution_profile_id FROM professional_profiles
         WHERE id = $1 OR user_id = $1
         ORDER BY (id = $1) DESC LIMIT 1`,
        [profLookupId]
      );
      if (pp.rows[0]) {
        professionalId = professionalId ?? Number(pp.rows[0].id);
        businessId = businessId ?? parsePositiveInt(pp.rows[0].business_profile_id);
        institutionId = institutionId ?? parsePositiveInt(pp.rows[0].institution_profile_id);
      } else if (teacherId && !institutionId) {
        const mem = await db.query<{ institution_id: number | null }>(
          `SELECT institution_id FROM institution_memberships WHERE user_id = $1 AND is_active = TRUE LIMIT 1`,
          [teacherId]
        );
        institutionId = parsePositiveInt(mem.rows[0]?.institution_id);
      }
    } catch {}
  }

  // 2. Try resolving target store/professional from referer URL if still unresolved
  if (!businessId && !institutionId && input.refererUrl) {
    const fromRef = await resolveBusinessFromReferer(db, input.refererUrl);
    businessId = businessId ?? fromRef.businessId;
    institutionId = institutionId ?? fromRef.institutionId;
    professionalId = professionalId ?? fromRef.professionalId;
  }

  // 3. Enforce/default active BUSINESS_ID when running in Business Mode
  const scope = await resolveBusinessScopeContext(db);
  if (scope.isBusinessMode) {
    if (!businessId && !institutionId) {
      businessId = scope.businessId;
      institutionId = scope.institutionId ?? scope.businessId;
    } else if (!businessId && institutionId && scope.scopeIds.includes(institutionId)) {
      businessId = scope.businessId;
    } else if (businessId && !institutionId && scope.scopeIds.includes(businessId)) {
      institutionId = scope.institutionId ?? scope.businessId;
    }
  }

  // 4. Bidirectional link between business_profiles and institution_profiles
  if (businessId && !institutionId) {
    try {
      const r = await db.query<{ institution_profile_id: number | null; name: string | null }>(
        `SELECT institution_profile_id, name FROM business_profiles WHERE id = $1 LIMIT 1`,
        [businessId]
      );
      if (r.rows[0]) {
        institutionId = parsePositiveInt(r.rows[0].institution_profile_id);
        storeName = r.rows[0].name || storeName;
      }
    } catch {}
  } else if (institutionId && !businessId) {
    try {
      const r = await db.query<{ id: number; name: string | null }>(
        `SELECT id, name FROM business_profiles
         WHERE id = $1 OR institution_profile_id = $1
         ORDER BY (id = $1) DESC LIMIT 1`,
        [institutionId]
      );
      if (r.rows[0]) {
        businessId = Number(r.rows[0].id);
        storeName = r.rows[0].name || storeName;
      }
    } catch {}
  }

  // Fallback for visitor_sessions FK validation: use institutionId or businessId if present in institution_profiles
  let validInstitutionId: number | null = institutionId ?? businessId;
  if (validInstitutionId) {
    try {
      const ipExists = await db.query<{ id: number; name: string | null }>(
        `SELECT id, name FROM institution_profiles WHERE id = $1 LIMIT 1`,
        [validInstitutionId]
      );
      if (ipExists.rows[0]) {
        storeName = storeName ?? ipExists.rows[0].name;
      } else {
        validInstitutionId = null;
      }
    } catch {
      validInstitutionId = null;
    }
  }

  return {
    businessId,
    institutionId,
    validInstitutionId,
    professionalId,
    storeName,
    preferredProgram,
  };
}
