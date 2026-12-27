import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { account, checkBreakpoints, checkDashboard, checkLoginBreakpoints, dashboardStates, prepare, sizes, snapshot, themes } from "./screens";
import { inventoryRows, stockScreens } from "./stock-screens";
import { salesExamples, salesScreens } from "./sales-screens";
import { importScreens } from "./import-screens";
import { emptyHistoryScreens, fixedHistoryClock, historyScreens } from "./history-screens";
import { expenseExamples, expenseNote, expenseScreens } from "./expense-screens";
import { assetScreens } from "./asset-screens";
import { attendanceNote, attendanceScreens } from "./attendance-screens";
import { financeScreens } from "./finance-screens";
import { dashboardScreen } from "./dashboard-screens";
import { financeSale } from "./fixtures/finance-example";
import { assetExamples } from "./fixtures/asset-examples";
import { brandPreview } from "../src/features/preview/branding";
import { logoBackground } from "../src/lib/branding/logo";
import symbols from "../src/lib/branding/material-symbols.json";

const source = readFileSync(resolve(process.cwd(), "../index.html"), "utf8");
const original = source.replace(/\r?\n/g, "\r\n");
const fingerprint = "ecdcc573e02d37cd2d8f7919c8f886dc246150bd071f1baadffa286e80204891";
const origin = "http://flocktow-reference.test/";

// Keep the original screenshots immutable. The second reference project applies
// only the approved logo and glyphs to the verified HTML, never to Next output.
let logo: Promise<string> | undefined;
async function brandedReference(html: string) {
  const css = readFileSync(resolve("src/styles/branding.css"), "utf8");
  const background = await (logo ??= logoBackground(undefined));
  return brandPreview(html)
    .replace("</head>", `<style>:root{--flocktow-logo:${background}}${css}</style></head>`)
    .replace(/(<span class="auth-mark">)<svg [^]*?<\/svg>/, "$1")
    .replace('<div class="auth-card">', '$&<span class="auth-mark" aria-hidden="true"></span>')
    .replace(/(<div class="auth-support">)<svg [^]*?<\/svg>/,
      `$1<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="${symbols.lock}"/></svg>`);
}

// Only the test browser receives this response. Strip both the CDN and project
// configuration before navigation; no requests are forwarded to a network.
async function legacy(page: Page, signedIn: boolean, stock = false, sales = false) {
  const text = sales ? readFileSync(resolve("../references/index.smart-import.html"), "utf8").replaceAll("\r\n", "\n") : original;
  expect(createHash("sha256").update(text).digest("hex")).toBe(sales
    ? "4fe2b697685e30502edfa865f980f882346a0a02e8ecdeed82d947c8fddabc8a" : fingerprint);
  const html = text.replace(/<script src="https:\/\/cdn\.jsdelivr\.net[^]*?<\/script>\s*<script>[^]*?<\/script>/, `
    <script>
      const FLOCKTOW_SUPABASE_CONFIG = {url: "https://fixture.supabase.co", publishableKey: "fixture"};
      const fixture = {id:"synthetic", email:${JSON.stringify(sales ? "sales@example.invalid" : account.email)}};
      window.supabase = {createClient: () => ({
        auth: {
          getUser: async () => (${signedIn ? "{data:{user:fixture}}" : "{data:{user:null},error:{message:'Auth session missing!'}}"}),
          onAuthStateChange() {},
          signInWithPassword: async () => ({error:{message:"Invalid login credentials"}})
        },
        from: table => ({
          select(){return this}, eq(){return this}, order(){return this},
          limit:async () => ({data:[{id:"demo"}]}),
          range:async (start,end) => ({data:(${JSON.stringify(stock ? inventoryRows : {})}[table] || []).slice(start,end+1)})
        })
      })};
    </script>`);
  expect(html.includes("cdn.jsdelivr.net") || html.includes("sb_publishable_")).toBe(false);
  const body = test.info().project.name === "branding" ? await brandedReference(html) : html;
  await page.context().route("**/*", (route) => route.request().url() === origin
    ? route.fulfill({ contentType: "text/html; charset=utf-8", body })
    : route.abort());
  await page.goto(sales ? `${origin}#penjualan` : stock ? `${origin}#stok` : origin);
  expect(await page.pageErrors()).toEqual([]);
}

test("HTML breakpoints", async ({ page, context }) => {
  await prepare(page, "dark");
  await legacy(page, false);
  await checkLoginBreakpoints(page);
  await context.unrouteAll();
  await legacy(page, true);
  await checkBreakpoints(page);
});

// Repaint complete Chromium tiles when a filter or drawer changes.
const fullRaster = test.extend({ launchOptions: { args: ["--disable-partial-raster"] } });
for (const size of sizes) for (const theme of themes) {
  const suffix = `${size.width}-${theme}`;
  fullRaster(`HTML dashboard bisnis ${suffix}`, { tag: "@branding" }, async ({ page }) => {
    await page.setViewportSize(size);
    await prepare(page, theme);
    await legacy(page, true);
    await page.evaluate(data => {
      eval(`Object.assign(db,${JSON.stringify(data)});render()`);
      document.querySelector(".side-profit .demo-label")?.remove();
    }, {
      assets: assetExamples, expenses: expenseExamples.map(e => ({ ...e, id: e.number })),
      orders: [{ ...financeSale, id: financeSale.number, items: financeSale.items.map(i => ({ ...i, cost: i.expectedCost })) }],
    });
    await dashboardScreen(page, suffix);
  });
  fullRaster(`HTML keuangan ${suffix}`, { tag: "@branding" }, async ({ page }) => {
    await page.setViewportSize(size);
    await prepare(page, theme);
    await legacy(page, true, false, true);
    // Use the HTML calculation, charts and insights on the same synthetic
    // transactions as the HTTP fixture. There is no imported starting balance.
    await page.evaluate(data => {
      eval(`Object.assign(db,${JSON.stringify(data)});appState.page='keuangan';appState.finTab='kas';render()`);
      const notes = document.querySelectorAll(".kpi-foot");
      notes[1].textContent = "Pembayaran dan pencairan";
      notes[2].textContent = "Biaya, operasional dan investasi";
    }, {
      openingCash: 0, cashExtras: [], assets: assetExamples,
      expenses: expenseExamples.map(e => ({ ...e, id: e.number })),
      orders: [{ ...financeSale, id: financeSale.number, items: financeSale.items.map(i => ({ ...i, cost: i.expectedCost })) }],
    });
    await financeScreens(page, suffix);
  });
  fullRaster(`HTML absensi ${suffix}`, { tag: "@branding" }, async ({ page }) => {
    await page.setViewportSize(size);
    await prepare(page, theme);
    await legacy(page, true, false, true);
    // Use the actual HTML schedule, attendance, tables, dialogs and KPI logic.
    // Only adapt the Owner-only controls and labels in this isolated document.
    await page.evaluate(note => {
      eval(`
        const originalRender = render, originalCorrection = openCorrection;
        PAGEINFO.absensi[1] = 'Pantau kehadiran dan jadwal kerja host';
        render = () => {
          originalRender();
          document.querySelector('[data-tab=host]').remove();
          const button = document.querySelector('.topbar [data-action=openHost]').cloneNode(true);
          button.lastChild.textContent = ' Catat Absensi';
          document.querySelector('.content .demo-label').replaceWith(button);
          document.querySelector('.content > .note-box').textContent = ${JSON.stringify(note)};
          document.querySelectorAll('[data-filter=attHost] option').forEach((o,i) => { if (i) o.textContent = db.hosts[i-1].name; });
        };
        openCorrection = id => {
          originalCorrection(id);
          const p = document.querySelector('#correctionForm .note');
          p.textContent = p.textContent.replace('Semua perubahan disimpan ke audit trail lokal.', 'Setiap koreksi disimpan dalam riwayat.');
        };
        appState.page = 'absensi'; render();
      `);
    }, attendanceNote);
    await attendanceScreens(page, suffix);
  });
  fullRaster(`HTML investasi ${suffix}`, { tag: "@branding" }, async ({ page }) => {
    await page.setViewportSize(size);
    await prepare(page, theme);
    await legacy(page, true, false, true);
    // All seven purchases in the original HTML, including the oldest month.
    await page.evaluate(() => {
      eval("Object.assign(appState,{page:'investasi',period:'custom',customStart:'2026-04-01',customEnd:'2026-11-30'});render();");
    });
    await assetScreens(page, suffix);
  });
}

for (const size of sizes) {
  for (const theme of themes) {
    const suffix = `${size.width}-${theme}`;
    test(`HTML operasional ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, true, false, true);
      // Same values and generated references as the synthetic API fixture.
      // The migration's factual note removes only the word "demo".
      await page.evaluate(({ rows, note }) => {
        eval(`db.expenses = ${JSON.stringify(rows.map(e => ({ ...e, id: e.number })))}; appState.page='operasional'; render();`);
        document.querySelector(".panels .note-box")!.textContent = note;
      }, { rows: expenseExamples, note: expenseNote });
      await expenseScreens(page, suffix);
    });
    test(`HTML riwayat ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await fixedHistoryClock(page);
      await legacy(page, true, false, true);
      await emptyHistoryScreens(page, suffix);
      await historyScreens(page, suffix);
    });
    test(`HTML impor ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, true, false, true);
      await importScreens(page, suffix);
    });
    test(`HTML penjualan ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      const products = inventoryRows.products.map(p => ({ id: p.id, sku: p.sku, name: p.name,
        variant: p.variant, price: p.selling_price, cost: p.cost_price, stock: p.stock_qty, active: true, minimum: 5 }));
      const orders = salesExamples.map(({ key, lines, ...order }) => ({ ...order,
        id: `ORD-${key.replaceAll("-", "").slice(0, 16)}`, date: "2026-12-19", state: "Selesai", stockApplied: true,
        items: lines.map(({ product, qty, price }) => {
          const p = products[product];
          p.stock -= qty;
          return { productId: p.id, sku: p.sku, name: p.name, variant: p.variant, qty, price, cost: p.cost };
        }),
      }));
      await page.addInitScript(data => {
        localStorage.setItem("flocktow_period", "today");
        localStorage.setItem("flocktow_business_dashboard_v1_user_synthetic", JSON.stringify(data));
      }, { products, orders, smart: { ledger: [], returns: [] }, expenses: [], campaigns: [], attendance: [],
        assets: [{ date: "2026-04-05", cost: 1850000, residual: 150000, life: 3 },
          { date: "2026-05-08", cost: 12500000, residual: 1000000, life: 4 },
          { date: "2026-06-12", cost: 4200000, residual: 200000, life: 5 },
          { date: "2026-07-17", cost: 7800000, residual: 800000, life: 4 },
          { date: "2026-08-03", cost: 2850000, residual: 250000, life: 5 },
          { date: "2026-09-09", cost: 16000000, residual: 2000000, life: 8 },
          { date: "2026-10-14", cost: 2200000, residual: 100000, life: 3 }] });
      await legacy(page, true, false, true);
      await salesScreens(page, suffix);
    });
    test(`HTML stok ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, true, true);
      await stockScreens(page, suffix);
    });
    test(`HTML full dashboard ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, true);
      await checkDashboard(page, theme);
      await expect(page).toHaveScreenshot(`dashboard-full-${suffix}.png`, { fullPage: true });
    });
    test(`HTML login ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, false);
      await expect(page.getByRole("status")).toHaveText("Silakan login dengan akun yang sudah dibuat.");
      await snapshot(page, `login-${suffix}`);
      if (suffix === "390-dark") {
        await page.locator("#flocktowEmail").fill(account.email);
        await page.locator("#flocktowPassword").fill("salah");
        await page.locator("#authSubmit").click();
        await expect(page.getByRole("status")).toContainText("Login gagal");
        await snapshot(page, "login-gagal");
      }
    });
    test(`HTML dashboard ${suffix}`, async ({ page }) => {
      await page.setViewportSize(size);
      await prepare(page, theme);
      await legacy(page, true);
      await checkDashboard(page, theme);
      await snapshot(page, `dashboard-${suffix}`);
      if (suffix === "1440-dark") await dashboardStates(page);
      if (suffix === "390-light") {
        await page.getByRole("button", { name: "Buka menu" }).click();
        await snapshot(page, "menu-mobile");
      }
    });
  }
}
