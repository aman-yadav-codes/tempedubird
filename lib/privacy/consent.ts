export const PRIVACY_POLICY_VERSION = "2026-12-01";
export const CONSENT_STORAGE_KEY = "panda_analytics_consent";
export const CONSENT_COOKIE_NAME = "panda_analytics_consent";
export const CONSENT_SESSION_DISMISS_KEY = "panda_analytics_consent_session_dismissed";

export const CONSENT_CHANGE_EVENT = "panda-consent-change";
export const OPEN_PRIVACY_PREFERENCES_EVENT = "panda-open-privacy-preferences";

// Non-essential analytics/tracking storage & cookie keys cleared on withdrawal
const NON_ESSENTIAL_STORAGE_KEYS = [
  "edubird_anon_id",
  "visitor_tracking_token",
  "visitor_tracking_utm",
  "visitor_first_page_url",
];
const NON_ESSENTIAL_COOKIE_NAMES = ["edubird_anon_id"];

export type ConsentStatus = "accepted" | "withdrawn";

export interface ConsentRecord {
  status: ConsentStatus;
  timestamp: string;
  policyVersion: string;
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  try {
    const cookies = document.cookie ? document.cookie.split(";") : [];
    const target = `${name}=`;
    for (const raw of cookies) {
      const trimmed = raw.trim();
      if (trimmed.startsWith(target)) {
        return decodeURIComponent(trimmed.slice(target.length));
      }
    }
    return null;
  } catch {
    return null;
  }
}

function writeEssentialConsentCookie(record: ConsentRecord) {
  if (typeof document === "undefined") return;
  try {
    const encoded = encodeURIComponent(JSON.stringify(record));
    // Keep strictly separate essential consent preference cookie (1 year)
    document.cookie = `${CONSENT_COOKIE_NAME}=${encoded}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignore cookie errors
  }
}

function clearNonEssentialTrackingArtifacts() {
  if (typeof window === "undefined") return;
  try {
    for (const key of NON_ESSENTIAL_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
  if (typeof document !== "undefined") {
    for (const cookieName of NON_ESSENTIAL_COOKIE_NAMES) {
      document.cookie = `${cookieName}=; path=/; max-age=0; SameSite=Lax`;
    }
  }
}

function parseConsentPayload(raw: string | null): ConsentRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentRecord>;
    if (
      (parsed.status === "accepted" || parsed.status === "withdrawn") &&
      typeof parsed.timestamp === "string" &&
      typeof parsed.policyVersion === "string"
    ) {
      return {
        status: parsed.status,
        timestamp: parsed.timestamp,
        policyVersion: parsed.policyVersion,
      };
    }
  } catch {
    // Ignore malformed JSON
  }
  return null;
}

/**
 * Retrieve stored consent matching the active privacy policy version.
 * Returns null if unset or if the privacy policy version has changed.
 */
export function getStoredConsent(): ConsentRecord | null {
  if (typeof window === "undefined") return null;

  let record: ConsentRecord | null = null;
  try {
    record = parseConsentPayload(localStorage.getItem(CONSENT_STORAGE_KEY));
  } catch {
    record = null;
  }

  if (!record) {
    record = parseConsentPayload(readCookie(CONSENT_COOKIE_NAME));
    if (record) {
      try {
        localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
      } catch {
        // Ignore storage sync failure
      }
    }
  }

  if (!record || record.policyVersion !== PRIVACY_POLICY_VERSION) {
    return null;
  }

  return record;
}

export function hasAnalyticsConsent(): boolean {
  const record = getStoredConsent();
  return record?.status === "accepted";
}

export function isPopupDismissedForSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(CONSENT_SESSION_DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function emitConsentChange(record: ConsentRecord | null) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(CONSENT_CHANGE_EVENT, {
      detail: {
        status: record?.status ?? "unset",
        record,
      },
    })
  );
}

export function acceptAnalyticsConsent(): ConsentRecord {
  const record: ConsentRecord = {
    status: "accepted",
    timestamp: new Date().toISOString(),
    policyVersion: PRIVACY_POLICY_VERSION,
  };
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
    sessionStorage.removeItem(CONSENT_SESSION_DISMISS_KEY);
  } catch {
    // Ignore storage errors
  }
  writeEssentialConsentCookie(record);
  emitConsentChange(record);
  return record;
}

export function withdrawAnalyticsConsent(): ConsentRecord {
  const record: ConsentRecord = {
    status: "withdrawn",
    timestamp: new Date().toISOString(),
    policyVersion: PRIVACY_POLICY_VERSION,
  };
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
    sessionStorage.removeItem(CONSENT_SESSION_DISMISS_KEY);
  } catch {
    // Ignore storage errors
  }
  writeEssentialConsentCookie(record);
  clearNonEssentialTrackingArtifacts();
  emitConsentChange(record);
  return record;
}

export function dismissConsentForSession(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(CONSENT_SESSION_DISMISS_KEY, "1");
  } catch {
    // Ignore sessionStorage errors
  }
  emitConsentChange(getStoredConsent());
}

export function openPrivacyPreferences(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_PRIVACY_PREFERENCES_EVENT));
}
