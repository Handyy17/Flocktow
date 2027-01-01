import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3210";

export default defineConfig({
  testDir: "./tests",
  outputDir: "test-results/ui",
  projects: [
    { name: "reference", testMatch: /reference\.spec\.ts/, grepInvert: /@branding/, snapshotPathTemplate: "{testDir}/baselines/{platform}/{arg}{ext}" },
    { name: "branding", testMatch: /reference\.spec\.ts/ },
    { name: "next", testMatch: /.*\.e2e\.ts/ },
  ],
  webServer: process.argv.some(arg => arg === "--project=reference" || arg === "--project=branding") ? undefined : {
    command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3210",
    url: `${baseURL}/login`,
    env: {
      NEXT_TELEMETRY_DISABLED: "1", FLOCKTOW_MODE: "demo",
      NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "", SUPABASE_SECRET_KEY: "",
      FLOCKTOW_APP_URL: "", FLOCKTOW_LOGO_FILE: "",
    },
    reuseExistingServer: false,
  },
  workers: 2,
  use: {
    baseURL,
    browserName: "chromium",
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    deviceScaleFactor: 1,
    serviceWorkers: "block",
  },
  snapshotPathTemplate: "{testDir}/baselines/{platform}/branding/{arg}{ext}",
  updateSnapshots: "none",
  expect: {
    toHaveScreenshot: {
      animations: "disabled",
      caret: "hide",
      threshold: 0,
      maxDiffPixels: 0,
    },
  },
});
