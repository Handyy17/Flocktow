import "server-only";
import { cache } from "react";
import { requireSession } from "@/features/auth/session";
import { allRows, readBusiness, type Client } from "@/features/inventory/queries";
import { annualDepreciation, sumAssetCents } from "./depreciation";
import { assetRow, type AssetsData } from "./model";

export const businessAssets = cache(async (client: Client, businessId: string) => {
  const rows = await allRows(start => client.from("assets")
    .select("business_id,id,number:asset_number,version,date:purchase_date,name,category,location,cost,residual,life,status", { count: "exact" })
    .eq("business_id", businessId).is("deleted_at", null).order("purchase_date", { ascending: false }).order("asset_number")
    .range(start, start + 999));
  const assets = rows.map(({ business_id, ...row }) => {
    if (business_id !== businessId) throw Error("Bisnis aset tidak sesuai.");
    return assetRow.parse(row);
  });
  if (new Set(assets.map(a => a.id)).size !== assets.length || new Set(assets.map(a => a.number)).size !== assets.length) {
    throw Error("Data aset rangkap.");
  }
  sumAssetCents(assets, a => a.cost);
  return assets;
});

export async function assetsData(): Promise<AssetsData | { error: string }> {
  const { account, client } = await requireSession("investasi");
  if (!client) return { error: "Masuk dengan akun Owner untuk melihat data bisnis." };
  try {
    const owner = await readBusiness(client, account.id);
    if (!owner.business) return { error: owner.error };
    const businessId = owner.business.id;
    const assets = await businessAssets(client, businessId);
    sumAssetCents(assets, annualDepreciation);
    return { businessId, assets };
  } catch (error) {
    return { error: error instanceof RangeError ? "Jumlah data melebihi batas 10.000 aset."
      : "Data aset tidak dapat dimuat. Periksa koneksi internet dan coba lagi. Jika masih bermasalah, hubungi pengelola Flocktow." };
  }
}
