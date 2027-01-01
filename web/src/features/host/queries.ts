import "server-only";
import { toHost, type Host } from "@/features/attendance/model";
import { requireHost } from "@/features/auth/session";
import { hostProfiles } from "./model";

export type HostView =
  | { kind: "closed" | "failed"; message: string }
  | { kind: "password"; name: string }
  | { kind: "home"; host: Host; now: number };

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
    const [hosts, shifts] = await Promise.all([
      client.from("hosts").select("id,version,name,platform,active"),
      client.from("host_shifts").select("host_id,version,position,days,location,shiftStart:shift_start,shiftEnd:shift_end").order("position"),
    ]);
    // RLS returns this Host only. Show nothing rather than someone else's data.
    if (hosts.data?.length !== 1 || !hosts.data[0].active || hosts.data[0].id !== me.host_id || !shifts.data?.every(s => s.host_id === me.host_id)) {
      throw Error("Jadwal tidak sesuai.");
    }
    return { kind: "home", host: toHost(hosts.data[0], shifts.data), now: Date.now() };
  } catch {
    return { kind: "failed", message: "Jadwal tidak dapat dimuat. Periksa koneksi internet dan coba lagi." };
  }
}
