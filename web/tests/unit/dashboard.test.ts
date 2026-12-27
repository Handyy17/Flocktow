import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { demoData } from "../../src/features/dashboard/demo";
import { dashboardSchema, getRange, metrics, notifications, ranking, trend } from "../../src/features/dashboard/model";
import { dateFmt, money, percent, today } from "../../src/lib/format";
import { menuFrom } from "../../src/lib/navigation";

const demo = demoData();
const date = "2026-12-19";
const november: [string, string] = ["2026-11-01", "2026-11-30"];
const summary = metrics(demo, november);

describe("Acuan demo HTML inventaris", () => {
  it("mempertahankan CSS asli selain toast React dan layar masuk 6F", () => {
    const html = readFileSync("../index.html", "utf8");
    const css = readFileSync("src/styles/flocktow.css", "utf8");
    // The committed stylesheet is indented. Keep descendant combinators and
    // spaces inside values (including calc), normalize only formatting tokens.
    const normalize = (source: string) => source.trim().replaceAll("\r\n", "\n")
      .replace(/\s*([,;{}])\s*/g, "$1").replace(/:\s+/g, ":").replace(/\s+!important/g, "!important");
    const original = html.split("<style>")[1].split("</style>")[0]
      .replace(/\.toast(?:box|\.err)?\s*\{[^}]*\}/g, "")
      .replace(/\.auth-screen\s*\{[^]*?(?=\.auth-signed-user)/, "")
      .replace(/@media\s*\(max-width:\s*850px\)\s*\{\s*\.auth-screen[^]*$/, "");
    expect(normalize(css)).toEqual(normalize(original));
  });
  it("memuat katalog, biaya, dan data demo yang valid", () => {
    expect(dashboardSchema.parse(demo)).toEqual(demo);
    expect(demo.products).toHaveLength(18);
    expect(demo.products.slice(0, 12).map(p => p.cost)).toEqual([
      32000, 45000, 58000, 71000, 84000, 97000, 110000, 32000, 45000, 58000, 71000, 84000,
    ]);
    expect(demo.orders).toHaveLength(78);
    expect(demo.movements).toHaveLength(102);
    expect(notifications(demo, date)).toEqual({ low: 4, unsent: 18, late: 0 });
  });
  it("menyamakan KPI November, tanpa menghitung ulang biaya iklan", () => {
    expect(summary.orders).toHaveLength(26);
    expect(summary).toMatchObject({ rev: 7064000, hpp: 3819000, gross: 3245000, fee: 147000, expenses: 8575000 });
    expect(Math.round(summary.depr)).toBe(736062);
    expect(money(summary.net)).toBe("Rp-6.213.062");
    expect(percent(summary.gross, summary.rev)).toBe("45,9%");
    expect(summary.campaigns.map(c => c.id)).toEqual(["CMP-07", "CMP-08"]);
    expect(ranking(summary.orders, "unit")[0]).toMatchObject({ name: "Jogger Pants", qty: 13, rev: 2197000 });
  });
  it("mengecualikan transaksi batal", () => {
    expect(metrics(demo, ["2026-10-01", "2026-10-31"]).orders).toHaveLength(25);
  });
  it("merekonsiliasi tiga bulan, termasuk penyusutan sejak tanggal perolehan", () => {
    const all = metrics(demo, ["2026-09-01", "2026-11-30"]);
    expect(all.orders).toHaveLength(77);
    expect(all).toMatchObject({ rev: 21093000, hpp: 11568000, gross: 9525000, fee: 436000, expenses: 23625000 });
    expect(Math.round(all.depr)).toBe(2112002);
    expect(Math.round(all.net)).toBe(-16648002);
    expect(ranking(all.orders, "revenue").slice(0, 2).map(p => p.sku)).toEqual(["FLK-1007", "FLK-1012"]);
    expect(trend(all.orders, "mingguan", all.range)[0].label).toBe("08-31");
    expect(trend(all.orders, "bulanan", all.range).map(p => p.revenue)).toEqual([6271000, 7758000, 7064000]);
  });
  it("menghitung ulang rentang berdasarkan waktu Jakarta", () => {
    expect(today(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
    expect(dateFmt("2026-11-01")).toBe("01 Nov 2026");
    expect(getRange(demo, "latest", date, november)).toEqual(november);
    expect(getRange(demo, "today", date, november)).toEqual([date, date]);
    expect(getRange(demo, "month", date, november)).toEqual(["2026-12-01", date]);
    expect(getRange(demo, "week", "2027-01-02", november)).toEqual(["2026-12-27", "2027-01-02"]);
    expect(getRange(demo, "custom", date, november)).toEqual(november);
  });
  it.each(["harian", "mingguan", "bulanan"] as const)("menjaga total dan grafik kosong: %s", mode => {
    const points = trend(summary.orders, mode, november);
    expect(points.reduce((t, p) => t + p.revenue, 0)).toBe(summary.rev);
    expect(points.reduce((t, p) => t + p.profit, 0)).toBe(summary.gross);
    const empty = trend([], mode, [date, date]);
    expect(empty).toHaveLength(2);
    expect(empty.every(p => p.revenue === 0 && p.profit === 0)).toBe(true);
  });
  it("membatasi hash lama ke tujuh menu", () => {
    expect(menuFrom("#penjualan?asal=lama")).toBe("penjualan");
    expect(menuFrom("https://example.invalid")).toBeUndefined();
    expect(menuFrom("#constructor")).toBeUndefined();
  });
});
