import { headers } from "next/headers";
import { NotFoundView } from "@/components/public/not-found-view";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { getCurrentPublicInstitutionProfile } from "@/lib/api/public-institutions";

export const dynamic = "force-dynamic";

export default async function NotFound() {
  const config = getFrontendConfig();
  const isBusinessMode = config.mode === "business";
  let businessName: string | null = null;

  if (isBusinessMode) {
    try {
      const headerList = await headers();
      const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
      const profile = await getCurrentPublicInstitutionProfile(host);
      businessName = profile?.brand_name || profile?.company_name || profile?.name || null;
    } catch {
      businessName = null;
    }
  }

  return (
    <NotFoundView
      isBusinessMode={isBusinessMode}
      businessId={isBusinessMode ? config.businessId : null}
      businessName={businessName}
    />
  );
}
