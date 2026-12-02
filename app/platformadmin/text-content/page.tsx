import type { Metadata } from "next";
import { SeoTextContentManager } from "@/components/platform-admin/seo-text-content/seo-text-content-manager";

export const metadata: Metadata = {
  title: "Text Content | Platform Admin",
  description: "Add and manage SEO text content sections mapped to specific listing and category page URLs.",
};

export default function PlatformAdminTextContentPage() {
  return <SeoTextContentManager />;
}
