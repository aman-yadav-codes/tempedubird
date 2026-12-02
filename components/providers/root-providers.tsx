"use client";

import { ReactNode, Suspense } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/components/providers/auth-provider";
import { GlobalAuthModal } from "@/components/auth/global-auth-modal";
import { HelpCommandDialog } from "@/components/help/help-command-dialog";
import { AnalyticsTracker } from "@/components/shared/analytics-tracker";
import { PrivacyConsentBanner } from "@/components/public/privacy-consent-banner";

interface RootProvidersProps {
    children: ReactNode;
}

export function RootProviders({ children }: RootProvidersProps) {
    return (
        <TooltipProvider>
            <AuthProvider>
                {children}
                <Suspense fallback={null}>
                    <AnalyticsTracker />
                    <PrivacyConsentBanner />
                </Suspense>
                <HelpCommandDialog />
                <GlobalAuthModal />
                <Toaster />
            </AuthProvider>
        </TooltipProvider>
    );
}
