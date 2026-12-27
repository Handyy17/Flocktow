import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { browserClient } from "../src/lib/supabase/browser";
import { configuration } from "../src/lib/supabase/config";
import { test } from "./browser";
import { importFiles, importScreens } from "./import-screens";
import { emptyHistoryScreens, fixedHistoryClock, history, historyScreens } from "./history-screens";
import { prepare, sizes, themes } from "./screens";
import { toastMessage } from "./feedback";

const business = "20000000-0000-4000-8000-000000000005";
const store = "80000000-0000-4000-8000-000000000001";
const password = "flocktow-local-2";
const csv = (text: string, name = "Shopee.csv") => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
const header = "No. Pesanan,Tanggal,Status,SKU,Jumlah,Harga Unit\n";

async function api(user = "import") {
  const config = configuration();
  if (config.mode !== "supabase") throw Error("Memerlukan Supabase uji.");
  const client = browserClient(config.url, config.key);
  const { error } = await client.auth.signInWithPassword({ email: `${user}@example.invalid`, password });
  if (error) throw error;
  return client;
}

async function login(page: Page, user = "import") {
  await page.goto("/login");
  await page.locator("#flocktowEmail").fill(`${user}@example.invalid`);
  await page.locator("#flocktowPassword").fill(password);
  await page.locator("#authSubmit").click();
  await expect(page.locator(".auth-signed-user")).toHaveText(`${user}@example.invalid`);
  await page.goto("/penjualan");
  await expect(page.locator(".topbar h1")).toHaveText("Penjualan");
}
const open = (page: Page) => page.getByRole("button", { name: "Smart Import", exact: true }).click();
const confirm = (page: Page) => page.locator("#siConfirm").click();

for (const size of sizes) {
  for (const theme of themes) {
    test(`Smart Import Supabase ${size.width}-${theme}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await login(page, "sales-import");
      await expect(page.locator(".metric")).toHaveText(["Rp7.064.000", "Rp3.819.000", "Rp3.245.000", "45,9%"]);
      await expect(page.locator(".pager")).toContainText("dari 26 data");
      await importScreens(page, `${size.width}-${theme}`);
      await expect(page.getByRole("button", { name: "Smart Import", exact: true })).toBeFocused();
      await emptyHistoryScreens(page, `${size.width}-${theme}`);
    });
  }
}

test("Simulasi, breakpoint 620 px dan file rusak tanpa penyimpanan", async ({ page }) => {
  await login(page);
  await open(page);
  await page.locator("[data-sample]").click();
  await expect(page.locator("#siFooter")).toHaveText("Mode simulasi");
  await expect(page.locator(".siStats")).toContainText("Rp212.000");
  await expect(page.locator("#siConfirm")).toBeDisabled();
  for (const width of [621,620,619]) {
    await page.setViewportSize({ width, height: 820 });
    await expect(page.locator("#siFooter")).toHaveCSS("font-size", width > 620 ? "11.5px" : "10px");
  }
  await page.locator("#siFiles").setInputFiles(csv("Rusak", "Shopee.xlsx"));
  await expect(page.locator(".siProblem")).toContainText("Excel rusak");
  await page.locator("[data-problem]").click();
  await page.locator("#siFiles").setInputFiles(csv(header + "02,2026-12-01,Selesai,00098,1,1000"));
  await page.locator("[data-choice]").selectOption({ index: 1 });
  await expect(page.locator("[data-cost]")).toBeDisabled();
  await expect(page.locator("#siConfirm")).toBeEnabled();
  await page.locator(".modal-foot").getByText("Batal").click();
  const client = await api();
  expect((await client.from("import_sessions").select("id")).data).toEqual([]);
});

test("API: tolak tanpa login, beda Owner, asal asing, bagian dan nominal tidak valid", async ({ page, baseURL }) => {
  const request = page.request;
  const headers = { origin: baseURL! };
  const session = crypto.randomUUID();
  const rows = [{ kind: "ad", store, platform: "Shopee", ref: "AD01", name: "Uji", amount: 20, date: "2026-12-01" }];
  const data = { business, session, revision: 0, part: 1, parts: 1, count: 1, files: ["uji.csv"], rows };
  const status = `/api/import?business=${business}&session=${session}&revision=0`;
  expect((await request.post("/api/import", { headers, data })).status()).toBe(401);
  expect((await request.get(status)).status()).toBe(401);
  await login(page, "other");
  expect((await request.post("/api/import", { headers, data })).status()).toBe(403);
  expect((await request.get(status)).status()).toBe(403);
  expect((await request.post("/api/import", { headers: { origin: "https://example.invalid" }, data })).status()).toBe(403);
  for (const invalid of [{ part: 2 }, { rows: [] }, { rows: [{ ...rows[0], amount: -10 }] }, { token: "demo" }]) {
    expect((await request.post("/api/import", { headers, data: { ...data, ...invalid } })).status()).toBe(400);
  }
  expect((await request.post("/api/import", { headers, data: { ...data, files: ["a".repeat(512 * 1024)] } })).status()).toBe(400);
});

test("Riwayat Supabase: dua pembaruan, konflik, pembatalan dan breakpoint 540 px", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize(sizes[0]);
  await prepare(page, "dark");
  await fixedHistoryClock(page);
  await login(page, "sales-import");
  await historyScreens(page);
  await expect(page.getByRole("button", { name: "Riwayat Import", exact: true })).toBeFocused();
  await expect(page.locator(".pager")).toContainText("dari 26 data");
});

test("Bagian kedua terputus: ulangi sesi yang sama, pertahankan stok dan penjualan manual", async ({ page }) => {
  const client = await api("sales-import");
  async function snapshot() {
    const results = await Promise.all([
      client.from("products").select("id,stock_qty,cost_price,updated_at").order("id"),
      client.from("stock_movements").select("*").order("id"),
      client.from("sales_orders").select("*,sales_order_items(*)").eq("source","manual").order("id")
        .order("position", { referencedTable: "sales_order_items" }),
    ]);
    for (const result of results) expect(result.error).toBeNull();
    return results.map(r => r.data);
  }
  const before = await snapshot();
  expect(before[0]).toHaveLength(18);
  expect(before[1]!.length).toBeGreaterThan(18);
  expect(before[2]).toHaveLength(26);
  await login(page, "sales-import");
  await open(page);
  await page.locator("#siFiles").setInputFiles(importFiles());
  await expect(page.locator("#siReview")).not.toContainText("cocok persis");
  await expect(page.locator("#siConfirm")).toBeEnabled();
  // Lose only the second part before it leaves the tab. All acknowledged
  // requests, the retry, confirmation and read-back use the real local stack.
  await page.evaluate(() => {
    const send = window.fetch;
    window.fetch = (input, init) => {
      if (input === "/api/import" && typeof init?.body === "string" && JSON.parse(init.body).part === 2) {
        window.fetch = send;
        return Promise.reject(new TypeError("Offline"));
      }
      return send(input, init);
    };
  });
  await confirm(page);
  await expect(page.getByRole("dialog").getByRole("alert").filter({ hasText: "Pengiriman terputus" })).toBeVisible();
  await expect(toastMessage(page, "error")).toContainText("Penyimpanan Smart Import belum dapat dikonfirmasi");
  await expect(page.locator('[data-sonner-toast][data-type="loading"]')).toHaveCount(0);
  const stage = (await client.from("import_staging").select("session_id,part").not("payload", "is", null)).data;
  expect(stage).toEqual([{ session_id: expect.any(String), part: 1 }]);
  expect((await client.from("marketplace_orders").select("id")).data).toEqual([]);
  expect((await client.from("marketplace_reports").select("id")).data).toEqual([]);
  expect((await client.from("import_changes").select("kind").eq("session_id", stage![0].session_id)).data).toEqual([]);
  await confirm(page);
  await expect(page.locator(".siSummary")).toContainText("Rp980.115");
  await expect(toastMessage(page, "success").filter({ hasText: "Impor berhasil" })).toBeVisible();
  await expect(page.locator('[data-sonner-toast][data-type="loading"]')).toHaveCount(0);
  expect((await client.from("import_batches").select("id,sample,changes").is("undone_at", null)).data)
    .toEqual([{ id: stage![0].session_id, sample: false, changes: 43 }]);
  expect(await snapshot()).toEqual(before);
  await open(page);
  await page.getByRole("button", { name: "CSV Flocktow" }).click();
  await expect(page).toHaveURL(/\/penjualan$/);
  await expect(page.getByRole("dialog")).toContainText("stok berkurang");
  await expect(page.locator("#csvFile")).toBeAttached();
  await expect(page.locator("#importConfirm")).toBeDisabled();
});

test("Empat XLSX: angka, impor ulang dan Undo lintas sesi setelah respons hilang", async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const marker = process.env.FLOCKTOW_TEST_SALE_RESPONSE_MARKER;
  const parts: number[] = [];
  let checked = 0;
  page.on("request", req => {
    if (new URL(req.url()).pathname !== "/api/import") return;
    if (req.method() === "POST") parts.push(req.postDataJSON().part);
    else checked++;
  });
  await login(page);
  await open(page);
  await page.locator("#siFiles").setInputFiles(importFiles());
  await expect(page.locator("#siReview")).toContainText("43 catatan cocok persis");
  expect(parts).toEqual([]);
  if (marker) await writeFile(marker, "", { flag: "wx" });
  try {
    await page.locator("#siConfirm").dblclick();
    await expect(toastMessage(page, "success").filter({ hasText: "Impor berhasil" })).toBeVisible();
    if (marker) expect(checked).toBe(1);
  } finally {
    if (marker) await unlink(marker);
  }
  expect(parts).toEqual([1,2]);
  await expect(page.locator(".pager")).toContainText("dari 24 data");
  await expect(page.locator(".metric")).toHaveText(["Rp3.292.000","Rp1.936.000","Rp1.356.000","41,2%"]);
  await expect(page.locator(".siSummary b")).toHaveText(["24 pesanan","Rp205.000","Rp253.645","Rp375.885","Rp980.115","0"]);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("Ekspor CSV").click()]);
  const exported = await readFile(await download.path(), "utf8");
  expect(exported).toContain('"Sumber","Toko","ID eksternal"');
  expect(exported).toContain('"583290010008000101"');
  await expect(page.getByLabel("Semua sumber")).toHaveValue("Smart Import");
  await page.getByLabel("Semua status").selectOption("Diproses");
  await expect(page.locator("tbody tr")).toHaveCount(4);
  await expect(page.locator(".metric").first()).toHaveText("Rp0");
  await page.getByLabel("Semua status").selectOption("Batal");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByLabel("Semua status").selectOption("Selesai");
  await expect(page.locator(".pager")).toContainText("dari 18 data");
  await page.getByRole("searchbox").fill("583290010008000101");
  await page.locator("[data-action=detail]").click();
  await expect(page.getByRole("dialog")).toContainText("Pencairan / koreksi terakhir");
  await expect(page.getByRole("dialog")).toContainText("Setelah HPP dan biaya");
  await expect(page.getByRole("dialog").getByText("Edit")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.reload();
  await open(page);
  await page.locator("#siFiles").setInputFiles(importFiles());
  await expect(page.locator("#siFooter")).toHaveText("Tidak ada perubahan");
  await expect(page.locator("#siConfirm")).toBeDisabled();
  await expect(page.locator(".siStats")).toContainText("Rp980.115");
  const client = await api();
  expect((await client.from("import_batches").select("sample,changes")).data).toEqual([{ sample: true, changes: 43 }]);
  expect((await client.from("marketplace_reports").select("id")).data).toHaveLength(19);
  expect((await client.from("stock_movements").select("id")).data).toEqual([]);
  await page.close();
  // Independent cookies and storage, emulating a second device.
  const mobile = await browser.newPage({ baseURL, viewport: sizes[2], isMobile: true, hasTouch: true,
    serviceWorkers: "block", locale: "id-ID", timezoneId: "Asia/Jakarta" });
  try {
    await mobile.route("**/*", r => new URL(r.request().url()).origin === baseURL ? r.continue() : r.abort());
    await login(mobile);
    await history(mobile);
    const card = mobile.locator(".ihEntry");
    await expect(card).toContainText("Data contoh Desember 2026");
    await expect(card).toContainText("24 pesanan baru · 19 rincian keuangan");
    await card.getByText("4 file sumber").click();
    await expect(card.locator(".ihSource")).toHaveCount(4);
    await card.getByText("Nomor transaksi (24)").click();
    await expect(card.locator(".ihRefs")).toContainText("TT-583290010008000101");
    await card.getByText("Undo Import").click();
    await expect(mobile.locator(".ihImpact li")).toHaveText(["Hapus 24 pesanan dari impor ini","Batalkan perubahan pada 19 rincian keuangan"]);
    await mobile.locator(".modal-foot").getByText("Batal").click();
    expect((await client.from("import_undos").select("session_id")).data).toEqual([]);
    await card.getByText("Undo Import").click();
    if (marker) await writeFile(marker, "", { flag: "wx" });
    try {
      await mobile.locator('[data-action="confirmUndo"]').dblclick();
      await expect(toastMessage(mobile, "success").filter({ hasText: "Undo berhasil" })).toBeVisible();
    } finally {
      if (marker) await unlink(marker);
    }
    await mobile.reload();
    await history(mobile);
    await expect(card).toContainText("Dibatalkan pada");
    await expect(card.locator("button")).toHaveCount(0);
    await expect(mobile.locator(".siTop")).toContainText("0 impor aktif");
    expect(await mobile.pageErrors()).toEqual([]);
  } finally { await mobile.close(); }
  for (const table of ["marketplace_orders","marketplace_cash","marketplace_expenses"] as const)
    expect((await client.from(table).select("id")).data).toEqual([]);
  for (const table of ["marketplace_reports","stock_movements","sales_order_items"] as const)
    expect((await client.from(table).select("id")).data).toEqual([]);
  expect((await client.from("products").select("stock_qty")).data?.map(p => p.stock_qty)).toEqual(Array(12).fill(0));
  expect((await client.from("import_undos").select("session_id")).data).toHaveLength(1);
});

test("Penghasilan dan iklan sebelum pesanan, HPP SKU baru, retur, dan koreksi tanpa stok", async ({ page }) => {
  await login(page);
  await open(page);
  await page.locator("#siFiles").setInputFiles([
    csv("Order ID,Settlement Date,Transaction ID,Total Settlement,Refund\n00001,2026-12-08,A,70000,10000"),
    csv("Date,Campaign,Spend\n2026-12-09,Coba,1000", "Shopee-iklan.csv"),
  ]);
  await expect(page.locator("#siResult")).toContainText("1 nomor belum cocok");
  await confirm(page);
  await expect(page.locator("#si")).toHaveCount(0);
  await open(page);
  await expect(page.locator("#si .note-box")).toContainText("1 pesanan masih menunggu");
  await page.locator("#siFiles").setInputFiles([
    csv(header + "00001,2026-12-03,Retur,00098,2,50000"),
    csv("Order ID,Return Status,Refund,SKU\n00001,Selesai,10000,00098", "Shopee-retur.csv"),
  ]);
  await page.locator("[data-cost]").fill("15000");
  await expect(page.locator(".siStats")).toContainText("Rp40.000");
  await confirm(page);
  await expect(page.locator("#si")).toHaveCount(0);
  await page.getByLabel("Semua status").selectOption("Retur");
  await page.locator('[data-id="00001"][data-action="detail"]').click();
  await expect(page.getByRole("dialog")).toContainText("Retur 00098");
  await page.locator("#siReturn0").fill("1");
  await page.getByText("Simpan koreksi HPP").click();
  await expect(page.locator(".metric")).toHaveText(["Rp90.000","Rp15.000","Rp75.000","83,3%"]);
  const client = await api();
  expect((await client.from("marketplace_expenses").select("campaign,amount")).data).toEqual([{ campaign: "Coba", amount: 1000 }]);
  expect((await client.from("products").select("stock_qty,cost_price").eq("sku","00098")).data).toEqual([{ stock_qty: 0, cost_price: 15000 }]);
  expect((await client.from("stock_movements").select("id")).data).toEqual([]);
  await open(page);
  await page.locator("#siFiles").setInputFiles(csv(header + "00001,2026-12-03,Retur,00098,2,50000"));
  await expect(page.locator("#siFooter")).toHaveText("Tidak ada perubahan");
  await expect(page.locator(".siStats")).toContainText("Rp55.000");
  await expect(page.locator("#siConfirm")).toBeDisabled();
});

test("Konfirmasi bersamaan dan tab lama: hanya satu revisi dan satu entri per perubahan", async () => {
  const client = await api();
  const { data } = await client.from("import_settings").select("revision").single();
  const args = { p_business_id: business, p_revision: data!.revision, p_session: crypto.randomUUID() };
  const payload = { ...args, p_part: 1, p_parts: 1, p_files: ["uji.csv"], p_count: 1, p_rows: [
    { kind: "ad", platform: "Shopee", store, ref: "AD-01", name: "Serentak", date: "2026-12-19", amount: 5000 },
  ] };
  const stale = { ...args, p_session: crypto.randomUUID() };
  for (const input of [payload, { ...payload, ...stale }]) expect((await client.rpc("flocktow_stage_import", input)).error).toBeNull();
  const results = await Promise.all([client.rpc("flocktow_import_sales", args), client.rpc("flocktow_import_sales", args)]);
  expect(results.map(r => r.data)).toEqual([1,1]);
  expect((await client.rpc("flocktow_import_sales", stale)).error?.message).toContain("berubah");
  expect((await client.from("import_changes").select("kind").eq("session_id", args.p_session)).data).toEqual([{ kind: "ad" }]);
});

test("Undo sebagian sesi campuran melindungi edit penjualan manual, stok dan iklan", async ({ page }) => {
  const client = await api();
  const { data: item } = await client.from("products").select("id,cost_price").eq("sku","FLK-1001").single();
  expect((await client.rpc("flocktow_change_stock", { p_product_id: item!.id, p_delta: 8, p_kind: "stock_in", p_reason: "Uji" })).error).toBeNull();
  const order = { customer: "Contoh", platform: "Offline", date: "2026-12-01", state: "Selesai", shipStatus: "Dikirim",
    payStatus: "Lunas", method: "Tunai", notes: "", discount: 0, fee: 0,
    items: [{ productId: item!.id, qty: 1, price: 80000, expectedCost: item!.cost_price }] };
  const sale = await client.rpc("flocktow_create_sale", { p_business_id: business, p_request_id: crypto.randomUUID(), p_order: order });
  expect(sale.error).toBeNull();
  await login(page);
  await open(page);
  await page.locator("#siFiles").setInputFiles([
    ...importFiles().map(path => ({ name: path.split(/[\\/]/).at(-1)!, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: readFileSync(path) })),
    csv(header + "NON-SAMPLE,2026-12-12,Selesai,FLK-1002,1,90000"),
    csv("Date,Campaign,Spend\n2026-12-12,Iklan Gabungan,35000", "Shopee-iklan.csv"),
  ]);
  await expect(page.locator("#siReview")).toContainText("43 catatan cocok persis");
  await confirm(page);
  await expect(page.locator("#si")).toHaveCount(0);
  const changed = await client.rpc("flocktow_update_sale", { p_business_id: business, p_order_id: sale.data!, p_version: 1,
    p_order: { ...order, customer: "Setelah impor", items: [{ ...order.items[0], qty: 2 }] } });
  expect(changed.error).toBeNull();
  const snapshot = async () => Promise.all([
    client.from("products").select("*").order("id"),
    client.from("sales_orders").select("*,items:sales_order_items(*)").eq("id",sale.data!),
    client.from("stock_movements").select("*").order("id"),
    client.from("marketplace_expenses").select("*").order("id"),
  ]).then(results => results.map(r => { expect(r.error).toBeNull(); return r.data; }));
  const before = await snapshot();
  await history(page);
  await page.locator(".ihEntry").filter({ hasText: "Data contoh" }).first().getByText("Undo Import").click();
  await expect(page.locator(".ihImpact")).not.toContainText("iklan");
  await page.getByText("Konfirmasi Undo").click();
  await expect(page.locator("#si")).toHaveCount(0);
  expect(await snapshot()).toEqual(before);
  expect((await client.from("marketplace_orders").select("external_id").eq("external_id","NON-SAMPLE")).data).toHaveLength(1);
  expect((await client.from("marketplace_expenses").select("amount").eq("campaign","Iklan Gabungan")).data).toEqual([{ amount: 35000 }]);
  await history(page);
  await expect(page.locator(".ihEntry").first()).toContainText("Dibatalkan");
  await expect(page.locator(".ihEntry").nth(1)).toContainText("Tersimpan");
});

test("CSV Flocktow: dua order, mutasi susulan dan dua Undo serentak hanya mengompensasi sekali", async ({ page }) => {
  const [client, other] = await Promise.all([api("sales-import"), api("sales-import")]);
  const product = () => client.from("products").select("id,stock_qty,business_id").eq("sku","FLK-1002").single();
  const initial = (await product()).data!;
  await login(page, "sales-import");
  await open(page);
  await page.getByRole("button", { name: "CSV Flocktow" }).click();
  const [template] = await Promise.all([page.waitForEvent("download"), page.getByText("Unduh Template CSV").click()]);
  expect(await readFile(await template.path(), "utf8")).toContain('"No Order","Tanggal","Customer"');
  const file = csv("No Order,Tanggal,Customer,Platform,SKU,Qty,Harga Unit\n" +
    "001,2026-12-19,Contoh,Offline,FLK-1002,1,100000\n001,2026-12-19,Contoh,Offline,FLK-1002,2,120000\n" +
    "002,2026-12-19,Contoh,Offline,FLK-1002,1,50000", "flocktow.csv");
  await page.locator("#csvFile").setInputFiles(file);
  await expect(page.locator("#importPreview")).toContainText("2 pesanan sesuai dari 3 baris");
  await page.locator("[data-mapping=sku]").selectOption("-1");
  await expect(page.locator("#importConfirm")).toBeDisabled();
  await page.locator("[data-mapping=sku]").selectOption("4");
  const marker = process.env.FLOCKTOW_TEST_SALE_RESPONSE_MARKER;
  if (marker) await writeFile(marker, "", { flag: "wx" });
  try {
    const check = marker && page.waitForResponse(r => r.request().method() === "GET" && r.url().includes("/api/import?"));
    await page.locator("#importConfirm").dblclick();
    if (check) expect(await (await check).json()).toMatchObject({ committed: true });
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } finally {
    if (marker) await unlink(marker);
  }
  await expect(page.locator(".metric").first()).toHaveText("Rp390.000");
  expect((await product()).data!.stock_qty).toBe(initial.stock_qty-4);
  await page.locator('[data-id="001"][data-action="detail"]').click();
  await expect(page.getByRole("dialog")).toContainText("Impor CSV");
  await expect(page.getByRole("dialog").getByText("Edit")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await history(page);
  await page.locator(".ihEntry").filter({ hasText: "CSV Flocktow" }).getByText("Undo Import").click();
  await expect(page.locator("#si")).toContainText("dikembalikan melalui mutasi baru");
  const session = (await client.from("import_batches").select("id").eq("csv",true).single()).data!.id;
  const key = { p_business_id: initial.business_id, p_session: session, p_sample: false };
  const result = await other.rpc("flocktow_preview_undo", key);
  expect(result.error).toBeNull();
  const guard = (result.data as { guard: string }).guard;
  expect((await other.rpc("flocktow_change_stock", { p_product_id: initial.id, p_delta: 5, p_kind: "stock_in", p_reason: "Uji" })).error).toBeNull();
  const responses = await Promise.all([client, other].map(c => c.rpc("flocktow_undo_import", { ...key, p_guard: guard })));
  expect(responses.map(r => r.data).sort()).toEqual([false,true]);
  await page.getByText("Konfirmasi Undo").click();
  await expect(toastMessage(page, "info").filter({ hasText: "sudah dibatalkan" })).toBeVisible();
  expect((await product()).data!.stock_qty).toBe(initial.stock_qty+5);
  expect((await client.from("sales_orders").select("id").eq("source","flocktow_csv")).data).toEqual([]);
  expect((await client.from("stock_movements").select("reference,qty_delta").eq("movement_type","sale_cancel")
    .in("reference",["001","002"]).order("reference")).data).toEqual([{ reference: "001", qty_delta: 3 }, { reference: "002", qty_delta: 1 }]);
});

test("Riwayat: pagination, tab lama dan pergantian Owner saat pratinjau Undo", async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const client = await api();
  async function addAd(n: number) {
    const rev = (await client.from("import_settings").select("revision").single()).data!.revision;
    const args = { p_business_id: business, p_session: crypto.randomUUID(), p_revision: rev };
    const ad = { kind: "ad", store, platform: "Shopee", ref: `Page-${n}`, name: `Riwayat ${n}`, amount: 100, date: "2026-12-01" };
    expect((await client.rpc("flocktow_stage_import", { ...args, p_part: 1, p_parts: 1, p_files: [`riwayat-${n}.csv`],
      p_count: 1, p_rows: [ad] })).error).toBeNull();
    expect((await client.rpc("flocktow_import_sales", args)).data).toBe(1);
    return { p_business_id: business, p_session: args.p_session, p_sample: false };
  }
  const first = await addAd(0);
  for (let i=1; i<=10; i++) await addAd(i);
  const other = await api("sales-import");
  expect((await other.from("import_batches").select("id").eq("business_id",business)).data).toEqual([]);
  expect((await other.from("import_undos").select("actor").eq("business_id",business)).data).toEqual([]);
  expect((await other.rpc("flocktow_preview_undo", first)).error?.code).toBe("42501");
  expect((await other.rpc("flocktow_undo_import", { ...first, p_guard: "a".repeat(64) })).error?.code).toBe("42501");
  await login(page);
  await history(page);
  const dialog = page.getByRole("dialog");
  const entry = dialog.locator(".ihEntry");
  await expect(entry).toHaveCount(10);
  await dialog.getByText("Berikutnya").click();
  await entry.first().getByText("1 file sumber").click();
  await expect(entry.first().locator(".ihSource")).toHaveText("riwayat-0.csv");
  await entry.first().getByText("Undo Import").click();
  await expect(page.locator(".ihImpact")).toHaveText("Batalkan perubahan pada 1 biaya iklan");
  const latest = await addAd(11);
  await dialog.getByText("Konfirmasi Undo").click();
  await expect(dialog.getByRole("alert")).toContainText("Data berubah");
  await expect(dialog.getByText("Konfirmasi Undo")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Kembali", exact: true }).click();
  await dialog.getByText("Sebelumnya").click();
  await entry.first().getByText("Undo Import").click();
  await expect(dialog.getByText("Konfirmasi Undo")).toBeVisible();
  const next = await browser.newPage({ baseURL, serviceWorkers: "block" });
  try {
    await next.route("**/*", r => new URL(r.request().url()).origin === baseURL ? r.continue() : r.abort());
    await login(next, "other");
    await page.context().clearCookies();
    await page.context().addCookies(await next.context().cookies());
  } finally { await next.close(); }
  await dialog.getByText("Konfirmasi Undo").click();
  await expect(page.locator(".auth-signed-user")).toHaveText("other@example.invalid");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".empty")).toBeVisible();
  expect((await client.from("import_undos").select("actor").in("session_id", [first.p_session,latest.p_session])).data).toEqual([]);
  expect((await client.from("marketplace_expenses").select("id").like("campaign","Riwayat %")).data).toHaveLength(12);
});

test("Tab ditutup saat staging: konfirmasi ditolak dan riwayat kosong untuk sesi itu", async ({ page, baseURL }) => {
  const client = await api();
  const rev = (await client.from("import_settings").select("revision").single()).data!.revision;
  const session = crypto.randomUUID();
  await login(page);
  const rows = [{ kind: "ad", store, platform: "Shopee", ref: "CLOSE", name: "Tutup tab", amount: 100, date: "2026-12-01" }];
  const response = await page.request.post("/api/import", { headers: { origin: baseURL! },
    data: { business, session, revision: rev, files: ["tutup.csv"], rows, part: 1, parts: 2, count: 2 } });
  expect(response.status()).toBe(200);
  await page.close();
  const result = await client.rpc("flocktow_import_sales", { p_business_id: business, p_session: session, p_revision: rev });
  expect(result.error?.message).toContain("belum lengkap");
  expect((await client.from("import_batches").select("id").eq("id", session)).data).toEqual([]);
  expect((await client.from("marketplace_reports").select("id").eq("external_id","CLOSE")).data).toEqual([]);
});
