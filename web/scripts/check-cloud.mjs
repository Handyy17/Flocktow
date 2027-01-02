// Read-only connectivity checks. No login, RPC, migrations or business rows.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { configuration } from "../src/lib/supabase/config.ts";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = createRequire(require.resolve("next/package.json"))("@next/env");
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", { info() {}, error() {} });

const settings = configuration();
if (settings.mode !== "supabase" || settings.target !== "cloud") {
  console.error("Konfigurasi Cloud tidak valid. Periksa URL proyek, publishable key dan FLOCKTOW_APP_URL.");
  process.exitCode = 1;
} else {
  const original = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  const previous = original.match(/https:\/\/[a-z0-9]{20}\.supabase\.co/)?.[0];
  console.log(`Proyek sama dengan HTML inventaris: ${previous === settings.url ? "ya" : "tidak / perlu diperiksa"}.`);
  if (previous !== settings.url) {
    console.error("Pemeriksaan jaringan dihentikan: target berbeda dari proyek Flocktow lama.");
    process.exitCode = 1;
  } else {
    const tables = [
      "businesses", "products", "stock_movements", "sales_orders", "sales_order_items",
      "import_settings", "marketplace_stores", "marketplace_reports", "import_sessions",
      "import_staging", "import_changes", "import_examples", "import_undos",
      "marketplace_orders", "marketplace_expenses", "marketplace_cash", "import_batches",
      "operating_expenses", "operating_expense_changes", "operating_expense_entries",
      "assets", "asset_changes",
      "hosts", "host_shifts", "host_attendance", "host_attendance_changes",
      "business_members", "host_accounts", "studio_screens", "live_sessions", "live_session_changes",
    ];
    async function check(path, apikey = settings.key) {
      try {
        const response = await fetch(`${settings.url}${path}`, {
          method: "GET", headers: { apikey },
          signal: AbortSignal.timeout(15_000), redirect: "error", cache: "no-store",
        });
        // Never print response bodies, project keys, URLs or error descriptions.
        const body = await response.json().catch(() => null);
        return { status: response.status, code: body?.error_code ?? body?.code, signupDisabled: body?.disable_signup === true };
      } catch { return { status: 0 }; }
    }
    // A nil UUID cannot identify a login created by Auth. Never list users,
    // follow redirects, send this key to PostgREST or print response contents.
    const secret = process.env.SUPABASE_SECRET_KEY?.trim();
    const [auth, admin, ...results] = await Promise.all([
      check("/auth/v1/settings"),
      secret && /^sb_secret_[\w-]+$/.test(secret)
        ? check("/auth/v1/admin/users/00000000-0000-0000-0000-000000000000", secret) : null,
      ...tables.map(table => check(`/rest/v1/${table}?select=*&limit=0`)),
    ]);
    console.log(`Auth dapat dihubungi: ${auth.status === 200 ? "ya" : `belum (HTTP ${auth.status || "koneksi gagal"})`}.`);
    if (auth.status !== 200) process.exitCode = 1;
    if (auth.status === 200) {
      console.log(`Pendaftaran mandiri dinonaktifkan: ${auth.signupDisabled ? "ya" : "periksa pengaturan Auth"}.`);
      if (!auth.signupDisabled) process.exitCode = 1;
    }
    const valid = admin?.status === 404 && admin.code === "user_not_found";
    console.log(`Kunci server Auth Admin: ${valid ? "diterima" : !admin ? "belum diisi atau format tidak sesuai" : `belum terverifikasi (HTTP ${admin.status || "koneksi gagal"})`}.`);
    if (!valid) process.exitCode = 1;
    const report = tables.map((table, index) => {
      const result = results[index];
      const denied = [401, 403].includes(result.status) && result.code === "42501";
      const missing = result.status === 404 && ["PGRST205", "42P01"].includes(result.code);
      if (!denied) process.exitCode = 1;
      return {
        objek: table, HTTP: result.status || "koneksi gagal",
        hasil: denied ? "akses anon ditolak" : missing ? "belum tersedia di API / cache skema"
          : result.status === 200 ? "SELECT anon diizinkan; periksa grant dan RLS" : "belum terverifikasi",
      };
    });
    console.table(report);
    console.log("Hanya GET. Data API memakai limit=0. Penolakan anon belum membuktikan isolasi Owner dan Host atau kelengkapan skema.");
    console.log("Lanjutkan audit SQL baca-saja di supabase/cloud/01_audit_readonly.sql; tidak ada migrasi dijalankan.");
  }
}
