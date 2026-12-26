import { z } from "zod";
import { csv } from "../../lib/csv";
import type { Range } from "../dashboard/model";
import { annualDepreciation, bookValue, periodDepreciationCents, sumAssetCents } from "./depreciation";

export const categories = ["Peralatan Toko", "Furniture", "Peralatan Live", "Elektronik", "Renovasi"] as const;
export const statuses = ["Aktif", "Nonaktif"] as const;
const amount = z.number().min(0).max(1e12).multipleOf(0.01);
const text = z.string().trim().min(1).max(200);
const fields = {
  date: z.iso.date().refine(d => !d.startsWith("0000")), name: text, category: z.enum(categories), location: text,
  cost: amount.min(1), residual: amount, life: z.number().min(0.1).max(100).multipleOf(0.1), status: z.enum(statuses),
};
export const assetInput = z.strictObject(fields)
  .refine(a => a.residual <= a.cost, { path: ["residual"], message: "Nilai residu tidak boleh melebihi harga perolehan." })
  .refine(a => Number(a.date.slice(0, 4)) + Math.ceil(a.life) <= 9999, { path: ["date"], message: "Jadwal aset melewati tahun 9999." });
const identity = { id: z.uuid(), version: z.int().positive().max(2_147_483_646) };
export const assetCommand = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("create"), request: z.uuid(), asset: assetInput }),
  z.strictObject({ kind: z.literal("edit"), ...identity, request: z.uuid(), asset: assetInput }),
  z.strictObject({ kind: z.literal("delete"), ...identity, request: z.uuid() }),
]);
export type AssetCommand = z.infer<typeof assetCommand>;
export const assetRow = assetInput.safeExtend({ ...identity, number: z.int().positive(), version: z.int().positive().max(2_147_483_647) });
export type Asset = z.infer<typeof assetRow>;
export type AssetsData = { businessId: string; assets: Asset[] };
export const assetCode = (a: Asset) => `AST-${String(a.number).padStart(2, "0")}`;
export const defaults = { assetSearch: "", assetCat: "", assetStatus: "" };

export function filterAssets(assets: Asset[], [start, end]: Range, filters = defaults) {
  const search = filters.assetSearch.trim().toLowerCase();
  return assets.filter(a => a.date >= start && a.date <= end && (!filters.assetCat || a.category === filters.assetCat)
    && (!filters.assetStatus || a.status === filters.assetStatus)
    && (!search || [a.name, a.category, a.location, assetCode(a)].join(" ").toLowerCase().includes(search)))
    .sort((a, b) => b.date.localeCompare(a.date) || a.number - b.number);
}

export function assetSummary(assets: Asset[], today: string) {
  const active = assets.filter(a => a.status === "Aktif");
  return { count: active.length, cost: sumAssetCents(active, a => a.cost) / 100, annual: sumAssetCents(active, annualDepreciation) / 100,
    book: sumAssetCents(active, a => bookValue(a, today)) / 100 };
}

// Acquisition is one investing cash outflow. Neither filters nor a later
// change of status erase the cost or the depreciation on earlier purchases.
export function assetPeriod(assets: Asset[], range: Range) {
  const opening = sumAssetCents(assets, a => a.date < range[0] ? bookValue(a, range[0]) : 0);
  const cashOut = sumAssetCents(assets, a => a.date >= range[0] && a.date <= range[1] ? a.cost : 0);
  const expense = periodDepreciationCents(assets, range);
  return { opening: opening / 100, cashOut: cashOut / 100, depreciation: expense / 100, closing: (opening + cashOut - expense) / 100 };
}

export function assetsCsv(rows: Asset[], today: string) {
  return csv([["Tanggal", "Aset", "Kategori", "Lokasi", "Harga Perolehan", "Residu", "Lifespan Tahun", "Depresiasi Tahunan", "Nilai Buku", "Status"],
    ...rows.map(a => [a.date, a.name, a.category, a.location, a.cost, a.residual, a.life, annualDepreciation(a), bookValue(a, today), a.status])]);
}
