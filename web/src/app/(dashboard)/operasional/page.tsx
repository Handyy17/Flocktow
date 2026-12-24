import { Expenses, ExpensesNotice } from "@/features/expenses/expenses";
import { expensesData } from "@/features/expenses/queries";

export default async function ExpensesPage() {
  const data = await expensesData();
  return "error" in data ? <ExpensesNotice message={data.error} /> : <Expenses key={data.businessId} {...data} />;
}
