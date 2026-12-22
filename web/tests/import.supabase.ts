import { expect, type Page } from "@playwright/test";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { browserClient } from "../src/lib/supabase/browser";
import { configuration } from "../src/lib/supabase/config";
import { test } from "./browser";
import { importFiles, importScreens } from "./import-screens";
import { prepare, sizes, themes } from "./screens";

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
  await expect(page.locator("#siFooter")).toContainText("Pengiriman terputus");
  const stage = (await client.from("import_staging").select("session_id,part")).data;
  expect(stage).toEqual([{ session_id: expect.any(String), part: 1 }]);
  expect((await client.from("marketplace_orders").select("id")).data).toEqual([]);
  expect((await client.from("marketplace_reports").select("id")).data).toEqual([]);
  expect((await client.from("import_changes").select("kind")).data).toEqual([]);
  await confirm(page);
  await expect(page.locator(".siSummary")).toContainText("Rp980.115");
  expect((await client.from("import_batches").select("id,sample,changes")).data)
    .toEqual([{ id: stage![0].session_id, sample: false, changes: 43 }]);
  expect(await snapshot()).toEqual(before);
  await open(page);
  await page.getByRole("button", { name: "CSV Flocktow" }).click();
  await expect(page).toHaveURL(/pratinjau-impor\?buka=csv/);
  await expect(page.locator("#csvFile")).toBeAttached();
  await expect(page.locator("#importConfirm")).toBeDisabled();
});

test("Empat XLSX: 2 bagian, status setelah respons hilang, angka, detail dan impor ulang", async ({ page }) => {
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
    await expect(page.locator(".toast").filter({ hasText: "Impor berhasil" })).toBeVisible();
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
