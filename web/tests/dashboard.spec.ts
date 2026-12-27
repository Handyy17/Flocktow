import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { test } from "./browser";
import { dashboardScreen } from "./dashboard-screens";
import { salesExamples, salesScreens } from "./sales-screens";
import { inventoryRows, stockScreens } from "./stock-screens";
import { checkBreakpoints, prepare, sizes, themes } from "./screens";
import { menus } from "../src/lib/navigation";
import { demoData } from "../src/features/dashboard/demo";
import type { Entry } from "../src/features/smart-import/schema";

const api = "http://127.0.0.1:54321/test/";
const market: Entry[] = JSON.parse(readFileSync("../supabase/fixtures/import.sql", "utf8").split("$sample$")[1]);
const control = (page: Page, data: object) => page.request.post(`${api}control`, { data });
const sidebar = (page: Page) => page.locator(".side-profit strong");
const drawer = (page: Page) => page.getByRole("button", { name: "Lihat rekonsiliasi laba dan kas" });
const member = "member@example.invalid";

async function login(page: Page, email = "sales@example.invalid") {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await page.locator("#flocktowEmail").fill(email);
  await page.locator("#flocktowPassword").fill("fixture-only");
  await page.locator("#authSubmit").click();
  await expect(page.locator(".topbar h1")).toHaveText("Dashboard");
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });
test.afterEach(async ({ request }) => {
  expect((await (await request.get(`${api}state`)).json()).commands).toEqual([]);
});

// Reuse the two historical visual fixtures without provisioning a database.
function saleExamples() {
  const { products } = structuredClone(inventoryRows);
  const sales_orders = salesExamples.map(({ key, lines, ...order }) => ({
    ...order, id: key, number: `ORD-${key.replaceAll("-", "").slice(0, 16)}`, version: 1, source: "manual",
    date: "2026-12-19", state: "Selesai", item_count: lines.length,
    items: lines.map(({ product, qty, price }, index) => {
      const p = products[product];
      p.stock_qty -= qty;
      return { productId: p.id, lineId: randomUUID(), position: index + 1, sku: p.sku, name: p.name,
        variant: p.variant, qty, price, expectedCost: p.cost_price };
    }),
  }));
  return { products, sales_orders };
}

for (const size of sizes) for (const theme of themes) {
  const suffix = `${size.width}-${theme}`;
  test(`Sidebar Data Stok ${suffix}: stok tanpa transaksi keuangan`, async ({ page }) => {
    await prepare(page, theme);
    await page.setViewportSize(size);
    await control(page, { empty: true, missingSettings: true, stock: { examples: inventoryRows } });
    await login(page, "owner@example.invalid");
    await expect(sidebar(page)).toHaveText("Rp0");
    await page.goto("/stok");
    await stockScreens(page, suffix);
  });

  test(`Sidebar Penjualan ${suffix}: omzet dikurangi HPP dan biaya`, async ({ page }) => {
    await prepare(page, theme);
    await page.setViewportSize(size);
    await control(page, { empty: true, missingSettings: true, stock: { examples: saleExamples() } });
    await login(page);
    await page.getByLabel("Filter periode").selectOption("today");
    await expect(page.locator(".metric")).toHaveText(["Rp139.000", "Rp11.000", "2 order", "Rp0"]);
    await page.goto("/penjualan");
    await expect(page.getByLabel("Filter periode")).toHaveValue("today");
    await salesScreens(page, suffix);
  });
}

// Match the HTML Dashboard capture; the older catalog images use Chromium defaults.
const fullRaster = test.extend({ launchOptions: { args: ["--disable-partial-raster"] } });
for (const size of sizes) for (const theme of themes) {
  const suffix = `${size.width}-${theme}`;
  fullRaster(`Dashboard bisnis ${suffix}: HTML, laba, kas, penyusutan dan fokus`, async ({ page }) => {
    await prepare(page, theme);
    await page.setViewportSize(size);
    await control(page, { sale: true });
    await login(page);
    await page.reload();
    await dashboardScreen(page, suffix);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await drawer(page).press("Enter");
    const dialog = page.getByRole("dialog", { name: "Rekonsiliasi Laba dan Kas" });
    await expect(dialog.locator(".detail-row b")).toHaveText([
      "Rp50.000", "− Rp25.000", "Rp25.000", "− Rp0", "− Rp8.575.000", "− Rp736.062,3",
      "Rp-9.286.062,3", "Rp-60.875.000", "Rp50.000", "− Rp7.700.000", "Rp-7.650.000", "Rp-68.525.000",
    ]);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toBeFocused();
    await expect(page.getByRole("button", { name: "Pengaturan data contoh" })).toHaveCount(0);
    await expect(page.locator(".insight .badge")).toHaveText(Array(4).fill("Contoh"));
    await expect(page.getByText(/Marketing Campaign menggunakan data contoh/)).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(2);
  });
}

test("Transaksi Excel: grafik, pesanan diakui, kanal, peringkat dan laporan Keuangan", async ({ page }) => {
  await prepare(page, "light");
  await control(page, { empty: true, market });
  await login(page, member);
  await expect(page.locator(".metric")).toHaveText(["Rp3.292.000", "Rp1.356.000", "18 order", "Rp980.115"]);
  await expect(sidebar(page)).toHaveText("Rp980.115");
  await expect(page.locator(".donut-center b")).toHaveText("18");
  await expect(page.locator(".donut-list b")).toHaveText(["18 · 100,0%", "0 · 0,0%"]);
  await expect(page.locator(".bar-button").nth(0)).toContainText("TikTokRp1.943.000");
  await expect(page.locator(".bar-button").nth(1)).toContainText("ShopeeRp1.349.000");
  await expect(page.locator(".rank-row")).toHaveCount(5);
  await page.getByRole("button", { name: "Revenue", exact: true }).click();
  await expect(page.locator(".rank-row")).toHaveCount(5);
  const points = page.locator(".chart-svg circle");
  await expect(points).toHaveCount(18);
  await page.getByLabel("Agregasi tren").selectOption("mingguan");
  await expect(points).toHaveCount(4);
  await page.getByLabel("Agregasi tren").selectOption("bulanan");
  await expect(points).toHaveCount(2);
  await expect(points.first().locator("title")).toHaveText("12/26 · Revenue: Rp3.292.000");
  await expect(page.locator("tbody")).toContainText("Bulan Gajian");
  await page.locator(".bar-button").nth(1).click();
  await expect(page.locator("[data-filter=salesPlatform]")).toHaveValue("Shopee");
  await expect(page.locator(".metric").first()).toHaveText("Rp1.349.000");
  await expect(sidebar(page)).toHaveText("Rp980.115");
  await page.locator('[data-page="dashboard"]').click();
  await drawer(page).click();
  const details = page.getByRole("dialog");
  for (const value of ["− Rp1.936.000", "− Rp375.885", "Rp980.115", "Rp2.916.115"]) await expect(details).toContainText(value);
  await details.getByRole("button", { name: "Lihat Keuangan" }).click();
  await expect(page.locator(".metric")).toHaveText(["Rp0", "Rp2.918.115", "Rp2.000", "Rp2.916.115"]);
  await page.getByRole("button", { name: "Profitabilitas" }).click();
  await expect(page.locator(".metric").last()).toHaveText("Rp980.115");
});

test("Laba konsisten di tujuh menu; periode khusus tetap dan sumber yang sama dibaca sekali", async ({ page }) => {
  await prepare(page, "dark");
  await control(page, { sale: true });
  await login(page);
  for (const [menu] of menus) {
    const state = async () => (await (await page.request.get(`${api}state`)).json()).reads as { table: string; offset: number }[];
    const before = (await state()).length;
    await page.goto(`/${menu}`);
    await expect(sidebar(page)).toHaveText("Rp-9.286.062");
    await expect(page.locator(".side-profit")).not.toContainText("Mode Demo");
    const reads = (await state()).slice(before).filter(r => !r.offset);
    for (const table of ["sales_orders", "assets", "operating_expense_entries", "marketplace_orders", "marketplace_reports"]) {
      expect(reads.filter(r => r.table === table), `${menu} / ${table}`).toHaveLength(1);
    }
    if (menu !== "penjualan") expect(reads.map(r => r.table)).not.toContain("import_examples");
  }
  await page.goto("/dashboard");
  await page.getByLabel("Filter periode").selectOption("custom");
  await page.getByLabel("Tanggal mulai").fill("2026-11-19");
  await page.getByLabel("Tanggal akhir").fill("2026-11-19");
  const net = await page.locator(".metric").last().innerText();
  expect(net).not.toBe("Rp-9.286.062");
  for (const [menu] of menus) {
    await page.goto(`/${menu}`);
    await expect(sidebar(page)).toHaveText(net);
    await expect(page.locator(".side-profit")).toContainText("19 Nov 2026 – 19 Nov 2026");
    await expect(page.getByLabel("Filter periode")).toHaveValue("custom");
    if (menu === "keuangan") {
      await page.getByRole("button", { name: "Profitabilitas" }).click();
      await expect(page.locator(".metric").last()).toHaveText(net);
    }
  }
});

test("Bisnis kosong mengabaikan data browser; campaign dummy tetap lokal per akun", async ({ page }) => {
  const key = "flocktow_stage2_10000000-0000-4000-8000-000000000099_demo_data";
  const injected = demoData();
  injected.campaigns[0].name = "Contoh lama";
  await page.addInitScript(({ key, injected }) => localStorage.setItem(key, JSON.stringify(injected)), { key, injected });
  await control(page, { empty: true, missingSettings: true });
  await prepare(page, "dark");
  await login(page);
  const expected = ["Rp0", "Rp0", "0 order", "Rp0"];
  await expect(page.locator(".metric")).toHaveText(expected);
  await expect(page.locator(".rank-row")).toHaveCount(0);
  await expect(page.locator(".side-profit")).toContainText("01 Des 2026 – 31 Des 2026");
  await expect(page.locator(".dropdown")).toHaveCount(0);
  await page.getByRole("button", { name: "Notifikasi" }).click();
  await expect(page.locator(".dropdown")).toContainText("0 pesanan belum dikirim");
  await expect(page.locator(".dropdown")).toContainText("0 SKU");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Brand Awareness" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Edit" }).click();
  await dialog.getByLabel("Spend Iklan").fill("555000");
  await dialog.getByLabel("Attributed Revenue").fill("999000000");
  await dialog.getByRole("button", { name: "Simpan" }).click();
  await expect(page.locator(".insight").last()).toContainText("Rp999.000.000");
  await page.reload();
  await expect(page.locator(".insight").last()).toContainText("Rp555.000");
  await expect(page.locator(".metric")).toHaveText(expected);
  await expect(sidebar(page)).toHaveText("Rp0");
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toContain("Contoh lama");
  await page.goto("/keuangan");
  await expect(page.locator(".metric")).toHaveText(Array(4).fill("Rp0"));
  await page.context().clearCookies();
  await login(page, member);
  await expect(page.locator(".insight").last()).toContainText("Rp1.045.000");
  await expect(page.locator(".metric")).toHaveText(expected);
  await checkBreakpoints(page);
});

test("Notifikasi, HPP historis, mutasi dan Edit Produk memakai katalog bisnis", async ({ page }) => {
  await prepare(page, "light");
  await control(page, { sale: true, stock: { qty: 1, movement: true, cost: 40000 }, lateToday: true });
  await login(page);
  await expect(page.locator(".metric").nth(1)).toHaveText("Rp25.000");
  const html = await (await page.request.get("/dashboard")).text();
  expect(html).not.toMatch(/ORD-FIXTURE|Pelanggan uji|Catatan internal stok|Nabila|Jogger Pants/);
  await page.getByRole("button", { name: "Notifikasi" }).click();
  for (const value of ["1 SKU", "1 pesanan belum dikirim", "1 catatan terlambat"]) await expect(page.locator(".dropdown")).toContainText(value);
  await page.keyboard.press("Escape");
  await page.locator(".donut-list button").last().click();
  await expect(page.locator("[data-filter=salesShip]")).toHaveValue("Belum Dikirim");
  await expect(page.locator("tbody")).toContainText("ORD-FIXTURE");
  await page.locator('[data-page="dashboard"]').click();
  await expect(page.locator("body")).toHaveClass(/light/);
  await expect(page.locator(".rank-row")).toBeVisible();
  await page.locator(".rank-row").focus();
  await page.locator(".rank-row").press("Enter");
  const dialog = page.getByRole("dialog");
  for (const value of ["Produk bisnis uji", "OWNER-001", "1 unit", "Rp40.000", "-1 · Penjualan"])
    await expect(dialog).toContainText(value);
  await dialog.getByRole("button", { name: "Edit" }).click();
  await expect(dialog).toHaveAccessibleName("Edit Produk");
  await expect(dialog.locator("#f_sku")).toHaveValue("OWNER-001");
  await page.goto("/stok?edit=PRD-01");
  await expect(page.locator(".metric")).toHaveCount(4);
  await expect(dialog).toHaveCount(0);
});

test("Unggahan sebagian dan Undo: peringatan, penyegaran lintas tab dan fokus", async ({ page }) => {
  await control(page, { empty: true, market: market.filter(r => r.kind !== "order") });
  await login(page);
  await expect(page.locator(".content")).toContainText("18 referensi menunggu pesanan");
  await expect(sidebar(page)).toHaveText("Rp0");
  await control(page, { market: market.filter(r => r.kind === "order") });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".content")).toContainText("18 pesanan belum memiliki rincian pencairan");
  await expect(page.locator(".metric").nth(2)).toHaveText("18 order");
  const notify = () => page.evaluate(() => {
    const channel = new BroadcastChannel("flocktow-sales");
    channel.postMessage("changed");
    channel.close();
  });
  await control(page, { market });
  await notify();
  await expect(sidebar(page)).toHaveText("Rp980.115");
  await expect(page.locator(".content")).not.toContainText("Data marketplace belum lengkap");
  await control(page, { market: [] });
  await notify();
  await expect(sidebar(page)).toHaveText("Rp0");
  await expect(page.locator(".metric").nth(2)).toHaveText("0 order");
});

test("Dua Owner, pencabutan, data asing dan kegagalan sumber tidak menampilkan laba demo", async ({ page, browser, baseURL }) => {
  const other = await browser.newPage({ baseURL, locale: "id-ID", timezoneId: "Asia/Jakarta" });
  try {
    await other.route("**/*", r => new URL(r.request().url()).origin === baseURL ? r.continue() : r.abort());
    await control(page, { sale: true });
    await login(page);
    await login(other, member);
    await expect(other.locator(".metric")).toHaveText(await page.locator(".metric").allTextContents());
    for (const failure of [{ duplicate: true }, { foreignAsset: true }, { incompleteSale: true }, { changingImport: true },
      { oversized: true }, { failing: true }, { membership: "revoked" }]) {
      await control(other, failure);
      await other.reload();
      await expect(other.getByRole("main").getByRole("alert")).toBeVisible();
      await expect(other.locator(".metric, .rank-row, .tbl")).toHaveCount(0);
      await expect(sidebar(other)).toHaveText("—");
    }
    await page.reload();
    await expect(sidebar(page)).toHaveText("Rp-9.286.062");
    await control(other, {});
    await other.getByRole("button", { name: "Coba lagi" }).click();
    await expect(sidebar(other)).toHaveText("Rp-9.286.062");
    for (const stock of [{ unavailable: true }, { foreign: true }, { movement: true, foreignMovement: true }]) {
      await control(other, { stock, attendanceUnavailable: true });
      await other.reload();
      await expect(other.locator(".content")).toContainText("Detail stok belum lengkap");
      await expect(sidebar(other)).toHaveText("Rp-9.286.062");
      await other.locator(".rank-row").click();
      await expect(other.getByText("Detail produk belum tersedia di Data Stok.")).toBeVisible();
      await expect(other.getByRole("dialog")).toHaveCount(0);
    }
    await control(page, { foreignAsset: true });
    await page.goto("/stok");
    await expect(page.locator(".metric")).toHaveText(["1", "12", "Rp300.000", "0"]);
    await expect(sidebar(page)).toHaveText("—");
    await expect(page.locator(".side-profit")).toContainText("Laporan belum tersedia");
  } finally { await other.close(); }
});
