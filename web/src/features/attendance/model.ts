import { z } from "zod";
import { csv } from "../../lib/csv";
import type { Range } from "../dashboard/model";
import { fitsShift, isLate, weekday, workHours } from "./time";

export const platforms = ["TikTok", "Shopee", "Instagram"] as const;
export const statuses = ["Belum Hadir", "Sedang Bekerja", "Selesai", "Izin", "Tidak Hadir"] as const;
export const dayNames = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"] as const;
const version = z.int().min(1).max(2147483647);
const date = z.iso.date().refine(d => d >= "0001-01-01" && d < "9999-12-31");
const time = z.iso.time({ precision: -1 });
const storedTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:00)?$/).transform(t => t.slice(0, 5));
const instant = z.iso.datetime({ offset: true }).nullable();
const inputTime = z.iso.datetime({ offset: true }).regex(/T\d\d:\d\d:00\+07:00$/).nullable();
const days = z.array(z.int().min(1).max(7)).min(1, "Pilih setidaknya satu hari kerja.").max(7)
  .refine(v => new Set(v).size === v.length, "Hari kerja tidak boleh rangkap.");
const profile = { name: z.string().trim().min(1, "Nama host wajib diisi.").max(100), platform: z.enum(platforms), active: z.boolean() };
const schedule = { shiftStart: storedTime, shiftEnd: storedTime };
const host = { ...profile, shiftStart: time, shiftEnd: time, days };
const identity = { id: z.uuid(), version };
const attendance = { status: z.enum(statuses), checkIn: inputTime, checkOut: inputTime };
const request = z.uuid();
const reason = z.string().trim().min(1, "Alasan koreksi wajib diisi.").max(500);

function invalidTimes(a: z.infer<typeof attendanceValues>) {
  if (a.status === "Selesai") {
    if (!a.checkIn || !a.checkOut) return "Isi check-in dan check-out untuk status Selesai.";
    const duration = Date.parse(a.checkOut) - Date.parse(a.checkIn);
    if (duration <= 0) return "Check-out harus sesudah check-in.";
    if (duration > 86_400_000) return "Durasi kerja tidak boleh melebihi 24 jam.";
  } else if (a.status === "Sedang Bekerja") {
    if (!a.checkIn || a.checkOut) return "Status Sedang Bekerja hanya memerlukan check-in.";
  } else if (a.checkIn || a.checkOut) return "Status ini tidak menggunakan waktu kehadiran.";
}

export const attendanceCommand = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("createHost"), request, ...host }),
  z.strictObject({ kind: z.literal("editHost"), request, ...identity, ...host }),
  z.strictObject({ kind: z.literal("record"), request, hostId: z.uuid(), hostVersion: version, date, ...attendance }),
  z.strictObject({ kind: z.literal("correct"), request, ...identity, reason, ...attendance }),
]).superRefine((cmd, ctx) => {
  if ("shiftStart" in cmd) {
    if (cmd.shiftStart === cmd.shiftEnd) ctx.addIssue({ code: "custom", message: "Jam mulai dan selesai shift harus berbeda." });
  } else {
    const message = invalidTimes(cmd);
    if (message) ctx.addIssue({ code: "custom", message });
  }
});

export const hostRow = z.object({ ...identity, ...profile, ...schedule, days }).refine(h => h.shiftStart !== h.shiftEnd);
export const attendanceValues = z.object({ status: z.enum(statuses), checkIn: instant, checkOut: instant });
export const recordRow = attendanceValues.extend({ ...identity, hostId: z.uuid(), date, ...schedule })
  .refine(a => !invalidTimes(a) && a.shiftStart !== a.shiftEnd && fitsShift(a.date, a, a));
export const auditRow = z.object({
  when: z.iso.datetime({ offset: true }), actor: z.uuid(), reason,
  before: z.object({ status: z.enum(statuses), check_in: instant, check_out: instant }),
  after: z.object({ status: z.enum(statuses), check_in: instant, check_out: instant }),
});
export type Host = z.infer<typeof hostRow>;
export type Attendance = z.infer<typeof recordRow>;
export type AttendanceData = { businessId: string; hosts: Host[]; records: Attendance[]; serverTime: number };
export type Correction = Omit<z.infer<typeof auditRow>, "actor"> & { by: string };

export function filterRecords(records: Attendance[], [start, end]: Range, hostId: string, status: string) {
  return records.filter(a => a.date >= start && a.date <= end && (!hostId || a.hostId === hostId) && (!status || a.status === status));
}

export function summary(hosts: Host[], records: Attendance[], filtered: Attendance[], day: string, now: number) {
  const dow = weekday(day);
  return {
    scheduled: hosts.filter(h => h.active && h.days.includes(dow)).length,
    working: records.filter(a => a.status === "Sedang Bekerja").length,
    late: records.filter(a => a.date === day && isLate(a)).length,
    hours: filtered.reduce((result, a) => result + workHours(a, now), 0),
  };
}

export function attendanceCsv(rows: Attendance[], names: Map<string, string>, now: number) {
  return csv([["Host", "Tanggal", "Shift", "Check In", "Check Out", "Durasi Jam", "Keterlambatan", "Status"],
    ...rows.map(a => [names.get(a.hostId)!, a.date, `${a.shiftStart}-${a.shiftEnd}`, a.checkIn ? new Date(a.checkIn).toISOString() : "",
      a.checkOut ? new Date(a.checkOut).toISOString() : "", workHours(a, now).toFixed(2), isLate(a) ? "Terlambat" : "Tidak", a.status])]);
}
