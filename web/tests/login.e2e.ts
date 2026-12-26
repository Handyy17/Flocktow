import { expect } from "@playwright/test";
import { signIn, test } from "./browser";
import { confirmation, toastMessage } from "./feedback";
import { account, checkLoginBreakpoints, prepare, sizes, snapshot, themes } from "./screens";

for (const size of sizes) {
  for (const theme of themes) {
    const suffix = `${size.width}-${theme}`;
    test(`Login ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await page.goto("/login");
      await expect(page.getByRole("status")).toHaveText("Silakan login dengan akun yang sudah dibuat.");
      await snapshot(page, `login-${suffix}`);
      if (suffix === "390-dark") {
        await page.locator("#flocktowEmail").fill(account.email);
        await page.locator("#flocktowPassword").fill("salah");
        await page.locator("#authSubmit").click();
        await expect(page.locator("form").getByRole("alert")).toHaveText("Login gagal: Invalid login credentials");
        await snapshot(page, "login-gagal");
      }
    });
  }
}

test("Validasi wajib, tampil/sembunyikan password dan batas 850 px", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator(".app")).toHaveCount(0);
  await checkLoginBreakpoints(page);
  await page.locator("#authSubmit").click();
  await expect(page.locator("#flocktowEmail")).toBeFocused();
  await page.getByRole("button", { name: "Tampilkan password" }).click();
  await expect(page.locator("#flocktowPassword")).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Sembunyikan password" }).click();
  await expect(page.locator("#flocktowPassword")).toHaveAttribute("type", "password");
});

test("Akses tamu, login demo, muat ulang, batal dan konfirmasi logout", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator(".sidebar")).toHaveCount(0);
  await signIn(page);
  await expect(toastMessage(page, "success")).toHaveText("Login berhasil. Selamat datang di Flocktow.");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.reload();
  await expect(page.locator(".auth-signed-user")).toHaveText(account.email);
  const logout = page.getByRole("button", { name: "Logout" });
  await logout.click();
  await confirmation(page).getByRole("button", { name: "Batal", exact: true }).click();
  await expect(logout).toBeFocused();
  await expect(page.locator(".sidebar")).toBeVisible();
  await logout.click();
  await confirmation(page).getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Anda berhasil logout.");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
});

test("Submit login ganda hanya mengirim satu permintaan", async ({ page }) => {
  await page.goto("/login");
  await page.locator("#flocktowEmail").fill(account.email);
  await page.locator("#flocktowPassword").fill("salah");
  let submissions = 0;
  page.on("request", request => { if (request.method() === "POST") submissions++; });
  await page.locator("form").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(page.locator("form").getByRole("alert")).toContainText("Login gagal");
  await expect(page.locator("#authSubmit")).toBeEnabled();
  expect(submissions).toBe(1);
});
