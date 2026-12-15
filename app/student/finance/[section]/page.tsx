import AdminFinanceSectionPage from "@/app/admin/finance/[section]/page";

export default function StudentFinanceSectionPage(props: {
  params: Promise<{ section: string }>;
}) {
  return (
    <div className="p-4 sm:p-6">
      <AdminFinanceSectionPage {...props} />
    </div>
  );
}
