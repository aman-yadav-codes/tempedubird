import type { Metadata } from "next";
import { SeoSchemaManager } from "@/components/platform-admin/seo-schema/seo-schema-manager";

export const metadata: Metadata = {
  title: "Structured Data & Schema | Platform Admin",
  description:
    "Configure Schema.org JSON-LD structured data, category subtype mappings, and rich results validation.",
};

export default function PlatformAdminSeoSchemaPage() {
  return <SeoSchemaManager />;
}
