import type { Metadata } from "next";
import { PartnerProgramPageView } from "@/components/public/partner-program-page-view";

export const metadata: Metadata = {
  title: "Become an Agent",
  description:
    "Join our agent network and earn recurring commissions by onboarding local businesses, professionals, and advertisers.",
};

export default function BecomeAgentPage() {
  return (
    <PartnerProgramPageView
      config={{
        breadcrumbLabel: "Become an Agent",
        badgeText: "Sales Agent & Consultant Program",
        heroTitle: "Become a Certified Agent & Build Recurring Monthly Income",
        heroSubtitle:
          "Help businesses in your city claim their verified digital storefront, multi-branch presence, and targeted advertising spots — and earn commissions on every subscription and renewal.",
        ctaHref: "/contact?enquiry=become_agent",
        ctaLabel: "Apply to Become an Agent",
        secondaryCtaHref: "/packages",
        secondaryCtaLabel: "Review Business Plans",
        sectionTitle: "Ways Agents Earn",
        sectionSubtitle: "Multiple commission streams across business onboarding, renewals, ad bookings, and digital services.",
        tracks: [
          {
            badge: "Commission Stream 1",
            title: "Business Plan Subscriptions",
            subtitle:
              "Sign up retail stores, coaching institutes, clinics, hotels, agencies, and service businesses onto monthly or annual plans.",
            highlights: [
              "Competitive upfront & recurring renewal commissions",
              "Sell Launch, Growth, Professional & Enterprise tiers",
              "Instant merchant storefront & branch activation",
            ],
          },
          {
            badge: "Commission Stream 2",
            title: "Advertisement Spot Sales",
            subtitle:
              "Connect local advertisers to Top Hero, Middle Feed, and Right Sidebar ad placements targeted by city and category.",
            highlights: [
              "Commission on every ad package booked",
              "High-converting hyperlocal targeting pitches",
              "Easy visual ad previews for clients",
            ],
          },
          {
            badge: "Commission Stream 3",
            title: "Digital Setup & Add-On Leads",
            subtitle:
              "Refer clients seeking website/app builds, multi-branch directory setup, or managed SEO & digital marketing retainers.",
            highlights: [
              "Zero fulfillment burden — our team delivers",
              "Additional referral bonus per closed project",
              "Full visibility from lead submission to payout",
            ],
          },
        ],
        benefitsTitle: "Why Agents Love Working With Us",
        benefits: [
          {
            title: "No Inventory or Fees",
            description: "Start immediately without buying stock or maintaining servers or offices.",
          },
          {
            title: "Easy Product Fit",
            description: "Every local shop, school, doctor, broker, and restaurant benefits from verified online discovery.",
          },
          {
            title: "Ready Marketing Kits",
            description: "Get brochures, rate cards, WhatsApp pitch templates, and live demo walkthrough links.",
          },
          {
            title: "Flexible Work Style",
            description: "Operate part-time, full-time, remotely, or as an add-on service inside your existing agency.",
          },
        ],
        stepsTitle: "How to Get Started in 4 Steps",
        steps: [
          {
            step: "1",
            title: "Submit Agent Application",
            description: "Complete the Become an Agent form with your city, experience, and contact details.",
          },
          {
            step: "2",
            title: "Quick Verification Call",
            description: "Meet our partner onboarding coordinator and get familiar with plans and ad rates.",
          },
          {
            step: "3",
            title: "Receive Agent Kit & Code",
            description: "Get your referral tracking details, pitch deck, and package pricing sheet.",
          },
          {
            step: "4",
            title: "Onboard & Earn",
            description: "Help local businesses launch their profiles & ad campaigns and receive timely payouts.",
          },
        ],
        bottomTitle: "Start Onboarding Businesses in Your City",
        bottomDescription:
          "Apply today and our partner coordinator will activate your agent onboarding briefing right away.",
      }}
    />
  );
}
