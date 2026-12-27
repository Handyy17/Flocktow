import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { screenshotName } from "./screens";

export function importFiles() {
  const examples = {
    "Shopee_Income.sudah-dilepas_20261201-20261219.xlsx": "6fdc0c5136a9ff5528d3e39ec0ba274eb2bde233893e81d9618ce7e175b5fb56",
    "Shopee_Order.all_20261201-20261219.xlsx": "22ec38d330891b9f844f110ec63b1a73ee2fd9dab233aba4d0991d616a2c2662",
    "TikTokShop_income_20261219220000.xlsx": "00aabce46f8a2c43461ce5b4477dcd446ec7b5c97b6de30ed1c335bed9c667a0",
    "TikTokShop_OrderSKUList_20261219.xlsx": "8b42b57ee1096716cf0a9dc9cc35e79c9bee0b978e4e609dad109aea0c41c555",
  };
  return Object.entries(examples).map(([name, digest]) => {
    const file = resolve("../backup/example-csv", name);
    expect(createHash("sha256").update(readFileSync(file)).digest("hex")).toBe(digest);
    return file;
  });
}

// The storage notice differs between browser-only HTML and the local SQL test.
// Compare the controls, the loaded dialog and the financial preview separately.
export async function importScreens(page: Page, suffix: string) {
  await page.getByRole("button", { name: "Smart Import", exact: true }).click();
  await page.mouse.move(0, 0);
  await expect(page.locator("#siConfirm")).toBeDisabled();
  await expect(page.locator("#siDrop")).toHaveScreenshot(`impor-pilih-${suffix}.png`);
  await page.locator("#siFiles").setInputFiles(importFiles());
  await expect(page.locator("#siConfirm")).toBeEnabled();
  await expect(page.locator(".siStats")).toContainText("Rp980.115");
  await expect(page.locator(".siSheet")).toHaveCount(10);
  await expect(page.locator(".siSheet.skipped")).toHaveCount(5);
  await expect(page.getByRole("dialog")).toHaveScreenshot(screenshotName(`impor-modal-${suffix}`));
  await expect(page.locator(".siStats")).toHaveScreenshot(`impor-hasil-${suffix}.png`);
  if (suffix === "1440-dark") {
    const detail = page.locator(".siSheet details").first();
    await detail.locator("summary").click();
    await page.mouse.move(0, 0);
    await expect(detail.locator(".siGrid")).toHaveScreenshot("impor-pemetaan.png");
    await detail.locator('[data-map="id"]').selectOption("-1");
    await expect(page.locator("#siConfirm")).toBeDisabled();
    await expect(page.locator(".siProblem:not(.advice)").first()).toHaveScreenshot("impor-validasi.png");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Smart Import", exact: true }).click();
    await page.locator("#siFiles").setInputFiles({ name: "Shopee.csv", mimeType: "text/csv",
      buffer: Buffer.from("No. Pesanan,Tanggal,Status,SKU,Jumlah,Harga Unit\nTES-01,2026-12-01,Selesai,00098,2,35000") });
    await page.mouse.move(0, 0);
    await expect(page.locator(".siCosts")).toHaveScreenshot("impor-hpp.png");
    await page.locator("[data-cost]").fill("15000");
    await expect(page.locator("#siConfirm")).toBeEnabled();
    await expect(page.locator(".modal-foot")).toHaveScreenshot(screenshotName("impor-konfirmasi"));
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
