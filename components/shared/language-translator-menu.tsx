"use client";

import React, { useEffect, useState } from "react";
import { Check, ChevronDown, Languages } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface SiteLanguageOption {
  code: string;
  shortCode: string;
  name: string;
  nativeName: string;
  isDefault?: boolean;
}

export const SITE_LANGUAGES: SiteLanguageOption[] = [
  { code: "en", shortCode: "EN", name: "English", nativeName: "English (Default)", isDefault: true },
  { code: "hi", shortCode: "HI", name: "Hindi", nativeName: "हिन्दी" },
  { code: "fr", shortCode: "FR", name: "French", nativeName: "Français" },
  { code: "de", shortCode: "DE", name: "German", nativeName: "Deutsch" },
  { code: "it", shortCode: "IT", name: "Italian", nativeName: "Italiano" },
  { code: "ar", shortCode: "AR", name: "Arabic", nativeName: "العربية" },
  { code: "tr", shortCode: "TR", name: "Turkish", nativeName: "Türkçe" },
  { code: "zh-CN", shortCode: "ZH", name: "Chinese", nativeName: "中文" },
];

const STORAGE_KEY_LANG = "143panda_site_language";
const LANG_CHANGE_EVENT = "143panda-language-change";

function readGoogTransCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  if (!match) return null;
  const parts = decodeURIComponent(match[1]).split("/");
  const target = parts[parts.length - 1];
  return target && SITE_LANGUAGES.some((l) => l.code === target) ? target : null;
}

function writeGoogTransCookie(langCode: string) {
  if (typeof document === "undefined") return;
  const host = window.location.hostname;
  const hostParts = host.split(".");
  const rootDomain = hostParts.length >= 2 ? hostParts.slice(-2).join(".") : "";
  if (langCode === "en") {
    document.cookie = "googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
    if (host && host !== "localhost") {
      document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=${host};`;
      document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=.${host};`;
    }
    if (rootDomain && rootDomain !== "localhost") {
      document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=.${rootDomain};`;
    }
    return;
  }
  const val = `/en/${langCode}`;
  document.cookie = `googtrans=${val}; path=/; SameSite=Lax`;
  if (host && host !== "localhost") {
    document.cookie = `googtrans=${val}; path=/; domain=${host}; SameSite=Lax`;
    document.cookie = `googtrans=${val}; path=/; domain=.${host}; SameSite=Lax`;
  }
  if (rootDomain && rootDomain !== "localhost") {
    document.cookie = `googtrans=${val}; path=/; domain=.${rootDomain}; SameSite=Lax`;
  }
}

function applyGoogleTranslateCombo(langCode: string): boolean {
  if (typeof document === "undefined") return false;
  const select = document.querySelector<HTMLSelectElement>("select.goog-te-combo");
  if (!select || select.options.length === 0) return false;
  select.value = langCode === "en" ? "" : langCode;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  select.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

function hideGoogleTranslateBanner() {
  if (typeof document === "undefined") return;
  document.documentElement.style.top = "0px";
  document.body.style.top = "0px";
  document.body.style.marginTop = "0px";
  const bannerNodes = document.querySelectorAll<HTMLElement>(
    'body > .skiptranslate:not(#google_translate_element), body > iframe.skiptranslate, iframe.goog-te-banner-frame, iframe[id$=".container"]'
  );
  bannerNodes.forEach((el) => {
    el.style.display = "none";
    el.style.visibility = "hidden";
    el.style.height = "0px";
  });
}

interface LanguageTranslatorMenuProps {
  compactOnMobile?: boolean;
  align?: "start" | "center" | "end";
  variant?: "dropdown" | "select";
}

export function LanguageTranslatorMenu({
  compactOnMobile = false,
  align = "end",
  variant = "dropdown",
}: LanguageTranslatorMenuProps) {
  const [selectedCode, setSelectedCode] = useState<string>("en");
  const [mounted, setMounted] = useState(false);

  // Sync saved language & initialize hidden Google Translate widget once per page
  useEffect(() => {
    setMounted(true);
    try {
      const cookieLang = readGoogTransCookie();
      const storedLang = localStorage.getItem(STORAGE_KEY_LANG);
      const initial =
        cookieLang ||
        (storedLang && SITE_LANGUAGES.some((l) => l.code === storedLang) ? storedLang : "en");
      setSelectedCode(initial);
      if (typeof document !== "undefined") {
        document.documentElement.lang = initial;
      }
      if (initial !== "en") {
        writeGoogTransCookie(initial);
      }
    } catch {
      // ignore storage errors
    }

    // Load Google Translate script once globally
    if (typeof window !== "undefined") {
      const w = window as any;
      if (!document.getElementById("google_translate_element")) {
        const container = document.createElement("div");
        container.id = "google_translate_element";
        container.style.position = "fixed";
        container.style.left = "-9999px";
        container.style.top = "-9999px";
        container.style.opacity = "0";
        container.style.pointerEvents = "none";
        container.setAttribute("aria-hidden", "true");
        document.body.appendChild(container);
      }
      if (!w.googleTranslateElementInit) {
        w.googleTranslateElementInit = () => {
          if (!w.google?.translate?.TranslateElement) return;
          new w.google.translate.TranslateElement(
            {
              pageLanguage: "en",
              includedLanguages: SITE_LANGUAGES.map((l) => l.code).join(","),
              autoDisplay: false,
            },
            "google_translate_element"
          );
          const pending = localStorage.getItem(STORAGE_KEY_LANG);
          if (pending && pending !== "en") {
            setTimeout(() => applyGoogleTranslateCombo(pending), 350);
          }
        };
      }
      if (!document.getElementById("google-translate-script")) {
        const script = document.createElement("script");
        script.id = "google-translate-script";
        script.src =
          "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
        script.async = true;
        document.body.appendChild(script);
      }
    }

    // Observe & hide Google Translate's injected top banner bar so navbar never gets covered
    hideGoogleTranslateBanner();
    const observer =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => hideGoogleTranslateBanner())
        : null;
    if (observer && typeof document !== "undefined") {
      observer.observe(document.body, {
        childList: true,
        attributes: true,
        attributeFilter: ["style", "class"],
      });
    }

    const handleSync = (e: any) => {
      if (e?.detail?.code) {
        setSelectedCode(e.detail.code);
      }
    };
    window.addEventListener(LANG_CHANGE_EVENT, handleSync);
    return () => {
      observer?.disconnect();
      window.removeEventListener(LANG_CHANGE_EVENT, handleSync);
    };
  }, []);

  const handleSelectLanguage = (lang: SiteLanguageOption) => {
    setSelectedCode(lang.code);
    try {
      localStorage.setItem(STORAGE_KEY_LANG, lang.code);
      writeGoogTransCookie(lang.code);
      if (typeof document !== "undefined") {
        document.documentElement.lang = lang.code;
      }
      window.dispatchEvent(new CustomEvent(LANG_CHANGE_EVENT, { detail: { code: lang.code } }));
    } catch {
      // ignore storage errors
    }

    if (lang.code === "en") {
      // Restoring default English cleanly removes translated spans
      toast.success("Language reset to English (Default)");
      if (typeof window !== "undefined") {
        const isTranslated =
          document.documentElement.classList.contains("translated-ltr") ||
          document.documentElement.classList.contains("translated-rtl");
        if (isTranslated) {
          window.location.reload();
        }
      }
      return;
    }

    const applied = applyGoogleTranslateCombo(lang.code);
    setTimeout(hideGoogleTranslateBanner, 100);
    setTimeout(hideGoogleTranslateBanner, 500);
    toast.success(`Translating page to ${lang.name}`);
    if (!applied) {
      let attempts = 0;
      const timer = setInterval(() => {
        attempts += 1;
        if (applyGoogleTranslateCombo(lang.code)) {
          clearInterval(timer);
          setTimeout(hideGoogleTranslateBanner, 150);
        } else if (attempts >= 6) {
          clearInterval(timer);
          if (typeof window !== "undefined") {
            window.location.reload();
          }
        }
      }, 350);
    }
  };

  const activeLang = SITE_LANGUAGES.find((l) => l.code === selectedCode) || SITE_LANGUAGES[0];

  if (variant === "select") {
    return (
      <div className="notranslate relative inline-flex items-center">
        <Languages className="size-3.5 text-[#0066EE] absolute left-2.5 pointer-events-none" />
        <select
          value={activeLang.code}
          onChange={(e) => {
            const chosen = SITE_LANGUAGES.find((l) => l.code === e.target.value);
            if (chosen) handleSelectLanguage(chosen);
          }}
          aria-label="Translate website language"
          className="h-8 pl-7 pr-7 rounded-full border border-sky-200 bg-white text-xs font-bold text-slate-800 appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0066EE]/20 shadow-2xs"
        >
          {SITE_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.name} ({lang.shortCode})
            </option>
          ))}
        </select>
        <ChevronDown className="size-3 text-slate-400 absolute right-2.5 pointer-events-none" />
      </div>
    );
  }

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "notranslate flex items-center gap-1.5 rounded-full hover:bg-sky-100/60 transition-colors cursor-pointer text-xs font-bold text-slate-700 shrink-0 border border-sky-100/80 bg-white shadow-2xs",
            compactOnMobile ? "p-1.5 sm:px-2.5 sm:py-1" : "px-2.5 py-1"
          )}
          title={`Translate website (${activeLang.name})`}
          aria-label="Translate website language"
        >
          <Languages className="size-3.5 text-[#0066EE] shrink-0" />
          <span className="text-[11px] font-black text-slate-800 hidden sm:inline">
            {mounted ? activeLang.shortCode : "EN"}
          </span>
          <ChevronDown className="size-3 text-slate-400" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        className="notranslate z-[120] w-52 p-1.5 rounded-xl shadow-lg border-sky-100 max-h-80 overflow-y-auto"
      >
        <DropdownMenuLabel className="text-[10px] uppercase font-bold text-slate-400 px-2 py-1">
          Translate Website
        </DropdownMenuLabel>
        {SITE_LANGUAGES.map((lang) => {
          const isSelected = activeLang.code === lang.code;
          return (
            <DropdownMenuItem
              key={lang.code}
              onSelect={() => handleSelectLanguage(lang)}
              onClick={() => handleSelectLanguage(lang)}
              className={cn(
                "cursor-pointer text-xs font-medium gap-2 py-2 px-2.5 rounded-lg flex items-center justify-between",
                isSelected ? "bg-sky-50 text-[#0052CC] font-bold" : ""
              )}
            >
              <div className="flex flex-col min-w-0">
                <span className="truncate">{lang.name}</span>
                <span className="text-[10px] text-slate-500 truncate">{lang.nativeName}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-mono font-bold text-slate-400">
                  {lang.shortCode}
                </span>
                {isSelected && <Check className="size-3.5 text-[#0066EE]" />}
              </div>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
