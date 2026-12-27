import { Finance, FinanceNotice } from "@/features/finance/finance";
import { financeData } from "@/features/finance/queries";

export default async function FinancePage() {
  const data = await financeData();
  return "error" in data ? <FinanceNotice message={data.error} /> : <Finance key={data.businessId} book={data.book} />;
}
