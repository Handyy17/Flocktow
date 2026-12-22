import { z } from "zod";
import { csv } from "../../lib/csv";
import { platforms, sum, type Range } from "../dashboard/model";
import type { StockProduct } from "../inventory/model";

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
type Basket = { items: Pick<Line, "qty" | "price" | "expectedCost">[]; discount: number; fee: number };
const lineCents = (item: Pick<Line, "qty" | "price">) => item.qty * cents(item.price);
export const lineSubtotal = (item: Pick<Line, "qty" | "price">) => lineCents(item) / 100;

function amounts({ items, discount, fee }: Basket) {
  const subtotal = sum(items, lineCents);
  const hpp = sum(items, i => i.qty * cents(i.expectedCost));
  const revenue = subtotal - cents(discount);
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
  ...fields, ...identity, number: z.string(), source: z.literal("manual"),
  items: z.array(z.object({ ...line.shape, lineId: z.uuid(), name: z.string(), sku: z.string(), variant: z.string() })).min(1).max(100),
});
export type Sale = z.infer<typeof savedOrder>;
export type SalesData = { businessId: string; products: StockProduct[]; orders: Sale[] };

export function orderInput(sale: Sale): OrderInput {
  const { date, customer, platform, state, shipStatus, payStatus, method, discount, fee, notes } = sale;
  return { date, customer, platform, state, shipStatus, payStatus, method, discount, fee, notes,
    items: sale.items.map(({ productId, lineId, qty, price, expectedCost }) => ({ productId, lineId, qty, price, expectedCost })),
  };
}

export const defaults = { salesSearch: "", salesPlatform: "", salesSource: "", salesState: "", salesShip: "", salesPay: "" };
export type Filters = typeof defaults;

export function filterSales(orders: Sale[], [start, end]: Range, filters: Filters) {
  const search = filters.salesSearch.trim().toLowerCase();
  return orders.filter(o => o.date >= start && o.date <= end && o.state === (filters.salesState || "Selesai")
    && (!filters.salesSource || filters.salesSource === "Manual / CSV")
    && (!filters.salesPlatform || o.platform === filters.salesPlatform)
    && (!filters.salesShip || o.shipStatus === filters.salesShip)
    && (!filters.salesPay || o.payStatus === filters.salesPay)
    && (!search || [o.number, o.customer, o.platform, ...o.items.flatMap(i => [i.name, i.sku, i.variant])]
      .join(" ").toLowerCase().includes(search)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
}

export function salesSummary(rows: Sale[]) {
  const recognized = rows.filter(o => o.state === "Selesai").map(amounts);
  const revenue = sum(recognized, t => t.revenue);
  const hpp = sum(recognized, t => t.hpp);
  return { revenue: revenue / 100, hpp: hpp / 100, profit: (revenue - hpp) / 100 };
}

export function salesCsv(rows: Sale[]) {
  const header = ["No Order", "Tanggal", "Customer", "Platform", "SKU", "Qty", "Harga Unit", "Diskon", "Biaya Platform",
    "Status Pengiriman", "Status Pembayaran"];
  // The legacy import format lacks a state column: drafts/cancellations must
  // never re-enter the catalog as completed sales via an exported CSV.
  return csv([header, ...rows.filter(o => o.state === "Selesai").flatMap(o => o.items.map(i =>
    [o.number, o.date, o.customer, o.platform, i.sku, i.qty, i.price, o.discount, o.fee, o.shipStatus, o.payStatus]))]);
}
