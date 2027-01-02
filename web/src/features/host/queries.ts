import "server-only";
import { recordRow, toHost, type Attendance, type Host } from "@/features/attendance/model";
import { requireHost } from "@/features/auth/session";
import type { Range } from "@/features/dashboard/model";
import { allRows, type Client } from "@/features/inventory/queries";
import { sessionColumns, sessionRow, type LiveSession } from "@/features/live/model";
import { daysAfter, today } from "@/lib/format";
import { historyRange, hostProfiles, type HistoryPeriod } from "./model";

// Sessions are null when they could not be read; the shifts still work.
type Own = { records: Attendance[]; sessions: LiveSession[] | null; now: number };
export type HostNotice = { kind: "closed" | "failed"; message: string } | { kind: "password"; name: string };
export type HostHome = { kind: "home"; host: Host } & Own;
export type HostHistory = { kind: "history"; period: HistoryPeriod; range: Range; latest: number } & Own;

const closed = (message: string): HostNotice => ({ kind: "closed", message });
const failed = (what: string): HostNotice => ({ kind: "failed", message: `${what} tidak dapat dimuat. Periksa koneksi internet dan coba lagi.` });
const recordColumns =
  "id,version,hostId:host_id,date:work_date,shiftStart:shift_start,shiftEnd:shift_end,location,checkIn:check_in,checkOut:check_out,status";

async function hostProfile(client: Client) {
  const profile = await client.rpc("flocktow_host_profile");
  if (profile.error) throw profile.error;
  const me = hostProfiles.parse(profile.data).at(0);
  if (!me) return { notice: closed("Akses akun ini sudah ditutup. Hubungi Owner bisnis Anda.") } as const;
  if (!me.active) return { notice: closed("Status Host Anda sedang nonaktif. Hubungi Owner bisnis Anda.") } as const;
  if (me.must_change_password) return { notice: { kind: "password", name: me.name } } as const;
  return { me } as const;
}

// A session belongs to the shift that started it, which may reach into the next day.
async function ownSessions(client: Client, [start, end]: Range, records: Promise<Attendance[]>) {
  const rows = await allRows(from => client.from("live_sessions").select(sessionColumns, { count: "exact" })
    .gte("started_at", `${daysAfter(start, -1)}T00:00:00+07:00`).lt("started_at", `${daysAfter(end, 2)}T00:00:00+07:00`)
    .order("started_at").order("id").range(from, from + 999)).catch(() => null);
  const owners = new Map((await records).map(a => [a.id, a.hostId]));
  return rows && sessionRow.array().parse(rows).filter(s => owners.get(s.attendanceId) === s.hostId);
}

export async function hostView(): Promise<HostNotice | HostHome> {
  const { client } = await requireHost();
  try {
    const { me, notice } = await hostProfile(client);
    if (!me) return notice;
    const now = Date.now(), day = today(new Date(now)), week: Range = [daysAfter(day, -7), day];
    // A week covers running shifts and forgotten check-outs worth mentioning.
    const reading = (async () => recordRow.array().parse((await client.from("host_attendance").select(recordColumns)
      .gte("work_date", week[0]).order("work_date")).data))();
    const [hosts, shifts, records, sessions] = await Promise.all([
      client.from("hosts").select("id,version,name,platform,active"),
      client.from("host_shifts").select("host_id,version,position,days,location,shiftStart:shift_start,shiftEnd:shift_end").order("position"),
      reading, ownSessions(client, week, reading),
    ]);
    // RLS returns this Host only. Show nothing rather than someone else's data.
    if (hosts.data?.length !== 1 || !hosts.data[0].active || hosts.data[0].id !== me.host_id || !shifts.data?.every(s => s.host_id === me.host_id)) {
      throw Error("Jadwal tidak sesuai.");
    }
    if (records.some(a => a.hostId !== me.host_id)) throw Error("Absensi tidak sesuai.");
    return { kind: "home", host: toHost(hosts.data[0], shifts.data), records, sessions, now };
  } catch {
    return failed("Jadwal");
  }
}

export async function historyView(params: Record<string, string | string[] | undefined>): Promise<HostNotice | HostHistory> {
  const { client } = await requireHost();
  try {
    const { me, notice } = await hostProfile(client);
    if (!me) return notice;
    const now = Date.now(), { period, range } = historyRange(params, today(new Date(now)));
    const reading = allRows(from => client.from("host_attendance").select(recordColumns, { count: "exact" })
      .gte("work_date", range[0]).lte("work_date", range[1]).order("work_date").order("id").range(from, from + 999))
      .then(rows => recordRow.array().parse(rows));
    const [records, newest, sessions] = await Promise.all([
      reading,
      client.from("host_attendance").select("checkIn:check_in").not("check_in", "is", null).order("check_in", { ascending: false }).limit(1),
      ownSessions(client, range, reading),
    ]);
    if (!newest.data || records.some(a => a.hostId !== me.host_id)) throw Error("Absensi tidak sesuai.");
    const latest = Date.parse(newest.data[0]?.checkIn ?? "") || 0;
    return { kind: "history", period, range, latest, records, sessions, now };
  } catch {
    return failed("Riwayat");
  }
}
