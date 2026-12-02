"use client";

import { PlatformAdminFooter, type FooterCompanyContact } from "@/components/platform-admin/platform-admin-footer";

/**
 * PublicFooter - Unified footer rendering the modern 143Panda responsive footer
 * with App download banner, community stats counter, newsletter subscribe form,
 * 5-column mega navigation, and operational status bar.
 */
export function PublicFooter({
  configuredInstitutionId,
  companyContact,
}: {
  configuredInstitutionId?: number | null;
  companyContact?: FooterCompanyContact | null;
} = {}) {
  const mergedContact = companyContact
    ? {
        ...companyContact,
        businessId: companyContact.businessId ?? configuredInstitutionId ?? null,
      }
    : undefined;
  return <PlatformAdminFooter companyContact={mergedContact} />;
}
