import { defineConfig } from "@playwright/test";
import shared from "./playwright.config";
import { configuration } from "./src/lib/supabase/config";

const local = configuration();
if (local.mode !== "supabase" || process.env.FLOCKTOW_MODE !== "supabase") {
  throw Error("Gunakan pnpm test:local atau Supabase CLI lokal dengan fixture Tahap 3.");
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
      NEXT_PUBLIC_SUPABASE_URL: local.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.key,
    },
    reuseExistingServer: false,
  },
});
