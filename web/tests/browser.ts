import { expect, test as base, type Page } from "@playwright/test";
import { account } from "./screens";

export const test = base.extend({
  page: async ({ page, baseURL }, runTest) => {
    const external = new Set<string>();
    await page.context().route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL) return route.continue();
      external.add(url.host);
      return route.abort();
    });
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", message => {
      if (message.type() === "error") errors.push(message.text());
    });
    await runTest(page);
    expect([...external]).toEqual([]);
    expect(errors).toEqual([]);
  },
});

export async function signIn(page: Page) {
  await page.locator("#flocktowEmail").fill(account.email);
  await page.locator("#flocktowPassword").fill(account.password);
  await page.locator("#authSubmit").click();
}

export async function demoSession(page: Page, baseURL: string) {
  await page.context().addCookies([{
    name: "flocktow_stage1_demo", value: "preview", httpOnly: true, sameSite: "Lax", url: baseURL,
  }]);
}
