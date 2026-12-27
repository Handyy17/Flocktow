import { defineConfig } from "@playwright/test";
import assets from "./playwright.assets.config";

export default defineConfig({
  ...assets, testMatch: /finance\.spec\.ts/, outputDir: "test-results/finance",
});
