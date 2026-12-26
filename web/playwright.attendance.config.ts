import { defineConfig } from "@playwright/test";
import assets from "./playwright.assets.config";

if (!Array.isArray(assets.webServer)) throw Error("Konfigurasi fixture HTTP tidak tersedia.");
export default defineConfig({
  ...assets, testMatch: /attendance\.spec\.ts/, outputDir: "test-results/attendance",
  webServer: assets.webServer.map(server => server.url?.endsWith("/login")
    ? { ...server, env: { ...server.env, NODE_OPTIONS: "--import=./tests/fixtures/attendance-clock.mjs" } }
    : server),
});
