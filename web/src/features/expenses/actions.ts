"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/features/auth/session";
import { ownerBusiness } from "@/features/inventory/queries";
import { expenseCommand } from "./model";

export async function saveExpense(expectedBusiness: string, value: unknown) {
  const { account, client } = await requireSession("operasional");
  const parsed = expenseCommand.safeParse(value);
  if (!client || !parsed.success) return { error: "Periksa tanggal, deskripsi dan nominal pengeluaran." };
  const result = await ownerBusiness(client, account.id);
  if (!result.business || result.business.id !== expectedBusiness) {
    refresh();
    return { error: "Akun atau bisnis berubah. Muat ulang Operasional." };
  }
  // An older form may remain open after another tab loses read access.
  const available = await client.from("operating_expense_entries").select("id", { head: true, count: "exact" })
    .eq("business_id", result.business.id);
  if (available.error || available.count === null || available.count > 10_000) {
    refresh();
    return { error: "Data Operasional belum siap. Muat ulang sebelum menyimpan." };
  }
  const { data, error } = await client.rpc("flocktow_save_expense", { p_business_id: result.business.id, p_command: parsed.data });
  refresh();
  if (error || !data) return { error: error?.code === "40001"
    ? "Pengeluaran berubah di sesi lain. Tutup formulir dan tinjau ulang data terbaru."
    : "Pengeluaran belum dapat disimpan. Periksa koneksi, akses dan data terbaru sebelum mencoba lagi." };
  return { id: data };
}
