"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useAuthStore } from "@/store";
import { useActiveInstitution } from "@/hooks/use-active-institution";
import { isStaffUser, isInstitutionAdminUser } from "@/lib/auth/permissions";

export function AddBusinessProfileButton() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, accessToken } = useAuthStore();
  const { activeInstitution, institutions } = useActiveInstitution();
  const [dbProfileCount, setDbProfileCount] = useState<number | null>(null);

  const isPlatformAdmin = Boolean(
    user?.role_codes?.includes("platform_admin") ||
    user?.role_codes?.includes("super_admin") ||
    user?.is_super_admin ||
    pathname?.startsWith("/platformadmin")
  );

  // Check backend for existing owned business or professional profile
  useEffect(() => {
    if (!user || isPlatformAdmin) return;
    let isCancelled = false;
    fetch("/api/admin/institutions/create-business?summary=1", {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isCancelled && data?.userProfileCount != null) {
          setDbProfileCount(data.userProfileCount);
        }
      })
      .catch(() => { });
    return () => {
      isCancelled = true;
    };
  }, [user, accessToken, isPlatformAdmin]);

  // Platform Admin CANNOT add business or professional accounts and should never see this button
  if (!user || isPlatformAdmin) {
    return null;
  }

  // Rule 1: Internal staff who do not hold a client/customer/consumer/patient/student portal role cannot add business profiles
  if (isStaffUser(user)) {
    return null;
  }

  // Rule 2: Hide once THIS user has created/owns their own business or professional profile.
  // Memberships as client / customer / consumer / patient / student in another org do NOT hide List Business.
  const hasExistingProfile = Boolean(
    isInstitutionAdminUser(user) ||
    user.has_business_profile ||
    user.has_professional_profile ||
    (dbProfileCount !== null && dbProfileCount > 0)
  );

  if (hasExistingProfile) {
    return null;
  }

  const hasNoInstitution = !activeInstitution && institutions.length === 0;

  return (
    <>
      <div className="w-px h-5 bg-border/60 hidden sm:block" />
      <Button
        type="button"
        variant={hasNoInstitution ? "default" : "outline"}
        size="sm"
        onClick={() => router.push("/workspace/company?tab=contact-branches&mode=create")}
        className={`h-8 gap-1.5 text-xs font-semibold cursor-pointer shadow-2xs transition-all ${hasNoInstitution
            ? "bg-primary text-primary-foreground hover:bg-primary/90 animate-pulse sm:animate-none"
            : "border-dashed border-primary/40 text-primary hover:bg-primary/10 hover:border-primary"
          }`}
        title="List Business / Add Business or Professional Profile"
      >
        <Plus className="size-3.5 shrink-0" />
        <span className="hidden md:inline">List Business</span>
        <span className="md:hidden">List Business</span>
      </Button>
    </>
  );
}

