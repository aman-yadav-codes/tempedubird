import type { Metadata } from "next";
import { Reasons143PageView } from "@/components/public/reasons-143-page-view";

export const metadata: Metadata = {
  title: "143 Reasons to Love Your Neighbourhood Businesses — Just Ask Panda | 143Panda",
  description:
    "Discover the 143 heartfelt reasons why supporting local shopkeepers, artisans, teachers, and neighbourhood businesses keeps families, streets, and communities alive.",
};

export default function Reasons143CanonicalPage() {
  return <Reasons143PageView />;
}
