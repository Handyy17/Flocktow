import { daysAfter } from "../../lib/format";

const minute = 60_000;
const clock = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
const local = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

export const hhmm = (stamp: string | null) => stamp ? clock.format(new Date(stamp)) : "—";
export const wibInput = (stamp: string | null) => stamp ? local.format(new Date(stamp)).replace(" ", "T") : "";
export const wibInstant = (input: string) => input ? `${input}:00+07:00` : null;
export const weekday = (date: string) => new Date(date).getUTCDay() || 7;

export function weekOf(date: string) {
  const monday = daysAfter(date, 1 - weekday(date));
  return Array.from({ length: 7 }, (_, i) => daysAfter(monday, i));
}

export function isLate(a: { date: string; shiftStart: string; checkIn: string | null }) {
  return !!a.checkIn && Date.parse(a.checkIn) - Date.parse(`${a.date}T${a.shiftStart}:00+07:00`) > 5 * minute;
}

type Times = { checkIn: string | null; checkOut: string | null };

export function workHours({ checkIn, checkOut }: Times, now: number) {
  if (!checkIn) return 0;
  return Math.max(0, (checkOut ? Date.parse(checkOut) : now) - Date.parse(checkIn)) / 3_600_000;
}

// The business date belongs to the shift start, even if the host arrives after midnight.
export function fitsShift(date: string, { shiftStart, shiftEnd }: { shiftStart: string; shiftEnd: string }, times: Times) {
  const start = wibInput(times.checkIn);
  if (!start) return true;
  const next = daysAfter(date, 1);
  return (start.startsWith(date) || (shiftEnd < shiftStart && start.startsWith(next) && start.slice(11) < shiftEnd))
    && (!times.checkOut || wibInput(times.checkOut).slice(0, 10) <= next);
}
