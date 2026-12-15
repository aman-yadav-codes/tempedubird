import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import {
  DEFAULT_CATEGORY_SCHEMA_MAP,
  DEFAULT_PRODUCTION_SITE_URL,
  getSeoSchemaSettings,
  resolveCanonicalOrigin,
  runSchemaSiteAudit,
  upsertSeoSchemaSettings,
  validateJsonLdPayload,
} from "@/lib/seo/schema";
import { getActiveSeoDefaults } from "@/lib/db/seo-defaults";

export const dynamic = "force-dynamic";

async function requirePlatformAdmin(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!isPlatformAdminUser(user)) {
    throw new Error("Forbidden: Platform Admin access required");
  }
  return user;
}

function getAuthStatus(err: unknown): number {
  const msg = err instanceof Error ? err.message : "";
  if (msg === "Unauthorized" || msg === "User not found") return 401;
  if (msg.includes("Forbidden")) return 403;
  return 500;
}

export async function GET(req: NextRequest) {
  try {
    await requirePlatformAdmin(req);

    const [settings, catRes] = await Promise.all([
      getSeoSchemaSettings(true),
      db
        .query<{ id: number; name: string; slug: string }>(
          `SELECT id, name, slug FROM categories
           WHERE parent_id IS NULL AND category_type = 'business' AND COALESCE(is_deleted, false) = false
           ORDER BY name ASC`
        )
        .catch(() => ({ rows: [] })),
    ]);

    return NextResponse.json({
      success: true,
      data: settings,
      businessCategories: catRes.rows,
      defaultCategoryMap: DEFAULT_CATEGORY_SCHEMA_MAP,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load schema settings" },
      { status: getAuthStatus(err) }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await requirePlatformAdmin(req);
    const body = await req.json();

    // Validate manual URL overrides do not contain invalid JSON or malformed schema types
    if (body.url_overrides && typeof body.url_overrides === "object") {
      for (const [rawUrl, override] of Object.entries(
        body.url_overrides as Record<string, any>
      )) {
        if (!rawUrl.startsWith("/")) {
          return NextResponse.json(
            { error: `Manual override path '${rawUrl}' must start with '/'.` },
            { status: 400 }
          );
        }
        if (override?.schema_type && !/^[A-Z][A-Za-z0-9]+$/.test(String(override.schema_type).trim())) {
          return NextResponse.json(
            { error: `Invalid Schema.org type '${override.schema_type}' for ${rawUrl}.` },
            { status: 400 }
          );
        }
      }
    }

    const updated = await upsertSeoSchemaSettings(
      {
        enabled_page_types: body.enabled_page_types,
        category_schema_overrides: body.category_schema_overrides,
        url_overrides: body.url_overrides,
        enforce_google_review_policy: body.enforce_google_review_policy,
        default_currency: body.default_currency,
        default_country: body.default_country,
      },
      user.id
    );

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update schema settings" },
      { status: getAuthStatus(err) }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePlatformAdmin(req);
    const body = await req.json().catch(() => ({}));

    // Mode A: Ad-hoc JSON-LD validator
    if (body.action === "validate_jsonld" && body.payload) {
      let parsed: Record<string, unknown>;
      try {
        parsed = typeof body.payload === "string" ? JSON.parse(body.payload) : body.payload;
      } catch {
        return NextResponse.json({
          success: false,
          validation: {
            valid: false,
            schemaTypes: [],
            errors: [
              {
                severity: "error",
                schemaType: "JSON",
                field: "syntax",
                message: "Invalid JSON syntax.",
              },
            ],
            warnings: [],
          },
        });
      }
      return NextResponse.json({
        success: true,
        validation: validateJsonLdPayload(parsed),
      });
    }

    // Mode B: Full site schema audit across all verticals
    const seoDefaults = await getActiveSeoDefaults().catch(() => null);
    const origin = resolveCanonicalOrigin({
      requestHost: req.headers.get("x-forwarded-host") || req.headers.get("host"),
      preferredDomain: seoDefaults?.preferred_domain || "www",
      forceHttps: seoDefaults?.force_https !== false,
    }) || DEFAULT_PRODUCTION_SITE_URL;

    const summary = await runSchemaSiteAudit(origin, user.id);
    return NextResponse.json({
      success: true,
      summary,
      last_validated_at: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Schema audit failed" },
      { status: getAuthStatus(err) }
    );
  }
}
