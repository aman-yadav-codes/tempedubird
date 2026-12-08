import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";

function matchCategoryToBusinessTypeId(
  catName?: string | null,
  catSlug?: string | null,
  instTypes: { id: number; name: string; slug: string }[] = []
): { id: number; name: string } | null {
  const norm = ((catName || "") + " " + (catSlug || "")).toLowerCase();
  if (!norm.trim()) return null;

  // 1. Automotive & Transport
  if (/\b(automotive|transport|vehicle|vehicles|car|cars|rental|bike|bikes|dealership|cab|fleet|auto|motor)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "automotive-and-transport" || t.name.toLowerCase().includes("automotive"));
    if (t) return t;
  }
  // 2. Real Estate & Construction
  if (/\b(real estate|property|properties|builder|construction|housing|realtor|developer|plots|flat|flats)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "real-estate-and-construction" || t.name.toLowerCase().includes("real estate"));
    if (t) return t;
  }
  // 3. Hospitality & Events
  if (/\b(hospitality|hotel|hotels|resort|resorts|guest house|homestay|hostel|lodge|events|event|banquet|wedding|venue)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "hospitality-and-events" || t.name.toLowerCase().includes("hospitality"));
    if (t) return t;
  }
  // 4. Food, Dining & Cafes
  if (/\b(food|dining|cafe|cafes|restaurant|restaurants|bakery|bakeries|catering|eatery|fast food|bar|pub|bistro|dhaba)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "food-dining-and-cafes" || t.name.toLowerCase().includes("food"));
    if (t) return t;
  }
  // 5. IT & Digital Agency
  if (norm.includes("digital") || /\b(it|agency|agencies|software|tech|developer|development|cyber)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "it-digital-agency" || t.name.toLowerCase() === "it & digital agency" || t.slug === "it-and-digital-agencies");
    if (t) return t;
  }
  // 6. Healthcare & Clinic (exclude hospitality)
  if (/\b(health|healthcare|clinic|medical|doctor|hospital|dental|pharmacy)\b/i.test(norm) && !norm.includes("hospitality")) {
    const t = instTypes.find((t) => t.slug === "healthcare-clinic" || t.slug === "healthcare-and-medical" || t.name.toLowerCase().includes("healthcare"));
    if (t) return t;
  }
  // 7. Salons & Personal Care
  if (/\b(salon|salons|spa|spas|beauty|parlour|barber)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "salons-and-personal-care" || t.name.toLowerCase().includes("salon"));
    if (t) return t;
  }
  // 8. Fitness & Sports
  if (/\b(fitness|gym|sports|yoga|crossfit)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "fitness-and-sports" || t.name.toLowerCase().includes("fitness"));
    if (t) return t;
  }
  // 9. Retail & Commerce
  if (/\b(retail|shopping|commerce|store|mart|market|shop|grocer|boutique|cloth|fashion)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "retail-commerce" || t.slug === "retail-and-shopping" || t.name.toLowerCase().includes("retail"));
    if (t) return t;
  }
  // 10. Professional Services
  if (/\b(professional|financial|finance|tax|legal|law|audit|consult|accounting|advocate|services|maintenance)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "professional-services" || t.slug === "professional-and-financial-services" || t.name.toLowerCase().includes("professional"));
    if (t) return t;
  }
  // 11. Education & Coaching
  if (/\b(education|coaching|tuition|entrance|competitive)\b/i.test(norm)) {
    const t =
      instTypes.find((t) => t.slug === "education-and-coaching") ||
      instTypes.find((t) => t.slug === "coaching") ||
      instTypes.find((t) => t.name.toLowerCase().includes("coaching") || t.name.toLowerCase().includes("education"));
    if (t) return t;
  }
  // 12. School
  if (/\b(school|k12|cbse|icse|secondary|primary|matric)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "school" || t.name.toLowerCase() === "school");
    if (t) return t;
  }
  // 13. College
  if (/\b(college|degree|undergraduate)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "college" || t.name.toLowerCase() === "college");
    if (t) return t;
  }
  // 14. University
  if (/\b(university|campus)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "university" || t.name.toLowerCase() === "university");
    if (t) return t;
  }
  // 15. Institute
  if (/\b(institute|institution|academy|training)\b/i.test(norm)) {
    const t = instTypes.find((t) => t.slug === "institute" || t.name.toLowerCase() === "institute");
    if (t) return t;
  }

  return null;
}

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const instIdParam = searchParams.get("institutionId");
    const isPlatformAdmin = isPlatformAdminUser(user);

    // Platform Admin viewing the platform-level panel explicitly without an institution selected
    const referer = req.headers.get("referer") || "";
    const isExplicitPlatformPanel = isPlatformAdmin && !instIdParam && referer.includes("/platformadmin");

    if (isExplicitPlatformPanel) {
      return NextResponse.json({
        success: true,
        isPlatformAdmin: true,
        allEnabled: true,
        businessTypeName: "Platform Admin",
        enabledKeys: [],
        disabledKeys: [],
        disabledRoutes: [],
      });
    }

    const allTypesRes = await db.query<{ id: number; name: string; slug: string }>(
      `SELECT id, name, slug FROM institution_types WHERE COALESCE(is_deleted, false) = false ORDER BY id ASC`
    );
    const allTypes = allTypesRes.rows;

    let businessTypeId: number | null = null;
    let businessTypeName: string | null = null;
    let resolvedBusinessId: number | null = null;

    // Verify institutionId if provided: if regular user, ensure they actually belong to this institution
    let verifiedInstId: number | null = null;
    if (instIdParam) {
      const candidateId = Number(instIdParam);
      if (isPlatformAdmin) {
        verifiedInstId = candidateId;
      } else {
        const belongsRes = await db.query(
          `SELECT 1 FROM institution_memberships im
           JOIN institution_profiles ip ON ip.id = im.institution_id AND ip.is_active = true AND COALESCE(ip.is_deleted, false) = false
           WHERE im.user_id = $1 AND im.institution_id = $2 AND im.is_active = true
           UNION
           SELECT 1 FROM business_profiles bp
           JOIN institution_profiles ip ON ip.id = bp.institution_profile_id AND ip.is_active = true AND COALESCE(ip.is_deleted, false) = false
           WHERE bp.user_id = $1 AND bp.institution_profile_id = $2
           LIMIT 1`,
          [user.id, candidateId]
        );
        if (belongsRes.rows.length > 0) {
          verifiedInstId = candidateId;
        }
      }
    }

    // Fallback to configured active institution if in admin scope and no param passed
    if (!verifiedInstId && (process.env.BUSINESS_ID || process.env.INSTITUTION_ID)) {
      verifiedInstId = Number(process.env.BUSINESS_ID || process.env.INSTITUTION_ID);
    }

    // 1. If verified institutionId available, find type from that institution
    if (verifiedInstId) {
      const instRes = await db.query(
        `SELECT 
           ip.id as institution_id,
           bp.id as business_id,
           ip.institution_type_id, 
           it.name as type_name,
           bp.business_type,
           c.name as category_name,
           c.slug as category_slug
         FROM institution_profiles ip
         LEFT JOIN institution_types it ON it.id = ip.institution_type_id
         LEFT JOIN business_profiles bp ON bp.institution_profile_id = ip.id
         LEFT JOIN categories c ON c.id = bp.category_id
         WHERE ip.id = $1 OR bp.id = $1
         LIMIT 1`,
        [verifiedInstId]
      );

      if (instRes.rows.length > 0) {
        const row = instRes.rows[0];
        if (row.business_id) resolvedBusinessId = Number(row.business_id);
        if (row.institution_id) verifiedInstId = Number(row.institution_id);
        // Check if category or business_type matches a specific institution type
        const matched = matchCategoryToBusinessTypeId(row.category_name || row.business_type, row.category_slug, allTypes);
        if (matched) {
          businessTypeId = matched.id;
          businessTypeName = matched.name;
          // Sync institution profile if needed
          if (row.institution_type_id !== matched.id) {
            db.query(`UPDATE institution_profiles SET institution_type_id = $1, updated_at = NOW() WHERE id = $2`, [matched.id, row.institution_id]).catch(() => {});
          }
        } else if (row.institution_type_id) {
          businessTypeId = row.institution_type_id;
          businessTypeName = row.type_name;
        }
      }
    }

    // 2. If not found, check user's active institution membership
    if (!businessTypeId) {
      const userInstRes = await db.query(
        `SELECT 
           ip.id as institution_id,
           ip.institution_type_id, 
           it.name as type_name,
           bp.business_type,
           c.name as category_name,
           c.slug as category_slug
         FROM institution_memberships im
         JOIN institution_profiles ip ON ip.id = im.institution_id
         LEFT JOIN institution_types it ON it.id = ip.institution_type_id
         LEFT JOIN business_profiles bp ON bp.institution_profile_id = ip.id
         LEFT JOIN categories c ON c.id = bp.category_id
         WHERE im.user_id = $1 AND im.is_active = true
         ORDER BY im.id ASC
         LIMIT 1`,
        [user.id]
      );
      if (userInstRes.rows.length > 0) {
        const row = userInstRes.rows[0];
        const matched = matchCategoryToBusinessTypeId(row.category_name || row.business_type, row.category_slug, allTypes);
        if (matched) {
          businessTypeId = matched.id;
          businessTypeName = matched.name;
          if (row.institution_type_id !== matched.id) {
            db.query(`UPDATE institution_profiles SET institution_type_id = $1, updated_at = NOW() WHERE id = $2`, [matched.id, row.institution_id]).catch(() => {});
          }
        } else if (row.institution_type_id) {
          businessTypeId = row.institution_type_id;
          businessTypeName = row.type_name;
        }
      }
    }

    // 3. If not found, check user's registered business profile
    if (!businessTypeId) {
      const userBpRes = await db.query(
        `SELECT 
           bp.id as business_id,
           bp.institution_profile_id,
           ip.institution_type_id, 
           it.name as type_name,
           bp.business_type,
           c.name as category_name,
           c.slug as category_slug
         FROM business_profiles bp
         LEFT JOIN institution_profiles ip ON ip.id = bp.institution_profile_id
         LEFT JOIN institution_types it ON it.id = ip.institution_type_id
         LEFT JOIN categories c ON c.id = bp.category_id
         WHERE bp.user_id = $1 AND COALESCE(bp.is_deleted, false) = false
         ORDER BY bp.id ASC
         LIMIT 1`,
        [user.id]
      );
      if (userBpRes.rows.length > 0) {
        const row = userBpRes.rows[0];
        if (row.business_id && !resolvedBusinessId) resolvedBusinessId = Number(row.business_id);
        if (row.institution_profile_id && !verifiedInstId) verifiedInstId = Number(row.institution_profile_id);
        const matched = matchCategoryToBusinessTypeId(row.category_name || row.business_type, row.category_slug, allTypes);
        if (matched) {
          businessTypeId = matched.id;
          businessTypeName = matched.name;
          if (row.institution_profile_id && row.institution_type_id !== matched.id) {
            db.query(`UPDATE institution_profiles SET institution_type_id = $1, updated_at = NOW() WHERE id = $2`, [matched.id, row.institution_profile_id]).catch(() => {});
          }
        } else if (row.institution_type_id) {
          businessTypeId = row.institution_type_id;
          businessTypeName = row.type_name;
        }
      }
    }

    // Normalize legacy coaching center (id: 9) or institute (id: 8) to Education & Coaching (id: 27)
    if (businessTypeId === 9 || businessTypeId === 8) {
      const modern = allTypes.find((t) => t.slug === "education-and-coaching");
      if (modern) {
        businessTypeId = modern.id;
        businessTypeName = modern.name;
      }
    }

    const bizScopeId = resolvedBusinessId || verifiedInstId || -1;
    const instScopeId = verifiedInstId || -1;

    // Detect all 12 item verticals actually added by this business/account so added options are never hidden
    const addedListingTypes = new Set<string>();
    const unlockedRoutes = new Set<string>();
    const unlockedModuleKeys = new Set<string>();

    const [
      prodCheck,
      bProdCheck,
      servCheck,
      bServCheck,
      profCheck,
      jobCheck,
      courseCheck,
      bCourseCheck,
      recCheck,
    ] = await Promise.allSettled([
      db.query(
        `SELECT 1 FROM products WHERE (business_profile_id = $1 OR ($2 > 0 AND institution_id = $2) OR created_by = $3) LIMIT 1`,
        [bizScopeId, instScopeId, user.id]
      ),
      db.query(
        `SELECT 1 FROM business_products WHERE (business_profile_id = $1 OR business_id = $1) LIMIT 1`,
        [bizScopeId]
      ),
      db.query(
        `SELECT
           EXISTS (SELECT 1 FROM services WHERE (business_profile_id = $1 OR ($2 > 0 AND institution_id = $2) OR created_by = $3)) AS has_any,
           EXISTS (
             SELECT 1 FROM services s
             LEFT JOIN categories c ON c.id = s.category_id
             WHERE (s.business_profile_id = $1 OR ($2 > 0 AND s.institution_id = $2) OR s.created_by = $3)
               AND (LOWER(COALESCE(c.category_type, '')) = 'finance' OR LOWER(COALESCE(s.category, '')) LIKE '%financ%' OR LOWER(COALESCE(s.title, '')) LIKE '%financ%')
           ) AS has_finance`,
        [bizScopeId, instScopeId, user.id]
      ),
      db.query(`SELECT 1 FROM business_services WHERE business_id = $1 LIMIT 1`, [bizScopeId]),
      db.query(
        `SELECT 1 FROM professional_profiles WHERE COALESCE(is_deleted, false) = false AND (business_profile_id = $1 OR ($2 > 0 AND institution_profile_id = $2) OR user_id = $3) LIMIT 1`,
        [bizScopeId, instScopeId, user.id]
      ),
      db.query(
        `SELECT 1 FROM staff_job_postings WHERE (business_profile_id = $1 OR ($2 > 0 AND institution_id = $2) OR created_by = $3) LIMIT 1`,
        [bizScopeId, instScopeId, user.id]
      ),
      db.query(
        `SELECT 1 FROM institution_courses WHERE (business_profile_id = $1 OR ($2 > 0 AND institution_id = $2)) LIMIT 1`,
        [bizScopeId, instScopeId]
      ),
      db.query(
        `SELECT 1 FROM business_courses WHERE ($1 > 0 AND institution_id = $1) LIMIT 1`,
        [instScopeId]
      ),
      db.query(
        `SELECT DISTINCT LOWER(vertical_code) AS vc FROM business_records WHERE COALESCE(is_deleted, FALSE) = FALSE AND (business_id = $1 OR ($2 > 0 AND institution_id = $2) OR created_by = $3)`,
        [bizScopeId, instScopeId, user.id]
      ),
    ]);

    const unlockType = (typeKey: string, routes: string[], moduleKeys: string[] = []) => {
      addedListingTypes.add(typeKey);
      routes.forEach((rt) => unlockedRoutes.add(rt));
      moduleKeys.forEach((mk) => unlockedModuleKeys.add(mk));
    };

    if (
      (prodCheck.status === "fulfilled" && prodCheck.value.rows.length > 0) ||
      (bProdCheck.status === "fulfilled" && bProdCheck.value.rows.length > 0)
    ) {
      unlockType("products", ["/admin/marketing/products", "/workspace/marketing/products", "/admin/catalog/products"], ["admin_products", "marketing_products"]);
    }
    if (
      (servCheck.status === "fulfilled" && servCheck.value.rows[0]?.has_any) ||
      (bServCheck.status === "fulfilled" && bServCheck.value.rows.length > 0)
    ) {
      unlockType("services", ["/admin/marketing/services", "/workspace/marketing/services", "/admin/catalog/services", "/admin/services", "/workspace/services"], ["admin_services", "marketing_services", "catalog_services"]);
    }
    if (servCheck.status === "fulfilled" && servCheck.value.rows[0]?.has_finance) {
      unlockType("finance", ["/admin/marketing/services", "/admin/finance"], ["admin_services", "finance"]);
    }
    if (profCheck.status === "fulfilled" && profCheck.value.rows.length > 0) {
      unlockType("professional", ["/admin/team", "/admin/profiles"], []);
    }
    if (jobCheck.status === "fulfilled" && jobCheck.value.rows.length > 0) {
      unlockType("job", ["/admin/staff/jobs", "/workspace/staff/jobs"], ["manage_staff.jobs"]);
    }
    if (
      (courseCheck.status === "fulfilled" && courseCheck.value.rows.length > 0) ||
      (bCourseCheck.status === "fulfilled" && bCourseCheck.value.rows.length > 0)
    ) {
      unlockType("course", ["/admin/marketing/courses", "/workspace/marketing/courses"], ["admin_courses", "marketing_courses"]);
    }
    if (recCheck.status === "fulfilled") {
      for (const r of recCheck.value.rows) {
        const vc = String(r.vc || "");
        if (vc === "vehicles" || vc === "vehicle") {
          unlockType("vehicle", ["/admin/marketing/vehicles", "/workspace/marketing/vehicles"], ["admin_vehicles", "marketing_vehicles"]);
        } else if (vc === "properties" || vc === "property") {
          unlockType("property", ["/admin/marketing/properties", "/workspace/marketing/properties"], ["admin_properties", "marketing_properties"]);
        } else if (vc === "events" || vc === "event") {
          unlockType("event", ["/admin/marketing/events", "/workspace/marketing/events"], ["admin_events", "marketing_events"]);
        } else if (vc === "restaurants" || vc === "dishes" || vc === "dish") {
          unlockType("dish", ["/admin/marketing/dishes", "/workspace/marketing/dishes"], ["admin_dishes", "marketing_dishes"]);
        } else if (vc === "hotels" || vc === "rooms" || vc === "room") {
          unlockType("room", ["/admin/marketing/rooms", "/workspace/marketing/rooms"], ["admin_rooms", "marketing_rooms"]);
        } else if (vc === "places" || vc === "place") {
          unlockType("places", ["/admin/marketing/places", "/workspace/marketing/places"], ["admin_places", "marketing_places"]);
        } else if (vc === "finance" || vc === "financial") {
          unlockType("finance", ["/admin/marketing/services", "/admin/finance"], ["admin_services", "finance"]);
        }
      }
    }

    // If still no business type found
    if (!businessTypeId) {
      return NextResponse.json({
        success: true,
        isPlatformAdmin,
        allEnabled: true,
        businessTypeName: "Default",
        enabledKeys: Array.from(unlockedModuleKeys),
        disabledKeys: [],
        disabledRoutes: [],
        addedListingTypes: Array.from(addedListingTypes),
      });
    }

    // Fetch enabled and disabled modules for this business type
    const modRes = await db.query(
      `SELECT 
         sm.id,
         sm.parent_module_id,
         sm.module_key,
         sm.module_name,
         sm.route,
         btm.is_enabled
       FROM system_modules sm
       LEFT JOIN business_type_modules btm 
         ON btm.module_id = sm.id AND btm.business_type_id = $1
       WHERE sm.status = 'active'
       ORDER BY sm.parent_module_id NULLS FIRST, sm.display_order ASC`,
      [businessTypeId]
    );

    // Build parent map and initial status map
    const enabledMap = new Map<number, boolean>();
    const parentMap = new Map<number, number | null>();
    const bName = (businessTypeName || "").toLowerCase();

    for (const r of modRes.rows) {
      parentMap.set(r.id, r.parent_module_id);
      if (r.is_enabled !== null && r.is_enabled !== undefined) {
        enabledMap.set(r.id, r.is_enabled === true);
      } else {
        // Industry-specific default activation based on business type
        if (r.module_key === "admin_vehicles" || r.module_key === "marketing_vehicles") {
          enabledMap.set(r.id, /automotive|transport|vehicle|car|fleet|rental/i.test(bName));
        } else if (r.module_key === "admin_properties" || r.module_key === "marketing_properties") {
          enabledMap.set(r.id, /real estate|property|construction|builder|realtor/i.test(bName));
        } else if (r.module_key === "admin_events" || r.module_key === "marketing_events") {
          enabledMap.set(r.id, /event|hospitality|banquet|wedding|venue/i.test(bName));
        } else if (r.module_key === "admin_dishes" || r.module_key === "marketing_dishes") {
          enabledMap.set(r.id, /food|dining|cafe|restaurant|bakery|catering/i.test(bName));
        } else if (r.module_key === "admin_rooms" || r.module_key === "marketing_rooms") {
          enabledMap.set(r.id, /hotel|resort|hospitality|lodge|stay|hostel|guest house/i.test(bName));
        } else if (r.module_key === "admin_patients" || r.module_key === "sales_patients") {
          enabledMap.set(r.id, /health|clinic|medical|doctor|hospital|dental|pharmacy/i.test(bName));
        } else if (r.module_key === "admin_students" || r.module_key === "sales_students") {
          enabledMap.set(r.id, /coaching|school|college|university|institute|institution|education|academy/i.test(bName));
        } else {
          enabledMap.set(r.id, true);
        }
      }
    }

    const enabledKeys: string[] = [];
    const disabledKeys: string[] = [];
    const disabledRoutes = new Set<string>();

    for (const r of modRes.rows) {
      // Hierarchical rule: If parent is disabled, child is also strictly disabled
      const isParentDisabled = r.parent_module_id ? enabledMap.get(r.parent_module_id) === false : false;
      const isEnabled = enabledMap.get(r.id) !== false && !isParentDisabled;

      if (!isEnabled) {
        disabledKeys.push(r.module_key);
        if (r.route) {
          disabledRoutes.add(r.route);
        }

        // Comprehensive route expansion for standard system modules
        // 0. Services module disabled -> comprehensively disable all services routes
        if (
          r.route === "/admin/marketing/services" ||
          r.route === "/admin/catalog/services" ||
          r.module_key === "admin_services" ||
          r.module_key === "catalog_services"
        ) {
          disabledRoutes.add("/admin/marketing/services");
          disabledRoutes.add("/admin/catalog/services");
          disabledRoutes.add("/admin/services");
          disabledRoutes.add("/workspace/marketing/services");
          disabledRoutes.add("/workspace/catalog/services");
          disabledRoutes.add("/workspace/services");
        }

        // 1. Operations module disabled -> disable all operations workflows
        if (r.route === "/admin/operations" || r.module_key === "operations") {
          disabledRoutes.add("/admin/operations");
          disabledRoutes.add("/admin/operations/tasks");
          disabledRoutes.add("/admin/operations/projects");
          disabledRoutes.add("/admin/operations/work-logs");
          disabledRoutes.add("/admin/operations/project-types");
          disabledRoutes.add("/admin/operations/project-pipelines");
          disabledRoutes.add("/admin/operations/generate-documents");
          disabledRoutes.add("/admin/operations/penalty-rules");
        }

        // 2. Academics module disabled -> disable both academic sessions & content/notes/exams
        if (r.module_key === "academics" || r.module_key === "operations_academics" || r.route === "/admin/institutions/academic-years") {
          disabledRoutes.add("/admin/institutions/academic-years");
          disabledRoutes.add("/admin/content");
          disabledRoutes.add("/admin/content/notes");
          disabledRoutes.add("/admin/content/assignments");
          disabledRoutes.add("/admin/content/exams");
          disabledRoutes.add("/admin/content/practice-exams");
          disabledRoutes.add("/admin/content/public-exams");
        }

        // 3. My Classroom disabled -> disable classroom attendance and sub-tabs
        if (r.module_key === "classroom" || r.module_key === "operations_classroom" || r.route === "/admin/classroom") {
          disabledRoutes.add("/admin/classroom");
          disabledRoutes.add("/admin/classroom/attendance");
          disabledRoutes.add("/admin/classroom/achievements");
          disabledRoutes.add("/admin/classroom/assignments");
          disabledRoutes.add("/admin/classroom/practice-exams");
          disabledRoutes.add("/admin/classroom/exams");
          disabledRoutes.add("/admin/classroom/results");
          disabledRoutes.add("/admin/classroom/my-timetable");
          disabledRoutes.add("/admin/classroom/id-card");
          disabledRoutes.add("/admin/classroom/fees");
        }

        // 4. Manage Students disabled -> disable all student sub-tabs
        if (r.module_key === "students" || r.module_key === "operations_students" || r.route === "/admin/students") {
          disabledRoutes.add("/admin/students");
          disabledRoutes.add("/admin/students/fee-management");
          disabledRoutes.add("/admin/students/attendance");
          disabledRoutes.add("/admin/students/performance");
          disabledRoutes.add("/admin/students/notes");
        }

        // 5. Institutions module disabled
        if (r.module_key === "institutions" || r.route === "/admin/institutions") {
          disabledRoutes.add("/admin/institutions");
          disabledRoutes.add("/admin/institutions/programs");
          disabledRoutes.add("/admin/institutions/placements");
          disabledRoutes.add("/admin/institutions/facilities");
          disabledRoutes.add("/admin/institutions/cutoffs");
          disabledRoutes.add("/admin/institutions/scholarships");
        }

        // 5. Tasks child module disabled
        if (r.module_key === "operations_tasks" || r.route === "/admin/operations/tasks") {
          disabledRoutes.add("/admin/operations/tasks");
        }

        // 6. Projects child module disabled
        if (r.module_key === "operations_projects" || r.route === "/admin/operations/projects") {
          disabledRoutes.add("/admin/operations/projects");
        }
      } else {
        enabledKeys.push(r.module_key);
      }
    }

    // Ensure any vertical where this business has actually added items remains unlocked
    for (const rt of unlockedRoutes) {
      disabledRoutes.delete(rt);
    }
    const finalDisabledKeys = disabledKeys.filter((k) => !unlockedModuleKeys.has(k));
    for (const mk of unlockedModuleKeys) {
      if (!enabledKeys.includes(mk)) enabledKeys.push(mk);
    }

    return NextResponse.json({
      success: true,
      isPlatformAdmin,
      allEnabled: false,
      businessTypeId,
      businessTypeName,
      enabledKeys,
      disabledKeys: finalDisabledKeys,
      disabledRoutes: Array.from(disabledRoutes),
      addedListingTypes: Array.from(addedListingTypes),
    });
  } catch (err: unknown) {
    console.error("[GET /api/admin/business-type-access/my-access] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load access config" },
      { status: 500 }
    );
  }
}
