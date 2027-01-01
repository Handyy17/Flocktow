import { defineConfig } from "@playwright/test";
import shared from "./playwright.config";
import { configuration } from "./src/lib/supabase/config";

const local = configuration();
if (local.mode !== "supabase" || local.target !== "local" || process.env.FLOCKTOW_MODE !== "supabase") {
  throw Error("Suite fixture hanya menerima Supabase lokal sekali pakai, bukan Supabase Cloud.");
}
const baseURL = "http://127.0.0.1:3211";

export default defineConfig({
  ...shared,
  projects: [{ name: "supabase", testMatch: /.*\.supabase\.ts/ }],
  workers: 1,
  outputDir: "test-results/supabase",
  use: { ...shared.use, baseURL },
  webServer: {
    command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3211",
    url: `${baseURL}/login`,
    env: {
      NEXT_TELEMETRY_DISABLED: "1", FLOCKTOW_MODE: "supabase",
      NEXT_PUBLIC_SUPABASE_URL: local.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.key, SUPABASE_SECRET_KEY: "",
      FLOCKTOW_APP_URL: "", FLOCKTOW_LOGO_FILE: "",
    },
    reuseExistingServer: false,
  },
});
