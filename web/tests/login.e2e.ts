import { expect } from "@playwright/test";
import { signIn, test } from "./browser";
import { confirmation, toastMessage } from "./feedback";
import { account, checkLoginBreakpoints, prepare, sizes, snapshot, themes } from "./screens";
import symbols from "../src/lib/branding/material-symbols.json";

for (const size of sizes) {
  for (const theme of themes) {
    const suffix = `${size.width}-${theme}`;
    test(`Login ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/login");
      await expect(page.locator("canvas")).toHaveAttribute("width", /\d+/);
      await expect(page.getByRole("group", { name: "Pilih animasi" }).getByRole("button")).toHaveText(["Wave", "Bars", "Galaxy"]);
      await expect(page.getByRole("button", { name: "Putar animasi" })).toBeVisible();
      await expect(page.getByRole("status")).toHaveText("Mode demo · Gunakan akun contoh.");
      await expect(page.getByRole("button", { name: /Auto:/ })).toHaveText("Auto");
      await expect(page.getByRole("switch", { name: "Animasi" })).toBeChecked();
      await snapshot(page, `login-switch-${suffix}`);
      if (theme === "dark") {
        for (const name of ["Bars", "Galaxy"]) {
          await page.getByRole("button", { name, exact: true }).click();
          const scene = name === "Bars" ? "Bars-3d" : name;
          await expect(page.locator(".auth-art")).toHaveScreenshot(["ui-6f", `login-${scene}-${size.width}.png`]);
        }
      }
      if (suffix === "390-dark") {
        await page.locator("#flocktowEmail").fill(account.email);
        await page.locator("#flocktowPassword").fill("salah");
        await page.locator("#authSubmit").click();
        await expect(page.locator("form").getByRole("alert")).toHaveText("Email atau kata sandi salah. Periksa kembali dan coba lagi.");
        await snapshot(page, "login-switch-gagal");
      }
    });
  }
}

test("Validasi wajib, ikon kata sandi panjang dan batas 960 px", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator(".app")).toHaveCount(0);
  await checkLoginBreakpoints(page);
  await page.locator("#authSubmit").click();
  await expect(page.locator("#flocktowEmail")).toBeFocused();
  const password = page.locator("#flocktowPassword");
  await password.fill("1234567890".repeat(15));
  await expect(page.locator(".auth-toggle path")).toHaveAttribute("d", symbols.eye);
  await page.getByRole("button", { name: "Lihat kata sandi" }).click();
  await expect(page.locator(".auth-toggle path")).toHaveAttribute("d", symbols["eye-off"]);
  expect(await password.evaluate(input => input.getBoundingClientRect().right <= input.nextElementSibling!.getBoundingClientRect().left)).toBe(true);
  await expect(page.locator("#flocktowPassword")).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Sembunyikan kata sandi" }).click();
  await expect(page.locator("#flocktowPassword")).toHaveAttribute("type", "password");
});

test("Lebar Bars mengikuti Grafik 3D tanpa menggeser formulir", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  const art = page.locator("canvas");
  for (const width of [1920, 1440, 1024, 961, 960, 900, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole("button", { name: "Wave" }).click();
    const form = await page.locator(".auth-card").boundingBox();
    await page.getByRole("button", { name: "Bars" }).click();
    const expected = width > 960 ? width * .59 - 1 : width;
    expect(Math.abs((await art.boundingBox())!.width - expected)).toBeLessThan(.02);
    await expect(art).toHaveAttribute("width", String(Math.round(expected)));
    expect(await page.locator(".auth-card").boundingBox()).toEqual(form);
  }
});

test("Bars menggambar setiap frame pada simulasi 60, 90, 120 dan 144 Hz", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.getByRole("button", { name: "Bars" }).click();
  await expect(page.locator(".auth-bars")).toHaveAttribute("width", /\d+/);
  const counts = await page.evaluate(async () => {
    const canvas = document.querySelector("canvas")!;
    const context = canvas.getContext("2d")!;
    const paint = context.fillRect.bind(context);
    let frames = 0;
    context.fillRect = (...args) => { frames++; paint(...args); };
    const next = window.requestAnimationFrame.bind(window);
    let queue: FrameRequestCallback[] = [];
    window.requestAnimationFrame = callback => queue.push(callback);
    document.querySelector<HTMLButtonElement>(".auth-motion")!.click();
    await new Promise(next);
    await new Promise(next);
    let time = 0;
    function tick() {
      const callbacks = queue;
      queue = [];
      for (const callback of callbacks) callback(time);
    }
    tick();
    return [60, 90, 120, 144].map(hz => {
      frames = 0;
      for (let i = 0; i < 12; i++) {
        time += 1000 / hz;
        tick();
      }
      return frames;
    });
  });
  expect(counts).toEqual([12, 12, 12, 12]);
});

test("Sakelar menyembunyikan animasi dan kontrol tanpa menghapus isian login", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  const toggle = page.getByRole("switch", { name: "Animasi" });
  const auto = page.getByRole("button", { name: /Auto:/ });
  const email = page.locator("#flocktowEmail");
  for (const width of [320, 360, 380, 381, 390, 960, 961, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const brand = (await page.locator(".auth-brand").boundingBox())!;
    expect(brand.x + brand.width).toBeLessThan((await auto.boundingBox())!.x);
  }
  await expect(toggle.locator("path")).toHaveAttribute("d", symbols["toggle-on"]);
  await email.fill(account.email);
  await page.getByRole("button", { name: "Bars" }).click();
  await auto.click();
  await toggle.press("Space");
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeFocused();
  await expect(toggle.locator("path")).toHaveAttribute("d", symbols["toggle-off"]);
  await expect(page.locator(".auth-hero button")).toHaveCount(1);
  await expect(page.locator("canvas, .auth-choices")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(email).toBeFocused();
  await expect(email).toHaveValue(account.email);
  await toggle.press("Enter");
  await expect(toggle).toBeChecked();
  await expect(page.locator("canvas.auth-bars")).toHaveAttribute("width", "849");
  await expect(auto).toHaveAttribute("aria-pressed", "false");
  await page.setViewportSize({ width: 320, height: 568 });
  await toggle.click();
  await expect(page.locator(".auth-hero button")).toHaveCount(1);
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.locator("#flocktowPassword").fill(account.password);
  await page.locator("#authSubmit").click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("Keyboard, jeda, gerak terbatas dan pergantian setiap delapan detik", async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  const mode = page.locator('.auth-choices [aria-pressed="true"]');
  const auto = page.getByRole("button", { name: /Auto:/ });
  const pixels = () => page.locator("canvas").evaluate(c => (c as HTMLCanvasElement).toDataURL());
  await expect(mode).toHaveText("Wave");
  await expect(auto).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Tab");
  await expect(auto).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("switch", { name: "Animasi" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowLeft");
  await expect(mode).toHaveText("Galaxy");
  await expect(mode).toBeFocused();
  await page.keyboard.press("2");
  await expect(mode).toHaveText("Bars");
  await auto.click();
  await expect(auto).toHaveAttribute("aria-pressed", "true");
  await expect(auto.locator("path")).toHaveAttribute("d", symbols.check);
  await expect(page.getByRole("button", { name: "Jeda animasi" })).toBeVisible();
  const start = await pixels();
  await page.clock.runFor(120);
  expect(await pixels() !== start).toBe(true);
  await page.getByRole("button", { name: "Jeda animasi" }).click();
  await expect(page.getByRole("button", { name: "Putar animasi" })).toBeVisible();
  const frozen = await pixels();
  await page.clock.fastForward(8500);
  expect(await pixels() === frozen).toBe(true);
  await expect(mode).toHaveText("Bars");
  await page.getByRole("button", { name: "Putar animasi" }).click();
  await page.clock.runFor(80);
  const visibility = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await visibility(true);
  const background = await pixels();
  await page.clock.fastForward(8500);
  expect(await pixels() === background).toBe(true);
  await expect(mode).toHaveText("Bars");
  await visibility(false);
  await page.clock.runFor(80);
  await page.clock.fastForward(8100);
  await expect(mode).toHaveText("Galaxy");
  await page.getByRole("button", { name: "Wave" }).click();
  await expect(auto).toHaveAttribute("aria-pressed", "false");
  await page.locator("#flocktowPassword").pressSequentially("321");
  await expect(mode).toHaveText("Wave");
  await page.locator("canvas").dispatchEvent("contextlost");
  await expect(page.locator(".auth-static")).toBeVisible();
  await expect(page.locator("#flocktowPassword")).toHaveValue("321");
});

test("Tampilan 200% pada layar 1280 × 800: formulir dan kontrol dapat dijangkau", async ({ browser, baseURL }) => {
  // At 200% desktop zoom the CSS viewport halves and the pixel ratio doubles.
  const page = await browser.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  try {
    await page.goto(`${baseURL}/login`);
    await expect(page.locator("canvas")).toHaveAttribute("width", "1280");
    await page.getByRole("button", { name: "Galaxy" }).click();
    await page.getByLabel("Alamat email").fill("a".repeat(60) + "@example.invalid");
    await page.locator("#flocktowPassword").fill("salah");
    await page.locator("#authSubmit").click();
    await expect(page.locator("form [role=alert]")).toContainText("Email atau kata sandi salah");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(640);
  } finally { await page.close(); }
});

test("Formulir tetap berfungsi saat Canvas tidak tersedia", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { value: () => null }));
  await page.goto("/login");
  await expect(page.locator(".auth-static")).toBeVisible();
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("Akses tamu, login demo, muat ulang, batal dan konfirmasi logout", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator(".sidebar")).toHaveCount(0);
  await signIn(page);
  await expect(toastMessage(page, "success")).toHaveText("Selamat datang di Flocktow.");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.reload();
  await expect(page.locator(".auth-signed-user")).toHaveText(account.email);
  const logout = page.getByRole("button", { name: "Keluar" });
  await logout.click();
  await confirmation(page).getByRole("button", { name: "Batal", exact: true }).click();
  await expect(logout).toBeFocused();
  await expect(page.locator(".sidebar")).toBeVisible();
  await logout.click();
  await confirmation(page).getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Anda telah keluar dari akun.");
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
  await expect(page.locator("form").getByRole("alert")).toContainText("Email atau kata sandi salah");
  await expect(page.locator("#authSubmit")).toBeEnabled();
  expect(submissions).toBe(1);
});
