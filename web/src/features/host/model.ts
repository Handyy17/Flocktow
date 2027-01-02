import { z } from "zod";
import { daysAfter, today } from "../../lib/format";
import { shiftsOn, type Attendance, type Host, type Shift } from "../attendance/model";
import { earlyCheckIn, isLate, needsCorrection, overlaps, shiftEndAt, shiftStartAt, weekday, wibInput, workMs } from "../attendance/time";
import type { Range } from "../dashboard/model";
import { liveMs, type LiveSession } from "../live/model";

// Supabase Auth hashes with bcrypt, which reads at most 72 bytes.
export const newPassword = z.string().refine(value => Array.from(value).length >= 8, "Kata sandi minimal 8 karakter.")
  .refine(value => new TextEncoder().encode(value).length <= 72, "Kata sandi terlalu panjang. Persingkat hingga maksimal 72 byte.");

export const hostProfiles = z.array(z.object({
  host_id: z.uuid(), name: z.string().trim().min(1).max(100), active: z.boolean(), must_change_password: z.boolean(),
})).max(1);

// A night shift belongs to the day it started, also after midnight.
export function currentShifts(host: Host, now: number) {
  const [date, time] = wibInput(new Date(now).toISOString()).split("T");
  const yesterday = daysAfter(date, -1);
  const running = shiftsOn(host, weekday(yesterday)).filter(s => s.shiftEnd < s.shiftStart && time < s.shiftEnd);
  return [...running.map(s => ({ ...s, date: yesterday })), ...shiftsOn(host, weekday(date)).map(s => ({ ...s, date }))];
}

// The code inside the studio QR. Only the database can tell whether it is valid.
const code = z.string().regex(/^[A-Za-z0-9_-]{48}$/);
export const qrCode = (value: unknown) => code.safeParse(value).data;

const request = z.uuid();
export const punchCommand = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("checkIn"), request, date: z.iso.date(), shiftStart: z.iso.time({ precision: -1 }), code: code.nullable() }),
  z.strictObject({ kind: z.literal("checkOut"), request, id: z.uuid(), code: code.nullable() }),
]);
export type Punch = z.infer<typeof punchCommand>;

export type Card = {
  date: string; shiftStart: string; shiftEnd: string; location: Shift["location"];
  // checkIn and open offer a button. The others explain why there is none.
  state: "checkIn" | "open" | "early" | "waiting" | "missed" | "done" | "absent" | "recorded" | "unfinished";
  record?: Attendance;
};

// What the Host can do now. The database checks the same rules again.
export function punchCards(host: Host, records: Attendance[], now: number) {
  const latest = Math.max(0, ...records.map(a => a.checkIn ? Date.parse(a.checkIn) : 0));
  const unfinished = records.filter(a => needsCorrection(a, latest, now));
  const open = records.filter(a => a.checkIn && !a.checkOut && !unfinished.includes(a));
  const running = open.some(a => now < shiftEndAt(a.date, a));
  const cards: Card[] = open.map(a => ({
    date: a.date, shiftStart: a.shiftStart, shiftEnd: a.shiftEnd, location: a.location ?? "Studio", state: "open", record: a,
  }));
  // A shift right after midnight already takes check-ins before it.
  const tomorrow = daysAfter(today(new Date(now)), 1);
  const soon = shiftsOn(host, weekday(tomorrow)).filter(s => now >= shiftStartAt(tomorrow, s) - earlyCheckIn)
    .map(s => ({ ...s, date: tomorrow }));
  for (const shift of [...currentShifts(host, now), ...soon]) {
    if (cards.some(c => c.date === shift.date && c.shiftStart === shift.shiftStart)) continue;
    const taken = records.filter(a => a.date === shift.date && (a.shiftStart === shift.shiftStart || overlaps(a, shift)));
    const record = taken.find(a => a.shiftStart === shift.shiftStart);
    // A record keeps the hours it was made with, also after a schedule change.
    const hours = record ?? shift;
    const state: Card["state"] = record && unfinished.includes(record) ? "unfinished"
      : record?.status === "Selesai" ? "done"
      : record?.status === "Izin" || record?.status === "Tidak Hadir" ? "absent"
      : taken.some(a => a !== record || a.status !== "Belum Hadir") ? "recorded"
      : now < shiftStartAt(shift.date, hours) - earlyCheckIn ? "early"
      : now >= shiftEndAt(shift.date, hours) ? "missed"
      : running ? "waiting" : "checkIn";
    cards.push({ date: shift.date, shiftStart: hours.shiftStart, shiftEnd: hours.shiftEnd,
      location: record ? record.location ?? shift.location : shift.location, state, record });
  }
  cards.sort((a, b) => a.date.localeCompare(b.date) || a.shiftStart.localeCompare(b.shiftStart));
  // Forgotten check-outs that no card above shows.
  const forgotten = unfinished.filter(a => !cards.some(c => c.record === a)).sort((a, b) => a.date.localeCompare(b.date));
  return { cards, forgotten, today: today(new Date(now)) };
}

export const punchProblems: Record<string, string> = {
  QA001: "Kode QR sudah kedaluwarsa atau tidak berlaku. Scan lagi QR di layar studio.",
  QA002: "Shift studio memerlukan QR. Scan QR di layar studio dengan kamera ponsel.",
  QA003: "Di luar waktu check-in. Check-in dibuka 30 menit sebelum shift sampai shift selesai.",
  QA004: "Shift ini sudah dicatat. Periksa status terbaru di halaman ini.",
  QA005: "Check-out dari shift sebelumnya terlebih dahulu.",
  QA006: "Baru saja check-in. Tunggu satu menit sebelum check-out.",
  QA007: "Catatan ini sudah lewat batas check-out. Minta Owner mengoreksinya.",
  QA008: "Sesi live masih berjalan. Akhiri sesi live dahulu, lalu check-out.",
  "22023": "Jadwal sudah berubah. Periksa jadwal terbaru di halaman ini.",
  "23505": "Perintah ini sudah diproses. Periksa status terbaru di halaman ini.",
  "23P01": "Waktu kerja bertumpang tindih dengan catatan lain. Hubungi Owner.",
  "42501": "Akses akun ini sudah ditutup. Hubungi Owner bisnis Anda.",
  PGRST202: "Absen mandiri belum tersedia. Hubungi Owner bisnis Anda.",
};

export const liveProblems: Record<string, string> = {
  QA006: "Baru saja mulai live. Tunggu satu menit sebelum mengakhiri.",
  QA007: punchProblems.QA007,
  QA008: "Sesi live sebelumnya masih berlangsung. Akhiri dahulu sebelum memulai lagi.",
  QA010: "Status shift atau sesi live sudah berubah. Periksa status terbaru di halaman ini.",
  "22023": "Periksa platform dan catatan sesi live, lalu coba lagi.",
  "23505": punchProblems["23505"],
  "42501": punchProblems["42501"],
  "54000": "Jumlah sesi live sudah mencapai batas penyimpanan. Hubungi Owner bisnis Anda.",
  PGRST202: "Sesi live belum tersedia. Hubungi Owner bisnis Anda.",
};

export const historyPeriods = { bulan: "Bulan ini", lalu: "Bulan lalu", pekan: "7 hari terakhir", tanggal: "Pilih tanggal" };
export type HistoryPeriod = keyof typeof historyPeriods;
const isoDate = z.iso.date();

// The address of the page is free text. Anything unknown shows this month.
export function historyRange(params: Record<string, string | string[] | undefined>, day: string): { period: HistoryPeriod; range: Range } {
  const first = `${day.slice(0, 7)}-01`;
  const from = isoDate.safeParse(params.dari).data, to = isoDate.safeParse(params.sampai).data;
  if (params.periode === "tanggal" && from && to && from <= to) return { period: "tanggal", range: [from, to] };
  if (params.periode === "pekan") return { period: "pekan", range: [daysAfter(day, -6), day] };
  if (params.periode === "lalu") {
    const last = daysAfter(first, -1);
    return { period: "lalu", range: [`${last.slice(0, 7)}-01`, last] };
  }
  return { period: "bulan", range: [first, day] };
}

// `latest` is the newest check-in of this Host, also outside the chosen period.
export function hostHistory(records: Attendance[], sessions: LiveSession[], latest: number, now: number) {
  const stale = new Set(records.filter(a => needsCorrection(a, latest, now)).map(a => a.id));
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const shifts = records.map(record => {
    const lives = sessions.filter(s => s.attendanceId === record.id).sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
    return { record, lives, late: isLate(record),
      work: stale.has(record.id) ? 0 : workMs(record, now), live: sum(lives.map(s => liveMs(s, stale, now))) };
  }).sort((a, b) => b.record.date.localeCompare(a.record.date) || b.record.shiftStart.localeCompare(a.record.shiftStart));
  return { shifts, stale, totals: {
    days: new Set(records.filter(a => a.checkIn).map(a => a.date)).size, late: shifts.filter(s => s.late).length,
    work: sum(shifts.map(s => s.work)), sessions: sum(shifts.map(s => s.lives.length)), live: sum(shifts.map(s => s.live)),
  } };
}
