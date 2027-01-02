import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { test } from "./browser";
import { confirmation, toastMessage } from "./feedback";
import { hostScreen, prepare, sizes, themes } from "./screens";

const api = "http://127.0.0.1:54321/test/";
const host = { email: "nabila@example.invalid", password: "contoh-host-01" };
const liveRpc = "POST /rest/v1/rpc/flocktow_host_live";
// Saturday at 12.00 WIB, from home: every step needs the button only.
const shifts = [{ shiftStart: "11:45", shiftEnd: "15:00", days: [6], location: "Rumah" }];
const control = async (request: APIRequestContext, data: object) => {
  expect((await request.post(`${api}control`, { data })).ok()).toBe(true);
};
const state = async (request: APIRequestContext) => (await request.get(`${api}state`)).json();
const dialog = (page: Page) => page.getByRole("dialog");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first();
const panel = (page: Page, name: string) => page.locator(".panel").filter({ has: page.getByRole("heading", { name, exact: true }) });
const live = (page: Page) => page.getByRole("region", { name: "Sesi Live" });
const shift = (page: Page) => page.getByRole("group", { name: "Shift 11:45 - 15:00" });
const menu = (page: Page, name: string) => page.getByRole("navigation", { name: "Menu Host" }).getByRole("link", { name });
const rows = (page: Page, name: string) => panel(page, name).locator("tbody tr");

test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });

async function login(page: Page, account = host, url = "/login") {
  await page.goto(url);
  await page.locator("#flocktowEmail").fill(account.email);
  await page.locator("#flocktowPassword").fill(account.password);
  await page.locator("#authSubmit").click();
}

async function monitor(page: Page) {
  await login(page, { email: "sales@example.invalid", password: "fixture-only" }, "/login?next=absensi");
  await expect(page).toHaveURL(/\/absensi$/);
  // The first click can come before the page listens to it.
  await expect(async () => {
    await button(page, "Pantauan Live").click();
    await expect(page).toHaveURL(/\/absensi\?tab=live$/, { timeout: 1_000 });
  }).toPass();
}

async function checkIn(page: Page) {
  await shift(page).getByRole("button", { name: "Check-in" }).click();
  await expect(shift(page)).toContainText("Sedang bekerja sejak 11.59");
}

async function end(page: Page) {
  await live(page).getByRole("button", { name: "Akhiri Live" }).click();
  await confirmation(page).getByRole("button", { name: "Akhiri Live" }).click();
}

for (const size of sizes) for (const theme of themes) {
  test(`Sesi live, riwayat Host dan Pantauan Live ${size.width}-${theme}`, async ({ page, request, browser, baseURL }) => {
    const snapshot = async (target: Page, name: string, fullPage = true) => {
      await target.mouse.move(0, 0);
      await target.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const file = ["ui-6g4", `${name}-${size.width}-${theme}.png`];
      if (name.startsWith("host-")) await hostScreen(target, file);
      else await expect(target).toHaveScreenshot(file, { fullPage });
    };
    // A paused clock keeps every timer at the moment of the server render.
    const pause = async (target: Page) => {
      await target.clock.pauseAt(new Date("2026-12-19T12:30:00+07:00"));
      await target.reload();
    };
    await control(request, { accounts: [host], live: true });
    await page.setViewportSize(size);
    await prepare(page, theme);
    await page.clock.install({ time: new Date("2026-12-19T12:00:00+07:00") });
    await monitor(page);
    await pause(page);
    await expect(rows(page, "Sedang Bekerja").first()).toContainText("01:45:00");
    await expect(page.locator(".metric")).toHaveText(["2", "1", "7", "9.8 jam"]);
    await snapshot(page, "pantauan");
    await rows(page, "Riwayat Sesi Live").filter({ hasText: "Sedang Live" }).getByRole("button", { name: "Detail" }).click();
    await expect(dialog(page)).toContainText("Belum ada koreksi.");
    await snapshot(page, "pantauan-detail", false);
    await button(page, "Koreksi Sesi").click();
    await expect(dialog(page)).toHaveAccessibleName("Koreksi Sesi Live");
    expect(await dialog(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await snapshot(page, "pantauan-koreksi", false);

    const phone = await browser.newPage({ baseURL, viewport: size });
    await prepare(phone, theme);
    await phone.clock.install({ time: new Date("2026-12-19T12:00:00+07:00") });
    await login(phone);
    await expect(live(phone)).toBeVisible();
    await pause(phone);
    await expect(live(phone).getByRole("timer")).toHaveText("01:45:00");
    await snapshot(phone, "host-live");
    await phone.goto("/host/riwayat");
    await phone.locator("summary").last().click();
    await expect(phone.locator("details[open]")).toContainText("Sinyal putus dua kali");
    await snapshot(phone, "host-riwayat");
    await phone.close();
  });
}

test("Host: mulai, muat ulang, akhiri dengan catatan, sesi kedua, lalu check-out dan riwayat", async ({ page, request }) => {
  await control(request, { accounts: [host], shifts });
  await login(page);
  await expect(live(page)).toContainText("Sesi live dapat dimulai setelah check-in.");
  await expect(live(page).getByRole("button")).toHaveCount(0);
  await checkIn(page);
  await expect(shift(page).getByRole("timer")).toHaveText(/^00:01:0\d$/);
  await expect(live(page).getByLabel("Platform")).toHaveValue("TikTok");
  await live(page).getByLabel("Platform").selectOption("Shopee");
  await live(page).getByLabel("Catatan (opsional)").fill("Kemeja linen");
  await live(page).getByRole("button", { name: "Mulai Live" }).click();
  await expect(live(page)).toContainText("Live di Shopee");
  await expect(live(page)).toBeFocused();
  await expect(live(page).getByRole("timer")).toHaveText(/^00:01:0[2-9]$/);
  // A session belongs to the database, not to this tab.
  await page.reload();
  await expect(live(page)).toContainText("Live di Shopee");
  await expect(live(page).getByLabel("Catatan (opsional)")).toHaveValue("Kemeja linen");
  await expect(shift(page)).toContainText("Akhiri sesi live dahulu sebelum check-out.");
  await expect(shift(page).getByRole("button")).toHaveCount(0);

  await live(page).getByLabel("Catatan (opsional)").fill("Kemeja linen, 12 order");
  await live(page).getByRole("button", { name: "Akhiri Live" }).click();
  await expect(confirmation(page)).toContainText("Akhiri sesi live?");
  await page.keyboard.press("Escape");
  await expect(live(page).getByLabel("Catatan (opsional)")).toHaveValue("Kemeja linen, 12 order");
  await end(page);
  await expect(live(page).locator("li")).toHaveText(["Shopee11.59 - 12.001 menitKemeja linen, 12 order"]);
  // The next session starts empty, with the Host's own platform again.
  await expect(live(page).getByLabel("Platform")).toHaveValue("TikTok");
  await expect(live(page).getByLabel("Catatan (opsional)")).toHaveValue("");
  await live(page).getByRole("button", { name: "Mulai Live" }).click();
  await expect(live(page)).toContainText("Live di TikTok");
  await end(page);
  await expect(live(page).locator("li")).toHaveCount(2);

  await shift(page).getByRole("button", { name: "Check-out" }).click();
  await confirmation(page).getByRole("button", { name: "Check-out" }).click();
  await expect(shift(page)).toContainText("Selesai \u00b7 11.59 - 12.00");
  await expect(live(page)).toContainText("Sesi live dapat dimulai setelah check-in.");
  const { liveCommands, lives } = await state(request);
  expect(liveCommands.map((c: { kind: string; note: string | null }) => [c.kind, c.note])).toEqual([
    ["startLive", "Kemeja linen"], ["endLive", "Kemeja linen, 12 order"], ["startLive", null], ["endLive", null],
  ]);
  expect(new Set(lives.map((s: { attendanceId: string }) => s.attendanceId)).size).toBe(1);

  await menu(page, "Riwayat").click();
  await expect(page).toHaveURL(/\/host\/riwayat$/);
  await expect(menu(page, "Riwayat")).toHaveAttribute("aria-current", "page");
  await expect(page.locator("dd")).toHaveText(["1 hari", "1 menit", "2 sesi", "2 menit", "1 kali"]);
  await page.locator("summary").click();
  await expect(page.locator("details li")).toHaveCount(2);
  await menu(page, "Jadwal").click();
  await expect(page.getByRole("heading", { name: "Jadwal Mingguan" })).toBeVisible();
  await menu(page, "Beranda").click();
  await expect(shift(page)).toBeVisible();
});

test("Dua HP serentak menghasilkan satu sesi, dan sesi yang sudah diakhiri tidak diakhiri lagi", async ({ page, request, browser, baseURL }) => {
  await control(request, { accounts: [host], shifts });
  await login(page);
  await checkIn(page);
  const second = await browser.newPage({ baseURL });
  await login(second);
  await expect(live(second).getByRole("button", { name: "Mulai Live" })).toBeVisible();
  await Promise.all([page, second].map(phone => live(phone).getByRole("button", { name: "Mulai Live" }).click()));
  for (const phone of [page, second]) await expect(live(phone)).toContainText("Live di TikTok");
  await expect.poll(async () => await live(page).getByRole("alert").count() + await live(second).getByRole("alert").count()).toBe(1);
  expect((await state(request)).lives).toHaveLength(1);

  await end(page);
  await expect(live(page).locator("li")).toHaveCount(1);
  await end(second);
  await expect(confirmation(second)).toContainText("sudah berubah");
  await second.keyboard.press("Escape");
  await expect(live(second).locator("li")).toHaveCount(1);
  await expect(second.locator("h1")).toBeFocused();
  expect((await state(request)).lives).toMatchObject([{ version: 2 }]);
  await second.close();
});

test("Jawaban yang hilang diulang dengan permintaan yang sama, tanpa sesi ganda", async ({ page, request }) => {
  await control(request, { accounts: [host], shifts });
  await login(page);
  await checkIn(page);
  await control(request, { before: [liveRpc] });
  await live(page).getByRole("button", { name: "Mulai Live" }).click();
  await expect(live(page).getByRole("alert")).toContainText("Sesi live belum dapat dikonfirmasi.");
  await live(page).getByRole("button", { name: "Mulai Live" }).click();
  await expect(live(page)).toContainText("Live di TikTok");
  await expect(live(page).getByRole("alert")).toHaveCount(0);
  await control(request, { after: [liveRpc] });
  await end(page);
  await expect(confirmation(page)).toContainText("belum dapat dikonfirmasi");
  await confirmation(page).getByRole("button", { name: "Akhiri Live" }).click();
  await expect(confirmation(page)).toHaveCount(0);
  const { liveCommands, lives } = await state(request);
  expect(liveCommands).toHaveLength(4);
  expect(liveCommands[0]).toEqual(liveCommands[1]);
  expect(liveCommands[2]).toEqual(liveCommands[3]);
  expect(lives).toMatchObject([{ version: 2, endedAt: expect.any(String) }]);
});

test("Riwayat Host: periode, tanggal pilihan, keterlambatan dan data sendiri", async ({ page, request }) => {
  await control(request, { accounts: [host], live: true });
  await login(page);
  await expect(live(page)).toContainText("Live di TikTok");
  await page.goto("/host/riwayat");
  const period = page.getByLabel("Periode");
  await expect(period).toHaveValue("bulan");
  await expect(page.locator("summary")).toHaveCount(2);
  await expect(page.locator("dd").first()).toHaveText("2 hari");
  await expect(page.locator("dd").last()).toHaveText("1 kali");
  await page.locator("summary").last().click();
  const details = page.locator("details[open]");
  await expect(details).toContainText("Terlambat");
  await expect(details.locator(".detail-row").filter({ hasText: "Durasi live" })).toContainText("3 jam 30 menit");
  await period.selectOption("Bulan lalu");
  await expect(page).toHaveURL(/periode=lalu$/);
  await expect(page.locator("summary")).toHaveCount(8);
  await expect(page.locator("dd").nth(2)).toHaveText("0 sesi");
  await period.selectOption("Pilih tanggal");
  await page.getByLabel("Dari").fill("2026-12-17");
  await page.getByLabel("Sampai").fill("2026-12-16");
  await button(page, "Tampilkan").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("tidak boleh sesudah");
  await page.getByLabel("Sampai").fill("2026-12-17");
  await button(page, "Tampilkan").click();
  await expect(page.locator("summary")).toHaveCount(1);
  await expect(period).toHaveValue("tanggal");
  await page.reload();
  await expect(page.getByLabel("Dari")).toHaveValue("2026-12-17");
  await expect(page.locator("summary")).toHaveCount(1);
  // The menu always opens the current month again.
  await menu(page, "Riwayat").click();
  await expect(period).toHaveValue("bulan");
  await expect(page.locator("summary")).toHaveCount(2);
  for (const path of ["?periode=tanggal&dari=kemarin", "?periode=lain&periode=lalu"]) {
    await page.goto(`/host/riwayat${path}`);
    await expect(period).toHaveValue("bulan");
  }
  await expect(page.locator("body")).not.toContainText(/Aldo|Maya|Cindy/);
});

test("Lupa mengakhiri: Host diberi tahu, Owner melengkapi sesi lalu absensi", async ({ page, request }) => {
  await control(request, { live: true });
  await monitor(page);
  const history = rows(page, "Riwayat Sesi Live");
  await expect(page.locator(".kpi").nth(0)).toContainText("1 catatan perlu dikoreksi");
  await expect(page.locator(".kpi").nth(1)).toContainText("1 sesi perlu dikoreksi");
  await expect(rows(page, "Sedang Bekerja")).toHaveCount(2);

  // The attendance cannot be completed while its session has no end.
  await button(page, "Dashboard Admin").click();
  await expect(panel(page, "Riwayat Absensi")).toBeVisible();
  const records = panel(page, "Riwayat Absensi").locator("tbody tr");
  await page.getByLabel("Semua status").selectOption("Perlu Koreksi");
  await records.getByRole("button", { name: "Koreksi" }).click();
  await expect(dialog(page)).toContainText("Ada sesi live yang belum diakhiri. Lengkapi dahulu di Pantauan Live.");
  await dialog(page).getByLabel("Check-out (WIB)").fill("2026-12-19T00:00");
  await dialog(page).getByLabel("Alasan Koreksi").fill("Jam pulang dari grup kerja");
  await button(page, "Simpan").click();
  await expect(toastMessage(page, "error").first()).toContainText("Ada sesi live yang belum diakhiri.");
  await page.keyboard.press("Escape");

  await button(page, "Pantauan Live").click();
  await expect(panel(page, "Riwayat Sesi Live")).toBeVisible();
  await page.getByLabel("Semua status").selectOption("Perlu Koreksi");
  await expect(history).toHaveCount(1);
  await history.getByRole("button", { name: "Detail" }).click();
  await expect(dialog(page)).toContainText("Belum dihitung");
  await button(page, "Koreksi Sesi").click();
  await expect(dialog(page)).toContainText("Lengkapi jam selesai yang sebenarnya, lalu koreksi check-out di Dashboard Admin.");
  await dialog(page).getByLabel("Selesai (WIB) *").fill("2026-12-18T19:30");
  await dialog(page).getByLabel("Alasan Koreksi").fill("Lupa mengakhiri");
  await button(page, "Simpan").click();
  await expect(toastMessage(page, "error").filter({ hasText: "Jam selesai harus sesudah jam mulai." })).toBeVisible();
  await dialog(page).getByLabel("Selesai (WIB) *").fill("2026-12-18T22:15");
  await button(page, "Simpan").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(panel(page, "Riwayat Sesi Live").locator(".empty")).toBeVisible();

  await button(page, "Dashboard Admin").click();
  await records.getByRole("button", { name: "Koreksi" }).click();
  await expect(dialog(page)).toContainText("Jam kerja harus mencakup sesi live pukul 20.00–22.15.");
  await dialog(page).getByLabel("Check-out (WIB)").fill("2026-12-18T22:00");
  await dialog(page).getByLabel("Alasan Koreksi").fill("Jam pulang dari grup kerja");
  await button(page, "Simpan").click();
  await expect(toastMessage(page, "error").filter({ hasText: "harus mencakup semua sesi live" })).toBeVisible();
  await dialog(page).getByLabel("Check-out (WIB)").fill("2026-12-19T00:00");
  await button(page, "Simpan").click();
  await expect(dialog(page)).toHaveCount(0);
  await button(page, "Pantauan Live").click();
  await expect(page.locator(".kpi").nth(0)).toContainText("Sudah check-in, belum check-out");
  await expect(page.locator(".kpi").nth(1)).toContainText("Sesi yang berjalan saat ini");
});

test("Koreksi sesi: bentrok dan di luar jam kerja ditolak, riwayat dan data lama terjaga", async ({ page, request, context }) => {
  await control(request, { live: true });
  await monitor(page);
  const open = async (target: Page) => {
    await rows(target, "Riwayat Sesi Live").filter({ hasText: "13.30" }).getByRole("button", { name: "Detail" }).click();
    await expect(dialog(target)).toContainText("Sinyal putus dua kali");
    await expect(dialog(target)).toContainText("Belum ada koreksi.");
    await button(target, "Koreksi Sesi").click();
    await dialog(target).getByLabel("Alasan Koreksi").fill("Cocokkan rekaman");
  };
  const other = await context.newPage();
  await other.goto("/absensi?tab=live");
  await open(other);
  await open(page);
  for (const [start, problem] of [["2026-12-17T11:30", "bertumpang tindih"], ["2026-12-17T09:00", "di dalam jam kerja"]]) {
    await dialog(page).getByLabel("Mulai (WIB) *").fill(start);
    await button(page, "Simpan").click();
    await expect(toastMessage(page, "error").filter({ hasText: problem })).toBeVisible();
  }
  await dialog(page).getByLabel("Mulai (WIB) *").fill("2026-12-17T13:00");
  await dialog(page).getByLabel("Platform *").selectOption("TikTok");
  await button(page, "Simpan").click();
  await expect(dialog(page)).toHaveCount(0);
  await rows(page, "Riwayat Sesi Live").filter({ hasText: "13.00" }).getByRole("button", { name: "Detail" }).click();
  const change = dialog(page).locator(".detail-row").last();
  await expect(change).toContainText("Cocokkan rekaman");
  await expect(change).toContainText(/Shopee.*13\.30 – 15\.00.* → TikTok.*13\.00 – 15\.00/);
  await expect(change).toContainText("Anda");
  await page.keyboard.press("Escape");
  // The form in the other tab still holds the old version.
  await button(other, "Simpan").click();
  await expect(toastMessage(other, "error").first()).toContainText("sudah berubah");
  await expect(dialog(other).getByLabel("Alasan Koreksi")).toHaveValue("Cocokkan rekaman");
  const { liveChanges } = await state(request);
  expect(liveChanges.filter((c: { action: string }) => c.action === "correctLive")).toHaveLength(1);
  await other.close();
});

test("Pantauan diperbarui sendiri hanya bila ada perubahan, berhenti di tab lain dan pulih", async ({ page, request }) => {
  await control(request, { live: true });
  await page.clock.install({ time: new Date("2026-12-19T12:00:00+07:00") });
  await monitor(page);
  const working = rows(page, "Sedang Bekerja");
  await expect(working.first()).toContainText("Sedang Live");
  const reads = async () => (await state(request)).reads.filter((r: { table: string }) => r.table === "hosts").length;
  const polled = () => page.waitForResponse("**/absensi/pantauan");
  const before = await reads();
  for (let i = 0; i < 3; i++) {
    const answer = polled();
    await page.clock.runFor(15_000);
    const response = await answer;
    expect(response.status()).toBe(200);
    expect(Object.keys(await response.json())).toEqual(["stamp"]);
  }
  expect(await reads()).toBe(before);

  await control(request, { endLive: true });
  const answer = polled();
  await page.clock.runFor(15_000);
  await answer;
  await expect(page.locator(".metric").nth(1)).toHaveText("0");
  await expect(working.first()).toContainText("Belum Live");
  expect(await reads()).toBeGreaterThan(before);

  await page.route("**/absensi/pantauan", route => route.fulfill({ json: {} }));
  await page.clock.runFor(15_000);
  await expect(page.getByRole("status").filter({ hasText: "Pembaruan terputus. Mencoba lagi." })).toBeVisible();
  await page.unroute("**/absensi/pantauan");
  await page.clock.runFor(15_000);
  await expect(page.getByText("Diperbarui otomatis setiap 15 detik")).toBeVisible();

  let requests = 0;
  page.on("request", r => { if (r.url().endsWith("/absensi/pantauan")) requests++; });
  await button(page, "Dashboard Admin").click();
  await page.clock.runFor(31_000);
  expect(requests).toBe(0);
});

test("Filter, periode, CSV dan stempel hanya untuk Owner", async ({ page, request, browser, baseURL }) => {
  await control(request, { accounts: [host], live: true });
  await monitor(page);
  const history = rows(page, "Riwayat Sesi Live");
  await expect(history).toHaveCount(7);
  await page.getByLabel("Semua host").selectOption({ label: "Nabila" });
  await expect(history).toHaveCount(4);
  await page.getByLabel("Semua platform").selectOption("Shopee");
  await expect(history).toHaveCount(2);
  await expect(page.locator(".metric").nth(2)).toHaveText("2");
  const pending = page.waitForEvent("download");
  await button(page, "Ekspor Sesi").click();
  const file = await pending, chunks = [];
  expect(file.suggestedFilename()).toBe("flocktow_sesi_live.csv");
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  const lines = Buffer.concat(chunks).toString().split("\r\n");
  expect(lines[0]).toContain('"Host","Tanggal","Shift","Lokasi","Platform","Mulai","Selesai","Durasi Menit","Status","Catatan"');
  expect(lines.slice(1)).toEqual([
    '"Nabila","2026-12-19","09:00-17:00","Studio","Shopee","2026-12-19T02:05:00.000Z","2026-12-19T02:50:00.000Z","45","Selesai",""',
    '"Nabila","2026-12-17","09:00-17:00","Studio","Shopee","2026-12-17T06:30:00.000Z","2026-12-17T08:00:00.000Z","90","Selesai","Sinyal putus dua kali"',
  ]);
  await button(page, "Reset").click();
  await page.locator("#periodSelect").selectOption("today");
  await expect(history).toHaveCount(2);
  await page.reload();
  await expect(button(page, "Pantauan Live")).toHaveAttribute("aria-current", "page");

  const phone = await browser.newPage({ baseURL });
  expect((await phone.request.get("/absensi/pantauan")).status()).toBe(401);
  await login(phone);
  await expect(live(phone)).toBeVisible();
  expect((await phone.request.get("/absensi/pantauan")).status()).toBe(401);
  await phone.close();
});

test("Tanpa data sesi live, absen Host dan Dashboard Admin tetap bekerja", async ({ page, request, browser, baseURL }) => {
  await control(request, { accounts: [host], shifts, liveMissing: true });
  await login(page);
  await checkIn(page);
  await expect(live(page).getByRole("alert")).toContainText("Sesi live tidak dapat dimuat.");
  await expect(shift(page).getByRole("button", { name: "Check-out" })).toBeVisible();
  await menu(page, "Riwayat").click();
  await expect(page.locator("dd")).toHaveText(["1 hari", "1 menit", "\u2014", "\u2014", "1 kali"]);
  const boss = await browser.newPage({ baseURL });
  await monitor(boss);
  await expect(boss.getByRole("main").getByRole("alert")).toContainText("Data sesi live tidak dapat dimuat.");
  await control(request, {});
  await button(boss, "Coba lagi").click();
  await expect(panel(boss, "Riwayat Sesi Live")).toBeVisible();
  await control(request, { liveMissing: true });
  await boss.goto("/absensi");
  await expect(panel(boss, "Riwayat Absensi")).toBeVisible();
  await expect(boss.getByRole("button", { name: "Catat Absensi" })).toBeEnabled();
  await boss.close();
});
