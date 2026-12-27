import { describe, expect, it } from "vitest";
import { buildBook } from "../../src/features/finance/book";
import { cashCsv, cashTotals, filterCash, defaults, previousPeriod, profitForRange, profitTotals, reportRange } from "../../src/features/finance/report";
import { dashboardBook, dashboardMetrics, sidebarSummary } from "../../src/features/dashboard/report";
import { savedOrder, salesSummary } from "../../src/features/sales/model";
import { expenseSummary, filterExpenses } from "../../src/features/expenses/model";
import { assetPeriod } from "../../src/features/assets/model";
import type { MarketOrder, Settlement } from "../../src/features/smart-import/schema";
import type { Range } from "../../src/features/dashboard/model";
import { assetExamples } from "../fixtures/asset-examples";
import { expenseExamples } from "../fixtures/expense-examples";
import { financeSale } from "../fixtures/finance-example";

const empty = { sales: [], expenses: [], assets: [], rows: [], stores: [] };
const sale = savedOrder.parse(financeSale);
const november: Range = ["2026-11-01", "2026-11-30"];
const december: Range = ["2026-12-01", "2026-12-31"];
const stores = ["Satu", "Dua"].map((name, i) => ({ id: `80000000-0000-4000-8000-00000000000${i}`, platform: "Shopee" as const, name }));
const market: MarketOrder = {
  kind: "order", ref: "00111111111111111111", store: stores[0].id, platform: "Shopee", original: "Selesai", state: "Selesai",
  date: "2026-11-30", completed: null, discount: 1000, method: "COD", shipStatus: "Dikirim", payStatus: "Lunas",
  items: [{ ...sale.items[0], qty: 2, sourceSku: "001", total: 100000, restocked: 0 }],
};
const payment: Settlement = {
  kind: "income", ref: market.ref, store: market.store, platform: market.platform, date: "2026-12-02", event: "a", category: "",
  net: 87000, sales: 94000, refund: 5000, adj: 0, fees: 6500, topup: 500, admin: 4000, service: 0, process: 0, transaction: 0,
  affiliate: 0, affAds: 0, shipping: 0, returns: 0,
};

describe("Dashboard dan sidebar Owner", () => {
  it("menyamakan semua periode termasuk bulan dengan pencairan saja, piutang, biaya dan penyusutan", () => {
    const book = buildBook({ stores, rows: [market, payment], assets: assetExamples, expenses: expenseExamples,
      sales: [sale, { ...sale, source: "flocktow_csv", payStatus: "Belum Lunas", discount: 0.05, fee: 2.11 },
        { ...sale, state: "Batal" }, { ...sale, state: "Draft", date: "2027-03-01" }] });
    const dashboard = dashboardBook(book), sidebar = sidebarSummary(book);
    for (const period of ["latest", "week", "today", "month", "custom"] as const) {
      const range = reportRange(book, period, "2026-11-19", november);
      expect(reportRange(dashboard, period, "2026-11-19", november)).toEqual(range);
      expect(reportRange(sidebar, period, "2026-11-19", november)).toEqual(range);
      if (period === "latest") expect(range).toEqual(december);
      const profit = profitForRange(book, range);
      const { opening, income, out, net, ending } = cashTotals(book.movements, range);
      const metrics = dashboardMetrics(dashboard, range);
      expect(metrics.net).toBe(profit.net / 100);
      expect(metrics.reconciliation.profit).toEqual(profitTotals(book, range));
      expect(metrics.reconciliation.cash).toMatchObject({ opening, income, out, net, ending });
      expect(profitTotals(sidebar, range)).toEqual(metrics.reconciliation.profit);
    }
    expect(dashboardMetrics(dashboard, november)).toMatchObject({ count: 3, sent: 1, rev: 193999.95 });
    expect(JSON.stringify(dashboard)).not.toContain(sale.customer);
    expect(JSON.stringify(sidebar)).not.toContain(sale.items[0].sku);
    expect(JSON.stringify(sidebar)).not.toContain(market.ref);
  });
  it("mengurutkan berdasarkan unit atau omzet dan membagikan diskon sampai satu sen menurut ID produk", () => {
    const item = sale.items[0];
    const split = { ...sale, discount: 0.01, items: [
      { ...item, productId: "a", qty: 2, price: 1 }, { ...item, productId: "b", price: 3 },
      { ...item, productId: "a", price: 0.5 },
    ] };
    const metrics = dashboardMetrics(dashboardBook(buildBook({ ...empty, sales: [split] })), november);
    expect(metrics.top("unit")).toMatchObject([{ id: "a", qty: 3, rev: 2.5 }, { id: "b", qty: 1, rev: 2.99 }]);
    expect(metrics.top("revenue")[0].id).toBe("b");
    expect(metrics.rev).toBe(5.49);
  });
  it("mempertahankan total netto, HPP koreksi retur dan jumlah pesanan lintas toko", () => {
    const returned = { ...market, state: "Retur" as const, items: [{ ...market.items[0], restocked: 1 }] };
    const rows = [returned, payment, { ...market, store: stores[1].id }, { ...payment, store: stores[1].id, sales: -10, net: -20 }];
    const book = buildBook({ ...empty, rows, stores });
    const m = dashboardMetrics(dashboardBook(book), november);
    expect(m).toMatchObject({ rev: 93990, gross: 18990, count: 2, sent: 2 });
    expect(m.top("unit")).toMatchObject([{ qty: 4, rev: 93990 }]);
    expect(m.points("mingguan")).toEqual([{ label: "11-30", revenue: 93990, profit: 18990 }]);
    expect(m.reconciliation.cash.net).toBe(0);
    expect(dashboardMetrics(dashboardBook(book), december).reconciliation.cash.net).toBe(8698000);
  });
  it("menangani bisnis kosong, dua mutasi searah pada hari yang sama dan bulan kabisat", () => {
    const book = buildBook(empty);
    const range = reportRange(sidebarSummary(book), "latest", "2024-02-17", november);
    expect(range).toEqual(["2024-02-01", "2024-02-29"]);
    const metrics = dashboardMetrics(dashboardBook(book), range);
    expect(metrics.top("unit")).toEqual([]);
    expect(metrics.points("bulanan").map(p => p.profit)).toEqual([0, 0]);
    const two = dashboardBook(buildBook({ ...empty, sales: [sale, { ...sale, id: "2", fee: 0.01 }] }));
    expect(two.movements).toHaveLength(2);
    expect(dashboardMetrics(two, november).reconciliation.cash).toMatchObject({ out: 1, income: 10000000, net: 9999999 });
  });
});

describe("Arus kas dan profitabilitas bisnis", () => {
  it("saldo nol, bulan terbaru, periode sebelumnya dan hari kabisat", () => {
    const book = buildBook(empty);
    expect(reportRange(book, "latest", "2026-12-19", november)).toEqual(december);
    expect(cashTotals([], november)).toMatchObject({ opening: 0, income: 0, out: 0, ending: 0, net: 0, rows: [] });
    expect(profitForRange(book, november)).toMatchObject({ count: 0, net: 0, hpp: 0, expenses: 0, revenue: 0 });
    expect(previousPeriod(["2024-03-01", "2024-03-02"])).toEqual({ duration: 2, range: ["2024-02-28", "2024-02-29"] });
    expect(previousPeriod(["2026-01-01", "2026-01-01"]).range).toEqual(["2025-12-31", "2025-12-31"]);
  });
  it("manual dan CSV memakai diskon, HPP dan fee historis; piutang hanya di laba", () => {
    const sales = [
      { ...sale, fee: 500.01, discount: 99.99 },
      { ...sale, source: "flocktow_csv" as const, id: "csv", fee: 1250 },
      { ...sale, payStatus: "Belum Lunas" as const, fee: 50 },
      { ...sale, state: "Draft" as const }, { ...sale, state: "Batal" as const },
    ];
    const book = buildBook({ ...empty, sales });
    expect(profitForRange(book, november)).toMatchObject({ count: 3, revenue: 14990001, hpp: 7500000, fee: 180001, net: 7310000 });
    expect(cashTotals(book.movements, november)).toMatchObject({ income: 9990001, out: 175001, ending: 9815000 });
    expect(book.movements).toHaveLength(4);
    expect(cashTotals(book.movements, december)).toMatchObject({ opening: 9815000, ending: 9815000, rows: [] });
  });
  it("mencocokkan beberapa pencairan dan koreksi per toko, termasuk dana negatif dan urutan terbalik", () => {
    const rows = [payment, { ...payment, event: "b", date: "2026-12-03", net: 1000, sales: 1000, refund: 0, topup: 0 },
      { ...payment, event: "c", kind: "adjust" as const, date: "2027-01-01", adj: -2000, refund: 0, topup: 0 },
      { ...payment, store: stores[1].id }, market];
    const book = buildBook({ ...empty, rows, stores });
    expect(book.pending).toBe(1);
    expect(reportRange(book, "latest", "2026-12-10", november)).toEqual(["2027-01-01", "2027-01-31"]);
    expect(profitForRange(book, november)).toMatchObject({ count: 1, revenue: 9500000, fee: 850000, hpp: 5000000, net: 3650000 });
    expect(profitForRange(book, december).count).toBe(0);
    expect(cashTotals(book.movements, november).rows).toHaveLength(0);
    expect(cashTotals(book.movements, december)).toMatchObject({ income: 8800000, out: 0, ending: 8800000 });
    expect(cashTotals(book.movements, ["2027-01-01", "2027-01-01"])).toMatchObject({ opening: 8800000, out: 200000, ending: 8600000 });
    expect(buildBook({ ...empty, stores, rows: rows.toReversed() }).movements).toEqual(book.movements);
    const both = buildBook({ ...empty, stores, rows: [...rows, { ...market, store: stores[1].id }] });
    expect(both.pending).toBe(0);
    expect(both.movements.map(m => m.description)).toContain("Saldo Shopee · Dua");
    expect(cashTotals(both.movements, december).income).toBe(17500000);
  });
  it("menahan dana sebelum pesanan, tanpa tanggal atau tanpa nominal; laba tetap mengikuti pengakuan", () => {
    const missing = buildBook({ ...empty, stores, rows: [payment] });
    expect(missing).toMatchObject({ pending: 1, movements: [], income: [] });
    for (const row of [{ ...payment, net: null, sales: null }, { ...payment, date: null }]) {
      const book = buildBook({ ...empty, stores, rows: [market, row] });
      expect(book.incomplete).toBe(1);
      expect(book.movements).toHaveLength(0);
      expect(profitForRange(book, november)).toMatchObject({ revenue: 9400000, fee: 650000 });
    }
    for (const state of ["Batal", "Diproses", "Retur"] as const) {
      expect(buildBook({ ...empty, stores, rows: [{ ...market, state }] }).income).toHaveLength(0);
    }
  });
  it("retur diakui dengan penghasilan, koreksi HPP mengubah laba tanpa mengubah kas", () => {
    const returned = { ...market, state: "Retur" as const };
    const before = buildBook({ ...empty, stores, rows: [returned, payment] });
    const corrected = buildBook({ ...empty, stores, rows: [{ ...returned, items: [{ ...market.items[0], restocked: 1 }] }, payment] });
    expect(corrected.movements).toEqual(before.movements);
    expect(profitForRange(before, november).hpp).toBe(5000000);
    expect(profitForRange(corrected, november)).toMatchObject({ hpp: 2500000, gross: 6900000, product: { gross: 6900000 } });
  });
  it("iklan masuk satu kali dari Operasional, top-up dikoreksi di biaya efektif", () => {
    const ad = { kind: "ad" as const, amount: 500, ref: "iklan", store: payment.store, platform: payment.platform, date: market.date, name: "Iklan" };
    const expense = { ...expenseExamples[0], source: "marketplace" as const, date: ad.date, amount: ad.amount, status: "Lunas" as const,
      method: "Saldo iklan" as const, store: ad.store, platform: ad.platform };
    const book = buildBook({ ...empty, stores, rows: [payment, ad, market], expenses: [expense] });
    expect(profitForRange(book, november)).toMatchObject({ fee: 650000, expenses: 50000, net: 3700000 });
    expect(cashTotals(book.movements, november)).toMatchObject({ out: 50000, net: -50000 });
    expect(cashTotals(book.movements, december)).toMatchObject({ income: 8700000, out: 0 });
  });
  it("mencocokkan pembelian aset, penyusutan dan biaya antarperiode", () => {
    const book = buildBook({ ...empty, assets: assetExamples, expenses: expenseExamples });
    expect(profitForRange(book, november)).toMatchObject({ expenses: 857500000, depreciation: 73606230, net: -931106230 });
    const cash = cashTotals(book.movements, november);
    expect(cash).toMatchObject({ opening: -6087500000, out: 770000000, ending: -6857500000 });
    expect(cash.daily.at(-1)?.balance).toBe(cash.ending);
    expect(cash.categories.reduce((n, [, amount]) => n + amount, 0)).toBe(cash.out);
    const inactive = buildBook({ ...empty, assets: [{ ...assetExamples[0], status: "Nonaktif" }] });
    expect(inactive.movements).toHaveLength(1);
    expect(inactive.movements[0]).toMatchObject({ ref: "AST-01", amount: 185000000, date: "2026-04-05" });
    expect(profitForRange(inactive, november).depreciation).toBeGreaterThan(0);
  });
  it("merekonsiliasi angka Penjualan, Operasional dan Investasi sampai sen terakhir", () => {
    const sales = [{ ...sale, fee: 2000.15, discount: 20.45 }];
    const expenses = [...expenseExamples, { ...expenseExamples[0], date: sale.date, amount: 13.09, status: "Lunas" as const }];
    const assets = [...assetExamples, { ...assetExamples[0], id: "lain", number: 8, date: sale.date, cost: 200000.19 }];
    const book = buildBook({ ...empty, sales, expenses, assets });
    const orders = salesSummary(sales), costs = expenseSummary(filterExpenses(expenses, november));
    const purchases = assetPeriod(assets, november);
    const result = profitForRange(book, november);
    expect(result).toMatchObject({ revenue: Math.round(orders.revenue * 100), hpp: orders.hpp * 100,
      expenses: Math.round(costs.total * 100), depreciation: Math.round(purchases.depreciation * 100) });
    expect(result.net).toBe(Math.round((orders.profit - sales[0].fee - costs.total - purchases.depreciation) * 100));
    const cash = cashTotals(book.movements, november);
    expect(cash.out).toBe(Math.round((costs.paid + purchases.cashOut + sales[0].fee) * 100));
    expect(cash.net).toBe(result.revenue - cash.out);
    expect(cashTotals(book.movements, december).opening).toBe(cash.ending);
    const halves: Range[] = [[november[0], "2026-11-18"], ["2026-11-19", november[1]]];
    expect(halves.reduce((sum, range) => sum + profitForRange(book, range).net, 0)).toBe(result.net);
  });
  it("menghitung koreksi positif, pencairan negatif dan fee efektif negatif tanpa membalik kas dua kali", () => {
    const rows = [market, { ...payment, net: -123.45, topup: 0 }, {
      ...payment, kind: "adjust" as const, adj: 95000.05, topup: 0, refund: 0, date: "2026-12-03",
    }];
    const book = buildBook({ ...empty, stores, rows });
    expect(cashTotals(book.movements, december)).toMatchObject({ income: 9500005, out: 12345, net: 9487660 });
    expect(profitForRange(book, november)).toMatchObject({ revenue: 9400000, fee: -87660, net: 4487660 });
    expect(book.movements.map(m => m.type)).toEqual(["Keluar", "Masuk"]);
  });
  it("mengalokasikan sisa satu sen dan mempertahankan ID teks serta keamanan CSV", () => {
    const split = { ...sale, number: '=SUM("x")', items: Array.from({ length: 3 }, (_, i) => ({ ...sale.items[0], productId: String(i), price: 1 })), discount: 0.01 };
    const book = buildBook({ ...empty, sales: [split] });
    expect(book.income[0].products.reduce((n, p) => n + p.gross, 0)).toBe(profitForRange(book, november).gross);
    const rows = filterCash(book.movements, { ...defaults, search: "sum", type: "Masuk" });
    expect(cashCsv(rows)).toContain(`"'=SUM(""x"")"`);
    expect(cashCsv(rows)).toContain('"2.99"');
  });
  it("menolak nominal gabungan tidak aman sebelum laporan diterbitkan", () => {
    const large = { ...sale, items: [{ ...sale.items[0], price: 40000000000000 }] };
    expect(() => buildBook({ ...empty, sales: [large, large] })).toThrow(/melampaui/);
  });
  it("mempertahankan presisi sen setelah diskon pada penjualan Rp36 triliun", () => {
    const large = { ...sale, items: [{ ...sale.items[0], qty: 36, price: 1e12 }], discount: 0.05 };
    const sales = [large];
    const book = buildBook({ ...empty, sales });
    const revenue = 3_600_000_000_000_000 - 5;
    expect(salesSummary(sales).revenue).toBe(revenue / 100);
    expect(salesSummary([{ ...sale, items: [{ ...sale.items[0], price: revenue / 100 }] }]).revenue).toBe(revenue / 100);
    expect(profitForRange(book, november)).toMatchObject({ revenue, net: revenue - 36 * 25000 * 100 });
    expect(cashTotals(book.movements, november).ending).toBe(revenue);
    expect(cashCsv(book.movements)).toContain('"35999999999999.95"');
  });
});
