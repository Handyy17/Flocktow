import "server-only";
import { cache } from "react";
import { requireSession } from "@/features/auth/session";
import { allRows, readBusiness, type Client } from "@/features/inventory/queries";
import { initialRevision } from "@/features/smart-import/queries";
import { expenseRow, expenseSummary, type ExpensesData } from "./model";

export const businessExpenses = cache(async (client: Client, businessId: string) => {
  // Operasional remains usable if only the sidebar's revision check fails.
  await initialRevision(client, businessId).catch(() => undefined);
  const rows = await allRows(start => client.from("operating_expense_entries")
    .select("business_id,id,recordId:record_id,number,source,version,date:expense_date,category,description,amount,status,method,store:store_id,platform", { count: "exact" })
    .eq("business_id", businessId).order("expense_date", { ascending: false }).order("id").range(start, start + 999));
  const expenses = rows.map(row => {
    if (row.business_id !== businessId) throw Error("Bisnis biaya tidak sesuai.");
    return expenseRow.parse(row);
  });
  if (new Set(expenses.map(e => e.id)).size !== expenses.length) throw Error("Data rangkap.");
  return expenses;
});

export async function expensesData(): Promise<ExpensesData | { error: string }> {
  const { account, client } = await requireSession("operasional");
  if (!client) return { error: "Masuk dengan akun Owner untuk melihat data bisnis." };
  try {
    const result = await readBusiness(client, account.id);
    if (!result.business) return { error: result.error };
    const businessId = result.business.id;
    const expenses = await businessExpenses(client, businessId);
    expenseSummary(expenses); // Reject unsafe totals rather than display rounded/partial financial data.
    return { businessId, expenses };
  } catch (error) {
    return { error: error instanceof RangeError ? "Data melebihi batas 10.000 baris. Hubungi pengelola Flocktow."
      : "Data operasional tidak dapat dimuat. Periksa koneksi internet dan coba lagi. Jika masih bermasalah, hubungi pengelola Flocktow." };
  }
}
