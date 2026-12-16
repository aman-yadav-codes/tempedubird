import type { Metadata } from "next";
import { db } from "@/lib/db/db";
import { ensureBlogPostsTable } from "@/lib/db/ensure-blog-schema";
import { getCompanyPageBySlug, getCompanyPaymentMethods } from "@/lib/queries/company";
import { ContentCreationClient } from "@/components/public/content-creation-client";
import { PageStructuredData } from "@/components/seo/structured-data-script";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Content Creation & Article Publishing — Write for Us | 143GB",
  description:
    "Share your expertise, publish valuable articles and reach a wider audience through 143GB. Submit original content for editorial review or explore paid article promotions.",
  alternates: { canonical: "/content-creation" },
};

export default async function ContentCreationPage() {
  await ensureBlogPostsTable();

  const [cmsPage, packagesRes, categoriesRes, paymentMethods, paymentSettingsRes] = await Promise.all([
    getCompanyPageBySlug(db, "content-creation", null).catch(() => null),
    db
      .query(
        `SELECT id, name, slug, price, currency, duration_days, placement_type, featured_visibility, description, features
         FROM article_promotion_packages
         WHERE is_active = TRUE
         ORDER BY sort_order ASC, price ASC, id ASC`
      )
      .catch(() => ({ rows: [] })),
    db
      .query(
        `SELECT id, name, slug, parent_id
         FROM blog_categories
         ORDER BY parent_id NULLS FIRST, name ASC`
      )
      .catch(() => ({ rows: [] })),
    getCompanyPaymentMethods(db, null, { includePlatformFallback: true, onlyActive: true }).catch(() => []),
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
          url: "/content-creation",
          title: cmsPage?.title || "Content Creation & Article Publishing | 143GB",
          description:
            cmsPage?.subtitle ||
            "Submit original articles or explore sponsored article promotion packages on 143GB.",
          breadcrumbs: [{ name: "Content Creation", url: "/content-creation" }],
        }}
      />
      <ContentCreationClient
        initialCms={cmsPage}
        initialPackages={packagesRes.rows}
        initialCategories={categoriesRes.rows}
        paymentMethods={paymentMethods}
        platformUpi={paymentSettingsRes.rows?.[0] || null}
        gatewayConfigured={gatewayConfigured}
      />
    </>
  );
}
