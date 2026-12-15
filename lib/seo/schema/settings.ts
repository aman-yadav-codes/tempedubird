import { db } from "@/lib/db/db";
import type {
  SchemaAuditUrlReport,
  SeoSchemaPageType,
  SeoSchemaSettings,
} from "./types";
import {
  ALL_SCHEMA_PAGE_TYPES,
  buildArticleSchema,
  buildCourseSchema,
  buildDishMenuItemSchema,
  buildEventSchema,
  buildHotelAndRoomSchema,
  buildJobPostingSchema,
  buildLocalBusinessSchema,
  buildProductSchema,
  buildPropertyOrAccommodationSchema,
  buildServiceSchema,
  buildVehicleSchema,
  validateJsonLdPayload,
} from "./index";
import { DEFAULT_PRODUCTION_SITE_URL } from "./site-config";
import {
  buildBusinessSeoUrl,
  buildCourseSeoUrl,
  buildJobSeoUrl,
  buildProductSeoUrl,
  buildPropertySeoUrl,
  buildServiceSeoUrl,
  slugify,
} from "@/lib/utils/seo-slug";

const DEFAULT_ENABLED_PAGE_TYPES: Record<SeoSchemaPageType, boolean> =
  ALL_SCHEMA_PAGE_TYPES.reduce(
    (acc, item) => {
      acc[item.key] = true;
      return acc;
    },
    {} as Record<SeoSchemaPageType, boolean>
  );

export const EMPTY_SCHEMA_SETTINGS: SeoSchemaSettings = {
  scope_key: "platform",
  enabled_page_types: { ...DEFAULT_ENABLED_PAGE_TYPES },
  category_schema_overrides: {},
  url_overrides: {},
  enforce_google_review_policy: true,
  default_currency: "INR",
  default_country: "IN",
  last_validated_at: null,
  validation_summary: null,
};

let schemaSettingsTableReady = false;
let cachedSettings: { value: SeoSchemaSettings; expiresAt: number } | null = null;

export async function ensureSeoSchemaSettingsTable(): Promise<void> {
  if (schemaSettingsTableReady) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS seo_schema_settings (
      scope_key VARCHAR(64) PRIMARY KEY,
      enabled_page_types JSONB NOT NULL DEFAULT '{}'::jsonb,
      category_schema_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
      url_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
      enforce_google_review_policy BOOLEAN NOT NULL DEFAULT TRUE,
      default_currency VARCHAR(10) NOT NULL DEFAULT 'INR',
      default_country VARCHAR(10) NOT NULL DEFAULT 'IN',
      last_validated_at TIMESTAMPTZ,
      validation_summary JSONB,
      updated_by INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  schemaSettingsTableReady = true;
}

function mapSchemaSettingsRow(row?: Record<string, any> | null): SeoSchemaSettings {
  if (!row) return { ...EMPTY_SCHEMA_SETTINGS };
  return {
    scope_key: String(row.scope_key || "platform"),
    enabled_page_types: {
      ...DEFAULT_ENABLED_PAGE_TYPES,
      ...(row.enabled_page_types && typeof row.enabled_page_types === "object"
        ? row.enabled_page_types
        : {}),
    },
    category_schema_overrides:
      row.category_schema_overrides && typeof row.category_schema_overrides === "object"
        ? row.category_schema_overrides
        : {},
    url_overrides:
      row.url_overrides && typeof row.url_overrides === "object"
        ? row.url_overrides
        : {},
    enforce_google_review_policy:
      row.enforce_google_review_policy !== undefined
        ? Boolean(row.enforce_google_review_policy)
        : true,
    default_currency: String(row.default_currency || "INR").toUpperCase(),
    default_country: String(row.default_country || "IN").toUpperCase(),
    last_validated_at: row.last_validated_at ? String(row.last_validated_at) : null,
    validation_summary: row.validation_summary || null,
    updated_at: row.updated_at ? String(row.updated_at) : null,
  };
}

export async function getSeoSchemaSettings(forceFresh = false): Promise<SeoSchemaSettings> {
  if (!forceFresh && cachedSettings && Date.now() < cachedSettings.expiresAt) {
    return cachedSettings.value;
  }
  try {
    await ensureSeoSchemaSettingsTable();
    const res = await db.query(
      `SELECT * FROM seo_schema_settings WHERE scope_key = 'platform' LIMIT 1`
    );
    const mapped = mapSchemaSettingsRow(res.rows[0]);
    cachedSettings = { value: mapped, expiresAt: Date.now() + 60_000 };
    return mapped;
  } catch {
    return { ...EMPTY_SCHEMA_SETTINGS };
  }
}

export async function upsertSeoSchemaSettings(
  input: Partial<SeoSchemaSettings>,
  updatedBy?: number | null
): Promise<SeoSchemaSettings> {
  await ensureSeoSchemaSettingsTable();
  const current = await getSeoSchemaSettings(true);

  const next: SeoSchemaSettings = {
    scope_key: "platform",
    enabled_page_types: {
      ...current.enabled_page_types,
      ...(input.enabled_page_types || {}),
    },
    category_schema_overrides:
      input.category_schema_overrides !== undefined
        ? input.category_schema_overrides
        : current.category_schema_overrides,
    url_overrides:
      input.url_overrides !== undefined
        ? input.url_overrides
        : current.url_overrides,
    enforce_google_review_policy:
      input.enforce_google_review_policy !== undefined
        ? Boolean(input.enforce_google_review_policy)
        : current.enforce_google_review_policy,
    default_currency: (input.default_currency || current.default_currency || "INR").toUpperCase(),
    default_country: (input.default_country || current.default_country || "IN").toUpperCase(),
    last_validated_at:
      input.last_validated_at !== undefined
        ? input.last_validated_at
        : current.last_validated_at,
    validation_summary:
      input.validation_summary !== undefined
        ? input.validation_summary
        : current.validation_summary,
  };

  await db.query(
    `INSERT INTO seo_schema_settings (
       scope_key, enabled_page_types, category_schema_overrides, url_overrides,
       enforce_google_review_policy, default_currency, default_country,
       last_validated_at, validation_summary, updated_by, updated_at
     ) VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5, $6, $7, $8, $9::jsonb, $10, NOW())
     ON CONFLICT (scope_key) DO UPDATE SET
       enabled_page_types = EXCLUDED.enabled_page_types,
       category_schema_overrides = EXCLUDED.category_schema_overrides,
       url_overrides = EXCLUDED.url_overrides,
       enforce_google_review_policy = EXCLUDED.enforce_google_review_policy,
       default_currency = EXCLUDED.default_currency,
       default_country = EXCLUDED.default_country,
       last_validated_at = EXCLUDED.last_validated_at,
       validation_summary = EXCLUDED.validation_summary,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()`,
    [
      next.scope_key,
      JSON.stringify(next.enabled_page_types),
      JSON.stringify(next.category_schema_overrides),
      JSON.stringify(next.url_overrides),
      next.enforce_google_review_policy,
      next.default_currency,
      next.default_country,
      next.last_validated_at,
      next.validation_summary ? JSON.stringify(next.validation_summary) : null,
      updatedBy ?? null,
    ]
  );

  cachedSettings = null;
  return await getSeoSchemaSettings(true);
}

/**
 * Runs a live Schema.org audit across representative PostgreSQL entities from all verticals
 * and persists the validation summary for Platform Admin monitoring.
 */
export async function runSchemaSiteAudit(
  origin: string = DEFAULT_PRODUCTION_SITE_URL,
  updatedBy?: number | null
): Promise<NonNullable<SeoSchemaSettings["validation_summary"]>> {
  const settings = await getSeoSchemaSettings(true);
  const nowIso = new Date().toISOString();
  const reports: SchemaAuditUrlReport[] = [];

  const pushReport = (
    id: string,
    pageType: SeoSchemaPageType,
    entityName: string,
    pathUrl: string,
    node: Record<string, any> | null
  ) => {
    const cleanPath = pathUrl.startsWith("/") ? pathUrl : `/${pathUrl}`;
    const enabled = settings.enabled_page_types[pageType] !== false;
    const urlOverride = settings.url_overrides[cleanPath];
    if (!enabled || urlOverride?.disabled) {
      reports.push({
        id,
        pageType,
        entityName,
        url: cleanPath,
        schemaTypes: [],
        status: "disabled",
        missingRequired: [],
        warnings: ["Structured data is disabled by admin policy for this route/type."],
        lastValidatedAt: nowIso,
      });
      return;
    }
    if (!node) {
      reports.push({
        id,
        pageType,
        entityName,
        url: cleanPath,
        schemaTypes: [],
        status: "error",
        missingRequired: ["root: No schema payload generated"],
        warnings: [],
        lastValidatedAt: nowIso,
      });
      return;
    }

    const res = validateJsonLdPayload(node);
    const missingRequired = res.errors.map((e) => `${e.schemaType}.${e.field}: ${e.message}`);
    const warnings = res.warnings.map((w) => `${w.schemaType}.${w.field}: ${w.message}`);
    reports.push({
      id,
      pageType,
      entityName,
      url: cleanPath,
      schemaTypes: res.schemaTypes,
      status: missingRequired.length > 0 ? "error" : warnings.length > 0 ? "warning" : "valid",
      missingRequired,
      warnings,
      lastValidatedAt: nowIso,
    });
  };

  const [bizRes, prodRes, svcRes, roomRes, propRes, eventRes, vehRes, dishRes, jobRes, courseRes, blogRes] =
    await Promise.all([
      db.query(
        `SELECT bp.*, c.name AS category_name, c.slug AS category_slug, sc.name AS subcategory_name, sc.slug AS subcategory_slug
         FROM business_profiles bp
         LEFT JOIN categories c ON c.id = bp.category_id
         LEFT JOIN categories sc ON sc.id = bp.subcategory_id
         WHERE COALESCE(bp.is_active, TRUE) = TRUE
         ORDER BY bp.id DESC LIMIT 12`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT p.*, bp.name AS business_name, bp.slug AS business_slug, bp.city AS business_city
         FROM products p
         LEFT JOIN business_profiles bp ON bp.id = p.business_profile_id
         WHERE COALESCE(p.status, 'active') = 'active'
         ORDER BY p.id DESC LIMIT 8`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT s.*, bp.name AS business_name, bp.slug AS business_slug, bp.city AS business_city
         FROM services s
         LEFT JOIN business_profiles bp ON bp.id = s.business_profile_id
         WHERE COALESCE(s.status, 'active') = 'active'
         ORDER BY s.id DESC LIMIT 6`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT br.*, hr.price_per_night, hr.room_size_sqft, hr.max_adults, hr.max_children, hr.check_in_time, hr.check_out_time, hr.amenities,
                bp.name AS business_name, bp.slug AS business_slug, bp.city AS business_city, bp.state AS business_state, bp.phone AS business_phone
         FROM business_records br
         LEFT JOIN hotel_rooms hr ON hr.record_id = br.id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         WHERE br.vertical_code IN ('hotels','rooms','room') AND COALESCE(br.is_deleted, FALSE) = FALSE
         ORDER BY br.id DESC LIMIT 6`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT br.*, pd.bedrooms, pd.bathrooms, pd.built_up_area, pd.area_unit, pd.rental_amount, pd.city, pd.state, pd.street_address AS address, pd.latitude, pd.longitude,
                bp.name AS business_name
         FROM business_records br
         LEFT JOIN property_details pd ON pd.record_id = br.id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         WHERE br.vertical_code IN ('properties','property') AND COALESCE(br.is_deleted, FALSE) = FALSE
         ORDER BY br.id DESC LIMIT 6`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT br.*, ev.venue_name, ev.complete_address AS address, ev.city, ev.state, ev.country, ev.start_date, ev.end_date, ev.start_time, ev.end_time, ev.is_free, ev.organizer_name, ev.online_meeting_url,
                bp.name AS business_name, bp.city AS business_city, bp.state AS business_state, bp.address AS business_address, bp.country AS business_country
         FROM business_records br
         LEFT JOIN events ev ON ev.record_id = br.id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         WHERE br.vertical_code IN ('events','event') AND COALESCE(br.is_deleted, FALSE) = FALSE
         ORDER BY br.id DESC LIMIT 6`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT br.*, vd.manufacturing_year, vd.color, vd.kilometers_driven, vd.seating_capacity,
                bp.name AS business_name
         FROM business_records br
         LEFT JOIN vehicle_details vd ON vd.record_id = br.id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         WHERE br.vertical_code IN ('vehicles','vehicle') AND COALESCE(br.is_deleted, FALSE) = FALSE
         ORDER BY br.id DESC LIMIT 6`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT br.*, d.discounted_price, d.calories, d.is_available,
                bp.name AS business_name
         FROM business_records br
         LEFT JOIN dishes d ON d.record_id = br.id
         LEFT JOIN business_profiles bp ON bp.id = br.business_id
         WHERE br.vertical_code IN ('restaurants','dishes','dish') AND COALESCE(br.is_deleted, FALSE) = FALSE
         ORDER BY br.id DESC LIMIT 6`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT sjp.*, ip.name AS institution_name, bp.name AS business_name, bp.city AS business_city
         FROM staff_job_postings sjp
         LEFT JOIN institution_profiles ip ON ip.id = sjp.institution_id
         LEFT JOIN business_profiles bp ON bp.id = sjp.business_profile_id
         WHERE LOWER(COALESCE(sjp.status, 'active')) = 'active'
         ORDER BY sjp.id DESC LIMIT 6`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT ic.*, ip.name AS institution_name, ip.slug AS institution_slug,
                bp.name AS business_name, bp.slug AS business_slug, bp.city AS business_city
         FROM institution_courses ic
         LEFT JOIN institution_profiles ip ON ip.id = ic.institution_id
         LEFT JOIN business_profiles bp ON bp.id = ic.business_profile_id
         WHERE COALESCE(ic.is_active, TRUE) = TRUE
         ORDER BY ic.id DESC LIMIT 6`
      ).catch(() => ({ rows: [] })),
      db.query(
        `SELECT bp.*, ip.name AS institution_name
         FROM blog_posts bp
         LEFT JOIN institution_profiles ip ON ip.id = bp.institution_id
         WHERE bp.status = 'published'
         ORDER BY bp.id DESC LIMIT 6`
      ).catch(() => ({ rows: [] })),
    ]);

  for (const b of bizRes.rows) {
    const url = buildBusinessSeoUrl(b);
    pushReport(
      `biz-${b.id}`,
      "business",
      b.name || `Business #${b.id}`,
      url,
      buildLocalBusinessSchema({
        business: b,
        canonicalUrl: url,
        origin,
        categoryOverrides: settings.category_schema_overrides,
        enforceGoogleReviewPolicy: settings.enforce_google_review_policy,
      })
    );
  }

  for (const p of prodRes.rows) {
    const url = buildProductSeoUrl(p);
    pushReport(
      `prod-${p.id}`,
      "product",
      p.title || p.name || `Product #${p.id}`,
      url,
      buildProductSchema({
        product: p,
        seller: p.business_name ? { id: p.business_profile_id, name: p.business_name, slug: p.business_slug, city: p.business_city } : null,
        canonicalUrl: url,
        origin,
        defaultCurrency: settings.default_currency,
      })
    );
  }

  for (const s of svcRes.rows) {
    const url = buildServiceSeoUrl(s);
    pushReport(
      `svc-${s.id}`,
      "service",
      s.title || s.name || `Service #${s.id}`,
      url,
      buildServiceSchema({
        service: s,
        provider: s.business_name ? { id: s.business_profile_id, name: s.business_name, city: s.business_city } : null,
        canonicalUrl: url,
        origin,
        defaultCurrency: settings.default_currency,
      })
    );
  }

  for (const r of roomRes.rows) {
    const url = `/rooms/${r.slug || r.id}`;
    pushReport(
      `room-${r.id}`,
      "room",
      r.title || `Room #${r.id}`,
      url,
      buildHotelAndRoomSchema({
        room: r,
        hotel: r.business_name ? { name: r.business_name, city: r.business_city, state: r.business_state, phone: r.business_phone } : null,
        canonicalUrl: url,
        origin,
        defaultCurrency: settings.default_currency,
      })
    );
  }

  for (const prop of propRes.rows) {
    const url = buildPropertySeoUrl(prop);
    pushReport(
      `prop-${prop.id}`,
      "property",
      prop.title || `Property #${prop.id}`,
      url,
      buildPropertyOrAccommodationSchema({
        property: prop,
        owner: prop.business_name ? { name: prop.business_name } : null,
        canonicalUrl: url,
        origin,
        defaultCurrency: settings.default_currency,
      })
    );
  }

  for (const ev of eventRes.rows) {
    const url = `/events/${ev.slug || ev.id}`;
    pushReport(
      `event-${ev.id}`,
      "event",
      ev.title || `Event #${ev.id}`,
      url,
      buildEventSchema({
        event: ev,
        owner:
          ev.business_name || ev.business_city || ev.business_state || ev.business_address
            ? {
                name: ev.business_name,
                city: ev.business_city,
                state: ev.business_state,
                address: ev.business_address,
                country: ev.business_country,
              }
            : null,
        canonicalUrl: url,
        origin,
        defaultCurrency: settings.default_currency,
      })
    );
  }

  for (const v of vehRes.rows) {
    const url = `/vehicles/${v.slug || v.id}`;
    pushReport(
      `veh-${v.id}`,
      "vehicle",
      v.title || `Vehicle #${v.id}`,
      url,
      buildVehicleSchema({
        vehicle: v,
        owner: v.business_name ? { name: v.business_name } : null,
        canonicalUrl: url,
        origin,
        defaultCurrency: settings.default_currency,
      })
    );
  }

  for (const d of dishRes.rows) {
    const url = `/dishes/${d.slug || d.id}`;
    pushReport(
      `dish-${d.id}`,
      "dish",
      d.title || `Dish #${d.id}`,
      url,
      buildDishMenuItemSchema({
        dish: d,
        restaurant: d.business_name ? { name: d.business_name } : null,
        canonicalUrl: url,
        origin,
        defaultCurrency: settings.default_currency,
      })
    );
  }

  for (const j of jobRes.rows) {
    const url = buildJobSeoUrl(j);
    pushReport(
      `job-${j.id}`,
      "job",
      j.title || `Job #${j.id}`,
      url,
      buildJobPostingSchema({
        job: j,
        employer: { name: j.business_name || j.institution_name, city: j.business_city },
        canonicalUrl: url,
        origin,
        defaultCurrency: settings.default_currency,
      })
    );
  }

  for (const c of courseRes.rows) {
    const url = buildCourseSeoUrl({ id: c.id, title: c.course_name, slug: c.slug });
    pushReport(
      `course-${c.id}`,
      "course",
      c.course_name || `Course #${c.id}`,
      url,
      buildCourseSchema({
        course: c,
        institution:
          c.institution_name || c.business_name
            ? {
                name: c.institution_name || c.business_name,
                slug: c.institution_slug || c.business_slug,
                city: c.business_city,
              }
            : null,
        canonicalUrl: url,
        origin,
        defaultCurrency: settings.default_currency,
      })
    );
  }

  for (const art of blogRes.rows) {
    const url = `/blogs/${art.slug || slugify(art.title) || art.id}`;
    const { articleNode } = buildArticleSchema({
      article: art,
      canonicalUrl: url,
      origin,
    });
    pushReport(`blog-${art.id}`, "article", art.title || `Blog #${art.id}`, url, articleNode);
  }

  const summary: NonNullable<SeoSchemaSettings["validation_summary"]> = {
    total_checked: reports.length,
    valid_count: reports.filter((r) => r.status === "valid").length,
    warning_count: reports.filter((r) => r.status === "warning").length,
    error_count: reports.filter((r) => r.status === "error").length,
    items: reports,
  };

  await upsertSeoSchemaSettings(
    {
      last_validated_at: nowIso,
      validation_summary: summary,
    },
    updatedBy
  );

  return summary;
}
