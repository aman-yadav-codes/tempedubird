"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  acceptAnalyticsConsent,
  CONSENT_CHANGE_EVENT,
  dismissConsentForSession,
  getStoredConsent,
  isPopupDismissedForSession,
  OPEN_PRIVACY_PREFERENCES_EVENT,
  withdrawAnalyticsConsent,
  type ConsentRecord,
} from "@/lib/privacy/consent";

const INTERNAL_PORTAL_PREFIXES = [
  "/admin",
  "/platformadmin",
  "/workspace",
  "/instituteadmin",
  "/staff",
];

export function PrivacyConsentBanner() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [currentConsent, setCurrentConsent] = useState<ConsentRecord | null>(null);

  const isInternalPortal = Boolean(
    pathname && INTERNAL_PORTAL_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );

  useEffect(() => {
    const syncState = () => {
      const stored = getStoredConsent();
      setCurrentConsent(stored);
      if (isInternalPortal) {
        setVisible(false);
        return;
      }
      if (!stored && !isPopupDismissedForSession()) {
        setVisible(true);
      } else {
        setVisible(false);
      }
    };

    const timer = window.setTimeout(syncState, 0);

    const handleOpenRequest = () => {
      setCurrentConsent(getStoredConsent());
      setVisible(true);
    };

    const handleConsentChange = () => {
      setCurrentConsent(getStoredConsent());
    };

    window.addEventListener(OPEN_PRIVACY_PREFERENCES_EVENT, handleOpenRequest);
    window.addEventListener(CONSENT_CHANGE_EVENT, handleConsentChange);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(OPEN_PRIVACY_PREFERENCES_EVENT, handleOpenRequest);
      window.removeEventListener(CONSENT_CHANGE_EVENT, handleConsentChange);
    };
  }, [isInternalPortal]);

  if (!visible) return null;

  const handleAccept = () => {
    const saved = acceptAnalyticsConsent();
    setCurrentConsent(saved);
    setVisible(false);
  };

  const handleWithdraw = () => {
    const saved = withdrawAnalyticsConsent();
    setCurrentConsent(saved);
    setVisible(false);
  };

  const handleClose = () => {
    dismissConsentForSession();
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="panda-privacy-consent-heading"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-4xl pointer-events-auto"
    >
      <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl shadow-slate-900/10 p-5 sm:p-6">
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="size-8 rounded-lg bg-blue-50 border border-blue-100 text-[#0070f3] flex items-center justify-center shrink-0">
                  <ShieldCheck className="size-4" />
                </div>
                <h2
                  id="panda-privacy-consent-heading"
                  className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900"
                >
                  Privacy &amp; Analytics Preferences
                </h2>
                {currentConsent?.status === "accepted" && (
                  <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold shadow-none">
                    Analytics Accepted
                  </Badge>
                )}
                {currentConsent?.status === "withdrawn" && (
                  <Badge className="bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold shadow-none">
                    Consent Withdrawn
                  </Badge>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close privacy preferences"
              className="text-slate-400 hover:text-slate-700 p-1 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <X className="size-4" />
            </button>
          </div>

          <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
            To help us improve 143 Panda, we collect information about how you use our website,
            including your browsing activity, searches, interactions, device information and
            approximate location. We may use this information to understand visitor behaviour,
            improve our services, analyse website performance and personalise your experience.
            Your data may also be used for analytics and marketing purposes where permitted. You
            can change or withdraw your consent at any time.{" "}
            <Link
              href="/privacy"
              className="font-semibold text-[#0070f3] hover:text-blue-700 underline underline-offset-2"
            >
              Privacy Information
            </Link>
          </p>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClose}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              Close
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleWithdraw}
              className="text-xs font-semibold border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 rounded-xl h-9 px-4 cursor-pointer"
            >
              Withdraw Consent
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleAccept}
              className="text-xs font-bold bg-[#0070f3] hover:bg-blue-600 text-white rounded-xl h-9 px-5 shadow-xs cursor-pointer"
            >
              Accept Analytics
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
