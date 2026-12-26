import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { configuredLogo } from "@/lib/branding/logo";
import type { Menu } from "@/lib/navigation";
import { demoAccount, storageKeys } from "@/lib/storage";
import type { Account } from "@/features/auth/session";
import { brandPreview } from "./branding";
import { previewControls } from "./controls";

// Temporary, local-only navigation to screens that have not reached their
// migration stage. Never publish either original HTML document as a static file.
const ref = {
  path: "../references/index.smart-import.html",
  sha256: "4fe2b697685e30502edfa865f980f882346a0a02e8ecdeed82d947c8fddabc8a",
};

function cut(text: string, start: string, end: string) {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw Error("Struktur HTML acuan telah berubah.");
  return text.slice(0, from) + text.slice(to);
}

type PreviewMenu = Exclude<Menu, "dashboard" | "stok">;

export async function legacyPreview(menu: PreviewMenu, account: Account) {
  const keys = storageKeys(account.id);
  // Local references can contain live project configuration. Exclude them
  // from Next's deployment trace; the preview needs the local checkout.
  const path = resolve(/* turbopackIgnore: true */ process.cwd(), ref.path);
  const source = (await readFile(path, "utf8")).replace(/\r\n/g, "\n");
  if (createHash("sha256").update(source).digest("hex") !== ref.sha256) {
    throw Error(`Sidik ${ref.path} berbeda dari acuan Tahap 0.`);
  }

  // Only styles and application functions from the fingerprinted source are
  // included. Exclude the login screen, CDN, credentials, auth and storage boot.
  const head = source.slice(0, source.indexOf("</head>"));
  const styles = head.match(/<style>[\s\S]*?<\/style>/g)?.join("\n");
  if (!styles) throw Error("CSS acuan tidak ditemukan.");
  let script = source.slice(source.indexOf("const THEME="), source.indexOf("/* Supabase Authentication"));
  script = cut(script, "function navPage(", "function render()");
  script = cut(script, "window.addEventListener('hashchange'", "setInterval(");
  script = brandPreview(script);
  if (menu === "absensi") {
    // The static demo remains local. The self-service Host flow is deferred.
    script = script.replace(/<button [^>]*data-tab="host">Mode Host<\/button>/, "")
      .replace("Pantau kehadiran dan sesi live host", "Pantau kehadiran dan jadwal kerja host");
  }
  script = script.replace("db=demoData();save();appState.filters={}", "resetPreview();appState.filters={}");
  const demo = demoAccount(account.id);
  const importPreview = menu === "penjualan" && !demo;
  script = previewControls(script, demo, importPreview);
  if (importPreview) {
    // The topbar action leads back to the business catalog for manual orders.
    script = script.replace("'Kelola transaksi dan status pesanan'", "'Pratinjau demo lokal · Impor dan Undo tidak mengubah stok Supabase'");
  }
  if (/authClient|FLOCKTOW_SUPABASE_CONFIG|sb_publishable_|supabase\.co|cdn\.jsdelivr|flocktow_business_dashboard_v1|<\/script/i.test(styles + script)) {
    throw Error("Pratinjau tidak terisolasi.");
  }

  const nonce = randomBytes(18).toString("base64");
  const [favicon, chromeCss] = await Promise.all([
    readFile(resolve(process.cwd(), "src/app/favicon.ico"), "base64"),
    readFile(resolve(process.cwd(), "src/styles/chrome.css"), "utf8"),
  ]);
  const body = `<!doctype html><html lang="id"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="theme-color" content="#111115"><title>Flocktow — Business Dashboard</title>
    <link rel="icon" href="data:image/x-icon;base64,${favicon}" sizes="any">
    ${styles}<style>.brand-symbol { background: ${await configuredLogo()}; border-radius: 50% }${chromeCss}</style></head><body class="auth-verified">
    <div id="app"></div><div id="portal"></div><div class="toastbox" id="toastbox" aria-live="polite"></div>
    <form id="logout" action="/logout" method="post" hidden></form>
    <script nonce="${nonce}">
      "use strict";
      const currentUser = ${JSON.stringify(account).replaceAll("<", "\\u003c")};
      const keys = ${JSON.stringify(keys)}, KEY = keys.demo;
      ${script}
      function logoutFlocktow() {
        if (confirm("Keluar dari akun Flocktow sekarang?")) document.getElementById("logout").submit();
      }
      function resetPreview() {
        localStorage.removeItem(keys.campaigns);
        localStorage.removeItem(keys.dates);
        db = demoData();
        save();
      }
      function navPage(slug) {
        if (!Object.hasOwn(PAGEINFO,slug)) return;
        const query = new URLSearchParams();
        if (slug === "penjualan" && appState.filters.salesShip) query.set("salesShip", appState.filters.salesShip);
        location.assign("/" + slug + (query.size ? "?" + query : ""));
      }
      function useHash() {
        const slug = location.hash.slice(1).split("?")[0];
        if (Object.hasOwn(PAGEINFO,slug) && slug !== appState.page) {
          location.replace("/" + slug);
        }
      }
      function read(key) {
        try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
      }
      appState.page = ${JSON.stringify(menu)};
      // Campaign edits belong to the React dashboard. Keep the preview's copy
      // byte-for-byte equivalent to storage for the original import/Undo guard.
      const snapshot = read(KEY);
      if (snapshot && Array.isArray(snapshot.orders) && Array.isArray(snapshot.products)) db = snapshot;
      else if (!localStorage.getItem(KEY)) save();
      const dates = read(keys.dates);
      if (Array.isArray(dates) && dates.length === 2 && dates.every(validDate) && dates[0] <= dates[1]) {
        [appState.customStart, appState.customEnd] = dates;
      }
      function rememberPeriod() {
        localStorage.setItem(PERIOD,appState.period);
        if (appState.period === "custom" && validDate(appState.customStart) && validDate(appState.customEnd) && appState.customStart <= appState.customEnd) {
          localStorage.setItem(keys.dates, JSON.stringify([appState.customStart,appState.customEnd]));
        }
      }
      document.addEventListener("change", e => {
        if (["customStart","customEnd"].includes(e.target.id)) rememberPeriod();
      });
      // The importer and Undo can change the period without a select change.
      document.addEventListener("click", e => {
        if (e.target.closest('#siConfirm, [data-action="confirmUndo"]')) rememberPeriod();
      });
      document.addEventListener("keydown", e => {
        if (e.key !== "Escape" || e.defaultPrevented || !appState.drop || document.getElementById("portal").hasChildNodes()) return;
        const drop = appState.drop;
        appState.drop = "";
        render();
        document.querySelector('[data-action="' + drop + '"]')?.focus({ preventScroll: true });
      }, true);
      const query = new URLSearchParams(location.search);
      if (PLATFORMS.includes(query.get("salesPlatform"))) appState.filters.salesPlatform = query.get("salesPlatform");
      if (["Dikirim","Belum Dikirim"].includes(query.get("salesShip"))) appState.filters.salesShip = query.get("salesShip");
      window.addEventListener("hashchange", useHash);
      window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
      const authChanges = new BroadcastChannel("flocktow-auth");
      authChanges.onmessage = () => location.reload();
      useHash();
      render();
      if (${importPreview}) {
        document.addEventListener("click", event => {
          if (event.target.closest('[data-action="openOrder"], [data-action="edit"][data-kind="order"]')) {
            event.stopImmediatePropagation();
            navPage("penjualan");
          }
        }, true);
        if (query.get("buka") === "riwayat") Smart.historyView();
        if (query.get("buka") === "impor") Smart.open();
        if (query.get("buka") === "csv") openImport();
        toast("Pratinjau demo lokal. Impor dan Undo tidak mengubah penjualan atau stok Supabase.");
      }
      if (query.get("welcome") === "1") {
        history.replaceState(null,"",location.pathname);
        toast("Login berhasil. Selamat datang di Flocktow.");
      }
    </script></body></html>`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    },
  });
}
