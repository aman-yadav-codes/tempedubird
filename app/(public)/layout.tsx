import { headers } from "next/headers";
import { Suspense } from "react";

import { PublicNavbar } from "@/components/public/public-navbar";
import { PublicFooter } from "@/components/public/public-footer";
import { ActiveModeFilterSheet } from "@/components/public/active-mode-filter-sheet";
import { LeadTrackerProvider } from "@/components/public/lead-tracker-provider";
import { PlatformAdminLayout } from "@/components/platform-admin/platform-admin-layout";
import { ConfigurationErrorScreen } from "@/components/configuration-error-screen";
import { getFrontendConfig } from "@/lib/config/frontend-config";
import { db } from "@/lib/db/db";
import {
  getPublicInstitutionNavItems,
  getPublicNavbarBrand,
  type PublicInstitutionNavItem,
  type PublicNavbarBrand,
} from "@/lib/api/public-nav";
import { getInstitutionTenantByHost } from "@/lib/tenancy/institution-domain";
import {
  getCurrentPublicInstitutionProfile,
  getPlatformCompanyPublicProfile,
  type PublicInstitutionProfile,
} from "@/lib/api/public-institutions";

function toFooterContact(
  profile: PublicInstitutionProfile | null,
  isBusinessMode: boolean,
  fallbackBrand?: { name?: string | null; logoUrl?: string | null; id?: number | null } | null,
) {
  if (!profile) {
    return isBusinessMode
      ? {
          isBusinessMode: true,
          businessId: fallbackBrand?.id ?? null,
          brandName: fallbackBrand?.name || null,
          logoUrl: fallbackBrand?.logoUrl || null,
        }
      : null;
  }
  return {
    businessId: profile.business_id || profile.id || fallbackBrand?.id || null,
    brandName: profile.brand_name || profile.company_name || profile.name || fallbackBrand?.name || null,
    logoUrl: profile.logo_url || fallbackBrand?.logoUrl || null,
    tagline: profile.tagline || null,
    about: profile.about || null,
    businessType: profile.business_type || profile.type_name || null,
    establishedYear: profile.established_year ?? null,
    address:
      profile.full_address ||
      [
        profile.headquarters_address || profile.address,
        profile.locality,
        profile.city,
        profile.state,
        profile.pincode,
      ]
        .filter(Boolean)
        .join(", ") ||
      null,
    phone: profile.phone || null,
    whatsapp: profile.whatsapp || null,
    tollFree: profile.toll_free || null,
    email: profile.email || null,
    website: profile.website || null,
    workingHours: profile.working_hours || null,
    openingHours: profile.opening_hours || null,
    socialLinks: profile.social_links || null,
    isBusinessMode,
  };
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const frontendConfig = getFrontendConfig();

  // 1. Invalid configuration
  if (!frontendConfig.isValid) {
    return <ConfigurationErrorScreen config={frontendConfig} />;
  }

  // 2. Scenario B: Platform Admin Mode
  if (frontendConfig.mode === "platform_admin") {
    let platformContact = null;
    try {
      const platformProfile = await getPlatformCompanyPublicProfile();
      platformContact = toFooterContact(platformProfile, false);
    } catch {
      platformContact = null;
    }
    return <PlatformAdminLayout companyContact={platformContact}>{children}</PlatformAdminLayout>;
  }

  // 3. Scenario A: Institution Mode (or legacy fallback)
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host") ?? "";
  let tenant = null;
  let institutionNavItems: PublicInstitutionNavItem[] = [];
  let brand: PublicNavbarBrand = {
    name: "EduBird",
    logoUrl: "/icons/edubird.webp",
    isInstitution: false,
  };

  const configuredInstId = frontendConfig.institutionId;

  try {
    tenant = await getInstitutionTenantByHost(db, host);
    if (!tenant && configuredInstId) {
      tenant = {
        institution_id: configuredInstId,
        institution_name: "Institution",
        institution_slug: null,
        domain: host || null,
        is_primary: true,
        config: {},
      };
    }
    if (tenant) {
      institutionNavItems = await getPublicInstitutionNavItems(tenant, host);
      brand = await getPublicNavbarBrand(tenant);
    }
  } catch {
    tenant = null;
    institutionNavItems = [];
    brand = {
      name: "EduBird",
      logoUrl: "/icons/edubird.webp",
      isInstitution: false,
    };
  }

  let footerCompanyContact = null;
  const isBusinessMode = frontendConfig.mode === "business";
  try {
    const profile = await getCurrentPublicInstitutionProfile(host);
    footerCompanyContact = toFooterContact(profile, isBusinessMode, {
      name: brand?.name,
      logoUrl: brand?.logoUrl,
      id: configuredInstId,
    });
  } catch {
    footerCompanyContact = isBusinessMode
      ? {
          isBusinessMode: true,
          businessId: configuredInstId ?? null,
          brandName: brand?.name || null,
          logoUrl: brand?.logoUrl || null,
        }
      : null;
  }

  return (
    <div className="min-h-screen bg-background flex flex-col w-full overflow-x-clip">
      <LeadTrackerProvider>
        <Suspense fallback={<div className="h-16 w-full bg-white border-b border-gray-100" />}>
          <PublicNavbar
            brand={brand}
            showInstitutesLink={!tenant}
            institutionNavItems={institutionNavItems}
            configuredInstitutionId={configuredInstId}
            isBusinessMode={frontendConfig.mode === "business"}
          />
        </Suspense>
        <main className="public-main-shell flex-1 w-full min-w-0">{children}</main>
        <ActiveModeFilterSheet />
        <PublicFooter configuredInstitutionId={configuredInstId} companyContact={footerCompanyContact} />
      </LeadTrackerProvider>
    </div>
  );
}
