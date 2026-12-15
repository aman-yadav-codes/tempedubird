import type { Metadata } from "next";
import Script from "next/script";
import { cookies, headers } from "next/headers";
import { Geist, Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { RootProviders } from "@/components/providers/root-providers";
import { ThemeInit } from "@/components/providers/theme-init";
import { isStagingHost } from "@/lib/auth/staging-gate";
import {
  getActiveSeoDefaults,
  extractGaMeasurementId,
  extractMetaContentToken,
} from "@/lib/db/seo-defaults";
import { getPlatformCompanyPublicProfile } from "@/lib/api/public-institutions";
import { StructuredDataScript } from "@/components/seo/structured-data-script";
import { generateGlobalSiteGraph, resolveCanonicalOrigin } from "@/lib/seo/schema";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const [headerList, seoDefaults] = await Promise.all([
    headers(),
    getActiveSeoDefaults(),
  ]);
  const requestHost = headerList.get("x-forwarded-host") || headerList.get("host") || "";
  const isStaging = isStagingHost(requestHost);
  const faviconUrl = seoDefaults.favicon_url?.trim() || "/icons/edubird.ico";
  const gscToken = extractMetaContentToken(seoDefaults.search_console_tag);
  const bingToken = extractMetaContentToken(seoDefaults.bing_webmaster_tag);

  const baseOrigin = resolveCanonicalOrigin({
    requestHost,
    configuredSiteUrl: process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL,
    preferredDomain: seoDefaults.preferred_domain,
    forceHttps: seoDefaults.force_https,
  });

  return {
    metadataBase: new URL(baseOrigin),
    title: {
      default: "143Panda — Find Verified Businesses, Services, Stays & Courses",
      template: "%s — 143Panda",
    },
    description:
      "Discover verified courses from trusted educational institutions. Compare, enroll, and start your learning journey today.",
    icons: {
      icon: faviconUrl,
      shortcut: faviconUrl,
      apple: faviconUrl,
    },
    ...(isStaging
      ? {
          robots: {
            index: false,
            follow: false,
            nocache: true,
            googleBot: {
              index: false,
              follow: false,
              noimageindex: true,
            },
          },
        }
      : {}),
    verification: {
      ...(gscToken ? { google: gscToken } : {}),
      ...(bingToken ? { other: { "msvalidate.01": bingToken } } : {}),
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [cookieStore, headerList, seoDefaults, companyProfile] = await Promise.all([
    cookies(),
    headers(),
    getActiveSeoDefaults(),
    getPlatformCompanyPublicProfile().catch(() => null),
  ]);
  const cookieTheme = cookieStore.get("app-theme")?.value;
  const initialTheme = cookieTheme === "light" || cookieTheme === "dark" ? cookieTheme : "dark";
  const initialScope = "public";
  const requestHost = headerList.get("x-forwarded-host") || headerList.get("host") || "";

  const gaMeasurementId = extractGaMeasurementId(seoDefaults.google_analytics_tag);
  const gbpUrl = seoDefaults.google_business_profile_url?.trim() || "";
  const canonicalOrigin = resolveCanonicalOrigin({
    requestHost,
    configuredSiteUrl: companyProfile?.website || process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL,
    preferredDomain: seoDefaults.preferred_domain || "www",
    forceHttps: seoDefaults.force_https !== false,
  });
  const globalSchemaGraph = generateGlobalSiteGraph({
    origin: canonicalOrigin,
    companyProfile,
    googleBusinessProfileUrl: gbpUrl || null,
  });

  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-theme-scope={initialScope}
      data-theme={initialTheme}
      style={{ colorScheme: initialTheme }}
      className={cn(
        "h-full",
        initialTheme === "dark" && "dark",
        "antialiased",
        geistSans.variable,
        "font-sans",
        inter.variable
      )}
    >

      <body
        suppressHydrationWarning={true}
        className="min-h-full flex flex-col bg-background text-foreground">
        {gaMeasurementId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`}
              strategy="afterInteractive"
            />
            <Script id="seo-defaults-ga-init" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${gaMeasurementId}');`}
            </Script>
          </>
        )}
        <StructuredDataScript data={globalSchemaGraph} />
        <ThemeInit />
        <RootProviders>
          {children}
        </RootProviders>
      </body>
    </html>
  );
}
