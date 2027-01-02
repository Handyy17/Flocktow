import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { test } from "./browser";
import { confirmation, toastMessage } from "./feedback";
import { hostScreen, prepare, sizes, themes } from "./screens";

const api = "http://127.0.0.1:54321/test/";
const host = { email: "nabila@example.invalid", password: "contoh-host-01" };
const screen = { name: "Studio lantai 1", email: "layar@example.invalid", password: "contoh-layar-01" };
// The fixture accepts codes that start with "Studio", as the studio screen shows them.
const code = "Studio".repeat(8), rescan = `${"Studio".repeat(7)}Ulang1`, expired = "Basi".repeat(12);
// Saturday at 12.00 WIB: a studio shift and a later one at home, both open for check-in.
const shifts = [
  { shiftStart: "11:00", shiftEnd: "12:15", days: [6], location: "Studio" },
  { shiftStart: "12:20", shiftEnd: "15:00", days: [6], location: "Rumah" },
];
const punchRpc = "POST /rest/v1/rpc/flocktow_host_punch";
const control = async (request: APIRequestContext, data: object) => {
  expect((await request.post(`${api}control`, { data })).ok()).toBe(true);
};
const state = async (request: APIRequestContext) => (await request.get(`${api}state`)).json();
const dialog = (page: Page) => page.getByRole("dialog");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first();
const card = (page: Page, hours: string) => page.getByRole("group", { name: `Shift ${hours}` });
const studio = (page: Page) => card(page, "11:00 - 12:15");
const home = (page: Page) => card(page, "12:20 - 15:00");
const mainAlert = (page: Page) => page.getByRole("main").getByRole("alert");
const qr = (page: Page) => page.getByRole("img", { name: "Kode QR untuk check-in dan check-out" });
const table = (page: Page) => page.locator(".content .panel").first().locator("tbody");

test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });

async function login(page: Page, account: { email: string; password: string }, url = "/login") {
  await page.goto(url);
  await page.locator("#flocktowEmail").fill(account.email);
  await page.locator("#flocktowPassword").fill(account.password);
  await page.locator("#authSubmit").click();
}

async function owner(page: Page) {
  await login(page, { email: "sales@example.invalid", password: "fixture-only" }, "/login?next=absensi");
  await expect(page).toHaveURL(/\/absensi$/);
  await expect(button(page, "Kelola Host")).toBeEnabled();
}

async function screens(page: Page) {
  await button(page, "Kelola Host").click();
  await button(page, "Kelola Layar QR").click();
  await expect(dialog(page)).toHaveAccessibleName("Layar QR Studio");
  await expect(dialog(page)).not.toContainText("Memuat layar.");
}

for (const size of sizes) for (const theme of themes) {
  test(`Layar QR, absen Host dan Perlu Koreksi ${size.width}-${theme}`, async ({ page, request, browser, baseURL }) => {
    const snapshot = async (target: Page, name: string, fullPage = true) => {
      await expect(toastMessage(target)).toHaveCount(0, { timeout: 9_000 });
      await target.mouse.move(0, 0);
      await target.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // 6G.4 adds the Host menu and live sessions, and a second tab for the Owner.
      const file = [name === "layar-qr" ? "ui-6g3" : "ui-6g4", `${name}-${size.width}-${theme}.png`];
      if (name.startsWith("host-")) await hostScreen(target, file);
      else await expect(target).toHaveScreenshot(file, { fullPage });
    };
    await control(request, { accounts: [host], screen, shifts, forgotten: true });
    await page.setViewportSize(size);
    await prepare(page, theme);
    await owner(page);
    await page.getByLabel("Semua status").selectOption("Perlu Koreksi");
    await expect(table(page).locator("tr")).toHaveCount(1);
    await snapshot(page, "koreksi-absensi");
    await button(page, "Koreksi").click();
    await expect(dialog(page)).toContainText("Check-out belum tercatat, jadi jam ini belum dihitung.");
    await snapshot(page, "koreksi-form", false);
    await page.keyboard.press("Escape");
    await screens(page);
    await expect(dialog(page)).toContainText(screen.email);
    await snapshot(page, "layar-kelola", false);

    for (const [name, account, url] of [["layar-qr", screen, "/login"], ["host-absen", host, `/login?k=${code}`]] as const) {
      const device = await browser.newPage({ baseURL, viewport: size });
      await prepare(device, theme);
      await device.clock.install({ time: new Date("2026-12-19T12:00:00+07:00") });
      await login(device, account, url);
      await expect(name === "layar-qr" ? qr(device) : studio(device).getByRole("button", { name: "Check-in" })).toBeVisible();
      if (name === "layar-qr") {
        // Stop the clock, then run whole seconds so the picture always shows 00:25.
        await device.clock.pauseAt(new Date("2026-12-19T12:00:04+07:00"));
        const countdown = device.locator(".screen-countdown");
        await device.clock.runFor(Number((await countdown.innerText()).slice(3)) * 1000 - 25_000);
        await expect(countdown).toHaveText("00:25");
      }
      await snapshot(device, name);
      if (name === "host-absen") {
        await studio(device).getByRole("button", { name: "Check-in" }).click();
        await expect(studio(device)).toContainText("Sedang bekerja sejak");
        await expect(toastMessage(device)).toHaveCount(0, { timeout: 9_000 });
        // A paused clock keeps the running time at the moment of the server render.
        await device.clock.pauseAt(new Date("2026-12-19T12:30:00+07:00"));
        await device.reload();
        await expect(studio(device).getByRole("timer")).toHaveText("00:01:00");
        await snapshot(device, "host-bekerja");
      }
      await device.close();
    }
  });
}

test("Scan QR sebelum masuk, check-in, check-out dengan pindaian baru, lalu shift rumah", async ({ page, request, browser, baseURL }) => {
  await control(request, { accounts: [host], shifts });
  await page.goto(`/host?k=${code}`);
  await expect(page).toHaveURL(`/login?k=${code}`);
  await expect(page.locator("#authSubmit")).toHaveText("Masuk");
  await page.locator("#flocktowEmail").fill(host.email);
  await page.locator("#flocktowPassword").fill(host.password);
  await page.locator("#authSubmit").click();
  await expect(page).toHaveURL(`/host?k=${code}`);
  await expect(page.getByRole("status").filter({ hasText: "QR studio terbaca" })).toBeVisible();
  await expect(studio(page).locator(".host-state")).toHaveClass(/ready/);

  await studio(page).getByRole("button", { name: "Check-in" }).click();
  await expect(toastMessage(page, "success")).toContainText("Check-in tercatat.");
  // The scan is used up and leaves the address bar.
  await expect(page).toHaveURL("/host");
  await expect(studio(page)).toContainText("Sedang bekerja sejak 11.59");
  await expect(studio(page).locator(".host-state")).toHaveClass(/working/);
  await expect(studio(page)).toBeFocused();
  await expect(studio(page)).toContainText("Scan QR di layar studio dengan kamera ponsel untuk check-out.");
  await expect(studio(page).getByRole("button")).toHaveCount(0);
  await expect(home(page)).toContainText("Check-out shift sebelumnya terlebih dahulu.");

  await page.goto(`/host?k=${rescan}`);
  await studio(page).getByRole("button", { name: "Check-out" }).click();
  await expect(confirmation(page)).toContainText("Check-out sekarang?");
  await confirmation(page).getByRole("button", { name: "Check-out" }).click();
  await expect(studio(page)).toContainText("Selesai \u00b7 11.59 - 12.00");
  await expect(page).toHaveURL("/host");

  await expect(home(page)).toContainText("Check-in sudah dibuka");
  await home(page).getByRole("button", { name: "Check-in" }).click();
  await expect(home(page)).toContainText("Sedang bekerja sejak 11.59");
  await expect(home(page).getByRole("button", { name: "Check-out" })).toBeVisible();
  const { punchCalls } = await state(request);
  expect(punchCalls.map((c: { kind: string; code: string | null }) => [c.kind, c.code])).toEqual([
    ["checkIn", code], ["checkOut", rescan], ["checkIn", null],
  ]);

  // A Host's own check-out is not listed as a correction, and a later correction still is.
  const boss = await browser.newPage({ baseURL });
  await owner(boss);
  const row = table(boss).locator("tr").filter({ hasText: "Nabila" }).filter({ hasText: "11:00–12:15" });
  await row.getByRole("button", { name: "Koreksi" }).click();
  await expect(dialog(boss)).toContainText("Belum ada koreksi.");
  await dialog(boss).getByLabel("Alasan Koreksi").fill("Cocokkan jam");
  await dialog(boss).getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(dialog(boss)).toHaveCount(0);
  await row.getByRole("button", { name: "Koreksi" }).click();
  await expect(dialog(boss).locator(".detail-row")).toHaveCount(1);
  await expect(dialog(boss).locator(".detail-row")).toContainText("Cocokkan jam");
  await boss.close();
});

test("Kode kedaluwarsa ditolak; jawaban yang hilang diulang tanpa catatan ganda", async ({ page, request }) => {
  await control(request, { accounts: [host], shifts });
  await login(page, host, `/login?k=${expired}`);
  await studio(page).getByRole("button", { name: "Check-in" }).click();
  await expect(mainAlert(page)).toContainText("Kode QR sudah kedaluwarsa atau tidak berlaku.");
  await expect(page).toHaveURL("/host");
  await expect(studio(page)).toContainText("Scan QR di layar studio");
  // The studio shift waits for a scan; the home shift is ready without one.
  await expect(studio(page).locator(".host-state")).toHaveClass(/scan/);
  await expect(home(page).locator(".host-state")).toHaveClass(/ready/);
  await expect(home(page).getByRole("button", { name: "Check-in" })).toBeVisible();
  expect((await state(request)).records).toHaveLength(40);

  // The connection drops before the database writes: the same request is sent again.
  await page.goto(`/host?k=${code}`);
  await control(request, { before: [punchRpc] });
  await studio(page).getByRole("button", { name: "Check-in" }).click();
  await expect(mainAlert(page)).toContainText("Absen belum dapat dikonfirmasi.");
  await studio(page).getByRole("button", { name: "Check-in" }).click();
  await expect(studio(page)).toContainText("Sedang bekerja");
  await expect(mainAlert(page)).toHaveCount(0);

  // The database writes, but its answer is lost: the page still shows what was saved.
  await page.goto(`/host?k=${code}`);
  await control(request, { after: [punchRpc] });
  await studio(page).getByRole("button", { name: "Check-out" }).click();
  await confirmation(page).getByRole("button", { name: "Check-out" }).click();
  await expect(confirmation(page)).toContainText("Absen belum dapat dikonfirmasi.");
  await confirmation(page).getByRole("button", { name: "Check-out" }).click();
  await expect(confirmation(page)).toHaveCount(0);
  await expect(studio(page)).toContainText("Selesai");
  const { punchCalls, records, changes } = await state(request);
  expect(punchCalls).toHaveLength(5);
  expect(punchCalls[1]).toEqual(punchCalls[2]);
  expect(punchCalls[3]).toEqual(punchCalls[4]);
  expect(records).toHaveLength(41);
  expect(changes.map((c: { action: string }) => c.action)).toEqual(["checkOut", "checkIn"]);
});

test("Lupa check-out: Host diberi tahu, Owner melihat Perlu Koreksi dan melengkapinya", async ({ page, request, browser, baseURL }) => {
  await control(request, { accounts: [host], shifts, forgotten: true });
  const worker = await browser.newPage({ baseURL });
  await login(worker, host);
  await expect(worker.getByText("Check-out 18 Des 2026 (09:00 - 17:00) belum tercatat.")).toBeVisible();
  await expect(studio(worker)).toContainText("Check-in sudah dibuka");
  await worker.close();

  await owner(page);
  const working = page.locator(".kpi").nth(1);
  await expect(working.locator(".metric")).toHaveText("0");
  await expect(working).toContainText("1 catatan perlu dikoreksi");
  await page.getByLabel("Semua status").selectOption("Sedang Bekerja");
  await expect(page.locator(".empty")).toBeVisible();
  await page.getByLabel("Semua status").selectOption("Perlu Koreksi");
  await expect(page.getByText("Menampilkan semua tanggal")).toBeVisible();
  await expect(table(page).locator("tr")).toHaveCount(1);
  await expect(table(page).locator("td").filter({ hasText: /^—$/ })).toHaveCount(2);
  const pending = page.waitForEvent("download");
  await page.getByText("Ekspor Rekap").click();
  const chunks = [];
  for await (const chunk of await (await pending).createReadStream()) chunks.push(chunk);
  expect(Buffer.concat(chunks).toString()).toContain('"0.00","Tidak","Perlu Koreksi","Studio"');

  await button(page, "Koreksi").click();
  await expect(dialog(page).getByLabel("Status")).toHaveValue("Selesai");
  await expect(dialog(page).locator(".note")).toContainText("Check-out belum tercatat, jadi jam ini belum dihitung.");
  await dialog(page).getByLabel("Check-out (WIB)").fill("2026-12-18T17:00");
  await dialog(page).getByLabel("Alasan Koreksi").fill("Jam pulang dari grup kerja");
  await dialog(page).getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(working).toContainText("Sudah check-in, belum check-out");
  await page.getByLabel("Semua status").selectOption("Selesai");
  await expect(table(page).locator("tr").first()).toContainText("8.00 jam");
});

test("Layar QR: dibuat Owner, hanya menampilkan QR, dan tertutup saat dicabut", async ({ page, request, context, browser, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await owner(page);
  await screens(page);
  await expect(dialog(page)).toContainText("Belum ada layar QR.");
  await page.getByLabel("Nama Layar *").fill(screen.name);
  await page.getByLabel("Email Layar *").fill(screen.email.toUpperCase());
  await button(page, "Buat Layar").click();
  await expect(dialog(page)).toHaveAccessibleName("Data Masuk Layar");
  await expect(dialog(page)).toContainText(screen.email);
  const password = await dialog(page).locator("code").innerText();
  expect(password).toMatch(/^[A-Z][a-z]{3}(-[2-9][a-z]{3}){2}$/);
  await page.keyboard.press("Escape");
  await expect(toastMessage(page, "warning")).toContainText("hanya tampil sekali");
  await button(page, "Salin Data Masuk").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(password);
  await button(page, "Selesai").click();
  await expect(dialog(page)).toContainText("belum pernah masuk");
  await expect(dialog(page)).not.toContainText(password);
  await page.getByLabel("Nama Layar *").fill(screen.name.toUpperCase());
  await page.getByLabel("Email Layar *").fill("dua@example.invalid");
  await button(page, "Buat Layar").click();
  await expect(toastMessage(page, "error").first()).toContainText("Nama layar ini sudah dipakai.");
  await expect(button(page, "Buat Layar")).toBeFocused();

  const device = await browser.newPage({ baseURL });
  await login(device, { email: screen.email, password });
  await expect(device).toHaveURL(/\/layar$/);
  await expect(qr(device)).toBeVisible();
  await expect(device.getByRole("heading", { level: 1 })).toHaveText("Sintetis");
  for (const path of ["/dashboard", "/host", "/absensi", "/keuangan", "/login", "/"]) {
    await device.goto(path);
    await expect(device).toHaveURL(/\/layar$/);
    await expect(device.locator("body")).not.toContainText(/Nabila|Laba Bersih|Kelola Host/);
  }

  await button(page, `Cabut ${screen.name}`).click();
  await confirmation(page).getByRole("button", { name: "Cabut Layar" }).click();
  await expect(toastMessage(page, "success").filter({ hasText: "Layar QR sudah dicabut." })).toBeVisible();
  await expect(dialog(page)).toContainText("Belum ada layar QR.");
  await device.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(mainAlert(device)).toContainText("Layar ini sudah tidak aktif.");
  await expect(qr(device)).toHaveCount(0);
  await device.close();
  // The login of the duplicate name was removed again; the revoked one is soft-deleted.
  expect(await state(request)).toMatchObject({ calls: ["POST", "POST", "GET", "DELETE", "GET", "DELETE soft"], activeAccounts: 0, authAccounts: 0 });
});

test("Layar QR menyembunyikan kode lama saat koneksi putus dan pulih sendiri", async ({ request, browser, baseURL }) => {
  await control(request, { screen });
  const device = await browser.newPage({ baseURL });
  await device.clock.install({ time: new Date("2026-12-19T12:00:00+07:00") });
  await login(device, screen);
  await expect(qr(device)).toBeVisible();
  await device.route("**/layar/kode", route => route.abort());
  await device.clock.fastForward("01:01");
  await expect(device.getByRole("status")).toContainText("Kode lama disembunyikan.");
  await expect(qr(device)).toHaveCount(0);
  await device.unroute("**/layar/kode");
  await device.clock.fastForward("00:06");
  await expect(qr(device)).toBeVisible();
  await device.close();
});

test("Host tidak bisa membuka layar, dan akun tanpa layar tidak mendapat kode", async ({ page, request }) => {
  await control(request, { accounts: [host], shifts });
  await login(page, host);
  await expect(studio(page)).toBeVisible();
  await page.goto("/layar");
  await expect(page).toHaveURL(/\/host$/);
  const response = await page.request.get("/layar/kode");
  expect(response.status()).toBe(401);
  expect(await response.json()).toMatchObject({ kind: "closed" });
});
