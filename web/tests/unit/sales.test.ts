import { describe, expect, it } from "vitest";
import { getRange, type Range } from "../../src/features/dashboard/model";
import {
  defaults, filterSales, lineSubtotal, orderInput, saleCommand, salesCsv, salesSummary, totals, type Sale,
} from "../../src/features/sales/model";

const id = "60000000-0000-4000-8000-000000000001";
const line = { lineId: id, productId: id, expectedCost: 32000, price: 53000, qty: 2,
  sku: "FLK-0001", name: "Basic Tee", variant: "M / Hitam" };
const sale: Sale = { id, number: "ORD-2", version: 1, date: "2027-02-04", customer: "Pelanggan Uji", platform: "TikTok",
  state: "Selesai", shipStatus: "Belum Dikirim", payStatus: "Lunas", method: "QRIS", source: "manual",
  items: [line, { ...line, lineId: "60000000-0000-4000-8000-000000000002", qty: 1, price: 35000 }],
  fee: 9000, discount: 1000, notes: "" };
const range: Range = ["2027-02-01", "2027-02-28"];
const order = orderInput(sale);
const create = { kind: "create", request: id, order: { ...order, items: [{ productId: id, expectedCost: 32000, qty: 1, price: 53000 }] } };

describe("Penjualan manual", () => {
  it("menghitung diskon sekali, tanpa mengurangi biaya pada profit kotor", () => {
    expect(totals(sale)).toEqual({ subtotal: 141000, revenue: 140000, hpp: 96000, profit: 44000, afterFees: 35000, qty: 3 });
    expect(totals({ items: [{ qty: 3, price: 0.1, expectedCost: 0.07 }], discount: 0.1, fee: 0.02 }))
      .toMatchObject({ subtotal: 0.3, revenue: 0.2, hpp: 0.21, profit: -0.01, afterFees: -0.03 });
  });
  it("mengizinkan harga nol dan pesanan rugi, menolak diskon berlebih", () => {
    const free = { ...order, items: [{ ...order.items[0], price: 0 }], discount: 0 };
    expect(totals(free)).toMatchObject({ revenue: 0, profit: -64000 });
    expect(saleCommand.safeParse({ ...create, order: free }).success).toBe(true);
    expect(saleCommand.safeParse({ ...create, order: { ...free, discount: 1 } }).success).toBe(false);
  });
  it("menyamakan pecahan pada baris detail, form dan KPI serta menolak total tidak presisi", () => {
    const item = { ...line, qty: 50, price: 1.15, expectedCost: 0.3 };
    const fractional = { ...sale, items: [item], discount: 0.04, fee: 0.01 };
    expect(lineSubtotal(item)).toBe(57.5);
    expect(totals(fractional)).toMatchObject({ subtotal: 57.5, revenue: 57.46, hpp: 15, afterFees: 42.45 });
    expect(salesSummary([fractional, fractional])).toEqual({ revenue: 114.92, hpp: 30, profit: 84.92 });
    const expensive = { ...create.order.items[0], qty: 100_000_000, price: 1_000_000 };
    expect(saleCommand.safeParse({ ...create, order: { ...create.order, items: [expensive] } }).success).toBe(false);
  });
  it("memvalidasi domain transaksi, UUID, versi dan sumber", () => {
    expect(saleCommand.safeParse(create).success).toBe(true);
    expect(saleCommand.safeParse({ kind: "edit", order, id, version: 1 }).success).toBe(true);
    expect(saleCommand.safeParse({ kind: "cancel", id, version: 0 }).success).toBe(false);
    expect(saleCommand.safeParse({ ...create, request: "demo" }).success).toBe(false);
    for (const change of [{ items: [] }, { items: Array(101).fill(order.items[0]) }, { customer: "   " },
      { fee: -1 }, { discount: 1.001 }, { date: "2026-02-29" }, { source: "marketplace" }, { source: "flocktow_csv" },
      { platform: "Lain" }, { state: "Retur" }, { shipStatus: "?" }, { method: "?" }, { payStatus: "?" }]) {
      expect(saleCommand.safeParse({ ...create, order: { ...order, ...change } }).success).toBe(false);
    }
    for (const change of [{ qty: 0 }, { qty: 1.5 }, { price: -1 }, { expectedCost: -2 }, { cost: 1 }, { productId: "PRD-01" }]) {
      expect(saleCommand.safeParse({ ...create, order: { ...order, items: [{ ...order.items[0], ...change }] } }).success).toBe(false);
    }
  });
  it("membatasi bulan terakhir ke data bisnis dan menyaring status, tanggal, SKU serta varian", () => {
    const orders: Sale[] = [sale, { ...sale, state: "Draft" }, { ...sale, state: "Batal" },
      { ...sale, date: "2026-12-19" }, { ...sale, number: "ORD-3" }];
    expect(getRange({ orders, expenses: [] }, "latest", "2026-12-19", range)).toEqual(range);
    expect(filterSales(orders, range, defaults).map(o => o.number)).toEqual(["ORD-3", "ORD-2"]);
    for (const salesSearch of ["flk-0001", "hitam", "pelanggan", "basic", "tiktok"]) {
      expect(filterSales(orders, range, { ...defaults, salesSearch })).toHaveLength(2);
    }
    expect(filterSales(orders, range, { ...defaults, salesShip: "Dikirim" })).toHaveLength(0);
    expect(filterSales(orders, range, { ...defaults, salesSource: "Smart Import" })).toHaveLength(0);
    expect(filterSales(orders, range, { ...defaults, salesState: "Draft" })).toHaveLength(1);
    expect(salesSummary(orders.slice(0, 3))).toEqual({ revenue: 140000, hpp: 96000, profit: 44000 });
  });
  it("mengekspor satu baris per item, mencegah formula dan mengabaikan pesanan tidak diakui", () => {
    const file = salesCsv([{ ...sale, customer: '=SUM(1,2)"' }, { ...sale, state: "Batal" }, { ...sale, state: "Draft" }]);
    expect(file.startsWith('\ufeff"No Order","Tanggal"')).toBe(true);
    expect(file.split("\r\n")).toHaveLength(3);
    expect(file).toContain(`"'=SUM(1,2)"""`);
    expect(file).toContain('"FLK-0001","1","35000","1000","9000"');
  });
});
