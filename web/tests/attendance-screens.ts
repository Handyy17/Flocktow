import { expect, type Page } from "@playwright/test";
import { screenshotName, snapshot } from "./screens";

export const attendanceNote = "Jam kerja mengikuti WIB. Shift malam dihitung pada tanggal mulai. Koreksi absensi menyimpan alasan dan riwayat perubahan.";

export async function attendanceScreens(page: Page, suffix: string) {
  await expect(page.locator(".topbar h1")).toHaveText("Absensi Host");
  await expect(page.getByText("Mode Host", { exact: true })).toHaveCount(0);
  await expect(page.locator(".metric")).toHaveText(["5", "0", "0", "315.3 jam"]);
  await expect(page.locator(".pager")).toContainText("1–10 dari 40 data");
  await expect(page.getByText("Jadwal berulang untuk pekan 14 Des 2026 – 20 Des 2026")).toBeVisible();
  await page.screenshot({ fullPage: true, animations: "disabled" });
  await snapshot(page, `absensi-${suffix}`);
  await expect(page).toHaveScreenshot(screenshotName(`absensi-full-${suffix}`), { fullPage: true });

  await page.getByRole("button", { name: "Kelola Host", exact: true }).first().click();
  await expect(page.getByRole("dialog")).toContainText("Kelola Host & Shift");
  await page.mouse.move(0, 0);
  // The extra weekdays below the grid change the centered dialog's height.
  // Start both grids at the same vertical origin for the field-only capture.
  await page.locator(".overlay").evaluate(el => { el.style.alignItems = "flex-start"; });
  await expect(page.locator("#hostForm .form-grid")).toHaveScreenshot(`absensi-host-${suffix}.png`);
  await page.keyboard.press("Escape");
  const host = page.locator("[data-filter=attHost]");
  await host.selectOption({ label: "Nabila" });
  await expect(page.locator(".pager")).toContainText("1–8 dari 8 data");
  await host.focus();
  await snapshot(page, `absensi-filter-${suffix}`);
  const status = page.locator("[data-filter=attStatus]");
  await status.selectOption("Izin");
  await expect(page.locator(".empty")).toBeVisible();
  await status.focus();
  await snapshot(page, `absensi-kosong-${suffix}`);
  await page.getByRole("button", { name: "Reset Filter", exact: true }).click();
  await page.getByRole("button", { name: "Koreksi", exact: true }).first().click();
  await expect(page.getByRole("dialog")).toContainText("Belum ada koreksi.");
  await snapshot(page, `absensi-koreksi-${suffix}`);
}
