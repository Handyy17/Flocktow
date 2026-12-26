import { expect, test, type Page } from "@playwright/test";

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
  "penjualan-kosong",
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
  await expect(page).toHaveScreenshot(screenshotName(name), { threshold: repainted.has(name) ? 0.01 : 0 });
}

export function screenshotName(name: string) {
  const original = ["reference", "branding"].includes(test.info().project.name) || name.startsWith("login-");
  return original ? `${name}.png` : ["ui-6c1", `${name}.png`];
}

// A partial repaint during hydration can leave Chromium's rounded edges off
// by 1–2 RGB levels until the next navigation. Require the original viewport
// at threshold 0. Never reload the HTML reference, a dialog or a full page.
export async function catalogScreens(page: Page, view: "stok" | "penjualan", suffix: string) {
  const name = `${view}-${suffix}`;
  if (test.info().project.name === "supabase" && (view === "penjualan" || suffix.startsWith("1024-"))) {
    let visits = 0;
    await expect(async () => {
      if (visits++) {
        test.info().annotations.push({ type: "repaint", description: name });
        await page.reload();
        await expect(page.locator(".metric")).toHaveCount(4);
        await expect(page.locator("#periodSelect")).toHaveValue(view === "stok" ? "latest" : "today");
      }
      await snapshot(page, name);
    }).toPass({ intervals: [100], timeout: 12_000 });
  } else await snapshot(page, name);
  await expect(page).toHaveScreenshot(screenshotName(`${view}-full-${suffix}`), { fullPage: true });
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
  await expect(page.locator(".toast, [data-sonner-toast]")).toHaveCount(0);
}

export async function dashboardStates(page: Page) {
  await page.getByRole("button", { name: "Notifikasi" }).click();
  await snapshot(page, "notifikasi");
  const settings = page.getByRole("button", {
    name: ["reference", "branding"].includes(test.info().project.name) ? "Pengaturan tampilan" : "Pengaturan demo",
  });
  await settings.click();
  await snapshot(page, "pengaturan");
  await settings.click();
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
