import { z } from "zod";
import { csv } from "../../lib/csv";
import { platforms, unfinished, type Attendance } from "../attendance/model";
import type { Range } from "../dashboard/model";

const instant = z.iso.datetime({ offset: true });
const inputTime = instant.regex(/T\d\d:\d\d:00\+07:00$/);
const identity = { id: z.uuid(), version: z.int().min(1).max(2147483647) };
const platform = z.enum(platforms, "Pilih platform sesi live.");
const note = z.string().trim().max(500, "Catatan maksimal 500 karakter.").nullable().transform(value => value || null);
const request = z.uuid();

// Kept in whole minutes, like the working hours around them.
export const sessionColumns =
  "id,version,hostId:host_id,attendanceId:attendance_id,platform,note,startedAt:started_at,endedAt:ended_at,updatedAt:updated_at";
export const sessionRow = z.object({
  ...identity, hostId: z.uuid(), attendanceId: z.uuid(), platform: z.enum(platforms), note: z.string().nullable(),
  startedAt: instant, endedAt: instant.nullable(),
}).refine(s => !s.endedAt || Date.parse(s.endedAt) > Date.parse(s.startedAt));
export type LiveSession = z.infer<typeof sessionRow>;

export const liveCommand = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("startLive"), request, attendanceId: z.uuid(), platform, note }),
  z.strictObject({ kind: z.literal("endLive"), request, id: z.uuid(), note }),
]);

export const liveCorrection = z.strictObject({
  request, ...identity, platform, note, startedAt: inputTime, endedAt: inputTime.nullable(),
  reason: z.string().trim().min(1, "Alasan koreksi wajib diisi.").max(500),
}).refine(s => !s.endedAt || Date.parse(s.endedAt) > Date.parse(s.startedAt), "Jam selesai harus sesudah jam mulai.");

const snapshot = z.object({ platform: z.enum(platforms), note: z.string().nullable(), started_at: instant, ended_at: instant.nullable() });
export const liveAudit = z.object({ when: instant, actor: z.uuid(), reason: z.string(), before: snapshot, after: snapshot });
export type LiveChange = Omit<z.infer<typeof liveAudit>, "actor"> & { by: string };

// Which change was the newest. The monitor asks for this every 15 seconds and
// reads the page again only when it differs from what the page shows.
export const liveStamp = z.object({ stamp: z.string() });
type Changed = { updatedAt: string }[];
export const stampOf = (records: Changed, sessions: Changed) =>
  [records, sessions].map(rows => rows.reduce((latest, row) => Math.max(latest, Date.parse(row.updatedAt)), 0)).join("-");

export const liveStates = ["Sedang Live", "Selesai", unfinished] as const;
// A session left open on a record that waits for the Owner waits with it.
export const stateOf = (s: LiveSession, stale: Set<string>): typeof liveStates[number] =>
  s.endedAt ? "Selesai" : stale.has(s.attendanceId) ? unfinished : "Sedang Live";

// Without a known end the time does not count until the Owner completes it.
export const liveMs = (s: LiveSession, stale: Set<string>, now: number) => stateOf(s, stale) === unfinished ? 0
  : Math.max(0, (s.endedAt ? Date.parse(s.endedAt) : now) - Date.parse(s.startedAt));

export function durationText(ms: number) {
  const minutes = Math.floor(ms / 60_000), hours = Math.floor(minutes / 60);
  return [hours && `${hours} jam`, (minutes % 60 || !hours) && `${minutes % 60} menit`].filter(Boolean).join(" ");
}
export function clockText(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1_000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(part => String(part).padStart(2, "0")).join(":");
}

export type LiveFilter = { hostId: string; platform: string; status: string };
export function filterSessions(sessions: LiveSession[], records: Map<string, Attendance>, [start, end]: Range,
  { hostId, platform, status }: LiveFilter, stale: Set<string>) {
  // As in the attendance history, sessions waiting for the Owner ignore the period.
  return sessions.filter(s => {
    const { date } = records.get(s.attendanceId)!;
    return (status === unfinished || (date >= start && date <= end)) && (!hostId || s.hostId === hostId)
      && (!platform || s.platform === platform) && (!status || stateOf(s, stale) === status);
  });
}

export function liveCsv(rows: LiveSession[], records: Map<string, Attendance>, names: Map<string, string>, stale: Set<string>, now: number) {
  return csv([["Host", "Tanggal", "Shift", "Lokasi", "Platform", "Mulai", "Selesai", "Durasi Menit", "Status", "Catatan"],
    ...rows.map(s => {
      const a = records.get(s.attendanceId)!;
      return [names.get(s.hostId)!, a.date, `${a.shiftStart}-${a.shiftEnd}`, a.location ?? "", s.platform, new Date(s.startedAt).toISOString(),
        s.endedAt ? new Date(s.endedAt).toISOString() : "", Math.floor(liveMs(s, stale, now) / 60_000), stateOf(s, stale), s.note ?? ""];
    })]);
}
