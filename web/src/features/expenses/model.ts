import { z } from "zod";
import { csv } from "../../lib/csv";
import type { Range } from "../dashboard/model";
import { sum } from "../smart-import/finance";

export const categories = ["Marketing/Endorsement", "Gaji Karyawan", "Listrik/Utility", "Ongkir", "Packing", "WiFi", "Lainnya"] as const;
export const statuses = ["Lunas", "Belum Dibayar"] as const;
export const methods = ["Transfer Bank", "Tunai", "QRIS", "E-Wallet"] as const;
const amount = z.number().min(0).max(1e12).multipleOf(0.01);
const day = z.iso.date().refine(d => !d.startsWith("0000"));
export const expenseInput = z.strictObject({
  date: day, category: z.enum(categories), description: z.string().trim().min(1).max(500),
  amount: amount.positive(), status: z.enum(statuses), method: z.enum(methods),
});
export type ExpenseInput = z.infer<typeof expenseInput>;
const identity = { id: z.uuid(), version: z.int().positive().max(2_147_483_646) };
export const expenseCommand = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("create"), request: z.uuid(), expense: expenseInput }),
  z.strictObject({ kind: z.literal("edit"), ...identity, expense: expenseInput }),
  z.strictObject({ kind: z.literal("delete"), ...identity }),
]);
export type ExpenseCommand = z.infer<typeof expenseCommand>;
export const expenseRow = z.object({
  ...expenseInput.shape, amount, method: z.enum([...methods, "Saldo iklan"]),
  id: z.string().min(1), recordId: z.uuid(), number: z.string().min(1), version: z.int().positive().max(2_147_483_647),
  source: z.enum(["manual", "marketplace"]), store: z.uuid().nullable(), platform: z.enum(["Shopee", "TikTok"]).nullable(),
}).superRefine((row, context) => {
  const valid = row.id === `${row.source}:${row.recordId}` && (row.source === "manual"
    ? row.amount > 0 && row.method !== "Saldo iklan" && row.store === null && row.platform === null
    : row.category === "Marketing/Endorsement" && row.status === "Lunas" && row.method === "Saldo iklan" && row.store && row.platform);
  if (!valid) context.addIssue({ code: "custom", message: "Sumber pengeluaran tidak valid." });
});
export type Expense = z.infer<typeof expenseRow>;
export type ExpensesData = { businessId: string; expenses: Expense[] };
export const defaults = { expSearch: "", expCat: "", expStatus: "" };
export type Filters = typeof defaults;
export function filterExpenses(expenses: Expense[], [start, end]: Range, filters: Filters = defaults) {
  const search = filters.expSearch.trim().toLowerCase();
  return expenses.filter(e => e.date >= start && e.date <= end
    && (!filters.expCat || e.category === filters.expCat) && (!filters.expStatus || e.status === filters.expStatus)
    && (!search || [e.number, e.description, e.category, e.platform ?? ""].join(" ").toLowerCase().includes(search)))
    .sort((a, b) => b.date.localeCompare(a.date) || a.number.localeCompare(b.number));
}
export function expenseSummary(rows: Expense[]) {
  const byCategory = categories.map(name => ({ name, total: sum(rows.filter(e => e.category === name), e => e.amount) }))
    .sort((a, b) => b.total - a.total);
  return { total: sum(rows, e => e.amount), count: rows.length, byCategory,
    paid: sum(rows.filter(e => e.status === "Lunas"), e => e.amount),
    unpaid: sum(rows.filter(e => e.status === "Belum Dibayar"), e => e.amount) };
}
export function expensesCsv(rows: Expense[]) {
  return csv([["Tanggal", "Kategori", "Deskripsi", "Status", "Nominal", "Metode", "Referensi"],
    ...rows.map(e => [e.date, e.category, e.description, e.status, e.amount, e.method, e.number])]);
}
