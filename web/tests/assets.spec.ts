import { expect, type Page } from "@playwright/test";
import { test } from "./browser";
import { prepare, sizes, themes, type Theme } from "./screens";
import { assetScreens } from "./asset-screens";
import { confirmation, toastMessage } from "./feedback";

const api = "http://127.0.0.1:54321/test/";
test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });
async function login(page: Page, theme: Theme = "dark", custom = false) {
  await prepare(page, theme);
  if (custom) await page.addInitScript(() => {
    localStorage.setItem("flocktow_period", "custom");
    localStorage.setItem("flocktow_stage2_10000000-0000-4000-8000-000000000099_dates", '["2026-04-01","2026-11-30"]');
  });
  await page.goto("/investasi");
  await expect(page).toHaveURL(/\/login\?next=investasi$/);
  await page.locator("#flocktowEmail").fill("sales@example.invalid");
  await page.locator("#flocktowPassword").fill("fixture-only");
  await page.locator("#authSubmit").click();
  await expect(page.getByRole("heading", { name: "Daftar Investasi & Aset" })).toBeVisible();
  await expect(page).toHaveURL(/\/investasi$/);
  await page.goto("/investasi");
  await expect(page.locator(".metric")).toHaveCount(4);
}
for (const size of sizes) for (const theme of themes) {
  test(`Investasi ${size.width}-${theme} sesuai HTML`, async ({ page }) => {
    await page.setViewportSize(size);
    await login(page, theme, true);
    await assetScreens(page, `${size.width}-${theme}`);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Lihat penyusutan periode" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator(".detail-row b")).toHaveText(["Rp0", "Rp47.400.000", "Rp3.695.314,71", "Rp43.704.685,29"]);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}

async function newAsset(page: Page) {
  await page.getByRole("button", { name: "Tambah Aset", exact: true }).first().click();
  await page.getByLabel("Nama Aset").fill("  Kamera uji  ");
  await page.getByRole("dialog").getByLabel("Lokasi").fill("Studio uji");
  await page.getByLabel("Harga Perolehan").fill("1550000");
  await page.getByLabel("Nilai Residu").fill("50000");
  await page.getByLabel("Lifespan").fill("1.5");
}
const submit = (page: Page) => page.getByRole("button", { name: "Simpan", exact: true });

test("Validasi, tambah, detail pecahan tahun, ubah status dan konfirmasi hapus", async ({ page, request }) => {
  await login(page, "light");
  await expect(page.locator(".pager")).toContainText("1–1 dari 1 data");
  await newAsset(page);
  await page.getByLabel("Nilai Residu").fill("2000000");
  await submit(page).click();
  await expect(toastMessage(page, "error")).toContainText("residu tidak boleh melebihi");
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(0);
  await page.getByLabel("Nilai Residu").fill("50000");
  await submit(page).dblclick();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".metric").first()).toHaveText("Rp48.950.000");
  const row = page.locator("tbody tr").filter({ hasText: "Kamera uji" });
  await expect(row).toContainText("AST-08");
  await expect(row).toContainText("Rp1.000.000");
  await row.getByTitle("Detail").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("tbody tr").last()).toContainText("Tahun 1,5");
  await expect(dialog.locator("tbody tr").last()).toContainText("Rp50.000");
  await dialog.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Status Aset").selectOption("Nonaktif");
  await submit(page).click();
  await expect(row).toContainText("Nonaktif");
  await expect(page.locator(".metric").first()).toHaveText("Rp47.400.000");
  await page.locator("[data-filter=assetStatus]").selectOption("Nonaktif");
  await row.getByTitle("Hapus").click();
  await confirmation(page).getByRole("button", { name: "Batal", exact: true }).click();
  await expect(row).toBeVisible();
  await row.getByTitle("Hapus").click();
  await confirmation(page).getByRole("button", { name: "Hapus Aset", exact: true }).click();
  await expect(page.locator(".empty")).toBeVisible();
  const { assets, commands } = await (await request.get(`${api}state`)).json();
  expect(assets).toHaveLength(7);
  expect(commands).toHaveLength(3);
  expect(commands[2].p_command).toMatchObject({ kind: "delete", version: 2 });
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Kamera uji");
});

test("Periode tanpa pembelian tetap memuat penyusutan; kas hanya saat dibeli", async ({ page }) => {
  await login(page);
  await page.locator("#periodSelect").selectOption("custom");
  await expect(page.locator(".empty")).toBeVisible();
  const period = page.getByRole("button", { name: "Lihat penyusutan periode" });
  await period.click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("01 Nov 2026 – 30 Nov 2026");
  await expect(drawer.locator(".detail-row b").nth(1)).toHaveText("Rp0");
  await expect(drawer.locator(".detail-row b").nth(2)).toHaveText(/^Rp736\.062/);
  await page.keyboard.press("Escape");
  await expect(period).toBeFocused();
  await page.locator("#customStart").fill("2026-04-01");
  await page.getByRole("searchbox").fill("Studio A");
  await expect(page.locator(".pager")).toContainText("1–2 dari 2 data");
  await period.click();
  await expect(drawer.locator(".detail-row b").nth(0)).toHaveText("Rp0");
  await expect(drawer.locator(".detail-row b").nth(1)).toHaveText("Rp47.400.000");
});

test("Pagination, pengurutan, ekspor seluruh halaman hasil filter dan pengembalian fokus", async ({ page, request }) => {
  await request.post(`${api}control`, { data: { more: true } });
  await login(page);
  await page.getByRole("button", { name: "Berikutnya" }).click();
  await expect(page.locator(".pager")).toContainText("11–11 dari 11 data");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ekspor CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("flocktow_aset.csv");
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  const csv = Buffer.concat(chunks).toString();
  expect(csv.split("\r\n")).toHaveLength(12);
  expect(csv).toContain("Printer Label Barcode");
  expect(csv).not.toContain("Renovasi Studio");
  await page.getByRole("searchbox").fill("perangkat");
  await expect(page.locator(".pager")).toContainText("1–10 dari 10 data");
  const column = page.getByRole("columnheader", { name: "Nama Aset" });
  await column.press("Enter");
  await expect(column).toHaveAttribute("aria-sort", "ascending");
  const edit = page.locator("tbody [title=Edit]").first();
  await edit.click();
  await page.getByRole("button", { name: "Batal" }).click();
  await expect(edit).toBeFocused();
});

test("Respons hilang: formulir mempertahankan UUID dan satu aset", async ({ page, request }) => {
  await login(page);
  await newAsset(page);
  await request.post(`${api}control`, { data: { responseLost: true } });
  await submit(page).click();
  await expect(toastMessage(page, "error")).toContainText("belum dapat dikonfirmasi");
  await submit(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const { commands, assets } = await (await request.get(`${api}state`)).json();
  expect(commands).toHaveLength(2);
  expect(commands[0]).toEqual(commands[1]);
  expect(assets).toHaveLength(8);
});

test("Respons edit hilang: percobaan ulang dengan nominal berbeda harus ditolak", async ({ page, request }) => {
  await login(page);
  await page.getByRole("button", { name: "Edit AST-07" }).click();
  const cost = page.getByLabel("Harga Perolehan");
  await cost.fill("1500000.25");
  await request.post(`${api}control`, { data: { responseLost: true } });
  await submit(page).click();
  await expect(toastMessage(page, "error")).toContainText("belum dapat dikonfirmasi");
  await cost.fill("1700000");
  await submit(page).click();
  await expect(toastMessage(page, "error").filter({ hasText: "disimpan dengan data berbeda" })).toBeVisible();
  await cost.fill("1500000.25");
  await submit(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const { commands, assets } = await (await request.get(`${api}state`)).json();
  expect(commands).toHaveLength(3);
  expect(commands[2]).toEqual(commands[0]);
  expect(assets[6]).toMatchObject({ cost: 1500000.25, version: 2 });
});

test("Bisnis berubah: formulir lama tidak mengirim RPC ke bisnis lain", async ({ page, request }) => {
  await login(page);
  await newAsset(page);
  await request.post(`${api}control`, { data: { changedOwner: true } });
  await submit(page).click();
  await expect(toastMessage(page, "error")).toContainText("Akun atau bisnis berubah");
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(0);
});

test("Gagal baca, respons rusak, dan jumlah berlebih mengunci halaman; kosong sah tetap bisa ditambah", async ({ page, request }) => {
  await login(page);
  await newAsset(page);
  await request.post(`${api}control`, { data: { failing: true } });
  await submit(page).click();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Periksa koneksi internet dan coba lagi.");
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(0);
  for (const data of [{ malformed: true }, { duplicate: true }, { foreignAsset: true }, { oversized: true }]) {
    await request.post(`${api}control`, { data });
    await page.reload();
    await expect(alert).toBeVisible();
    await expect(page.locator(".metric")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tambah Aset" })).toBeDisabled();
  }
  await expect(alert).toContainText("10.000");
  await request.post(`${api}control`, { data: { empty: true } });
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await expect(page.locator(".metric")).toHaveText(["Rp0", "Rp0", "0", "Rp0"]);
  await expect(page.getByRole("button", { name: "Tambah Aset" }).first()).toBeEnabled();
  expect((await page.request.get("/pratinjau-investasi")).status()).toBe(404);
});

test("Dua tab: konflik versi mempertahankan masukan dan menyegarkan tabel", async ({ page, context }) => {
  await login(page);
  const other = await context.newPage();
  await prepare(other, "dark");
  await other.goto("/investasi");
  await other.locator("tbody [title=Edit]").first().click();
  await other.getByLabel("Nama Aset").fill("Perubahan kedua");
  await page.locator("tbody [title=Edit]").first().click();
  await page.getByLabel("Nama Aset").fill("Perubahan pertama");
  await submit(page).click();
  await expect(other.locator("tbody")).toContainText("Perubahan pertama");
  await submit(other).click();
  await expect(toastMessage(other, "error")).toContainText("sudah diubah");
  await expect(other.getByLabel("Nama Aset")).toHaveValue("Perubahan kedua");
  await other.close();
});
