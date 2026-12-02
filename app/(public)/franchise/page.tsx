import type { Metadata } from "next";
import { PartnerProgramPageView } from "@/components/public/partner-program-page-view";

export const metadata: Metadata = {
  title: "Franchise Opportunity",
  description:
    "Launch and operate a high-margin regional digital directory & ad marketplace franchise in your city, state, or country.",
};

export default function FranchisePage() {
  return (
    <PartnerProgramPageView
      config={{
        breadcrumbLabel: "Franchise Opportunity",
        badgeText: "Territory & Regional Franchise Program",
        heroTitle: "Own the Local Business & Advertising Franchise for Your Region",
        heroSubtitle:
          "Operate a complete multi-vertical local discovery, merchant SaaS, and advertising network in your city, district, state, or country — powered by our proven technology platform.",
        ctaHref: "/contact?enquiry=franchise",
        ctaLabel: "Request Franchise Prospectus",
        secondaryCtaHref: "/advertise-with-us",
        secondaryCtaLabel: "See Local Ad Inventory",
        sectionTitle: "Franchise Territory Models",
        sectionSubtitle: "Scalable territorial ownership built for entrepreneurs, local media operators, and B2B sales leaders.",
        tracks: [
          {
            badge: "Tier 01",
            title: "City / District Franchise",
            subtitle:
              "Exclusive operating rights to onboard local businesses, run city ad placements, and manage verified listings in your city.",
            highlights: [
              "Revenue share on local subscriptions & ad spots",
              "Dedicated local admin workspace & territory dashboard",
              "Complete sales pitch decks & merchant onboarding playbooks",
            ],
          },
          {
            badge: "Tier 02",
            title: "State / Regional Master Franchise",
            subtitle:
              "Lead expansion across an entire state or province, recruit sub-agents, and manage regional multi-branch enterprise brands.",
            highlights: [
              "Higher territory overrides across multiple cities",
              "Sub-agent network management & payout controls",
              "Regional ad network inventory across Top, Middle & Sidebar spots",
            ],
          },
          {
            badge: "Tier 03",
            title: "National / Country Partner",
            subtitle:
              "Master license to localize currencies, tax rules, compliance, and commercial growth across an entire country market.",
            highlights: [
              "Country-wide currency, pricing & ad package control",
              "Strategic enterprise & institutional partnerships",
              "Direct executive engineering & product roadmap input",
            ],
          },
        ],
        benefitsTitle: "What You Get as a Franchise Partner",
        benefits: [
          {
            title: "Zero Tech Build Cost",
            description: "Full production marketplace covering SEO city pages, storefront builder, CRM, and built-in ad platform.",
          },
          {
            title: "Multiple Revenue Streams",
            description: "Earn from monthly business subscriptions, featured ads, website/app setup services, and renewals.",
          },
          {
            title: "Central SEO & Hosting",
            description: "We handle cloud infrastructure, uptime, platform updates, security, and technical SEO schema.",
          },
          {
            title: "Launch & Training Support",
            description: "Structured 30-day launch plan, onboarding scripts, pricing guides, and operational mentorship.",
          },
        ],
        stepsTitle: "Steps to Launch Your Franchise",
        steps: [
          {
            step: "1",
            title: "Territory Application",
            description: "Submit your target city, state, or country and business background via our Franchise enquiry form.",
          },
          {
            step: "2",
            title: "Territory Availability Check",
            description: "We review existing coverage and walk you through revenue projections and unit economics.",
          },
          {
            step: "3",
            title: "Agreement & Portal Setup",
            description: "Finalize territory terms, configure local pricing/currency, and receive team training.",
          },
          {
            step: "4",
            title: "Go Live & Scale Merchants",
            description: "Begin onboarding local businesses and selling ad placements with continuous support.",
          },
        ],
        bottomTitle: "Claim Your Territory Before It Is Taken",
        bottomDescription:
          "Connect with our franchise expansion team to check availability for your city, state, or country market.",
      }}
    />
  );
}
