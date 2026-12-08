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
    <div className="min-h-screen bg-background flex flex-col justify-between w-full overflow-x-clip selection:bg-primary/20 selection:text-primary">
      <PlatformAdminHeader />
      <main className="public-main-shell flex-1 flex flex-col w-full min-w-0">{children}</main>
      <PlatformAdminFooter companyContact={companyContact} />
    </div>
  );
}

