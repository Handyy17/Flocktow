"use server";

import { transactionMessage } from "../sales/messages";

import { refresh } from "next/cache";
import { z } from "zod";
import { importOwner } from "../smart-import/queries";
import { catalogAvailable } from "../inventory/queries";
import { batchSchema, group, outcome, pageSize, undoCommand, type HistoryPage, type Outcome } from "./model";

const unavailable = "Akun atau data impor berubah. Muat ulang Penjualan.";
function sessionChanged() {
  refresh();
  return { error: unavailable };
}
const query = z.strictObject({ business: z.uuid(), page: z.int().min(1).max(1000000) });
const message = (error: { code?: string; message: string }) =>
  error.code === "P0001" ? transactionMessage(error.message) : "Gagal memeriksa riwayat. Muat ulang Penjualan.";

// Read when the Owner opens the dialog, including imports committed on other devices.
export async function loadHistory(value: unknown): Promise<HistoryPage | { error: string }> {
  const input = query.safeParse(value);
  if (!input.success) return { error: unavailable };
  const owner = await importOwner(input.data.business);
  if (!owner.client) return sessionChanged();
  const offset = (input.data.page - 1) * pageSize;
  const [rows, active] = await Promise.all([
    owner.client.from("import_batches").select(`
      id,sample,csv,committed_at,undone_at,files,platforms,preserved,first_date,last_date,
      created,updated,ledger,returns,ads,sku,refs
    `, { count: "exact" }).eq("business_id", owner.business)
      .order("revision", { ascending: false }).order("sample", { ascending: false }).range(offset, offset + pageSize - 1),
    owner.client.from("import_batches").select("id", { head: true, count: "exact" })
      .eq("business_id", owner.business).is("undone_at", null),
  ]);
  const batches = batchSchema.array().safeParse(rows.data);
  if (!batches.success || rows.error || active.error || rows.count === null || active.count === null)
    return { error: "Riwayat Import tidak dapat dimuat. Coba lagi." };
  return { batches: batches.data, total: rows.count, active: active.count };
}

export async function previewUndo(value: unknown): Promise<Outcome> {
  const input = group.safeParse(value);
  if (!input.success) return { error: unavailable };
  const { business, session, sample } = input.data;
  const owner = await importOwner(business);
  if (!owner.client) return sessionChanged();
  const { data, error } = await owner.client.rpc("flocktow_preview_undo", {
    p_business_id: owner.business, p_session: session, p_sample: sample,
  });
  if (error) return { error: message(error) };
  const plan = outcome.safeParse(data).data;
  if (!plan) return { error: unavailable };
  return "error" in plan ? { error: transactionMessage(plan.error) } : plan;
}

export async function confirmUndo(value: unknown): Promise<{ error: string } | { already: boolean }> {
  const input = undoCommand.safeParse(value);
  if (!input.success) return { error: unavailable };
  const { business, session, sample, guard } = input.data;
  const owner = await importOwner(business);
  if (!owner.client || !await catalogAvailable(owner.client, owner.business)) return sessionChanged();
  const { data, error } = await owner.client.rpc("flocktow_undo_import", {
    p_business_id: owner.business, p_session: session, p_sample: sample, p_guard: guard,
  });
  if (error) {
    if (error.code === "P0001" || error.code === "42501") return { error: message(error) };
    // An acknowledgement can be lost after commit. Only an owner-visible,
    // exact group receipt is sufficient to report success.
    const status = await owner.client.from("import_undos").select("undone_at")
      .eq("business_id", owner.business).eq("session_id", session).eq("sample", sample).maybeSingle();
    if (!status.data) return { error: "Undo belum dapat dikonfirmasi. Periksa Riwayat Import sebelum mengulang." };
  }
  refresh();
  return { already: data === false };
}
