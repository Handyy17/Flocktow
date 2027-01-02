import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Attendance } from "@/features/attendance/model";
import { saveLive } from "@/features/host/actions";
import { historyRange, hostHistory } from "@/features/host/model";
import { historyView, hostView } from "@/features/host/queries";
import { correctLive, liveHistory } from "@/features/live/actions";
import {
  clockText, durationText, filterSessions, liveCommand, liveCorrection, liveCsv, liveMs, sessionRow, stampOf, stateOf, type LiveSession,
} from "@/features/live/model";

const mock = vi.hoisted(() => ({ owner: vi.fn(), host: vi.fn(), refresh: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: mock.refresh }));
vi.mock("@/lib/supabase/config", () => ({ configuration: () => ({ mode: "supabase" }) }));
vi.mock("@/lib/supabase/server", () => ({ serverClient: vi.fn() }));
vi.mock("@/features/attendance/queries", () => ({ attendanceOwner: mock.owner }));
vi.mock("@/features/auth/session", () => ({ requireHost: mock.host, requireSession: vi.fn() }));

const host = randomUUID(), business = randomUUID(), owner = randomUUID();
const at = (time: string, date = "2026-12-19") => Date.parse(`${date}T${time}:00+07:00`);
const stamp = (time: string, date = "2026-12-19") => `${date}T${time}:00+07:00`;
const record = (checkIn: string, checkOut: string | null, date = "2026-12-19"): Attendance => ({
  id: randomUUID(), version: 1, hostId: host, date, shiftStart: "09:00", shiftEnd: "17:00", location: "Rumah",
  status: checkOut ? "Selesai" : "Sedang Bekerja", checkIn: stamp(checkIn, date), checkOut: checkOut && stamp(checkOut, date),
});
const session = (a: Attendance, start: string, end: string | null, patch: Partial<LiveSession> = {}): LiveSession => ({
  id: randomUUID(), version: 1, hostId: a.hostId, attendanceId: a.id, platform: "TikTok", note: null,
  startedAt: stamp(start, a.date), endedAt: end && stamp(end, a.date), ...patch,
});
const none = new Set<string>();

beforeEach(() => vi.resetAllMocks());

describe("Model sesi live", () => {
  const today = record("09:00", null), old = record("09:00", null, "2026-12-18");
  const running = session(today, "10:00", null), ended = session(today, "09:10", "09:40"), forgotten = session(old, "15:00", null);
  const stale = new Set([old.id]), records = new Map([today, old].map(a => [a.id, a]));

  it("menulis durasi kalimat dan jam berjalan, juga di atas 24 jam", () => {
    expect([0, 59_999, 60_000, 3_600_000, 5_400_000].map(durationText)).toEqual(["0 menit", "0 menit", "1 menit", "1 jam", "1 jam 30 menit"]);
    expect([-5, 999, 61_000, 90_061_000].map(clockText)).toEqual(["00:00:00", "00:00:00", "00:01:01", "25:01:01"]);
  });
  it("sesi terbuka mengikuti absensinya dan tidak dihitung bila Perlu Koreksi", () => {
    expect([running, ended, forgotten].map(s => stateOf(s, stale))).toEqual(["Sedang Live", "Selesai", "Perlu Koreksi"]);
    expect([running, ended, forgotten].map(s => liveMs(s, stale, at("11:30")) / 60_000)).toEqual([90, 30, 0]);
    // A session that started just after this render is never negative.
    expect(liveMs(running, stale, at("09:59"))).toBe(0);
  });
  it("menyaring menurut tanggal shift; Perlu Koreksi mengabaikan periode", () => {
    const all = [running, ended, forgotten], filter = { hostId: "", platform: "", status: "" };
    const find = (patch: object, day = "2026-12-19") => filterSessions(all, records, [day, day], { ...filter, ...patch }, stale);
    expect(find({})).toEqual([running, ended]);
    expect(find({}, "2026-12-18")).toEqual([forgotten]);
    expect(find({ status: "Perlu Koreksi" })).toEqual([forgotten]);
    expect(find({ status: "Selesai" })).toEqual([ended]);
    expect(find({ platform: "Shopee" })).toEqual([]);
    expect(find({ hostId: randomUUID() })).toEqual([]);
  });
  it("mengamankan rumus di CSV dan tidak menulis durasi yang belum pasti", () => {
    const text = liveCsv([{ ...ended, note: "=1+1" }, forgotten], records, new Map([[host, "Sinta"]]), stale, at("11:30")).split("\r\n");
    expect(text[1]).toContain('"Rumah","TikTok","2026-12-19T02:10:00.000Z","2026-12-19T02:40:00.000Z","30","Selesai"');
    expect(text[1]).not.toContain('"=1+1"');
    expect(text[2]).toContain('"2026-12-18T08:00:00.000Z","","0","Perlu Koreksi",""');
  });
  it("stempel berubah untuk setiap perubahan absensi atau sesi", () => {
    const row = (updatedAt: string) => ({ updatedAt });
    const a = row("2026-12-19T05:00:00.100+00:00"), b = row("2026-12-19T12:00:00.300+07:00");
    expect(stampOf([a, b], [])).toBe(stampOf([b, a], []));
    expect(new Set([stampOf([], []), stampOf([a], []), stampOf([b], []), stampOf([], [b]), stampOf([b], [a])]).size).toBe(5);
  });
  it("menolak sesi dan perintah yang bentuknya tidak sah", () => {
    expect(sessionRow.safeParse(running).success).toBe(true);
    expect(sessionRow.safeParse({ ...ended, endedAt: ended.startedAt }).success).toBe(false);
    const start = { kind: "startLive", request: randomUUID(), attendanceId: today.id, platform: "Shopee", note: "  " };
    expect(liveCommand.parse(start)).toEqual({ ...start, note: null });
    for (const patch of [{ platform: "YouTube" }, { note: "a".repeat(501) }, { startedAt: stamp("09:00") }, { hostId: host }, { kind: "correctLive" }]) {
      expect(liveCommand.safeParse({ ...start, ...patch }).success).toBe(false);
    }
    const fix = { request: randomUUID(), id: ended.id, version: 2, platform: "TikTok", note: "", startedAt: stamp("09:00"), endedAt: stamp("09:30"), reason: " Salah tekan " };
    expect(liveCorrection.parse(fix)).toMatchObject({ note: null, reason: "Salah tekan" });
    expect(liveCorrection.safeParse({ ...fix, endedAt: null }).success).toBe(true);
    for (const patch of [{ endedAt: stamp("09:00") }, { reason: " " }, { version: 0 }, { startedAt: "2026-12-19T02:00:00Z" }, { startedAt: null }]) {
      expect(liveCorrection.safeParse({ ...fix, ...patch }).success).toBe(false);
    }
  });
});

describe("Riwayat pribadi Host", () => {
  it("menghitung periode dalam WIB dan mengabaikan alamat yang tidak sah", () => {
    const range = (params: Record<string, string | string[]>, day = "2027-01-02") => historyRange(params, day);
    expect(range({})).toEqual({ period: "bulan", range: ["2027-01-01", "2027-01-02"] });
    expect(range({ periode: "lalu" })).toEqual({ period: "lalu", range: ["2026-12-01", "2026-12-31"] });
    expect(range({ periode: "lalu" }, "2028-03-31").range).toEqual(["2028-02-01", "2028-02-29"]);
    expect(range({ periode: "pekan" }).range).toEqual(["2026-12-27", "2027-01-02"]);
    const dates = { periode: "tanggal", dari: "2026-12-05", sampai: "2026-12-05" };
    expect(range(dates)).toEqual({ period: "tanggal", range: ["2026-12-05", "2026-12-05"] });
    for (const patch of [{ sampai: "2026-12-04" }, { dari: "2026-02-30" }, { dari: ["2026-12-01", "2026-12-02"] }, { periode: ["tanggal", "lalu"] }]) {
      expect(range({ ...dates, ...patch }).period).toBe("bulan");
    }
  });
  it("menjumlahkan jam, sesi dan keterlambatan tanpa shift yang Perlu Koreksi", () => {
    const first = record("09:10", "12:00", "2026-12-17"), second = { ...record("13:00", "17:00", "2026-12-17"), shiftStart: "13:00" };
    const lost = record("09:00", null, "2026-12-18"), leave: Attendance = { ...record("09:00", null), status: "Izin", checkIn: null };
    const sessions = [session(first, "11:00", "11:30"), session(first, "09:20", "10:20"), session(lost, "10:00", "11:00"), session(lost, "15:00", null)];
    const { shifts, stale, totals } = hostHistory([first, second, lost, leave], sessions, 0, at("12:00"));
    expect(shifts.map(s => s.record)).toEqual([leave, lost, second, first]);
    expect(shifts[3].lives.map(s => s.startedAt)).toEqual([stamp("09:20", first.date), stamp("11:00", first.date)]);
    expect([...stale]).toEqual([lost.id]);
    expect(totals).toEqual({ days: 2, late: 1, work: (170 + 240) * 60_000, sessions: 4, live: 150 * 60_000 });
  });
  it("memakai check-in terbaru di luar periode untuk mengenali lupa check-out", () => {
    const open = { ...record("09:00", null), shiftEnd: "12:00" };
    expect(hostHistory([open], [], 0, at("12:30")).stale.size).toBe(0);
    expect(hostHistory([open], [], at("12:20"), at("12:30")).stale.size).toBe(1);
  });
});

describe("Permintaan Host", () => {
  const rpc = vi.fn(), tables: Record<string, unknown[] | null> = {};
  const profile = { host_id: host, name: "Sinta", active: true, must_change_password: false };
  const entry = record("09:00", "12:00", "2026-12-14");
  beforeEach(() => {
    for (const key of Object.keys(tables)) delete tables[key];
    const from = (table: string) => {
      const data = tables[table] ?? null, answer = { data, count: data?.length ?? null, error: data ? null : { code: "PGRST205" } };
      const query: object = new Proxy({}, { get: (_target, key) => key === "then" ? (done: (value: unknown) => void) => done(answer) : () => query });
      return query;
    };
    mock.host.mockResolvedValue({ client: { rpc, from } });
    Object.assign(tables, { hosts: [{ id: host, version: 1, name: "Sinta", platform: "TikTok", active: true }], host_attendance: [entry],
      host_shifts: [{ host_id: host, version: 1, position: 1, days: [1], location: "Rumah", shiftStart: "09:00:00", shiftEnd: "12:00:00" }] });
  });

  it("sesi yang gagal dibaca tidak menutup absen maupun riwayat", async () => {
    for (const view of [hostView, () => historyView({})]) {
      rpc.mockResolvedValueOnce({ data: [profile] });
      expect(await view()).toMatchObject({ records: [entry], sessions: null });
    }
  });
  it("hanya menampilkan sesi dari absensi sendiri yang ikut terbaca", async () => {
    const own = session(entry, "09:10", "10:00");
    tables.live_sessions = [own, session(record("09:00", "12:00"), "09:10", "10:00"), { ...own, id: randomUUID(), hostId: randomUUID() }];
    for (const view of [hostView, () => historyView({})]) {
      rpc.mockResolvedValueOnce({ data: [profile] });
      expect(await view()).toMatchObject({ sessions: [own] });
    }
    tables.host_attendance = [{ ...entry, hostId: randomUUID() }];
    rpc.mockResolvedValueOnce({ data: [profile] });
    expect((await historyView({})).kind).toBe("failed");
  });
  it("menjelaskan jawaban database dan menyimpan ID permintaan bila jawabannya tidak pasti", async () => {
    const command = { kind: "startLive", request: randomUUID(), attendanceId: entry.id, platform: "TikTok", note: null };
    await expect(saveLive({ ...command, platform: "Lain" })).resolves.toMatchObject({ error: expect.any(String), final: true });
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({ data: randomUUID() });
    await expect(saveLive(command)).resolves.toEqual({ final: true });
    expect(rpc).toHaveBeenLastCalledWith("flocktow_host_live", { p_command: command });
    for (const [code, text] of [["QA006", "satu menit"], ["QA007", "Owner"], ["QA008", "masih berlangsung"], ["QA010", "sudah berubah"]]) {
      rpc.mockResolvedValueOnce({ data: null, error: { code } });
      await expect(saveLive(command)).resolves.toMatchObject({ error: expect.stringContaining(text), final: true });
    }
    rpc.mockResolvedValueOnce({ data: null, error: { message: "fetch failed" } });
    await expect(saveLive(command)).resolves.toMatchObject({ error: expect.stringContaining("belum dapat dikonfirmasi"), final: false });
  });
});

describe("Koreksi sesi oleh Owner", () => {
  const rpc = vi.fn(), read = vi.fn();
  const query: object = new Proxy({}, { get: (_target, key) => key === "then" ? (done: (value: unknown) => void) => done(read()) : () => query });
  const values = { platform: "TikTok", note: null, started_at: stamp("09:00"), ended_at: null };
  const id = randomUUID();
  const change = { business_id: business, session_id: id, actor: owner, action: "correctLive", when: "2026-12-19T05:00:00+00:00",
    reason: "Lupa", before: values, after: { ...values, ended_at: stamp("10:00") } };
  const input = { request: randomUUID(), id, version: 1, platform: "TikTok", note: null, startedAt: stamp("09:00"), endedAt: stamp("10:00"), reason: "Lupa" };
  beforeEach(() => mock.owner.mockResolvedValue({ client: { rpc, from: () => query }, businessId: business, actor: owner }));

  it("memeriksa ulang bisnis aktif dan isian sebelum ke database", async () => {
    await expect(correctLive(randomUUID(), input)).resolves.toHaveProperty("error");
    await expect(correctLive(business, { ...input, reason: "" })).resolves.toHaveProperty("error");
    await expect(liveHistory(randomUUID(), id, 2)).resolves.toBeNull();
    await expect(liveHistory(business, "bukan UID", 2)).resolves.toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    for (const [code, text] of [["QA009", "di dalam jam kerja"], ["40001", "sudah berubah"], ["23P01", "bertumpang tindih"]]) {
      rpc.mockResolvedValueOnce({ data: null, error: { code } });
      await expect(correctLive(business, input)).resolves.toEqual({ error: expect.stringContaining(text) });
    }
    rpc.mockResolvedValueOnce({ data: id });
    await expect(correctLive(business, input)).resolves.toEqual({});
  });
  it("hanya menampilkan riwayat yang lengkap, tanpa UID pelaku dan tanpa penutupan oleh Host", async () => {
    const ended = { ...change, actor: randomUUID(), action: "endLive", reason: null };
    read.mockReturnValue({ data: [change, ended], count: 2, error: null });
    expect(await liveHistory(business, id, 3)).toEqual([{ when: change.when, reason: "Lupa", before: values, after: change.after, by: "Anda" }]);
    await expect(liveHistory(business, id, 4)).resolves.toBeNull();
    read.mockReturnValue({ data: [{ ...change, session_id: randomUUID() }], count: 1, error: null });
    await expect(liveHistory(business, id, 2)).resolves.toBeNull();
    read.mockReturnValue({ data: null, count: null, error: { code: "42501" } });
    await expect(liveHistory(business, id, 2)).resolves.toBeNull();
  });
});

it("tanpa absensi lama, sesi terbuka tetap dianggap berjalan", () => {
  const a = record("09:00", null);
  expect(stateOf(session(a, "09:10", null), none)).toBe("Sedang Live");
});
