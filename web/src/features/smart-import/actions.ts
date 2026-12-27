"use server";

import { transactionMessage } from "../sales/messages";

import { refresh } from "next/cache";
import { catalogAvailable } from "@/features/inventory/queries";
import { importCommand, correction } from "./schema";
import { importOwner } from "./queries";

const unavailable = "Katalog belum siap atau akun berubah. Muat ulang Penjualan.";

export async function confirmImport(value: unknown) {
  const parsed = importCommand.safeParse(value);
  if (!parsed.success) return { error: "Buka kembali formulir impor dan periksa data Anda." };
  const { business, session, revision } = parsed.data;
  const owner = await importOwner(business);
  if (!owner.client || !await catalogAvailable(owner.client, owner.business)) return { error: unavailable };
  const { error, data } = await owner.client.rpc(parsed.data.csv ? "flocktow_import_csv" : "flocktow_import_sales", {
    p_business_id: owner.business, p_session: session, p_revision: revision,
  });
  if (error) {
    if (error.code === "P0001") return { error: transactionMessage(error.message) };
    if (error.code === "42501") return { error: unavailable };
    if (error.code?.startsWith("23")) return { error: "Data bertentangan dengan katalog atau laporan. Periksa kembali file." };
    return { unknown: true };
  }
  refresh();
  return { changes: data };
}

export async function correctReturn(value: unknown) {
  const parsed = correction.safeParse(value);
  if (!parsed.success) return { error: "Periksa jumlah unit yang kembali." };
  const { business, revision, store, ref, units } = parsed.data;
  const owner = await importOwner(business);
  if (!owner.client || !await catalogAvailable(owner.client, owner.business)) return { error: unavailable };
  const { error } = await owner.client.rpc("flocktow_correct_return", {
    p_business_id: owner.business, p_store: store, p_ref: ref, p_revision: revision, p_units: units,
  });
  if (error) return { error: error.code === "P0001" ? transactionMessage(error.message) : "Periksa jumlah dan muat ulang Penjualan." };
  refresh();
  return { error: null };
}
