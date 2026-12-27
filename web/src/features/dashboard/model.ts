import { z } from "zod";
import { dateAt, daysAfter } from "../../lib/format";
import { periodDepreciationCents } from "../assets/depreciation";
import { isLate } from "../attendance/time";

export const platforms = ["TikTok", "Shopee", "Instagram", "WhatsApp", "Offline"] as const;
export const adPlatforms = ["Google Ads", "Instagram Ads", "Shopee Ads", "TikTok Ads"] as const;
export const campaignStates = ["Aktif", "Selesai", "Ditunda"] as const;
export const periods = {
  latest: "Bulan terakhir data", today: "Hari ini", week: "7 hari terakhir",
  month: "Bulan ini", custom: "Rentang custom",
};
export type Period = keyof typeof periods;
export type Range = [string, string];
export type Aggregation = "harian" | "mingguan" | "bulanan";

export const campaignSchema = z.object({
  id: z.string(), name: z.string().trim().min(1), platform: z.enum(adPlatforms),
  start: z.iso.date(), end: z.iso.date(), status: z.enum(campaignStates),
  spend: z.number().nonnegative(), clicks: z.number().nonnegative(),
  conversions: z.number().nonnegative(), attributedRevenue: z.number().nonnegative(),
  expenseId: z.string(),
}).refine(c => c.start <= c.end);
export type Campaign = z.infer<typeof campaignSchema>;

// Shape consumed by the dashboard. Only the isolated demo can supply browser data.
const item = z.object({
  productId: z.string(), sku: z.string(), name: z.string(), qty: z.number(),
  cost: z.number(), price: z.number(), restocked: z.number().optional(),
});
const orderSchema = z.object({
  id: z.string(), date: z.iso.date(), platform: z.string(), state: z.string(),
  shipStatus: z.string(), discount: z.number(), fee: z.number(), items: z.array(item),
  smart: z.boolean().optional(), recognized: z.boolean().optional(), netRevenue: z.number().optional(),
});
const productSchema = z.object({
  id: z.string(), sku: z.string(), name: z.string(), barcode: z.string(),
  variant: z.string(), category: z.string(), location: z.string(), stock: z.number(),
  minimum: z.number(), active: z.boolean(), cost: z.number(), price: z.number(),
});
export const dashboardSchema = z.object({
  orders: z.array(orderSchema), products: z.array(productSchema),
  expenses: z.array(z.object({ id: z.string(), date: z.iso.date(), category: z.string(), amount: z.number() })),
  assets: z.array(z.object({ date: z.iso.date(), cost: z.number(), residual: z.number(), life: z.number().positive() })),
  campaigns: z.array(campaignSchema),
  movements: z.array(z.object({
    productId: z.string(), timestamp: z.iso.datetime({ offset: true }), type: z.string(), delta: z.number(),
  })),
  attendance: z.array(z.object({ date: z.iso.date(), checkIn: z.string().nullable(), shiftStart: z.string() })),
});
export type DashboardData = z.infer<typeof dashboardSchema>;
export type Product = z.infer<typeof productSchema>;
export type Order = z.infer<typeof orderSchema>;

export function sum<T>(items: T[], value: (row: T) => number) {
  return items.reduce((result, row) => result + value(row), 0);
}

type Dated = { date: string }[];
export function getRange(data: { orders: Dated; expenses: Dated } | { purchases: Dated } | { attendance: Dated }, period: Period, now: string, custom: Range): Range {
  switch (period) {
    case "custom": return custom;
    case "today": return [now, now];
    case "week": return [daysAfter(now, -6), now];
    case "month": return [`${now.slice(0, 7)}-01`, now];
    case "latest": {
      const rows = "orders" in data ? [...data.orders, ...data.expenses] : "purchases" in data ? data.purchases : data.attendance;
      const last = rows.reduce((date, row) => row.date > date ? row.date : date, "") || now;
      const month = last.slice(0, 7);
      return [`${month}-01`, dateAt(new Date(last).setUTCMonth(+month.slice(5), 0))];
    }
  }
}

const gross = (o: Order) => sum(o.items, i => i.qty * i.price);
export const revenue = (o: Order) => o.smart ? o.netRevenue ?? 0 : Math.max(0, gross(o) - o.discount);
export const cost = (o: Order) => sum(o.items, i => (i.qty - (i.restocked ?? 0)) * i.cost);

export function metrics(data: DashboardData, range: Range) {
  const [start, end] = range;
  const inRange = (x: { date: string }) => x.date >= start && x.date <= end;
  const orders = data.orders.filter(o => inRange(o) &&
    (o.smart ? o.recognized : o.state !== "Batal" && o.state !== "Draft"));
  const rev = sum(orders, revenue);
  const hpp = sum(orders, cost);
  const fee = sum(orders, o => o.fee);
  const expenses = sum(data.expenses.filter(inRange), e => e.amount);
  const depr = periodDepreciationCents(data.assets, range) / 100;
  const net = rev - hpp - fee - expenses - depr;
  const campaigns = data.campaigns.filter(c => c.start <= end && c.end >= start);
  return { range, orders, rev, hpp, gross: rev - hpp, fee, expenses, depr, net, campaigns };
}
export type Metrics = ReturnType<typeof metrics>;

export function notifications(data: DashboardData, today: string) {
  return {
    low: data.products.filter(p => p.active && p.stock <= p.minimum).length,
    unsent: data.orders.filter(o => o.state !== "Batal" && o.shipStatus === "Belum Dikirim").length,
    late: data.attendance.filter(a => a.date === today && isLate(a)).length,
  };
}

export function trend(orders: Order[], aggregation: Aggregation, [start, end]: Range) {
  return trendPoints(orders.map(o => ({ date: o.date, revenue: revenue(o), hpp: cost(o) })), aggregation, [start, end], 1);
}

export function trendPoints(orders: { date: string; revenue: number; hpp: number }[], aggregation: Aggregation,
  [start, end]: Range, scale: 1 | 100) {
  const grouped = new Map<string, { revenue: number; profit: number }>();
  for (const order of orders) {
    let key = order.date;
    if (aggregation === "mingguan") key = daysAfter(key, -((new Date(key).getUTCDay() + 6) % 7));
    if (aggregation === "bulanan") key = key.slice(0, 7);
    const point = grouped.get(key) ?? { revenue: 0, profit: 0 };
    point.revenue += order.revenue;
    point.profit += order.revenue - order.hpp;
    grouped.set(key, point);
  }
  // Keep the daily reference's flat line for empty weekly/monthly ranges too.
  const keys = grouped.size ? [...grouped.keys()].sort() : [start, end];
  return keys.map(key => ({
    label: aggregation === "bulanan" ? `${key.slice(5, 7)}/${key.slice(2, 4)}` : key.slice(5),
    revenue: (grouped.get(key)?.revenue ?? 0) / scale,
    profit: (grouped.get(key)?.profit ?? 0) / scale,
  }));
}

export function ranking(orders: Order[], by: "unit" | "revenue") {
  const products = new Map<string, { id: string; name: string; sku: string; qty: number; rev: number }>();
  for (const order of orders) {
    const subtotal = Math.max(gross(order), 1);
    for (const it of order.items) {
      const row = products.get(it.productId) ?? { id: it.productId, name: it.name, sku: it.sku, qty: 0, rev: 0 };
      const line = it.qty * it.price;
      row.qty += it.qty;
      row.rev += order.smart ? revenue(order) * line / subtotal : line - order.discount * line / subtotal;
      products.set(it.productId, row);
    }
  }
  return [...products.values()].sort((a, b) => by === "unit" ? b.qty - a.qty : b.rev - a.rev).slice(0, 5);
}
