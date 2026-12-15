"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/store";
import { hasRegisteredBusinessOrProfessional, isPlatformAdminUser } from "@/lib/auth/permissions";
import { AdminFavoritesView } from "@/components/admin/admin-favorites-view";
import { CustomerFavoritesView } from "@/components/customer/customer-favorites-view";

export default function FavoritesPage() {
  const pathname = usePathname();
  const { user } = useAuthStore();
  const isPlatformAdmin = isPlatformAdminUser(user);
  const roleCodes = Array.isArray(user?.role_codes) ? user.role_codes.map((r) => String(r).toLowerCase()) : [];
  const primaryRole = String(user?.primary_role || "").toLowerCase();

  const isPersonalConsumer =
    !isPlatformAdmin &&
    !pathname?.startsWith("/platformadmin") &&
    !hasRegisteredBusinessOrProfessional(user) &&
    (roleCodes.includes("customer") ||
      roleCodes.includes("consumer") ||
      roleCodes.includes("client") ||
      roleCodes.includes("student") ||
      roleCodes.includes("parent") ||
      primaryRole === "customer" ||
      primaryRole === "consumer" ||
      primaryRole === "client" ||
      primaryRole === "student" ||
      primaryRole === "parent") &&
    !roleCodes.some((r) =>
      ["business_owner", "institution_admin", "hr_manager", "finance_manager", "sales_manager", "admin", "staff"].includes(r)
    );

  if (isPersonalConsumer) {
    return <CustomerFavoritesView />;
  }

  return <AdminFavoritesView />;
}
