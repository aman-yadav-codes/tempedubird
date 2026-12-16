import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { isStagingHost } from "@/lib/auth/staging-gate";
import { getActiveSeoDefaults } from "@/lib/db/seo-defaults";
import { ensureSeoLinkStatesTable, normalizeSeoPageUrl } from "@/lib/db/ensure-seo-text-content";
import { resolveCanonicalOrigin } from "@/lib/seo/schema/site-config";

export const dynamic = "force-dynamic";

interface VerticalRule {
  key: string;
  roots: string[];
  prefix: string;
  associatedPaths: string[];
  categoryTypes: string[];
}

const VERTICAL_RULES: VerticalRule[] = [
  {
    key: "business",
    roots: ["/businesses"],
    prefix: "/businesses",
    associatedPaths: ["/businesses", "/businesses/", "/business", "/business/", "/institutes", "/institutes/"],
    categoryTypes: ["business", "businesses"],
  },
  {
    key: "product",
    roots: ["/products"],
    prefix: "/products",
    associatedPaths: ["/products", "/products/", "/product/"],
    categoryTypes: ["product", "products"],
  },
  {
    key: "service",
    roots: ["/services"],
    prefix: "/services",
    associatedPaths: ["/services", "/services/"],
    categoryTypes: ["service", "services"],
  },
  {
    key: "professional",
    roots: ["/professionals"],
    prefix: "/professionals",
    associatedPaths: ["/professionals", "/professionals/", "/professional/"],
    categoryTypes: ["professional", "professionals"],
  },
  {
    key: "course",
    roots: ["/courses"],
    prefix: "/courses",
    associatedPaths: ["/courses", "/courses/", "/explore?*type=course", "/explore?*type=academic"],
    categoryTypes: ["course", "courses", "academic"],
  },
  {
    key: "job",
    roots: ["/jobs"],
    prefix: "/jobs",
    associatedPaths: ["/jobs", "/jobs/", "/explore?*type=job"],
    categoryTypes: ["job", "jobs"],
  },
  {
    key: "property",
    roots: ["/properties"],
    prefix: "/properties",
    associatedPaths: ["/properties", "/properties/", "/property/", "/real-estate", "/explore?*type=property"],
    categoryTypes: ["property", "properties"],
  },
  {
    key: "vehicle",
    roots: ["/vehicles"],
    prefix: "/vehicles",
    associatedPaths: ["/vehicles", "/vehicles/", "/explore?*type=vehicle"],
    categoryTypes: ["vehicle", "vehicles"],
  },
  {
    key: "event",
    roots: ["/events"],
    prefix: "/events",
    associatedPaths: ["/events", "/events/", "/explore?*type=event"],
    categoryTypes: ["event", "events"],
  },
  {
    key: "dish",
    roots: ["/dishes"],
    prefix: "/dishes",
    associatedPaths: ["/dishes", "/dishes/", "/explore?*type=dish"],
    categoryTypes: ["dish", "dishes"],
  },
  {
    key: "room",
    roots: ["/rooms"],
    prefix: "/rooms",
    associatedPaths: ["/rooms", "/rooms/", "/explore?*type=room"],
    categoryTypes: ["room", "rooms"],
  },
  {
    key: "financial",
    roots: ["/financial/all-financial-services", "/financial"],
    prefix: "/financial",
    associatedPaths: ["/financial", "/financial/", "/explore?*type=financial"],
    categoryTypes: ["finance", "financial"],
  },
  {
    key: "places",
    roots: ["/places/all-places-to-visit", "/places"],
    prefix: "/places",
    associatedPaths: ["/places", "/places/", "/explore?*type=places"],
    categoryTypes: ["places", "place"],
  },
];

const VERTICAL_EXPLORE_PARAM: Record<string, string[]> = {
  business: ["/explore?*type=business"],
  product: ["/explore?*type=product"],
  service: ["/explore?*type=service"],
  professional: ["/explore?*type=professional"],
  course: ["/explore?*type=course", "/explore?*type=academic"],
  job: ["/explore?*type=job"],
  property: ["/explore?*type=property"],
  vehicle: ["/explore?*type=vehicle"],
  event: ["/explore?*type=event"],
  dish: ["/explore?*type=dish"],
  room: ["/explore?*type=room"],
  financial: ["/explore?*type=financial"],
  places: ["/explore?*type=places"],
};

const PREFIX_TO_VERTICAL = new Map(VERTICAL_RULES.map((v) => [v.prefix, v]));

function expandAssociatedPathsForUrl(normUrl: string): string[] {
  const paths = new Set<string>([normUrl]);
  if (!normUrl || normUrl === "/" || normUrl.includes("?")) {
    return Array.from(paths);
  }
  const segs = normUrl.split("/").filter(Boolean);
  if (segs.length === 1) {
    const inIdx = segs[0].indexOf("-in-");
    if (inIdx > 0) {
      const first = `/${segs[0].slice(0, inIdx)}`;
      const locSlug = segs[0].slice(inIdx + 4);
      const vert = PREFIX_TO_VERTICAL.get(first);
      if (vert && locSlug) {
        paths.add(`${first}/*-in-${locSlug}`);
        paths.add(`${first}/in-${locSlug}`);
        return Array.from(paths);
      }
    }
  }
  if (segs.length === 2) {
    const first = `/${segs[0]}`;
    const second = segs[1];
    const vert = PREFIX_TO_VERTICAL.get(first);
    if (vert) {
      if (second.startsWith("in-")) {
        const locSlug = second.slice(3);
        paths.add(`${first}-in-${locSlug}`);
        paths.add(`${first}/*-in-${locSlug}`);
      } else if (!second.includes("-in-")) {
        paths.add(`${normUrl}/`);
        paths.add(`${first}/${second}-in-*`);
        if (vert.key === "business") {
          paths.add(`/${second}`);
          paths.add(`/${second}/`);
        }
      }
      return Array.from(paths);
    }
  }
  if (segs[0] === "india" || segs[0] === "usa" || segs[0] === "uk") {
    paths.add(`${normUrl}/`);
    paths.add(`${normUrl}/*`);
  } else {
    paths.add(`${normUrl}/`);
  }
  return Array.from(paths);
}

function resolveOrigin(req: Request, forceHttps: boolean, preferredDomain: string): string {
  const rawHost = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim();
  const hostnameOnly = rawHost.split(":")[0].toLowerCase();
  if ((hostnameOnly === "localhost" || hostnameOnly === "127.0.0.1") && rawHost) {
    return `http://${rawHost}`;
  }
  return resolveCanonicalOrigin({
    requestHost: rawHost,
    configuredSiteUrl: process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL,
    preferredDomain,
    forceHttps,
  });
}

export async function GET(req: Request) {
  const rawHost = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
  const isStaging = isStagingHost(rawHost);

  if (isStaging) {
    const stagingRobots = ["User-agent: *", "Disallow: /", ""].join("\n");

    return new NextResponse(stagingRobots, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet",
      },
    });
  }

  const settings = await getActiveSeoDefaults();
  const stateScopeId = settings.business_id ? Number(settings.business_id) : 0;

  await ensureSeoLinkStatesTable().catch(() => {});

  const [linkStatesRes, catsRes, inactiveLocsRes, inactiveSeoMetaRes] = await Promise.all([
    db
      .query<{ normalized_url: string; is_active: boolean }>(
        `SELECT normalized_url, is_active FROM seo_link_states WHERE business_id = $1`,
        [stateScopeId]
      )
      .catch(() => ({ rows: [] as Array<{ normalized_url: string; is_active: boolean }> })),
    db
      .query<{ slug: string; category_type: string; parent_id: number | null; is_seo_active: boolean }>(
        `SELECT slug, category_type, parent_id, COALESCE(is_seo_active, TRUE) AS is_seo_active
         FROM categories
         WHERE COALESCE(is_deleted, FALSE) = FALSE
           AND COALESCE(is_active, TRUE) = TRUE
           AND NULLIF(TRIM(slug), '') IS NOT NULL`
      )
      .catch(() => ({ rows: [] as Array<{ slug: string; category_type: string; parent_id: number | null; is_seo_active: boolean }> })),
    db
      .query<{ canonical_url: string | null; slug: string; type: string }>(
        `SELECT canonical_url, slug, type
         FROM locations
         WHERE COALESCE(is_deleted, FALSE) = FALSE
           AND COALESCE(is_active, TRUE) = TRUE
           AND COALESCE(is_seo_active, TRUE) = FALSE
           AND type IN ('country', 'state', 'city')
           AND NULLIF(TRIM(canonical_url), '') IS NOT NULL
         ORDER BY id ASC
         LIMIT 500`
      )
      .catch(() => ({ rows: [] as Array<{ canonical_url: string | null; slug: string; type: string }> })),
    db
      .query<{ page_path: string }>(
        stateScopeId > 0
          ? `SELECT page_path FROM seo_meta_tags WHERE business_id = $1 AND is_active = FALSE AND page_path IS NOT NULL`
          : `SELECT page_path FROM seo_meta_tags WHERE business_id IS NULL AND is_active = FALSE AND page_path IS NOT NULL`,
        stateScopeId > 0 ? [stateScopeId] : []
      )
      .catch(() => ({ rows: [] as Array<{ page_path: string }> })),
  ]);

  const stateByUrl = new Map<string, boolean>();
  for (const row of linkStatesRes.rows) {
    const norm = normalizeSeoPageUrl(row.normalized_url);
    if (norm) stateByUrl.set(norm, Boolean(row.is_active));
  }

  const allowSet = new Set<string>();
  const disallowSet = new Set<string>([
    "/admin",
    "/admin/",
    "/workspace",
    "/workspace/",
    "/platformadmin",
    "/platformadmin/",
    "/api/",
  ]);

  const rootActive = stateByUrl.get("/");
  if (rootActive === false) {
    disallowSet.add("/");
  } else {
    allowSet.add("/");
  }

  const inactiveVerticalKeys = new Set<string>();
  const activeVerticalKeys = new Set<string>();

  for (const v of VERTICAL_RULES) {
    let isVertActive = true;
    for (const r of v.roots) {
      if (stateByUrl.get(r) === false) {
        isVertActive = false;
        break;
      }
    }
    const explorePaths = VERTICAL_EXPLORE_PARAM[v.key] || [];
    if (isVertActive) {
      activeVerticalKeys.add(v.key);
      for (const p of v.associatedPaths) allowSet.add(p);
      for (const p of explorePaths) allowSet.add(p);
    } else {
      inactiveVerticalKeys.add(v.key);
      for (const p of v.associatedPaths) disallowSet.add(p);
      for (const p of explorePaths) disallowSet.add(p);
    }
  }

  // Associated category paths:
  // Note: when an entire vertical is inactive, `${prefix}/` already covers all `${prefix}/${cat}` children;
  // for `business`, root categories (`parent_id IS NULL`) also serve as first-segment routes (`/${catSlug}/...`).
  for (const cat of catsRes.rows) {
    const rawType = String(cat.category_type || "business").toLowerCase().trim();
    const matchedVert =
      VERTICAL_RULES.find((vr) => vr.categoryTypes.includes(rawType)) ||
      (cat.parent_id === 9652 ? VERTICAL_RULES.find((vr) => vr.key === "places") : VERTICAL_RULES[0]);
    if (!matchedVert) continue;
    const catSlug = String(cat.slug || "").trim().toLowerCase();
    if (!catSlug) continue;

    const catPageNorm = `${matchedVert.prefix}/${catSlug}`;
    const explicitCatState = stateByUrl.get(catPageNorm);
    const parentInactive = inactiveVerticalKeys.has(matchedVert.key);

    if (explicitCatState === false || (explicitCatState !== true && cat.is_seo_active === false)) {
      for (const p of expandAssociatedPathsForUrl(catPageNorm)) disallowSet.add(p);
    } else if (parentInactive && explicitCatState !== true && cat.parent_id === null && matchedVert.key === "business") {
      disallowSet.add(`/${catSlug}`);
      disallowSet.add(`/${catSlug}/`);
    } else if (explicitCatState === true) {
      for (const p of expandAssociatedPathsForUrl(catPageNorm)) allowSet.add(p);
    }
  }

  // Disabled location hierarchy pages (from SEO Locations)
  for (const loc of inactiveLocsRes.rows) {
    const raw = (loc.canonical_url || (loc.type === "country" && loc.slug ? `/${loc.slug}/` : "")).trim();
    const norm = normalizeSeoPageUrl(raw);
    if (!norm) continue;
    const explicit = stateByUrl.get(norm);
    if (explicit === false || explicit !== true) {
      for (const p of expandAssociatedPathsForUrl(norm)) disallowSet.add(p);
    }
  }

  // Inactive SEO meta tags entries
  for (const m of inactiveSeoMetaRes.rows) {
    const norm = normalizeSeoPageUrl(m.page_path);
    if (!norm || norm.includes("[")) continue;
    if (stateByUrl.get(norm) !== true) {
      for (const p of expandAssociatedPathsForUrl(norm)) disallowSet.add(p);
    }
  }

  // Explicit link toggles from Links (/platformadmin/seo-links or /workspace/seo-links)
  for (const [normUrl, isActive] of stateByUrl.entries()) {
    if (!normUrl || normUrl.includes("[")) continue;
    const expanded = expandAssociatedPathsForUrl(normUrl);
    if (isActive) {
      for (const p of expanded) {
        disallowSet.delete(p);
        allowSet.add(p);
      }
    } else {
      for (const p of expanded) {
        allowSet.delete(p);
        disallowSet.add(p);
      }
    }
  }

  const lines: string[] = [];
  const customRobots = settings.robots_txt_content.trim();
  if (customRobots) {
    if (!/user-agent\s*:/i.test(customRobots)) {
      lines.push("User-agent: *");
    }
    lines.push(customRobots, "");
  } else {
    lines.push("User-agent: *");
  }

  // Emit Disallow rules first, then Allow rules (longest-match precedence governs RFC 9309 crawlers)
  const sortedDisallows = Array.from(disallowSet).filter(Boolean).sort();
  const sortedAllows = Array.from(allowSet).filter((p) => p && !disallowSet.has(p)).sort();

  for (const d of sortedDisallows) {
    lines.push(`Disallow: ${d}`);
  }
  for (const a of sortedAllows) {
    lines.push(`Allow: ${a}`);
  }

  const origin = resolveOrigin(req, settings.force_https, settings.preferred_domain);
  lines.push(`Sitemap: ${origin}/sitemap.xml`, "");

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
