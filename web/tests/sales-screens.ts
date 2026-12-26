import { expect, type Page } from "@playwright/test";
import { catalogScreens, snapshot } from "./screens";

// The two synthetic orders break even after fees. On 'today' the original
// sidebar and the still demo-backed dashboard therefore have the same net.
export const salesExamples = [
  { key: "11111111-1111-4111-8111-111111111111", customer: "Toko Uji", platform: "Shopee",
    discount: 0, fee: 2000, shipStatus: "Dikirim", payStatus: "Lunas", method: "QRIS", notes: "",
    lines: [{ product: 0, qty: 1, price: 34000 }] },
  { key: "22222222-2222-4222-8222-222222222222", customer: "Pelanggan Uji", platform: "TikTok",
    discount: 1000, fee: 9000, shipStatus: "Belum Dikirim", payStatus: "Belum Lunas", method: "Transfer Bank", notes: "Pesanan uji",
    lines: [{ product: 0, qty: 2, price: 35000 }, { product: 1, qty: 1, price: 36000 }] },
];

export async function salesScreens(page: Page, suffix: string) {
  await expect(page.locator(".topbar h1")).toHaveText(["Penjualan"]);
  await expect(page.locator(".metric")).toHaveText(["Rp139.000", "Rp128.000", "Rp11.000", "7,9%"]);
  await expect(page.locator(".toast, [data-sonner-toast]")).toHaveCount(0);
  await catalogScreens(page, "penjualan", suffix);
  if (suffix !== "1440-dark") return;

  await page.getByRole("button", { name: "ORD-2222222222224222" }).click();
  await expect(page.getByRole("dialog")).toContainText("Pesanan uji");
  await snapshot(page, "penjualan-detail");
  await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".order-item")).toHaveCount(2);
  await snapshot(page, "penjualan-edit");
  await page.keyboard.press("Escape");
  await page.locator(".topbar").getByText("Tambah Penjualan").click();
  await expect(page.locator("#orderForm")).toBeVisible();
  await snapshot(page, "penjualan-tambah");
  await page.keyboard.press("Escape");
  await page.getByRole("searchbox").fill("tidak ditemukan");
  await expect(page.locator(".empty")).toBeVisible();
  await snapshot(page, "penjualan-kosong");
}
