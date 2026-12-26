import { expect, type Page } from "@playwright/test";
import { test } from "./browser";
import { prepare, sizes, themes } from "./screens";
import { expenseScreens } from "./expense-screens";
import { confirmation, toastMessage } from "./feedback";

const api = "http://127.0.0.1:54321/test/";
test.beforeEach(async ({ request }) => { await request.post(`${api}reset`); });
async function login(page: Page) {
  await page.goto("/operasional");
  await expect(page).toHaveURL(/\/login\?next=operasional$/);
  await page.locator("#flocktowEmail").fill("sales@example.invalid");
  await page.locator("#flocktowPassword").fill("fixture-only");
  await page.locator("#authSubmit").click();
  await expect(page.getByRole("heading", { name: "Daftar Pengeluaran" })).toBeVisible();
  await expect(page).toHaveURL(/\/operasional$/);
  await page.goto("/operasional"); // no welcome toast in visual reference
  await expect(page.locator(".metric")).toHaveCount(4);
}
for (const size of sizes) for (const theme of themes) {
  test(`Operasional ${size.width}-${theme} sesuai HTML`, async ({ page }) => {
    await page.setViewportSize(size);
    await prepare(page, theme);
    await login(page);
    await expenseScreens(page, `${size.width}-${theme}`);
  });
}
test("Filter, periode, pagination, urutan, CSV dan formulir responsif", async ({ page }) => {
  await prepare(page, "dark");
  await login(page);
  await page.locator(".bar-button").filter({ hasText: "Gaji Karyawan" }).click();
  await expect(page.locator("[data-filter=expCat]")).toHaveValue("Gaji Karyawan");
  await expect(page.locator(".pager")).toContainText("dari 2 data");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ekspor CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("flocktow_operasional.csv");
  const stream = await file.createReadStream();
  const chunks = []; for await (const chunk of stream) chunks.push(chunk);
  const csv = Buffer.concat(chunks).toString();
  expect(csv).toContain("Honor tim operasional");
  expect(csv.split("\r\n")).toHaveLength(3);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.locator("#periodSelect").selectOption("custom");
  await page.locator("#customStart").fill("2026-09-01");
  await page.locator("#customEnd").fill("2026-11-30");
  await page.getByRole("button", { name: "Berikutnya" }).click();
  await expect(page.locator(".pager")).toContainText("11–20 dari 30 data");
  await page.getByRole("searchbox").fill("Internet toko");
  await expect(page.locator(".pager")).toContainText("1–4 dari 4 data");
  await page.getByRole("columnheader", { name: "Nominal" }).press("Enter");
  await expect(page.getByRole("columnheader", { name: "Nominal" })).toHaveAttribute("aria-sort", "ascending");
  await page.getByRole("searchbox").fill("tidak-ada");
  await expect(page.locator(".empty")).toContainText("Data tidak ditemukan");
  await page.getByRole("button", { name: "Tambah Pengeluaran", exact: true }).first().click();
  for (const width of [421, 420, 419]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.locator(".form-grid").evaluate(e => getComputedStyle(e).gridTemplateColumns.split(" ").length)).toBe(width > 420 ? 2 : 1);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tambah Pengeluaran", exact: true }).first()).toBeFocused();
});
test("Tambah, edit, hapus terkonfirmasi dan lampiran tetap lokal", async ({ page, request }) => {
  await prepare(page, "light");
  await login(page);
  await page.getByRole("button", { name: "Tambah Pengeluaran", exact: true }).first().click();
  await page.getByLabel("Tanggal Pengeluaran").fill("2026-11-19");
  await page.getByLabel("Deskripsi", { exact: false }).fill("Biaya uji baru");
  await page.getByLabel("Nominal (Rp)").fill("120000.25");
  await page.getByLabel("Status Pembayaran").selectOption("Belum Dibayar");
  await page.locator("#proofInput").setInputFiles({ name: "bukti.pdf", mimeType: "application/pdf", buffer: Buffer.from("synthetic") });
  await expect(page.locator("#proofPreview")).toContainText("bukti.pdf");
  await page.getByRole("button", { name: "Simpan", exact: true }).dblclick();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("searchbox").fill("Biaya uji baru");
  const row = page.locator("tbody tr");
  await expect(row).toContainText("Belum Dibayar");
  const saved = await (await request.get(`${api}state`)).json();
  expect(saved.commands).toHaveLength(1);
  expect(saved.commands[0].p_command.expense).not.toHaveProperty("proof");
  await row.getByTitle("Edit", { exact: true }).click();
  await page.getByLabel("Status Pembayaran").selectOption("Lunas");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(row).toContainText("Lunas");
  await row.getByTitle("Hapus").click();
  await confirmation(page).getByRole("button", { name: "Batal", exact: true }).click();
  await expect(row).toContainText("Biaya uji baru");
  await row.getByTitle("Hapus").click();
  const dialog = confirmation(page);
  // Hold the browser response after the server executes so double activation
  // and Escape are exercised while the confirmation is still pending.
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/operasional", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch({ maxRedirects: 0 });
    await held;
    await route.fulfill({ response });
  });
  try {
    await dialog.getByRole("button", { name: "Hapus Pengeluaran", exact: true }).click();
    const pending = dialog.getByRole("button", { name: "Memproses…" });
    await expect(pending).toBeDisabled();
    await pending.press("Enter");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
  } finally {
    release();
  }
  await expect(page.locator(".empty")).toBeVisible();
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(3);
});
test("Konflik dan akun berubah menahan simpan; gagal baca tidak memakai demo", async ({ page, request }) => {
  await prepare(page, "dark"); await login(page);
  await page.locator("tbody [data-action=edit]").first().click();
  await request.post(`${api}control`, { data: { conflict: true } });
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(toastMessage(page, "error")).toContainText("berubah di sesi lain");
  await expect(page.getByRole("dialog")).toBeVisible();
  await request.post(`${api}control`, { data: { changedOwner: true } });
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(toastMessage(page, "error").filter({ hasText: "Akun atau bisnis berubah" })).toBeVisible();
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(1);
  await request.post(`${api}control`, { data: { failing: true } });
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("migrasi Tahap 6A");
  await expect(page.getByRole("button", { name: "Tambah Pengeluaran", exact: true })).toBeDisabled();
  await expect(page.locator(".metric")).toHaveCount(0);
});
test("Iklan impor hanya dibaca; refresh mengikuti Undo sumber", async ({ page, request }) => {
  await request.post(`${api}control`, { data: { ad: true } });
  await prepare(page, "dark"); await login(page);
  await page.getByRole("searchbox").fill("Uji impor");
  const row = page.locator("tbody tr");
  await expect(row).toContainText("Saldo iklan");
  await expect(row.getByTitle("Edit", { exact: true })).toHaveCount(0);
  await row.getByTitle("Sumber Smart Import").click();
  await expect(page.getByRole("dialog")).toContainText("Riwayat Import");
  await page.keyboard.press("Escape");
  await request.post(`${api}control`, { data: { undo: true } });
  await page.reload();
  await page.getByRole("searchbox").fill("Uji impor");
  await expect(page.locator(".empty")).toBeVisible();
});

test("Respons simpan hilang: retry formulir mempertahankan identitas permintaan", async ({ page, request }) => {
  await prepare(page, "dark"); await login(page);
  await page.getByRole("button", { name: "Tambah Pengeluaran", exact: true }).first().click();
  await page.getByLabel("Deskripsi").fill("Retry uji");
  await page.getByLabel("Nominal (Rp)").fill("1000");
  await request.post(`${api}control`, { data: { responseLost: true } });
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(toastMessage(page, "error")).toContainText("belum dapat disimpan");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const { rows, commands } = await (await request.get(`${api}state`)).json();
  expect(commands).toHaveLength(2);
  expect(commands[0]).toEqual(commands[1]);
  expect(rows.filter((r: { description: string }) => r.description === "Retry uji")).toHaveLength(1);
});

test("Form lama ditahan bila akses baca gagal; daftar kosong, rusak dan melampaui batas dibedakan", async ({ page, request }) => {
  await prepare(page, "dark"); await login(page);
  await page.locator("tbody [data-action=edit]").first().click();
  await request.post(`${api}control`, { data: { failing: true } });
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  expect((await (await request.get(`${api}state`)).json()).commands).toHaveLength(0);
  for (const control of [{ malformed: true }, { oversized: true }]) {
    await request.post(`${api}control`, { data: control });
    await page.reload();
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    await expect(page.locator(".metric")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tambah Pengeluaran", exact: true })).toBeDisabled();
  }
  await expect(page.getByRole("main").getByRole("alert")).toContainText("10.000");
  await request.post(`${api}control`, { data: { empty: true } });
  await page.getByRole("button", { name: "Coba Refresh Supabase" }).click();
  await expect(page.locator(".empty")).toBeVisible();
  await expect(page.locator(".metric")).toHaveText(["Rp0", "Marketing/Endorsement", "0", "Rp0"]);
  await expect(page.getByRole("button", { name: "Tambah Pengeluaran", exact: true }).first()).toBeEnabled();
});

test("Dua tab: penyegaran silang mempertahankan formulir lama untuk pemeriksaan konflik", async ({ page, context }) => {
  await prepare(page, "dark"); await login(page);
  const other = await context.newPage();
  await prepare(other, "dark");
  await other.goto("/operasional");
  await other.locator("tbody [data-action=edit]").first().click();
  await page.locator("tbody [data-action=edit]").first().click();
  await page.getByLabel("Deskripsi").fill("Perubahan tab pertama");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(other.locator("tbody")).toContainText("Perubahan tab pertama");
  await other.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(toastMessage(other, "error")).toContainText("berubah di sesi lain");
  await expect(other.getByRole("dialog")).toBeVisible();
  await other.close();
});
