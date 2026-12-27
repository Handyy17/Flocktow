import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { test } from "./browser";
import { financeScreens } from "./finance-screens";
import { prepare, sizes, themes } from "./screens";
import type { Entry } from "../src/features/smart-import/schema";

const api = "http://127.0.0.1:54321/test/";
const market: Entry[] = JSON.parse(readFileSync("../supabase/fixtures/import.sql", "utf8").split("$sample$")[1]);
const control = (page: Page, data: object) => page.request.post(`${api}control`, { data });
const primary = (page: Page) => page.getByRole("button", { name: "Ekspor Mutasi", exact: true });
async function login(page: Page, email = "sales@example.invalid") {
  await page.goto("/keuangan");
  await expect(page).toHaveURL(/\/login\?next=keuangan$/);
  await page.locator("#flocktowEmail").fill(email);
  await page.locator("#flocktowPassword").fill("fixture-only");
  await page.locator("#authSubmit").click();
  await expect(page.locator(".topbar h1")).toHaveText("Pemasukan & Pengeluaran");
  // The server renders the heading before the workspace mounts its listeners
  // and removes ?welcome=1. Exercise focus and keyboard events after hydration.
  await expect(page).toHaveURL(/\/keuangan$/);
}

test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });
test.afterEach(async ({ request }) => {
  expect((await (await request.get(`${api}state`)).json()).commands).toEqual([]);
});

for (const size of sizes) for (const theme of themes) {
  const suffix = `${size.width}-${theme}`;
  test(`Keuangan ${suffix} sesuai kedua tab HTML`, async ({ page }) => {
    await page.setViewportSize(size);
    await prepare(page, theme);
    await control(page, { sale: true });
    await login(page);
    await page.reload(); // Keep the one-time welcome toast out of the reference capture.
    await expect(primary(page)).toHaveCount(1);
    await expect(page.locator(".metric")).toHaveText(["Rp-60.875.000", "Rp50.000", "Rp7.700.000", "Rp-68.525.000"]);
    await expect(page.locator(".pager")).toContainText("1–10 dari 10 data");
    await expect(page.locator(".side-profit strong")).toHaveText("Rp-9.286.062");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await financeScreens(page, suffix);
    await expect(page.locator(".metric")).toHaveText(["Rp50.000", "Rp25.000", "Rp9.336.062", "Rp-9.286.062"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("Impor: 18 mutasi, pencarian, urutan, CSV semua halaman, laba dan Undo", async ({ page }) => {
  await prepare(page, "light");
  await control(page, { empty: true, market });
  await login(page, "member@example.invalid");
  const metrics = page.locator(".metric");
  await expect(metrics).toHaveText(["Rp0", "Rp2.918.115", "Rp2.000", "Rp2.916.115"]);
  await expect(page.locator(".pager")).toContainText("1–10 dari 18 data");
  await page.getByRole("button", { name: "Berikutnya" }).click();
  await expect(page.locator(".pager")).toContainText("11–18 dari 18 data");
  const search = page.getByRole("searchbox");
  await search.fill("583290010008000101");
  await expect(page.locator(".pager")).toContainText("1–1 dari 1 data");
  await expect(page.locator("tbody")).toContainText("Toko TikTok");
  await search.fill("absen");
  await page.getByRole("button", { name: "Reset Filter" }).click();
  await page.getByLabel("Kategori mutasi").selectOption("Penyesuaian");
  await expect(page.locator("tbody")).toContainText("−Rp2.000");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByLabel("Jenis mutasi").selectOption("Masuk");
  const amount = page.getByRole("columnheader", { name: "Nominal" });
  await amount.press("Enter");
  await expect(amount).toHaveAttribute("aria-sort", "ascending");
  const downloaded = page.waitForEvent("download");
  await primary(page).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe("flocktow_mutasi_kas.csv");
  const lines = readFileSync(await file.path(), "utf8").split("\r\n");
  expect(lines).toHaveLength(18);
  expect(lines.join("\n")).toContain('"583290010008000101"');
  expect(lines.join("\n")).not.toContain("Penyesuaian");
  await expect(metrics.last()).toHaveText("Rp2.916.115");
  await page.getByRole("button", { name: "Profitabilitas" }).click();
  await expect(metrics).toHaveText(["Rp3.292.000", "Rp1.356.000", "Rp2.311.885", "Rp980.115"]);
  await expect(page.locator(".detail-row").nth(3)).toContainText("Rp375.885");
  const all = page.waitForEvent("download");
  await primary(page).click();
  expect(readFileSync(await (await all).path(), "utf8").split("\r\n")).toHaveLength(19);
  await control(page, { market: market.filter(r => r.kind !== "order") });
  await page.reload();
  await expect(page.getByText(/18 referensi menunggu pesanan/)).toBeVisible();
  const bell = page.getByRole("button", { name: "Notifikasi" });
  await bell.click();
  await expect(page.locator(".dropdown")).toContainText("18 referensi menunggu pesanan");
  await page.keyboard.press("Escape");
  await expect(bell).toBeFocused();
  await expect(metrics).toHaveText(Array(4).fill("Rp0"));
  await control(page, { market: [] });
  await page.reload();
  await expect(page.getByText(/referensi menunggu/)).toHaveCount(0);
  await expect(metrics).toHaveText(Array(4).fill("Rp0"));
});

test("Periode, depresiasi, saldo berlanjut, tema dan breakpoint", async ({ page }) => {
  await prepare(page, "dark");
  await login(page);
  await page.getByLabel("Filter periode").selectOption("custom");
  await page.getByLabel("Tanggal mulai").fill("2026-04-05");
  await page.getByLabel("Tanggal akhir").fill("2026-04-05");
  await expect(page.locator(".metric")).toHaveText(["Rp0", "Rp0", "Rp1.850.000", "Rp-1.850.000"]);
  await expect(page.locator("tbody")).toContainText("AST-01");
  await expect(page.locator("tbody")).toContainText("Tidak tercatat");
  await page.getByRole("button", { name: "Aktifkan tema terang" }).click();
  await page.reload();
  await expect(page.locator("body")).toHaveClass(/light/);
  await expect(page.getByLabel("Tanggal mulai")).toHaveValue("2026-04-05");
  await page.getByLabel("Filter periode").selectOption("today");
  await expect(page.locator(".metric")).toHaveText(["Rp-68.575.000", "Rp0", "Rp0", "Rp-68.575.000"]);
  await page.getByRole("button", { name: "Profitabilitas" }).click();
  await expect(page.locator(".detail-row").nth(5)).not.toContainText("Rp0");
  for (const width of [1331, 1330, 1329, 1081, 1080, 1079, 761, 760, 759, 420, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".topbar")).toHaveCSS("position", width > 760 ? "sticky" : "static");
    expect(await page.locator(".kpis").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(width > 1080 ? 4 : 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("Kedua Owner berbagi angka; kegagalan, data asing dan pencabutan menutup laporan", async ({ page, browser, baseURL }) => {
  const second = await browser.newPage({ baseURL, locale: "id-ID", timezoneId: "Asia/Jakarta" });
  try {
    await second.route("**/*", r => new URL(r.request().url()).origin === baseURL ? r.continue() : r.abort());
    await control(page, { sale: true });
    await login(page);
    // After the final reload, wait for React to pick up the saved theme.
    // The server-rendered retry button can be visible before it handles clicks.
    await prepare(second, "light");
    await login(second, "member@example.invalid");
    await expect(second.locator(".metric")).toHaveText(await page.locator(".metric").allTextContents());
    await expect(second.locator(".side-profit")).not.toContainText("Mode Demo");
    for (const failure of [{ failing: true }, { malformed: true }, { foreignAsset: true }, { duplicate: true }, { incompleteSale: true },
      { oversized: true }, { changingImport: true }, { membership: "revoked" }]) {
      await control(second, failure);
      await second.reload();
      await expect(second.getByRole("main").getByRole("alert")).toBeVisible();
      await expect(second.locator(".metric, .tbl")).toHaveCount(0);
      await expect(second.locator(".side-profit strong")).toHaveText("—");
      await expect(primary(second)).toBeDisabled();
    }
    await page.reload();
    await expect(page.locator(".metric").last()).toHaveText("Rp-68.525.000");
    await expect(second.getByRole("button", { name: "Aktifkan tema gelap" })).toBeVisible();
    expect((await control(second, {})).ok()).toBe(true);
    const retry = second.waitForResponse(r => new URL(r.url()).pathname === "/keuangan" && r.request().headers().rsc === "1");
    await second.getByRole("button", { name: "Coba lagi" }).click();
    expect((await retry).ok()).toBe(true);
    await expect(second.locator(".metric").last()).toHaveText("Rp-68.525.000");
  } finally { await second.close(); }
});

test("Laporan menolak duplikasi, ketidakcocokan nomor pesanan, tanggal dan pengeluaran iklan", async ({ page }) => {
  const event = market.find(row => row.kind === "income")!;
  await control(page, { market: [...market, event] });
  await login(page);
  const error = page.getByRole("main").getByRole("alert");
  await expect(error).toContainText("belum dapat dimuat secara lengkap");
  for (const failure of [{ wrongOrder: true }, { wrongDate: true }]) {
    await control(page, { market, ...failure });
    await page.reload();
    await expect(error).toContainText("belum dapat dimuat secara lengkap");
    await expect(primary(page)).toBeDisabled();
  }
  await control(page, { market: [], ad: true });
  await page.reload();
  await expect(error).toContainText("Biaya iklan tidak cocok");
  await expect(primary(page)).toBeDisabled();
  const ad = { kind: "ad", platform: "Shopee", ref: "A", name: "Uji impor",
    store: "80000000-0000-4000-8000-000000000099", date: "2026-11-19", amount: 100000 };
  await control(page, { market: [{ ...ad, amount: 100000.01 }] });
  await page.reload();
  await expect(error).toContainText("Biaya iklan tidak cocok");
  await control(page, { market: [ad] });
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await expect(page.locator(".metric").nth(2)).toHaveText("Rp7.800.000");
  await expect(page.locator(".side-profit strong")).toHaveText("Rp-9.411.062");
  await control(page, { market: [], undo: true });
  await page.evaluate(() => {
    const channel = new BroadcastChannel("flocktow-expenses");
    channel.postMessage("changed");
    channel.close();
  });
  await expect(page.locator(".metric").nth(2)).toHaveText("Rp7.700.000");
  await expect(page.locator(".side-profit strong")).toHaveText("Rp-9.311.062");
});

test("Bisnis tanpa Smart Import menggunakan transaksi Supabase dan membaca perubahan saat fokus kembali", async ({ page }) => {
  // A marketplace request would fail with 403 for this business.
  await control(page, { empty: true, missingSettings: true, market });
  await login(page);
  await expect(page.locator(".metric")).toHaveText(Array(4).fill("Rp0"));
  await control(page, { sale: true, missingSettings: true });
  const refresh = page.waitForResponse(r => new URL(r.url()).pathname === "/keuangan" && r.request().headers().rsc === "1");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  expect((await refresh).ok()).toBe(true);
  await expect(page.locator(".metric")).toHaveText(["Rp0", "Rp50.000", "Rp0", "Rp50.000"]);
  await expect(page.locator("tbody")).toContainText("ORD-FIXTURE");
  await expect(page.locator(".side-profit strong")).toHaveText("Rp25.000");
});

test("Bisnis kosong: tidak mengambil saldo HTML, data demo atau ekspor kosong", async ({ page }) => {
  await control(page, { empty: true });
  await page.addInitScript(() => {
    for (const key of ["flocktow_business_dashboard_v1_user_10000000-0000-4000-8000-000000000099", "flocktow_stage2_10000000-0000-4000-8000-000000000099_demo_data"]) {
      localStorage.setItem(key, JSON.stringify({ openingCash: 88888888, cashExtras: [{ amount: 999999 }] }));
    }
  });
  await login(page);
  await expect(page.locator(".metric")).toHaveText(Array(4).fill("Rp0"));
  await expect(page.locator(".side-profit strong")).toHaveText("Rp0");
  await page.getByRole("button", { name: "Notifikasi" }).click();
  await expect(page.locator(".dropdown")).toContainText("Tidak ada peringatan laporan keuangan.");
  await page.keyboard.press("Escape");
  await primary(page).click();
  await expect(page.getByText("Belum ada mutasi kas untuk diekspor.")).toBeVisible();
  await page.getByRole("button", { name: "Profitabilitas" }).click();
  await expect(page.locator(".metric")).toHaveText(Array(4).fill("Rp0"));
  expect((await page.request.get("/pratinjau-keuangan")).status()).toBe(404);
  expect(await page.evaluate(() => localStorage.getItem("flocktow_stage2_10000000-0000-4000-8000-000000000099_demo_data"))).toContain("88888888");
});
