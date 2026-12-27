import { describe, expect, it } from "vitest";
import { batchSchema, conflict, description, impact, period, references, title, when } from "../../src/features/import-history/model";
import { autoMap, validateCsv } from "../../src/features/smart-import/csv";
import { chunk, csvOrder } from "../../src/features/smart-import/schema";
import { workbook } from "../../src/features/smart-import/workbook";

const id = "80000000-0000-4000-8000-000000000001";
const second = "80000000-0000-4000-8000-000000000002";
const orderId = "000583290010008000101";
const header = "No Order,Tanggal,Customer,Platform,SKU,Qty,Harga Unit,Diskon,Biaya Platform\n";
const row = `${orderId},19/12/2026,"Contoh, Uji",WhatsApp,00098,1,30000.25,2500,1500`;
const product = { id, sku: "00098", name: "Uji", cost: 15000, variant: "", stock: 5, minimum: 0,
  size: "", color: "", barcode: "", category: "", location: "", price: 25000, active: true };
const parse = (text: string) => workbook("uji.csv", new TextEncoder().encode(text).buffer)[0];
function review(text: string) {
  const sheet = parse(header + text);
  return validateCsv(sheet, autoMap(sheet.rows[0]), [product], []);
}

describe("CSV Flocktow", () => {
  it("mengelompokkan nomor panjang, mempertahankan SKU teks, memakai HPP dan diskon per pesanan", () => {
    const plan = review(`${row}\n${row.replace("1,30000.25", "2,40000")}`);
    expect(plan.errors).toEqual([]);
    expect(plan.valid).toHaveLength(1);
    expect(plan.valid[0]).toMatchObject({ kind: "csv", ref: orderId, date: "2026-12-19", customer: "Contoh, Uji",
      discount: 2500, fee: 1500, shipStatus: "Belum Dikirim", payStatus: "Lunas",
      items: [{ sku: "00098", productId: id, expectedCost: 15000, qty: 1, price: 30000.25 }, { qty: 2, price: 40000 }] });
  });
  it("mendeteksi alias, pemetaan wajib dan kolom rangkap", () => {
    const sheet = parse(header.replace("No Order", "Order ID").replace("Harga Unit", "Harga Jual") + row);
    const mapping = autoMap(sheet.rows[0]);
    expect(mapping).toMatchObject({ id: 0, price: 6 });
    expect(validateCsv(sheet, { ...mapping, id: -1 }, [product], []).errors[0]).toContain("Kolom wajib");
    expect(validateCsv(sheet, { ...mapping, qty: 6 }, [product], []).errors[0]).toContain("kolom yang berbeda");
  });
  it("menolak data ambigu, harga kosong, diskon berlebih dan stok gabungan yang tidak cukup", () => {
    expect(review(`${row}\n${row.replace("WhatsApp", "Offline")}`).errors[0]).toContain("tidak konsisten");
    expect(review(row.replace("30000.25", "")).errors).toHaveLength(1);
    expect(review(row.replace("2500", "40000")).errors[0]).toContain("melebihi subtotal");
    expect(review(`${row}\n${row.replace(orderId, "002").replace("1,30000", "5,30000")}`).errors[0]).toContain("perlu 6");
    const sheet = parse(header + row);
    for (const products of [[product, { ...product, id: second }], [{ ...product, active: false }], []])
      expect(validateCsv(sheet, autoMap(sheet.rows[0]), products, []).errors[0]).toContain("Periksa SKU");
  });
  it("memisahkan data CSV dan data marketplace saat mengirim bagian impor", () => {
    const parsed = review(row).valid[0];
    const body = { business: id, session: second, revision: 0, files: ["a.csv"], part: 1, parts: 1, count: 1, rows: [parsed] };
    expect(chunk.safeParse(body).success).toBe(true);
    const ad = { kind: "ad", platform: "Shopee", ref: "A", store: id, date: "2026-12-01", name: "Uji", amount: 1000 };
    expect(chunk.safeParse({ ...body, rows: [parsed, ad], count: 2 }).success).toBe(false);
    for (const overrides of [{ ref: "5.8329e18" }, { date: "2026-02-29" }, { items: [] }, { discount: -1 }, { source: "manual" }])
      expect(csvOrder.safeParse({ ...parsed, ...overrides }).success).toBe(false);
  });
});

describe("Riwayat Import", () => {
  const batch = batchSchema.parse({ id, committed_at: "2026-12-18T17:01:00Z", undone_at: null,
    platforms: ["Shopee", "TikTok"], files: ["uji.xlsx"], sample: true, csv: false, preserved: null,
    first_date: "2026-12-01", last_date: "2026-12-19", created: 24, updated: 0, ledger: 19,
    returns: 0, ads: 0, sku: 0, refs: [[id, "Shopee", "0001"], [second, "Shopee", "0001"]] });
  it("membedakan nomor sama per toko dan mengenali grup dari hasil server", () => {
    expect(references(batch, [{ id, platform: "Shopee", name: "Pertama" }, { id: second, platform: "Shopee", name: "Kedua" }]))
      .toEqual(["SP-0001 · Pertama", "SP-0001 · Kedua"]);
    expect(title(batch)).toBe("Data contoh Desember 2026");
    expect(title({ ...batch, sample: false })).toBe("Shopee + TikTok Shop");
    expect(title({ ...batch, sample: false, csv: true })).toBe("CSV Flocktow");
    expect(when(batch.committed_at)).toBe("19 Des 2026, 00.01");
    expect(period(batch)).toBe("01 Des 2026 – 19 Des 2026");
    expect(description(batch)).toBe("24 pesanan baru · 19 rincian keuangan");
  });
  it("menjelaskan dampak dan konflik dari revisi yang lebih baru", () => {
    const plan = { guard: "a".repeat(64), removed: 1, preserved: ["SKU-2"] };
    expect(impact({ ...batch, sku: 2 }, plan)).toEqual(["Hapus 24 pesanan dari impor ini",
      "Batalkan perubahan pada 19 rincian keuangan", "Hapus 1 SKU baru yang belum digunakan"]);
    expect(conflict(plan)).toBeUndefined();
    expect(conflict({ blocked: { at: batch.committed_at, platforms: ["Shopee"], sample: false } }))
      .toContain("Shopee (19 Des 2026, 00.01)");
  });
});
