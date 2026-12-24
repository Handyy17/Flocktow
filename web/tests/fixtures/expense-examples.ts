import type { Expense } from "../../src/features/expenses/model";

const categories = ["Marketing/Endorsement", "Gaji Karyawan", "Listrik/Utility", "Ongkir", "Packing", "WiFi", "Lainnya"] as const;
const descriptions = ["Biaya konten dan ads", "Honor tim operasional", "Tagihan listrik", "Subsidi ongkos kirim", "Pengadaan poly mailer", "Internet toko", "Kebutuhan toko"];
export const expenseExamples: Expense[] = Array.from({ length: 30 }, (_, i) => {
  const recordId = `60000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
  return { id: `manual:${recordId}`, recordId, number: `EXP-${recordId.replaceAll("-", "")}`, source: "manual", version: 1,
    date: `2026-${String(9 + Math.floor(i / 10)).padStart(2, "0")}-${String(2 + i * 3 % 26).padStart(2, "0")}`,
    category: categories[i % 7], description: descriptions[i % 7], amount: 350000 + i % 6 * 175000,
    status: i % 9 === 0 ? "Belum Dibayar" : "Lunas", method: i % 3 === 0 ? "Tunai" : "Transfer Bank", store: null, platform: null };
});
