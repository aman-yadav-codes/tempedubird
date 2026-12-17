import CustomerExplorePage from "@/app/(public)/explore/page";

export const dynamic = "force-dynamic";

export default function ProductsPage() {
  return <CustomerExplorePage initialType="product" />;
}
