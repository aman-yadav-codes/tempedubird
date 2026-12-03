"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { HelpCircle, MessageSquareWarning } from "lucide-react";

import InstitutionComplaintsPage from "@/app/admin/institution/complaints/page";
import SupportPage from "@/app/admin/support/page";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type UnifiedQueriesComplaintsViewProps = {
  defaultTab?: "queries" | "complaints";
};

function UnifiedQueriesComplaintsInner({
  defaultTab = "complaints",
}: UnifiedQueriesComplaintsViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab")?.toLowerCase();
  const activeTab: "queries" | "complaints" =
    tabParam === "queries" || tabParam === "complaints" ? tabParam : defaultTab;

  const handleTabChange = (nextTab: string) => {
    const validTab: "queries" | "complaints" =
      nextTab === "queries" ? "queries" : "complaints";
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", validTab);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border/60 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <MessageSquareWarning className="size-6 text-primary" />
            Queries &amp; Complaints
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Raise and manage support queries, helpdesk tickets, and formal complaints from one place.
          </p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={handleTabChange}
          className="w-auto"
        >
          <TabsList className="bg-muted/70 p-1 rounded-xl">
            <TabsTrigger value="complaints" className="gap-1.5 text-xs font-semibold">
              <MessageSquareWarning className="size-3.5" />
              Complaints
            </TabsTrigger>
            <TabsTrigger value="queries" className="gap-1.5 text-xs font-semibold">
              <HelpCircle className="size-3.5" />
              Queries &amp; Support
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsContent value="complaints" className="mt-0">
          <InstitutionComplaintsPage />
        </TabsContent>
        <TabsContent value="queries" className="mt-0">
          <SupportPage />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/**
 * Combined Queries & Complaints portal used across staff, admin, and student workspaces.
 */
export function UnifiedQueriesComplaintsView(
  props: UnifiedQueriesComplaintsViewProps
) {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading Queries &amp; Complaints...</div>}>
      <UnifiedQueriesComplaintsInner {...props} />
    </Suspense>
  );
}
