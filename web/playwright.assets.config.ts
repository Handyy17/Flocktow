import { defineConfig } from "@playwright/test";
import expenses from "./playwright.expenses.config";

// Both suites use the same isolated loopback services, one suite at a time.
export default defineConfig({
  ...expenses, testMatch: /assets\.spec\.ts/, outputDir: "test-results/assets",
  use: { ...expenses.use, launchOptions: { args: ["--disable-partial-raster"] } },
});
