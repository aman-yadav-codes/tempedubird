import { redirect } from "next/navigation";

export default function WorkspaceTransactionsRedirectPage() {
  redirect("/workspace/finance/transactions");
}
