"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { attendanceOwner } from "@/features/attendance/queries";
import { allRows } from "@/features/inventory/queries";
import { liveAudit, liveCorrection, type LiveChange } from "./model";

const messages: Record<string, string> = {
  QA009: "Sesi live harus berada di dalam jam kerja. Periksa check-in dan check-out shift ini.",
  "40001": "Sesi ini sudah berubah. Tutup formulir dan periksa data terbaru.",
  "23505": "Koreksi ini mungkin sudah tersimpan. Periksa riwayat sebelum mencoba lagi.",
  "23P01": "Waktunya bertumpang tindih dengan sesi live lain di shift yang sama.",
  "22023": "Periksa jam mulai dan selesai. Jam tidak boleh di masa depan, dan sesi yang sudah selesai tidak dapat dibuka lagi.",
  "42501": "Akses ditolak. Periksa akun dan bisnis aktif.",
  PGRST202: "Koreksi sesi live belum tersedia. Hubungi pengelola Flocktow.",
};

export async function correctLive(expectedBusiness: string, input: unknown): Promise<{ error?: string }> {
  const { client, businessId } = await attendanceOwner();
  if (!client || businessId !== expectedBusiness) {
    refresh();
    return { error: "Akun atau bisnis berubah. Muat ulang Absensi Host." };
  }
  const parsed = liveCorrection.safeParse(input);
  if (!parsed.success) return { error: "Periksa isian sesi live." };
  const { data, error } = await client.rpc("flocktow_correct_live", { p_business_id: businessId, p_command: parsed.data });
  refresh();
  if (!error && data) return {};
  return { error: messages[error?.code ?? ""] ?? "Penyimpanan belum dapat dikonfirmasi. Periksa riwayat atau coba lagi dengan formulir yang sama." };
}

// Only the corrections of this session, without actor IDs or raw requests.
export async function liveHistory(expectedBusiness: string, id: string, version: number): Promise<LiveChange[] | null> {
  const { client, businessId, actor } = await attendanceOwner();
  if (!client || businessId !== expectedBusiness || !z.uuid().safeParse(id).success) return null;
  try {
    const rows = await allRows(start => client.from("live_session_changes")
      .select("business_id,session_id,actor,action,when:created_at,reason,before:before_data,after:after_data", { count: "exact" })
      .eq("business_id", businessId).eq("session_id", id).in("action", ["endLive", "correctLive"])
      .order("created_at", { ascending: false }).order("request_id").range(start, start + 999));
    // Every later version left one receipt. A missing one means the history is incomplete.
    if (rows.length !== version - 1) return null;
    return rows.filter(row => {
      if (row.business_id !== businessId || row.session_id !== id) throw Error("Riwayat tidak sesuai.");
      return row.action === "correctLive";
    }).map(row => {
      const { actor: user, ...change } = liveAudit.parse(row);
      return { ...change, by: user === actor ? "Anda" : "Owner lain" };
    });
  } catch { return null; }
}
