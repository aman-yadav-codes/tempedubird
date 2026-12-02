import type { Metadata } from "next";
import { PartnerProgramPageView } from "@/components/public/partner-program-page-view";

export const metadata: Metadata = {
  title: "Partnership Program",
  description:
    "Partner with us across technology integrations, industry associations, educational networks, and co-branded marketplace growth initiatives.",
};

export default function PartnershipPage() {
  return (
    <PartnerProgramPageView
      config={{
        breadcrumbLabel: "Partnership",
        badgeText: "Strategic & Technology Partnerships",
        heroTitle: "Partner With Our Discovery & Commerce Ecosystem",
        heroSubtitle:
          "Collaborate with us to connect verified local businesses, service providers, institutes, and enterprise buyers across India, USA, South Africa, and expanding markets.",
        ctaHref: "/contact?enquiry=partnership",
        ctaLabel: "Apply for Partnership",
        secondaryCtaHref: "/advertise-with-us",
        secondaryCtaLabel: "Explore Ad Placements",
        sectionTitle: "Partnership Tracks",
        sectionSubtitle: "Flexible collaboration models designed for software vendors, associations, and growth partners.",
        tracks: [
          {
            badge: "Track 01",
            title: "Technology & API Integrations",
            subtitle:
              "Connect POS systems, CRM pipelines, booking tools, payment gateways, or ERP workflows directly to our merchant storefronts.",
            highlights: [
              "Joint go-to-market showcases to active businesses",
              "Real-time catalog, inventory, and lead sync integrations",
              "Technical sandbox access & dedicated integration support",
            ],
          },
          {
            badge: "Track 02",
            title: "Associations, Institutes & Guilds",
            subtitle:
              "Help your members establish verified digital storefronts, multi-branch profiles, and regional search visibility.",
            highlights: [
              "Group onboarding & verified member badges",
              "Dedicated directory collections & sponsored spotlights",
              "Shared analytics on member enquiries and profile views",
            ],
          },
          {
            badge: "Track 03",
            title: "Co-Marketing & Media Partners",
            subtitle:
              "Collaborate on city guides, industry events, sponsored editorial features, and bundled merchant growth campaigns.",
            highlights: [
              "Cross-promoted blog & category campaign placements",
              "Co-hosted webinars, expos & local commerce drives",
              "Transparent attribution & recurring revenue share",
            ],
          },
        ],
        benefitsTitle: "Why Organizations Partner With Us",
        benefits: [
          {
            title: "Multi-Country Presence",
            description: "Reach customers and businesses across India, United States, South Africa, UAE, UK, and more.",
          },
          {
            title: "13 Listing Verticals",
            description: "Span Businesses, Products, Services, Professionals, Courses, Jobs, Properties, Vehicles, Events & Hospitality.",
          },
          {
            title: "Verified Trust Stack",
            description: "Structured business verification, branch geolocation, reviews, and enquiry routing built in.",
          },
          {
            title: "Dedicated Partner Desk",
            description: "Direct coordination from commercial scoping through technical rollout and campaign optimization.",
          },
        ],
        stepsTitle: "How Partnership Onboarding Works",
        steps: [
          {
            step: "1",
            title: "Submit Partnership Brief",
            description: "Share your organization profile, target market, and collaboration goals via our enquiry form.",
          },
          {
            step: "2",
            title: "Scope & Alignment Call",
            description: "Our partnerships team aligns commercial terms, technical scope, or co-marketing deliverables.",
          },
          {
            step: "3",
            title: "Integration & Enablement",
            description: "Receive co-branded assets, onboarding links, and sandbox or portal configuration.",
          },
          {
            step: "4",
            title: "Joint Launch & Growth",
            description: "Roll out together with ongoing lead attribution and quarterly performance reviews.",
          },
        ],
        bottomTitle: "Ready to Build Together?",
        bottomDescription:
          "Tell us about your organization and proposed partnership track — our leadership team responds within 1 business day.",
      }}
    />
  );
}
