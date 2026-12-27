"use server";

import { transactionMessage } from "./messages";

import { refresh } from "next/cache";
import { requireSession } from "@/features/auth/session";
import { catalogAvailable, ownerBusiness } from "@/features/inventory/queries";
import { saleCommand } from "./model";

export async function saveSale(expectedBusiness: string, value: unknown) {
  const { account, client } = await requireSession("penjualan");
  const parsed = saleCommand.safeParse(value);
  if (!client || !parsed.success) return { error: "Periksa data pesanan dan nominal transaksi." };
  const { business } = await ownerBusiness(client, account.id);
  if (!business || expectedBusiness !== business.id || !await catalogAvailable(client, business.id)) {
    refresh();
    return { error: "Katalog belum siap atau akun berubah. Muat ulang Penjualan." };
  }
  const command = parsed.data;
  const p_business_id = business.id;
  const { data, error } = command.kind === "create"
    ? await client.rpc("flocktow_create_sale", { p_business_id, p_request_id: command.request, p_order: command.order })
    : command.kind === "edit"
      ? await client.rpc("flocktow_update_sale", { p_business_id, p_order_id: command.id, p_version: command.version, p_order: command.order })
      : await client.rpc("flocktow_cancel_sale", { p_business_id, p_order_id: command.id, p_version: command.version });
  if (error || !data) {
    if (error?.code === "P0001") return { error: transactionMessage(error.message) };
    if (error?.code === "42501") return { error: "Produk atau pesanan tidak tersedia. Muat ulang Penjualan." };
    if (error?.code === "22003") return { error: "Jumlah atau harga melampaui batas yang diizinkan." };
    return { error: "Penyimpanan belum dapat dikonfirmasi. Periksa daftar sebelum membuat pesanan baru." };
  }
  refresh();
  return { id: data };
}
