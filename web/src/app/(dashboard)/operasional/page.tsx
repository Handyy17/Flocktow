import { Expenses, ExpensesNotice } from "@/features/expenses/expenses";
import { expensesData } from "@/features/expenses/queries";
import { withSidebar } from "@/features/dashboard/queries";

export default async function ExpensesPage() {
  const { data, sidebar } = await withSidebar("operasional", expensesData());
  return "error" in data ? <ExpensesNotice message={data.error} /> : <Expenses key={data.businessId} {...data} sidebar={sidebar} />;
}
