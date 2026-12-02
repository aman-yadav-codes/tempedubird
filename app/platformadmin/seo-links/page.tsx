import type { Metadata } from "next";
import { SeoLinksManager } from "@/components/platform-admin/seo-links/seo-links-manager";

export const metadata: Metadata = {
  title: "Links | Platform Admin",
  description: "Manage all platform SEO URLs, per-link Analytics, SEO metadata setup, and Text Content.",
};

export default function PlatformAdminSeoLinksPage() {
  return <SeoLinksManager />;
}
