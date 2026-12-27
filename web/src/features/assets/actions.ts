"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/features/auth/session";
import { ownerBusiness } from "@/features/inventory/queries";
import { assetCommand } from "./model";

export async function saveAsset(expectedBusiness: string, input: unknown) {
  const { account, client } = await requireSession("investasi");
  const parsed = assetCommand.safeParse(input);
  if (!client || !parsed.success) return { error: "Periksa data aset dan pastikan Anda masuk dengan akun Owner." };
  const owner = await ownerBusiness(client, account.id);
  if (!owner.business || owner.business.id !== expectedBusiness) {
    refresh();
    return { error: "Akun atau bisnis berubah. Muat ulang Investasi & Aset." };
  }
  const businessId = owner.business.id;
  const available = await client.from("assets").select("id", { count: "exact", head: true })
    .eq("business_id", businessId).is("deleted_at", null);
  if (available.error || available.count === null || available.count > 10_000) {
    refresh();
    return { error: "Data aset belum siap. Muat ulang sebelum menyimpan." };
  }
  const { data, error } = await client.rpc("flocktow_save_asset", { p_business_id: businessId, p_command: parsed.data });
  refresh();
  if (error?.code === "40001") return { error: "Aset sudah diubah. Tutup formulir dan periksa data terbaru." };
  if (error?.code === "54000") return { error: "Jumlah atau total aset melebihi batas. Kurangi jumlah atau periksa nominal aset." };
  if (error?.code === "23505") return { error: "Formulir ini sudah pernah disimpan dengan data berbeda. Periksa daftar lalu buka formulir baru." };
  if (error || !data) return { error: "Penyimpanan aset belum dapat dikonfirmasi. Periksa daftar atau coba lagi dengan formulir yang sama." };
  return { id: data };
}
