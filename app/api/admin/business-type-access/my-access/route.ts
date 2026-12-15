import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isClientUser, isPlatformAdminUser, isPortalUserWithoutBusiness } from "@/lib/auth/permissions";
import { ensureSystemModulesSynced } from "@/lib/auth/system-modules-catalog";
import {
  canUserManageInstitutionModuleAccess,
  computeLayeredModuleAccessMap,
  maxAccessLevel,
  type AccessLevel,
} from "@/lib/auth/role-module-access";
import {
  matchCategoryToBusinessTypeId,
  resolveCategoryForBusinessType,
} from "@/lib/auth/business-type-matcher";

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
        routeAccessLevels: {},
        moduleAccessLevels: {},
      });
    }

    const allTypesRes = await db.query<{ id: number; name: string; slug: string }>(
      `SELECT id, name, slug FROM institution_types WHERE COALESCE(is_deleted, false) = false ORDER BY id ASC`
    );
    const allTypes = allTypesRes.rows;

    let businessTypeId: number | null = null;
    let businessTypeName: string | null = null;
    let resolvedBusinessId: number | null = null;
    let businessCategoryId: number | null = null;
    let businessSubcategoryId: number | null = null;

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
           bp.category_id,
           bp.subcategory_id,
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
        if (row.category_id && !businessCategoryId) businessCategoryId = Number(row.category_id);
        if (row.subcategory_id && !businessSubcategoryId) businessSubcategoryId = Number(row.subcategory_id);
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
           bp.category_id,
           bp.subcategory_id,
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
        if (row.institution_id && !verifiedInstId) verifiedInstId = Number(row.institution_id);
        if (row.category_id && !businessCategoryId) businessCategoryId = Number(row.category_id);
        if (row.subcategory_id && !businessSubcategoryId) businessSubcategoryId = Number(row.subcategory_id);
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
           bp.category_id,
           bp.subcategory_id,
           c.name as category_name,
           c.slug as category_slug
         FROM business_profiles bp
         LEFT JOIN institution_profiles ip ON ip.id = bp.institution_profile_id
         LEFT JOIN institution_types it ON it.id = ip.institution_type_id
         LEFT JOIN categories c ON c.id = bp.category_id
         WHERE bp.user_id = $1 AND COALESCE(bp.is_active, true) = true
         ORDER BY bp.id ASC
         LIMIT 1`,
        [user.id]
      );
      if (userBpRes.rows.length > 0) {
        const row = userBpRes.rows[0];
        if (row.business_id && !resolvedBusinessId) resolvedBusinessId = Number(row.business_id);
        if (row.institution_profile_id && !verifiedInstId) verifiedInstId = Number(row.institution_profile_id);
        if (row.category_id && !businessCategoryId) businessCategoryId = Number(row.category_id);
        if (row.subcategory_id && !businessSubcategoryId) businessSubcategoryId = Number(row.subcategory_id);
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

    // Fallback when institution_profiles exists without a business_profiles.category_id row
    if (businessTypeId && !businessCategoryId) {
      const rootCatsRes = await db.query<{ id: number; name: string; slug: string }>(
        `SELECT id, name, slug
         FROM categories
         WHERE parent_id IS NULL
           AND category_type = 'business'
           AND COALESCE(is_deleted, false) = false
           AND COALESCE(is_active, true) = true
         ORDER BY name ASC`,
      );
      const matchedTypeObj = allTypes.find((t) => Number(t.id) === Number(businessTypeId));
      const matchedCat = resolveCategoryForBusinessType(
        matchedTypeObj
          ? { id: Number(matchedTypeObj.id), name: matchedTypeObj.name, slug: matchedTypeObj.slug }
          : null,
        rootCatsRes.rows.map((c) => ({ id: Number(c.id), name: c.name, slug: c.slug })),
        allTypes.map((t) => ({ id: Number(t.id), name: t.name, slug: t.slug })),
      );
      if (matchedCat) {
        businessCategoryId = Number(matchedCat.id);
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
      unlockType(
        "products",
        ["/admin/marketing/products", "/workspace/marketing/products", "/admin/catalog/products", "/admin/profiles?tab=products"],
        ["admin_products", "marketing_products", "listings", "listings_products"]
      );
    }
    if (
      (servCheck.status === "fulfilled" && servCheck.value.rows[0]?.has_any) ||
      (bServCheck.status === "fulfilled" && bServCheck.value.rows.length > 0)
    ) {
      unlockType(
        "services",
        ["/admin/marketing/services", "/workspace/marketing/services", "/admin/catalog/services", "/admin/services", "/workspace/services", "/admin/profiles?tab=services"],
        ["admin_services", "marketing_services", "catalog_services", "listings", "listings_services"]
      );
    }
    if (servCheck.status === "fulfilled" && servCheck.value.rows[0]?.has_finance) {
      unlockType(
        "finance",
        ["/admin/marketing/services", "/admin/marketing/services?type=finance", "/admin/finance", "/admin/profiles?tab=finance"],
        ["admin_services", "admin_finance_services", "finance", "listings", "listings_finance"]
      );
    }
    if (profCheck.status === "fulfilled" && profCheck.value.rows.length > 0) {
      unlockType("professional", ["/admin/team", "/admin/profiles", "/admin/profiles?tab=professional"], ["admin_professionals", "listings", "listings_professional"]);
    }
    if (jobCheck.status === "fulfilled" && jobCheck.value.rows.length > 0) {
      unlockType("job", ["/admin/staff/jobs", "/workspace/staff/jobs", "/admin/profiles?tab=job"], ["manage_staff.jobs", "staff_jobs", "admin_jobs", "listings", "listings_job"]);
    }
    if (
      (courseCheck.status === "fulfilled" && courseCheck.value.rows.length > 0) ||
      (bCourseCheck.status === "fulfilled" && bCourseCheck.value.rows.length > 0)
    ) {
      unlockType("course", ["/admin/marketing/courses", "/workspace/marketing/courses", "/admin/profiles?tab=course"], ["admin_courses", "marketing_courses", "listings", "listings_course"]);
    }
    if (recCheck.status === "fulfilled") {
      for (const r of recCheck.value.rows) {
        const vc = String(r.vc || "");
        if (vc === "vehicles" || vc === "vehicle") {
          unlockType("vehicle", ["/admin/marketing/vehicles", "/workspace/marketing/vehicles", "/admin/profiles?tab=vehicle"], ["admin_vehicles", "marketing_vehicles", "listings", "listings_vehicle"]);
        } else if (vc === "properties" || vc === "property") {
          unlockType("property", ["/admin/marketing/properties", "/workspace/marketing/properties", "/admin/profiles?tab=property"], ["admin_properties", "marketing_properties", "listings", "listings_property"]);
        } else if (vc === "events" || vc === "event") {
          unlockType("event", ["/admin/marketing/events", "/workspace/marketing/events", "/admin/profiles?tab=event"], ["admin_events", "marketing_events", "listings", "listings_event"]);
        } else if (vc === "restaurants" || vc === "dishes" || vc === "dish") {
          unlockType("dish", ["/admin/marketing/dishes", "/workspace/marketing/dishes", "/admin/profiles?tab=dish"], ["admin_dishes", "marketing_dishes", "listings", "listings_dish"]);
        } else if (vc === "hotels" || vc === "rooms" || vc === "room") {
          unlockType("room", ["/admin/marketing/rooms", "/workspace/marketing/rooms", "/admin/profiles?tab=room"], ["admin_rooms", "marketing_rooms", "listings", "listings_room"]);
        } else if (vc === "places" || vc === "place") {
          unlockType("places", ["/admin/marketing/places", "/workspace/marketing/places", "/admin/profiles?tab=places"], ["admin_places", "marketing_places", "listings", "listings_places"]);
        } else if (vc === "finance" || vc === "financial") {
          unlockType("finance", ["/admin/marketing/services", "/admin/marketing/services?type=finance", "/admin/finance", "/admin/profiles?tab=finance"], ["admin_services", "admin_finance_services", "finance", "listings", "listings_finance"]);
        }
      }
    }

    const portalWithoutBusiness = isPortalUserWithoutBusiness(user);
    const allowClientWork = isClientUser(user);

    // If still no business type found
    if (!businessTypeId) {
      if (portalWithoutBusiness) {
        return NextResponse.json({
          success: true,
          isPlatformAdmin,
          allEnabled: false,
          requiresBusinessRegistration: true,
          businessTypeName: "Personal Portal",
          enabledKeys: [
            "dashboard",
            "finance",
            "finance_transactions",
            "finance_invoice_builder",
            "finance_recurring_expenses",
            "finance_performance",
            "sales",
            "sales_enquiries",
            "sales_bookings",
            "sales_orders",
            "sales_subscribers",
            "sales_favorites",
            "work_chat",
          ],
          disabledKeys: [],
          disabledRoutes: [],
          routeAccessLevels: {},
          moduleAccessLevels: {},
          addedListingTypes: Array.from(addedListingTypes),
        });
      }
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

    await ensureSystemModulesSynced(db);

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
       WHERE COALESCE(sm.status, 'active') <> 'deleted'
       ORDER BY sm.parent_module_id NULLS FIRST, sm.display_order ASC`,
      [businessTypeId]
    );

    // Resolve user's active role IDs within this business (or global roles) for layered Role/Employee Access
    let activeRoleIds: number[] = [];
    let activeRoleCodes: string[] = [];
    if (verifiedInstId) {
      const memRoleRes = await db.query<{ role_id: number; role_code: string }>(
        `SELECT im.role_id, LOWER(COALESCE(r.code, '')) AS role_code
         FROM institution_memberships im
         JOIN roles r ON r.id = im.role_id AND COALESCE(r.is_deleted, false) = false
         WHERE im.user_id = $1 AND im.institution_id = $2
           AND im.is_active = true AND COALESCE(im.is_deleted, false) = false`,
        [user.id, verifiedInstId]
      );
      activeRoleIds = memRoleRes.rows.map((r) => Number(r.role_id));
      activeRoleCodes = memRoleRes.rows.map((r) => String(r.role_code || ""));

      // When a Platform Admin opens a specific business workspace without a direct membership row,
      // preview using that business's Business Owner (institution_admin) role configuration.
      if (isPlatformAdmin && activeRoleIds.length === 0) {
        const ownerRoleRes = await db.query<{ id: number; code: string }>(
          `SELECT id, LOWER(COALESCE(code, '')) AS code
           FROM roles
           WHERE LOWER(code) IN ('institution_admin', 'business_owner')
             AND COALESCE(is_deleted, false) = false
           ORDER BY (LOWER(code) = 'institution_admin') DESC, id ASC
           LIMIT 1`
        );
        if (ownerRoleRes.rows.length > 0) {
          activeRoleIds = [Number(ownerRoleRes.rows[0].id)];
          activeRoleCodes = [String(ownerRoleRes.rows[0].code)];
        }
      }
    }
    if (activeRoleIds.length === 0) {
      const userRoleRes = await db.query<{ role_id: number; role_code: string }>(
        `SELECT ur.role_id, LOWER(COALESCE(r.code, '')) AS role_code
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id AND COALESCE(r.is_deleted, false) = false
         WHERE ur.user_id = $1`,
        [user.id]
      );
      activeRoleIds = userRoleRes.rows.map((r) => Number(r.role_id));
      activeRoleCodes = userRoleRes.rows.map((r) => String(r.role_code || ""));
    }

    const isOwnerOrBusinessAdmin = verifiedInstId
      ? await canUserManageInstitutionModuleAccess(db, user, verifiedInstId, isPlatformAdmin)
      : isPlatformAdmin;

    const isPortalScopedInActiveInst =
      !isPlatformAdmin &&
      !isOwnerOrBusinessAdmin &&
      activeRoleCodes.length > 0 &&
      activeRoleCodes.every((c) => ["client", "customer", "consumer"].includes(c));
    const effectivePortalNoBusiness = portalWithoutBusiness || isPortalScopedInActiveInst;
    const effectiveAllowClientWork = allowClientWork || activeRoleCodes.includes("client");

    // Build business-type parent map & baseline map (new/unmapped modules & sections default to FALSE / disabled,
    // while active vertical listings unlock their corresponding business-type modules).
    const rawBizEnabledMap = new Map<number, boolean>();
    const bizParentMap = new Map<number, number | null>();
    for (const r of modRes.rows) {
      bizParentMap.set(r.id, r.parent_module_id);
      const rawEnabled = r.is_enabled === true || unlockedModuleKeys.has(r.module_key);
      rawBizEnabledMap.set(r.id, rawEnabled);
    }

    const moduleInputs = modRes.rows.map((r) => {
      const bizParentDisabled =
        r.parent_module_id && !unlockedModuleKeys.has(r.module_key)
          ? rawBizEnabledMap.get(r.parent_module_id) === false
          : false;
      return {
        id: Number(r.id),
        parent_module_id: r.parent_module_id ? Number(r.parent_module_id) : null,
        module_key: String(r.module_key),
        business_type_enabled: rawBizEnabledMap.get(r.id) === true && !bizParentDisabled,
      };
    });

    const layered = await computeLayeredModuleAccessMap(db, {
      moduleRows: moduleInputs,
      roleIds: activeRoleIds,
      institutionId: verifiedInstId,
      categoryId: businessCategoryId,
      subcategoryId: businessSubcategoryId,
      userId: user.id,
      enforceBusinessTypeGate: true,
      preserveOwnerAccessControl: isOwnerOrBusinessAdmin,
    });

    const hasRoleOrEmployeeRestriction =
      layered.hasPlatformRoleConfig ||
      layered.hasCategoryConfig ||
      layered.hasSubcategoryConfig ||
      layered.hasInstRoleConfig ||
      layered.hasUserOverrides;

    const enabledKeys: string[] = [];
    const disabledKeys: string[] = [];
    const disabledRoutes = new Set<string>();
    const routeAccessLevels: Record<string, AccessLevel> = {};
    const moduleAccessLevels: Record<string, AccessLevel> = {};

    for (const r of modRes.rows) {
      const level: AccessLevel = layered.effectiveLevelMap.get(Number(r.id)) ?? "none";
      const isEnabled = level !== "none";
      moduleAccessLevels[r.module_key] = level;
      if (r.route) {
        const prev = routeAccessLevels[r.route];
        routeAccessLevels[r.route] = prev ? maxAccessLevel(prev, level) : level;
      }

      if (!isEnabled) {
        disabledKeys.push(r.module_key);
        if (r.route && (hasRoleOrEmployeeRestriction || !unlockedModuleKeys.has(r.module_key))) {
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
          disabledRoutes.add("/admin/operations/work");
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

        // 5. Tasks / Work child module disabled
        if (r.module_key === "operations_tasks" || r.route === "/admin/operations/tasks" || r.route === "/admin/operations/work") {
          disabledRoutes.add("/admin/operations/tasks");
          disabledRoutes.add("/admin/operations/work");
        }

        // 6. Projects child module disabled
        if (r.module_key === "operations_projects" || r.route === "/admin/operations/projects") {
          disabledRoutes.add("/admin/operations/projects");
        }
        // 7. Listings module disabled -> block /admin/profiles & /workspace/profiles base paths
        if (r.module_key === "listings" || r.route === "/admin/profiles") {
          disabledRoutes.add("/admin/profiles");
          disabledRoutes.add("/workspace/profiles");
        }
      } else {
        enabledKeys.push(r.module_key);
      }
    }

    // If two modules share a route (e.g. Admin -> Jobs vs Manage Staff -> Our Jobs) and at least one is enabled,
    // keep the shared route accessible by URL (sidebar still hides the individually disabled tab via disabledKeys).
    for (const [rt, lvl] of Object.entries(routeAccessLevels)) {
      if (lvl !== "none") {
        disabledRoutes.delete(rt);
      }
    }

    // Ensure any vertical where this business has actually added items remains unlocked
    // unless explicitly restricted by role or per-employee module access rules
    if (!hasRoleOrEmployeeRestriction) {
      for (const rt of unlockedRoutes) {
        disabledRoutes.delete(rt);
      }
    }
    const disabledKeySet = new Set(disabledKeys);
    const finalDisabledKeys = hasRoleOrEmployeeRestriction
      ? disabledKeys
      : disabledKeys.filter((k) => !unlockedModuleKeys.has(k));
    if (!hasRoleOrEmployeeRestriction) {
      for (const mk of unlockedModuleKeys) {
        if (!disabledKeySet.has(mk) && !enabledKeys.includes(mk)) enabledKeys.push(mk);
      }
    }

    if (effectivePortalNoBusiness) {
      const allowedPortalModuleKeys = new Set([
        "dashboard",
        "finance",
        "finance_transactions",
        "finance_invoice_builder",
        "finance_recurring_expenses",
        "finance_performance",
        "sales",
        "sales_enquiries",
        "sales_bookings",
        "sales_orders",
        "sales_subscribers",
        "sales_favorites",
        "work_chat",
        "my_account",
      ]);
      const allowedPortalRoutes = new Set([
        "/admin",
        "/admin/account",
        "/admin/favorites",
        "/admin/enquiries",
        "/admin/sales/enquiries",
        "/admin/bookings",
        "/admin/sales/bookings",
        "/admin/orders",
        "/admin/sales/orders",
        "/admin/sales/subscribers",
        "/admin/finance",
        "/admin/finance/transactions",
        "/admin/finance/invoice",
        "/admin/finance/invoices",
        "/admin/finance/recurring-expenses",
        "/admin/finance/performance",
        "/admin/operations/work-chat",
        "/admin/work-chat",
      ]);
      const clientWorkLevel =
        moduleAccessLevels["operations_tasks"] ??
        routeAccessLevels["/admin/operations/work"] ??
        routeAccessLevels["/admin/operations/tasks"];
      const clientHasWorkAccess = effectiveAllowClientWork && clientWorkLevel !== "none";

      for (const r of modRes.rows) {
        const mk = String(r.module_key || "");
        const rt = r.route ? String(r.route) : "";
        const isAllowedWorkKey = clientHasWorkAccess && (mk === "operations" || mk === "operations_tasks");
        const isAllowedWorkRoute =
          clientHasWorkAccess && (rt === "/admin/operations/work" || rt === "/admin/operations/tasks");

        if (allowedPortalModuleKeys.has(mk) || isAllowedWorkKey) {
          if (!enabledKeys.includes(mk)) enabledKeys.push(mk);
          moduleAccessLevels[mk] = isAllowedWorkKey ? (moduleAccessLevels[mk] ?? "edit") : "edit";
        } else {
          moduleAccessLevels[mk] = "none";
          if (!disabledKeySet.has(mk)) {
            disabledKeySet.add(mk);
            finalDisabledKeys.push(mk);
          }
          if (rt && !allowedPortalRoutes.has(rt) && !isAllowedWorkRoute) {
            disabledRoutes.add(rt);
            routeAccessLevels[rt] = "none";
          }
        }
      }
      for (const rt of allowedPortalRoutes) {
        disabledRoutes.delete(rt);
        routeAccessLevels[rt] = "edit";
      }
      if (clientHasWorkAccess) {
        const effectiveWorkLevel = clientWorkLevel ?? "edit";
        disabledRoutes.delete("/admin/operations/work");
        disabledRoutes.delete("/admin/operations/tasks");
        routeAccessLevels["/admin/operations/work"] = effectiveWorkLevel;
        routeAccessLevels["/admin/operations/tasks"] = effectiveWorkLevel;
      }
    }

    return NextResponse.json({
      success: true,
      isPlatformAdmin,
      allEnabled: false,
      requiresBusinessRegistration: effectivePortalNoBusiness,
      businessTypeId,
      businessTypeName,
      enabledKeys,
      disabledKeys: finalDisabledKeys,
      disabledRoutes: Array.from(disabledRoutes),
      routeAccessLevels,
      moduleAccessLevels,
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
