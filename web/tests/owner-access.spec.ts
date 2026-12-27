import { expect, type Page } from "@playwright/test";
import { test } from "./browser";
import { confirmation, toastMessage } from "./feedback";
import { prepare, sizes, themes } from "./screens";
import { waitForStock } from "./stock-screens";

const api = "http://127.0.0.1:54321/test/";
const member = "member@example.invalid";
const business = "20000000-0000-4000-8000-000000000099";
const signIn = async (page: Page, email = "sales@example.invalid") => {
  await page.locator("#flocktowEmail").fill(email);
  await page.locator("#flocktowPassword").fill("fixture-only");
  await page.locator("#authSubmit").click();
};
test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });

test("Batal konfirmasi mempertahankan formulir Penjualan dan tidak mengirim RPC", async ({ page, request }) => {
  await request.post(`${api}control`, { data: { sale: true } });
  await page.goto("/penjualan");
  await signIn(page);
  await expect(page.getByRole("button", { name: "Tambah Penjualan", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Pengaturan data contoh" })).toHaveCount(0);
  const dashboard = await page.context().newPage();
  await dashboard.goto("/dashboard");
  await expect(dashboard.locator(".metric").last()).toHaveText("Rp-9.286.062");
  await dashboard.getByRole("button", { name: "Lihat rekonsiliasi laba dan kas" }).click();
  await expect(dashboard.getByRole("dialog")).toContainText("Rp-68.525.000");
  const row = page.getByRole("row").filter({ hasText: "ORD-FIXTURE" });
  await row.getByTitle("Edit").click();
  const order = page.getByRole("dialog", { name: /Edit Penjualan/ });
  const save = order.getByRole("button", { name: "Simpan" });
  await order.getByLabel("Status Transaksi").selectOption("Batal");
  await save.click();
  const dialog = confirmation(page);
  await expect(dialog).toContainText("ORD-FIXTURE");
  await page.keyboard.press("Escape");
  await expect(order.getByLabel("Status Transaksi")).toHaveValue("Batal");
  await expect(save).toBeFocused();
  expect((await (await request.get(`${api}state`)).json()).commands).toEqual([]);

  await save.click();
  await dialog.getByRole("button", { name: "Batalkan Pesanan", exact: true }).click();
  await expect(toastMessage(page, "success").filter({ hasText: "Pesanan dibatalkan" })).toBeVisible();
  await expect(page.locator("#orderForm")).toHaveCount(0);
  await expect(page.locator(".side-profit strong")).toHaveText("Rp-9.311.062");
  await expect(dashboard.locator(".metric")).toHaveText(["Rp0", "Rp0", "0 order", "Rp-9.311.062"]);
  await expect(dashboard.getByRole("dialog")).toContainText("Rp-68.575.000");
  await dashboard.close();
  expect((await (await request.get(`${api}state`)).json()).commands).toEqual([{
    p_business_id: business, p_order_id: "40000000-0000-4000-8000-000000000099", p_version: 1,
  }]);
  await page.goto("/keuangan");
  await expect(page.getByRole("button", { name: "Pengaturan data contoh" })).toHaveCount(0);
  await expect(page.locator('[data-action="exportCash"]')).toHaveCount(1);
  await expect(page.locator(".metric").nth(1)).toHaveText("Rp0");
  await expect(page.locator(".side-profit strong")).toHaveText("Rp-9.311.062");
  await expect(page.locator("tbody")).not.toContainText("ORD-FIXTURE");
});

for (const size of sizes) for (const theme of themes) {
  test(`Akses Owner ${size.width}-${theme}: login ulang kembali ke stok lama`, async ({ page, request }) => {
    await prepare(page, theme);
    await page.setViewportSize(size);
    await page.goto("/stok");
    await signIn(page, "empty@example.invalid");
    await waitForStock(page, true);
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("belum terhubung ke bisnis");
    await expect(alert).toContainText("empty@example.invalid");
    await expect(page.locator(".content")).not.toContainText("sales@example.invalid");
    await expect(page.getByRole("button", { name: "Tambah Produk" })).toBeDisabled();
    await expect(page.locator(".tbl, .metric")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const retry = alert.getByRole("button", { name: "Masuk ulang sebagai Owner" });
    await retry.click();
    await confirmation(page).getByRole("button", { name: "Batal", exact: true }).click();
    await expect(alert).toBeVisible();
    await retry.click();
    await confirmation(page).getByRole("button", { name: "Keluar dan Masuk Ulang" }).click();
    await expect(page).toHaveURL(/\/login\?logout=1&next=stok$/);
    await signIn(page);
    await waitForStock(page);
    await expect(page.locator(".auth-signed-user")).toHaveText("sales@example.invalid");
    await expect(page.locator(".metric")).toHaveText(["1", "12", "Rp300.000", "0"]);
    await expect(page.locator(".tbl").first()).toContainText("OWNER-001");
    await expect(page).toHaveURL(/\/stok$/);
    expect((await (await request.get(`${api}state`)).json()).commands).toEqual([]);
  });
}

test("Gangguan pembacaan bisnis dapat dicoba lagi tanpa mengganti akun", async ({ page, request }) => {
  await request.post(`${api}control`, { data: { businessAccess: "unavailable" } });
  await page.goto("/stok");
  await signIn(page);
  await waitForStock(page, true);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Data bisnis tidak dapat dimuat. Periksa koneksi internet dan coba lagi");
  await expect(page.getByRole("button", { name: "Masuk ulang sebagai Owner" })).toHaveCount(0);
  const addProduct = page.locator("header").getByRole("button", { name: "Tambah Produk" });
  await expect(addProduct).toBeDisabled();
  await request.post(`${api}control`, { data: {} });
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await waitForStock(page);
  await expect(page.locator(".tbl").first()).toContainText("OWNER-001");
  await expect(addProduct).toBeEnabled();
});

test("Form terbuka tidak dapat menyimpan jika ID bisnis sama tetapi pemilik berbeda", async ({ page, request }) => {
  await prepare(page, "dark");
  await page.goto("/operasional");
  await signIn(page);
  await page.locator("tbody [data-action=edit]").first().click();
  await request.post(`${api}control`, { data: { businessAccess: "foreign" } });
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("tidak cocok");
  expect((await (await request.get(`${api}state`)).json()).commands).toEqual([]);
});

test("Izin ditolak, pemilik berbeda atau hasil rangkap menutup akses semua menu bisnis", async ({ page, request }) => {
  await page.goto("/stok");
  await signIn(page);
  await expect(page.locator(".metric")).toHaveCount(4);
  for (const [businessAccess, message] of [["denied", "tidak memiliki akses"], ["multiple", "lebih dari satu bisnis"], ["foreign", "tidak cocok"]]) {
    await request.post(`${api}control`, { data: { businessAccess } });
    for (const menu of ["dashboard", "stok", "penjualan", "operasional", "investasi", "keuangan", "absensi"]) {
      await page.goto(`/${menu}`);
      if (menu === "stok") await waitForStock(page, true);
      await expect(page.getByRole("main").getByRole("alert")).toContainText(message);
      await expect(page.locator(".content .tbl, .content .metric")).toHaveCount(0);
      await expect(page.locator(".topbar .btn.primary")).toBeDisabled();
    }
  }
  expect((await (await request.get(`${api}state`)).json()).commands).toEqual([]);
});

for (const size of sizes) for (const theme of themes) {
  test(`Owner tambahan ${size.width}-${theme}: stok, Penjualan dan riwayat bisnis yang sama`, async ({ page }) => {
    await prepare(page, theme);
    await page.setViewportSize(size);
    await page.goto("/stok");
    await signIn(page, member);
    await waitForStock(page);
    await expect(page.locator(".auth-signed-user")).toHaveText(member);
    await expect(page.locator(".metric")).toHaveText(["1", "12", "Rp300.000", "0"]);
    await expect(page.locator(".tbl").first()).toContainText("OWNER-001");
    await expect(page.locator("header").getByRole("button", { name: "Tambah Produk" })).toBeEnabled();
    await expect(page.getByText("Kelola Owner")).toHaveCount(0);
    await page.goto("/investasi");
    await expect(page.getByRole("heading", { name: "Daftar Investasi & Aset" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tambah Aset" }).first()).toBeEnabled();
    await page.goto("/penjualan");
    await expect(page.getByRole("button", { name: "Tambah Penjualan" }).first()).toBeEnabled();
    await page.getByRole("button", { name: "Riwayat Import" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Semua periode · Bisnis ini");
    await expect(dialog).toContainText("Belum ada riwayat import");
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.getByRole("button", { name: "Smart Import" }).click();
    await expect(dialog.getByText("Pilih file atau letakkan di sini")).toBeVisible();
    await expect(dialog).toContainText("laporan marketplace tersimpan dalam data bisnis Anda. Stok fisik tetap.");
    if (size.width === 390 && theme === "dark") {
      await dialog.locator("#siFiles").setInputFiles({
        name: "contoh.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("invalid"),
      });
      await expect(dialog.getByRole("alert")).toContainText("Ekspor ulang sebagai XLSX tanpa sandi.");
      await expect(dialog.locator("#siConfirm")).toBeDisabled();
    }
    await dialog.getByRole("button", { name: "CSV Flocktow" }).click();
    await expect(dialog).toContainText("stok berkurang sesuai jumlah yang terjual");
    await expect(dialog).not.toContainText(/Supabase|data uji|sintetis/i);
    if (size.width === 390 && theme === "dark") {
      await dialog.locator("#csvFile").setInputFiles({
        name: "contoh.csv", mimeType: "text/csv",
        buffer: Buffer.from("No Order,Tanggal,Customer,Platform,SKU,Qty,Harga Unit\nCSV-01,19/12/2026,Contoh,Offline,OWNER-001,1,60000"),
      });
      await expect(dialog).toContainText("Data siap diimpor.");
      await expect(dialog.locator("#importConfirm")).toBeEnabled();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
  });
}

test("Keanggotaan harus aktif, tunggal, sesuai akun dan cocok dengan bisnis", async ({ page, request }) => {
  await page.goto("/stok");
  await signIn(page, member);
  await waitForStock(page);
  const alert = page.getByRole("main").getByRole("alert");
  for (const [membership, message] of [
    ["foreign", "tidak cocok"], ["wrongRole", "tidak cocok"], ["stale", "tidak cocok"],
    ["differentBusiness", "tidak cocok"], ["multiple", "lebih dari satu bisnis"],
    ["denied", "tidak memiliki akses"], ["unavailable", "Data bisnis tidak dapat dimuat"], ["legacy", "belum terhubung"],
  ]) {
    await request.post(`${api}control`, { data: { membership } });
    await page.reload();
    await waitForStock(page, true);
    await expect(alert).toContainText(message);
    await expect(page.locator(".content .tbl, .content .metric")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tambah Produk" })).toBeDisabled();
  }
  await request.post(`${api}control`, { data: { businessAccess: "denied" } });
  await page.reload();
  await expect(alert).toContainText("tidak memiliki akses");
  expect((await (await request.get(`${api}state`)).json()).commands).toEqual([]);
});

test("Pencabutan memblokir formulir terbuka dan endpoint impor pada sesi yang sama", async ({ page, request, baseURL }) => {
  await prepare(page, "dark");
  await page.goto("/operasional");
  await signIn(page, member);
  await page.locator("tbody [data-action=edit]").first().click();
  const params = { business, session: "70000000-0000-4000-8000-000000000099", revision: "3" };
  const upload = () => page.request.post("/api/import", {
    headers: { origin: baseURL! },
    data: {
      ...params, revision: 3, part: 1, parts: 1, count: 1, files: ["iklan.xlsx"],
      rows: [{ kind: "ad", ref: "REF01", store: "80000000-0000-4000-8000-000000000099",
        platform: "Shopee", date: "2026-01-01", name: "Iklan", amount: 25 }],
    },
  });
  expect((await page.request.get("/api/import", { params })).status()).toBe(200);
  expect((await page.request.get("/api/import", { params: { ...params, business: "20000000-0000-4000-8000-000000000098" } })).status()).toBe(403);
  expect((await upload()).status()).toBe(200);
  await request.post(`${api}control`, { data: { membership: "revoked" } });
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("belum terhubung ke bisnis");
  expect((await page.request.get("/api/import", { params })).status()).toBe(403);
  expect((await upload()).status()).toBe(403);
  await page.goto("/stok");
  await waitForStock(page, true);
  await expect(page.getByRole("main").getByRole("alert")).toContainText(member);
  const { commands } = await (await request.get(`${api}state`)).json();
  expect(commands).toHaveLength(1);
  expect(commands[0]).toMatchObject({ p_business_id: business, p_session: params.session });
  await request.post(`${api}control`, { data: {} });
  await page.reload();
  await waitForStock(page);
});

test("Dua akun terpisah melihat koreksi yang sama dengan identitas pelaku yang tepat", async ({ page, browser, baseURL, request }) => {
  const primary = await browser.newPage({ baseURL, locale: "id-ID", timezoneId: "Asia/Jakarta" });
  const correct = (tab: Page) => tab.getByRole("button", { name: "Koreksi", exact: true }).first();
  try {
    await primary.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    await prepare(primary, "light");
    await prepare(page, "dark");
    await primary.goto("/absensi");
    await signIn(primary);
    await expect(correct(primary)).toBeVisible();
    await page.goto("/absensi");
    await signIn(page, member);
    await correct(page).click();
    await page.getByRole("dialog").getByLabel("Status").selectOption("Izin");
    await page.getByLabel("Alasan Koreksi").fill("Konfirmasi izin");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await correct(page).click();
    await expect(page.getByRole("dialog").locator(".detail-row")).toContainText("Anda");
    await request.post(`${api}control`, { data: { membership: "revoked" } });
    await primary.reload();
    await correct(primary).click();
    const audit = primary.getByRole("dialog").locator(".detail-row");
    await expect(audit).toContainText("Owner lain");
    await expect(audit).toContainText("Konfirmasi izin");
    await expect(audit).not.toContainText(member);
    const { changes } = await (await request.get(`${api}state`)).json();
    expect(changes).toMatchObject([{ actor: "10000000-0000-4000-8000-000000000097", reason: "Konfirmasi izin" }]);
  } finally {
    await primary.close();
  }
});
