import { expect, type Page } from "@playwright/test";
import { toastMessage } from "./feedback";
import { test } from "./browser";
import { prepare, screenshotName, sizes, snapshot, themes, workspaceScreen, type Theme } from "./screens";
import { attendanceScreens } from "./attendance-screens";

const api = "http://127.0.0.1:54321/test/";
test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });

async function login(page: Page, theme: Theme = "dark") {
  await prepare(page, theme);
  await page.goto("/absensi");
  await expect(page).toHaveURL(/\/login\?next=absensi$/);
  await page.locator("#flocktowEmail").fill("sales@example.invalid");
  await page.locator("#flocktowPassword").fill("fixture-only");
  await page.locator("#authSubmit").click();
  await expect(page.getByRole("heading", { name: "Riwayat Absensi" })).toBeVisible();
  await expect(page).toHaveURL(/\/absensi$/);
  await page.goto("/absensi");
  await expect(page.getByText(/pekan 14 Des 2026/)).toBeVisible();
}

const manage = (page: Page) => page.getByRole("button", { name: "Kelola Host", exact: true }).first();
const record = (page: Page) => page.getByRole("button", { name: "Catat Absensi" });
const submit = (page: Page) => page.getByRole("button", { name: "Simpan", exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
const correct = (page: Page) => page.getByRole("button", { name: "Koreksi", exact: true }).first();
const choice = (page: Page) => dialog(page).getByLabel("Shift (WIB)");
const shift = (page: Page, number: number) => dialog(page).getByRole("group", { name: `Shift ${number}`, exact: true });

for (const size of sizes) for (const theme of themes) {
  test(`Absensi ${size.width}-${theme} sesuai HTML Admin`, async ({ page }) => {
    await page.setViewportSize(size);
    await login(page, theme);
    await attendanceScreens(page, `${size.width}-${theme}`);
    await page.keyboard.press("Escape");
    await expect(correct(page)).toBeFocused();
    await record(page).click();
    await expect(dialog(page)).toContainText("Gunakan tanggal mulai shift.");
    await expect(choice(page).locator("option")).toHaveText(["09:00–17:00 · Studio"]);
    expect(await dialog(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog(page).getByText("Batal").click();
    await expect(record(page)).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
  test(`Dua shift ${size.width}-${theme}: jadwal, riwayat dan formulir`, async ({ page, request }) => {
    const suffix = `${size.width}-${theme}`;
    await request.post(`${api}control`, { data: { twoShifts: true } });
    await page.setViewportSize(size);
    await login(page, theme);
    await expect(page.locator(".metric")).toHaveText(["5", "0", "0", "8.9 jam"]);
    await expect(table(page).locator("tr")).toHaveCount(3);
    await page.mouse.move(0, 0);
    await workspaceScreen(page, `absensi-shift-${suffix}`, true);
    await record(page).click();
    await expect(choice(page)).toHaveValue("19:00");
    await snapshot(page, `absensi-shift-catat-${suffix}`);
    await page.keyboard.press("Escape");
    await manage(page).click();
    await dialog(page).getByRole("button", { name: "Edit" }).first().click();
    await expect(shift(page, 2).getByLabel("Lokasi")).toHaveValue("Rumah");
    expect(await dialog(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Two shifts are taller than a phone. Capture the whole form at once.
    await page.setViewportSize({ width: size.width, height: 1300 });
    await dialog(page).evaluate(el => { el.style.maxHeight = "none"; el.parentElement!.style.alignItems = "flex-start"; });
    await page.mouse.move(0, 0);
    await expect(page.locator("#hostForm")).toHaveScreenshot(screenshotName(`absensi-shift-host-${suffix}`));
  });
}

const errorToast = (page: Page) => toastMessage(page, "error").first();
const table = (page: Page) => page.locator(".content .panel").first().locator("tbody");
async function setStatus(page: Page, status: string) {
  await dialog(page).getByLabel("Status").selectOption(status);
}
async function download(page: Page) {
  const pending = page.waitForEvent("download");
  await page.getByText("Ekspor Rekap").click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe("flocktow_rekap_absensi.csv");
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks).toString().split("\r\n");
}

test("Bisnis kosong, jadwal mingguan, shift malam, nonaktif dan koreksi tetap tersedia", async ({ page, request }) => {
  await request.post(`${api}control`, { data: { empty: true } });
  await login(page, "light");
  await expect(record(page)).toBeDisabled();
  await manage(page).click();
  await page.getByLabel("Nama Host").fill("  Sari uji  ");
  await page.getByLabel("Platform Utama").selectOption("Instagram");
  await page.getByLabel("Shift Mulai").fill("19:00");
  await page.getByLabel("Shift Selesai").fill("19:00");
  await submit(page).click();
  await expect(errorToast(page)).toContainText("harus berbeda");
  await page.getByLabel("Shift Selesai").fill("03:00");
  await page.getByLabel("Sabtu").uncheck();
  await submit(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(".metric").first()).toHaveText("0");
  const schedule = page.locator(".content .panel").last();
  await expect(schedule.locator("tbody tr td")).toHaveText(["Sari uji", "19:00–03:00", "19:00–03:00", "19:00–03:00",
    "19:00–03:00", "19:00–03:00", "—", "19:00–03:00"]);
  await record(page).click();
  await setStatus(page, "Izin");
  await submit(page).click();
  await expect(errorToast(page)).toContainText("tidak terjadwal");
  await expect(choice(page)).toBeDisabled();
  await page.getByLabel("Tanggal shift").fill("2026-12-18");
  await expect(choice(page).locator("option")).toHaveText(["19:00–03:00 (selesai esok hari) · Studio"]);
  await setStatus(page, "Selesai");
  await page.getByLabel("Check-in (WIB)").fill("2026-12-18T19:05");
  await page.getByLabel("Check-out (WIB)").fill("2026-12-18T03:00");
  await submit(page).click();
  await expect(errorToast(page)).toContainText("sesudah check-in");
  await page.getByLabel("Check-out (WIB)").fill("2026-12-19T03:00");
  await submit(page).dblclick();
  await expect(table(page)).toContainText("7.92 jam");
  await expect(table(page)).toContainText("Tepat waktu");
  await manage(page).click();
  await dialog(page).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByLabel("Nama Host")).toHaveValue("Sari uji");
  await expect(page.getByLabel("Sabtu")).not.toBeChecked();
  await page.getByLabel("Shift Mulai").fill("10:00");
  await page.getByLabel("Shift Selesai").fill("18:00");
  await setStatus(page, "Nonaktif");
  await submit(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await page.reload();
  await expect(record(page)).toBeDisabled();
  await expect(table(page)).toContainText("19:00–03:00");
  await correct(page).click();
  await expect(page.getByLabel("Check-out (WIB)")).toHaveValue("2026-12-19T03:00");
  await setStatus(page, "Izin");
  await page.getByLabel("Alasan Koreksi").fill("Sakit");
  await submit(page).click();
  await expect(table(page)).toContainText("Izin");
  const { commands, hosts, records } = await (await request.get(`${api}state`)).json();
  expect(commands).toHaveLength(4);
  expect(hosts[0]).toMatchObject({ platform: "Instagram", version: 2, active: false,
    shifts: [{ shiftStart: "10:00", shiftEnd: "18:00", days: [1, 2, 3, 4, 5, 7], location: "Studio" }] });
  expect(records[0]).toMatchObject({ checkIn: null, checkOut: null, shiftStart: "19:00", shiftEnd: "03:00", location: "Studio", version: 2 });
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Sari uji");
});

test("Dua shift sehari: jadwal bertumpuk ditolak, kehadiran dicatat terpisah dan lokasi ikut diekspor", async ({ page, request }) => {
  await login(page);
  await manage(page).click();
  await dialog(page).getByRole("button", { name: "Edit" }).first().click();
  const add = dialog(page).getByRole("button", { name: "Tambah Shift" });
  await expect(shift(page, 1).getByRole("button")).toHaveCount(0);
  await shift(page, 1).getByLabel("Shift Selesai").fill("12:00");
  await shift(page, 1).getByLabel("Minggu").uncheck();
  await add.click();
  const evening = shift(page, 2);
  await expect(evening.getByLabel("Shift Mulai")).toBeFocused();
  await expect(evening.getByLabel("Shift Mulai")).toHaveValue("");
  await expect(evening.getByLabel("Minggu")).not.toBeChecked();
  await submit(page).click();
  await expect(evening.getByLabel("Shift Mulai")).toBeFocused();
  await evening.getByLabel("Shift Mulai").fill("11:30");
  await evening.getByLabel("Shift Selesai").fill("15:00");
  await submit(page).click();
  await expect(errorToast(page)).toContainText("Shift 1 dan Shift 2 bertumpuk. Ubah jam atau hari kerjanya.");
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(0);
  await evening.getByLabel("Shift Mulai").fill("19:00");
  await evening.getByLabel("Shift Selesai").fill("22:00");
  await evening.getByLabel("Lokasi").selectOption("Rumah");
  // Removing a shift renumbers the rest and keeps keyboard focus in the dialog.
  await add.click();
  await shift(page, 1).getByRole("button", { name: "Hapus Shift 1" }).press("Enter");
  await expect(add).toBeFocused();
  await expect(shift(page, 1).getByLabel("Lokasi")).toHaveValue("Rumah");
  await expect(shift(page, 3)).toHaveCount(0);
  await shift(page, 2).getByLabel("Shift Mulai").fill("09:00");
  await shift(page, 2).getByLabel("Shift Selesai").fill("12:00");
  await shift(page, 2).getByLabel("Lokasi").selectOption("Studio");
  await submit(page).click();
  await expect(dialog(page)).toHaveCount(0);

  const cells = page.locator(".content .panel").last().locator("tbody tr").first().locator("td");
  await expect(cells.nth(6).locator(".badge")).toHaveText(["09:00–12:00", "19:00–22:00 · Rumah"]);
  await expect(cells.last()).toHaveText("—");
  await expect(page.locator(".metric").first()).toHaveText("5");
  await expect(page.locator(".kpi").first()).toContainText("6 shift terjadwal hari ini");

  for (const [start, end] of [["09:00", "12:00"], ["19:06", "22:00"]]) {
    await record(page).click();
    await page.getByLabel("Tanggal shift").fill("2026-12-18");
    await page.getByLabel("Check-in (WIB)").fill(`2026-12-18T${start}`);
    await page.getByLabel("Check-out (WIB)").fill(`2026-12-18T${end}`);
    await submit(page).click();
    await expect(dialog(page)).toHaveCount(0);
  }
  await expect(table(page).locator("tr")).toHaveCount(2);
  await expect(table(page).locator("tr").filter({ hasText: "19:00–22:00 Rumah" })).toContainText("2.90 jam");
  await expect(table(page).locator("tr").filter({ hasText: "09:00–12:00" })).toContainText("Tepat waktu");
  await record(page).click();
  await page.getByLabel("Tanggal shift").fill("2026-12-18");
  await expect(choice(page)).toBeDisabled();
  await expect(choice(page).locator("option")).toHaveText([
    "Semua shift sudah dicatat", "09:00–12:00 · Studio · sudah dicatat", "19:00–22:00 · Rumah · sudah dicatat",
  ]);
  await page.keyboard.press("Escape");
  const lines = await download(page);
  expect(lines).toHaveLength(3);
  expect(lines.filter(row => row.endsWith('"Selesai","Rumah"'))).toHaveLength(1);
  await table(page).locator("tr").filter({ hasText: "Rumah" }).getByRole("button", { name: "Koreksi" }).click();
  await expect(dialog(page).locator(".note")).toContainText("Nabila · 18 Des 2026 · 19:00–22:00 · Rumah.");
  const { commands, hosts, records } = await (await request.get(`${api}state`)).json();
  expect(commands.map((c: { p_command: { shiftStart?: string } }) => c.p_command.shiftStart)).toEqual([undefined, "09:00", "19:00"]);
  expect(hosts[0]).toMatchObject({ version: 2, shifts: [{ shiftStart: "19:00", location: "Rumah" }, { shiftStart: "09:00", location: "Studio" }] });
  expect(records.slice(40)).toMatchObject([{ shiftStart: "09:00", shiftEnd: "12:00", location: "Studio" }, { shiftStart: "19:00", shiftEnd: "22:00", location: "Rumah" }]);
});

test("Dua tab: shift yang baru dicatat atau jadwal yang berubah tidak dialihkan ke shift lain", async ({ page, context, request }) => {
  await request.post(`${api}control`, { data: { twoShifts: true } });
  await login(page);
  const other = await context.newPage();
  await other.goto("/absensi");
  for (const tab of [page, other]) {
    await record(tab).click();
    await expect(choice(tab)).toHaveValue("19:00");
    await setStatus(tab, "Izin");
  }
  await submit(page).click();
  await expect(table(other)).toContainText("Izin");
  await expect(choice(other)).toHaveValue("19:00");
  await submit(other).click();
  await expect(errorToast(other)).toContainText("mungkin sudah tersimpan. Periksa daftar");
  await expect(submit(other)).toBeFocused();
  await other.keyboard.press("Escape");
  // The next host without a record is offered first.
  await record(other).click();
  await expect(dialog(other).getByLabel("Nama Host").locator("option:checked")).toHaveText("Aldo");
  await manage(page).click();
  await dialog(page).getByRole("button", { name: "Edit" }).nth(1).click();
  await shift(page, 1).getByLabel("Lokasi").selectOption("Rumah");
  await submit(page).click();
  await expect(page.locator(".content .panel").last()).toContainText("13:00–21:00 · Rumah");
  await setStatus(other, "Izin");
  await submit(other).click();
  await expect(toastMessage(other, "error").filter({ hasText: "sudah diubah" })).toBeVisible();
  const { records } = await (await request.get(`${api}state`)).json();
  expect(records).toHaveLength(44);
  await other.close();
});

test("Absensi berjalan, lima menit toleransi, duplikasi dan riwayat sebelum/sesudah", async ({ page, request }) => {
  await login(page);
  // The device date can be wrong. Today's date and durations follow the server.
  await page.clock.setFixedTime(new Date("2027-01-15T03:00:00Z"));
  await record(page).click();
  await expect(page.getByLabel("Tanggal shift")).toHaveValue("2026-12-19");
  await setStatus(page, "Sedang Bekerja");
  await page.getByLabel("Check-in (WIB)").fill("2026-12-19T12:01");
  await submit(page).click();
  await expect(errorToast(page)).toContainText("masa depan");
  const futureError = toastMessage(page, "error").filter({ hasText: "masa depan" });
  await futureError.getByRole("button", { name: "Tutup pemberitahuan" }).click();
  await expect(futureError).toHaveCount(0);
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(0);
  await page.getByLabel("Check-in (WIB)").fill("2026-12-19T09:06");
  await expect(page.getByLabel("Check-out (WIB)")).toBeDisabled();
  await submit(page).click();
  await expect(page.locator(".metric")).toHaveText(["5", "1", "1", "2.9 jam"]);
  await expect(table(page)).toContainText("Terlambat");
  await page.getByRole("button", { name: "Notifikasi" }).click();
  await expect(page.locator(".dropdown")).toContainText("1 catatan terlambat hari ini");
  await page.keyboard.press("Escape");
  await record(page).click();
  await dialog(page).getByLabel("Nama Host").selectOption({ label: "Nabila" });
  await setStatus(page, "Izin");
  await submit(page).click();
  await expect(errorToast(page)).toContainText("sudah dicatat. Gunakan Koreksi");
  await expect(dialog(page).getByRole("status")).toContainText("sudah dicatat");
  await expect(submit(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(record(page)).toBeFocused();
  await correct(page).click();
  await setStatus(page, "Selesai");
  await page.getByLabel("Check-in (WIB)").fill("2026-12-19T09:05");
  await page.getByLabel("Check-out (WIB)").fill("2026-12-19T12:01");
  await page.getByLabel("Alasan Koreksi").fill("Periksa waktu");
  await submit(page).click();
  await expect(errorToast(page)).toContainText("masa depan");
  expect((await (await request.get(`${api}state`)).json()).changes).toHaveLength(0);
  await page.getByLabel("Check-out (WIB)").fill("2026-12-19T11:05");
  await page.getByLabel("Alasan Koreksi").fill("    ");
  await submit(page).click();
  await expect(errorToast(page)).toContainText("Alasan koreksi wajib");
  await page.getByLabel("Alasan Koreksi").fill("Konfirmasi jam selesai");
  await submit(page).click();
  await expect(page.locator(".metric")).toHaveText(["5", "0", "0", "2.0 jam"]);
  await page.reload();
  await correct(page).click();
  const change = dialog(page).locator(".detail-row");
  await expect(change).toContainText("Konfirmasi jam selesai");
  await expect(change).toContainText(/Sedang Bekerja.*09\.06.*→ Selesai.*09\.05.*11\.05/);
  await expect(change).toContainText("Anda");
  const { changes, records } = await (await request.get(`${api}state`)).json();
  expect(changes).toHaveLength(1);
  expect(records).toHaveLength(41);
});

test("Jadwal dan Kelola Host membagi daftar panjang tanpa memotong pilihan dan KPI", async ({ page, request }) => {
  await request.post(`${api}control`, { data: { moreHosts: true } });
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const name = "W".repeat(100);
  await expect(page.locator(".metric").first()).toHaveText("11");
  const schedule = page.locator(".content .panel").last();
  await expect(schedule.locator("tbody tr")).toHaveCount(10);
  await schedule.getByRole("button", { name: "Berikutnya" }).click();
  await expect(schedule.locator("tbody tr")).toHaveCount(1);
  await expect(schedule.locator("tbody")).toContainText(name);
  await manage(page).click();
  await dialog(page).getByRole("button", { name: "Berikutnya" }).click();
  await dialog(page).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByLabel("Nama Host")).toHaveValue(name);
  await page.keyboard.press("Escape");
  await record(page).click();
  await dialog(page).getByLabel("Nama Host").selectOption({ label: name });
  await setStatus(page, "Izin");
  await submit(page).click();
  await expect(table(page)).toContainText(name);
  await correct(page).click();
  await expect(dialog(page).locator(".note")).toContainText(name);
  expect(await dialog(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Filter, periode, pagination, pengurutan dan CSV mencakup seluruh hasil", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Berikutnya" }).click();
  await expect(page.locator(".pager")).toContainText("11–20 dari 40");
  await page.getByRole("columnheader", { name: "Nama Host" }).click();
  await expect(table(page).locator("td").first()).toHaveText("Aldo");
  expect(await download(page)).toHaveLength(41);
  await page.getByLabel("Semua host").selectOption({ label: "Rafi" });
  await expect(page.locator(".pager")).toContainText("1–8 dari 8");
  await page.getByLabel("Semua status").selectOption("Selesai");
  const lines = await download(page);
  expect(lines).toHaveLength(9);
  expect(lines.slice(1).every(row => row.startsWith('"Rafi"') && row.includes('"19:00-03:00"'))).toBe(true);
  await page.locator("#periodSelect").selectOption("today");
  await expect(page.locator(".empty")).toBeVisible();
  await page.locator("#periodSelect").selectOption("custom");
  await page.locator("#customStart").fill("2026-11-23");
  await expect(page.locator(".pager")).toContainText("1–1 dari 1");
  await page.getByText("Reset", { exact: true }).click();
  await expect(page.locator(".pager")).toContainText("1–5 dari 5");
});

test("Retry koreksi setelah respons hilang mempertahankan UUID dan satu audit", async ({ page, request }) => {
  await login(page);
  await correct(page).click();
  await setStatus(page, "Tidak Hadir");
  await page.getByLabel("Alasan Koreksi").fill("Cek ulang");
  await request.post(`${api}control`, { data: { responseLost: true } });
  await submit(page).click();
  await expect(errorToast(page)).toContainText("belum dapat dikonfirmasi");
  await page.getByLabel("Alasan Koreksi").fill("Alasan lain");
  await submit(page).click();
  await expect(errorToast(page)).toContainText("mungkin sudah tersimpan. Periksa daftar");
  await page.getByLabel("Alasan Koreksi").fill("Cek ulang");
  await submit(page).click();
  await expect(dialog(page)).toHaveCount(0);
  const { commands, changes } = await (await request.get(`${api}state`)).json();
  expect(commands).toHaveLength(3);
  expect(commands[0]).toEqual(commands[2]);
  expect(changes).toHaveLength(1);
});

test("Dua tab: koreksi lama ditolak, alasan tetap ada dan tabel diperbarui", async ({ page, context }) => {
  await login(page);
  const other = await context.newPage();
  await other.goto("/absensi");
  await correct(other).click();
  await other.getByLabel("Alasan Koreksi").fill("Tab kedua");
  await correct(page).click();
  await setStatus(page, "Izin");
  await page.getByLabel("Alasan Koreksi").fill("Tab pertama");
  await submit(page).click();
  await expect(table(other)).toContainText("Izin");
  await submit(other).click();
  await expect(errorToast(other)).toContainText("sudah diubah");
  await expect(other.getByLabel("Alasan Koreksi")).toHaveValue("Tab kedua");
  await other.close();
});

test("Bisnis berubah setelah formulir dibuka: RPC tidak dikirim", async ({ page, request }) => {
  await login(page);
  await record(page).click();
  await setStatus(page, "Belum Hadir");
  await request.post(`${api}control`, { data: { changedOwner: true } });
  await submit(page).click();
  await expect(errorToast(page)).toContainText("Akun atau bisnis berubah");
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(0);
});

test("Data tidak lengkap, rusak, lintas bisnis, rangkap, berlebih atau audit hilang memblokir aksi", async ({ page, request }) => {
  await login(page);
  await manage(page).click();
  await page.getByLabel("Nama Host").fill("Tidak boleh disimpan");
  await request.post(`${api}control`, { data: { failing: true } });
  await submit(page).click();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Periksa koneksi internet dan coba lagi.");
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(0);
  for (const data of [{ stale: true }, { missingShift: true }, { malformed: true }, { duplicate: true }, { foreign: true }, { noAudit: true }, { oversized: true }]) {
    await request.post(`${api}control`, { data });
    await page.reload();
    await expect(alert).toBeVisible();
    await expect(manage(page)).toBeDisabled();
    await expect(page.locator(".metric")).toHaveCount(0);
  }
  await expect(alert).toContainText("10.000");
  await request.post(`${api}control`, { data: {} });
  await page.getByText("Coba lagi").click();
  await expect(page.locator(".metric").first()).toHaveText("5");
  expect((await page.request.get("/pratinjau-absensi")).status()).toBe(404);
});

test("Breakpoint 850, 760 dan 420: dialog, gulir tabel, tema serta akses keyboard", async ({ page }) => {
  await login(page);
  for (const width of [851, 850, 761, 760, 421, 420, 360]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await manage(page).click();
    expect(await dialog(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(dialog(page).getByLabel("Tutup dialog")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(submit(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(manage(page)).toBeFocused();
  }
  await expect(page.getByRole("button", { name: "Pengaturan data contoh" })).toHaveCount(0);
  await page.getByRole("button", { name: "Aktifkan tema terang" }).click();
  await expect(page.locator("body")).toHaveClass(/light/);
});
