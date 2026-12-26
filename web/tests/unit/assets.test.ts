import { describe, expect, it } from "vitest";
import { annualDepreciation, bookValue, depreciation, schedule } from "../../src/features/assets/depreciation";
import { assetCommand, assetInput, assetPeriod, assetRow, assetSummary, assetsCsv, filterAssets } from "../../src/features/assets/model";
import { demoData } from "../../src/features/dashboard/demo";
import { getRange, metrics, type Range } from "../../src/features/dashboard/model";
import { daysAfter } from "../../src/lib/format";
import { assetExamples } from "../fixtures/asset-examples";

const today = "2026-12-19", november: Range = ["2026-11-01", "2026-11-30"];
const input = { date: "2026-01-01", name: "Kamera", category: "Peralatan Live", location: "Studio", cost: 3750, residual: 100, life: 1, status: "Aktif" } as const;
const asset = { ...assetExamples[0], ...input };

describe("Investasi & Aset · garis lurus", () => {
  it("mengakui beban mulai hari perolehan, dengan nilai buku awal hari dan batas residu", () => {
    expect(annualDepreciation(asset)).toBe(3650);
    expect(bookValue(asset, "2025-12-31")).toBe(3750);
    expect(bookValue(asset, asset.date)).toBe(3750);
    expect(bookValue(asset, "2026-01-02")).toBe(3740);
    expect(depreciation(asset, ["2025-01-01", "2025-12-31"])).toBe(0);
    expect(depreciation(asset, ["2025-12-31", "2026-01-01"])).toBe(10);
    expect(depreciation(asset, ["2026-12-31", "2027-02-01"])).toBe(10);
    expect(depreciation(asset, ["2027-01-01", "2030-01-01"])).toBe(0);
    expect(bookValue(asset, "2030-01-01")).toBe(100);
    expect(annualDepreciation({ ...asset, residual: asset.cost })).toBe(0);
    expect(bookValue({ ...asset, residual: asset.cost }, "2030-01-01")).toBe(3750);
  });
  it("menggunakan panjang tahun kalender dan 1 Maret untuk ulang tahun 29 Februari pada tahun biasa", () => {
    const leap = { ...asset, date: "2024-02-29", cost: 3760 };
    expect(schedule(leap).map(s => s.date)).toEqual(["2024-02-29", "2025-03-01"]);
    expect(depreciation(leap, [leap.date, leap.date])).toBe(10);
    expect(schedule({ ...leap, life: 4 }).at(-1)?.date).toBe("2028-02-29");
    expect(schedule({ ...asset, date: "2024-01-01", life: 0.5 }).at(-1)?.date).toBe("2024-07-02");
  });
  it("tidak membuang pecahan tahun dan menutup jadwal tepat pada akhir umur manfaat", () => {
    const short = { ...asset, life: 0.1 };
    expect(annualDepreciation(short)).toBe(36500);
    expect(schedule(short).at(-1)).toMatchObject({ date: "2026-02-07", year: 0.1, book: 100 });
    expect(bookValue(short, "2026-02-06")).toBeGreaterThan(100);
    const longer = { ...asset, life: 1.5 };
    expect(annualDepreciation(longer)).toBe(2433.33);
    expect(schedule(longer).map(s => s.year)).toEqual([0, 1, 1.5]);
    expect(schedule(longer).at(-1)).toMatchObject({ date: "2027-07-03", book: 100 });
    expect(depreciation(longer, ["2027-01-01", "2027-07-02"])).toBeGreaterThan(0);
  });
  it("akumulasi bulanan sama hingga sen terakhir, termasuk nominal besar", () => {
    for (const cost of [1.01, 100.25, 999999999999.99, 1e12]) {
      const a = { ...asset, cost, residual: 0.01 };
      let total = 0;
      for (let month = 1; month <= 12; month++) {
        const from = `2026-${String(month).padStart(2, "0")}-01`;
        const next = month === 12 ? "2027-01-01" : `2026-${String(month + 1).padStart(2, "0")}-01`;
        const period = assetPeriod([a], [from, daysAfter(next, -1)]);
        expect(period.closing).toBe(bookValue(a, next));
        expect(period.cashOut).toBe(month === 1 ? cost : 0);
        total += Math.round(period.depreciation * 100);
      }
      expect(total).toBe(Math.round(cost * 100) - 1);
    }
  });
  it("menjaga sen saat saldo awal yang besar dikurangi beban periode", () => {
    const large = Array.from({ length: 36 }, () => ({ ...asset, cost: 1e12, residual: 1e12 }));
    const rows = [...large, { ...asset, cost: 365.02, residual: 0.02 }];
    const first = assetPeriod(rows, [asset.date, asset.date]);
    const second = assetPeriod(rows, ["2026-01-02", "2026-01-02"]);
    expect(first.cashOut).toBe(36_000_000_000_365.02);
    expect(first.closing).toBe(36_000_000_000_364.02);
    expect(second.opening).toBe(first.closing);
    expect(second.closing).toBe(36_000_000_000_363.02);
  });
  it("menyamakan laporan November dengan Dashboard tanpa membebankan kembali pembelian", () => {
    const report = assetPeriod(assetExamples, november);
    expect(report).toEqual({ opening: 44440747.59, cashOut: 0, depreciation: 736062.30, closing: 43704685.29 });
    expect(metrics(demoData(), november).depr).toBe(report.depreciation);
    const all = assetPeriod(assetExamples, ["2026-01-01", november[1]]);
    expect(all).toEqual({ opening: 0, cashOut: 47400000, depreciation: 3695314.71, closing: report.closing });
    expect(assetSummary(assetExamples, today)).toEqual({ count: 7, cost: 47400000, annual: 8961666.67, book: 43263047.91 });
    expect(assetPeriod([asset], ["2025-01-01", "2025-02-28"])).toEqual({ opening: 0, cashOut: 0, depreciation: 0, closing: 0 });
  });
  it("Nonaktif dikecualikan dari KPI aktif dan tetap masuk laporan historis seperti HTML", () => {
    const retired = { ...asset, status: "Nonaktif" as const };
    expect(assetSummary([retired], today)).toEqual({ count: 0, cost: 0, annual: 0, book: 0 });
    expect(assetPeriod([retired], [asset.date, asset.date])).toEqual({ opening: 0, cashOut: 3750, depreciation: 10, closing: 3740 });
  });
});

describe("Investasi & Aset · kontrak data", () => {
  it("memvalidasi tanggal, umur, presisi, kategori, nominal dan residu", () => {
    expect(assetInput.parse({ ...input, location: " Studio ", life: 0.3, cost: 123.45 }).location).toBe("Studio");
    for (const change of [{ name: "  " }, { date: "0000-12-31" }, { date: "2026-02-29" }, { date: "9999-01-01" }, { category: "Lainnya" },
      { location: "" }, { cost: 0.99 }, { cost: 1e12 + 1 }, { cost: 1234.005 }, { residual: -1 }, { residual: 3750.01 }, { residual: 1.001 },
      { life: 0 }, { life: 0.15 }, { life: 100.1 }, { life: Infinity }, { status: "Dijual" }, { name: "a".repeat(201) }]) {
      expect(assetInput.safeParse({ ...input, ...change }).success).toBe(false);
    }
    expect(assetRow.safeParse({ ...asset, residual: 5000 }).success).toBe(false);
  });
  it("melarang identitas bisnis dari payload dan mewajibkan UUID serta versi edit/hapus", () => {
    const request = assetExamples[1].id, edit = { kind: "edit", id: asset.id, request, version: 1, asset: input };
    expect(assetCommand.safeParse(edit).success).toBe(true);
    for (const change of [{ business_id: asset.id }, { version: 0 }, { version: 1.5 }, { version: 2147483647 },
      { request: undefined }, { id: "AST-01" }, { kind: "delete" }, { asset: { ...input, number: 1 } }]) {
      expect(assetCommand.safeParse({ ...edit, ...change }).success).toBe(false);
    }
  });
  it("filter mengikuti periode pembelian dan pencarian nama, kategori, kode atau lokasi", () => {
    const latest = getRange({ purchases: assetExamples }, "latest", today, november);
    expect(latest).toEqual(["2026-10-01", "2026-10-31"]);
    expect(filterAssets(assetExamples, latest)).toEqual([assetExamples[6]]);
    const all: Range = ["2026-04-05", "2026-10-14"];
    expect(filterAssets(assetExamples, all).map(a => a.number)).toEqual([7, 6, 5, 4, 3, 2, 1]);
    for (const assetSearch of ["gudang", "  PRINTER", "AST-07"]) {
      expect(filterAssets(assetExamples, all, { assetSearch, assetCat: "Elektronik", assetStatus: "Aktif" })).toEqual([assetExamples[6]]);
    }
    expect(filterAssets(assetExamples, all, { assetSearch: "Live", assetCat: "", assetStatus: "Nonaktif" })).toHaveLength(0);
  });
  it("CSV mengutip nama dan mencegah eksekusi formula", () => {
    const csv = assetsCsv([{ ...asset, name: '=CONCAT("uji")' }], asset.date);
    expect(csv).toContain('"\'=CONCAT(""uji"")"');
    expect(csv).toContain('"3750","100","1","3650","3750","Aktif"');
    expect(csv.split("\r\n")).toHaveLength(2);
  });
  it("menolak total harga maupun laju tahunan yang melampaui batas sen aman", () => {
    const rows = Array.from({ length: 7 }, () => ({ ...asset, cost: 1e12, residual: 0, life: 0.1 }));
    expect(assetSummary(rows, today).annual).toBe(70e12);
    expect(() => assetSummary([...rows, asset], today)).toThrow("batas");
    const purchases = Array.from({ length: 70 }, () => ({ ...asset, cost: 1e12, life: 100 }));
    expect(assetPeriod(purchases, [asset.date, today]).cashOut).toBe(70e12);
    expect(() => assetPeriod([...purchases, asset], [asset.date, today])).toThrow("batas");
  });
});
