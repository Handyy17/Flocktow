import { expect, type Page } from "@playwright/test";
import { demoSession, test } from "./browser";
import { menus } from "../src/lib/navigation";
import symbols from "../src/lib/branding/material-symbols.json";

async function logo(page: Page, selector: string) {
  const mark = page.locator(selector);
  await expect(mark).toBeVisible();
  const url = await mark.evaluate(el => getComputedStyle(el).backgroundImage);
  expect(url.startsWith('url("data:image/webp;base64,')).toBe(true);
  return url;
}

test("Logo tetap di panel animasi dan sama dengan logo sidebar seluler", async ({ page, baseURL }) => {
  await page.goto("/login");
  await expect(page.locator('head link[rel="icon"]')).toHaveAttribute("href", /^\/favicon\.ico(?:\?|$)/);
  const favicon = await page.request.get("/favicon.ico");
  expect(favicon.ok()).toBe(true);
  expect(favicon.headers()["content-type"]).toMatch(/^image\//);
  const desktop = await logo(page, ".auth-hero .auth-mark");
  for (const width of [841, 840, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator(".auth-mark:visible")).toHaveCount(1);
    expect(await logo(page, ".auth-hero .auth-mark")).toBe(desktop);
  }
  await demoSession(page, baseURL!);
  await page.goto("/dashboard");
  const button = page.getByRole("button", { name: "Buka menu" });
  await expect(button.locator("svg path")).toHaveAttribute("d", symbols.menu);
  await button.click();
  expect(await logo(page, ".brand-symbol")).toBe(desktop);
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
});

test("Logo dan Material Symbols konsisten pada halaman React dan lima pratinjau HTML", async ({ page, baseURL }) => {
  await demoSession(page, baseURL!);
  const favicon = await (await page.request.get("/favicon.ico")).body();
  let first: string | undefined;
  for (const [slug] of menus) {
    const response = await page.goto(`/${slug}`);
    await expect(page.locator(".navlabel")).toHaveText("Menu utama");
    await expect(page.locator("body")).not.toContainText(/Supabase|Authentication|localStorage|database|frontend|\bRLS\b|data dummy/i);
    const icon = page.locator('head link[rel="icon"]');
    if (slug !== "dashboard" && slug !== "stok") {
      expect(response?.headers()["content-security-policy"]).toContain("img-src blob: data:; connect-src 'none'");
      await expect(icon).toHaveAttribute("href", `data:image/x-icon;base64,${favicon.toString("base64")}`);
    } else {
      await expect(icon).toHaveAttribute("href", /^\/favicon\.ico(?:\?|$)/);
    }
    const mark = await logo(page, ".brand-symbol");
    first ??= mark;
    expect(mark).toBe(first);
    const paths = await page.locator(".navitem svg[aria-hidden=true] path").evaluateAll(nodes => nodes.map(n => n.getAttribute("d")));
    expect(paths).toEqual(menus.map(([, , key]) => symbols[key]));
    await expect(page.locator('.profile [aria-label="Keluar"] path')).toHaveAttribute("d", symbols.logout);
    expect(await page.locator("svg:not(.chart-svg)").evaluateAll(nodes => nodes.every(svg => {
      const path = svg.querySelector("path");
      return svg.getAttribute("fill") === "currentColor" && path && path.getTotalLength() > 0;
    }))).toBe(true);
  }
});
