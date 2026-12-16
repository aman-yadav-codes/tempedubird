import type { Metadata } from "next";
import { headers } from "next/headers";
import { getLocationOverviewData } from "@/lib/queries/browse-directories";
import { ExploreLocationsDirectory } from "@/components/public/explore-locations-directory";
import { PageStructuredData } from "@/components/seo/structured-data-script";
import { detectCountryFromRequestHeaders } from "@/lib/utils/detect-ip-country";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Explore Locations — Countries, States, Cities & Areas | 143Panda",
  description:
    "Browse all countries, states, districts, cities, towns, and areas to find verified local businesses, professionals, services, and properties on 143Panda.",
  alternates: { canonical: "/locations" },
};

export default async function ExploreLocationsPage() {
  const [data, headerStore] = await Promise.all([
    getLocationOverviewData(),
    headers(),
  ]);
  const detectedCountryCode = await detectCountryFromRequestHeaders(headerStore, "IN");

  return (
    <>
      <PageStructuredData
        payload={{
          pageType: "category",
          url: "/locations",
          title: "Explore Locations | 143Panda",
          description:
            "Country, state, city, and area directory across India and USA on 143Panda.",
          breadcrumbs: [{ name: "Explore Locations", url: "/locations" }],
        }}
      />
      <ExploreLocationsDirectory
        initialCountries={data.countries}
        initialStatesByCountry={data.statesByCountry}
        stats={data.stats}
        initialCountryCode={detectedCountryCode}
      />
    </>
  );
}
