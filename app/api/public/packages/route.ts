import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const tier = searchParams.get("tier");
    const country = searchParams.get("country")?.trim().toUpperCase();

    let query = `
      SELECT 
        id,
        name,
        package_for,
        tier,
        package_category,
        CAST(COALESCE(price_monthly, price, 0) AS DOUBLE PRECISION) AS price,
        CAST(COALESCE(price_monthly, price, 0) AS DOUBLE PRECISION) AS price_monthly,
        CAST(price_annual AS DOUBLE PRECISION) AS price_annual,
        COALESCE(price_unit, 'INR') AS price_unit,
        COALESCE(currency_symbol, '₹') AS currency_symbol,
        COALESCE(country_code, 'IN') AS country_code,
        billing_cycle,
        database_allowance,
        file_storage_allowance,
        monthly_bandwidth,
        compute_allowance,
        seo_service,
        listing_limit_monthly,
        is_popular,
        is_active,
        target_audience,
        description,
        features_list,
        services_list,
        CAST(overage_price_per_listing AS DOUBLE PRECISION) AS overage_price_per_listing,
        auto_overage_enabled,
        trial_days,
        validity_count,
        validity_unit,
        is_custom_enterprise
      FROM sales_packages
      WHERE COALESCE(is_deleted, FALSE) = FALSE
    `;

    const params: any[] = [];
    const normalizedCategory =
      category && category !== "all" && category !== "business_growth" && category !== "hosting_growth"
        ? category
        : null;

    if (normalizedCategory) {
      params.push(normalizedCategory);
      query += ` AND package_category = $${params.length}`;
    } else if (category !== "all") {
      query += ` AND COALESCE(package_category, 'hosting_growth') <> 'advertisement'`;
    }

    if (tier) {
      params.push(tier);
      query += ` AND tier = $${params.length}`;
    }

    if (country && country !== "ALL") {
      params.push(country);
      query += ` AND (UPPER(country_code) = $${params.length} OR country_code = 'ALL')`;
    }

    query += ` ORDER BY COALESCE(price_monthly, price, 0) ASC, id ASC`;

    let res = await db.query(query, params);

    const fallbackCatSql = normalizedCategory
      ? `AND package_category = $1`
      : category !== "all"
      ? `AND COALESCE(package_category, 'hosting_growth') <> 'advertisement'`
      : ``;
    const fallbackCatParams = normalizedCategory ? [normalizedCategory] : [];

    // If filtered by country and returned 0 rows, fallback to India (or any active packages in category)
    if (res.rows.length === 0 && country && country !== "ALL") {
      const fallbackRes = await db.query(
        `SELECT 
          id, name, package_for, tier, package_category,
          CAST(COALESCE(price_monthly, price, 0) AS DOUBLE PRECISION) AS price,
          CAST(COALESCE(price_monthly, price, 0) AS DOUBLE PRECISION) AS price_monthly,
          CAST(price_annual AS DOUBLE PRECISION) AS price_annual,
          COALESCE(price_unit, 'INR') AS price_unit,
          COALESCE(currency_symbol, '₹') AS currency_symbol,
          COALESCE(country_code, 'IN') AS country_code,
          billing_cycle, database_allowance, file_storage_allowance,
          monthly_bandwidth, compute_allowance, seo_service,
          listing_limit_monthly, is_popular, is_active, target_audience,
          description, features_list, services_list,
          CAST(overage_price_per_listing AS DOUBLE PRECISION) AS overage_price_per_listing,
          auto_overage_enabled, trial_days, validity_count, validity_unit,
          is_custom_enterprise
        FROM sales_packages
        WHERE COALESCE(is_deleted, FALSE) = FALSE
          AND UPPER(COALESCE(country_code, 'IN')) = 'IN'
          ${fallbackCatSql}
        ORDER BY COALESCE(price_monthly, price, 0) ASC, id ASC`,
        fallbackCatParams
      );
      if (fallbackRes.rows.length > 0) {
        res = fallbackRes;
      }
    }

    // Ultimate fallback if still 0
    if (res.rows.length === 0) {
      res = await db.query(
        `SELECT 
          id, name, package_for, tier, package_category,
          CAST(COALESCE(price_monthly, price, 0) AS DOUBLE PRECISION) AS price,
          CAST(COALESCE(price_monthly, price, 0) AS DOUBLE PRECISION) AS price_monthly,
          CAST(price_annual AS DOUBLE PRECISION) AS price_annual,
          COALESCE(price_unit, 'INR') AS price_unit,
          COALESCE(currency_symbol, '₹') AS currency_symbol,
          COALESCE(country_code, 'IN') AS country_code,
          billing_cycle, database_allowance, file_storage_allowance,
          monthly_bandwidth, compute_allowance, seo_service,
          listing_limit_monthly, is_popular, is_active, target_audience,
          description, features_list, services_list,
          CAST(overage_price_per_listing AS DOUBLE PRECISION) AS overage_price_per_listing,
          auto_overage_enabled, trial_days, validity_count, validity_unit,
          is_custom_enterprise
        FROM sales_packages
        WHERE COALESCE(is_deleted, FALSE) = FALSE
          ${fallbackCatSql}
        ORDER BY COALESCE(price_monthly, price, 0) ASC, id ASC`,
        fallbackCatParams
      );
    }

    return NextResponse.json(
      {
        success: true,
        country: country || "IN",
        packages: res.rows,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
          "Pragma": "no-cache",
          "Expires": "0",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching packages:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch packages",
      },
      { status: 500 }
    );
  }
}
