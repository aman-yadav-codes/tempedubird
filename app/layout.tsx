import type { Metadata } from "next";
import Script from "next/script";
import { cookies } from "next/headers";
import { Geist, Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { RootProviders } from "@/components/providers/root-providers";
import { ThemeInit } from "@/components/providers/theme-init";
import {
  getActiveSeoDefaults,
  extractGaMeasurementId,
  extractMetaContentToken,
} from "@/lib/db/seo-defaults";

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
  const seoDefaults = await getActiveSeoDefaults();
  const faviconUrl = seoDefaults.favicon_url?.trim() || "/icons/edubird.ico";
  const gscToken = extractMetaContentToken(seoDefaults.search_console_tag);
  const bingToken = extractMetaContentToken(seoDefaults.bing_webmaster_tag);

  let baseOrigin = process.env.NEXT_PUBLIC_APP_URL ?? "https://edubird.in";
  try {
    const u = new URL(baseOrigin);
    if (seoDefaults.force_https) u.protocol = "https:";
    const lowerHost = u.hostname.toLowerCase();
    const isLocal = lowerHost === "localhost" || lowerHost === "127.0.0.1";
    if (!isLocal) {
      if (seoDefaults.preferred_domain === "www" && !lowerHost.startsWith("www.")) {
        u.hostname = `www.${u.hostname}`;
      } else if (seoDefaults.preferred_domain === "non-www" && lowerHost.startsWith("www.")) {
        u.hostname = u.hostname.replace(/^www\./i, "");
      }
    }
    baseOrigin = u.toString();
  } catch {
    // Keep configured fallback
  }

  return {
    metadataBase: new URL(baseOrigin),
    title: {
      default: "EduBird — Find Your Perfect Course",
      template: "%s — EduBird",
    },
    description:
      "Discover verified courses from trusted educational institutions. Compare, enroll, and start your learning journey today.",
    icons: {
      icon: faviconUrl,
      shortcut: faviconUrl,
      apple: faviconUrl,
    },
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
  const [cookieStore, seoDefaults] = await Promise.all([
    cookies(),
    getActiveSeoDefaults(),
  ]);
  const cookieTheme = cookieStore.get("app-theme")?.value;
  const initialTheme = cookieTheme === "light" || cookieTheme === "dark" ? cookieTheme : "dark";
  const initialScope = "public";

  const gaMeasurementId = extractGaMeasurementId(seoDefaults.google_analytics_tag);
  const gbpUrl = seoDefaults.google_business_profile_url?.trim() || "";
  const gbpJsonLd = gbpUrl
    ? JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Organization",
        url: process.env.NEXT_PUBLIC_APP_URL ?? "https://143panda.com",
        sameAs: [gbpUrl],
      })
    : null;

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
        {gbpJsonLd && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: gbpJsonLd }}
          />
        )}
        <ThemeInit />
        <RootProviders>
          {children}
        </RootProviders>
      </body>
    </html>
  );
}
