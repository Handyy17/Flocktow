import "server-only";
import { recordRow, toHost, type Attendance, type Host } from "@/features/attendance/model";
import { requireHost } from "@/features/auth/session";
import { daysAfter, today } from "@/lib/format";
import { hostProfiles } from "./model";

export type HostView =
  | { kind: "closed" | "failed"; message: string }
  | { kind: "password"; name: string }
  | { kind: "home"; host: Host; records: Attendance[]; now: number };

const closed = (message: string): HostView => ({ kind: "closed", message });

export async function hostView(): Promise<HostView> {
  const { client } = await requireHost();
  try {
    const profile = await client.rpc("flocktow_host_profile");
    if (profile.error) throw profile.error;
    const me = hostProfiles.parse(profile.data).at(0);
    if (!me) return closed("Akses akun ini sudah ditutup. Hubungi Owner bisnis Anda.");
    if (!me.active) return closed("Status Host Anda sedang nonaktif. Hubungi Owner bisnis Anda.");
    if (me.must_change_password) return { kind: "password", name: me.name };
    const now = Date.now();
    const [hosts, shifts, entries] = await Promise.all([
      client.from("hosts").select("id,version,name,platform,active"),
      client.from("host_shifts").select("host_id,version,position,days,location,shiftStart:shift_start,shiftEnd:shift_end").order("position"),
      // A week covers running shifts and forgotten check-outs worth mentioning.
      client.from("host_attendance")
        .select("id,version,hostId:host_id,date:work_date,shiftStart:shift_start,shiftEnd:shift_end,location,checkIn:check_in,checkOut:check_out,status")
        .gte("work_date", daysAfter(today(new Date(now)), -7)).order("work_date"),
    ]);
    // RLS returns this Host only. Show nothing rather than someone else's data.
    if (hosts.data?.length !== 1 || !hosts.data[0].active || hosts.data[0].id !== me.host_id || !shifts.data?.every(s => s.host_id === me.host_id)) {
      throw Error("Jadwal tidak sesuai.");
    }
    const records = recordRow.array().parse(entries.data);
    if (records.some(a => a.hostId !== me.host_id)) throw Error("Absensi tidak sesuai.");
    return { kind: "home", host: toHost(hosts.data[0], shifts.data), records, now };
  } catch {
    return { kind: "failed", message: "Jadwal tidak dapat dimuat. Periksa koneksi internet dan coba lagi." };
  }
}
