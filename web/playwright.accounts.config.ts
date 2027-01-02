import { defineConfig } from "@playwright/test";
import attendance from "./playwright.attendance.config";

if (!Array.isArray(attendance.webServer)) throw Error("Konfigurasi fixture HTTP tidak tersedia.");
const [api, app] = attendance.webServer;
// A second server shows the dashboard of a deployment without the secret key.
const keyless = { ...app, command: app.command.replace("3212", "3213"), url: app.url!.replace("3212", "3213"), env: { ...app.env, SUPABASE_SECRET_KEY: "" } };
export default defineConfig({
  ...attendance, testMatch: /(?:accounts|host-punch|live-session)\.spec\.ts/, outputDir: "test-results/accounts",
  webServer: [api, app, keyless],
});
