import { ImportError } from "./error";
import { costs, entryKey, orderKey, type Entry, type MarketOrder, type ReturnRow, type Settlement } from "./schema";

// At Rp36 trillion, multiplying a decimal amount by 100 can round the
// product to a half-cent. Scale the integer and fractional parts separately.
export const cents = (n: number) => Math.trunc(n) * 100 + Math.round((n % 1) * 100);
export function sum<T>(rows: T[], value: (row: T) => number | null) {
  const result = rows.reduce((n, row) => n + cents(value(row) ?? 0), 0);
  if (!Number.isSafeInteger(result)) throw new ImportError("Total nominal melampaui batas.");
  return result / 100;
}

export function financials(order: MarketOrder, lines: Settlement[], returns: ReturnRow[]) {
  const subtotal = sum(order.items, i => i.total);
  const settled = lines.filter(l => l.kind === "income");
  const adjustments = lines.filter(l => l.kind === "adjust");
  const refund = Math.max(0, sum(lines, l => l.refund));
  if (refund > subtotal + 1) throw new ImportError(`${order.ref} — refund melebihi subtotal. Periksa rincian per SKU.`);
  const adj = sum(lines, l => l.adj), topup = sum(lines, l => l.topup);
  const accounted = settled.length > 0;
  const net = accounted && settled.every(l => l.net !== null)
    ? sum(lines, l => l.kind === "adjust" ? l.adj : l.net) : null;
  const sales = accounted && settled.every(l => l.sales !== null)
    ? sum(settled, l => l.sales) : sum([subtotal, -order.discount, -refund], n => n);
  const direct = sum(settled, l => l.fees ?? sum([...costs], k => l[k]));
  const effective = net !== null ? sum([sales, -net, -topup], n => n) : sum([direct, -adj], n => n);
  const recognized = order.state === "Selesai" || (order.state === "Retur" && accounted);
  const revenue = recognized ? sales : 0;
  const hpp = recognized ? sum(order.items, i => (i.qty - i.restocked) * cents(i.expectedCost) / 100) : 0;
  const fee = recognized ? effective : 0;
  const profit = sum([revenue, -hpp, -fee], n => n);
  return { order, recognized, settled: accounted, revenue, hpp, fee, profit, net, adj, refund, topup, returns,
    release: lines.map(l => l.date).filter(Boolean).sort().at(-1),
    other: sum([effective, -direct, adj], n => n), adjustments,
    breakdown: Object.fromEntries(costs.map(k => [k, sum(lines, l => l[k])])),
  };
}
export type Finance = ReturnType<typeof financials>;

export function reconcile(previous: Entry[], incoming: Entry[]) {
  const before = new Map(previous.map(r => [entryKey(r), r]));
  const merged = new Map(before);
  const changes: Entry[] = [];
  const touched = new Set<string>();
  for (const row of incoming) {
    const key = entryKey(row);
    if (row.kind !== "ad") touched.add(orderKey(row));
    if (JSON.stringify(before.get(key)) === JSON.stringify(row)) continue;
    changes.push(row);
    merged.set(key, row);
  }
  const orders = new Map<string, MarketOrder>();
  const ledger = new Map<string, Settlement[]>(), returns = new Map<string, ReturnRow[]>();
  for (const r of merged.values()) {
    const key = orderKey(r);
    if (r.kind === "order") orders.set(key, r);
    else if (r.kind === "return") {
      if (!returns.has(key)) returns.set(key, []);
      returns.get(key)!.push(r);
    } else if (r.kind !== "ad") {
      if (!ledger.has(key)) ledger.set(key, []);
      ledger.get(key)!.push(r);
    }
  }
  let created = 0, updated = 0, pending = 0, unchanged = 0;
  const changed = new Set(changes.filter(r => r.kind !== "ad").map(orderKey));
  const preview: Finance[] = [];
  for (const key of touched) {
    const order = orders.get(key);
    if (!order) { pending++; continue; }
    if (!before.has(entryKey(order))) created++;
    else if (changed.has(key)) updated++;
    else unchanged++;
    preview.push(financials(order, ledger.get(key) ?? [], returns.get(key) ?? []));
  }
  const ready = preview.filter(x => x.recognized);
  const summary = {
    recognized: ready.length, revenue: sum(ready, o => o.revenue), hpp: sum(ready, o => o.hpp),
    profit: sum(ready, o => o.profit), fee: sum(ready, o => o.fee), net: sum(ready, o => o.net),
    refund: sum(ready, o => o.refund), admin: sum(ready, o => o.breakdown.admin),
  };
  return { preview, changes, summary, pending, created, updated, unchanged };
}
