import { expect, type Locator, type Page } from "@playwright/test";
import { screenshotName, sizes, themes } from "./screens";

export const history = (page: Page) => page.getByRole("button", { name: "Riwayat Import", exact: true }).click();
const smart = (page: Page) => page.getByRole("button", { name: "Smart Import", exact: true }).click();
const file = (name: string, text: string) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });

export async function emptyHistoryScreens(page: Page, suffix: string) {
  await history(page);
  await page.mouse.move(0, 0);
  await expect(page.locator(".ihEmpty")).toHaveScreenshot(screenshotName(`riwayat-kosong-${suffix}`));
  await page.locator("#si").getByRole("button", { name: "Smart Import" }).click();
  await page.getByRole("button", { name: "CSV Flocktow" }).click();
  await expect(page.locator("#importConfirm")).toBeDisabled();
  await page.locator("#csvFile").setInputFiles(file("flocktow.csv",
    "No Order,Tanggal,Customer,Platform,SKU,Qty,Harga Unit\nCSV-01,19/12/2026,Contoh,Offline,FLK-1002,1,60000"));
  const original = new URL(page.url()).hostname === "flocktow-reference.test";
  await expect(page.locator("#importPreview")).toContainText(original ? "Tidak ditemukan error validasi." : "Data siap diimpor.");
  await expect(page.locator("#importConfirm")).toBeEnabled();
  await page.mouse.move(0, 0);
  await expect(page.locator("#importPreview .grid")).toHaveScreenshot(screenshotName(`csv-kolom-${suffix}`));
  await page.keyboard.press("Escape");
}

// Database timestamps come from PostgreSQL. Freeze only the presentation of
// the minute stamp in visual tests. Other integration tests check real dates.
export async function fixedHistoryClock(page: Page) {
  await page.addInitScript(() => {
    const format = Date.prototype.toLocaleString;
    Date.prototype.toLocaleString = function (locale?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
      const time = options?.day === "numeric" && options?.hour === "2-digit" && options?.minute === "2-digit"
        ? new Date("2026-12-19T12:00:00+07:00") : this;
      return format.call(time, locale, options);
    };
  });
}

export async function historyScreens(page: Page, suffix?: string) {
  // SQL history persists across browser profiles. Check all sizes/themes at
  // each step, preserving the same number of cards as the original HTML.
  async function compare(target: Locator, name: string) {
    if (suffix) return expect(target).toHaveScreenshot(`${name}-${suffix}.png`);
    for (const size of sizes) {
      await page.setViewportSize(size);
      for (const theme of themes) {
        await page.evaluate(value => {
          localStorage.setItem("flocktow_theme", value);
          window.dispatchEvent(new Event("storage"));
        }, theme);
        await expect(page.locator("body")).toHaveClass(theme === "light" ? /\blight\b/ : /^(?!.*\blight\b)/);
        // Continue to Undo when a visual assertion fails, so later tests start clean.
        await expect.soft(target).toHaveScreenshot(screenshotName(`${name}-${size.width}-${theme}`));
      }
    }
    await page.setViewportSize(sizes[0]);
  }
  const entry = page.locator(".ihEntry");
  const confirm = page.locator('[data-action="confirmUndo"]');
  async function submit(price: number) {
    await smart(page);
    await page.locator("#siFiles").setInputFiles(file("Shopee.csv",
      `No. Pesanan,Tanggal,Status,SKU,Jumlah,Harga Unit\nHIST-01,2026-12-01,Selesai,FLK-1001,1,${price}`));
    await page.locator("#siConfirm").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await history(page);
    await expect(entry.first()).toContainText("Tersimpan");
    await page.mouse.move(0, 0);
  }
  async function undo(index: number) {
    await entry.nth(index).getByText("Undo Import").click();
    await expect(page.locator(".ihImpact")).toBeVisible();
    await page.mouse.move(0, 0);
  }
  await submit(50000);
  await compare(entry.first(), "riwayat-aktif");
  if (!suffix) {
    for (const width of [541, 540, 539]) {
      await page.setViewportSize({ width, height: 820 });
      await expect(entry.first()).toHaveCSS("padding-left", width > 540 ? "15px" : "12px");
    }
    await page.setViewportSize(sizes[0]);
  }
  await entry.first().getByText("1 file sumber").click();
  await entry.first().getByText("Nomor transaksi (1)").click();
  await expect(entry.first()).toContainText("SP-HIST-01");
  await expect(entry.first()).toContainText("Shopee.csv");
  await undo(0);
  await compare(page.locator("#si"), "undo-dampak");
  await page.locator(".modal-foot").getByText("Batal").click();
  await expect(entry.first()).toContainText("Tersimpan");
  await page.keyboard.press("Escape");
  await submit(60000);
  await undo(1);
  await expect(confirm).toHaveCount(0);
  await compare(page.locator("#si"), "undo-konflik");
  await page.locator(".modal-foot").getByText("Kembali").click();
  await undo(0);
  await expect(page.locator(".ihImpact")).toContainText("Pulihkan 1 pesanan");
  await compare(page.locator(".modal-foot"), "undo-konfirmasi");
  await confirm.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".metric").first()).toHaveText("Rp50.000");
  await history(page);
  await expect(entry.first()).toContainText("Dibatalkan pada");
  await page.mouse.move(0, 0);
  await compare(entry.first(), "riwayat-batal");
  await undo(1);
  await confirm.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
