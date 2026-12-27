import "server-only";
import { businessAssets } from "@/features/assets/queries";
import { requireSession } from "@/features/auth/session";
import { businessExpenses } from "@/features/expenses/queries";
import { ownerBusiness } from "@/features/inventory/queries";
import { businessSales } from "@/features/sales/queries";
import { importRevision, marketplaceRows } from "@/features/smart-import/queries";
import { buildBook, type Book } from "./book";

export async function financeData(): Promise<{ businessId: string; book: Book } | { error: string }> {
  const { account, client } = await requireSession("keuangan");
  if (!client) return { error: "Laporan keuangan memerlukan sesi Owner." };
  try {
    const owner = await ownerBusiness(client, account.id);
    if (!owner.business) return { error: owner.error };
    const businessId = owner.business.id;
    // An import or Undo can affect both cash and profit, including CSV sales
    // and advertising expenses. Guard the whole read with the import revision.
    const revision = await importRevision(client, businessId);
    const [sales, expenses, assets, market] = await Promise.all([
      businessSales(client, businessId), businessExpenses(client, businessId), businessAssets(client, businessId),
      revision === undefined ? undefined : marketplaceRows(client, businessId),
    ]);
    const [current, access] = await Promise.all([importRevision(client, businessId), ownerBusiness(client, account.id)]);
    if (!access.business) return { error: access.error };
    if (access.business.id !== businessId || current !== revision) {
      return { error: "Bisnis atau data impor berubah saat laporan dimuat. Muat ulang untuk melihat data terbaru." };
    }
    const ads = expenses.filter(e => e.source === "marketplace");
    if (ads.length !== (market?.ads.size ?? 0) || ads.some(e => {
      const ad = market?.ads.get(e.recordId);
      return !ad || e.store !== ad.store || e.platform !== ad.platform || e.date !== ad.date || e.amount !== ad.amount;
    })) return { error: "Biaya iklan tidak cocok dengan laporan marketplace. Muat ulang untuk memeriksa kembali." };
    const book = buildBook({ sales, expenses, assets, rows: market?.rows ?? [], stores: market?.stores ?? [] });
    return { businessId, book };
  } catch (error) {
    return { error: error instanceof RangeError ? "Salah satu sumber laporan melebihi batas 10.000 baris."
      : "Laporan keuangan belum dapat dimuat secara lengkap. Periksa koneksi, akses dan data transaksi Supabase." };
  }
}
