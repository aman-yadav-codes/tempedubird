import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { ensureFeatureSchema } from "@/lib/db/ensure-feature-schema";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await ensureFeatureSchema();
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isPlatformAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden: Platform Admin access required" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const country = searchParams.get("country"); // IN, US, all
    const rawCatId = searchParams.get("categoryId")?.trim() || "";
    const categoryId = rawCatId && /^\d+$/.test(rawCatId) ? Number(rawCatId) : null;
    const state = searchParams.get("state");
    const city = searchParams.get("city");
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");

    // Business filters
    const bWhere: string[] = ["COALESCE(bp.is_active, TRUE) = TRUE"];
    const bParams: any[] = [];
    if (country && country !== "all") {
      bParams.push(country.toUpperCase());
      bWhere.push(`bp.country_code = $${bParams.length}`);
    }
    if (categoryId) {
      bParams.push(categoryId);
      bWhere.push(`(bp.category_id = $${bParams.length} OR $${bParams.length} = ANY(COALESCE(bp.category_ids, '{}'::int[])))`);
    }
    if (state) {
      bParams.push(state.toLowerCase());
      bWhere.push(`LOWER(bp.state) = $${bParams.length}`);
    }
    if (city) {
      bParams.push(city.toLowerCase());
      bWhere.push(`LOWER(bp.city) = $${bParams.length}`);
    }
    if (fromDate) {
      bParams.push(fromDate);
      bWhere.push(`bp.created_at >= $${bParams.length}`);
    }
    if (toDate) {
      bParams.push(toDate);
      bWhere.push(`bp.created_at <= $${bParams.length}`);
    }

    const pWhere: string[] = ["COALESCE(pp.is_active, TRUE) = TRUE"];
    const pParams: any[] = [];
    if (country && country !== "all") {
      pParams.push(country.toUpperCase());
      pWhere.push(`pp.country_code = $${pParams.length}`);
    }
    if (categoryId) {
      pParams.push(categoryId);
      pWhere.push(`pp.category_id = $${pParams.length}`);
    }

    const bizFilterWhere = bWhere.join(" AND ");
    const proFilterWhere = pWhere.join(" AND ");

    // Helper scope for category-filtered platform_activities (bookings, orders, enquiries)
    const paParams: any[] = [];
    const paWhereParts: string[] = ["1=1"];
    if (country && country !== "all") {
      paParams.push(country.toUpperCase());
      paWhereParts.push(`(bp.country_code = $${paParams.length} OR pp.country_code = $${paParams.length})`);
    }
    if (categoryId) {
      paParams.push(categoryId);
      paWhereParts.push(
        `(bp.category_id = $${paParams.length} OR $${paParams.length} = ANY(COALESCE(bp.category_ids, '{}'::int[])) OR pp.category_id = $${paParams.length})`
      );
    }
    const paScopeWhere = paWhereParts.join(" AND ");

    // Business categories catalog for dynamic selector
    const businessCategoriesRes = await db
      .query<{ id: number; name: string; slug: string; business_count: number }>(
        `SELECT c.id, c.name, c.slug, COUNT(DISTINCT bp.id)::int AS business_count
         FROM categories c
         LEFT JOIN business_profiles bp
           ON (bp.category_id = c.id OR c.id = ANY(COALESCE(bp.category_ids, '{}'::int[])))
          AND COALESCE(bp.is_active, TRUE) = TRUE
         WHERE c.parent_id IS NULL
           AND c.category_type = 'business'
           AND COALESCE(c.is_deleted, FALSE) = FALSE
         GROUP BY c.id, c.name, c.slug
         ORDER BY business_count DESC, c.name ASC`
      )
      .catch(() => ({ rows: [] as Array<{ id: number; name: string; slug: string; business_count: number }> }));

    const selectedCategoryMeta = categoryId
      ? businessCategoriesRes.rows.find((c) => c.id === categoryId) || null
      : null;

    // 1. Aggregated Core Metrics (dynamically filtered by country + categoryId)
    const [
      usersCountRes,
      customersCountRes,
      businessOwnersCountRes,
      professionalsCountRes,
      businessListingsRes,
      profProfilesRes,
      productsCountRes,
      servicesCountRes,
      verifiedListingsRes,
      pendingApprovalsRes,
      reviewsRes,
      enquiriesRes,
      bookingsRes,
      ordersRes,
      subscriptionsRes,
      subscribersRes,
      favoritesRes,
      revenueRes,
    ] = await Promise.all([
      db.query(`SELECT COUNT(*)::int as count FROM users WHERE COALESCE(is_deleted, FALSE) = FALSE`).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(`SELECT COUNT(DISTINCT ur.user_id)::int as count FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.code = 'customer'`).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(`SELECT COUNT(DISTINCT bp.user_id)::int as count FROM business_profiles bp WHERE bp.user_id IS NOT NULL AND ${bizFilterWhere}`, bParams).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(`SELECT COUNT(DISTINCT pp.user_id)::int as count FROM professional_profiles pp WHERE pp.user_id IS NOT NULL AND ${proFilterWhere}`, pParams).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(`SELECT COUNT(*)::int as count FROM business_profiles bp WHERE ${bizFilterWhere}`, bParams).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(`SELECT COUNT(*)::int as count FROM professional_profiles pp WHERE ${proFilterWhere}`, pParams).catch(() => ({ rows: [{ count: 0 }] })),
      categoryId || (country && country !== "all")
        ? db
            .query(
              `SELECT COUNT(*)::int as count
               FROM products p
               LEFT JOIN business_profiles bp ON bp.id = p.business_profile_id
               WHERE COALESCE(p.status, 'active') = 'active' AND ${bizFilterWhere}`,
              bParams
            )
            .catch(() => ({ rows: [{ count: 0 }] }))
        : db.query(`SELECT COUNT(*)::int as count FROM master_products WHERE is_active = TRUE`).catch(() => ({ rows: [{ count: 0 }] })),
      categoryId || (country && country !== "all")
        ? db
            .query(
              `SELECT COUNT(*)::int as count
               FROM services s
               LEFT JOIN business_profiles bp ON bp.id = s.business_profile_id
               WHERE COALESCE(s.status, 'active') = 'active' AND ${bizFilterWhere}`,
              bParams
            )
            .catch(() => ({ rows: [{ count: 0 }] }))
        : db.query(`SELECT COUNT(*)::int as count FROM master_services WHERE is_active = TRUE`).catch(() => ({ rows: [{ count: 0 }] })),
      db
        .query(
          `SELECT (
            (SELECT COUNT(*)::int FROM business_profiles bp WHERE bp.is_verified = TRUE AND ${bizFilterWhere}) +
            (SELECT COUNT(*)::int FROM professional_profiles pp WHERE pp.is_verified = TRUE AND ${proFilterWhere})
          ) as count`,
          bParams.length === pParams.length && categoryId === null && (!country || country === "all") ? [] : undefined
        )
        .catch(async () => {
          const [bv, pv] = await Promise.all([
            db.query(`SELECT COUNT(*)::int AS c FROM business_profiles bp WHERE bp.is_verified = TRUE AND ${bizFilterWhere}`, bParams),
            db.query(`SELECT COUNT(*)::int AS c FROM professional_profiles pp WHERE pp.is_verified = TRUE AND ${proFilterWhere}`, pParams),
          ]);
          return { rows: [{ count: Number(bv.rows[0]?.c || 0) + Number(pv.rows[0]?.c || 0) }] };
        }),
      Promise.all([
        db.query(`SELECT COUNT(*)::int AS c FROM business_profiles bp WHERE bp.verification_status = 'pending' AND ${bizFilterWhere}`, bParams).catch(() => ({ rows: [{ c: 0 }] })),
        db.query(`SELECT COUNT(*)::int AS c FROM professional_profiles pp WHERE pp.verification_status = 'pending' AND ${proFilterWhere}`, pParams).catch(() => ({ rows: [{ c: 0 }] })),
      ]).then(([b, p]) => ({ rows: [{ count: Number(b.rows[0]?.c || 0) + Number(p.rows[0]?.c || 0) }] })),
      db.query(
        `SELECT COUNT(*)::int as count
         FROM platform_reviews pr
         LEFT JOIN business_profiles bp ON bp.id = pr.business_id
         LEFT JOIN professional_profiles pp ON pp.id = pr.professional_id
         WHERE ${paScopeWhere}`,
        paParams
      ).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(
        `SELECT COUNT(*)::int as count
         FROM platform_activities pa
         LEFT JOIN business_profiles bp ON bp.id = pa.business_id
         LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
         WHERE pa.record_type = 'enquiry' AND ${paScopeWhere}`,
        paParams
      ).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(
        `SELECT COUNT(*)::int as count
         FROM platform_activities pa
         LEFT JOIN business_profiles bp ON bp.id = pa.business_id
         LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
         WHERE pa.record_type = 'booking' AND ${paScopeWhere}`,
        paParams
      ).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(
        `SELECT COUNT(*)::int as count
         FROM platform_activities pa
         LEFT JOIN business_profiles bp ON bp.id = pa.business_id
         LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
         WHERE pa.record_type = 'order' AND ${paScopeWhere}`,
        paParams
      ).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(`SELECT COUNT(*)::int as count FROM subscriptions WHERE status = 'active'`).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(`SELECT COUNT(*)::int as count FROM newsletter_subscribers`).catch(() => ({ rows: [{ count: 0 }] })),
      db.query(`SELECT COUNT(*)::int as count FROM user_favorites`).catch(() => ({ rows: [{ count: 0 }] })),
      categoryId
        ? db
            .query(
              `SELECT COALESCE(SUM(pa.amount), 0)::numeric AS count
               FROM platform_activities pa
               LEFT JOIN business_profiles bp ON bp.id = pa.business_id
               LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
               WHERE pa.record_type IN ('order', 'booking')
                 AND COALESCE(pa.status, '') <> 'cancelled'
                 AND ${paScopeWhere}`,
              paParams
            )
            .catch(() => ({ rows: [{ count: 0 }] }))
        : db
            .query(
              `SELECT COALESCE(SUM(amount), 0)::numeric as count
               FROM finance_income_entries
               WHERE COALESCE(transaction_status, '') != 'cancelled'`
            )
            .catch(() => ({ rows: [{ count: 0 }] })),
    ]);

    // 2. Country-wise Breakdown (India vs USA, respecting categoryId filter)
    const catCondInSql = categoryId
      ? ` AND (bp.category_id = $1 OR $1 = ANY(COALESCE(bp.category_ids, '{}'::int[])))`
      : "";
    const catParamArr = categoryId ? [categoryId] : [];
    const [inStats, usStats] = await Promise.all([
      db
        .query(
          `SELECT
            (SELECT COUNT(*)::int FROM business_profiles bp WHERE bp.country_code = 'IN' ${catCondInSql}) as businesses,
            (SELECT COUNT(*)::int FROM professional_profiles pp WHERE pp.country_code = 'IN' ${categoryId ? "AND pp.category_id = $1" : ""}) as professionals,
            (SELECT COUNT(*)::int FROM products p LEFT JOIN business_profiles bp ON bp.id = p.business_profile_id WHERE COALESCE(p.status,'active')='active' AND COALESCE(bp.country_code,'IN') = 'IN' ${catCondInSql}) as products,
            (SELECT COUNT(*)::int FROM services s LEFT JOIN business_profiles bp ON bp.id = s.business_profile_id WHERE COALESCE(s.status,'active')='active' AND COALESCE(bp.country_code,'IN') = 'IN' ${catCondInSql}) as services`,
          catParamArr
        )
        .catch(() => ({ rows: [{ businesses: 0, professionals: 0, products: 0, services: 0 }] })),
      db
        .query(
          `SELECT
            (SELECT COUNT(*)::int FROM business_profiles bp WHERE bp.country_code = 'US' ${catCondInSql}) as businesses,
            (SELECT COUNT(*)::int FROM professional_profiles pp WHERE pp.country_code = 'US' ${categoryId ? "AND pp.category_id = $1" : ""}) as professionals,
            (SELECT COUNT(*)::int FROM products p LEFT JOIN business_profiles bp ON bp.id = p.business_profile_id WHERE COALESCE(p.status,'active')='active' AND bp.country_code = 'US' ${catCondInSql}) as products,
            (SELECT COUNT(*)::int FROM services s LEFT JOIN business_profiles bp ON bp.id = s.business_profile_id WHERE COALESCE(s.status,'active')='active' AND bp.country_code = 'US' ${catCondInSql}) as services`,
          catParamArr
        )
        .catch(() => ({ rows: [{ businesses: 0, professionals: 0, products: 0, services: 0 }] })),
    ]);

    // 3. Dynamic Trailing 6 Months Time Series
    const monthBucketsRes = await db.query<{ month_key: string; period: string }>(
      `SELECT
         TO_CHAR(m, 'YYYY-MM') AS month_key,
         TO_CHAR(m, 'Mon YYYY') AS period
       FROM generate_series(
         DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months',
         DATE_TRUNC('month', CURRENT_DATE),
         INTERVAL '1 month'
       ) AS m
       ORDER BY m ASC`
    );

    const [regTrendRes, bizTrendRes, proTrendRes, enquiryTrendRes, bookingTrendRes, orderTrendRes, revenueTrendRes] =
      await Promise.all([
        db
          .query(
            `SELECT TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month_key, COUNT(*)::int AS count
             FROM users
             WHERE created_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months'
             GROUP BY 1`
          )
          .catch(() => ({ rows: [] })),
        db
          .query(
            `SELECT TO_CHAR(DATE_TRUNC('month', bp.created_at), 'YYYY-MM') AS month_key, COUNT(*)::int AS count
             FROM business_profiles bp
             WHERE bp.created_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months' AND ${bizFilterWhere}
             GROUP BY 1`,
            bParams
          )
          .catch(() => ({ rows: [] })),
        db
          .query(
            `SELECT TO_CHAR(DATE_TRUNC('month', pp.created_at), 'YYYY-MM') AS month_key, COUNT(*)::int AS count
             FROM professional_profiles pp
             WHERE pp.created_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months' AND ${proFilterWhere}
             GROUP BY 1`,
            pParams
          )
          .catch(() => ({ rows: [] })),
        db
          .query(
            `SELECT TO_CHAR(DATE_TRUNC('month', pa.created_at), 'YYYY-MM') AS month_key, COUNT(*)::int AS count
             FROM platform_activities pa
             LEFT JOIN business_profiles bp ON bp.id = pa.business_id
             LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
             WHERE pa.record_type = 'enquiry'
               AND pa.created_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months'
               AND ${paScopeWhere}
             GROUP BY 1`,
            paParams
          )
          .catch(() => ({ rows: [] })),
        db
          .query(
            `SELECT TO_CHAR(DATE_TRUNC('month', pa.created_at), 'YYYY-MM') AS month_key, COUNT(*)::int AS count
             FROM platform_activities pa
             LEFT JOIN business_profiles bp ON bp.id = pa.business_id
             LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
             WHERE pa.record_type = 'booking'
               AND pa.created_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months'
               AND ${paScopeWhere}
             GROUP BY 1`,
            paParams
          )
          .catch(() => ({ rows: [] })),
        db
          .query(
            `SELECT TO_CHAR(DATE_TRUNC('month', pa.created_at), 'YYYY-MM') AS month_key, COUNT(*)::int AS count
             FROM platform_activities pa
             LEFT JOIN business_profiles bp ON bp.id = pa.business_id
             LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
             WHERE pa.record_type = 'order'
               AND pa.created_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months'
               AND ${paScopeWhere}
             GROUP BY 1`,
            paParams
          )
          .catch(() => ({ rows: [] })),
        categoryId
          ? db
              .query(
                `SELECT TO_CHAR(DATE_TRUNC('month', pa.created_at), 'YYYY-MM') AS month_key, COALESCE(SUM(pa.amount), 0)::numeric AS count
                 FROM platform_activities pa
                 LEFT JOIN business_profiles bp ON bp.id = pa.business_id
                 LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
                 WHERE pa.record_type IN ('order', 'booking')
                   AND COALESCE(pa.status, '') <> 'cancelled'
                   AND pa.created_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months'
                   AND ${paScopeWhere}
                 GROUP BY 1`,
                paParams
              )
              .catch(() => ({ rows: [] }))
          : db
              .query(
                `SELECT TO_CHAR(DATE_TRUNC('month', income_date), 'YYYY-MM') AS month_key, COALESCE(SUM(amount), 0)::numeric AS count
                 FROM finance_income_entries
                 WHERE income_date >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months'
                   AND COALESCE(transaction_status, '') != 'cancelled'
                 GROUP BY 1`
              )
              .catch(() => ({ rows: [] })),
      ]);

    const toCountMap = (rows: Array<{ month_key: string; count: number | string }>) => {
      const m = new Map<string, number>();
      for (const r of rows) m.set(r.month_key, Number(r.count || 0));
      return m;
    };
    const regMap = toCountMap(regTrendRes.rows);
    const bizMap = toCountMap(bizTrendRes.rows);
    const proMap = toCountMap(proTrendRes.rows);
    const enqMap = toCountMap(enquiryTrendRes.rows);
    const bkMap = toCountMap(bookingTrendRes.rows);
    const ordMap = toCountMap(orderTrendRes.rows);
    const revMap = toCountMap(revenueTrendRes.rows);

    const chartData = monthBucketsRes.rows.map((bucket) => ({
      month: bucket.period,
      registrations: regMap.get(bucket.month_key) || 0,
      businesses: bizMap.get(bucket.month_key) || 0,
      professionals: proMap.get(bucket.month_key) || 0,
      enquiries: enqMap.get(bucket.month_key) || 0,
      bookings: bkMap.get(bucket.month_key) || 0,
      orders: ordMap.get(bucket.month_key) || 0,
      revenue: revMap.get(bucket.month_key) || 0,
    }));

    // 4. Category Breakdown & Vertical Breakdown (Real DB Distribution)
    const [categoryBreakdownRes, businessRecordsVertRes, coursesVertRes, jobsVertRes, activeProdsRes, activeSvcsRes] =
      await Promise.all([
        db
          .query<{
            id: number;
            name: string;
            slug: string;
            businesses: number;
            products: number;
            services: number;
            bookings: number;
            orders: number;
            enquiries: number;
          }>(
            `SELECT
               c.id,
               c.name,
               c.slug,
               COUNT(DISTINCT bp.id)::int AS businesses,
               (
                 SELECT COUNT(*)::int
                 FROM products p
                 JOIN business_profiles bp2 ON bp2.id = p.business_profile_id
                 WHERE COALESCE(p.status, 'active') = 'active'
                   AND (bp2.category_id = c.id OR c.id = ANY(COALESCE(bp2.category_ids, '{}'::int[])))
               ) AS products,
               (
                 SELECT COUNT(*)::int
                 FROM services s
                 JOIN business_profiles bp2 ON bp2.id = s.business_profile_id
                 WHERE COALESCE(s.status, 'active') = 'active'
                   AND (bp2.category_id = c.id OR c.id = ANY(COALESCE(bp2.category_ids, '{}'::int[])))
               ) AS services,
               (
                 SELECT COUNT(*)::int
                 FROM platform_activities pa
                 JOIN business_profiles bp2 ON bp2.id = pa.business_id
                 WHERE pa.record_type = 'booking'
                   AND (bp2.category_id = c.id OR c.id = ANY(COALESCE(bp2.category_ids, '{}'::int[])))
               ) AS bookings,
               (
                 SELECT COUNT(*)::int
                 FROM platform_activities pa
                 JOIN business_profiles bp2 ON bp2.id = pa.business_id
                 WHERE pa.record_type = 'order'
                   AND (bp2.category_id = c.id OR c.id = ANY(COALESCE(bp2.category_ids, '{}'::int[])))
               ) AS orders,
               (
                 SELECT COUNT(*)::int
                 FROM platform_activities pa
                 JOIN business_profiles bp2 ON bp2.id = pa.business_id
                 WHERE pa.record_type = 'enquiry'
                   AND (bp2.category_id = c.id OR c.id = ANY(COALESCE(bp2.category_ids, '{}'::int[])))
               ) AS enquiries
             FROM categories c
             LEFT JOIN business_profiles bp
               ON (bp.category_id = c.id OR c.id = ANY(COALESCE(bp.category_ids, '{}'::int[])))
              AND COALESCE(bp.is_active, TRUE) = TRUE
              ${country && country !== "all" ? `AND bp.country_code = $1` : ""}
             WHERE c.parent_id IS NULL
               AND c.category_type = 'business'
               AND COALESCE(c.is_deleted, FALSE) = FALSE
             GROUP BY c.id, c.name, c.slug
             ORDER BY businesses DESC, products DESC, c.name ASC
             LIMIT 12`,
            country && country !== "all" ? [country.toUpperCase()] : []
          )
          .catch(() => ({ rows: [] })),
        db
          .query<{ vertical_code: string; count: number }>(
            `SELECT LOWER(COALESCE(br.vertical_code, 'other')) AS vertical_code, COUNT(*)::int AS count
             FROM business_records br
             LEFT JOIN business_profiles bp ON bp.id = br.business_id
             WHERE COALESCE(br.is_deleted, FALSE) = FALSE AND ${bizFilterWhere}
             GROUP BY 1
             ORDER BY count DESC`,
            bParams
          )
          .catch(() => ({ rows: [] })),
        db
          .query<{ count: number }>(
            `SELECT COUNT(*)::int AS count
             FROM institution_courses ic
             LEFT JOIN business_profiles bp ON bp.id = ic.business_profile_id
             WHERE COALESCE(ic.is_active, TRUE) = TRUE ${categoryId ? `AND (${bizFilterWhere})` : ""}`,
            categoryId ? bParams : []
          )
          .catch(() => ({ rows: [{ count: 0 }] })),
        db
          .query<{ count: number }>(
            `SELECT COUNT(*)::int AS count
             FROM staff_job_postings j
             LEFT JOIN business_profiles bp ON bp.id = j.business_profile_id
             WHERE LOWER(COALESCE(j.status, 'active')) = 'active' ${categoryId ? `AND (${bizFilterWhere})` : ""}`,
            categoryId ? bParams : []
          )
          .catch(() => ({ rows: [{ count: 0 }] })),
        db
          .query<{ count: number }>(
            `SELECT COUNT(*)::int AS count
             FROM products p
             LEFT JOIN business_profiles bp ON bp.id = p.business_profile_id
             WHERE COALESCE(p.status, 'active') = 'active' AND ${bizFilterWhere}`,
            bParams
          )
          .catch(() => ({ rows: [{ count: 0 }] })),
        db
          .query(
            `SELECT COUNT(*)::int AS count
             FROM services s
             LEFT JOIN business_profiles bp ON bp.id = s.business_profile_id
             WHERE COALESCE(s.status, 'active') = 'active' AND ${bizFilterWhere}`,
            bParams
          )
          .catch(() => ({ rows: [{ count: 0 }] })),
      ]);

    const verticalCountsMap = new Map<string, number>();
    verticalCountsMap.set("products", Number(activeProdsRes.rows[0]?.count || 0));
    verticalCountsMap.set("services", Number(activeSvcsRes.rows[0]?.count || 0));
    verticalCountsMap.set("courses", Number(coursesVertRes.rows[0]?.count || 0));
    verticalCountsMap.set("jobs", Number(jobsVertRes.rows[0]?.count || 0));
    for (const r of businessRecordsVertRes.rows) {
      const code = String(r.vertical_code || "").toLowerCase();
      const normalized =
        code === "hotels" || code === "room"
          ? "rooms"
          : code === "property"
            ? "properties"
            : code === "vehicle"
              ? "vehicles"
              : code === "event"
                ? "events"
                : code === "restaurants" || code === "dish"
                  ? "dishes"
                  : code === "places-to-visit" || code === "place"
                    ? "places"
                    : code;
      verticalCountsMap.set(normalized, (verticalCountsMap.get(normalized) || 0) + Number(r.count || 0));
    }

    const verticalLabels: Record<string, string> = {
      products: "Products",
      services: "Services",
      rooms: "Rooms & Stays",
      properties: "Properties",
      vehicles: "Vehicles",
      events: "Events",
      dishes: "Dishes & Menu",
      places: "Places to Visit",
      courses: "Courses",
      jobs: "Job Openings",
      financial: "Finance",
    };

    const verticalBreakdown = Array.from(verticalCountsMap.entries())
      .map(([code, count]) => ({
        code,
        label: verticalLabels[code] || code,
        count,
      }))
      .sort((a, b) => b.count - a.count);

    // 5. Recent Activity Feed (dynamically filtered by country & categoryId)
    const [
      recentUsers,
      recentBusinesses,
      recentProfessionals,
      recentApprovals,
      recentEnquiries,
      recentBookings,
      recentOrders,
      recentReports,
    ] = await Promise.all([
      db.query(`SELECT id, full_name, email, phone, is_active, created_at FROM users WHERE COALESCE(is_deleted, FALSE) = FALSE ORDER BY created_at DESC LIMIT 8`).catch(() => ({ rows: [] })),
      db.query(
        `SELECT bp.id, bp.name, bp.slug, bp.city, bp.country_code, bp.is_verified, bp.created_at, c.name AS category_name
         FROM business_profiles bp
         LEFT JOIN categories c ON c.id = bp.category_id
         WHERE ${bizFilterWhere}
         ORDER BY bp.created_at DESC LIMIT 8`,
        bParams
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT pp.id, pp.name, pp.profession_type, pp.city, pp.country_code, pp.is_verified, pp.created_at
         FROM professional_profiles pp
         WHERE ${proFilterWhere}
         ORDER BY pp.created_at DESC LIMIT 8`,
        pParams
      ).catch(() => ({ rows: [] })),
      Promise.all([
        db.query(`SELECT bp.id, bp.name, 'business' as type, bp.verification_status, bp.created_at FROM business_profiles bp WHERE bp.verification_status = 'pending' AND ${bizFilterWhere} ORDER BY bp.created_at DESC LIMIT 5`, bParams).catch(() => ({ rows: [] })),
        db.query(`SELECT pp.id, pp.name, 'professional' as type, pp.verification_status, pp.created_at FROM professional_profiles pp WHERE pp.verification_status = 'pending' AND ${proFilterWhere} ORDER BY pp.created_at DESC LIMIT 5`, pParams).catch(() => ({ rows: [] })),
      ]).then(([b, p]) => ({ rows: [...b.rows, ...p.rows].slice(0, 8) })),
      db.query(
        `SELECT pa.id, pa.customer_name, pa.customer_email, pa.customer_phone, pa.message, pa.status, pa.created_at, bp.name AS business_name
         FROM platform_activities pa
         LEFT JOIN business_profiles bp ON bp.id = pa.business_id
         LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
         WHERE pa.record_type = 'enquiry' AND ${paScopeWhere}
         ORDER BY pa.created_at DESC LIMIT 8`,
        paParams
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT pa.id, pa.reference_code AS booking_number, pa.customer_name, pa.title AS service_name, pa.scheduled_date::text AS booking_date, pa.scheduled_time AS booking_time, pa.status, pa.amount, pa.created_at, bp.name AS business_name
         FROM platform_activities pa
         LEFT JOIN business_profiles bp ON bp.id = pa.business_id
         LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
         WHERE pa.record_type = 'booking' AND ${paScopeWhere}
         ORDER BY pa.id DESC LIMIT 8`,
        paParams
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT pa.id, pa.reference_code AS order_number, pa.customer_name, pa.title AS order_title, pa.amount, pa.fulfillment_status, pa.payment_status, pa.created_at, bp.name AS business_name
         FROM platform_activities pa
         LEFT JOIN business_profiles bp ON bp.id = pa.business_id
         LEFT JOIN professional_profiles pp ON pp.id = pa.professional_id
         WHERE pa.record_type = 'order' AND ${paScopeWhere}
         ORDER BY pa.id DESC LIMIT 8`,
        paParams
      ).catch(() => ({ rows: [] })),
      db.query(`SELECT id, reporter_name, target_type, report_reason, status, created_at FROM listing_reports ORDER BY created_at DESC LIMIT 8`).catch(() => ({ rows: [] })),
    ]);

    return NextResponse.json({
      success: true,
      filters: {
        country: country || "all",
        categoryId,
        selectedCategoryName: selectedCategoryMeta?.name || null,
      },
      businessCategories: businessCategoriesRes.rows,
      categoryBreakdown: categoryBreakdownRes.rows,
      verticalBreakdown,
      statistics: {
        totalUsers: usersCountRes.rows[0]?.count || 0,
        totalCustomers: customersCountRes.rows[0]?.count || 0,
        totalBusinessOwners: businessOwnersCountRes.rows[0]?.count || 0,
        totalProfessionals: professionalsCountRes.rows[0]?.count || 0,
        totalBusinessListings: businessListingsRes.rows[0]?.count || 0,
        totalProfessionalProfiles: profProfilesRes.rows[0]?.count || 0,
        totalMasterProducts: productsCountRes.rows[0]?.count || 0,
        totalMasterServices: servicesCountRes.rows[0]?.count || 0,
        totalVerifiedListings: verifiedListingsRes.rows[0]?.count || 0,
        pendingApprovals: pendingApprovalsRes.rows[0]?.count || 0,
        totalReviews: reviewsRes.rows[0]?.count || 0,
        totalEnquiries: enquiriesRes.rows[0]?.count || 0,
        totalBookings: bookingsRes.rows[0]?.count || 0,
        totalOrders: ordersRes.rows[0]?.count || 0,
        totalSubscribers: subscribersRes.rows[0]?.count || 0,
        totalFavorites: favoritesRes.rows[0]?.count || 0,
        activeSubscriptions: subscriptionsRes.rows[0]?.count || 0,
        totalRevenue: Number(revenueRes.rows[0]?.count || 0),
      },
      countryAnalytics: {
        india: inStats.rows[0] || { businesses: 0, professionals: 0, products: 0, services: 0 },
        usa: usStats.rows[0] || { businesses: 0, professionals: 0, products: 0, services: 0 },
      },
      charts: chartData,
      recentActivity: {
        users: recentUsers.rows,
        businesses: recentBusinesses.rows,
        professionals: recentProfessionals.rows,
        verificationRequests: recentApprovals.rows,
        enquiries: recentEnquiries.rows,
        bookings: recentBookings.rows,
        orders: recentOrders.rows,
        reports: recentReports.rows,
      },
    });
  } catch (err: unknown) {
    console.error("[GET /api/admin/analytics/dashboard] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load dashboard analytics" },
      { status: 500 }
    );
  }
}
