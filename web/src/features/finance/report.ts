import { csv } from "../../lib/csv";
import { daysAfter } from "../../lib/format";
import { periodDepreciationCents } from "../assets/depreciation";
import { getRange, type Period, type Range } from "../dashboard/model";
import type { Book, Movement } from "./book";

type ProfitInput = {
  income: (Pick<Book["income"][number], "date" | "revenue" | "hpp" | "fee"> & { count?: number })[];
  expenses: { date: string; amount: number }[];
  assets: Book["assets"];
};
export type Summary = ProfitInput & { movements: { date: string }[] };

export function reportRange(book: Summary, period: Period, today: string, custom: Range) {
  // Cash movements are chronological. Only the last date can extend the range.
  return getRange({ orders: book.income, expenses: [...book.expenses, ...book.movements.slice(-1)] }, period, today, custom);
}

export function marketWarning({ pending, incomplete }: Pick<Book, "pending" | "incomplete">) {
  return [pending && `${pending} referensi menunggu pesanan.`,
    incomplete && `${incomplete} pesanan belum memiliki rincian pencairan lengkap.`].filter(Boolean).join(" ");
}

const add = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) ?? 0) + value);
const ranked = (map: Map<string, number>) => [...map].sort((a, b) => b[1] - a[1]);

export function cashTotals<T extends Pick<Movement, "date" | "type" | "amount"> & { category?: string }>(
  movements: T[], [start, end]: Range,
) {
  let opening = 0, income = 0, out = 0;
  const rows: T[] = [];
  const categories = new Map<string, number>();
  const days = new Map<string, { date: string; income: number; out: number; balance: number }>();
  // The book is ordered oldest first. Search and pagination only affect the
  // table and export, never the opening balance, graph or period totals.
  for (const m of movements) {
    if (m.date > end) break;
    const incoming = m.type === "Masuk";
    if (m.date < start) { opening += incoming ? m.amount : -m.amount; continue; }
    rows.push(m);
    const day = days.get(m.date) ?? { date: m.date, income: 0, out: 0, balance: 0 };
    if (incoming) { day.income += m.amount; income += m.amount; }
    else { day.out += m.amount; out += m.amount; if (m.category) add(categories, m.category, m.amount); }
    day.balance = opening + income - out;
    days.set(m.date, day);
  }
  const daily = days.size ? [...days.values()] : [start, end].map(date => ({ date, income: 0, out: 0, balance: opening }));
  return { opening, income, out, net: income - out, ending: opening + income - out, daily, categories: ranked(categories), rows };
}

export function profitTotals(book: ProfitInput, [start, end]: Range) {
  let revenue = 0, hpp = 0, fee = 0, expenses = 0, count = 0;
  for (const order of book.income) {
    if (order.date < start || order.date > end) continue;
    count += order.count ?? 1;
    revenue += order.revenue;
    hpp += order.hpp;
    fee += order.fee;
  }
  for (const e of book.expenses) {
    if (e.date >= start && e.date <= end) expenses += e.amount;
  }
  const depreciation = periodDepreciationCents(book.assets, [start, end]);
  const burden = hpp + fee + expenses + depreciation;
  return { count, revenue, hpp, gross: revenue - hpp, fee, expenses, depreciation, burden, net: revenue - burden };
}

export function profitForRange(book: Book, [start, end]: Range) {
  const platforms = new Map<string, number>(), categories = new Map<string, number>();
  const products = new Map<string, { name: string; gross: number }>();
  for (const order of book.income) {
    if (order.date < start || order.date > end) continue;
    add(platforms, order.platform, order.revenue);
    for (const product of order.products) {
      const total = products.get(product.id) ?? { name: product.name, gross: 0 };
      total.gross += product.gross;
      products.set(product.id, total);
    }
  }
  for (const e of book.expenses) {
    if (e.date < start || e.date > end) continue;
    add(categories, e.category, e.amount);
  }
  return { ...profitTotals(book, [start, end]),
    platform: ranked(platforms)[0], category: ranked(categories)[0],
    product: [...products.values()].reduce<{ name: string; gross: number } | undefined>(
      (best, p) => !best || p.gross > best.gross ? p : best, undefined),
  };
}

export function previousPeriod([start, end]: Range) {
  const duration = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
  const first = Date.parse("0001-01-01");
  const from = Date.parse(start) - duration * 86_400_000;
  const range: Range = [from < first ? "0001-01-01" : daysAfter(start, -duration), daysAfter(start, -1)];
  return { range, duration };
}

export const defaults = { search: "", type: "", category: "" };
export function filterCash(rows: Movement[], filters: typeof defaults) {
  const search = filters.search.trim().toLowerCase();
  return rows.filter(m => (!filters.type || m.type === filters.type) && (!filters.category || m.category === filters.category)
    && (!search || [m.ref, m.category, m.description, m.method].join(" ").toLowerCase().includes(search)));
}

export function cashCsv(rows: Movement[]) {
  return csv([["Tanggal", "Referensi", "Jenis", "Kategori", "Deskripsi", "Nominal", "Metode"],
    ...rows.map(m => [m.date, m.ref, m.type, m.category, m.description, m.amount / 100, m.method])]);
}
