import { expect, type Page } from "@playwright/test";
import { confirmation, toastMessage } from "./feedback";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { browserClient } from "../src/lib/supabase/browser";
import { configuration } from "../src/lib/supabase/config";
import { test } from "./browser";
import { salesScreens } from "./sales-screens";
import { prepare, sizes, themes } from "./screens";

const business = "20000000-0000-4000-8000-000000000004";
const password = "flocktow-local-2";
async function api(user = "sales") {
  const settings = configuration();
  if (settings.mode !== "supabase") throw Error("Supabase uji diperlukan.");
  const client = browserClient(settings.url, settings.key);
  const { error } = await client.auth.signInWithPassword({ email: `${user}@example.invalid`, password });
  if (error) throw error;
  return client;
}

async function login(page: Page, user = "sales") {
  await page.goto("/login");
  await page.locator("#flocktowEmail").fill(`${user}@example.invalid`);
  await page.locator("#flocktowPassword").fill(password);
  await page.locator("#authSubmit").click();
  await expect(page.locator(".auth-signed-user")).toHaveText(`${user}@example.invalid`);
  await page.mouse.move(0, 0);
  await page.goto("/penjualan");
  await expect(page.locator(".topbar h1")).toHaveText(["Penjualan"]);
}

for (const size of sizes) {
  for (const theme of themes) {
    const suffix = `${size.width}-${theme}`;
    test(`Penjualan Supabase ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await page.addInitScript(() => localStorage.setItem("flocktow_period", "today"));
      await login(page);
      await expect(page.locator("#periodSelect")).toHaveValue("today");
      await salesScreens(page, suffix);
    });
  }
}

test("Periode bisnis, filter dari dashboard, pencarian, rincian dan CSV per item", async ({ page }) => {
  await login(page);
  await expect(page.locator(".pager")).toContainText("dari 2 data");
  await page.goto("/penjualan?salesPlatform=Shopee");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody")).toContainText("Toko Uji");
  await page.goto("/penjualan?salesShip=Belum+Dikirim");
  await expect(page.locator("tbody")).toContainText("Pelanggan Uji");
  await page.getByLabel("Semua pembayaran").selectOption("Lunas");
  await page.getByText("Reset Filter").click();
  await page.getByLabel("Semua sumber").selectOption("Smart Import");
  await expect(page.locator(".empty")).toBeVisible();
  await page.getByLabel("Semua sumber").selectOption("Manual / CSV");
  await page.getByRole("searchbox").fill("flk-0002");
  await expect(page.locator(".metric")).toHaveText(["Rp105.000", "Rp96.000", "Rp9.000", "8,6%"]);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("Ekspor CSV").click()]);
  expect(download.suggestedFilename()).toBe("flocktow_penjualan.csv");
  const csv = await readFile(await download.path(), "utf8");
  expect(csv.split("\r\n")).toHaveLength(3);
  expect(csv).toContain('"FLK-0001","2","35000","1000","9000"');
  expect(csv).toContain('"FLK-0002","1","36000","1000","9000"');
  await page.locator("#periodSelect").selectOption("custom");
  await expect(page.locator(".empty")).toBeVisible();
  await page.locator("#customEnd").fill("2026-12-19");
  await expect(page.locator("tbody tr")).toHaveCount(1);
});

test("Tanpa bisnis tidak ada katalog atau pesanan demo", async ({ page }) => {
  await page.goto("/penjualan");
  await expect(page).toHaveURL(/\/login\?next=penjualan$/);
  await login(page, "empty");
  await expect(page.locator(".content").getByRole("alert")).toContainText("belum terhubung");
  await expect(page.getByText("Tambah Penjualan")).toBeDisabled();
  await expect(page.locator(".tbl, .metric, #orderForm")).toHaveCount(0);
});

test("Tanpa produk aktif, tombol tambah menolak katalog demo dan riwayat tetap terbaca", async ({ page }) => {
  const client = await api();
  const { data, error } = await client.from("products").update({ is_active: false })
    .eq("business_id", business).eq("is_active", true).select("id");
  if (error) throw error;
  try {
    await login(page);
    const add = page.getByRole("button", { name: "Tambah Penjualan", exact: true });
    await expect(add).toHaveCount(1);
    await add.click();
    await expect(toastMessage(page, "error")).toContainText("Tambahkan produk aktif di Data Stok");
    await expect(page.locator("#orderForm")).toHaveCount(0);
    await page.getByText("ORD-1111111111114111").click();
    await expect(page.getByRole("dialog")).toContainText("HPP Rp32.000/unit");
    await page.getByRole("dialog").getByText("Edit").click();
    await expect(page.getByText("Tambah Baris")).toBeDisabled();
    await expect(page.locator('[data-item="product"] option')).toHaveText([/FLK-0001.*Nonaktif/]);
    await expect(page.locator("#orderForm")).not.toContainText("FLK-1001");
  } finally {
    const restored = await client.from("products").update({ is_active: true }).in("id", data.map(p => p.id));
    if (restored.error) throw restored.error;
  }
});

test("Gangguan katalog saat simpan memblokir transaksi dan memulihkan daftar", async ({ page }) => {
  const marker = process.env.FLOCKTOW_TEST_OUTAGE_MARKER;
  test.skip(!marker, "Lingkungan native sementara diperlukan.");
  await login(page);
  await page.locator(".topbar").getByText("Tambah Penjualan").click();
  await page.locator("#f_customer").fill("Test outage");
  await writeFile(marker!, "", { flag: "wx" });
  try {
    await page.getByText("Simpan", { exact: true }).click();
    await expect(page.locator(".content").getByRole("alert")).toContainText("Gagal memuat");
    await expect(page.getByText("Tambah Penjualan")).toBeDisabled();
    await expect(page.locator("#orderForm")).toHaveCount(0);
  } finally {
    await unlink(marker!);
  }
  await page.getByRole("button", { name: "Coba lagi", exact: true }).click();
  await expect(page.locator(".pager")).toContainText("dari 2 data");
  expect((await (await api()).from("sales_orders").select("id").eq("customer", "Test outage")).data).toEqual([]);
});

test("Form lama setelah pergantian akun tidak menulis ke kedua bisnis", async ({ page, browser, baseURL }) => {
  await login(page);
  await page.locator(".topbar").getByText("Tambah Penjualan").click();
  const customer = `Lama ${crypto.randomUUID()}`;
  await page.locator("#f_customer").fill(customer);
  const other = await browser.newPage({ baseURL, serviceWorkers: "block" });
  try {
    await other.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    await login(other, "owner");
    await page.context().clearCookies();
    await page.context().addCookies(await other.context().cookies());
  } finally {
    await other.close();
  }
  await page.getByText("Simpan", { exact: true }).click();
  await expect(page.locator(".auth-signed-user")).toHaveText("owner@example.invalid");
  await expect(page.locator("#orderForm")).toHaveCount(0);
  await expect(page.locator(".empty")).toBeVisible();
  for (const user of ["sales", "owner"]) {
    const client = await api(user);
    expect((await client.from("sales_orders").select("id").eq("customer", customer)).data).toEqual([]);
  }
});

test("Pratinjau impor dan Undo tetap lokal untuk Owner yang masuk", async ({ page }) => {
  await login(page);
  const client = await api();
  const tables = ["sales_orders", "sales_order_items", "products", "stock_movements"] as const;
  const snapshot = async () => Promise.all(tables.map(async table => {
    const result = await client.from(table).select("*").order("id");
    if (result.error) throw result.error;
    return result.data;
  }));
  const before = await snapshot();
  const [response] = await Promise.all([
    page.waitForResponse(/pratinjau-impor\?buka=impor/), page.getByRole("button", { name: "Smart Import", exact: true }).click(),
  ]);
  expect(response.headers()["content-security-policy"]).toContain("connect-src 'none'");
  expect(await response.text()).not.toMatch(/supabase\.co|sb_publishable_|cdn\.jsdelivr|authClient|ORD-2222222222224222/);
  await expect(page.locator("#siFiles")).toBeAttached();
  await page.locator("#siFiles").setInputFiles([
    "../backup/example-csv/Shopee_Income.sudah-dilepas_20261201-20261219.xlsx",
    "../backup/example-csv/Shopee_Order.all_20261201-20261219.xlsx",
    "../backup/example-csv/TikTokShop_income_20261219220000.xlsx",
    "../backup/example-csv/TikTokShop_OrderSKUList_20261219.xlsx",
  ]);
  await expect(page.locator(".siStats")).toContainText("Rp980.115");
  await page.locator("#siConfirm").click();
  await expect(page.locator(".siSummary")).toContainText("24 pesanan");
  expect(await snapshot()).toEqual(before);
  await page.locator(".topbar").getByText(/Kembali ke Penjualan/).click();
  await expect(page.locator(".pager")).toContainText("dari 2 data");
  await page.getByText("Riwayat Import", { exact: true }).click();
  await page.locator('[data-action="undoImport"]').click();
  await page.locator('[data-action="confirmUndo"]').click();
  await expect(page.locator(".toast").filter({ hasText: "Undo berhasil" })).toBeVisible();
  expect(await snapshot()).toEqual(before);
});

test("Breakpoint Penjualan dan akses keyboard untuk modal lebar serta drawer", async ({ page }) => {
  await login(page);
  for (const width of [1331, 1330, 1329, 1081, 1080, 1079, 761, 760, 759]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".sidebar")).toHaveCSS("width", width <= 760 ? "280px" : width > 1330 ? "250px" : "226px");
    await expect(page.locator(".topbar")).toHaveCSS("position", width <= 760 ? "static" : "sticky");
    const count = await page.locator(".kpis").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(count).toBe(width > 1080 ? 4 : 2);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const trigger = page.locator(".topbar").getByText("Tambah Penjualan");
  await trigger.click();
  await expect(page.getByRole("dialog")).toHaveCSS("width", "1000px");
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByText("Simpan", { exact: true })).toBeFocused();
  for (const width of [421, 420, 419, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const columns = await page.locator(".form-grid").first().evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(columns).toBe(width > 420 ? 2 : 1);
  }
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  expect(await page.locator(".tablewrap").evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  const detail = page.getByText("ORD-2222222222224222", { exact: true });
  await detail.click();
  await expect(page.getByRole("dialog")).toHaveCSS("width", "550px");
  await page.keyboard.press("Escape");
  await expect(detail).toBeFocused();
});

test("Katalog bersama, pesanan multi-produk, HPP historis, edit, status, pembatalan dan saldo akhir", async ({ page }) => {
  await prepare(page, "dark");
  await login(page);
  const client = await api();
  const customer = "Uji transaksi manual";
  const products = async () => {
    const result = await client.from("products").select("sku,stock_qty").order("sku");
    if (result.error) throw result.error;
    return result.data.map(p => p.stock_qty);
  };
  const orders = () => client.from("sales_orders").select("*,items:sales_order_items(*)").eq("customer", customer);
  const moves = async (number: string) => {
    const result = await client.from("stock_movements").select("movement_type,qty_delta,before_qty,after_qty").eq("reference", number);
    if (result.error) throw result.error;
    return result.data;
  };
  expect(await products()).toEqual([9, 2, 0]);
  await page.locator(".topbar").getByText("Tambah Penjualan").click();
  const form = page.locator("#orderForm");
  const save = page.getByText("Simpan", { exact: true });
  await expect(form.locator('[data-item="product"] option')).toHaveCount(3);
  await expect(form).not.toContainText("FLK-1001");
  await form.getByLabel("Nama Customer").fill(customer);
  await form.getByLabel("Qty").fill("2");
  await form.getByText("Tambah Baris").click();
  await form.locator('[data-item="product"]').last().selectOption({ index: 1 });
  await form.getByLabel("Qty").last().fill("3");
  await form.getByLabel("Diskon Order").fill("999999");
  await save.click();
  await expect(form.getByRole("alert")).toContainText("Diskon tidak boleh");
  await form.getByLabel("Diskon Order").fill("1000");
  await form.getByLabel("Biaya Platform").fill("3000");
  await save.click();
  await expect(toastMessage(page, "error").filter({ hasText: "Stok FLK-0002 tidak mencukupi" })).toBeVisible();
  expect((await orders()).data).toEqual([]);
  expect(await products()).toEqual([9, 2, 0]);
  await form.getByLabel("Qty").last().fill("1");
  await expect(page.locator("#orderPreview strong")).toHaveText(["Rp159.000", "Rp158.000", "Rp96.000", "Rp62.00039,2%"]);
  await form.evaluate((el: HTMLFormElement) => { el.requestSubmit(); el.requestSubmit(); });
  await expect(form).toHaveCount(0);
  const row = page.locator("tbody tr").filter({ hasText: customer });
  await expect(row).toContainText("Rp158.000");
  const created = (await orders()).data;
  expect(created).toHaveLength(1);
  const order = created![0];
  expect(order.items).toHaveLength(2);
  expect(order).toMatchObject({ business_id: business, source: "manual", version: 1, state: "Selesai", discount: 1000, fee: 3000 });
  expect(await products()).toEqual([7, 1, 0]);
  const opening = await moves(order.order_number);
  expect(opening).toHaveLength(2);
  expect(opening).toEqual(expect.arrayContaining([
    { movement_type: "sale", qty_delta: -2, before_qty: 9, after_qty: 7 },
    { movement_type: "sale", qty_delta: -1, before_qty: 2, after_qty: 1 },
  ]));
  await page.reload();
  await row.getByLabel("Status pengiriman").selectOption("Dikirim");
  await expect(row.getByLabel("Status pengiriman")).toHaveValue("Dikirim");
  await row.getByLabel("Status pembayaran").selectOption("Belum Lunas");
  await expect(row.getByLabel("Status pembayaran")).toHaveValue("Belum Lunas");
  await expect.poll(async () => (await orders()).data?.[0].version).toBe(3);
  expect(await moves(order.order_number)).toEqual(opening);
  await page.locator('[data-page="stok"]').click();
  const stockRow = page.locator(".tbl").first().locator("tbody tr").filter({ hasText: "FLK-0001" });
  await expect(stockRow.locator("td").nth(6)).toHaveText("7");
  await stockRow.getByRole("button", { name: "Edit" }).click();
  await page.locator("#f_cost").fill("37000");
  await page.locator("#f_name").fill("Kaos baru");
  await save.click();
  await expect(stockRow).toContainText("Kaos baru");
  await page.locator('[data-page="penjualan"]').click();
  await row.getByTitle("Edit").click();
  await expect(form.locator('[data-item="cost"]').first()).toHaveValue("32000");
  await expect(form.locator('[data-item="cost"]').first()).not.toBeEditable();
  await form.getByText("Tambah Baris").click();
  await expect(form.locator('[data-item="cost"]').last()).toHaveValue("37000");
  await form.getByLabel("Hapus baris produk").last().click();
  await form.getByLabel("Qty").first().fill("3");
  await save.click();
  await expect(form).toHaveCount(0);
  await expect(row).toContainText("Rp128.000");
  expect(await products()).toEqual([6, 1, 0]);
  expect(await moves(order.order_number)).toHaveLength(3);
  const edited = (await orders()).data![0];
  expect(edited).toMatchObject({ version: 4, ship_status: "Dikirim", pay_status: "Belum Lunas" });
  expect(edited.items.find(i => i.sku === "FLK-0001")).toMatchObject({ qty: 3, name: "Basic Tee", unit_cost: 32000 });
  await row.getByTitle("Batalkan pesanan").click();
  await confirmation(page).getByRole("button", { name: "Batal", exact: true }).click();
  await expect(row).toBeVisible();
  await row.getByTitle("Batalkan pesanan").click();
  await confirmation(page).getByRole("button", { name: "Batalkan Pesanan", exact: true }).click();
  await expect(row).toHaveCount(0);
  await page.getByLabel("Semua status").selectOption("Batal");
  await expect(row).toBeVisible();
  await expect(row.getByTitle("Edit")).toHaveCount(0);
  await expect(page.locator(".metric")).toHaveText(["Rp0", "Rp0", "Rp0", "—"]);
  expect(await products()).toEqual([9, 2, 0]);
  expect(await moves(order.order_number)).toHaveLength(5);
  expect((await orders()).data?.[0].state).toBe("Batal");
  expect(await page.evaluate(name => JSON.stringify(localStorage).includes(name), customer)).toBe(false);
});

test("Draft dapat dibuka lagi, diselesaikan dan dibatalkan dari form", async ({ page }) => {
  const client = await api();
  const balance = async () => (await client.from("products").select("stock_qty").eq("sku", "FLK-0001").single()).data?.stock_qty;
  const before = await balance();
  await prepare(page, "dark");
  await login(page);
  await page.getByRole("button", { name: "Tambah Penjualan", exact: true }).click();
  const save = page.getByText("Simpan", { exact: true });
  await page.locator("#f_customer").fill("Draft uji");
  await page.locator("#f_state").selectOption("Draft");
  await save.click();
  const row = page.locator("tbody tr").filter({ hasText: "Draft uji" });
  await expect(row).toBeVisible();
  await expect(page.locator(".metric").first()).toHaveText("Rp0");
  await expect(page.getByText("Ekspor CSV")).toBeDisabled();
  expect(await balance()).toBe(before);
  await page.reload();
  await expect(row).toHaveCount(0);
  await page.getByLabel("Semua status").selectOption("Draft");
  await row.getByTitle("Edit").click();
  await page.locator("#f_state").selectOption("Selesai");
  await save.click();
  await expect(page.locator("#orderForm")).toHaveCount(0);
  expect(await balance()).toBe(before! - 1);
  await row.getByTitle("Edit").click();
  await page.locator("#f_state").selectOption("Batal");
  await save.click();
  await confirmation(page).getByRole("button", { name: "Batalkan Pesanan", exact: true }).click();
  await expect(page.locator("#orderForm")).toHaveCount(0);
  await expect(row).toHaveCount(0);
  expect(await balance()).toBe(before);
});

test("Respons RPC hilang setelah simpan: mengulang pada form yang sama tidak menggandakan penjualan", async ({ page }) => {
  const marker = process.env.FLOCKTOW_TEST_SALE_RESPONSE_MARKER;
  test.skip(!marker, "Simulasi respons hilang hanya tersedia di lingkungan native sementara.");
  const client = await api();
  const customer = `Retry ${crypto.randomUUID()}`;
  const orders = () => client.from("sales_orders").select("order_number,version").eq("customer", customer);
  const stock = async () => (await client.from("products").select("stock_qty").eq("sku", "FLK-0001").single()).data!.stock_qty;
  const before = await stock();
  await prepare(page, "dark");
  await login(page);
  await page.locator(".topbar").getByText("Tambah Penjualan").click();
  await page.locator("#f_customer").fill(customer);
  const save = page.getByText("Simpan", { exact: true });
  await writeFile(marker!, "", { flag: "wx" });
  try {
    await save.click();
    await expect(toastMessage(page, "error")).toContainText("belum dapat dikonfirmasi");
  } finally {
    await unlink(marker!);
  }
  const created = (await orders()).data;
  expect(created).toHaveLength(1);
  expect(await stock()).toBe(before - 1);
  await expect(page.locator("#f_customer")).toHaveValue(customer);
  await save.click();
  await expect(page.locator("#orderForm")).toHaveCount(0);
  await expect(page.locator("tbody tr").filter({ hasText: customer })).toHaveCount(1);
  expect((await orders()).data).toEqual(created);
  expect(await stock()).toBe(before - 1);
  const moves = await client.from("stock_movements").select("movement_type,qty_delta").eq("reference", created![0].order_number);
  expect(moves.data).toEqual([{ movement_type: "sale", qty_delta: -1 }]);
});

test("Edit dan pembatalan dari tab lama tidak menimpa perubahan status di tab lain", async ({ page }) => {
  const client = await api();
  const number = "ORD-1111111111114111";
  const read = () => client.from("sales_orders").select("state,version,ship_status,items:sales_order_items(qty)")
    .eq("order_number", number).single();
  const moves = () => client.from("stock_movements").select("id,qty_delta").eq("reference", number);
  const before = (await moves()).data;
  await login(page);
  const row = page.locator("tbody tr").filter({ hasText: number });
  await row.getByTitle("Edit").click();
  await page.locator('[data-item="qty"]').fill("3");
  const other = await page.context().newPage();
  await other.goto("/penjualan");
  const ship = other.locator("tbody tr").filter({ hasText: number }).getByLabel("Status pengiriman");
  await ship.selectOption("Belum Dikirim");
  await expect(ship).toHaveValue("Belum Dikirim");
  await expect.poll(async () => (await read()).data?.version).toBe(2);
  await other.close();
  const save = page.getByText("Simpan", { exact: true });
  await save.click();
  await expect(toastMessage(page, "error")).toContainText("Pesanan telah berubah");
  // Verify the next notification independently of the first toast's lifetime.
  await expect(toastMessage(page, "error")).toHaveCount(0, { timeout: 6500 });
  await page.locator("#f_state").selectOption("Batal");
  await save.click();
  await confirmation(page).getByRole("button", { name: "Batalkan Pesanan", exact: true }).click();
  await expect(toastMessage(page, "error")).toContainText("Pesanan telah berubah");
  await page.reload();
  await expect(row.getByLabel("Status pengiriman")).toHaveValue("Belum Dikirim");
  expect((await read()).data).toEqual({ state: "Selesai", version: 2, ship_status: "Belum Dikirim", items: [{ qty: 1 }] });
  expect((await moves()).data).toEqual(before);
});

test("Dua permintaan identik, edit bersamaan dan pembatalan bersamaan menghasilkan satu efek", async () => {
  const client = await api();
  const sku = `SALE-${crypto.randomUUID()}`;
  const { data: productId, error } = await client.rpc("flocktow_create_product", {
    p_business_id: business, p_sku: sku, p_name: "Produk uji", p_initial_stock: 10, p_cost_price: 24000,
  });
  if (error) throw error;
  const order = { date: "2026-12-20", customer: "Uji kunci", platform: "Offline", state: "Selesai", method: "Tunai",
    discount: 0, fee: 0, notes: "", shipStatus: "Dikirim", payStatus: "Lunas",
    items: [{ productId, expectedCost: 24000, price: 44000, qty: 3 }] };
  const request = { p_business_id: business, p_request_id: crypto.randomUUID(), p_order: order };
  const creates = await Promise.all([client.rpc("flocktow_create_sale", request), client.rpc("flocktow_create_sale", request)]);
  expect(creates.map(r => r.error)).toEqual([null, null]);
  const id = creates[0].data!;
  expect(creates[1].data).toBe(id);
  const { data: item } = await client.from("sales_order_items").select("id").eq("order_id", id).single();
  const edits = await Promise.all([5, 6].map(qty => client.rpc("flocktow_update_sale", {
    p_business_id: business, p_order_id: id, p_version: 1,
    p_order: { ...order, items: [{ ...order.items[0], qty, lineId: item!.id }] },
  })));
  expect(edits.filter(r => r.data === id)).toHaveLength(1);
  expect(edits.filter(r => r.error?.message.includes("telah berubah"))).toHaveLength(1);
  const qty = edits[0].data ? 5 : 6;
  const cancel = { p_business_id: business, p_order_id: id, p_version: 2 };
  const results = await Promise.all([client.rpc("flocktow_cancel_sale", cancel), client.rpc("flocktow_cancel_sale", cancel)]);
  expect(results.map(r => r.data)).toEqual([id, id]);
  expect((await client.rpc("flocktow_create_sale", request)).data).toBe(id);
  const movements = await client.from("stock_movements").select("qty_delta").eq("product_id", productId).order("created_at");
  expect(movements.data?.map(m => m.qty_delta)).toEqual([10, -3, 3 - qty, qty]);
  expect((await client.from("products").select("stock_qty").eq("id", productId).single()).data?.stock_qty).toBe(10);
  const other = await api("other");
  expect((await other.from("sales_orders").select("id").eq("id", id)).data).toEqual([]);
  expect((await other.from("sales_order_items").select("id").eq("order_id", id)).data).toEqual([]);
  expect((await other.rpc("flocktow_cancel_sale", cancel)).error?.code).toBe("42501");
});

test("Dua keranjang dengan urutan SKU berlawanan tidak dapat menjual stok yang sama", async () => {
  const client = await api();
  const items = await Promise.all([1, 2].map(async i => {
    const { data: productId, error } = await client.rpc("flocktow_create_product", {
      p_business_id: business, p_sku: `LOCK-${crypto.randomUUID()}`, p_name: `Barang ${i}`, p_initial_stock: 5,
    });
    if (error) throw error;
    return { productId, qty: 4, expectedCost: 0, price: 10000 };
  }));
  const results = await Promise.all([items, [...items].reverse()].map(lines => client.rpc("flocktow_create_sale", {
    p_business_id: business, p_request_id: crypto.randomUUID(), p_order: {
      date: "2026-12-20", customer: "Uji stok bersamaan", platform: "Shopee", state: "Selesai", method: "QRIS",
      discount: 0, fee: 0, notes: "", shipStatus: "Dikirim", payStatus: "Lunas", items: lines,
    },
  })));
  expect(results.filter(r => r.data)).toHaveLength(1);
  expect(results.filter(r => r.error?.message.includes("tidak mencukupi"))).toHaveLength(1);
  const ids = items.map(i => i.productId);
  expect((await client.from("products").select("stock_qty").in("id", ids)).data).toEqual([{ stock_qty: 1 }, { stock_qty: 1 }]);
  expect((await client.from("stock_movements").select("qty_delta").in("product_id", ids).eq("movement_type", "sale")).data)
    .toEqual([{ qty_delta: -4 }, { qty_delta: -4 }]);
  expect((await client.from("sales_orders").select("id").eq("customer", "Uji stok bersamaan")).data).toHaveLength(1);
});

test("Pagination, pengurutan dan ekspor seluruh hasil filter pada katalog aktif", async ({ page }) => {
  const client = await api();
  const { data: productId, error } = await client.rpc("flocktow_create_product", {
    p_business_id: business, p_sku: "PAGE-001", p_name: "Barang pagination", p_initial_stock: 15,
  });
  if (error) throw error;
  for (let i = 1; i <= 11; i++) {
    const result = await client.rpc("flocktow_create_sale", {
      p_business_id: business, p_request_id: crypto.randomUUID(), p_order: {
        date: `2027-01-${String(i).padStart(2, "0")}`, customer: `Halaman ${i}`, platform: "Instagram", state: "Selesai", method: "QRIS",
        discount: 0, fee: 0, notes: "", shipStatus: "Dikirim", payStatus: "Lunas",
        items: [{ productId, qty: 1, expectedCost: 0, price: 10000 }],
      },
    });
    if (result.error) throw result.error;
  }
  await login(page);
  await expect(page.locator(".pager")).toContainText("1–10 dari 11 data");
  await expect(page.locator(".metric").first()).toHaveText("Rp110.000");
  await expect(page.locator("tbody tr").first()).toContainText("Halaman 11");
  await page.getByRole("columnheader", { name: "Tanggal" }).click();
  await expect(page.locator("tbody tr").first()).toContainText("Halaman 2");
  await page.getByText("Berikutnya").click();
  await expect(page.locator(".pager")).toContainText("11–11 dari 11 data");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("Ekspor CSV").click()]);
  expect((await readFile(await download.path(), "utf8")).split("\r\n")).toHaveLength(12);
  await page.getByRole("searchbox").fill("Halaman 8");
  await expect(page.locator(".pager")).toContainText("1–1 dari 1 data");
});

test("Retry serentak berulang berbagi satu efek per UUID dan terikat pada Owner pembuat", async () => {
  const owners = await Promise.all([api(), api("sales-member")]);
  const actors = await Promise.all(owners.map(async client => (await client.auth.getUser()).data.user!.id));
  expect(actors[0]).not.toBe(actors[1]);
  const rounds = 32;
  const { data: productId, error } = await owners[0].rpc("flocktow_create_product", {
    p_business_id: business, p_sku: `RETRY-${crypto.randomUUID()}`, p_name: "Retry dua Owner",
    p_initial_stock: rounds + 1, p_cost_price: 24000,
  });
  if (error) throw error;
  const order = { date: "2026-12-20", customer: "Uji retry", platform: "Offline", state: "Selesai", method: "Tunai",
    discount: 0, fee: 0, notes: "", shipStatus: "Dikirim", payStatus: "Lunas",
    items: [{ productId, expectedCost: 24000, price: 44000, qty: 1 }] };
  const expected = new Map<string, string>();
  for (let i = 0; i <= rounds; i++) {
    const request = { p_business_id: business, p_request_id: crypto.randomUUID(), p_order: order };
    // The last pair deliberately uses the same UUID from two different accounts.
    const pair = i === rounds ? owners : [owners[i % 2], owners[i % 2]];
    const results = await Promise.all(pair.map(client => client.rpc("flocktow_create_sale", request)));
    const winner = results.findIndex(r => r.data !== null);
    if (i === rounds) {
      expect(results.filter(r => r.data)).toHaveLength(1);
      expect(results[1 - winner].error).toMatchObject({ code: "P0001", message: "Permintaan ini sudah dipakai untuk pesanan berbeda." });
    } else {
      expect(results.map(r => r.error)).toEqual([null, null]);
      expect(results[0].data).toBe(results[1].data);
    }
    expected.set(results[winner].data!, actors[i === rounds ? winner : i % 2]);
  }
  expect(expected.size).toBe(rounds + 1);
  for (const client of owners) {
    const orders = await client.from("sales_orders").select("id,created_by").in("id", [...expected.keys()]);
    expect(new Map(orders.data?.map(row => [row.id, row.created_by]))).toEqual(expected);
    expect((await client.from("products").select("stock_qty").eq("id", productId).single()).data?.stock_qty).toBe(0);
  }
  const moves = await owners[0].from("stock_movements").select("actor_id,qty_delta").eq("product_id", productId).eq("movement_type", "sale");
  expect(moves.data?.map(m => m.qty_delta)).toEqual(Array(rounds + 1).fill(-1));
  expect(moves.data?.map(m => m.actor_id).sort()).toEqual([...expected.values()].sort());
});
