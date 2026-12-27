import { defineConfig } from "@playwright/test";
import expenses from "./playwright.expenses.config";

export default defineConfig({
  ...expenses, testMatch: /dashboard\.spec\.ts/, outputDir: "test-results/dashboard",
});
