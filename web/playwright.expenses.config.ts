import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3212";
export default defineConfig({
  testDir: "./tests", testMatch: /(?:expenses|owner-access)\.spec\.ts/, outputDir: "test-results/expenses",
  workers: 1, fullyParallel: false,
  webServer: [
    { command: "node --experimental-strip-types tests/fixtures/expenses-api.mjs", url: "http://127.0.0.1:54321/health", reuseExistingServer: false },
    { command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3212", url: `${baseURL}/login`, reuseExistingServer: false,
      env: { NEXT_TELEMETRY_DISABLED: "1", FLOCKTOW_MODE: "supabase", FLOCKTOW_APP_URL: "", FLOCKTOW_LOGO_FILE: "",
        FLOCKTOW_BUILD_DIR: process.env.FLOCKTOW_BUILD_DIR || ".next-6a",
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
        // Without a value Next.js would load the real key from .env.local.
        SUPABASE_SECRET_KEY: "sb_secret_fixture" } },
  ],
  use: { baseURL, browserName: "chromium", locale: "id-ID", timezoneId: "Asia/Jakarta", deviceScaleFactor: 1, serviceWorkers: "block" },
  snapshotPathTemplate: "{testDir}/baselines/{platform}/branding/{arg}{ext}", updateSnapshots: "none",
  expect: { toHaveScreenshot: { animations: "disabled", caret: "hide", threshold: 0, maxDiffPixels: 0 } },
});
