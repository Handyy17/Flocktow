import { expect, test, type Page } from "@playwright/test";

export async function dashboardScreen(page: Page, suffix: string) {
  await expect(page.locator(".metric")).toHaveText(["Rp50.000", "Rp25.000", "1 order", "Rp-9.286.062"]);
  await expect(page.locator(".side-profit strong")).toHaveText("Rp-9.286.062");
  await expect(page.locator(".side-profit .demo-label")).toHaveCount(0);
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
  const chrome = await page.addStyleTag({ content: ".topbar { position:static!important }" });
  const reference = ["reference", "branding"].includes(test.info().project.name);
  await expect(page.locator(".content")).toHaveScreenshot([reference ? "dashboard" : "ui-6f", `bisnis-${suffix}.png`]);
  await chrome.evaluate(el => el.parentNode?.removeChild(el));
  if (suffix.startsWith("390-")) await page.locator(".mobilemenu").click();
  await expect(page.locator(".side-profit")).toHaveScreenshot(["dashboard", `sidebar-${suffix}.png`]);
  if (suffix.startsWith("390-")) await page.keyboard.press("Escape");
}
