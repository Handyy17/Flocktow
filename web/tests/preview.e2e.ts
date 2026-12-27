import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { expect } from "@playwright/test";
import { demoSession, test } from "./browser";
import { checkDashboard, prepare } from "./screens";
import { waitForStock } from "./stock-screens";

// Only the four audited synthetic workbooks may be selected. This exercises
// the original HTML importer and the React dashboard's demo data boundary.
const examples = {
  "Shopee_Income.sudah-dilepas_20261201-20261219.xlsx": "6fdc0c5136a9ff5528d3e39ec0ba274eb2bde233893e81d9618ce7e175b5fb56",
  "Shopee_Order.all_20261201-20261219.xlsx": "22ec38d330891b9f844f110ec63b1a73ee2fd9dab233aba4d0991d616a2c2662",
  "TikTokShop_income_20261219220000.xlsx": "00aabce46f8a2c43461ce5b4477dcd446ec7b5c97b6de30ed1c335bed9c667a0",
  "TikTokShop_OrderSKUList_20261219.xlsx": "8b42b57ee1096716cf0a9dc9cc35e79c9bee0b978e4e609dad109aea0c41c555",
};

test("Perubahan campaign tetap tersimpan saat impor dan Undo di pratinjau HTML", async ({ page, baseURL }) => {
  const files = Object.entries(examples).map(([name, hash]) => {
    const file = resolve("../backup/example-csv", name);
    expect(createHash("sha256").update(readFileSync(file)).digest("hex")).toBe(hash);
    return file;
  });
  await demoSession(page, baseURL!);
  await prepare(page, "dark");
  await page.goto("/dashboard");
  await page.locator("tbody tr").first().getByTitle("Edit").click();
  await page.getByLabel("Nama Campaign").fill("Campaign sebelum impor");
  await page.getByRole("button", { name: "Simpan" }).click();
  const campaign = page.getByRole("button", { name: "Campaign sebelum impor" });
  await expect(campaign).toBeVisible();
  await page.getByRole("button", { name: "Lihat Penjualan" }).click();
  await expect(page.locator("h1")).toHaveText("Penjualan");
  const data = () => page.evaluate(() => JSON.parse(localStorage.getItem("flocktow_stage1_demo_data")!));
  const before = await data();
  await page.getByRole("button", { name: "Smart Import" }).click();
  await expect(page.getByRole("dialog")).toHaveCSS("width", "1000px");
  await expect(page.getByRole("dialog")).toContainText("Perubahan hanya tersimpan di browser ini.");
  await page.locator("#siFiles").setInputFiles(files);
  await expect(page.locator("#siConfirm")).toBeEnabled();
  await expect(page.locator(".siStats")).toContainText("Rp980.115");
  expect(await data()).toEqual(before);
  await page.locator("#siConfirm").click();
  await expect(page.locator(".siSummary")).toContainText("24 pesanan");
  const imported = await data();
  expect(imported.smart.ledger).toHaveLength(19);
  expect(imported.products).toEqual(before.products);
  expect(imported.movements).toEqual(before.movements);
  const profit = await page.locator(".side-profit .num").innerText();
  await page.reload();
  await expect(page.locator("#periodSelect")).toHaveValue("custom");
  await page.locator('[data-page="stok"]').click();
  await waitForStock(page);
  await expect(page.locator(".side-profit .num")).toHaveText(profit);
  await page.locator('[data-page="dashboard"]').click();
  await expect(page.locator("#periodSelect")).toHaveValue("custom");
  await expect(page.locator(".metric").nth(0)).toHaveText("Rp3.292.000");
  await expect(page.locator(".metric").nth(1)).toHaveText("Rp1.356.000");
  await expect(page.locator(".metric").nth(2)).toHaveText("18 order");
  await expect(page.locator(".metric").nth(3)).toHaveText(profit);
  await page.getByRole("button", { name: "Lihat Penjualan" }).click();
  await page.getByRole("button", { name: "Riwayat Import" }).click();
  await expect(page.getByRole("dialog")).toContainText("Data contoh Desember 2026");
  await expect(page.getByRole("dialog")).not.toContainText(/dummy|Supabase/i);
  await page.locator('[data-action="undoImport"]').click();
  await page.locator('[data-action="confirmUndo"]').click();
  await expect(page.locator(".toast")).toContainText("Undo berhasil");
  const { importHistory, ...restored } = await data();
  expect(importHistory[0].undone).toBeTruthy();
  expect(restored).toEqual(before);
  await page.reload();
  await expect(page.locator("#periodSelect")).toHaveValue("latest");
  await page.locator('[data-page="dashboard"]').click();
  await checkDashboard(page, "dark");
  await expect(campaign).toBeVisible();
});
