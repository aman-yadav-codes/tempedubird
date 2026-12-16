// proxy.ts  (Next.js edge proxy — runs before every request)
// Lightweight first-line-of-defence: blocks /admin/* routes at the edge
// if there is no refresh_token cookie.
//
// The real role check happens in the AdminGuard client component because
// role data lives in localStorage (not in a cookie), so the edge can't
// inspect it. This proxy only catches the "not logged in at all" case
// and redirects immediately — no JS bundle needed.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAdminChildSegment, isKnownRoleRoutePrefix } from "@/lib/auth/role-routes";
import { getAppModeForHost } from "@/lib/deployment/app-mode";
import {
    STAGING_ACCESS_COOKIE,
    STAGING_ROBOTS_HEADER,
    getStagingCookieToken,
    isBotUserAgent,
    isRestrictedNonBusinessPath,
    isSitePasswordGateEnabled,
    isStagingHost,
} from "@/lib/auth/staging-gate";

const DEBUG_ENV_VALUES = new Set(["1", "true", "yes", "on"]);
const PUBLIC_TOP_LEVEL_ROUTES = new Set([
    "about",
    "account-suspended",
    "advertise-with-us",
    "auth",
    "become-agent",
    "blog",
    "blogs",
    "business",
    "businesses",
    "categories",
    "contact",
    "content-creation",
    "copyright",
    "courses",
    "customer",
    "designations",
    "dishes",
    "events",
    "exams",
    "explore",
    "facilities",
    "faqs",
    "finance",
    "financial",
    "forgot-password",
    "founder",
    "franchise",
    "gallery",
    "help",
    "hostels",
    "icons",
    "images",
    "institutes",
    "institution-admin",
    "institutions",
    "jobs",
    "libraries",
    "locations",
    "login",
    "mission-vision",
    "notes",
    "packages",
    "partnership",
    "places",
    "places-to-visit",
    "platformadmin",
    "practice",
    "privacy",
    "products",
    "professional",
    "professionals",
    "properties",
    "property",
    "real-estate",
    "refund-policy",
    "register",
    "reset-password",
    "robots.txt",
    "rooms",
    "search",
    "services",
    "signup",
    "staging-access",
    "storefront",
    "teachers",
    "team",
    "terms",
    "test",
    "uploads",
    "vehicles",
    "vendors",
    "workspace",
]);

function isDebuggingEnabled() {
    return DEBUG_ENV_VALUES.has(String(process.env.IS_DEBUGGING ?? process.env.is_debugging ?? process.env.API_PROXY_LOGS ?? "").toLowerCase());
}

function getLoginPath(request: NextRequest) {
    return "/";
}

async function readProxyPayload(request: NextRequest) {
    if (request.method === "GET" || request.method === "HEAD") return null;

    try {
        const contentType = request.headers.get("content-type") ?? "";
        const clone = request.clone();

        if (contentType.includes("application/json")) return await clone.json();
        if (contentType.includes("multipart/form-data")) return "[multipart/form-data]";

        const text = await clone.text();
        return text.length > 1000 ? `${text.slice(0, 1000)}...` : text;
    } catch (err) {
        return err instanceof Error ? `[payload read failed: ${err.message}]` : "[payload read failed]";
    }
}

export async function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const segments = pathname.split("/").filter(Boolean);
    const firstSegment = segments[0] ?? "";
    const rawHost = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim();
    const isStaging = isStagingHost(rawHost);
    const userAgent = request.headers.get("user-agent") || "";
    const isBot = isBotUserAgent(userAgent);
    const isStaticAsset =
        pathname.startsWith("/_next") ||
        pathname === "/favicon.ico" ||
        firstSegment === "icons" ||
        firstSegment === "images" ||
        firstSegment === "uploads";
    const isRestrictedVertical = isRestrictedNonBusinessPath(pathname, request.nextUrl.searchParams);

    const finalizeResponse = (res: NextResponse): NextResponse => {
        if (isStaging) {
            res.headers.set("X-Robots-Tag", STAGING_ROBOTS_HEADER);
        } else if (isRestrictedVertical) {
            res.headers.set("X-Robots-Tag", "noindex, nofollow");
        }
        return res;
    };

    // Always allow robots.txt to be served cleanly (app/robots.txt/route.ts enforces Disallow: / on staging)
    if (pathname === "/robots.txt") {
        return finalizeResponse(NextResponse.next());
    }

    // Staging access restriction: block all bots on staging
    if (isStaging && !isStaticAsset && isBot) {
        return new NextResponse("Staging site is restricted for automated bots.", {
            status: 403,
            headers: { "X-Robots-Tag": STAGING_ROBOTS_HEADER },
        });
    }

    // Non-staging domains: restrict all options apart from Business for all bots
    if (!isStaging && !isStaticAsset && isRestrictedVertical && isBot) {
        return new NextResponse("Access restricted for automated bots.", {
            status: 403,
            headers: { "X-Robots-Tag": "noindex, nofollow, noarchive" },
        });
    }

    // Website & Staging Password Gate (123456)
    const isGateBypassPath =
        pathname === "/staging-access" ||
        pathname === "/api/staging-access" ||
        pathname === "/api/public/seo-defaults";

    if (isSitePasswordGateEnabled(rawHost) && !isStaticAsset && !isGateBypassPath && !isBot) {
        const cookieVal = request.cookies.get(STAGING_ACCESS_COOKIE)?.value || "";
        const expectedToken = await getStagingCookieToken();
        if (!cookieVal || cookieVal !== expectedToken) {
            if (pathname.startsWith("/api/")) {
                return NextResponse.json(
                    { error: "Website access password required." },
                    {
                        status: 401,
                        headers: isStaging ? { "X-Robots-Tag": STAGING_ROBOTS_HEADER } : undefined,
                    },
                );
            }
            const unlockUrl = request.nextUrl.clone();
            unlockUrl.pathname = "/staging-access";
            unlockUrl.search = `?next=${encodeURIComponent(`${pathname}${request.nextUrl.search}`)}`;
            const redirectRes = NextResponse.redirect(unlockUrl, 307);
            if (isStaging) {
                redirectRes.headers.set("X-Robots-Tag", STAGING_ROBOTS_HEADER);
            }
            return redirectRes;
        }
    }

    const innerResponse = await handleProxyRequest(request, pathname, segments, firstSegment);
    return finalizeResponse(innerResponse);
}

async function handleProxyRequest(
    request: NextRequest,
    pathname: string,
    segments: string[],
    firstSegment: string,
): Promise<NextResponse> {

    // Enforce Force HTTPS & Preferred Domain (www / non-www) on public production hosts
    if (
        !pathname.startsWith("/api/") &&
        !pathname.startsWith("/_next") &&
        firstSegment !== "uploads" &&
        (request.method === "GET" || request.method === "HEAD")
    ) {
        const rawHost = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim();
        const hostname = rawHost.split(":")[0].toLowerCase();
        const isLocalOrIp =
            !hostname ||
            hostname === "localhost" ||
            hostname === "127.0.0.1" ||
            hostname.endsWith(".localhost") ||
            /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);

        if (!isLocalOrIp) {
            try {
                const port = process.env.PORT || "3000";
                const defaultsRes = await fetch(`http://127.0.0.1:${port}/api/public/seo-defaults`, {
                    cache: "no-store",
                    signal: AbortSignal.timeout(350),
                });
                if (defaultsRes.ok) {
                    const defaultsJson = await defaultsRes.json();
                    const forceHttps = Boolean(defaultsJson?.data?.force_https);
                    const preferredDomain = String(defaultsJson?.data?.preferred_domain || "default");
                    const proto = (request.headers.get("x-forwarded-proto") || request.nextUrl.protocol.replace(":", "")).split(",")[0].trim().toLowerCase();

                    let nextProto = proto || "https";
                    let nextHost = rawHost;
                    let needsRedirect = false;

                    if (forceHttps && proto === "http") {
                        nextProto = "https";
                        needsRedirect = true;
                    }
                    if (preferredDomain === "www" && !hostname.startsWith("www.")) {
                        nextHost = `www.${rawHost}`;
                        needsRedirect = true;
                    } else if (preferredDomain === "non-www" && hostname.startsWith("www.")) {
                        nextHost = rawHost.replace(/^www\./i, "");
                        needsRedirect = true;
                    }

                    if (needsRedirect) {
                        const targetUrl = new URL(`${nextProto}://${nextHost}${pathname}${request.nextUrl.search}`);
                        return NextResponse.redirect(targetUrl, 308);
                    }
                }
            } catch {
                // Fail open if SEO defaults fetch times out
            }
        }
    }

    if (
        pathname === "/admin/login" ||
        pathname.startsWith("/admin/login") ||
        pathname === "/institution/login" ||
        pathname.startsWith("/institution/login")
    ) {
        return NextResponse.redirect(new URL("/", request.url), 307);
    }

    if (pathname.startsWith("/api") && isDebuggingEnabled()) {
        console.log("[api.proxy.request]", {
            method: request.method,
            path: pathname,
            query: Object.fromEntries(request.nextUrl.searchParams.entries()),
            payload: await readProxyPayload(request),
        });
    }

    if (pathname === "/institution/login") {
        return NextResponse.redirect(new URL("/", request.url));
    }

    if (PUBLIC_TOP_LEVEL_ROUTES.has(firstSegment)) {
        return NextResponse.next();
    }

    if (pathname === "/api/admin/access" || pathname.startsWith("/api/admin/access/")) {
        const rewriteUrl = request.nextUrl.clone();
        rewriteUrl.pathname = pathname.replace(/^\/api\/admin\/access(?=\/|$)/, "/api/admin/access-control");
        return NextResponse.rewrite(rewriteUrl);
    }

    if (firstSegment === "student" || firstSegment === "students") {
        const refreshToken = request.cookies.get("refresh_token");
        if (!refreshToken) {
            return NextResponse.redirect(new URL("/", request.url));
        }

        if (firstSegment === "students") {
            const rewriteUrl = request.nextUrl.clone();
            const rest = segments.slice(1).join("/");
            rewriteUrl.pathname = `/student${rest ? `/${rest}` : ""}`;
            return NextResponse.rewrite(rewriteUrl);
        }

        return NextResponse.next();
    }

    if (firstSegment === "parent" || firstSegment === "parents") {
        const refreshToken = request.cookies.get("refresh_token");
        if (!refreshToken) {
            return NextResponse.redirect(new URL("/", request.url));
        }

        if (firstSegment === "parents") {
            const rewriteUrl = request.nextUrl.clone();
            const rest = segments.slice(1).join("/");
            rewriteUrl.pathname = `/parent${rest ? `/${rest}` : ""}`;
            return NextResponse.rewrite(rewriteUrl);
        }

        return NextResponse.next();
    }

    if (
        firstSegment &&
        isKnownRoleRoutePrefix(firstSegment) &&
        firstSegment !== "admin" &&
        firstSegment !== "student" &&
        firstSegment !== "students" &&
        firstSegment !== "parent" &&
        firstSegment !== "parents"
    ) {
        const rewriteUrl = request.nextUrl.clone();
        rewriteUrl.pathname = `/admin${segments.length > 1 ? `/${segments.slice(1).join("/")}` : ""}`;

        const refreshToken = request.cookies.get("refresh_token");
        if (!refreshToken) {
            return NextResponse.redirect(new URL("/", request.url));
        }

        return NextResponse.rewrite(rewriteUrl);
    }

    if (pathname.startsWith("/admin")) {
        const refreshToken = request.cookies.get("refresh_token");

        if (!refreshToken) {
            return NextResponse.redirect(new URL("/", request.url));
        }
    }

    if (
        firstSegment &&
        firstSegment !== "api" &&
        firstSegment !== "admin" &&
        firstSegment !== "uploads" &&
        !firstSegment.startsWith("_next") &&
        !firstSegment.includes(".") &&
        !PUBLIC_TOP_LEVEL_ROUTES.has(firstSegment) &&
        segments.length >= 2 &&
        isAdminChildSegment(segments[1]) &&
        request.cookies.get("refresh_token")
    ) {
        const rewriteUrl = request.nextUrl.clone();
        rewriteUrl.pathname = `/admin${segments.length > 1 ? `/${segments.slice(1).join("/")}` : ""}`;
        return NextResponse.rewrite(rewriteUrl);
    }

    return NextResponse.next();
}

export const config = {
    matcher: ["/", "/api/:path*", "/:portal/:path*"],
};
