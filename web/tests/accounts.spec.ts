import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { test } from "./browser";
import { confirmation, toastMessage } from "./feedback";
import { hostScreen, prepare, sizes, themes } from "./screens";

const api = "http://127.0.0.1:54321/test/";
const email = "nabila@example.invalid";
const fixture = { email, password: "contoh-host-01" };
const control = async (request: APIRequestContext, data: object) => {
  expect((await request.post(`${api}control`, { data })).ok()).toBe(true);
};
const state = async (request: APIRequestContext) => (await request.get(`${api}state`)).json();
const saveRpc = "POST /rest/v1/rpc/flocktow_save_host_account";
const addAuth = "POST /auth/v1/admin/users";
const updateAuth = "PUT /auth/v1/admin/users/:id";
const dialog = (page: Page) => page.getByRole("dialog");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first();
const shifts = (page: Page) => page.getByRole("heading", { name: "Shift Hari Ini" });
const hostAlert = (page: Page) => page.getByRole("main").getByRole("alert");
const resetLabel = "Atur Ulang Kata Sandi";
const revokeLabel = "Cabut Akses";

test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });

async function login(page: Page, user: string, password: string, url = "/login?next=absensi") {
  await page.goto(url);
  await page.locator("#flocktowEmail").fill(user);
  await page.locator("#flocktowPassword").fill(password);
  await page.locator("#authSubmit").click();
}

async function owner(page: Page, user = "sales@example.invalid") {
  await login(page, user, "fixture-only");
  await expect(page).toHaveURL(/\/absensi$/);
  await expect(button(page, "Kelola Host")).toBeEnabled();
}

async function openAccount(page: Page) {
  if (!await dialog(page).count()) await button(page, "Kelola Host").click();
  await dialog(page).getByRole("row").filter({ hasText: "Nabila" }).getByRole("button", { name: "Akun" }).click();
  await expect(dialog(page)).toHaveAccessibleName("Akun Host");
  await expect(dialog(page)).not.toContainText("Memuat akun.");
}

async function create(page: Page, address = email) {
  await page.getByLabel("Email Host").fill(address);
  await button(page, "Buat Akun").click();
}

async function confirm(page: Page, action: string) {
  await button(page, action).click();
  await confirmation(page).getByRole("button", { name: action === resetLabel ? "Atur Ulang" : action, exact: true }).click();
}

async function handover(page: Page) {
  await expect(dialog(page)).toHaveAccessibleName("Data Masuk Host");
  await expect(dialog(page)).toContainText(email);
  const value = await dialog(page).locator("code").innerText();
  expect(value).toMatch(/^[A-Z][a-z]{3}(-[2-9][a-z]{3}){2}$/);
  return value;
}

async function fillPassword(page: Page, password: string, repeat = password) {
  await page.locator("#newPassword").fill(password);
  await page.locator("#repeatPassword").fill(repeat);
  await button(page, "Simpan Kata Sandi").click();
}

for (const size of sizes) for (const theme of themes) {
  test(`Akun dan jadwal Host ${size.width}-${theme}`, async ({ page, request, browser, baseURL }) => {
    const snapshot = async (target: Page, name: string) => {
      await target.mouse.move(0, 0);
      await target.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // 6G.4 gives the schedule its own page and adds a tab around the dialogs.
      const file = [name === "host-sandi" ? "ui-6g2" : "ui-6g4", `${name}-${size.width}-${theme}.png`];
      if (name === "host-jadwal") await hostScreen(target, file);
      else await expect(target).toHaveScreenshot(file, { fullPage: name === "host-sandi" });
    };
    await control(request, { twoShifts: true });
    await page.setViewportSize(size);
    await prepare(page, theme);
    await owner(page);
    await openAccount(page);
    await expect(page.getByLabel("Email Host")).toBeVisible();
    await snapshot(page, "akun-buat");
    await create(page, email.toUpperCase());
    const temporary = await handover(page);
    await button(page, "Selesai").click();
    await openAccount(page);
    await expect(dialog(page)).toContainText("Menunggu kata sandi baru");
    await snapshot(page, "akun-status");
    const host = await browser.newPage({ baseURL, viewport: size });
    await prepare(host, theme);
    await login(host, email, temporary);
    await expect(host).toHaveURL(/\/host$/);
    await expect(host.locator("#newPassword")).toBeVisible();
    await snapshot(host, "host-sandi");
    await fillPassword(host, fixture.password);
    await expect(shifts(host)).toBeVisible();
    await expect(host.locator(".host-shift")).toHaveText(["09:00 - 12:00Studio", "19:00 - 22:00Rumah"]);
    await host.getByRole("link", { name: "Jadwal" }).click();
    await expect(host.locator(".detail-row")).toHaveCount(7);
    await expect(host.locator(".detail-row").last()).toContainText("Tidak ada shift");
    await expect(toastMessage(host)).toHaveCount(0, { timeout: 9_000 });
    await snapshot(host, "host-jadwal");
    await host.close();
  });
}

test("Owner membuat akun sekali, menyalin, mengatur ulang, mencabut lalu memakai kembali email", async ({ page, request, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await owner(page);
  await openAccount(page);
  await create(page);
  const original = await handover(page);
  await page.keyboard.press("Escape");
  await expect(toastMessage(page, "warning")).toContainText("hanya tampil sekali");
  await button(page, "Salin Data Masuk").click();
  await expect(button(page, "Salin Lagi")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(original);
  await page.keyboard.press("Escape");
  await openAccount(page);
  await expect(dialog(page)).not.toContainText(original);
  await button(page, resetLabel).click();
  await page.keyboard.press("Escape");
  await expect(button(page, resetLabel)).toBeFocused();
  await confirm(page, resetLabel);
  const changed = await handover(page);
  expect(changed).not.toBe(original);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(changed);
  await button(page, "Selesai").click();
  await openAccount(page);
  await confirm(page, revokeLabel);
  await expect(page.getByLabel("Email Host")).toBeVisible();
  await create(page);
  await handover(page);
  expect(await state(request)).toMatchObject({ calls: ["POST", "PUT", "GET", "DELETE soft", "POST"], activeAccounts: 1, authAccounts: 1 });
});

test("Host: ganti sandi wajib, validasi kedua isian dan pemulihan sesudah jawaban Auth hilang", async ({ page, request }) => {
  await control(request, { accounts: [{ ...fixture, changed: false }] });
  await login(page, email, fixture.password, "/login?next=stok#penjualan");
  await expect(page).toHaveURL(/\/host$/);
  await expect(page.locator("form")).toHaveAttribute("method", "post");
  await expect(shifts(page)).toHaveCount(0);
  await page.getByLabel("Tampilkan kata sandi").check();
  await expect(page.locator("#repeatPassword")).toHaveAttribute("type", "text");
  await fillPassword(page, "singkat");
  await expect(hostAlert(page)).toContainText("8 karakter");
  await fillPassword(page, fixture.password, "berbeda");
  await expect(hostAlert(page)).toContainText("belum sama");
  await fillPassword(page, fixture.password);
  await expect(hostAlert(page)).toContainText("berbeda");
  await control(request, { before: ["PUT /auth/v1/user"] });
  await fillPassword(page, "contoh-baru-02");
  await expect(hostAlert(page)).toContainText("belum dapat disimpan");
  await control(request, { after: ["PUT /auth/v1/user"] });
  await fillPassword(page, "contoh-baru-02");
  await expect(shifts(page)).toBeVisible();
  await expect(page.locator("h1")).toBeFocused();
  await expect(page.locator("form")).toHaveCount(0);
});

test("Tanpa JavaScript formulir dari server tetap mengirim POST tanpa kata sandi di URL", async ({ page, request, browser, baseURL }) => {
  await control(request, { accounts: [{ ...fixture, changed: false }] });
  await login(page, email, fixture.password);
  await expect(page.locator("#newPassword")).toBeVisible();
  const plain = await browser.newPage({ baseURL, javaScriptEnabled: false, storageState: await page.context().storageState() });
  await plain.goto("/host");
  const sent = plain.waitForRequest(r => r.isNavigationRequest());
  await plain.route("**/host*", route => route.fulfill({ status: 204 }));
  await fillPassword(plain, "uji-tanpa-js");
  const form = await sent;
  expect(form.method()).toBe("POST");
  expect(new URL(form.url()).search).toBe("");
  await plain.close();
});

test("Login bersama, rute pribadi, pergantian peran lintas tab dan endpoint impor", async ({ page, request, context, baseURL }) => {
  await control(request, { accounts: [fixture] });
  await owner(page);
  await page.goto("/host");
  await expect(page).toHaveURL(/\/dashboard$/);
  const peer = await context.newPage();
  await peer.goto("/absensi");
  await expect(button(peer, "Kelola Host")).toBeVisible();
  await button(page, "Keluar").click();
  await confirmation(page).getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(peer).toHaveURL(/\/login/);
  await login(page, email, fixture.password);
  await expect(shifts(page)).toBeVisible();
  for (const path of ["/", "/absensi", "/keuangan", "/pratinjau-impor", "/login", "/dashboard"]) {
    await peer.goto(path);
    await expect(peer).toHaveURL(/\/host$/);
    await expect(shifts(peer)).toBeVisible();
    await expect(peer.locator("body")).not.toContainText(/Aldo|Maya|Laba Bersih|Kelola Host/);
  }
  const id = "20000000-0000-4000-8000-000000000099";
  const response = await context.request.get(`${baseURL}/api/import?business=${id}&session=${id}&revision=1`);
  expect(response.status()).toBe(403);
  await button(page, "Aktifkan tema terang").click();
  await expect(peer.locator("body")).toHaveClass(/light/);
  await button(page, "Keluar").click();
  await confirmation(page).getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(peer).toHaveURL(/\/login/);
  await owner(page);
  await expect(page.locator("body")).toHaveClass(/light/);
});

test("Host nonaktif, akses dicabut dan kesalahan data menutup jadwal pribadi", async ({ page, request }) => {
  await control(request, { accounts: [fixture], inactiveHost: true });
  await login(page, email, fixture.password);
  await expect(hostAlert(page)).toContainText("nonaktif");
  await control(request, { reactivateHost: true, leak: true });
  await page.reload();
  await expect(hostAlert(page)).toContainText("tidak dapat dimuat");
  await expect(page.locator("body")).not.toContainText("Aldo");
  await control(request, { hostUnavailable: true });
  await page.reload();
  await expect(button(page, "Coba lagi")).toBeVisible();
  await control(request, {});
  await button(page, "Coba lagi").click();
  await expect(shifts(page)).toBeVisible();
  await control(request, { inactiveHost: true });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(hostAlert(page)).toContainText("nonaktif");
  await expect(shifts(page)).toHaveCount(0);
});

test("Jadwal berganti pada tengah malam WIB meskipun jam perangkat salah", async ({ page, request }) => {
  await control(request, { accounts: [fixture], twoShifts: true });
  await page.clock.install({ time: new Date("2027-01-05T04:00:00Z") });
  await login(page, email, fixture.password);
  await expect(page.locator(".host-shift")).toHaveCount(2);
  // The page counts from the moment its scripts run, not from the server HTML.
  await page.waitForLoadState("networkidle");
  await page.clock.fastForward("12:00:31");
  await expect(page.locator(".host-shift")).toHaveCount(0);
  await expect(page.getByText("Tidak ada shift hari ini.")).toBeVisible();
  await page.goto("/host/jadwal", { waitUntil: "networkidle" });
  await expect(page.locator('[aria-current="date"]')).toContainText("Sabtu");
  await page.clock.fastForward("12:00:31");
  await expect(page.locator('[aria-current="date"]')).toContainText("Minggu");
});

test("Tanpa secret key, Owner tetap bisa mencabut dan Host kehilangan akses data", async ({ page, request, browser }) => {
  await control(request, { accounts: [fixture] });
  await login(page, email, fixture.password);
  await expect(shifts(page)).toBeVisible();
  const keyless = await browser.newPage({ baseURL: "http://127.0.0.1:3213" });
  await owner(keyless);
  await openAccount(keyless);
  await expect(button(keyless, resetLabel)).toBeDisabled();
  await confirm(keyless, revokeLabel);
  await expect(toastMessage(keyless, "warning")).toContainText("tidak bisa membuka data");
  await expect(dialog(keyless)).toContainText("Pembuatan akun Host belum bisa dipakai");
  await page.reload();
  await expect(hostAlert(page)).toContainText("ditutup");
  expect(await state(request)).toMatchObject({ calls: [], activeAccounts: 0, authAccounts: 1 });
  await keyless.close();
});

test("Dialog lama tidak mereset atau mencabut akun pengganti, termasuk saat email sama", async ({ page, request, browser, baseURL }) => {
  await control(request, { accounts: [fixture] });
  await owner(page);
  await openAccount(page);
  const second = await browser.newPage({ baseURL });
  await owner(second, "member@example.invalid");
  await openAccount(second);
  await confirm(second, revokeLabel);
  await create(second);
  await handover(second);
  for (const action of [resetLabel, revokeLabel]) {
    await confirm(page, action);
    await expect(confirmation(page)).toContainText("sudah berubah");
    await page.keyboard.press("Escape");
  }
  expect(await state(request)).toMatchObject({ calls: ["GET", "DELETE soft", "POST"], activeAccounts: 1 });
  await second.close();
});

test("Dua Owner mengatur ulang bersamaan: satu kata sandi, satu perubahan Auth", async ({ page, request, browser, baseURL }) => {
  await control(request, { accounts: [fixture] });
  const second = await browser.newPage({ baseURL });
  await Promise.all([owner(page), owner(second, "member@example.invalid")]);
  await Promise.all([openAccount(page), openAccount(second)]);
  await Promise.all([confirm(page, resetLabel), confirm(second, resetLabel)]);
  await expect.poll(async () => (await Promise.all([page, second].map(p => p.locator(".host-account code").count()))).sort()).toEqual([0, 1]);
  const loser = await page.locator(".host-account code").count() ? second : page;
  await expect(confirmation(loser)).toContainText(/sudah berubah|sedang diatur ulang/);
  expect((await state(request)).calls).toEqual(["PUT"]);
  await second.close();
});

test("Reset terputus sebelum konfirmasi: sandi tidak dibagikan, Owner dapat memulihkan akun", async ({ page, request, browser, baseURL }) => {
  await control(request, { accounts: [fixture], resetCommitUnavailable: true });
  await owner(page);
  await openAccount(page);
  await confirm(page, resetLabel);
  await expect(confirmation(page)).toContainText("belum dapat dikonfirmasi");
  await expect(page.locator(".host-account code")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button(page, "Kembali").click();
  await openAccount(page);
  await expect(dialog(page)).toContainText("Atur ulang belum selesai");
  await confirm(page, resetLabel);
  await expect(confirmation(page)).toContainText("Tunggu satu menit");
  await control(request, { expireReset: true });
  await confirmation(page).getByRole("button", { name: "Atur Ulang" }).click();
  const temporary = await handover(page);
  const host = await browser.newPage({ baseURL });
  await login(host, email, temporary);
  await expect(host.locator("#newPassword")).toBeVisible();
  await expect(shifts(host)).toHaveCount(0);
  await host.close();
  expect((await state(request)).calls).toEqual(["PUT", "PUT"]);
});

test("Tanpa migrasi, kunci ditolak dan data tidak cocok: Absensi tetap tersedia", async ({ page, request }) => {
  await control(request, { accountsMissing: true });
  await owner(page);
  await openAccount(page);
  await expect(dialog(page)).toContainText("belum bisa dikelola");
  await page.keyboard.press("Escape");
  await control(request, { secretRejected: true });
  await openAccount(page);
  await create(page);
  await expect(toastMessage(page, "error").first()).toContainText("belum bisa dikelola");
  await expect(button(page, "Buat Akun")).toBeFocused();
  await page.keyboard.press("Escape");
  await control(request, { accounts: [fixture], foreignAccount: true });
  await openAccount(page);
  await expect(dialog(page)).toContainText("tidak dapat dimuat");
  await expect(dialog(page)).not.toContainText(email);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await button(page, "Catat Absensi").click();
  await expect(dialog(page).getByLabel("Tanggal shift")).toBeVisible();
  expect((await state(request)).calls).toEqual([]);
});

test("Gagal sebelum dan sesudah pembuatan Auth: akun tersisa dapat dipulihkan", async ({ page, request }) => {
  await control(request, { before: [addAuth], after: [addAuth] });
  await owner(page);
  await openAccount(page);
  await create(page);
  await expect(toastMessage(page, "error").first()).toContainText("belum dapat dikonfirmasi");
  expect((await state(request)).authAccounts).toBe(0);
  await create(page);
  await expect.poll(async () => (await state(request)).authAccounts).toBe(1);
  await create(page);
  await handover(page);
  expect(await state(request)).toMatchObject({ calls: ["POST", "POST", "POST", "GET", "DELETE", "POST"], activeAccounts: 1, authAccounts: 1 });
});

test("RPC penautan gagal dua kali: bersihkan Auth; jawaban hilang sesudah commit: gunakan UUID sama", async ({ page, request }) => {
  await control(request, { before: [saveRpc, saveRpc] });
  await owner(page);
  await openAccount(page);
  await create(page);
  await expect(toastMessage(page, "error").first()).toContainText("belum dapat dikonfirmasi");
  expect(await state(request)).toMatchObject({ calls: ["POST", "GET", "DELETE"], authAccounts: 0 });
  await control(request, { after: [saveRpc] });
  await create(page);
  await handover(page);
  const { commands, activeAccounts } = await state(request);
  expect(activeAccounts).toBe(1);
  const saves = commands.filter((item: { p_command?: unknown }) => item.p_command);
  expect(saves).toHaveLength(4);
  expect(saves[2]).toEqual(saves[3]);
});

test("Kegagalan reset sebelum dan sesudah Auth serta penghapusan tertunda bisa dipulihkan", async ({ page, request }) => {
  await control(request, { accounts: [fixture], before: [updateAuth] });
  await owner(page);
  await openAccount(page);
  await confirm(page, resetLabel);
  await expect(confirmation(page)).toContainText("belum dapat dikonfirmasi");
  await control(request, { after: [updateAuth, saveRpc] });
  await confirmation(page).getByRole("button", { name: "Atur Ulang" }).click();
  await handover(page);
  await button(page, "Selesai").click();
  await openAccount(page);
  await control(request, { before: ["DELETE /auth/v1/admin/users/:id"] });
  await confirm(page, revokeLabel);
  await expect(toastMessage(page, "warning")).toContainText("belum terhapus");
  await create(page);
  await handover(page);
  expect(await state(request)).toMatchObject({ calls: ["PUT", "PUT", "GET", "DELETE soft", "POST", "GET", "DELETE soft", "POST"], activeAccounts: 1, authAccounts: 1 });
});

test("Email milik bisnis lain dan akun biasa tidak boleh dibersihkan", async ({ page, request }) => {
  await control(request, { accounts: [{ email, business: "lain", linked: false }, { email: "biasa@example.invalid", linked: null }] });
  await owner(page);
  await openAccount(page);
  for (const address of [email, "biasa@example.invalid"]) {
    await create(page, address);
    await expect(toastMessage(page, "error").first()).toContainText("sudah dipakai");
    await expect(button(page, "Buat Akun")).toBeEnabled();
  }
  expect(await state(request)).toMatchObject({ calls: ["POST", "POST"], authAccounts: 2, activeAccounts: 0 });
});
