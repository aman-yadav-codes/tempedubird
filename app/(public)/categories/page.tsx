import type { Metadata } from "next";
import { getBrowseCategoriesData } from "@/lib/queries/browse-directories";
import { BrowseCategoriesDirectory } from "@/components/public/browse-categories-directory";
import { PageStructuredData } from "@/components/seo/structured-data-script";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Browse Categories & Subcategories Across All Verticals | 143Panda",
  description:
    "Explore all categories and subcategories across Businesses, Products, Services, Professionals, Courses, Jobs, Property, Vehicles, Events, Dishes, Rooms, Finance, and Places to Visit on 143Panda.",
  alternates: { canonical: "/categories" },
};

export default async function BrowseCategoriesPage() {
  const data = await getBrowseCategoriesData();

  return (
    <>
      <PageStructuredData
        payload={{
          pageType: "category",
          url: "/categories",
          title: "Browse Categories & Subcategories | 143Panda",
          description:
            "Complete vertical-wise directory of all categories and subcategories on 143Panda.",
          breadcrumbs: [{ name: "Browse Categories", url: "/categories" }],
        }}
      />
      <BrowseCategoriesDirectory
        initialSections={data.sections}
        totalCategories={data.totalCategories}
        totalSubcategories={data.totalSubcategories}
      />
    </>
  );
}
