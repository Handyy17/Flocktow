import { assetCode, type Asset } from "../assets/model";
import type { Expense } from "../expenses/model";
import { totals, type Sale } from "../sales/model";
import { cents, reconcile } from "../smart-import/finance";
import { entryKey, orderKey, type Entry, type MarketOrder, type Store } from "../smart-import/schema";

// All amounts in the report are integer hundredths of a rupiah. The four
// original asset fields remain in the units expected by the depreciation code.
export type Movement = {
  id: string; date: string; ref: string; type: "Masuk" | "Keluar";
  category: string; description: string; amount: number; method: string;
};
type Product = { id: string; name: string; sku: string; qty: number; revenue: number; gross: number };
type Income = {
  date: string; platform: Sale["platform"]; shipStatus: Sale["shipStatus"]; returned: boolean;
  revenue: number; hpp: number; fee: number; products: Product[];
};
export type Book = {
  movements: Movement[];
  income: Income[];
  expenses: { date: string; category: string; amount: number }[];
  assets: Pick<Asset, "date" | "cost" | "residual" | "life">[];
  pending: number;
  incomplete: number;
};
type Sources = { sales: Sale[]; rows: Entry[]; stores: Store[]; expenses: Expense[]; assets: Asset[] };

// Allocate discounts/refunds by actual line subtotal. Rounding cumulative
// shares ensures the last item absorbs the remainder, even on split orders.
function products(order: Sale | MarketOrder, revenue: number): Product[] {
  const weights = order.items.map(i => "total" in i ? cents(i.total) : i.qty * cents(i.price));
  const subtotal = weights.reduce((n, w) => n + w, 0);
  const basis = BigInt(subtotal || order.items.reduce((n, i) => n + i.qty, 0));
  let weight = 0n, allocated = 0;
  return order.items.map((i, index) => {
    if (!i.productId) throw Error("Produk pesanan belum dipetakan.");
    weight += BigInt(subtotal ? weights[index] : i.qty);
    const share = Math.sign(revenue) * Number((BigInt(Math.abs(revenue)) * weight + basis / 2n) / basis);
    const hpp = (i.qty - ("restocked" in i ? i.restocked : 0)) * cents(i.expectedCost);
    const lineRevenue = share - allocated;
    allocated = share;
    return { id: i.productId, name: i.name, sku: i.sku, qty: i.qty, revenue: lineRevenue, gross: lineRevenue - hpp };
  });
}

export function buildBook({ sales, rows, stores, expenses, assets }: Sources): Book {
  const movements: Movement[] = [], income: Income[] = [];
  function cash(id: string, date: string, ref: string, amount: number, category: string, description: string, method: string) {
    if (amount === 0) return;
    movements.push({ id, date, ref, type: amount > 0 ? "Masuk" : "Keluar", amount: Math.abs(amount), category, description, method });
  }
  function recognize(order: Sale | MarketOrder, result: { revenue: number; hpp: number; fee: number }) {
    const revenue = cents(result.revenue);
    income.push({ date: order.date, platform: order.platform, shipStatus: order.shipStatus, returned: order.state === "Retur",
      revenue, hpp: cents(result.hpp), fee: cents(result.fee),
      products: products(order, revenue) });
  }
  for (const order of sales) {
    if (order.state !== "Selesai") continue;
    const { revenue, hpp } = totals(order);
    if (revenue < 0) throw Error("Diskon penjualan tidak valid.");
    recognize(order, { revenue, hpp, fee: order.fee });
    if (order.payStatus !== "Lunas") continue;
    cash(`RCV-${order.id}`, order.date, order.number, cents(revenue), "Pembayaran Customer",
      `Penjualan ${order.customer} · ${order.platform}`, order.method);
    cash(`FEE-${order.id}`, order.date, order.number, -cents(order.fee), "Biaya Platform",
      `Fee transaksi ${order.platform}`, "Potongan platform");
  }

  // Use the same net sales, HPP and effective fees as Penjualan. Cash follows
  // the individual events (marketplace_cash), never the per-order total.
  const market = reconcile([], rows);
  const matched = new Set(market.preview.map(f => orderKey(f.order)));
  const names = new Map(stores.map(s => [s.id, s.name]));
  const incomplete = new Set<string>();
  for (const f of market.preview) {
    if (!f.recognized) continue;
    recognize(f.order, f);
    if (f.net === null) incomplete.add(orderKey(f.order));
  }
  for (const row of rows) {
    if ((row.kind !== "income" && row.kind !== "adjust") || !matched.has(orderKey(row))) continue;
    const value = row.kind === "adjust" ? row.adj : row.net;
    if (!row.date || value === null) { incomplete.add(orderKey(row)); continue; }
    cash(`SET-${entryKey(row)}`, row.date, row.ref, cents(value), row.kind === "adjust" ? "Penyesuaian" : "Dana marketplace",
      `Saldo ${row.platform} · ${names.get(row.store)}`, "Saldo penjual");
  }
  // operating_expense_entries already includes ads. Never insert ad reports,
  // top-ups or an order's fee breakdown a second time here.
  for (const e of expenses) {
    if (e.status === "Lunas") cash(`OPEX-${e.id}`, e.date, e.number, -cents(e.amount), e.category, e.description, e.method);
  }
  for (const a of assets) {
    cash(`INV-${a.id}`, a.date, assetCode(a), -cents(a.cost), "Investasi Aset", `Pembelian ${a.name}`, "Tidak tercatat");
  }
  movements.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const charges = expenses.map(e => ({ date: e.date, category: e.category, amount: cents(e.amount) }));
  // Bound the absolute subtotals once on the server, before any period can
  // expose a value too large to represent exactly at the display boundary.
  const cashLimit = movements.reduce((n, m) => n + m.amount, 0);
  const profitLimit = income.reduce((n, i) => n + Math.abs(i.revenue) + i.hpp + Math.abs(i.fee), 0)
    + charges.reduce((n, e) => n + e.amount, 0) + assets.reduce((n, a) => n + cents(a.cost), 0);
  if ([cashLimit, profitLimit].some(n => !Number.isSafeInteger(n) || n > 7_000_000_000_000_000)) {
    throw Error("Total laporan melampaui batas.");
  }
  return { movements, income, expenses: charges, pending: market.pending, incomplete: incomplete.size,
    assets: assets.map(({ date, cost, residual, life }) => ({ date, cost, residual, life })) };
}
