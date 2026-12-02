import CustomerExplorePage from "@/app/(public)/explore/page";
import { inferListingTypeFromCategorySlug } from "@/lib/utils/seo-slug";

export default async function ServicesRootPage({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const city = typeof sp.city === "string" ? sp.city : typeof sp.location === "string" ? sp.location : "";
  const category = typeof sp.category === "string" ? sp.category : "";
  const query = typeof sp.q === "string" ? sp.q : "";
  const spType = typeof sp.type === "string" ? sp.type.toLowerCase().trim() : "";
  const isFinancial =
    spType === "financial" ||
    spType === "finance" ||
    inferListingTypeFromCategorySlug(category) === "financial";
  const resolvedType = isFinancial ? "financial" : "service";

  return (
    <CustomerExplorePage
      key={`${resolvedType}-root-${category}-${city}`}
      initialType={resolvedType}
      initialCategory={category}
      initialCity={city}
      initialQuery={query}
    />
  );
}
