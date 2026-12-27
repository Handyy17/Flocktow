import { expect } from "@playwright/test";
import { demoSession, signIn, test } from "./browser";
import { checkDashboard, prepare } from "./screens";
import { waitForStock } from "./stock-screens";
import { menus, primaryActionLabels } from "../src/lib/navigation";

test("Data Stok dan lima pratinjau dibatasi ke sesi dan sumber lokal", async ({ page, baseURL }) => {
  await prepare(page, "dark");
  await page.goto("/penjualan");
  await expect(page).toHaveURL(/\/login\?next=penjualan$/);
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Penjualan");
  await expect(page.getByRole("button", { name: "Smart Import", exact: true })).toBeVisible();
  await page.locator('[data-page="dashboard"]').click();
  for (const [slug, label] of menus.slice(1)) {
    await expect(page).toHaveURL(`${baseURL}/dashboard`);
    const response = page.waitForResponse(`${baseURL}/${slug}`);
    await page.locator(`.navitem[data-page="${slug}"]`).click();
    const html = await response;
    expect(html.ok()).toBeTruthy();
    if (slug === "stok") {
      expect(html.headers()["cache-control"]).toContain("no-store");
      await waitForStock(page);
    } else expect(html.headers()["content-security-policy"]).toContain("connect-src 'none'");
    expect(await html.text()).not.toMatch(/supabase\.co|sb_publishable_|cdn\.jsdelivr|authClient|flocktow_business_dashboard_v1/);
    await expect(page.locator(".navitem.active")).toHaveText(label);
    await expect(page.locator("h1")).toHaveText(label);
    await expect(page.locator(".content")).not.toBeEmpty();
    await expect(page.locator(".profile .iconbtn")).toHaveCount(1);
    const primary = page.getByRole("button", { name: primaryActionLabels[slug], exact: true });
    await expect(primary).toHaveCount(1);
    await expect(page.locator(".topbar").getByRole("button", { name: primaryActionLabels[slug], exact: true })).toBeVisible();
    if (slug === "absensi") {
      await expect(page.getByText("Dashboard Admin", { exact: true })).toBeVisible();
      await expect(page.getByText("Mode Host", { exact: true })).toHaveCount(0);
    }
    await page.locator('[data-page="dashboard"]').click();
  }
  await checkDashboard(page, "dark");
});

test("Hash lama sebelum dan sesudah login, menu seluler, logout dari pratinjau", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#penjualan");
  await signIn(page);
  await expect(page).toHaveURL(/\/penjualan$/);
  await page.evaluate(() => { location.hash = "#dashboard"; });
  await expect(page).toHaveURL(/\/dashboard$/);
  const menu = page.getByRole("button", { name: "Buka menu" });
  await menu.click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(page.locator("#sidebar")).not.toHaveClass(/open/);
  await menu.click();
  await page.locator('.navitem[data-page="investasi"]').click();
  await expect(page).toHaveURL(/\/investasi$/);
  await page.goto("/dashboard#operasional");
  await expect(page).toHaveURL(/\/operasional$/);
  await page.getByRole("button", { name: "Aktifkan tema terang" }).click();
  await expect(page.locator("body")).toHaveClass(/light/);
  await expect(page.getByRole("button", { name: "Aktifkan tema gelap" })).toBeFocused();
  await menu.click();
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page.getByRole("status")).toHaveText("Anda telah keluar dari akun.");
  await page.goto("/stok");
  await expect(page).toHaveURL(/\/login\?next=stok$/);
});

test("Dashboard menuju daftar terfilter, pencarian, pagination, dan kembali", async ({ page, baseURL }) => {
  await demoSession(page, baseURL!);
  await prepare(page, "dark");
  await page.goto("/dashboard");
  await page.locator(".bar-button").filter({ hasText: "Shopee" }).click();
  await expect(page.locator('[data-filter="salesPlatform"]')).toHaveValue("Shopee");
  await expect(page.locator(".pager")).toContainText("dari 5 data");
  await page.locator('[data-page="dashboard"]').click();
  await page.locator(".donut-list button").last().click();
  await expect(page.locator('[data-filter="salesShip"]')).toHaveValue("Belum Dikirim");
  await expect(page.locator(".pager")).toContainText("dari 6 data");
  await page.locator('[data-page="dashboard"]').click();
  await page.getByRole("button", { name: "Lihat Penjualan" }).click();
  await expect(page.locator(".pager")).toContainText("dari 26 data");
  await page.getByRole("button", { name: "Berikutnya" }).click();
  await expect(page.locator(".pager")).toContainText("11–20");
  await page.locator('[data-filter="salesSearch"]').fill("FLK-2611-001");
  await expect(page.locator(".pager")).toContainText("dari 1 data");
  await page.getByRole("button", { name: "FLK-2611-001" }).click();
  await expect(page.getByRole("dialog")).toContainText("FLK-2611-001");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator('[data-page="dashboard"]').click();
  await checkDashboard(page, "dark");
});

test("Detail produk mengarah ke pratinjau stok baca-saja", async ({ page, baseURL }) => {
  await demoSession(page, baseURL!);
  await page.goto("/dashboard");
  await page.locator(".rank-row").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Edit Produk");
  await expect(page.locator("#f_sku")).toHaveValue("FLK-1012");
  const before = await page.evaluate(() => localStorage.getItem("flocktow_stage1_demo_data"));
  await page.locator("#f_name").fill("Tidak disimpan");
  await page.getByRole("button", { name: "Simpan" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Stok contoh hanya dapat dilihat.");
  expect(await page.evaluate(() => localStorage.getItem("flocktow_stage1_demo_data"))).toBe(before);
});

test("Pagination tabel stok kembali ke halaman pertama saat filter berubah", async ({ page, baseURL }) => {
  await demoSession(page, baseURL!);
  await page.goto("/stok");
  await expect(page.locator(".pager")).toContainText("1–10 dari 18 data");
  await page.getByRole("button", { name: "Berikutnya" }).click();
  await expect(page.locator(".pager")).toContainText("11–18 dari 18 data");
  await page.getByRole("searchbox").fill("FLK-1001");
  await expect(page.locator(".pager")).toContainText("1–1 dari 1 data");
  await expect(page.getByRole("button", { name: "Sebelumnya" })).toBeDisabled();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator(".pager")).toContainText("1–10 dari 18 data");
});
