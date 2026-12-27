import { describe, expect, it } from "vitest";
import { transactionMessage } from "../../src/features/sales/messages";

describe("Pesan Penjualan dan Undo", () => {
  it("mempertahankan rincian yang diperlukan untuk memperbaiki pesanan dan konflik", () => {
    for (const text of [
      "Stok FLK-1001 tidak mencukupi. Tersedia 2, perlu 3.",
      "Nomor order CSV-01 sudah tersedia.",
      "Data berubah. Periksa kembali dampak Undo.",
      "Data SP-001 sudah diubah atau dihapus setelah impor. Undo dihentikan untuk menjaga perubahan tersebut.",
    ]) expect(transactionMessage(text)).toBe(text);
  });
  it("menjelaskan pemulihan impor tanpa menampilkan pesan teknis", () => {
    expect(transactionMessage("Sesi impor tidak valid.")).toContain("pilih ulang file");
    expect(transactionMessage("Bagian CSV belum lengkap atau kedaluwarsa.")).toContain("Buka kembali");
    expect(transactionMessage("Jumlah data melampaui batas 10.000 baris per tabel.")).toContain("10.000 baris.");
    for (const message of ["Data error: SQLSTATE 23505", "Failed to fetch", "Stok internal"]) {
      const result = transactionMessage(message);
      expect(result).toContain("Muat ulang Penjualan");
      expect(result).not.toContain(message);
    }
  });
});
