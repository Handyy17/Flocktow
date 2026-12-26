import { expect, type Page } from "@playwright/test";
import { test } from "./browser";
import { prepare, sizes, themes } from "./screens";
import { waitForStock } from "./stock-screens";

const api = "http://127.0.0.1:54321/test/";
const signIn = async (page: Page, email = "sales@example.invalid") => {
  await page.locator("#flocktowEmail").fill(email);
  await page.locator("#flocktowPassword").fill("fixture-only");
  await page.locator("#authSubmit").click();
};
test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });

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
    page.once("dialog", d => d.dismiss());
    await retry.click();
    await expect(alert).toBeVisible();
    page.once("dialog", d => d.accept());
    await retry.click();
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
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Tidak dapat mengambil data Supabase");
  await expect(page.getByRole("button", { name: "Masuk ulang sebagai Owner" })).toHaveCount(0);
  const addProduct = page.locator("header").getByRole("button", { name: "Tambah Produk" });
  await expect(addProduct).toBeDisabled();
  await request.post(`${api}control`, { data: {} });
  await page.getByRole("button", { name: "Coba Refresh Supabase" }).click();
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
  for (const [businessAccess, message] of [["denied", "menolak akses"], ["multiple", "lebih dari satu bisnis"], ["foreign", "tidak cocok"]]) {
    await request.post(`${api}control`, { data: { businessAccess } });
    for (const menu of ["stok", "penjualan", "operasional", "investasi", "absensi"]) {
      await page.goto(`/${menu}`);
      if (menu === "stok") await waitForStock(page, true);
      await expect(page.getByRole("main").getByRole("alert")).toContainText(message);
      await expect(page.locator(".content .tbl, .content .metric")).toHaveCount(0);
      await expect(page.locator(".topbar .btn.primary")).toBeDisabled();
    }
  }
  expect((await (await request.get(`${api}state`)).json()).commands).toEqual([]);
});
