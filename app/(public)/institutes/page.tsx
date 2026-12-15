import type { Metadata } from "next";

import { InstituteBreadcrumb } from "@/components/public/institutes/institute-breadcrumb";
import { InstitutesDirectory } from "@/components/public/institutes/institutes-directory";
import { PageStructuredData } from "@/components/seo/structured-data-script";

export const metadata: Metadata = {
  title: "Partner Institutes & Coaching Centers | 143Panda",
  description:
    "Explore verified partner schools, colleges, and coaching institutes on 143Panda. Search by city, course, type, rating, facilities, and admission status.",
  alternates: {
    canonical: "/institutes",
  },
  openGraph: {
    title: "Partner Institutes & Coaching Centers - 143Panda",
    description:
      "Find verified educational institutions trusted by learners.",
    url: "/institutes",
    siteName: "143Panda",
    type: "website",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function InstitutesPage() {
  return (
    <div className="min-h-screen bg-background">
      <PageStructuredData
        payload={{
          pageType: "category",
          url: "/institutes",
          title: "Partner Institutes & Coaching Centers | 143Panda",
          description: metadata.description as string,
          breadcrumbs: [{ name: "Institutes", url: "/institutes" }],
        }}
      />
      <div className="container mx-auto px-4 py-6 sm:px-6 lg:py-8">
        <InstituteBreadcrumb />
        <InstitutesDirectory />
      </div>
    </div>
  );
}
