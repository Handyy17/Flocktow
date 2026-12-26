import type { Asset } from "../../src/features/assets/model";

const source = [
  ["2026-04-05", "Ring Light Pro", "Peralatan Live", "Studio A", 1850000, 150000, 3],
  ["2026-05-08", "Laptop Editing", "Elektronik", "Kantor", 12500000, 1000000, 4],
  ["2026-06-12", "Rak Display", "Furniture", "Showroom", 4200000, 200000, 5],
  ["2026-07-17", "Kamera Live", "Peralatan Live", "Studio A", 7800000, 800000, 4],
  ["2026-08-03", "Meja Kasir", "Peralatan Toko", "Showroom", 2850000, 250000, 5],
  ["2026-09-09", "Renovasi Studio", "Renovasi", "Studio B", 16000000, 2000000, 8],
  ["2026-10-14", "Printer Label Barcode", "Elektronik", "Gudang A", 2200000, 100000, 3],
] as const;

export const assetExamples: Asset[] = source.map(([date, name, category, location, cost, residual, life], i) => ({
  id: `62000000-0000-4000-8000-00000000000${i + 1}`, number: i + 1, version: 1,
  name, category, date, location, cost, residual, life, status: "Aktif",
}));
