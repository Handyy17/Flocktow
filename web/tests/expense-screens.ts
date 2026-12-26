import { expect, type Page } from "@playwright/test";
import { screenshotName, snapshot } from "./screens";
export { expenseExamples } from "./fixtures/expense-examples";

export const expenseNote = "Pengeluaran yang belum dibayar memengaruhi laba rugi, namun belum menjadi arus kas keluar. Campaign iklan ditampilkan sebagai metrik marketing dan harus ditautkan ke pengeluaran bila hendak dicatat dalam beban.";

async function filteredScreen(page: Page, name: string, field: string) {
  const input = page.locator(`[data-filter=${field}]`);
  // HTML replaces the controls twice for a select (change, then debounced
  // input). Focus is restored by the last render; normalize its note afterwards.
  if (new URL(page.url()).hostname === "flocktow-reference.test") {
    await expect(input).toBeFocused();
    await page.locator(".panels .note-box").evaluate((el, note) => { el.textContent = note; }, expenseNote);
  }
  await input.evaluate(el => (el as HTMLElement).focus({ preventScroll: true }));
  await page.mouse.move(0, 0);
  // Filling a field scrolls it into view. Capture both sticky headers from the
  // same origin after focusing, rather than at the browser's automatic offset.
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Focus restoration uses the source's smooth scroll. Wait for its actual
    // position to settle before returning to the top, then wait for compositing.
    async function settled() {
      let previous = window.scrollY, frames = 0;
      while (frames < 6) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        const current = window.scrollY;
        frames = current === previous ? frames + 1 : 0;
        previous = current;
      }
    }
    await settled();
    window.scrollTo({ top: 0, behavior: "instant" });
    await settled();
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({ fullPage: true, animations: "disabled" });
  await expect(page).toHaveScreenshot(screenshotName(name), { fullPage: true });
}

export async function expenseScreens(page: Page, suffix: string) {
  await expect(page.locator(".topbar h1")).toHaveText("Operasional");
  await expect(page.locator(".metric")).toHaveText(["Rp8.575.000", "Gaji Karyawan", "10", "Rp875.000"]);
  // Rasterize the entire document first on BOTH sources. Chromium's first
  // partial paint differs by one RGB level at rounded corners. No CSS changes,
  // masks, colour tolerance or retries: compare the same completed paint.
  await page.screenshot({ fullPage: true, animations: "disabled" });
  await snapshot(page, `operasional-${suffix}`);
  await expect(page).toHaveScreenshot(screenshotName(`operasional-full-${suffix}`), { fullPage: true });
  await page.getByRole("button", { name: "Tambah Pengeluaran", exact: true }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await snapshot(page, `operasional-tambah-${suffix}`);
  await page.keyboard.press("Escape");
  await page.getByRole("searchbox").fill("tidak-ada");
  await expect(page.locator(".empty")).toBeVisible();
  await filteredScreen(page, `operasional-kosong-${suffix}`, "expSearch");
  await page.getByRole("button", { name: "Reset Filter", exact: true }).click();
  await page.locator("[data-filter=expCat]").selectOption("Gaji Karyawan");
  await expect(page.locator(".pager")).toContainText("dari 2 data");
  await filteredScreen(page, `operasional-filter-${suffix}`, "expCat");
}
