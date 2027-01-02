"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { allRows } from "@/features/inventory/queries";
import { today } from "@/lib/format";
import { attendanceCommand, auditRow, type Correction } from "./model";
import { attendanceOwner } from "./queries";

const changed = "Akun atau bisnis berubah. Muat ulang Absensi Host.";
const unconfirmed = "Penyimpanan belum dapat dikonfirmasi. Periksa daftar atau coba lagi dengan formulir yang sama.";
const messages: Record<string, string> = {
  QA008: "Ada sesi live yang belum diakhiri. Lengkapi dahulu di Pantauan Live.",
  QA009: "Jam kerja harus mencakup semua sesi live shift ini. Periksa sesinya di Pantauan Live.",
  "40001": "Data sudah diubah. Tutup formulir dan periksa data terbaru.",
  "23505": "Nama host atau catatan kehadiran ini mungkin sudah tersimpan. Periksa daftar sebelum mencoba lagi.",
  "23P01": "Waktu kerja bertumpang tindih. Periksa catatan yang belum selesai.",
  "54000": "Jumlah data melebihi batas penyimpanan absensi.",
  "22023": "Periksa jadwal, status, tanggal dan jam kehadiran dalam WIB.",
  "42501": "Akses ditolak. Periksa akun dan bisnis aktif.",
};

export async function saveAttendance(expectedBusiness: string, input: unknown) {
  const { client, businessId } = await attendanceOwner();
  if (!client || businessId !== expectedBusiness) {
    refresh();
    return { error: changed };
  }
  const parsed = attendanceCommand.safeParse(input);
  if (!parsed.success) return { error: "Periksa isian absensi." };
  const cmd = parsed.data;
  if ("checkIn" in cmd) {
    const now = Date.now();
    if ((cmd.kind === "record" && cmd.date > today(new Date(now))) ||
      (cmd.checkIn && Date.parse(cmd.checkIn) > now) || (cmd.checkOut && Date.parse(cmd.checkOut) > now)) {
      return { error: "Tanggal dan jam absensi tidak boleh di masa depan. Periksa waktu dalam WIB." };
    }
  }
  const [profiles, shifts, entries, audit] = await Promise.all([
    client.from("hosts").select("id", { head: true, count: "exact" }).eq("business_id", businessId),
    client.from("host_shifts").select("host_id", { head: true, count: "exact" }).eq("business_id", businessId),
    client.from("host_attendance").select("id", { head: true, count: "exact" }).eq("business_id", businessId),
    client.from("host_attendance_changes").select("request_id", { head: true }).eq("business_id", businessId).limit(1),
  ]);
  // Every host has at least one shift.
  if (audit.error || Number(shifts.count) < Number(profiles.count) ||
    [profiles, shifts, entries].some(row => row.error || row.count === null || row.count > 10_000)) {
    refresh();
    return { error: "Data absensi belum siap. Muat ulang sebelum menyimpan." };
  }
  const { data, error } = await client.rpc("flocktow_save_attendance", { p_business_id: businessId, p_command: cmd });
  refresh();
  if (error || !data) return { error: messages[error?.code ?? ""] ?? unconfirmed };
  return { id: data };
}

// Read only the corrections for the selected record. Never send raw requests,
// actor identifiers or the business-wide audit log to a browser.
export async function attendanceHistory(expectedBusiness: string, id: string, version: number): Promise<Correction[] | null> {
  const { client, businessId, actor } = await attendanceOwner();
  if (!client || businessId !== expectedBusiness || !z.uuid().safeParse(id).success) return null;
  try {
    const rows = await allRows(start => client.from("host_attendance_changes")
      .select("business_id,attendance_id,actor,action,when:created_at,reason,before:before_data,after:after_data", { count: "exact" })
      .eq("business_id", businessId).eq("attendance_id", id).in("action", ["correct", "checkIn", "checkOut"]).not("before_data", "is", null)
      .order("created_at", { ascending: false }).order("request_id").range(start, start + 999));
    // Every later version left one receipt. A missing one means the history is incomplete.
    if (rows.length !== version - 1) return null;
    return rows.filter(row => {
      if (row.business_id !== businessId || row.attendance_id !== id) throw Error("Riwayat tidak sesuai.");
      return row.action === "correct";
    }).map(row => {
      const { actor: user, ...event } = auditRow.parse(row);
      return { ...event, by: user === actor ? "Anda" : "Owner lain" };
    });
  } catch { return null; }
}
