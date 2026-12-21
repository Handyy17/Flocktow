import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { account, checkBreakpoints, checkDashboard, checkLoginBreakpoints, dashboardStates, prepare, sizes, snapshot, themes } from "./screens";
import { inventoryRows, stockScreens } from "./stock-screens";

const source = readFileSync(resolve(process.cwd(), "../index.html"), "utf8");
const original = source.replace(/\r?\n/g, "\r\n");
const fingerprint = "ecdcc573e02d37cd2d8f7919c8f886dc246150bd071f1baadffa286e80204891";
const origin = "http://flocktow-reference.test/";

// Only the test browser receives this response. Strip both the CDN and project
// configuration before navigation; no requests are forwarded to a network.
async function legacy(page: Page, signedIn: boolean, stock = false) {
  expect(createHash("sha256").update(original).digest("hex")).toBe(fingerprint);
  const html = source.replace(/<script src="https:\/\/cdn\.jsdelivr\.net[^]*?<\/script>\s*<script>[^]*?<\/script>/, `
    <script>
      const FLOCKTOW_SUPABASE_CONFIG = {url: "https://fixture.supabase.co", publishableKey: "fixture"};
      const fixture = {id:"synthetic", email:${JSON.stringify(account.email)}};
      window.supabase = {createClient: () => ({
        auth: {
          getUser: async () => (${signedIn ? "{data:{user:fixture}}" : "{data:{user:null},error:{message:'Auth session missing!'}}"}),
          onAuthStateChange() {},
          signInWithPassword: async () => ({error:{message:"Invalid login credentials"}})
        },
        from: table => ({
          select(){return this}, eq(){return this}, order(){return this},
          limit:async () => ({data:[{id:"demo"}]}),
          range:async (start,end) => ({data:(${JSON.stringify(stock ? inventoryRows : {})}[table] || []).slice(start,end+1)})
        })
      })};
    </script>`);
  expect(html.includes("cdn.jsdelivr.net") || html.includes("sb_publishable_")).toBe(false);
  await page.context().route("**/*", (route) => route.request().url() === origin
    ? route.fulfill({ contentType: "text/html; charset=utf-8", body: html })
    : route.abort());
  await page.goto(stock ? `${origin}#stok` : origin);
  expect(await page.pageErrors()).toEqual([]);
}

test("HTML breakpoints", async ({ page, context }) => {
  await prepare(page, "dark");
  await legacy(page, false);
  await checkLoginBreakpoints(page);
  await context.unrouteAll();
  await legacy(page, true);
  await checkBreakpoints(page);
});

for (const size of sizes) {
  for (const theme of themes) {
    const suffix = `${size.width}-${theme}`;
    test(`HTML stok ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, true, true);
      await stockScreens(page, suffix);
    });
    test(`HTML full dashboard ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, true);
      await checkDashboard(page, theme);
      await expect(page).toHaveScreenshot(`dashboard-full-${suffix}.png`, { fullPage: true });
    });
    test(`HTML login ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, false);
      await expect(page.getByRole("status")).toHaveText("Silakan login dengan akun yang sudah dibuat.");
      await snapshot(page, `login-${suffix}`);
      if (suffix === "390-dark") {
        await page.locator("#flocktowEmail").fill(account.email);
        await page.locator("#flocktowPassword").fill("salah");
        await page.locator("#authSubmit").click();
        await expect(page.getByRole("status")).toContainText("Login gagal");
        await snapshot(page, "login-gagal");
      }
    });
    test(`HTML dashboard ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, true);
      await checkDashboard(page, theme);
      await snapshot(page, `dashboard-${suffix}`);
      if (suffix === "1440-dark") await dashboardStates(page);
      if (suffix === "390-light") {
        await page.getByRole("button", { name: "Buka menu" }).click();
        await snapshot(page, "menu-mobile");
      }
    });
  }
}
