"use client";

import { ReactNode } from "react";
import { PlatformAdminHeader } from "@/components/platform-admin/platform-admin-header";
import { PlatformAdminFooter, type FooterCompanyContact } from "@/components/platform-admin/platform-admin-footer";

export function PlatformAdminLayout({
  children,
  companyContact,
}: {
  children: ReactNode;
  companyContact?: FooterCompanyContact | null;
}) {
  return (
    <div className="min-h-screen bg-background flex flex-col justify-between selection:bg-primary/20 selection:text-primary">
      <PlatformAdminHeader />
      <main className="flex-1 flex flex-col">{children}</main>
      <PlatformAdminFooter companyContact={companyContact} />
    </div>
  );
}

