import { z } from "zod";
import { csv } from "../../lib/csv";
import type { Range } from "../dashboard/model";
import type { LiveSession } from "../live/model";
import { fitsShift, isLate, needsCorrection, overlaps, weekday, workHours } from "./time";

export const platforms = ["TikTok", "Shopee", "Instagram"] as const;
export const statuses = ["Belum Hadir", "Sedang Bekerja", "Selesai", "Izin", "Tidak Hadir"] as const;
export const statusBadge = { "Belum Hadir": "warn", "Sedang Bekerja": "success", Selesai: "success", Izin: "neutral", "Tidak Hadir": "danger" };
export const dayNames = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"] as const;
export const locations = ["Studio", "Rumah"] as const;
export const shiftLimit = 21;
const version = z.int().min(1).max(2147483647);
const date = z.iso.date().refine(d => d >= "0001-01-01" && d < "9999-12-31");
const time = z.iso.time({ precision: -1 });
const storedTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:00)?$/).transform(t => t.slice(0, 5));
const instant = z.iso.datetime({ offset: true }).nullable();
const inputTime = z.iso.datetime({ offset: true }).regex(/T\d\d:\d\d:00\+07:00$/).nullable();
const days = z.array(z.int().min(1).max(7)).max(7).refine(v => new Set(v).size === v.length, "Hari kerja tidak boleh rangkap.");
const profile = { name: z.string().trim().min(1, "Nama host wajib diisi.").max(100), platform: z.enum(platforms), active: z.boolean() };
const schedule = { shiftStart: storedTime, shiftEnd: storedTime };
const weekly = { days, location: z.enum(locations) };
const host = { ...profile, shifts: z.array(z.strictObject({ shiftStart: time, shiftEnd: time, ...weekly }))
  .min(1, "Tambahkan setidaknya satu shift.").max(shiftLimit) };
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

function invalidShifts(shifts: Shift[]) {
  for (const [i, b] of shifts.entries()) {
    const name = `Shift ${i + 1}`;
    if (!b.days.length) return `Pilih setidaknya satu hari kerja untuk ${name}.`;
    if (b.shiftStart === b.shiftEnd) return `Jam mulai dan selesai ${name} harus berbeda.`;
    const other = shifts.slice(0, i).findIndex(a => a.days.some(x => b.days.some(y => overlaps(a, b, y - x))));
    if (other >= 0) return `Shift ${other + 1} dan ${name} bertumpuk. Ubah jam atau hari kerjanya.`;
  }
}

export const attendanceCommand = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("createHost"), request, ...host }),
  z.strictObject({ kind: z.literal("editHost"), request, ...identity, ...host }),
  z.strictObject({ kind: z.literal("record"), request, hostId: z.uuid(), hostVersion: version, date, shiftStart: time, ...attendance }),
  z.strictObject({ kind: z.literal("correct"), request, ...identity, reason, ...attendance }),
]).superRefine((cmd, ctx) => {
  const message = "shifts" in cmd ? invalidShifts(cmd.shifts) : invalidTimes(cmd);
  if (message) ctx.addIssue({ code: "custom", message });
});

const shiftRow = z.object({ ...schedule, ...weekly }).refine(s => s.shiftStart !== s.shiftEnd && s.days.length > 0);
const hostRow = z.object({ ...identity, ...profile, shifts: z.array(shiftRow).min(1) });
// An edit rewrites every shift with the new profile version, numbered from 1.
export function toHost(row: { version: number }, shifts: { version: number; position: number }[] = []) {
  if (!shifts.every((s, i) => s.version === row.version && s.position === i + 1)) throw Error("Jadwal dan profil tidak sesuai.");
  return hostRow.parse({ ...row, shifts });
}
export const attendanceValues = z.object({ status: z.enum(statuses), checkIn: instant, checkOut: instant });
// Records from before 6G.1 have no location.
export const recordRow = attendanceValues.extend({ ...identity, hostId: z.uuid(), date, ...schedule, location: z.enum(locations).nullable() })
  .refine(a => !invalidTimes(a) && a.shiftStart !== a.shiftEnd && fitsShift(a.date, a, a));
export const auditRow = z.object({
  when: z.iso.datetime({ offset: true }), actor: z.uuid(), reason,
  before: z.object({ status: z.enum(statuses), check_in: instant, check_out: instant }),
  after: z.object({ status: z.enum(statuses), check_in: instant, check_out: instant }),
});
export type Shift = z.infer<typeof shiftRow>;
export type Host = z.infer<typeof hostRow>;
export type Attendance = z.infer<typeof recordRow>;
export const accountRow = z.object({
  host_id: z.uuid(), user_id: z.uuid(), revision: z.uuid(), email: z.email(),
  created_at: z.iso.datetime({ offset: true }), last_sign_in_at: instant,
  must_change_password: z.boolean(), reset_pending: z.boolean(),
});
export type HostAccount = {
  email: string; createdAt: string; lastSignInAt: string | null; mustChangePassword: boolean; revision: string; resetPending: boolean;
};
// Not ready: the server has no secret key, so logins cannot be created or reset.
export type AccountState = { error?: string; ready?: boolean; account?: HostAccount };
export const screenRow = z.object({
  screen_id: z.uuid(), name: z.string().min(1).max(60), user_id: z.uuid(), email: z.email(),
  created_at: z.iso.datetime({ offset: true }), last_sign_in_at: instant,
});
export const screenName = z.string().trim().min(1).max(60);
export type StudioScreen = { id: string; name: string; email: string; createdAt: string; lastSignInAt: string | null };
export type ScreenList = { error?: string; ready?: boolean; screens?: StudioScreen[] };
// Sessions are null when they could not be read; attendance itself still works.
export type AttendanceData = {
  businessId: string; hosts: Host[]; records: Attendance[]; sessions: LiveSession[] | null; stamp: string; serverTime: number;
};
export type Correction = Omit<z.infer<typeof auditRow>, "actor"> & { by: string };

// Shown instead of "Sedang Bekerja" for records the Host can no longer close.
export const unfinished = "Perlu Koreksi";

export function unfinishedRecords(records: Attendance[], now: number) {
  const latest = new Map<string, number>();
  for (const a of records) if (a.checkIn) latest.set(a.hostId, Math.max(latest.get(a.hostId) ?? 0, Date.parse(a.checkIn)));
  return new Set(records.filter(a => needsCorrection(a, latest.get(a.hostId) ?? 0, now)).map(a => a.id));
}

export function filterRecords(records: Attendance[], [start, end]: Range, hostId: string, status: string, stale = new Set<string>()) {
  // Records waiting for the Owner are listed whatever the period, as the count above them is.
  return records.filter(a => (status === unfinished || (a.date >= start && a.date <= end)) && (!hostId || a.hostId === hostId)
    && (!status || (stale.has(a.id) ? unfinished : a.status) === status));
}

export function shiftsOn(host: Host, dow: number) {
  return host.shifts.filter(s => s.days.includes(dow)).sort((a, b) => a.shiftStart.localeCompare(b.shiftStart));
}

// A changed schedule must not offer hours that were already recorded.
export function shiftChoices(host: Host, records: Attendance[], date: string) {
  const entries = records.filter(a => a.hostId === host.id && a.date === date);
  return date ? shiftsOn(host, weekday(date)).map(s => ({ ...s, recorded: entries.some(a => overlaps(a, s)) })) : [];
}

export function summary(hosts: Host[], records: Attendance[], filtered: Attendance[], day: string, now: number,
  stale = unfinishedRecords(records, now)) {
  const dow = weekday(day);
  const scheduled = hosts.filter(h => h.active).map(h => shiftsOn(h, dow).length).filter(Boolean);
  const late = records.filter(a => a.date === day && isLate(a));
  return {
    scheduled: scheduled.length,
    shifts: scheduled.reduce((total, count) => total + count, 0),
    working: records.filter(a => a.status === "Sedang Bekerja" && !stale.has(a.id)).length,
    unfinished: stale.size,
    late: late.length,
    lateHosts: new Set(late.map(a => a.hostId)).size,
    hours: filtered.reduce((result, a) => result + (stale.has(a.id) ? 0 : workHours(a, now)), 0),
  };
}

export function attendanceCsv(rows: Attendance[], names: Map<string, string>, now: number, stale = unfinishedRecords(rows, now)) {
  return csv([["Host", "Tanggal", "Shift", "Check In", "Check Out", "Durasi Jam", "Keterlambatan", "Status", "Lokasi"],
    ...rows.map(a => [names.get(a.hostId)!, a.date, `${a.shiftStart}-${a.shiftEnd}`, a.checkIn ? new Date(a.checkIn).toISOString() : "",
      a.checkOut ? new Date(a.checkOut).toISOString() : "", (stale.has(a.id) ? 0 : workHours(a, now)).toFixed(2),
      isLate(a) ? "Terlambat" : "Tidak", stale.has(a.id) ? unfinished : a.status, a.location ?? ""])]);
}
