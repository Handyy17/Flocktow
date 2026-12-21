import { expect, type Page } from "@playwright/test";

export const account = { email: "owner@example.invalid", password: "demo-flocktow" };
export const sizes = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
];
export const themes = ["dark", "light"] as const;
export type Theme = (typeof themes)[number];

// Repainting antialiased edges in Chromium shifted individual RGB channels by 1
// in these states. Keep the initial viewports and full pages at threshold 0.
const repainted = new Set([
  "login-gagal", "notifikasi", "pengaturan", "dashboard-kosong", "tambah-campaign", "detail-campaign", "stok-kosong",
]);

export async function prepare(page: Page, theme: Theme) {
  await page.clock.setFixedTime(new Date("2026-12-19T12:00:00+07:00"));
  await page.addInitScript((value) => {
    if (!localStorage.getItem("flocktow_theme")) localStorage.setItem("flocktow_theme", value);
    if (!localStorage.getItem("flocktow_period")) localStorage.setItem("flocktow_period", "latest");
  }, theme);
}

export async function snapshot(page: Page, name: string) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo({ top: 0, behavior: "instant" })));
  await expect(page).toHaveScreenshot(`${name}.png`, { threshold: repainted.has(name) ? 0.01 : 0 });
}

export async function checkBreakpoints(page: Page) {
  const header = page.locator(".topbar");
  for (const width of [1331, 1330, 1329, 1081, 1080, 1079, 761, 760, 759]) {
    await page.setViewportSize({ width, height: 900 });
    const mobile = width <= 760;
    await expect(header).toHaveCSS("position", mobile ? "static" : "sticky");
    await expect(page.locator(".mobilemenu")).toBeVisible({ visible: mobile });
    await expect(page.locator(".sidebar")).toHaveCSS("width", mobile ? "280px" : width > 1330 ? "250px" : "226px");
    const cols = await page.locator(".kpis").evaluate(e => getComputedStyle(e).gridTemplateColumns.split(" ").length);
    expect(cols).toBe(width > 1080 ? 4 : 2);
  }
  await page.getByRole("button", { name: "Tambah Campaign" }).click();
  for (const width of [421, 420, 419]) {
    await page.setViewportSize({ width, height: 844 });
    const cols = await page.locator(".form-grid").evaluate(e => getComputedStyle(e).gridTemplateColumns.split(" ").length);
    expect(cols).toBe(width > 420 ? 2 : 1);
  }
}

export async function checkLoginBreakpoints(page: Page) {
  for (const width of [851, 850, 849]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".auth-hero")).toBeVisible({ visible: width > 850 });
  }
}

export async function checkDashboard(page: Page, theme: Theme) {
  await expect(page.locator(".navitem")).toHaveText([
    "Dashboard", "Penjualan", "Operasional", "Investasi & Aset", "Data Stok",
    "Pemasukan & Pengeluaran", "Absensi Host",
  ]);
  await expect(page.locator(".metric")).toHaveText([
    "Rp7.064.000", "Rp3.245.000", "26 order", "Rp-6.213.062",
  ]);
  await expect(page.locator("body")).toHaveClass(theme === "light" ? /\blight\b/ : /^(?!.*\blight\b)/);
  await expect(page.locator(".toast")).toHaveCount(0);
}

export async function dashboardStates(page: Page) {
  await page.getByRole("button", { name: "Notifikasi" }).click();
  await snapshot(page, "notifikasi");
  await page.getByRole("button", { name: "Pengaturan tampilan" }).click();
  await snapshot(page, "pengaturan");
  await page.getByRole("button", { name: "Pengaturan tampilan" }).click();
  await page.locator("#periodSelect").selectOption("today");
  await expect(page.locator(".empty").first()).toBeVisible();
  await snapshot(page, "dashboard-kosong");
  await page.locator("#periodSelect").selectOption("latest");
  await page.getByRole("button", { name: "Tambah Campaign" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await snapshot(page, "tambah-campaign");
  await page.keyboard.press("Escape");
  await page.locator('tbody [data-action="detail"]').first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await snapshot(page, "detail-campaign");
}
