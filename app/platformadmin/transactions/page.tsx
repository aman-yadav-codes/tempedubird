import { redirect } from "next/navigation";

export default function PlatformAdminTransactionsRedirectPage() {
  redirect("/platformadmin/finance/transactions");
}
