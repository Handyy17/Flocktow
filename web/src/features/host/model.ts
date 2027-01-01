import { z } from "zod";
import { daysAfter } from "../../lib/format";
import { shiftsOn, type Host } from "../attendance/model";
import { weekday, wibInput } from "../attendance/time";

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
