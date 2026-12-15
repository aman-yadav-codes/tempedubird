import { NextResponse } from "next/server";
import { isStagingHost } from "@/lib/auth/staging-gate";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rawHost = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
  const isStaging = isStagingHost(rawHost);

  if (isStaging) {
    const stagingRobots = [
      "User-agent: *",
      "Disallow: /",
      "",
    ].join("\n");

    return new NextResponse(stagingRobots, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet",
      },
    });
  }

  // On non-staging domains: restrict all non-Business verticals from bot crawling while allowing Business pages
  const productionRobots = [
    "User-agent: *",
    "Disallow: /products",
    "Disallow: /products/",
    "Disallow: /product/",
    "Disallow: /services",
    "Disallow: /services/",
    "Disallow: /professionals",
    "Disallow: /professionals/",
    "Disallow: /professional/",
    "Disallow: /jobs",
    "Disallow: /jobs/",
    "Disallow: /courses",
    "Disallow: /courses/",
    "Disallow: /properties",
    "Disallow: /properties/",
    "Disallow: /property/",
    "Disallow: /real-estate",
    "Disallow: /vehicles",
    "Disallow: /vehicles/",
    "Disallow: /events",
    "Disallow: /events/",
    "Disallow: /financial",
    "Disallow: /financial/",
    "Disallow: /dishes",
    "Disallow: /dishes/",
    "Disallow: /rooms",
    "Disallow: /rooms/",
    "Disallow: /places",
    "Disallow: /places/",
    "Disallow: /teachers",
    "Disallow: /teachers/",
    "Disallow: /hostels",
    "Disallow: /hostels/",
    "Disallow: /libraries",
    "Disallow: /libraries/",
    "Disallow: /exams",
    "Disallow: /exams/",
    "Disallow: /practice",
    "Disallow: /practice/",
    "Disallow: /notes",
    "Disallow: /notes/",
    "Disallow: /facilities",
    "Disallow: /facilities/",
    "Disallow: /explore?*type=product",
    "Disallow: /explore?*type=service",
    "Disallow: /explore?*type=professional",
    "Disallow: /explore?*type=job",
    "Disallow: /explore?*type=course",
    "Disallow: /explore?*type=property",
    "Disallow: /explore?*type=vehicle",
    "Disallow: /explore?*type=event",
    "Disallow: /explore?*type=financial",
    "Disallow: /explore?*type=dish",
    "Disallow: /explore?*type=room",
    "Disallow: /explore?*type=places",
    "Disallow: /admin",
    "Disallow: /workspace",
    "Disallow: /platformadmin",
    "Disallow: /api/",
    "Allow: /",
    "Allow: /business",
    "Allow: /businesses",
    "Allow: /institutes",
    "",
  ].join("\n");

  return new NextResponse(productionRobots, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
