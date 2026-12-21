import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Menu } from "@/lib/navigation";
import { keys } from "@/lib/storage";
import { demoEmail } from "@/features/auth/session";

// Temporary, local-only navigation to screens that have not reached their
// migration stage. Never publish either original HTML document as a static file.
const inventory = {
  path: "../index.html",
  sha256: "ecdcc573e02d37cd2d8f7919c8f886dc246150bd071f1baadffa286e80204891",
};
const smart = {
  path: "../references/index.smart-import.html",
  sha256: "4fe2b697685e30502edfa865f980f882346a0a02e8ecdeed82d947c8fddabc8a",
};

function cut(text: string, start: string, end: string, replacement = "") {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw Error("Struktur HTML acuan telah berubah.");
  return text.slice(0, from) + replacement + text.slice(to);
}

// Keep the inventory markup, drop the network client and both write paths.
function readOnlyStock(script: string) {
  script = cut(script, "const liveStock =", "const appState=", `
    const liveStock = {ready:true, products:[], movements:[]};
    function liveSku(id) { return liveStock.products.find(p => p.id === id); }
    function loadLiveInventory() {
      liveStock.products = db.products;
      liveStock.movements = db.movements;
      render();
    }
    function saveProduct() { toast("Data Stok hanya dapat ditinjau dalam demo lokal.", "err"); }
    const saveAdjustment = saveProduct;
  `);
  // Only the shared sidebar consumes sales on this route. The inventory HTML
  // predates the Smart Import rules for recognized orders, refunds and returns.
  script = cut(script, "const activeOrders=", "function expInPeriod(", `
    const activeOrders = () => filtered(db.orders).filter(o => o.smart ? o.recognized : !["Batal", "Draft"].includes(o.state));
    const orderGross = o => sum(o.items, i => i.qty * i.price);
    const revenue = o => o.smart ? o.netRevenue : Math.max(0, orderGross(o) - o.discount);
    const hpp = o => sum(o.items, i => (i.qty - (i.restocked || 0)) * i.cost);
    const profit = o => revenue(o) - hpp(o);
  `);
  script = cut(script, "async function saveProduct(", "function openAdjustment(");
  return cut(script, "async function saveAdjustment(", "function openScan(");
}

type PreviewMenu = Exclude<Menu, "dashboard">;

export async function legacyPreview(menu: PreviewMenu) {
  const ref = menu === "stok" ? inventory : smart;
  // Local references can contain live project configuration. Exclude them
  // from Next's deployment trace; the preview needs the local checkout.
  const path = resolve(/* turbopackIgnore: true */ process.cwd(), ref.path);
  const source = (await readFile(path, "utf8")).replace(/\r\n/g, "\n");
  const original = ref === inventory ? source.replace(/\n/g, "\r\n") : source;
  if (createHash("sha256").update(original).digest("hex") !== ref.sha256) {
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
  script = script.replace("db=demoData();save();appState.filters={}", "resetPreview();appState.filters={}");
  if (menu === "stok") script = readOnlyStock(script);
  if (/authClient|FLOCKTOW_SUPABASE_CONFIG|sb_publishable_|supabase\.co|cdn\.jsdelivr|flocktow_business_dashboard_v1|<\/script/i.test(styles + script)) {
    throw Error("Pratinjau tidak terisolasi.");
  }

  const nonce = randomBytes(18).toString("base64");
  const body = `<!doctype html><html lang="id"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="theme-color" content="#111115"><title>Flocktow — Business Dashboard</title>
    ${styles}</head><body class="auth-verified">
    <div id="app"></div><div id="portal"></div><div class="toastbox" id="toastbox" aria-live="polite"></div>
    <form id="logout" action="/logout" method="post" hidden></form>
    <script nonce="${nonce}">
      "use strict";
      const currentUser = {id:"synthetic", email:${JSON.stringify(demoEmail)}};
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
        ${menu === "stok" ? "loadLiveInventory();" : ""}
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
      const query = new URLSearchParams(location.search);
      if (PLATFORMS.includes(query.get("salesPlatform"))) appState.filters.salesPlatform = query.get("salesPlatform");
      if (["Dikirim","Belum Dikirim"].includes(query.get("salesShip"))) appState.filters.salesShip = query.get("salesShip");
      window.addEventListener("hashchange", useHash);
      useHash();
      ${menu === "stok" ? `loadLiveInventory();
      if (liveSku(query.get("edit"))) openProduct(query.get("edit"));` : "render();"}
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
