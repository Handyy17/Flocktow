import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { accountRow, type Attendance, type Host } from "@/features/attendance/model";
import { temporaryPassword } from "@/features/attendance/password";
import { currentShifts, hostProfiles, newPassword, punchCards, punchCommand, qrCode } from "@/features/host/model";
import { emailInput } from "@/lib/email";
import { authAdmin } from "@/lib/supabase/admin";
import { configuration } from "@/lib/supabase/config";
import { transport } from "@/lib/supabase/server";

const create = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: create }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

const host: Host = { id: randomUUID(), version: 1, name: "Sinta", active: true, platform: "TikTok", shifts: [
  { days: [7], shiftStart: "22:00", shiftEnd: "03:00", location: "Rumah" },
  { days: [1], shiftStart: "16:00", shiftEnd: "19:00", location: "Rumah" },
  { days: [1], shiftStart: "09:00", shiftEnd: "12:00", location: "Studio" },
] };
const when = (iso: string) => currentShifts(host, Date.parse(iso)).map(s => `${s.date} ${s.shiftStart} ${s.location}`);
const sunday = "2026-12-27 22:00 Rumah";
const monday = ["2026-12-28 09:00 Studio", "2026-12-28 16:00 Rumah"];

describe("Jadwal pribadi dalam WIB", () => {
  it("memindahkan hari Minggu ke Senin tanpa kehilangan shift malam", () => {
    expect(when("2026-12-27T16:59:59Z")).toEqual([sunday]);
    expect(when("2026-12-27T17:00:00Z")).toEqual([sunday, ...monday]);
    expect(when("2026-12-28T02:59:59+07:00")).toEqual([sunday, ...monday]);
  });
  it("menyembunyikan shift kemarin tepat pada jam selesai dan mengurutkan shift hari ini", () => {
    expect(when("2026-12-28T03:00:00+07:00")).toEqual(monday);
    expect(host.shifts.map(s => s.shiftStart)).toEqual(["22:00", "16:00", "09:00"]);
  });
  it("tidak menampilkan shift hari lain saat libur", () => {
    expect(when("2026-12-29T00:01:00+07:00")).toEqual([]);
  });
});

describe("Absen mandiri di halaman Host", () => {
  // Saturday 19 December 2026. The studio in the morning, home in the evening.
  const day = "2026-12-19";
  const worker: Host = { ...host, shifts: [
    { days: [6], shiftStart: "09:00", shiftEnd: "12:00", location: "Studio" },
    { days: [6], shiftStart: "12:00", shiftEnd: "15:00", location: "Rumah" },
    { days: [5], shiftStart: "22:00", shiftEnd: "03:00", location: "Studio" },
  ] };
  const at = (time: string, date = day) => Date.parse(`${date}T${time}:00+07:00`);
  const record = (shiftStart: string, shiftEnd: string, status: Attendance["status"], checkIn: string | null = null,
    checkOut: string | null = null, date = day): Attendance => ({
    id: randomUUID(), hostId: worker.id, version: 1, date, shiftStart, shiftEnd, location: "Studio", status,
    checkIn: checkIn && `${date}T${checkIn}:00+07:00`, checkOut: checkOut && `${date}T${checkOut}:00+07:00`,
  });
  const states = (time: string, records: Attendance[] = []) =>
    punchCards(worker, records, at(time)).cards.map(c => `${c.date.slice(8)} ${c.shiftStart} ${c.state}`);

  it("membuka check-in 30 menit lebih awal sampai shift selesai", () => {
    expect(states("02:00")).toEqual(["18 22:00 checkIn", "19 09:00 early", "19 12:00 early"]);
    expect(states("08:29")).toEqual(["19 09:00 early", "19 12:00 early"]);
    expect(states("08:30")).toEqual(["19 09:00 checkIn", "19 12:00 early"]);
    expect(states("11:30")).toEqual(["19 09:00 checkIn", "19 12:00 checkIn"]);
    expect(states("15:00")).toEqual(["19 09:00 missed", "19 12:00 missed"]);
  });
  it("sudah menawarkan shift selepas tengah malam sebelum harinya berganti", () => {
    const early: Host = { ...host, shifts: [{ days: [7], shiftStart: "00:10", shiftEnd: "02:00", location: "Rumah" }] };
    const cards = (time: string, date = day) => punchCards(early, [], at(time, date)).cards.map(c => `${c.date.slice(8)} ${c.state}`);
    expect(cards("23:39")).toEqual([]);
    expect(cards("23:40")).toEqual(["20 checkIn"]);
    expect(cards("00:05", "2026-12-20")).toEqual(["20 checkIn"]);
    expect(cards("02:00", "2026-12-20")).toEqual(["20 missed"]);
  });
  it("menawarkan check-out untuk catatan terbuka dan menahan shift berikutnya", () => {
    const working = record("09:00", "12:00", "Sedang Bekerja", "08:58");
    expect(states("10:00", [working])).toEqual(["19 09:00 open", "19 12:00 early"]);
    expect(states("11:45", [working])).toEqual(["19 09:00 open", "19 12:00 waiting"]);
    // After the shift the next one opens, and a late check-out still counts.
    expect(states("12:30", [working])).toEqual(["19 09:00 open", "19 12:00 checkIn"]);
    expect(states("14:00", [working])).toEqual(["19 09:00 unfinished", "19 12:00 checkIn"]);
    const next = record("12:00", "15:00", "Sedang Bekerja", "12:31");
    expect(states("12:40", [working, next])).toEqual(["19 09:00 unfinished", "19 12:00 open"]);
  });
  it("membaca catatan Owner dan shift yang sudah selesai", () => {
    expect(states("12:00", [record("09:00", "12:00", "Selesai", "09:00", "12:00")])).toEqual(["19 09:00 done", "19 12:00 checkIn"]);
    expect(states("10:00", [record("09:00", "12:00", "Izin")])).toEqual(["19 09:00 absent", "19 12:00 early"]);
    expect(states("10:00", [record("09:00", "12:00", "Belum Hadir")])).toEqual(["19 09:00 checkIn", "19 12:00 early"]);
    // Recorded with another start time before the schedule changed.
    expect(states("10:00", [record("08:00", "10:00", "Selesai", "08:00", "10:00")])).toEqual(["19 09:00 recorded", "19 12:00 early"]);
  });
  it("menyebut lupa check-out dari hari sebelumnya tanpa menawarkan tombol", () => {
    const old = record("09:00", "12:00", "Sedang Bekerja", "09:00", null, "2026-12-12");
    const { cards, forgotten } = punchCards(worker, [old], at("09:00"));
    expect(cards.map(c => c.state)).toEqual(["checkIn", "early"]);
    expect(forgotten).toEqual([old]);
    // Yesterday's night shift: still open within two hours of its end.
    const night = record("22:00", "03:00", "Sedang Bekerja", "22:00", null, "2026-12-18");
    expect(states("04:59", [night])).toEqual(["18 22:00 open", "19 09:00 early", "19 12:00 early"]);
    expect(punchCards(worker, [night], at("05:00")).forgotten).toEqual([night]);
  });
  it("hanya menerima perintah absen dan kode QR yang utuh", () => {
    const code = "A".repeat(48), request = randomUUID();
    const checkIn = { kind: "checkIn", request, date: day, shiftStart: "09:00", code };
    expect(punchCommand.parse(checkIn)).toEqual(checkIn);
    expect(punchCommand.parse({ kind: "checkOut", request, id: host.id, code: null })).toMatchObject({ code: null });
    for (const patch of [{ date: "2026-02-30" }, { shiftStart: "9:00" }, { code: "A".repeat(47) }, { code: undefined },
      { hostId: host.id }, { checkIn: at("09:00") }, { request: "x" }, { kind: "record" }]) {
      expect(punchCommand.safeParse({ ...checkIn, ...patch }).success).toBe(false);
    }
    expect(qrCode(code)).toBe(code);
    for (const value of [undefined, [code, code], `${code}A`, "<script>", "/".repeat(48)]) expect(qrCode(value)).toBeUndefined();
  });
});

describe("Akun dan kata sandi Host", () => {
  it("membaca email yang sama ketika membuat akun dan masuk", () => {
    expect(emailInput.parse("  SINTA+Uji@Example.invalid  ")).toBe("sinta+uji@example.invalid");
    for (const address of ["nama", "dua alamat@example.invalid", "a@b", "a".repeat(250) + "@example.invalid", null]) {
      expect(emailInput.safeParse(address).success).toBe(false);
    }
  });
  it("membuat sandi acak yang mudah diketik dan memenuhi batas panjang", () => {
    const passwords = Array.from({ length: 32 }, temporaryPassword);
    expect(new Set(passwords).size).toBe(passwords.length);
    for (const password of passwords) {
      expect(password).toMatch(/^[BCDFGHJKMNPQRSTVWXYZ][bcdfghjkmnpqrstvwxyz]{3}(-[2-9][bcdfghjkmnpqrstvwxyz]{3}){2}$/);
      expect(newPassword.parse(password)).toBe(password);
    }
  });
  it("menghitung karakter dan byte UTF-8 tanpa mengubah spasi kata sandi", () => {
    for (const password of ["pendek", "😃".repeat(7), "ê".repeat(37), "a".repeat(73), undefined]) {
      expect(newPassword.safeParse(password).success).toBe(false);
    }
    for (const password of [" sinta 1", "ê".repeat(36), "😃".repeat(18), "z".repeat(72)]) {
      expect(newPassword.parse(password)).toBe(password);
    }
  });
  it("hanya menerima nol atau satu profil dan hanya menyimpan kolom yang digunakan", () => {
    const profile = { host_id: host.id, name: host.name, active: true, must_change_password: false };
    expect(hostProfiles.parse([])).toEqual([]);
    expect(hostProfiles.parse([{ ...profile, extra: "lain" }])).toEqual([profile]);
    expect(hostProfiles.safeParse([profile, profile]).success).toBe(false);
    expect(hostProfiles.safeParse([{ ...profile, must_change_password: null }]).success).toBe(false);
  });
  it("menolak data akun tanpa identitas, waktu, status atau versi yang sah", () => {
    const record = { host_id: host.id, user_id: randomUUID(), email: "host@example.invalid", revision: randomUUID(),
      created_at: "2026-12-01T02:00:00.123456+00:00", last_sign_in_at: null, must_change_password: true, reset_pending: false };
    expect(accountRow.parse({ ...record, temporary_password_mark: "hapus" })).toEqual(record);
    for (const key of Object.keys(record)) expect(accountRow.safeParse({ ...record, [key]: "" }).success).toBe(false);
  });
});

describe("Kunci administrasi Auth", () => {
  const settings = configuration({ NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55431", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture" });
  if (settings.mode !== "supabase") throw Error("Konfigurasi uji tidak tersedia.");
  afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
  it("menolak kunci kosong, publik, lama dan nilai dengan spasi di tengah", () => {
    for (const value of [undefined, " ", "sb_publishable_example", "service_role", "sb_secret_", "sb_secret_a b"]) {
      vi.stubEnv("SUPABASE_SECRET_KEY", value);
      expect(authAdmin(settings)).toBeNull();
    }
    expect(create).not.toHaveBeenCalled();
  });
  it("hanya memberikan Auth Admin dengan transport privat dan tanpa persistensi sesi", () => {
    const admin = { createUser: vi.fn() };
    create.mockReturnValue({ auth: { admin }, from: vi.fn() });
    vi.stubEnv("SUPABASE_SECRET_KEY", " sb_secret_fixture ");
    expect(authAdmin(settings)).toBe(admin);
    expect(create).toHaveBeenCalledWith(settings.url, "sb_secret_fixture", {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }, global: { fetch: transport },
    });
  });
});
