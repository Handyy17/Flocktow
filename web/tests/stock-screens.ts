import { expect, type Page } from "@playwright/test";
import { snapshot } from "./screens";

// Values shown by the original HTML. The local Supabase test reads its own
// rows from PostgreSQL (supabase/seed.sql), without intercepting data calls.
const product = {
  id: "30000000-0000-4000-8000-000000000001", sku: "FLK-0001", barcode: "001234",
  name: "Basic Tee", variant: "M / Hitam", size: "M", color: "Hitam", category: "T-Shirt",
  location: "Gudang A", stock_qty: 12, min_stock: 5, cost_price: 32000, selling_price: 53000, is_active: true,
};
export const inventoryRows = {
  products: [
    product,
    { ...product, id: "30000000-0000-4000-8000-000000000002", sku: "FLK-0002", barcode: "001235",
      name: "Basic Tee", size: "L", variant: "L / Hitam", stock_qty: 3, location: "Etalase" },
    { ...product, id: "30000000-0000-4000-8000-000000000003", sku: "FLK-0003", barcode: null,
      name: "Hoodie", size: "XL", variant: "XL / Hitam", category: "Outerwear", stock_qty: 0,
      cost_price: 58000, selling_price: 110000 },
  ],
  stock_movements: [
    { id: "m3", product_id: product.id, created_at: "2026-12-19T10:00:00+07:00", movement_type: "stock_in",
      qty_delta: 2, before_qty: 10, after_qty: 12, reference: "IN-001", note: "Stok masuk dari pemasok" },
    { id: "m2", product_id: "30000000-0000-4000-8000-000000000002", created_at: "2026-12-18T09:15:00+07:00",
      movement_type: "opening", qty_delta: 3, before_qty: 0, after_qty: 3, reference: "OPENING", note: "Stok awal produk" },
    { id: "m1", product_id: product.id, created_at: "2026-12-18T09:00:00+07:00", movement_type: "opening",
      qty_delta: 10, before_qty: 0, after_qty: 10, reference: "OPENING", note: "Stok awal produk" },
  ],
};

export async function waitForStock(page: Page, unavailable = false) {
  const content = unavailable ? page.getByRole("main").getByRole("alert")
    : page.getByRole("heading", { name: "Master Data Stok" });
  await expect(content).toBeVisible();
  // Streaming can briefly leave the previous shell hidden in the DOM.
  // The list assertion retries until there is exactly one title.
  await expect(page.locator(".topbar h1")).toHaveText(["Data Stok"]);
}

export async function stockScreens(page: Page, suffix: string) {
  await waitForStock(page);
  await expect(page.locator(".metric")).toHaveText(["3", "15", "Rp480.000", "2"]);
  await expect(page.locator(".toast")).toHaveCount(0);
  await snapshot(page, `stok-${suffix}`);
  await expect(page).toHaveScreenshot(`stok-full-${suffix}.png`, { fullPage: true });
  if (suffix !== "1440-dark") return;

  const row = page.locator(".tbl").first().locator("tbody tr").first();
  for (const [button, name] of [["detail", "detail"], ["edit", "edit"], ["stockAdjust", "mutasi"]]) {
    await row.locator(`[data-action="${button}"]`).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await snapshot(page, `stok-${name}`);
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "Tambah Produk", exact: true }).first().click();
  await snapshot(page, "stok-tambah");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Scan Barcode" }).click();
  await page.getByRole("button", { name: "Simulasikan Scan" }).click();
  await expect(page.locator("#scanResult")).toContainText("FLK-0001");
  await snapshot(page, "stok-scan");
  await page.keyboard.press("Escape");
  await page.getByRole("searchbox").fill("tidak ditemukan");
  await expect(page.locator(".empty")).toBeVisible();
  await snapshot(page, "stok-kosong");
}
