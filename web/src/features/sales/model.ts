import { z } from "zod";
import { csv } from "../../lib/csv";
import { platforms, sum, type Range } from "../dashboard/model";
import type { StockProduct } from "../inventory/model";
import type { Finance } from "../smart-import/finance";
import type { ImportData, MarketOrder } from "../smart-import/schema";

export const shipping = ["Belum Dikirim", "Dikirim"] as const;
export const payments = ["Belum Lunas", "Lunas"] as const;
export const methods = ["Transfer Bank", "QRIS", "Tunai", "E-Wallet"] as const;
export const states = ["Selesai", "Draft", "Batal"] as const;
const money = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER / 100).multipleOf(0.01);
const units = z.number().int().positive().max(2_147_483_647);
const line = z.strictObject({
  productId: z.uuid(), lineId: z.uuid().optional(), qty: units, price: money, expectedCost: money,
});
export type Line = z.infer<typeof line>;
const fields = {
  date: z.iso.date().min(10).refine(d => !d.startsWith("0000")), customer: z.string().trim().min(1).max(250),
  platform: z.enum(platforms), state: z.enum(states), shipStatus: z.enum(shipping), payStatus: z.enum(payments),
  method: z.enum(methods), discount: money, fee: money, notes: z.string().max(4000),
};

// Calculate in hundredths of a rupiah, rounding only at the display boundary.
const cents = (n: number) => Math.round(n * 100);
type Basket = { items: (Pick<Line, "qty" | "price" | "expectedCost"> & { total?: number })[];
  discount: number; fee: number; finance?: Finance };
const lineCents = (item: Pick<Line, "qty" | "price">) => item.qty * cents(item.price);
export const lineSubtotal = (item: Pick<Line, "qty" | "price">) => lineCents(item) / 100;

function amounts({ items, discount, fee, finance }: Basket) {
  const subtotal = sum(items, i => i.total === undefined ? lineCents(i) : cents(i.total));
  const hpp = finance ? cents(finance.hpp) : sum(items, i => i.qty * cents(i.expectedCost));
  const revenue = finance ? cents(finance.revenue) : subtotal - cents(discount);
  const profit = revenue - hpp;
  return { subtotal, revenue, hpp, profit, afterFees: profit - cents(fee) };
}

export function totals(basket: Basket) {
  const { subtotal, revenue, hpp, profit, afterFees } = amounts(basket);
  return {
    subtotal: subtotal / 100, revenue: revenue / 100, hpp: hpp / 100, profit: profit / 100,
    afterFees: afterFees / 100, qty: sum(basket.items, i => i.qty),
  };
}

const order = z.strictObject({ ...fields, items: z.array(line).min(1).max(100) }).refine(value => {
  const result = amounts(value);
  return result.revenue >= 0 && Object.values(result).every(Number.isSafeInteger);
});
export type OrderInput = z.infer<typeof order>;
const identity = { id: z.uuid(), version: units };
export const saleCommand = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("create"), request: z.uuid(), order }),
  z.strictObject({ kind: z.literal("edit"), ...identity, order }),
  z.strictObject({ kind: z.literal("cancel"), ...identity }),
]);
export type SaleCommand = z.infer<typeof saleCommand>;

export const savedOrder = z.object({
  ...fields, ...identity, number: z.string(), source: z.enum(["manual", "flocktow_csv"]),
  items: z.array(z.object({ ...line.shape, lineId: z.uuid(), name: z.string(), sku: z.string(), variant: z.string() })).min(1).max(100),
});
export type Sale = z.infer<typeof savedOrder>;
export type ImportedSale = Omit<MarketOrder, "items"> & {
  source: "marketplace"; id: string; version: number; number: string; customer: string; fee: number; notes: string;
  items: (MarketOrder["items"][number] & { lineId: string })[]; finance: Finance;
};
export type SalesRow = Sale | ImportedSale;
export type SalesData = { businessId: string; products: StockProduct[]; orders: SalesRow[]; imports?: ImportData };

export function orderInput(sale: Sale): OrderInput {
  const { date, customer, platform, state, shipStatus, payStatus, method, discount, fee, notes } = sale;
  return { date, customer, platform, state, shipStatus, payStatus, method, discount, fee, notes,
    items: sale.items.map(({ productId, lineId, qty, price, expectedCost }) => ({ productId, lineId, qty, price, expectedCost })),
  };
}

export const defaults = { salesSearch: "", salesPlatform: "", salesSource: "", salesState: "", salesShip: "", salesPay: "" };
export type Filters = typeof defaults;

export function filterSales(orders: SalesRow[], [start, end]: Range, filters: Filters) {
  const search = filters.salesSearch.trim().toLowerCase();
  return orders.filter(o => o.date >= start && o.date <= end
    && (filters.salesState ? filters.salesState === o.state : o.source === "marketplace" || o.state === "Selesai")
    && (!filters.salesSource || filters.salesSource === (o.source === "marketplace" ? "Smart Import" : "Manual / CSV"))
    && (!filters.salesPlatform || o.platform === filters.salesPlatform)
    && (!filters.salesShip || o.shipStatus === filters.salesShip)
    && (!filters.salesPay || o.payStatus === filters.salesPay)
    && (!search || [o.number, o.customer, o.platform, ...o.items.flatMap(i => [i.name, i.sku, i.variant, "sourceSku" in i ? i.sourceSku : ""])]
      .join(" ").toLowerCase().includes(search)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
}

export function salesSummary(rows: SalesRow[]) {
  const recognized = rows.filter(o => o.source === "marketplace" ? o.finance.recognized : o.state === "Selesai").map(amounts);
  const revenue = sum(recognized, t => t.revenue);
  const hpp = sum(recognized, t => t.hpp);
  return { revenue: revenue / 100, hpp: hpp / 100, profit: (revenue - hpp) / 100 };
}

export function salesCsv(rows: SalesRow[]) {
  if (rows.some(r => r.source === "marketplace")) {
    // Keep a historical export distinct from the stock-deducting CSV format.
    return csv([["Sumber","Toko","ID eksternal","Tanggal","Platform","Status","SKU sumber","Produk","Jumlah unit",
      "Subtotal produk","Penjualan bersih pesanan","HPP pesanan","Biaya efektif","Laba setelah biaya"],
    ...rows.flatMap(o => {
      const t = totals(o);
      return o.items.map((item, index) => [
        o.source === "marketplace" ? "Smart Import" : o.source === "flocktow_csv" ? "CSV Flocktow" : "Manual", o.source === "marketplace" ? o.store : "",
        o.number, o.date, o.platform, o.state, "sourceSku" in item ? item.sourceSku : item.sku, item.name, item.qty,
        "total" in item ? item.total : lineSubtotal(item), ...index ? ["","","",""] : [t.revenue, t.hpp, o.fee, t.afterFees],
      ]);
    })]);
  }
  const header = ["No Order", "Tanggal", "Customer", "Platform", "SKU", "Qty", "Harga Unit", "Diskon", "Biaya Platform",
    "Status Pengiriman", "Status Pembayaran"];
  // The legacy import format lacks a state column: drafts/cancellations must
  // never re-enter the catalog as completed sales via an exported CSV.
  return csv([header, ...rows.filter(o => o.state === "Selesai").flatMap(o => o.items.map(i =>
    [o.number, o.date, o.customer, o.platform, i.sku, i.qty, i.price, o.discount, o.fee, o.shipStatus, o.payStatus]))]);
}
