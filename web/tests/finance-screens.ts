import { expect, type Page } from "@playwright/test";

export async function financeScreens(page: Page, suffix: string) {
  await expect(page.locator(".metric").nth(1)).toHaveText("Rp50.000");
  await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
  await page.mouse.move(0, 0);
  // A locator screenshot scrolls the report underneath the sticky desktop bar.
  const chrome = await page.addStyleTag({ content: ".topbar { position:static!important }" });
  // The new filters and export live outside the matching report area.
  const hide = await page.addStyleTag({ content: ".content > section:last-child { display:none }" });
  await expect(page.locator(".content")).toHaveScreenshot(["finance", `kas-${suffix}.png`]);
  await hide.evaluate(el => el.parentNode?.removeChild(el));
  const controls = await page.addStyleTag({ content: ".content > section:last-child > :is(.panel-head,.toolbar,.note) {display:none}" });
  await expect(page.locator(".content > section:last-child")).toHaveScreenshot(["finance", `mutasi-${suffix}.png`]);
  await controls.evaluate(el => el.parentNode?.removeChild(el));
  await page.getByRole("button", { name: "Profitabilitas", exact: true }).click();
  await expect(page.locator(".metric").first()).toHaveText("Rp50.000");
  await page.mouse.move(0, 0);
  await expect(page.locator(".content")).toHaveScreenshot(["finance", `laba-${suffix}.png`]);
  await chrome.evaluate(el => el.parentNode?.removeChild(el));
}
