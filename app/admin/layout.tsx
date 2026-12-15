"use client";

import "./admin-globals.css";

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { useUIStore, useAuthStore, useCartStore } from "@/store";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AdminGuard, AdminReadOnlyBanner } from "@/components/admin-guard";
import { Search, ShoppingCart } from "lucide-react";
import { CartDrawer } from "@/components/checkout/cart-drawer";
import { AdminSearchDialog } from "@/components/admin-search-dialog";
import { DashboardCountryLocationControls } from "@/components/dashboard/dashboard-country-location-controls";
import { WorkChatCenter } from "@/components/operations/work-chat-center";
import { AdminUserProfileMenu } from "@/components/admin-user-profile-menu";
import { AdminNotificationCenter } from "@/components/admin-notification-center";
import { AdminAcademicSessionSelector } from "@/components/admin-academic-session-selector";
import { AdminActiveTaskWidget } from "@/components/admin-active-task-widget";
import { AddBusinessProfileButton } from "@/components/business/add-business-profile-button";
import { AdminStorefrontHeaderButton } from "@/components/business/admin-storefront-header-button";
import { AdminFetchScope } from "@/components/admin-fetch-scope";
import { InstitutionSubscriptionGate } from "@/components/institution-subscription-gate";
import { TenantDeploymentScope } from "@/components/tenant-deployment-scope";
import { toCanonicalAdminPath } from "@/lib/auth/role-routes";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { isWorkChatAllowed } from "@/lib/auth/work-chat-access";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const canonicalPathname = toCanonicalAdminPath(pathname);
  const isWorkChatRoute =
    canonicalPathname === "/admin/operations/work-chat" ||
    canonicalPathname === "/admin/work-chat";
  const { user } = useAuthStore();
  const isPlatformAdminPortal = Boolean(
    pathname?.startsWith("/platformadmin") || isPlatformAdminUser(user)
  );
  const isCustomer = Boolean(
    pathname?.startsWith('/customer') ||
    (
      !pathname?.startsWith('/client') &&
      (Array.isArray((user as any)?.role_codes)
        ? (user as any).role_codes.some((r: string) => String(r).toLowerCase() === "customer") &&
          !(user as any).role_codes.some((r: string) => ["platform_admin", "superadmin", "super_admin", "admin", "platformadmin", "institution_admin", "head_of_operations", "staff", "teacher", "faculty", "client"].includes(String(r).toLowerCase())) &&
          !((user as any)?.memberships ?? []).some((m: any) => String(m?.role_code ?? "").toLowerCase() === "client")
        : ((user as any)?.role === "customer" || (user as any)?.primary_role === "customer") &&
          String((user as any)?.primary_role ?? "").toLowerCase() !== "client")
    )
  );
  const isBusinessContext = Boolean(
    pathname?.startsWith('/workspace') ||
    pathname?.startsWith('/admin/company') ||
    user?.has_business_profile ||
    user?.has_professional_profile ||
    user?.primary_role === 'business_owner' ||
    user?.primary_role === 'professional' ||
    user?.role_codes?.includes('business_owner') ||
    user?.role_codes?.includes('professional')
  );
  const showActiveTaskWidget = !isCustomer && !pathname?.startsWith("/platformadmin");
  const { sidebarOpen, setSidebarOpen } = useUIStore();
  const { getTotalCount, toggleCart } = useCartStore();
  const [mounted, setMounted] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const cartCount = mounted ? getTotalCount() : 0;
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") {
      return "light";
    }

    const storedTheme =
      window.localStorage.getItem("app-theme") ||
      window.localStorage.getItem("admin-theme") ||
      window.localStorage.getItem("public-theme");
    if (storedTheme === "light" || storedTheme === "dark") {
      return storedTheme;
    }

    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.dataset.themeScope = "admin";
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
    window.localStorage.setItem("app-theme", theme);
    window.localStorage.setItem("admin-theme", theme);
    window.localStorage.setItem("public-theme", theme);
    window.dispatchEvent(new Event("app-theme-change"));
    window.dispatchEvent(new Event("public-theme-change"));
  }, [theme]);

  return (
    <AdminGuard>
      <div
        className={`admin-theme ${theme === "dark" ? "dark" : ""} ${
          isWorkChatRoute ? "h-dvh overflow-hidden" : "min-h-screen"
        } bg-background text-foreground`}
        style={{ colorScheme: theme }}
      >
        <SidebarProvider
          open={sidebarOpen}
          onOpenChange={setSidebarOpen}
          className={isWorkChatRoute ? "!h-dvh !min-h-0 overflow-hidden" : undefined}
        >
          <TenantDeploymentScope />
          <AdminFetchScope />
          <InstitutionSubscriptionGate />
          <AppSidebar />
          <div
            className={`flex flex-1 flex-col min-w-0 w-full ${
              isWorkChatRoute ? "h-dvh min-h-0 overflow-hidden" : "min-h-screen overflow-x-clip"
            }`}
          >
            <div className="sticky top-0 z-40 w-full bg-background/95 backdrop-blur-md shadow-2xs">
              <header className="flex h-14 sm:h-16 items-center border-b border-border/80 px-2.5 sm:px-4 gap-2 sm:gap-3">
              <SidebarTrigger className="-ml-1 text-muted-foreground hover:text-foreground" />
              {!isBusinessContext && !isCustomer && (
                <>
                  <div className="w-px h-5 bg-border/60" />
                  <AdminAcademicSessionSelector />
                </>
              )}
              <AddBusinessProfileButton />

              {showActiveTaskWidget && (
                <div className="hidden md:flex items-center min-w-0 flex-1">
                  <AdminActiveTaskWidget />
                </div>
              )}

              <div className="ml-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Country & Location Selectors */}
                <DashboardCountryLocationControls />

                {/* Home-Style Marketplace Search */}
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  title="Search marketplace (Ctrl+K)"
                  aria-label="Search marketplace"
                  className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                >
                  <Search className="size-4" />
                </button>

                {/* Real-Time Work Chat (Business/Workspace/Consumer only, hidden on Platform Admin side) */}
                {!isPlatformAdminPortal && isWorkChatAllowed(user, pathname) && <WorkChatCenter />}

                {/* Cart Option (hidden on Platform Admin side) */}
                {!isPlatformAdminPortal && (
                  <button
                    type="button"
                    onClick={toggleCart}
                    title="Shopping Cart"
                    aria-label="Shopping Cart"
                    className="relative p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                  >
                    <ShoppingCart className="size-4" />
                    {cartCount > 0 && (
                      <span className="absolute -top-1 -right-1 bg-primary text-white text-[10px] font-bold size-4 rounded-full flex items-center justify-center animate-in zoom-in-50">
                        {cartCount}
                      </span>
                    )}
                  </button>
                )}

                {/* Notification Option */}
                <AdminNotificationCenter />

                {/* User Profile Menu */}
                <AdminUserProfileMenu />
              </div>
            </header>
            {showActiveTaskWidget && (
              <div className="md:hidden border-b border-border/70 px-2.5 py-1.5 w-full">
                <AdminActiveTaskWidget />
              </div>
            )}
            <AdminReadOnlyBanner />
            </div>
            <main
              className={
                isWorkChatRoute
                  ? "flex-1 min-h-0 overflow-hidden p-0 min-w-0 w-full flex flex-col"
                  : "admin-main-shell flex-1 min-w-0 w-full p-2.5 sm:p-4 lg:p-5"
              }
            >
              {children}
            </main>
            <AdminSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
            {!isPlatformAdminPortal && <CartDrawer />}
          </div>
        </SidebarProvider>
      </div>
    </AdminGuard>
  );
}

