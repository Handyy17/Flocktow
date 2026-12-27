import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { utils, write } from "xlsx";
import { detect, type Sheet } from "../../src/features/smart-import/detect";
import { reconcile } from "../../src/features/smart-import/finance";
import { review } from "../../src/features/smart-import/normalize";
import { entry, entryKey, type ImportData, type Settlement } from "../../src/features/smart-import/schema";
import { validateFile, workbook } from "../../src/features/smart-import/workbook";
import { buildBook } from "../../src/features/finance/book";
import { cashTotals, profitForRange, profitTotals } from "../../src/features/finance/report";
import { dashboardBook, dashboardMetrics, sidebarSummary } from "../../src/features/dashboard/report";

const data: ImportData = { revision: 0, rows: [], stores: [
  { id: "80000000-0000-4000-8000-000000000001", platform: "Shopee", name: "Shopee" },
  { id: "80000000-0000-4000-8000-000000000002", platform: "TikTok", name: "TikTok" },
] };
const products = Array.from({ length: 12 }, (_, i) => ({
  id: `90000000-0000-4000-8000-${String(i+1).padStart(12,"0")}`, sku: `FLK-${1001+i}`,
  name: `Uji ${i}`, cost: 32000 + (i % 7) * 13000, variant: "", category: "", location: "",
  size: "", color: "", price: 0, barcode: "", stock: 0, minimum: 0, active: true,
}));
const sheets = [
  "Shopee_Income.sudah-dilepas_20261201-20261219.xlsx", "Shopee_Order.all_20261201-20261219.xlsx",
  "TikTokShop_income_20261219220000.xlsx", "TikTokShop_OrderSKUList_20261219.xlsx",
].flatMap((file, i) => workbook(file, Uint8Array.from(readFileSync(`../backup/example-csv/${file}`)).buffer)
  .map(sh => detect(sh, i, data.stores)));
const csv = (text: string, file = "Shopee.csv") => detect(workbook(file, new TextEncoder().encode(text).buffer)[0], 0, data.stores);
const run = (s: Sheet[], previous = data) => review(s, previous, products, new Map());
const expected = { recognized: 18, revenue: 3292000, refund: 205000, admin: 253645, fee: 375885,
  net: 2916115, hpp: 1936000, profit: 980115 };
const header = "No. Pesanan,Tanggal,Status,SKU,Jumlah,Harga Unit\n";

describe("Smart Import", () => {
  it("membandingkan seluruh field terhadap contoh HTML, memisahkan perubahan yang tidak cocok", () => {
    const sql = readFileSync("../supabase/fixtures/import.sql", "utf8");
    const examples = entry.array().parse(JSON.parse(sql.split("$sample$")[1]));
    const catalog = products.map(p => {
      const item = examples.flatMap(r => r.kind === "order" ? r.items : []).find(i => i.sku === p.sku)!;
      return { ...p, name: item.name, variant: item.variant };
    });
    const result = review(sheets, { ...data, examples }, catalog, new Map());
    const byKey = new Map(examples.map(e => [entryKey(e),e]));
    for (const row of result.rows) expect(row).toEqual(byKey.get(entryKey(row)));
    expect(result.samples).toBe(43);
    const mixed = review([...sheets, csv(header + "261201FTD00000,2026-12-03,Selesai,FLK-1001,1,1000")],
      { ...data, examples }, catalog, new Map());
    expect(mixed.samples).toBe(43);
    expect(mixed.changes).toHaveLength(44);
    const changed = review(sheets, { ...data, examples }, catalog.map(p => p.sku === "FLK-1001" ? { ...p, cost: 1 } : p), new Map());
    // The matching settlements for altered orders must also leave the sample group.
    const altered = new Set(examples.filter(r => r.kind === "order" && r.items.some(i => i.sku === "FLK-1001")).map(r => r.ref));
    expect(changed.samples).toBe(examples.filter(r => !altered.has(r.ref)).length);
  });
  it("memilih 5 dari 10 lembar, menjaga ID panjang dan merekonsiliasi HPP tanpa stok", () => {
    const plan = run(sheets);
    expect(sheets).toHaveLength(10);
    expect(plan.active.map(s => s.name)).toEqual(["Income","Adjustment","Pesanan","Order details","OrderSKUList"]);
    expect(plan.errors).toEqual([]);
    expect(plan.created).toBe(24);
    expect(plan.ledger).toHaveLength(19);
    expect(plan.ledger.filter(l => l.kind === "adjust").map(l => l.adj)).toEqual([-2000]);
    expect(plan.summary).toEqual(expected);
    const book = buildBook({ sales: [], expenses: [], assets: [], stores: data.stores, rows: plan.rows });
    expect(profitForRange(book, ["2026-12-01", "2026-12-19"])).toMatchObject({ count: 18, revenue: 329200000,
      hpp: 193600000, fee: 37588500, net: 98011500 });
    expect(cashTotals(book.movements, ["2026-12-01", "2026-12-19"])).toMatchObject({ income: 291811500, out: 200000, net: 291611500 });
    const dashboard = dashboardMetrics(dashboardBook(book), ["2026-12-01", "2026-12-19"]);
    expect(dashboard).toMatchObject({ count: 18, sent: 18, rev: 3292000, gross: 1356000, net: 980115,
      byPlatform: [1943000, 1349000, 0, 0, 0] });
    expect(dashboard.reconciliation.cash).toMatchObject({ income: 291811500, out: 200000, net: 291611500 });
    expect(dashboard.reconciliation.profit).toMatchObject({ hpp: 193600000, fee: 37588500, net: 98011500 });
    expect(profitTotals(sidebarSummary(book), dashboard.range)).toEqual(dashboard.reconciliation.profit);
    for (const aggregation of ["harian", "mingguan", "bulanan"] as const) {
      const points = dashboard.points(aggregation);
      expect(points.reduce((s, p) => s + p.revenue, 0)).toBe(3292000);
      expect(points.reduce((s, p) => s + p.profit, 0)).toBe(1356000);
    }
    expect(plan.preview.find(x => x.order.platform === "TikTok")?.order.ref).toBe("583290010008000101");
    for (const platform of ["Shopee", "TikTok"]) {
      const part = reconcile([], plan.rows.filter(x => x.platform === platform));
      expect(part.created).toBe(12);
      expect(part.summary).toEqual(platform === "Shopee"
        ? { recognized: 9, revenue: 1349000, refund: 187000, admin: 107920, fee: 155240, net: 1193760, hpp: 877000, profit: 316760 }
        : { recognized: 9, revenue: 1943000, refund: 18000, admin: 145725, fee: 220645, net: 1722355, hpp: 1059000, profit: 663355 });
    }
    expect(products.every(p => p.stock === 0)).toBe(true);
  });
  it("menerima kedua urutan, pengulangan identik dan pergantian HPP master", () => {
    const orders = sheets.filter(sh => sh.type === "orders"), income = sheets.filter(sh => sh.type !== "orders");
    const early = run(income), late = run(orders, { ...data, rows: early.rows });
    expect(early.pending).toBe(18);
    expect(late.pending).toBe(0);
    expect(late.summary).toEqual(expected);
    const combined = { ...data, rows: [...early.rows, ...late.rows] };
    const retry = review(sheets, combined, products.map(p => ({ ...p, cost: 1 })), new Map());
    expect(retry.changes).toHaveLength(0);
    expect(retry.summary).toEqual(expected);
    expect(run(income, { ...data, rows: run(orders).rows }).updated).toBe(18);
    expect(run([...sheets, ...sheets]).summary).toEqual(expected);
  });
  it("mempertahankan nol di depan, pemetaan SKU dan HPP eksplisit untuk produk baru", () => {
    const file = csv(header + "0000123456789012345678,2026-12-01,Selesai,00098,2,35000");
    expect(run([file]).needed.has("00098")).toBe(true);
    expect(run([file]).errors).toHaveLength(1);
    const mapped = review([file], data, products, new Map([["00098", { id: products[0].id }]]));
    expect(mapped.preview[0].order.ref).toBe("0000123456789012345678");
    expect(mapped.summary.hpp).toBe(64000);
    expect(review([file], data, products, new Map([["00098", { cost: "15000" }]])).summary.hpp).toBe(30000);
    expect(review([file], data, products, new Map([["00098", { cost: "1.000" }]])).summary.hpp).toBe(2);
    expect(run([csv(header + "5.83e+18,2026-12-01,Selesai,FLK-1001,1,10")]).errors.length).toBeGreaterThan(0);
  });
  it("membedakan angka Excel berformat nol di depan dari ID numerik yang kehilangan presisi", () => {
    const book = utils.book_new();
    const sheet = utils.aoa_to_sheet([header.trim().split(","), [123, "01/12/2026", "Selesai", 98, 1, 30000],
      [5.832900100080001e17, "01/12/2026", "Selesai", "FLK-1001", 1, 30000]]);
    sheet.A2.z = sheet.D2.z = "00000";
    utils.book_append_sheet(book, sheet, "Pesanan");
    const bytes = write(book, { type: "array", bookType: "xlsx" });
    const file = detect(workbook("Shopee.xlsx", bytes)[0], 1, data.stores);
    const plan = review([file], data, products, new Map([["00098", { id: products[0].id }]]));
    expect(plan.preview[0].order.ref).toBe("00123");
    expect(plan.preview[0].order.items[0].sourceSku).toBe("00098");
    expect(plan.errors).toEqual([expect.stringContaining("kolom teks untuk ID panjang")]);
  });
  it("menolak laporan tumpang tindih, duplikasi kolom dan status yang tidak dikenal", () => {
    const a = csv(header + "1,2026-12-01,Selesai,FLK-1001,1,100");
    const b = csv(header + "1,2026-12-01,Selesai,FLK-1002,1,100");
    expect(run([a,b]).errors[0]).toContain("tumpang tindih");
    expect(run([{ ...a, map: { ...a.map, qty: a.map.price } }]).errors[0]).toContain("dua kali");
    expect(run([csv(header + "2,2026-12-01,?,FLK-1001,1,100")]).errors[0]).toContain("Status");
    expect(run([csv(header + "2,2026-12-01,Selesai,-,1,100")]).errors[0]).toContain("SKU kosong");
    const ambiguous = [...products, { ...products[0], sku: "flk-1001", id: products[1].id }];
    expect(review([a], data, ambiguous, new Map()).errors[0]).toContain("Lebih dari satu produk");
  });
  it("menghitung diskon multi-SKU, voucher satu kali, pecahan harga dan rincian yang belum lengkap", () => {
    const order = csv("No. Pesanan,Tanggal,Status,SKU,Jumlah,Subtotal Produk Sebelum Diskon,Diskon Penjual,Seller Voucher\n" +
      "01,2026-12-01,Selesai,FLK-1001,2,0.29,0,1000\n01,2026-12-01,Selesai,FLK-1002,1,100000,5000,1000");
    const income = csv("Order ID,Settlement Date,SKU,Total Revenue,Total Settlement,Refund,Total Fees,Biaya Admin\n" +
      "01,2026-12-05,FLK-1001,90000,85000,2000,2000,800\n01,2026-12-05,FLK-1002,,,0,1000,200");
    const plan = run([order, income]);
    expect(plan.errors).toEqual([]);
    expect(plan.preview[0].order.items[0]).toMatchObject({ price: 0.15, total: 0.29 });
    expect(plan.preview[0].order.discount).toBe(6000);
    expect(plan.ledger).toHaveLength(1);
    expect(plan.ledger[0]).toMatchObject({ sales: null, net: null });
    expect(plan.summary).toMatchObject({ revenue: 92000.29, fee: 3000, admin: 1000, refund: 2000, hpp: 109000 });
  });
  it("membedakan pencairan, retur, koreksi dan biaya iklan tanpa menghitung dua kali", () => {
    const order = csv(header + "01,2026-12-01,Retur,FLK-1001,1,100000");
    const income = csv("Order ID,Settlement Date,Transaction ID,Total Revenue,Total Settlement,Refund,Isi Saldo Iklan Otomatis\n01,2026-12-05,A,50000,45000,10000,2000\n01,2026-12-07,B,40000,35000,0,0");
    const returns = csv("Order ID,Return Status,Refund,SKU\n01,Selesai,10000,FLK-1001");
    const ads = csv("Date,Campaign,Spend\n2026-12-05,Uji,2000");
    expect(run([order, returns]).summary.recognized).toBe(0);
    const plan = run([order, income, returns, ads]);
    expect(plan.errors).toEqual([]);
    expect(plan.ledger).toHaveLength(2);
    expect(plan.preview[0].release).toBe("2026-12-07");
    expect(plan.summary).toMatchObject({ recognized: 1, revenue: 90000, fee: 8000, hpp: 32000, net: 80000 });
    const partial: Settlement = { ...plan.ledger[1], sales: null };
    expect(reconcile([], [plan.preview[0].order, plan.ledger[0], partial]).summary.revenue).toBe(90000);
  });
  it("membatasi ukuran, format dan arsip rusak", () => {
    const bytes = new Uint8Array(24 * 1024 ** 2).fill(32);
    bytes.set(new TextEncoder().encode(header + "001,2026-12-01,Selesai,FLK-1001,1,100"));
    const sheet = workbook("Shopee.csv", bytes.buffer)[0];
    expect(run([detect(sheet, 0, data.stores)]).summary.revenue).toBe(100);
    expect(() => workbook("a.xlsx", new ArrayBuffer(bytes.length + 1))).toThrow("24 MB");
    expect(() => validateFile("a.xls", 1)).toThrow(".xlsx");
    expect(() => workbook("a.xlsx", new ArrayBuffer(32))).toThrow("rusak");
    expect(() => csv('ID,"Tanggal')).toThrow("CSV");
  });
});
