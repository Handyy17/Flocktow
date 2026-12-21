import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3210";

export default defineConfig({
  testDir: "./tests",
  projects: [
    { name: "reference", testMatch: /reference\.spec\.ts/ },
    { name: "next", testMatch: /.*\.e2e\.ts/ },
  ],
  webServer: process.argv.includes("--project=reference") ? undefined : {
    command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3210",
    url: `${baseURL}/login`,
    env: { NEXT_TELEMETRY_DISABLED: "1" },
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
  snapshotPathTemplate: "{testDir}/baselines/{platform}/{arg}{ext}",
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
