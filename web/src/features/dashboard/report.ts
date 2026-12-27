import type { Book, Movement } from "../finance/book";
import { cashTotals, profitTotals, type Summary } from "../finance/report";
import { platforms, ranking, revenue, sum, trend, trendPoints, type Aggregation, type Metrics, type Range } from "./model";

export type BusinessAlerts = { low?: number; unsent?: number; late?: number; warning: string };
export type SidebarData = { summary: Summary; alerts: BusinessAlerts };

function dailyExpenses(book: Book) {
  const expenses = new Map<string, number>();
  for (const e of book.expenses) expenses.set(e.date, (expenses.get(e.date) ?? 0) + e.amount);
  return Array.from(expenses, ([date, amount]) => ({ date, amount }));
}

// The other menus need only daily amounts, the last cash date and the
// depreciation basis. No customer, SKU, order reference or cash memo.
export function sidebarSummary(book: Book): Summary {
  const days = new Map<string, Required<Summary["income"][number]>>();
  for (const order of book.income) {
    const day = days.get(order.date) ?? { date: order.date, count: 0, revenue: 0, hpp: 0, fee: 0 };
    day.count++;
    day.revenue += order.revenue;
    day.hpp += order.hpp;
    day.fee += order.fee;
    days.set(day.date, day);
  }
  return { income: [...days.values()], expenses: dailyExpenses(book), assets: book.assets,
    movements: book.movements.slice(-1).map(({ date }) => ({ date })) };
}

export function dashboardBook(book: Book) {
  const cash = new Map<string, Pick<Movement, "date" | "type" | "amount">>();
  for (const { date, type, amount } of book.movements) {
    const key = date + type;
    cash.set(key, { date, type, amount: (cash.get(key)?.amount ?? 0) + amount });
  }
  return { income: book.income, movements: [...cash.values()], expenses: dailyExpenses(book), assets: book.assets };
}
export type DashboardBook = ReturnType<typeof dashboardBook>;

type Ranked = ReturnType<typeof ranking>[number];
type Rank = "unit" | "revenue";

function topFive(products: Ranked[], by: Rank) {
  return products.toSorted((a, b) => by === "unit" ? b.qty - a.qty : b.rev - a.rev)
    .slice(0, 5).map(p => ({ ...p, rev: p.rev / 100 }));
}

export function dashboardMetrics(book: DashboardBook, range: Range) {
  const profit = profitTotals(book, range);
  const cash = cashTotals(book.movements, range);
  const orders = book.income.filter(o => o.date >= range[0] && o.date <= range[1]);
  const channels = new Map<string, number>();
  const products = new Map<string, Ranked>();
  let sent = 0;
  for (const order of orders) {
    if (order.shipStatus === "Dikirim") sent++;
    channels.set(order.platform, (channels.get(order.platform) ?? 0) + order.revenue);
    for (const item of order.products) {
      const row = products.get(item.id) ?? { id: item.id, name: item.name, sku: item.sku, qty: 0, rev: 0 };
      row.qty += item.qty;
      row.rev += item.revenue;
      products.set(item.id, row);
    }
  }
  const ranked = [...products.values()];
  return {
    range, count: profit.count, rev: profit.revenue / 100, gross: profit.gross / 100, net: profit.net / 100,
    sent, byPlatform: platforms.map(p => (channels.get(p) ?? 0) / 100),
    top: (by: Rank) => topFive(ranked, by),
    points: (by: Aggregation) => trendPoints(orders, by, range, 100),
    reconciliation: { profit, cash },
  };
}

export function demoMetrics(m: Metrics) {
  return {
    range: m.range, count: m.orders.length, rev: m.rev, gross: m.gross, net: m.net,
    sent: m.orders.filter(o => o.shipStatus === "Dikirim").length,
    byPlatform: platforms.map(p => sum(m.orders.filter(o => o.platform === p), revenue)),
    top: (by: Rank) => ranking(m.orders, by),
    points: (by: Aggregation) => trend(m.orders, by, m.range),
  };
}
export type DashboardMetrics = ReturnType<typeof dashboardMetrics> | ReturnType<typeof demoMetrics>;
