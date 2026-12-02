import type { Metadata } from "next";
import { AdvertiseWithUsView } from "@/components/public/advertise-with-us-view";

export const metadata: Metadata = {
  title: "Advertise With Us & Advertisement Packages",
  description:
    "Promote your business across Top Hero Banners, Middle Feed Sponsored Cards, and Right Sidebar placements with transparent advertisement packages.",
};

export default function AdvertiseWithUsPage() {
  return <AdvertiseWithUsView />;
}
