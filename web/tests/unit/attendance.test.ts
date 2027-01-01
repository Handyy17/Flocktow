import { describe, expect, it } from "vitest";
import { attendanceCommand, attendanceCsv, auditRow, filterRecords, recordRow, shiftChoices, summary, toHost } from "../../src/features/attendance/model";
import { fitsShift, hhmm, isLate, overlaps, weekday, weekOf, wibInput, wibInstant, workHours } from "../../src/features/attendance/time";
import { getRange, notifications, type Range } from "../../src/features/dashboard/model";
import { demoData } from "../../src/features/dashboard/demo";
import { attendanceExamples, hostExamples, twoShiftRecords, twoShifts } from "../fixtures/attendance-examples";

// As PostgREST returns them: every shift carries the version of its profile.
const row = (h: typeof hostExamples[number]) => toHost(h, h.shifts.map((s, i) => ({ ...s, version: h.version, position: i + 1 })));
const hosts = hostExamples.map(row), records = attendanceExamples.map(r => recordRow.parse(r));
const host = hosts[0], date = "2026-12-19", now = Date.parse("2026-12-19T12:00:00+07:00");
const twice = row({ ...hostExamples[0], shifts: twoShifts }), twiceRecords = twoShiftRecords.map(r => recordRow.parse(r));
const request = "66000000-0000-4000-8000-000000000001";
const command = {
  kind: "record", request, date, hostId: host.id, hostVersion: 1, shiftStart: "09:00", status: "Selesai",
  checkIn: wibInstant(`${date}T09:05`), checkOut: wibInstant(`${date}T11:00`),
};
const november: Range = ["2026-11-01", "2026-11-30"];
const valid = (input: unknown) => attendanceCommand.safeParse(input).success;

describe("Absensi Owner · WIB dan jadwal", () => {
  it("memakai Senin–Minggu termasuk saat berganti tahun", () => {
    expect(weekOf("2027-01-03")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(weekday("2024-02-29")).toBe(4);
    expect(weekOf("2026-12-14")).toEqual(weekOf(date));
  });
  it("mengubah UTC tengah malam WIB tanpa zona waktu perangkat", () => {
    expect(wibInput("2026-11-23T17:00:00.000Z")).toBe("2026-11-24T00:00");
    expect(wibInstant("2026-11-24T00:00")).toBe("2026-11-24T00:00:00+07:00");
    expect(hhmm("2026-11-23T17:00:00Z")).toBe("00.00");
    expect(hhmm(null)).toBe("—");
    expect(wibInstant("")).toBeNull();
  });
  it("toleransi tepat lima menit dan satu detik sesudahnya sama dengan Dashboard", () => {
    const a = { date, shiftStart: "09:00", checkIn: command.checkIn };
    const late = { ...a, checkIn: "2026-12-19T02:05:01.000Z" };
    expect(isLate(a)).toBe(false);
    expect(isLate(late)).toBe(true);
    expect(isLate({ ...a, checkIn: null })).toBe(false);
    expect(notifications({ ...demoData(), attendance: [a, late] }, date).late).toBe(1);
  });
  it("menyimpan tanggal mulai shift malam; masuk setelah tengah malam hanya sebelum akhir shift", () => {
    const shift = hosts[3].shifts[0];
    const hours = { checkIn: wibInstant("2026-12-19T19:00"), checkOut: wibInstant("2026-12-20T03:00") };
    expect(workHours(hours, now)).toBe(8);
    expect(fitsShift(date, shift, hours)).toBe(true);
    const afterMidnight = { ...hours, checkIn: wibInstant("2026-12-20T00:40") };
    expect(fitsShift(date, shift, afterMidnight)).toBe(true);
    expect(fitsShift(date, host.shifts[0], afterMidnight)).toBe(false);
    expect(fitsShift(date, shift, { ...hours, checkIn: hours.checkOut })).toBe(false);
    expect(fitsShift(date, shift, { ...hours, checkOut: wibInstant("2026-12-21T00:01") })).toBe(false);
    expect(isLate({ ...afterMidnight, date, shiftStart: shift.shiftStart })).toBe(true);
  });
  it("menghitung durasi berjalan dan izin, tanpa jam negatif", () => {
    const working = { checkIn: wibInstant("2026-12-19T09:30"), checkOut: null };
    expect(workHours(working, now)).toBe(2.5);
    expect(workHours(working, 0)).toBe(0);
    expect(workHours({ checkIn: null, checkOut: null }, now)).toBe(0);
  });
  it("mempertahankan jam historis ketika master host berubah", () => {
    const old = records[0];
    expect(isLate(old)).toBe(true);
    const updated = { ...host, shifts: [{ ...host.shifts[0], shiftStart: "10:00" }], active: false };
    expect(summary([updated], [old], [old], old.date, now)).toMatchObject({ scheduled: 0, late: 1 });
    expect(recordRow.parse({ ...old, shiftStart: "09:00:00" }).shiftStart).toBe("09:00");
    expect(recordRow.safeParse({ ...old, shiftStart: "09:00:30" }).success).toBe(false);
    expect(old.location).toBeNull();
    expect(recordRow.safeParse({ ...old, location: "Kantor" }).success).toBe(false);
  });
  it("membandingkan jam shift melewati tengah malam dan pergantian pekan", () => {
    const night = { shiftStart: "22:00", shiftEnd: "06:00" }, dawn = { shiftStart: "05:59", shiftEnd: "09:00" };
    const morning = { shiftStart: "06:00", shiftEnd: "09:00" };
    for (const [a, b, apart, expected] of [
      [morning, morning, 0, true], [morning, dawn, 0, true], [morning, { shiftStart: "09:00", shiftEnd: "12:00" }, 0, false],
      [night, dawn, 1, true], [night, morning, 1, false], [night, dawn, 0, false], [night, dawn, 2, false],
      [night, dawn, -6, true], [dawn, night, 6, true], [dawn, night, -1, true], [night, night, 1, false],
    ] as const) expect([a, b, apart, overlaps(a, b, apart)]).toEqual([a, b, apart, expected]);
  });
});

describe("Absensi Owner · validasi perintah", () => {
  it("memvalidasi profil, platform, hari kerja dan shift", () => {
    const shift = { ...host.shifts[0], shiftEnd: "00:00" };
    const edit = { kind: "editHost", request, ...host, shifts: [shift], name: "  Nama baru  " };
    expect(attendanceCommand.parse(edit)).toMatchObject({ name: "Nama baru" });
    for (const patch of [{ platform: "Offline" }, { name: " " }, { name: "X".repeat(101) }, { active: "true" }, { request: "salah" },
      { version: 0 }, { business_id: request }, { shifts: [] }, { shifts: undefined }, { shiftStart: "09:00" }]) expect(valid({ ...edit, ...patch })).toBe(false);
    for (const patch of [{ days: [] }, { days: [7, 7] }, { days: [0] }, { days: [8] }, { shiftEnd: "09:00" }, { shiftStart: "24:00" }, { shiftStart: "" },
      { shiftEnd: "09:01:45" }, { location: "Kantor" }, { location: null }, { version: 1 }]) expect(valid({ ...edit, shifts: [{ ...shift, ...patch }] })).toBe(false);
  });
  it("menerima beberapa shift dan menyebut nomor shift yang bermasalah", () => {
    const problem = (...patches: object[]) => attendanceCommand.safeParse({ kind: "createHost", request, name: "Dua shift", platform: "TikTok", active: true,
      shifts: patches.map(patch => ({ ...twoShifts[0], ...patch })) }).error?.issues[0].message;
    expect(problem({}, twoShifts[1])).toBeUndefined();
    expect(problem({}, { shiftStart: "12:00", shiftEnd: "15:00" })).toBeUndefined();
    expect(problem({ days: [1, 2] }, { days: [3, 4] })).toBeUndefined();
    expect(problem({}, { shiftStart: "11:00", shiftEnd: "15:00", days: [6, 7] })).toBe("Shift 1 dan Shift 2 bertumpuk. Ubah jam atau hari kerjanya.");
    expect(problem({ days: [1] }, { shiftStart: "13:00", shiftEnd: "14:00" }, { shiftStart: "22:00", shiftEnd: "09:01", days: [7] }))
      .toBe("Shift 1 dan Shift 3 bertumpuk. Ubah jam atau hari kerjanya.");
    expect(problem({}, { shiftStart: "19:00", shiftEnd: "19:00" })).toBe("Jam mulai dan selesai Shift 2 harus berbeda.");
    expect(problem({}, { days: [] })).toBe("Pilih setidaknya satu hari kerja untuk Shift 2.");
    // 21 back-to-back hours are allowed, one more shift is not.
    const hour = (i: number) => `${String(i).padStart(2, "0")}:00`;
    const many = Array.from({ length: 22 }, (_, i) => ({ shiftStart: hour(i), shiftEnd: hour(i + 1) }));
    expect(problem(...many.slice(1))).toBeUndefined();
    expect(problem(...many)).toBeDefined();
  });
  it("hanya menerima kombinasi status dan waktu yang konsisten", () => {
    expect(valid(command)).toBe(true);
    for (const status of ["Izin", "Tidak Hadir", "Belum Hadir"]) {
      expect(valid({ ...command, status, checkIn: null, checkOut: null })).toBe(true);
      expect(valid({ ...command, status })).toBe(false);
    }
    expect(valid({ ...command, status: "Sedang Bekerja", checkOut: null })).toBe(true);
    for (const patch of [{ status: "Sedang Bekerja" }, { status: "Cuti" }, { checkIn: null }, { checkOut: null },
      { date: "2026-02-29" }, { date: "0000-01-01" }, { checkIn: "2026-12-19T00:00:00Z" }, { shiftStart: "9:00" }, { shiftStart: undefined },
      { location: "Rumah" }, { shiftEnd: "17:00" },
      { hostVersion: -1 }, { hostId: "" }, { checkOut: command.checkIn }, { checkIn: wibInstant(`${date}T11:45`) },
      { checkOut: wibInstant("2026-12-20T09:06") }]) expect(valid({ ...command, ...patch })).toBe(false);
  });
  it("koreksi memerlukan alasan, UUID dan versi tanpa perubahan identitas host atau tanggal", () => {
    const correct = { kind: "correct", request, id: records[0].id, version: 1, status: "Izin", checkIn: null, checkOut: null, reason: "  Izin sakit  " };
    expect(attendanceCommand.parse(correct)).toMatchObject({ reason: "Izin sakit" });
    for (const patch of [{ reason: "   " }, { reason: "x".repeat(501) }, { date }, { hostId: host.id }, { id: "x" }, { version: null }]) {
      expect(valid({ ...correct, ...patch })).toBe(false);
    }
  });
  it("membatasi hasil audit ke waktu, status, alasan dan pelaku", () => {
    const past = { status: "Izin", check_in: null, check_out: null, business_id: request };
    const event = auditRow.parse({ when: "2026-12-19T10:20:00+00:00", actor: request, reason: "Izin", before: past, after: past, command });
    expect(event).not.toHaveProperty("command");
    expect(event.after).not.toHaveProperty("business_id");
  });
});

describe("Absensi Owner · rekap", () => {
  it("sesuai 40 catatan HTML; jadwal hari ini terpisah dari filter periode", () => {
    expect(getRange({ attendance: records }, "latest", date, [date, date])).toEqual(november);
    expect(getRange({ attendance: [] }, "latest", date, november)).toEqual(["2026-12-01", "2026-12-31"]);
    const rows = filterRecords(records, november, "", "");
    expect(rows).toHaveLength(40);
    expect(summary(hosts, records, rows, date, now).hours.toFixed(1)).toBe("315.3");
    const one = filterRecords(records, ["2026-11-02", "2026-11-23"], host.id, "Selesai");
    expect(one).toHaveLength(8);
    expect(summary(hosts, records, one, date, now).hours.toFixed(1)).toBe("62.1");
    expect(filterRecords(records, november, host.id, "Izin")).toEqual([]);
  });
  it("host aktif sesuai hari dan shift terbuka lintas tengah malam tetap terlihat", () => {
    const ongoing = { ...records[3], date: "2026-12-18", checkIn: wibInstant("2026-12-18T19:15"), checkOut: null, status: "Sedang Bekerja" as const };
    const scheduled = [host, { ...hosts[1], shifts: [{ ...hosts[1].shifts[0], days: [1, 2] }] }, { ...hosts[2], active: false }];
    expect(summary(scheduled, [ongoing], [], date, now)).toEqual({ scheduled: 1, shifts: 1, working: 1, late: 0, lateHosts: 0, hours: 0 });
  });
  it("dua shift sehari: host dihitung sekali, jam dan catatan terlambat dijumlahkan", () => {
    const late = twiceRecords.map(a => a.date === "2026-12-18" ? { ...a, checkIn: wibInstant(`${a.date}T${a.shiftStart}`.replace(":00", ":10")) } : a);
    expect(summary([twice, hosts[1]], late, late.slice(0, 2), "2026-12-18", now)).toMatchObject({ scheduled: 2, shifts: 3, late: 2, lateHosts: 1 });
    expect(summary([twice], twiceRecords, twiceRecords, date, now).hours).toBeCloseTo(184 / 60 + 172 / 60 + 176 / 60);
    // Tuesday and Sunday: one shift, then a day off.
    expect(summary([twice], [], [], "2026-12-15", now)).toMatchObject({ scheduled: 1, shifts: 1 });
    expect(summary([twice], [], [], "2026-12-20", now)).toMatchObject({ scheduled: 0, shifts: 0 });
  });
  it("menawarkan shift yang belum dicatat pada tanggal itu, termasuk setelah jadwal berubah", () => {
    const choices = (day: string, h = twice) => shiftChoices(h, twiceRecords, day).map(s => [s.shiftStart, s.location, s.recorded]);
    expect(choices("2026-12-18")).toEqual([["09:00", "Studio", true], ["19:00", "Rumah", true]]);
    expect(choices(date)).toEqual([["09:00", "Studio", true], ["19:00", "Rumah", false]]);
    expect(choices("2026-12-15")).toEqual([["09:00", "Studio", false]]);
    expect(choices("2026-12-20")).toEqual([]);
    expect(choices("")).toEqual([]);
    expect(choices(date, { ...twice, id: hosts[1].id }).every(([, , recorded]) => !recorded)).toBe(true);
    const moved = { ...twice, shifts: [{ ...twice.shifts[1], shiftStart: "12:00", shiftEnd: "15:00" }, { ...twice.shifts[0], shiftStart: "11:00" }] };
    expect(choices(date, { ...moved, shifts: [moved.shifts[1]] })).toEqual([["11:00", "Studio", true]]);
    expect(choices(date, { ...moved, shifts: [moved.shifts[0]] })).toEqual([["12:00", "Rumah", false]]);
  });
  it("ekspor semua hasil filter, urutan kolom lama dan perlindungan formula", () => {
    const rows = filterRecords(records, november, host.id, "Selesai");
    const lines = attendanceCsv(rows, new Map([[host.id, '=SUM("X")']]), now).split("\r\n");
    expect(lines).toHaveLength(9);
    expect(lines[0]).toContain('"Host","Tanggal","Shift","Check In","Check Out","Durasi Jam","Keterlambatan","Status"');
    expect(lines[1]).toContain(`"'=SUM(""X"")","2026-11-02","09:00-17:00"`);
    expect(lines[1]).toContain('"7.77","Terlambat","Selesai"');
    // The location follows the original columns. Older records leave it empty.
    expect(lines[0]).toMatch(/"Status","Lokasi"$/);
    expect(lines[1]).toMatch(/"Selesai",""$/);
    const home = attendanceCsv(twiceRecords, new Map([[host.id, "Nabila"]]), now).split("\r\n");
    expect(home[2]).toContain('"2026-12-18","19:00-22:00"');
    expect(home[2]).toMatch(/"Terlambat","Selesai","Rumah"$/);
  });
});
