"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/store";
import { useActiveInstitution } from "@/hooks/use-active-institution";
import { isInstitutionAdminUser } from "@/lib/auth/permissions";
import { Button } from "@/components/ui/button";
import { Store, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

interface AdminStorefrontHeaderButtonProps {
  className?: string;
  showDivider?: boolean;
  variant?: "header" | "sidebar";
}

export function AdminStorefrontHeaderButton({
  className,
  showDivider = true,
  variant = "header",
}: AdminStorefrontHeaderButtonProps = {}) {
  const pathname = usePathname();
  const { user, accessToken } = useAuthStore();
  const { activeInstitution } = useActiveInstitution();
  const instId = activeInstitution?.id;
  const [ownedProfileCount, setOwnedProfileCount] = useState<number | null>(null);

  const [directUrl, setDirectUrl] = useState<string>(() => {
    const initial = activeInstitution?.storefrontUrl;
    if (initial && !initial.startsWith("/institutes/")) return initial;
    if (typeof window !== "undefined" && instId) {
      try {
        const cached = localStorage.getItem(`edubird.storefrontUrl.${instId}`);
        if (cached && !cached.startsWith("/institutes/")) return cached;
      } catch {}
    }
    return initial || "";
  });

  // Keep in sync with activeInstitution & refresh resolved URL whenever instId changes
  useEffect(() => {
    const instUrl = activeInstitution?.storefrontUrl;
    if (instUrl && !instUrl.startsWith("/institutes/")) {
      setDirectUrl(instUrl);
      if (instId) {
        try {
          localStorage.setItem(`edubird.storefrontUrl.${instId}`, instUrl);
        } catch {}
      }
      return;
    }

    if (!instId) return;

    let cancelled = false;
    fetch(`/api/public/storefront/resolve?institutionId=${instId}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data?.url) {
          setDirectUrl(data.url);
          try {
            localStorage.setItem(`edubird.storefrontUrl.${instId}`, data.url);
          } catch {}
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeInstitution?.storefrontUrl, instId]);

  const isPlatformAdmin = Boolean(
    user?.role_codes?.includes("platform_admin") ||
    user?.role_codes?.includes("super_admin") ||
    user?.is_super_admin ||
    pathname?.startsWith("/platformadmin")
  );

  const hasExplicitOwnedProfile = Boolean(
    isInstitutionAdminUser(user) ||
    user?.has_business_profile ||
    user?.has_professional_profile
  );

  useEffect(() => {
    if (!user || isPlatformAdmin || hasExplicitOwnedProfile) return;
    let cancelled = false;
    fetch("/api/admin/institutions/create-business?summary=1", {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.userProfileCount != null) {
          setOwnedProfileCount(Number(data.userProfileCount) || 0);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, accessToken, isPlatformAdmin, hasExplicitOwnedProfile]);

  if (!user || isPlatformAdmin) return null;

  // Rule: Do not show Store Front button unless user has actually created/owns a business or professional profile
  const hasBusiness = Boolean(
    hasExplicitOwnedProfile ||
    (ownedProfileCount !== null && ownedProfileCount > 0)
  );

  if (!hasBusiness) return null;

  const effectiveHref = directUrl || (activeInstitution?.slug ? `/business/${activeInstitution.slug}` : "");

  const handleClick = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (effectiveHref) {
      // Direct destination link already present, let standard anchor target="_blank" handle it
      return;
    }

    e.preventDefault();
    try {
      const targetQuery = instId ? `?institutionId=${instId}` : "";
      const res = await fetch(`/api/public/storefront/resolve${targetQuery}`);
      const data = await res.json();
      const dest = data?.url || "/explore";
      if (instId) {
        try {
          localStorage.setItem(`edubird.storefrontUrl.${instId}`, dest);
        } catch {}
      }
      setDirectUrl(dest);
      window.open(dest, "_blank");
    } catch {
      window.open("/explore", "_blank");
    }
  };

  if (variant === "sidebar") {
    return (
      <Button
        size="sm"
        variant="secondary"
        asChild
        className={cn(
          "w-full justify-between h-9 px-3 text-xs font-bold bg-white text-slate-900 hover:bg-slate-100 shadow-sm border border-slate-200/90 transition-colors cursor-pointer rounded-xl",
          className
        )}
        title="Open Live Public Store Front"
      >
        <a
          href={effectiveHref || "#"}
          onClick={handleClick}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between w-full"
        >
          <span className="flex items-center gap-2">
            <Store className="size-4 text-primary shrink-0" />
            <span className="font-bold text-slate-900">Store Front</span>
          </span>
          <ExternalLink className="size-3.5 text-muted-foreground shrink-0" />
        </a>
      </Button>
    );
  }

  return (
    <div className={cn("hidden md:flex items-center", className)}>
      {showDivider && <div className="w-px h-5 bg-border/60 mr-3" />}
      <Button
        size="sm"
        variant="outline"
        asChild
        className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold border-primary/30 text-primary hover:bg-primary/10 hover:text-primary transition-colors cursor-pointer shadow-2xs"
        title="Open Live Public Store Front"
      >
        <a
          href={effectiveHref || "#"}
          onClick={handleClick}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Store className="size-3.5" />
          <span>Store Front</span>
          <ExternalLink className="size-3 opacity-60" />
        </a>
      </Button>
    </div>
  );
}
