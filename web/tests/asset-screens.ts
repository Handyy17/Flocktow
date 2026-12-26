import { expect, type Page } from "@playwright/test";
import { screenshotName, snapshot } from "./screens";

async function filteredScreen(page: Page, name: string) {
  // Interacting with the table scrolls sticky headers. Rasterize the full
  // page from the same origin before comparing the two viewports.
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ fullPage: true, animations: "disabled" });
  await snapshot(page, name);
}

export async function assetScreens(page: Page, suffix: string) {
  await expect(page.locator(".topbar h1")).toHaveText("Investasi & Aset");
  await expect(page.locator(".metric")).toHaveText(["Rp47.400.000", "Rp8.961.667", "7", "Rp43.263.048"]);
  await expect(page.locator(".pager")).toContainText("1–7 dari 7 data");
  await page.screenshot({ fullPage: true, animations: "disabled" });
  await snapshot(page, `investasi-${suffix}`);
  await expect(page).toHaveScreenshot(screenshotName(`investasi-full-${suffix}`), { fullPage: true });
  await page.getByRole("button", { name: "Tambah Aset", exact: true }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await snapshot(page, `investasi-tambah-${suffix}`);
  await page.keyboard.press("Escape");
  const detail = page.locator("tbody [title=Detail]").first();
  await detail.click();
  await expect(page.getByRole("dialog")).toContainText("Simulasi Jadwal Depresiasi");
  await snapshot(page, `investasi-detail-${suffix}`);
  await page.keyboard.press("Escape");
  await page.getByRole("searchbox").fill("tidak-ada");
  await expect(page.locator(".empty")).toBeVisible();
  await expect(page.getByRole("searchbox")).toBeFocused();
  await filteredScreen(page, `investasi-kosong-${suffix}`);
  await page.getByRole("button", { name: "Reset Filter", exact: true }).click();
  const category = page.locator("[data-filter=assetCat]");
  await category.focus();
  await category.selectOption("Elektronik");
  await expect(page.locator(".pager")).toContainText("1–2 dari 2 data");
  await expect(category).toBeFocused();
  await filteredScreen(page, `investasi-filter-${suffix}`);
  await page.locator("tbody [title=Edit]").first().click();
  await expect(page.getByRole("dialog")).toContainText("Edit Aset");
  await snapshot(page, `investasi-edit-${suffix}`);
}
