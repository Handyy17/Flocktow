import { daysAfter, today } from "../../lib/format";

const minute = 60_000;
const clock = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
const local = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

export const hhmm = (stamp: string | null) => stamp ? clock.format(new Date(stamp)) : "—";
export const wibInput = (stamp: string | null) => stamp ? local.format(new Date(stamp)).replace(" ", "T") : "";
export const wibInstant = (input: string) => input ? `${input}:00+07:00` : null;
export const weekday = (date: string) => new Date(date).getUTCDay() || 7;

type Hours = { shiftStart: string; shiftEnd: string };
const week = 7 * 1440;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const length = (s: Hours) => (minutes(s.shiftEnd) - minutes(s.shiftStart) + 1440) % 1440;

// The week is circular: a Sunday night shift continues into Monday.
// daysApart counts from the starting day of a to the starting day of b.
export function overlaps(a: Hours, b: Hours, daysApart = 0) {
  const ahead = (daysApart * 1440 + minutes(b.shiftStart) - minutes(a.shiftStart) + week) % week;
  return ahead < length(a) || week - ahead < length(b);
}

export function weekOf(date: string) {
  const monday = daysAfter(date, 1 - weekday(date));
  return Array.from({ length: 7 }, (_, i) => daysAfter(monday, i));
}

export function isLate(a: { date: string; shiftStart: string; checkIn: string | null }) {
  return !!a.checkIn && Date.parse(a.checkIn) - Date.parse(`${a.date}T${a.shiftStart}:00+07:00`) > 5 * minute;
}

type Times = { checkIn: string | null; checkOut: string | null };

export function workMs({ checkIn, checkOut }: Times, now: number) {
  if (!checkIn) return 0;
  return Math.max(0, (checkOut ? Date.parse(checkOut) : now) - Date.parse(checkIn));
}
export const workHours = (times: Times, now: number) => workMs(times, now) / 3_600_000;

const at = (date: string, time: string) => Date.parse(`${date}T${time}:00+07:00`);
export const shiftStartAt = (date: string, { shiftStart }: Hours) => at(date, shiftStart);
// A night shift ends on the next day.
export const shiftEndAt = (date: string, { shiftStart, shiftEnd }: Hours) =>
  at(shiftEnd < shiftStart ? daysAfter(date, 1) : date, shiftEnd);
// The same limits as the database: flocktow_host_punch.
export const earlyCheckIn = 30 * minute;
const lateCheckOut = 120 * minute;

// The business date belongs to the shift start, even if the host arrives after
// midnight, or just before midnight for a shift that starts right after it.
export function fitsShift(date: string, { shiftStart, shiftEnd }: Hours, times: Times) {
  if (!times.checkIn) return true;
  const next = daysAfter(date, 1), arrival = Date.parse(times.checkIn);
  return arrival >= Math.min(at(date, "00:00"), at(date, shiftStart) - earlyCheckIn)
    && arrival < at(next, shiftEnd < shiftStart ? shiftEnd : "00:00")
    && (!times.checkOut || wibInput(times.checkOut).slice(0, 10) <= next);
}

// An open record that the Host can no longer close. Its hours are not counted
// until the Owner corrects it. latestCheckIn is the newest one of the same Host.
export function needsCorrection(a: Hours & Times & { date: string }, latestCheckIn: number, now: number) {
  if (!a.checkIn || a.checkOut) return false;
  const arrival = Date.parse(a.checkIn), end = shiftEndAt(a.date, a);
  return (now >= end && (now >= end + lateCheckOut || latestCheckIn > arrival))
    || Math.floor(now / minute) * minute > arrival + 24 * 60 * minute || today(new Date(now)) > daysAfter(a.date, 1);
}
