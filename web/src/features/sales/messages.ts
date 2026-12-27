// Preserve actionable conflicts from the sales, import and Undo RPCs. Unknown
// service messages must not be echoed, even if they start with “Data”.
const conflicts = new Set([
  "Batalkan impor terkait yang lebih baru terlebih dahulu.",
  "Data berubah. Periksa kembali dampak Undo.",
  "Data impor telah berubah. Muat ulang dan periksa pratinjau.",
  "Data retur berubah. Muat ulang Penjualan.",
  "Diskon tidak boleh melebihi subtotal.",
  "Gunakan pembatalan penjualan.",
  "Impor ini sudah dibatalkan.",
  "Katalog atau HPP berubah. Muat ulang Penjualan.",
  "Periksa koreksi retur yang sudah disimpan.",
  "Periksa produk baru.",
  "Pesanan telah berubah. Muat ulang sebelum melanjutkan.",
  "Produk atau HPP berubah. Muat ulang Penjualan.",
  "Produk atau HPP telah berubah. Muat ulang sebelum melanjutkan.",
  "Refund melebihi subtotal.",
  "SKU sudah ada di katalog. Muat ulang Penjualan.",
]);

export function transactionMessage(message: string) {
  if (conflicts.has(message)) return message;
  if (/^(Sesi impor|Bagian (CSV|impor)|Isi bagian impor|ID sumber)/.test(message))
    return "Impor belum lengkap atau sudah kedaluwarsa. Buka kembali formulir impor dan pilih ulang file.";
  if (/^(Identitas (permintaan|pesanan)|Permintaan ini)/.test(message))
    return "Periksa daftar penjualan sebelum membuat pesanan baru.";
  if (message.startsWith("Akses ")) return "Akses ditolak. Minta pengelola Flocktow memeriksa akun Anda.";
  if (message.startsWith("Produk tidak ditemukan")) return "Periksa akses akun Anda dan pastikan produk masih aktif.";
  if (/^(Jumlah data|Kompensasi stok|Pesanan atau mutasi).*10\.000/.test(message))
    return "Jumlah data akan melebihi batas 10.000 baris. Hubungi pengelola Flocktow.";
  if (/^(Stok .+ tidak mencukupi\. Tersedia \d+, perlu \d+\.|Nomor order .+ sudah tersedia\.|Data .+ sudah diubah atau dihapus setelah impor\. Undo dihentikan untuk menjaga perubahan tersebut\.)$/.test(message)) return message;
  if (/^(Baris (pesanan|produk( CSV| impor)?)|Data (CSV|pesanan)|Diskon atau biaya|Harga|Iklan|Jenis laporan|Nominal( pesanan)?|Rincian (penghasilan|retur)|Subtotal|Tanggal|Total (CSV|pesanan)) (tidak valid|ganda|tidak sesuai|melampaui batas|telah berubah atau tidak valid)\.$/.test(message))
    return `${message} Periksa kembali isian Anda.`;
  if (/^(HPP historis|Pesanan tidak ditemukan|Retur tidak tersedia|Riwayat impor tidak tersedia)/.test(message))
    return "Data sudah berubah atau tidak tersedia. Muat ulang Penjualan dan periksa kembali.";
  return "Perubahan belum dapat dipastikan. Muat ulang Penjualan dan periksa datanya sebelum mencoba lagi.";
}
