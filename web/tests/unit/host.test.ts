import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { accountRow, type Host } from "@/features/attendance/model";
import { temporaryPassword } from "@/features/attendance/password";
import { currentShifts, hostProfiles, newPassword } from "@/features/host/model";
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
