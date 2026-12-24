import { describe, expect, it } from "vitest";
import { configuration, localHost } from "../../src/lib/supabase/config";
import { storageKeys } from "../../src/lib/storage";
import {
  adjustment, commandSchema, masterValues, stockCsv, stockStatus, toMovement, toProduct,
} from "../../src/features/inventory/model";

const id = "30000000-0000-4000-8000-000000000001";
const product = {
  sku: " flk-0001 ", barcode: "001234", name: " Basic Tee ", variant: "M / Hitam", size: "M", color: "Hitam",
  category: "T-Shirt", location: "Gudang A", minimum: 5, cost: 32000, price: 53000, active: true,
};
const edit = { kind: "edit", id, ...product } as const;
const adjust = { kind: "adjust", type: "Penyesuaian Kurang", qty: 2, reason: " Hitung fisik ", id } as const;

describe("Batas Supabase uji", () => {
  const key = { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local" };
  const url = { NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321/" };
  it("membutuhkan mode demo eksplisit tanpa URL atau kunci", () => {
    expect(configuration({ FLOCKTOW_MODE: "demo" }).mode).toBe("demo");
    for (const env of [{}, key, url, { FLOCKTOW_MODE: "demo", ...url, ...key }, { FLOCKTOW_MODE: "supabase" }]) {
      expect(configuration(env).mode).toBe("invalid");
    }
  });
  it("tetap menerima port API uji yang dialokasikan dan menolak kunci secret", () => {
    expect(configuration({ ...url, ...key })).toMatchObject({ mode: "supabase", url: "http://127.0.0.1:54321" });
    for (const address of ["https://example.supabase.co", "http://localhost:5432", "http://127.0.0.1:55431/path"]) {
      expect(configuration({ NEXT_PUBLIC_SUPABASE_URL: address, ...key }).mode).toBe("invalid");
    }
    expect(configuration({ ...url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_example" }).mode).toBe("invalid");
    expect(localHost("127.0.0.1:3211")).toBe(true);
    expect(localHost("localhost.example.org")).toBe(false);
  });
  it("memisahkan transaksi per pengguna dan mempertahankan preferensi", () => {
    expect(storageKeys("synthetic").demo).toBe("flocktow_stage1_demo_data");
    expect(storageKeys(id).demo).not.toBe(storageKeys("synthetic").demo);
    expect(storageKeys(id).campaigns).not.toBe(storageKeys("other").campaigns);
    expect(storageKeys(id)).toMatchObject({ theme: "flocktow_theme", period: "flocktow_period" });
  });
});

describe("Produk dan mutasi", () => {
  it("normalisasi SKU dan barcode serta hanya mengirim kolom master yang diizinkan", () => {
    const data = commandSchema.parse(edit);
    if (data.kind !== "edit") throw Error("edit");
    expect(masterValues(data)).toEqual({
      sku: "FLK-0001", name: "Basic Tee", barcode: "001234", variant: "M / Hitam", size: "M", color: "Hitam",
      category: "T-Shirt", location: "Gudang A", min_stock: 5, cost_price: 32000, selling_price: 53000, is_active: true,
    });
    for (const extra of [{ business_id: id }, { stock_qty: 10 }, { stock: 1 }, { owner_id: id }, { id: "PRD-01" }]) {
      expect(commandSchema.safeParse({ ...edit, ...extra }).success).toBe(false);
    }
  });
  it("menolak pembukaan nonaktif dan nilai master yang tidak sah", () => {
    const add = { kind: "create", stock: 0, ...product };
    expect(commandSchema.safeParse(add).success).toBe(true);
    for (const change of [
      { active: false }, { stock: 2.1 }, { stock: -1 }, { minimum: 2 ** 31 }, { sku: " \t" },
      { name: "" }, { location: "" }, { cost: -1 }, { price: 0.001 }, { price: Infinity },
    ]) expect(commandSchema.safeParse({ ...add, ...change }).success).toBe(false);
  });
  it("membentuk satu delta bertanda untuk setiap jenis mutasi", () => {
    const data = commandSchema.parse(adjust);
    if (data.kind !== "adjust") throw Error("adjust");
    expect(adjustment(data)).toEqual({ p_product_id: id, p_kind: "adjustment", p_delta: -2, p_reason: "Hitung fisik" });
    expect(adjustment({ ...data, type: "Stok Masuk" })).toMatchObject({ p_kind: "stock_in", p_delta: 2 });
    expect(adjustment({ ...data, type: "Penyesuaian Tambah" })).toMatchObject({ p_kind: "adjustment", p_delta: 2 });
  });
  it("menolak ID demo, mutasi penjualan dan input di luar kontrak", () => {
    for (const change of [
      { id: "PRD-01" }, { type: "sale" }, { type: "sale_cancel" }, { reason: "  " }, { qty: 0 },
      { qty: -2 }, { qty: 2.1 }, { qty: "10" }, { qty: NaN }, { businessId: id }, { p_delta: 10 },
    ]) expect(commandSchema.safeParse({ ...adjust, ...change }).success).toBe(false);
  });
  it("menjaga status, tanda dan kolom riwayat sesuai acuan", () => {
    const item = toProduct({ ...masterValues(edit), id, barcode: null, stock_qty: 5 });
    expect(item.barcode).toBe("");
    expect([0, 5, 6].map(stock => stockStatus({ ...item, stock }))).toEqual(["Habis", "Menipis", "Aman"]);
    expect(toMovement({
      id, movement_type: "adjustment", created_at: "2026-12-19T03:00:00Z", product_id: id,
      qty_delta: -2, before_qty: 7, after_qty: 5, reference: null, note: "Hitung fisik",
    })).toMatchObject({ type: "Penyesuaian", delta: -2, before: 7, after: 5, ref: "", note: "Hitung fisik" });
  });
  it("CSV mempertahankan nol depan dan mengutip teks seperti rumus", () => {
    const csv = stockCsv([{ ...product, id, stock: 0, name: '=SUM("1",2)' }]);
    expect(csv.startsWith("\ufeff\"Barcode\",\"SKU\"")).toBe(true);
    expect(csv).toContain(`"001234"," flk-0001 ","'=SUM(""1"",2)"`);
    expect(csv.endsWith('"Habis"')).toBe(true);
  });
});
