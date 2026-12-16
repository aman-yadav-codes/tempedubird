import type { Metadata } from "next";
import { db } from "@/lib/db/db";
import {
  ensureVerificationSchema,
  getVerificationServiceSettings,
} from "@/lib/db/ensure-verification-schema";
import { getCompanyPaymentMethods } from "@/lib/queries/company";
import { VerificationServicesClient } from "@/components/public/verification-services-client";
import { PageStructuredData } from "@/components/seo/structured-data-script";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verification Services — Physical Business & Professional Verification | 143Panda",
  description:
    "Verify your business profile or professional profile physically on 143Panda. Separate one-time verification charge configured by Platform Admin with verified date stamp on hover.",
  alternates: { canonical: "/verification-services" },
};

export default async function VerificationServicesPage() {
  await ensureVerificationSchema();

  const [settings, paymentMethods, paymentSettingsRes] = await Promise.all([
    getVerificationServiceSettings(db),
    getCompanyPaymentMethods(db, { activeOnly: true }).catch(() => []),
    db
      .query(
        `SELECT upi_id, qr_image_url
         FROM payment_settings
         WHERE scope_type = 'platform' AND institution_id IS NULL AND is_active = TRUE
         LIMIT 1`
      )
      .catch(() => ({ rows: [] })),
  ]);

  const gatewayConfigured = Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
  );

  return (
    <>
      <PageStructuredData
        payload={{
          pageType: "category",
          url: "/verification-services",
          title: settings.hero_title || "Verification Services | 143Panda",
          description:
            settings.hero_description ||
            "Physical business profile and professional profile verification services on 143Panda.",
          breadcrumbs: [{ name: "Verification Services", url: "/verification-services" }],
        }}
      />
      <VerificationServicesClient
        initialSettings={settings}
        paymentMethods={paymentMethods}
        platformUpi={paymentSettingsRes.rows?.[0] || null}
        gatewayConfigured={gatewayConfigured}
      />
    </>
  );
}
