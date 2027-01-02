import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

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
  await workspaceScreen(page, name);
}

// The 6C.1 full-window images include a demo profit card and a demo bell
// indicator, plus the old Workspace caption. Menu utama is covered in the
// 6F Dashboard images. Keep comparing the other pixels against the old PNGs.
// The actual Owner card has its own exact HTML screenshots in dashboard-screens.
export async function workspaceScreen(page: Page, name: string, fullPage = false) {
  const file = screenshotName(name);
  if (!Array.isArray(file) || !/^(operasional|investasi|absensi|stok|penjualan)-/.test(name)) {
    return expect(page).toHaveScreenshot(file, { fullPage, threshold: repainted.has(name) ? 0.01 : 0 });
  }
  await expect(page.locator(".side-profit .demo-label")).toHaveCount(0);
  const catalog = /^(stok|penjualan)-/.test(name);
  const profit = name.startsWith("investasi-") ? "Rp-27.320.315" : catalog ? "Rp0" : "Rp-9.311.062";
  await expect(page.locator(".side-profit strong")).toHaveText(profit);
  await expect(page.locator('[aria-label="Notifikasi"] .dot')).toHaveCount(catalog ? 1 : 0);
  await expect(page.locator(".navlabel")).toHaveText("Menu utama");
  if (file[0] !== "ui-6c1") return expect(page).toHaveScreenshot(file, { fullPage, threshold: repainted.has(name) ? 0.01 : 0 });
  const expected = await sharp(test.info().snapshotPath(...file)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { boxes, dialog } = await page.evaluate(() => {
    const card = document.querySelector(".side-profit")!.getBoundingClientRect();
    const caption = document.querySelector(".navlabel")!.getBoundingClientRect();
    const bell = document.querySelector('[aria-label="Notifikasi"]')!.getBoundingClientRect();
    // Absensi had one tab before 6G.4. The images in ui-6g4 show both.
    const tabs = document.querySelector(".tabbar")?.getBoundingClientRect();
    const element = document.querySelector('[role="dialog"]');
    const modal = element?.getBoundingClientRect();
    const radius = element ? parseFloat(getComputedStyle(element).borderBottomLeftRadius) : 0;
    // The old label added 3px to the card. Account for the 2px backdrop
    // blur (three standard deviations) only when an overlay is present.
    const blur = modal ? 6 : 0;
    return {
      boxes: [
        [caption.left - blur, caption.top - blur, caption.left + 100 + blur, caption.bottom + blur],
        [card.left - blur, card.top - 4 - blur, card.right + blur, card.bottom + blur],
        [bell.right - 15 - blur, bell.top + 6 - blur, bell.right - 7 + blur, bell.top + 14 + blur],
        ...(tabs ? [[tabs.left, tabs.top, tabs.right, tabs.bottom]] : []),
      ],
      dialog: modal && { left: modal.left, top: modal.top, bottom: modal.bottom, radius },
    };
  });
  const { width, height } = expected.info;
  const png = await page.screenshot({ fullPage, animations: "disabled", caret: "hide" });
  const actual = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(actual.info).toMatchObject({ width, height, channels: 3 });
  for (const [left, top, right, bottom] of boxes) {
    if (right <= 0 || bottom <= 0) continue;
    const start = Math.max(0, Math.floor(left)), end = Math.min(width, Math.ceil(right));
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(height, bottom); y++) {
      // A tablet dialog overlaps the sidebar. Its rounded corners still
      // show the blurred card behind it; keep comparing the opaque body.
      let stop = end;
      if (dialog && y >= Math.ceil(dialog.top) && y < Math.floor(dialog.bottom) && left < dialog.left) {
        const corner = y < dialog.top + dialog.radius || y >= dialog.bottom - 1 - dialog.radius;
        stop = Math.min(end, Math.ceil(dialog.left + (corner ? dialog.radius : 0)));
      }
      const offset = (y * width + start) * 3;
      expected.data.copy(actual.data, offset, offset, (y * width + stop) * 3);
    }
  }
  // Use Playwright's original anti-aliasing comparison on all remaining pixels.
  const image = await sharp(actual.data, { raw: { width, height, channels: 3 } }).png().toBuffer();
  expect(image).toMatchSnapshot(file, { threshold: repainted.has(name) ? 0.01 : 0, maxDiffPixels: 0 });
}

// The Host menu is fixed to the bottom of the window. Capture the page in one
// window that is tall enough, so that the menu covers nothing.
export async function hostScreen(page: Page, file: string[]) {
  const size = page.viewportSize()!;
  await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
  await expect(page).toHaveScreenshot(file);
  await page.setViewportSize(size);
}

export function screenshotName(name: string) {
  if (["reference", "branding"].includes(test.info().project.name)) return `${name}.png`;
  // The SQL fixture on 6F already had different dialog crops and rounded
  // stock buttons. Keep its pre-6G captures separate from HTML and Dashboard.
  if (test.info().project.name === "supabase" &&
      /^(riwayat-(kosong|aktif|batal)-390|csv-kolom-390|undo-konfirmasi-1024|stok-(1440|390))-/.test(name)) {
    return ["ui-6f-supabase", `${name}.png`];
  }
  if (name.startsWith("csv-kolom-")) return `${name}.png`;
  // 6G.1 shows several shifts, so these forms have their own images. 6G.4 adds
  // the Pantauan Live tab, which is visible around the other dialogs.
  if (/^absensi-(host|shift-host)-/.test(name)) return ["ui-6g", `${name}.png`];
  if (/^absensi-(koreksi|shift)-/.test(name)) return ["ui-6g4", `${name}.png`];
  const updated = /^(login-|dashboard-|menu-mobile|notifikasi|pengaturan|tambah-campaign|detail-campaign|konfirmasi-|toast-|operasional-tambah-|stok-)/.test(name);
  return [updated ? "ui-6f" : "ui-6c1", `${name}.png`];
}

// A partial repaint during hydration can leave Chromium's rounded edges off
// by 1–2 RGB levels until the next navigation. Require the original viewport
// at threshold 0. Never reload the HTML reference, a dialog or a full page.
export async function catalogScreens(page: Page, view: "stok" | "penjualan", suffix: string) {
  const name = `${view}-${suffix}`;
  if (Array.isArray(screenshotName(name))) {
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
  await workspaceScreen(page, `${view}-full-${suffix}`, true);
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
  const original = ["reference", "branding"].includes(test.info().project.name);
  for (const width of original ? [851, 850, 849] : [961, 960, 959, 841, 840, 839, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".auth-hero")).toBeVisible({ visible: !original || width > 850 });
    if (!original) {
      await expect(page.locator(".auth-screen")).toHaveCSS("display", width > 960 ? "grid" : "block");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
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
    name: ["reference", "branding"].includes(test.info().project.name) ? "Pengaturan tampilan" : "Pengaturan data contoh",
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
