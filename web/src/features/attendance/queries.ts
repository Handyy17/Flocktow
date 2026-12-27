import "server-only";
import { requireSession } from "@/features/auth/session";
import { allRows, ownerBusiness, readBusiness } from "@/features/inventory/queries";
import { hostRow, recordRow, type AttendanceData } from "./model";

export async function attendanceOwner(lookup = ownerBusiness) {
  const { account, client } = await requireSession("absensi");
  if (!client) return { error: "Masuk dengan akun Owner untuk melihat data bisnis." } as const;
  const owner = await lookup(client, account.id);
  if (!owner.business) return { error: owner.error } as const;
  return { client, businessId: owner.business.id, actor: account.id } as const;
}

export async function attendanceData(): Promise<AttendanceData | { error: string }> {
  const owner = await attendanceOwner(readBusiness);
  if (!owner.client) return { error: owner.error };
  try {
    const { businessId, client } = owner;
    const [profiles, shifts, entries, audit] = await Promise.all([
      allRows(start => client.from("hosts").select("business_id,id,version,name,platform,active", { count: "exact" })
        .eq("business_id", businessId).order("created_at").order("id").range(start, start + 999)),
      allRows(start => client.from("host_shifts").select("business_id,host_id,version,days,shiftStart:shift_start,shiftEnd:shift_end", { count: "exact" })
        .eq("business_id", businessId).order("host_id").range(start, start + 999)),
      allRows(start => client.from("host_attendance")
        .select("business_id,id,version,hostId:host_id,date:work_date,shiftStart:shift_start,shiftEnd:shift_end,checkIn:check_in,checkOut:check_out,status", { count: "exact" })
        .eq("business_id", businessId).order("work_date", { ascending: false }).order("created_at").order("id").range(start, start + 999)),
      client.from("host_attendance_changes").select("request_id", { head: true }).eq("business_id", businessId).limit(1),
    ]);
    const byHost = new Map(shifts.map(s => [s.host_id, s]));
    if (audit.error || byHost.size !== shifts.length || shifts.length !== profiles.length) throw Error("Jadwal atau audit tidak lengkap.");
    const hosts = profiles.map(profile => {
      const shift = byHost.get(profile.id);
      if (profile.business_id !== businessId || shift?.business_id !== businessId || profile.version !== shift.version) {
        throw Error("Jadwal dan profil tidak sesuai.");
      }
      return hostRow.parse({ ...profile, ...shift });
    });
    const ids = new Set(hosts.map(h => h.id));
    const records = entries.map(row => {
      if (row.business_id !== businessId || !ids.has(row.hostId)) throw Error("Host tidak sesuai.");
      return recordRow.parse(row);
    });
    if (ids.size !== hosts.length || new Set(records.map(a => a.id)).size !== records.length ||
      new Set(records.map(a => `${a.hostId}:${a.date}`)).size !== records.length) throw Error("Absensi rangkap.");
    return { businessId, hosts, records, serverTime: Date.now() };
  } catch (error) {
    return { error: error instanceof RangeError ? "Jumlah data melebihi batas 10.000 baris."
      : "Data absensi tidak dapat dimuat. Periksa koneksi internet dan coba lagi. Jika masih bermasalah, hubungi pengelola Flocktow." };
  }
}
