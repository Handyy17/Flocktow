import "server-only";
import { requireSession } from "@/features/auth/session";
import { allRows, ownerBusiness, type Client } from "@/features/inventory/queries";
import { expenseRow, expenseSummary, type ExpensesData } from "./model";

export async function businessExpenses(client: Client, businessId: string) {
  const rows = await allRows(start => client.from("operating_expense_entries")
    .select("business_id,id,recordId:record_id,number,source,version,date:expense_date,category,description,amount,status,method,store:store_id,platform", { count: "exact" })
    .eq("business_id", businessId).order("expense_date", { ascending: false }).order("id").range(start, start + 999));
  const expenses = rows.map(row => {
    if (row.business_id !== businessId) throw Error("Bisnis biaya tidak sesuai.");
    return expenseRow.parse(row);
  });
  if (new Set(expenses.map(e => e.id)).size !== expenses.length) throw Error("Data rangkap.");
  return expenses;
}

export async function expensesData(): Promise<ExpensesData | { error: string }> {
  const { account, client } = await requireSession("operasional");
  if (!client) return { error: "Operasional Supabase memerlukan sesi Owner." };
  try {
    const result = await ownerBusiness(client, account.id);
    if (!result.business) return { error: result.error };
    const businessId = result.business.id;
    const expenses = await businessExpenses(client, businessId);
    expenseSummary(expenses); // Reject unsafe totals rather than display rounded/partial financial data.
    return { businessId, expenses };
  } catch (error) {
    return { error: error instanceof RangeError ? "Jumlah data melebihi batas 10.000 baris untuk versi frontend ini."
      : "Data Operasional Supabase tidak dapat dimuat. Periksa koneksi, RLS dan migrasi Tahap 6A." };
  }
}
