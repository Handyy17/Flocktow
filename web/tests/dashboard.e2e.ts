import { expect } from "@playwright/test";
import { demoSession, test } from "./browser";
import { checkBreakpoints, checkDashboard, dashboardStates, prepare, screenshotName, sizes, snapshot, themes } from "./screens";
import { confirmation, toastMessage } from "./feedback";

test.beforeEach(async ({ page, baseURL }) => {
  await demoSession(page, baseURL!);
});

for (const size of sizes) {
  for (const theme of themes) {
    const suffix = `${size.width}-${theme}`;
    test(`Dashboard ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await page.goto("/dashboard");
      await checkDashboard(page, theme);
      await snapshot(page, `dashboard-${suffix}`);
      await expect(page).toHaveScreenshot(screenshotName(`dashboard-full-${suffix}`), { fullPage: true });
      if (suffix === "1440-dark") {
        await dashboardStates(page);
        await page.keyboard.press("Escape");
      }
      if (suffix === "390-light") {
        await page.getByRole("button", { name: "Buka menu" }).click();
        await snapshot(page, "menu-mobile");
        await page.keyboard.press("Escape");
      }
      await page.getByRole("button", { name: "Pengaturan data contoh" }).click();
      expect(await page.locator(".topbar .dropdown").evaluate(el => el.getBoundingClientRect().left >= 0)).toBe(true);
      await page.getByRole("button", { name: "Pulihkan Data Contoh" }).click();
      const dialog = confirmation(page);
      const cancel = dialog.getByRole("button", { name: "Batal", exact: true });
      await expect(cancel).toBeFocused();
      await expect(dialog).toHaveScreenshot(screenshotName(`konfirmasi-${suffix}`));
      await page.keyboard.press("Shift+Tab");
      await expect(dialog.getByRole("button", { name: "Pulihkan Data Contoh" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Pulihkan Data Contoh" })).toBeFocused();
      await page.getByRole("button", { name: "Pulihkan Data Contoh" }).click();
      await dialog.getByRole("button", { name: "Pulihkan Data Contoh" }).click();
      const success = toastMessage(page, "success");
      await expect(success).toHaveText("Data contoh sudah dipulihkan.");
      await expect(success).toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 35)");
      const closeToast = success.getByRole("button", { name: "Tutup pemberitahuan" });
      await expect(closeToast).toHaveCSS("width", "24px");
      await expect(success).toHaveScreenshot(screenshotName(`toast-${suffix}`));
    });
  }
}

test("Batas sidebar, topbar, kartu dan formulir", async ({ page }) => {
  await page.goto("/dashboard");
  await checkBreakpoints(page);
});

test("Periode, tren kosong, tema dan pemulihan preferensi", async ({ page }) => {
  await prepare(page, "dark");
  await page.goto("/dashboard");
  const period = page.locator("#periodSelect");
  const chart = page.locator(".chart-svg");
  await expect(chart.locator("circle")).toHaveCount(28);
  await page.getByRole("button", { name: "Aktifkan tema terang" }).click();
  await expect(page.locator("body")).toHaveClass(/light/);
  for (const value of ["today", "week", "month"]) {
    await period.selectOption(value);
    await expect(page.locator(".metric").first()).toHaveText("Rp0");
    for (const aggregation of ["mingguan", "bulanan", "harian"]) {
      await page.locator("#aggSelect").selectOption(aggregation);
      await expect(chart.locator("circle")).toHaveCount(4);
      await expect(chart.locator("title").first()).toContainText("Rp0");
    }
  }
  await period.selectOption("custom");
  await page.locator("#customStart").fill("2026-12-02");
  const warning = toastMessage(page, "warning");
  await expect(warning).toHaveText("Tanggal awal tidak boleh melebihi tanggal akhir.");
  await page.locator("#customStart").fill("2026-12-03");
  await expect(warning).toHaveCount(1);
  await warning.getByRole("button", { name: "Tutup pemberitahuan" }).click();
  await expect(warning).toHaveCount(0);
  await expect(page.locator("#customStart")).toHaveValue("2026-12-03");
  await page.locator("#customStart").fill("2026-12-02");
  await expect(page.locator("#customStart")).toHaveValue("2026-12-02");
  await page.locator("#customEnd").fill("2026-12-05");
  await expect(page.locator(".side-profit")).toContainText("02 Des 2026 – 05 Des 2026");
  await page.locator("#customStart").fill("2026-10-01");
  await page.locator("#customEnd").fill("2026-10-31");
  await expect(page.locator(".metric").nth(2)).toHaveText("25 order");
  await page.reload();
  await expect(period).toHaveValue("custom");
  await expect(page.locator(".metric").nth(2)).toHaveText("25 order");
  await expect(page.locator("body")).toHaveClass(/light/);
  await period.selectOption("latest");
  await page.locator("#aggSelect").selectOption("bulanan");
  await expect(chart.locator("circle")).toHaveCount(2);
  await expect(chart.locator("title").first()).toContainText("11/26 · Revenue: Rp7.064.000");
});

test("Peringkat dan drawer memakai katalog demo yang sama", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Revenue", exact: true }).click();
  await expect(page.locator(".tabbar .active")).toHaveText("Revenue");
  const first = page.locator(".rank-row").first();
  await first.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Detail Produk Jogger Pants" });
  await expect(dialog).toContainText("FLK-1012");
  await expect(dialog).toContainText("Penjualan");
  await expect(dialog).toHaveCSS("width", "550px");
  await page.keyboard.press("Escape");
  await expect(first).toBeFocused();
});

test("Filter, urutan, fokus dan perubahan metrik campaign lokal", async ({ page }) => {
  await prepare(page, "light");
  await page.goto("/dashboard");
  await page.getByLabel("Semua platform iklan").selectOption("Shopee Ads");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("Semua status").selectOption("Ditunda");
  await page.getByRole("button", { name: "Reset Filter" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("columnheader", { name: "Campaign" }).click();
  await expect(page.locator("tbody tr").first()).toContainText("Brand Awareness");
  const add = page.getByRole("button", { name: "Tambah Campaign" });
  await add.click();
  const dialog = page.getByRole("dialog");
  const save = dialog.getByRole("button", { name: "Simpan" });
  await expect(dialog).toHaveCSS("width", "680px");
  await expect(page.getByLabel("Tutup dialog")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(save).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Tutup dialog")).toBeFocused();
  await dialog.getByRole("button", { name: "Batal" }).click();
  await expect(add).toBeFocused();
  await add.click();
  await page.getByLabel("Nama Campaign").fill("Kampanye lokal");
  await page.getByLabel("Tanggal Akhir").fill("2026-11-30");
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText("Periksa nama, tanggal campaign");
  await page.getByLabel("Tanggal Mulai").fill("2026-11-01");
  await page.getByLabel("Spend Iklan").fill("25000");
  await page.getByLabel("Attributed Revenue").fill("75000");
  await save.click();
  const row = page.locator("tbody tr").filter({ hasText: "Kampanye lokal" });
  await expect(row).toContainText("3.00×");
  await page.reload();
  await row.getByRole("button", { name: "Kampanye lokal" }).click();
  await dialog.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Clicks").fill("1234");
  await save.click();
  await expect(row).toContainText("1.234");
  await row.getByTitle("Hapus").click();
  await confirmation(page).getByRole("button", { name: "Batal", exact: true }).click();
  await expect(row).toBeVisible();
  await row.getByTitle("Hapus").click();
  await confirmation(page).getByRole("button", { name: "Hapus Campaign" }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "Input Metrik" }).click();
  await expect(dialog).toHaveAccessibleName("Input Metrik Marketing");
  await page.keyboard.press("Escape");
  await expect(page.locator(".metric").first()).toHaveText("Rp7.064.000");
});

test("Reset demo hanya memengaruhi data Tahap 1 di profil uji", async ({ page }) => {
  const key = "flocktow_business_dashboard_v1_user_synthetic";
  await page.goto("/dashboard");
  await page.evaluate(name => {
    localStorage.setItem(name, "data uji terpisah");
    localStorage.setItem("flocktow_stage1_campaigns", "[]");
    localStorage.setItem("flocktow_theme", "light");
    localStorage.setItem("flocktow_period", "week");
  }, key);
  await page.goto("/penjualan");
  await page.locator('[data-page="dashboard"]').click();
  await expect(page.locator("#periodSelect")).toHaveValue("week");
  await expect(page.locator("body")).toHaveClass(/light/);
  await page.getByLabel("Semua status").selectOption("Ditunda");
  await page.getByRole("button", { name: "Pengaturan data contoh" }).click();
  await page.getByRole("button", { name: "Pulihkan Data Contoh" }).click();
  await confirmation(page).getByRole("button", { name: "Pulihkan Data Contoh" }).click();
  await expect(page.locator("#periodSelect")).toHaveValue("latest");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.locator("body")).toHaveClass(/light/);
  expect(await page.evaluate(name => localStorage.getItem(name), key)).toBe("data uji terpisah");
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual([key, "flocktow_period", "flocktow_theme"]);
});
