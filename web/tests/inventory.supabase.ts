import { expect, type Page } from "@playwright/test";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { browserClient } from "../src/lib/supabase/browser";
import { configuration } from "../src/lib/supabase/config";
import { demoSession, test } from "./browser";
import { prepare, sizes, themes } from "./screens";
import { stockScreens, waitForStock } from "./stock-screens";
import { confirmation, toastMessage } from "./feedback";

const password = "flocktow-local-2";
const businessA = "20000000-0000-4000-8000-000000000001";
const businessB = "20000000-0000-4000-8000-000000000002";
const productA = "30000000-0000-4000-8000-000000000001";

async function api(user: "owner" | "other") {
  const settings = configuration();
  if (settings.mode !== "supabase") throw Error("Supabase uji diperlukan.");
  const client = browserClient(settings.url, settings.key);
  const { error } = await client.auth.signInWithPassword({ email: `${user}@example.invalid`, password });
  expect(error).toBeNull();
  const businesses = await client.from("businesses").select("id");
  expect(businesses.data).toEqual([{ id: user === "owner" ? businessA : businessB }]);
  return client;
}

async function login(page: Page, user = "owner") {
  await page.goto("/login");
  await page.locator("#flocktowEmail").fill(`${user}@example.invalid`);
  await page.locator("#flocktowPassword").fill(password);
  await page.locator("#authSubmit").click();
  await expect(page.locator(".auth-signed-user")).toHaveText(`${user}@example.invalid`);
  await page.mouse.move(0, 0);
  await page.goto("/stok");
  await waitForStock(page, user === "empty");
}

test("Sesi Auth bertahan saat reload, cookie demo ditolak, logout menghapus sesi", async ({ page, baseURL }) => {
  await demoSession(page, baseURL!);
  await page.goto("/stok");
  await expect(page).toHaveURL(/\/login\?next=stok$/);
  await page.locator("#flocktowEmail").fill("owner@example.invalid");
  await page.locator("#flocktowPassword").fill("demo-flocktow");
  await page.locator("#authSubmit").click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Email atau kata sandi salah");
  await page.locator("#flocktowPassword").fill(password);
  await page.locator("#authSubmit").click();
  await waitForStock(page);
  const cookies = await page.context().cookies();
  expect(cookies.some(c => c.name.startsWith("flocktow_stage2_") && c.httpOnly && c.expires > 0)).toBe(true);
  expect(cookies.some(c => c.name === "flocktow_stage1_demo")).toBe(false);
  await page.reload();
  await waitForStock(page);
  await expect(page.getByText("FLK-0001", { exact: true })).toBeVisible();
  await expect(page.locator(".auth-signed-user")).toHaveText("owner@example.invalid");
  await page.getByRole("button", { name: "Keluar" }).click();
  await confirmation(page).getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Anda telah keluar dari akun.");
  expect((await page.context().cookies()).some(c => c.name.startsWith("flocktow_stage2_"))).toBe(false);
  await page.goto("/stok");
  await expect(page).toHaveURL(/\/login\?next=stok$/);
});

for (const size of sizes) {
  for (const theme of themes) {
    const suffix = `${size.width}-${theme}`;
    test(`Data Stok Supabase ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await login(page);
      await stockScreens(page, suffix);
    });
  }
}

test("Bisnis tidak ditemukan: katalog demo dan semua jalur tulis tertutup", async ({ page }) => {
  await login(page, "empty");
  await expect(page.locator(".content").getByRole("alert")).toContainText("belum terhubung ke bisnis");
  await expect(page.getByRole("button", { name: "Tambah Produk" })).toBeDisabled();
  await expect(page.locator(".tbl, .metric, #productForm, #adjustForm")).toHaveCount(0);
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await expect(toastMessage(page, "error")).toContainText("Stok belum diperbarui");
  await expect(page.locator(".content")).not.toContainText("FLK-");
});

test("Proxy memperbarui cookie ketika masa sesi lokal sudah habis", async ({ page }) => {
  await login(page);
  const context = page.context();
  const cookie = (await context.cookies()).find(c => c.name.startsWith("flocktow_stage2_"));
  if (!cookie || !cookie.value.startsWith("base64-")) throw Error("Cookie sesi tidak tersedia.");
  // Move just the SDK's stored expiration into the past. Auth issues the
  // original and replacement tokens; neither token is edited by the test.
  const cached = JSON.parse(Buffer.from(cookie.value.slice(7), "base64url").toString());
  cached.expires_at = Math.floor(Date.now() / 1000) - 120;
  const value = `base64-${Buffer.from(JSON.stringify(cached)).toString("base64url")}`;
  await context.addCookies([{ ...cookie, value }]);
  await page.reload();
  await waitForStock(page);
  await expect(page.locator(".metric").first()).toHaveText("3");
  const renewed = (await context.cookies()).find(c => c.name === cookie.name);
  expect(renewed?.httpOnly).toBe(true);
  const current = JSON.parse(Buffer.from(renewed!.value.slice(7), "base64url").toString());
  expect(current.expires_at).toBeGreaterThan(Date.now() / 1000);
  expect(current.refresh_token !== cached.refresh_token).toBe(true);
  expect(await page.evaluate(() => document.cookie.includes("flocktow_stage2_"))).toBe(false);
});

test("Filter, CSV, pemindaian USB, fokus dan batas responsif", async ({ page }) => {
  await login(page);
  const table = page.locator(".tbl").first();
  await table.getByRole("columnheader", { name: "Stok", exact: true }).click();
  await expect(table.locator("tbody tr").first()).toContainText("FLK-0003");
  await page.getByLabel("Semua kategori").selectOption("T-Shirt");
  await page.getByLabel("Semua lokasi").selectOption("Etalase");
  await page.getByLabel("Semua status").selectOption("Menipis");
  await page.getByRole("searchbox").fill("001235");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table).toContainText("FLK-0002");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByText("Ekspor CSV").click()]);
  expect(file.suggestedFilename()).toBe("flocktow_stok.csv");
  const csv = await readFile(await file.path(), "utf8");
  expect(csv.split("\r\n")).toHaveLength(2);
  expect(csv).toContain('"001235","FLK-0002"');
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  const scan = page.getByRole("button", { name: "Scan Barcode" });
  await scan.click();
  const code = page.getByLabel("Kode Barcode");
  await code.fill("0000");
  await code.press("Enter");
  await expect(page.locator("#scanResult")).toContainText("Barcode tidak dikenal");
  await code.fill("001234");
  await code.press("Enter");
  await expect(page.locator("#scanResult")).toContainText("FLK-0001");
  await page.keyboard.press("Escape");
  await expect(scan).toBeFocused();
  for (const width of [1331, 1330, 1329, 1081, 1080, 1079, 761, 760, 759]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".sidebar")).toHaveCSS("width", width <= 760 ? "280px" : width > 1330 ? "250px" : "226px");
    await expect(page.locator(".topbar")).toHaveCSS("position", width <= 760 ? "static" : "sticky");
    const count = await page.locator(".kpis").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(count).toBe(width > 1080 ? 4 : 2);
  }
  await page.locator(".topbar").getByText("Tambah Produk").click();
  for (const width of [421, 420, 419]) {
    await page.setViewportSize({ width, height: 844 });
    const count = await page.locator(".form-grid").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(count).toBe(width > 420 ? 2 : 1);
  }
  await page.getByRole("button", { name: "Batal" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("Gangguan baca produk menutup form lama dan menahan RPC sampai katalog pulih", async ({ page }) => {
  const marker = process.env.FLOCKTOW_TEST_OUTAGE_MARKER;
  test.skip(!marker, "Simulasi gangguan hanya tersedia di lingkungan native sementara.");
  await login(page);
  await page.locator('[data-action="stockAdjust"]').first().click();
  await page.locator("#f_qty").fill("5");
  await writeFile(marker!, "", { flag: "wx" });
  try {
    await page.getByRole("button", { name: "Simpan" }).click();
    await expect(page.locator(".content").getByRole("alert")).toContainText("Gagal memuat");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.reload();
    await waitForStock(page, true);
    await expect(page.locator(".content").getByRole("alert")).toContainText("Gagal memuat");
    await expect(page.locator(".tbl, .metric")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tambah Produk" })).toBeDisabled();
  } finally {
    await unlink(marker!);
  }
  await page.getByRole("button", { name: "Coba lagi", exact: true }).click();
  await expect(page.locator(".metric").nth(1)).toHaveText("15");
  await expect(page.getByText("3 mutasi", { exact: true })).toBeVisible();
});

test("Data API menolak akses Owner B ke produk, bisnis dan mutasi A", async () => {
  const b = await api("other");
  expect((await b.from("products").select("id").eq("business_id", businessA)).data).toEqual([]);
  expect((await b.from("stock_movements").select("id").eq("product_id", productA)).data).toEqual([]);
  expect((await b.from("products").update({ name: "Tidak boleh" }).eq("id", productA).select("id")).data).toEqual([]);
  expect((await b.rpc("flocktow_change_stock", {
    p_product_id: productA, p_delta: 1, p_reason: "Uji RLS",
  })).error?.code).toBe("42501");
  expect((await b.rpc("flocktow_create_product", {
    p_business_id: businessA, p_sku: "DITOLAK", p_name: "Uji RLS",
  })).error?.code).toBe("42501");
  const a = await api("owner");
  expect((await a.from("products").select("name,stock_qty").eq("id", productA)).data)
    .toEqual([{ name: "Basic Tee", stock_qty: 12 }]);
  expect((await a.from("stock_movements").select("id")).data).toHaveLength(3);
});

test("Tambah, edit, scan, submit ganda dan stok tidak cukup diverifikasi di PostgreSQL", async ({ page }) => {
  await login(page, "other");
  const apiB = await api("other");
  const table = page.locator(".tbl").first();
  await expect(table).not.toContainText("FLK-0001");
  await page.locator(".topbar").getByText("Tambah Produk").click();
  const save = page.getByRole("button", { name: "Simpan", exact: true });
  const dialog = page.getByRole("dialog");
  const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
  const sku = `B-${suffix}`;
  const barcode = `004${Date.now()}`;
  await page.locator("#f_sku").fill(sku.toLowerCase());
  await page.locator("#f_barcode").fill(barcode);
  await page.locator("#f_name").fill("Kaos uji B");
  await page.locator("#f_stock").fill("9");
  await page.locator("#f_minimum").fill("2");
  await page.locator("#f_cost").fill("30000");
  await page.locator("#f_price").fill("50000");
  await page.locator("#f_active").selectOption("Nonaktif");
  await save.click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Aktif terlebih dahulu");
  await page.locator("#f_active").selectOption("Aktif");
  await save.click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("searchbox").fill(sku);
  const row = table.locator("tbody tr").filter({ hasText: sku });
  await expect(row).toContainText("Kaos uji B");
  const read = async () => {
    const { data, error } = await apiB.from("products").select("*").eq("sku", sku).single();
    if (error) throw error;
    return data;
  };
  const product = await read();
  expect(product).toMatchObject({ business_id: businessB, stock_qty: 9, barcode, cost_price: 30000 });
  const history = async () => {
    const { data, error } = await apiB.from("stock_movements").select("*").eq("product_id", product.id).order("created_at");
    if (error) throw error;
    return data;
  };
  expect(await history()).toMatchObject([{ movement_type: "opening", qty_delta: 9, before_qty: 0, after_qty: 9 }]);
  await row.getByRole("button", { name: "Edit" }).click();
  await expect(page.locator("#f_stock")).not.toBeEditable();
  await page.locator("#f_name").fill("Kaos edit B");
  await page.locator("#f_cost").fill("33000");
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText("Kaos edit B");
  expect(await read()).toMatchObject({ name: "Kaos edit B", cost_price: 33000, stock_qty: 9 });
  expect(await history()).toHaveLength(1);
  await page.getByRole("button", { name: "Scan Barcode" }).click();
  await page.locator("#barcodeInput").fill(barcode);
  await page.locator("#barcodeInput").press("Enter");
  await page.locator("#scanResult").getByText("Mutasi Stok").click();
  await page.locator("#f_type").selectOption("Penyesuaian Kurang");
  await page.locator("#f_qty").fill("4");
  await page.locator("#f_reason").fill("Hitung fisik");
  await page.locator("#adjustForm").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(dialog).toHaveCount(0);
  await expect(row.locator("td").nth(6)).toHaveText("5");
  const moved = await history();
  expect(moved).toHaveLength(2);
  expect(moved[1]).toMatchObject({
    business_id: businessB, actor_id: "10000000-0000-4000-8000-000000000002",
    movement_type: "adjustment", qty_delta: -4, before_qty: 9, after_qty: 5, note: "Hitung fisik",
  });
  expect(moved[1].reference).toMatch(/^UI-/);
  await row.getByText("Stok", { exact: true }).click();
  await page.locator("#f_type").selectOption("Penyesuaian Kurang");
  await page.locator("#f_qty").fill("6");
  await save.click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Stok tidak cukup");
  expect(await history()).toEqual(moved);
  expect((await read()).stock_qty).toBe(5);
  await page.locator("#f_type").selectOption("Stok Masuk");
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect((await read()).stock_qty).toBe(11);
  const final = await history();
  expect(final).toHaveLength(3);
  expect(final[2]).toMatchObject({ movement_type: "stock_in", qty_delta: 6, before_qty: 5, after_qty: 11 });
  await page.reload();
  await waitForStock(page);
  await page.getByRole("searchbox").fill(sku);
  await row.getByRole("button", { name: "Detail" }).click();
  await expect(dialog).toContainText("+6 · Stok Masuk");
  await expect(dialog).toContainText("-4 · Penyesuaian");
  await expect(dialog).toContainText("+9 · Stok Awal");
  expect(await page.evaluate(code => JSON.stringify(localStorage).includes(code), barcode)).toBe(false);
});

test("Logout dari Penjualan menutup tab stok A sebelum masuk sebagai B", async ({ page }) => {
  await login(page);
  await page.locator('[data-action="edit"]').first().click();
  const second = await page.context().newPage();
  await second.goto("/penjualan");
  await expect(second.locator(".auth-signed-user")).toHaveText("owner@example.invalid");
  await second.getByRole("button", { name: "Keluar" }).click();
  await confirmation(second).getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(second.getByRole("status")).toHaveText("Anda telah keluar dari akun.");
  await expect(page).toHaveURL(/\/login\?next=stok$/);
  await expect(page.locator("#productForm")).toHaveCount(0);
  await login(page, "other");
  await expect(page.locator(".tbl").first()).toBeVisible();
  await expect(page.locator(".content")).not.toContainText("FLK-0001");
  await page.goto("/stok?edit=PRD-01");
  await waitForStock(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".content")).not.toContainText("FLK-1001");
  await second.close();
});

test("Form tambah milik A yang tertinggal saat sesi berganti ke B tidak menulis ke kedua bisnis", async ({ page, browser, baseURL }) => {
  await login(page);
  const sku = `STALE-${crypto.randomUUID().toUpperCase()}`;
  await page.locator(".topbar").getByText("Tambah Produk").click();
  await page.locator("#f_sku").fill(sku);
  await page.locator("#f_barcode").fill("000987");
  await page.locator("#f_name").fill("Form lama");
  await page.locator("#f_stock").fill("4");

  // Use two real local Auth sessions to simulate a tab that missed the
  // notification of an account change. The form still belongs to A.
  const other = await browser.newPage({ baseURL, serviceWorkers: "block" });
  try {
    await other.route("**/*", route => new URL(route.request().url()).origin === baseURL
      ? route.continue() : route.abort());
    await login(other, "other");
    await page.context().clearCookies();
    await page.context().addCookies(await other.context().cookies());
  } finally {
    await other.close();
  }
  await page.getByRole("button", { name: "Simpan" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".auth-signed-user")).toHaveText("other@example.invalid");
  await expect(page.locator(".content")).not.toContainText("FLK-0001");
  for (const user of ["owner", "other"] as const) {
    const client = await api(user);
    expect((await client.from("products").select("id").eq("sku", sku)).data).toEqual([]);
  }
});

test("Dua pengurangan bersamaan tidak bisa menghabiskan stok yang sama dua kali", async () => {
  const client = await api("other");
  const { data: id, error } = await client.rpc("flocktow_create_product", {
    p_business_id: businessB, p_sku: `LOCK-${crypto.randomUUID()}`, p_name: "Barang uji", p_initial_stock: 5,
  });
  if (error) throw error;
  const results = await Promise.all(["Uji A", "Uji B"].map(p_reason =>
    client.rpc("flocktow_change_stock", { p_product_id: id, p_delta: -4, p_reason })));
  expect(results.filter(x => x.data === 1)).toHaveLength(1);
  expect(results.filter(x => x.error?.code === "P0001")).toHaveLength(1);
  const moves = await client.from("stock_movements").select("qty_delta,before_qty,after_qty")
    .eq("product_id", id).eq("movement_type", "adjustment");
  expect(moves.data).toEqual([{ qty_delta: -4, before_qty: 5, after_qty: 1 }]);
  expect((await client.from("products").select("stock_qty").eq("id", id).single()).data?.stock_qty).toBe(1);
});
