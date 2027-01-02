// HTTP contract fixture, never a database or a replacement for RLS/SQL tests.
// Loopback only. Shared by the Owner, Host, Dashboard, Operasional, Investasi, Absensi and Keuangan browser suites.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { expenseExamples } from "./expense-examples.ts";
import { assetExamples } from "./asset-examples.ts";
import { financeSale } from "./finance-example.ts";
import { attendanceFixture } from "./attendance-api.mjs";
import { accountsFixture } from "./accounts-api.mjs";

const business = "20000000-0000-4000-8000-000000000099";
const owner = "10000000-0000-4000-8000-000000000099";
const user = { id: owner, email: "sales@example.invalid", aud: "authenticated", role: "authenticated", is_anonymous: false,
  app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const unlinked = { ...user, id: "10000000-0000-4000-8000-000000000098", email: "empty@example.invalid" };
const member = { ...user, id: "10000000-0000-4000-8000-000000000097", email: "member@example.invalid" };
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const sessions = [user, unlinked, member].map(account => ({
  user: account,
  access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: account.id, exp: 4102444800, aud: "authenticated", role: "authenticated" })}.fixture`,
}));
let rows = structuredClone(expenseExamples);
let commands = [];
let failing = false, conflict = false, changedOwner = false, responseLost = false, malformed = false, oversized = false;
let createIds = new Map();
let assets = structuredClone(assetExamples), lastNumber = assets.length;
let foreignAsset = false, duplicate = false;
const assetRequests = new Map();
let attendance = attendanceFixture(business), accounts = accountsFixture(business, attendance.state);
let businessAccess, membership;
let sale;
let market = [], revision = 3, changingImport = false;
let missingSettings = false, incompleteSale = false, wrongDate = false, wrongOrder = false;
let stock = {};
let reads = [];

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:54321");
  const body = [];
  for await (const part of request) body.push(part);
  const input = body.length ? JSON.parse(Buffer.concat(body).toString()) : {};
  const send = (value, status = 200, headers = {}) => {
    // Auth JS reads `code` only on versioned responses; older Auth uses `error_code`.
    if (url.pathname.startsWith("/auth/v1/")) response.setHeader("X-Supabase-Api-Version", "2024-01-01");
    response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
    response.end(JSON.stringify(value));
  };
  if (url.pathname === "/health") return send({ fixture: "expenses-http-only" });
  if (url.pathname === "/test/reset") {
    rows = structuredClone(expenseExamples); commands = [];
    assets = structuredClone(assetExamples); lastNumber = assets.length; assetRequests.clear();
    attendance = attendanceFixture(business);
    accounts = accountsFixture(business, attendance.state);
    businessAccess = membership = undefined;
    sale = undefined;
    stock = {};
    user.email = "sales@example.invalid";
    reads = [];
    market = []; revision = 3; changingImport = false;
    missingSettings = incompleteSale = wrongDate = wrongOrder = false;
    foreignAsset = duplicate = false;
    failing = conflict = changedOwner = responseLost = malformed = oversized = false; createIds = new Map();
    return send(true);
  }
  if (url.pathname === "/test/state") return send({ rows, commands, reads, assets, ...attendance.state, ...accounts.state });
  if (url.pathname === "/test/control") {
    attendance.control(input);
    accounts.control(input);
    businessAccess = input.businessAccess;
    membership = input.membership;
    failing = !!input.failing; conflict = !!input.conflict; changedOwner = !!input.changedOwner;
    responseLost = !!input.responseLost; malformed = !!input.malformed; oversized = !!input.oversized;
    foreignAsset = !!input.foreignAsset; duplicate = !!input.duplicate;
    if (input.empty) { rows = []; assets = []; }
    if (input.sale) sale = { ...financeSale, business_id: business };
    if (input.sale === false) sale = undefined;
    stock = input.stock ?? {};
    // Use the original synthetic profile shown in the inventory reference.
    if (stock.examples && !stock.examples.sales_orders) user.email = "owner@example.invalid";
    if (input.market) { market = input.market; revision++; }
    changingImport = !!input.changingImport;
    missingSettings = !!input.missingSettings; incompleteSale = !!input.incompleteSale;
    wrongDate = !!input.wrongDate; wrongOrder = !!input.wrongOrder;
    if (input.more) for (let i = 0; i < 10; i++) {
      assets.push({ ...assetExamples[6], name: `Perangkat uji ${i + 1}`, id: randomUUID(), number: ++lastNumber });
    }
    if (input.ad) {
      rows.push({ ...rows[0], id: "marketplace:60000000-0000-4000-8000-000000000099", recordId: "60000000-0000-4000-8000-000000000099",
        number: "ADS-UJI", source: "marketplace", category: "Marketing/Endorsement", description: "Shopee Ads · Uji impor", amount: 100000,
        date: "2026-11-19", status: "Lunas", method: "Saldo iklan", store: "80000000-0000-4000-8000-000000000099", platform: "Shopee" });
    }
    if (input.undo) rows = rows.filter(r => r.source !== "marketplace");
    return send(true);
  }
  if (url.pathname === "/auth/v1/token") {
    const session = accounts.signIn(input) ?? (input.password === "fixture-only" ? sessions.find(s => s.user.email === input.email) : undefined);
    if (!session) return send({ code: "invalid_credentials" }, 400);
    return send({ ...session, refresh_token: "fixture-refresh", token_type: "bearer", expires_in: 3600000, expires_at: 4102444800 });
  }
  if (url.pathname.startsWith("/auth/v1/admin/")) return accounts.admin(request, url, input, send);
  const host = accounts.session(request.headers.authorization);
  if (host) return accounts.host(host, request, url, input, send);
  const session = sessions.find(s => request.headers.authorization === `Bearer ${s.access_token}`);
  if (!session) return send({ code: "42501" }, 401);
  if (url.pathname === "/auth/v1/user") return send(session.user);
  if (url.pathname === "/auth/v1/logout") return send({});
  if (url.pathname === "/rest/v1/businesses") {
    if (url.searchParams.get("owner_id") !== `eq.${session.user.id}`) return send({ code: "42501" }, 403);
    if (businessAccess === "denied") return send({ code: "42501" }, 403);
    if (businessAccess === "unavailable") return send({ code: "PGRST000" }, 503);
    if (session.user.id !== owner) return send([]);
    const row = { id: changedOwner ? business.replace(/099$/, "098") : business, name: "Sintetis",
      owner_id: businessAccess === "foreign" ? randomUUID() : owner };
    if (businessAccess === "multiple") return send([row, { ...row, id: randomUUID() }]);
    return send([row]);
  }
  const actor = session.user.id;
  const isMember = actor === member.id && membership !== "revoked";
  if (url.pathname === "/rest/v1/business_members") {
    const params = url.searchParams;
    if (request.method !== "GET" || params.get("user_id") !== `eq.${actor}` || params.get("role") !== "eq.owner" ||
        params.get("revoked_at") !== "is.null" || params.get("limit") !== "2" ||
        !params.get("select")?.includes("business:businesses!inner(id,name)") || membership === "denied")
      return send({ code: "42501" }, 403);
    if (membership === "legacy") return send({ code: "PGRST205" }, 404);
    if (membership === "unavailable") return send({ code: "PGRST000" }, 503);
    if (!isMember) return send([]);
    const row = {
      user_id: membership === "foreign" ? unlinked.id : actor, business_id: business,
      role: membership === "wrongRole" ? "host" : "owner",
      revoked_at: membership === "stale" ? "2026-01-01T00:00:00Z" : null,
      business: { id: membership === "differentBusiness" ? randomUUID() : business, name: "Sintetis" },
    };
    return send(membership === "multiple" ? [row, row] : [row]);
  }
  if (url.pathname.startsWith("/rest/v1/rpc/")) commands.push(input);
  if (actor !== owner && !isMember) return send({ code: "42501" }, 403);
  if (url.pathname.startsWith("/rest/v1/") && request.method === "GET")
    reads.push({ table: url.pathname.slice(9), offset: Number(url.searchParams.get("offset")) });
  if (stock.examples && /^\/rest\/v1\/(products|stock_movements|sales_orders)$/.test(url.pathname)) {
    if (request.method !== "GET" || url.searchParams.get("business_id") !== `eq.${business}`) return send({ code: "42501" }, 403);
    const data = (stock.examples[url.pathname.slice(9)] ?? []).map(row => ({ ...row, business_id: business }));
    return send(data, 200, { "content-range": data.length ? `0-${data.length - 1}/${data.length}` : "*/0" });
  }
  if (/^\/rest\/v1\/(sales_orders|marketplace_stores|marketplace_orders|marketplace_reports|import_settings|import_examples|import_batches|import_sessions)$/.test(url.pathname)) {
    if (url.searchParams.get("business_id") !== `eq.${business}`) return send({ code: "42501" }, 403);
    if (url.pathname.endsWith("/sales_orders") && sale) return send([incompleteSale ? { ...sale, items: [] } : sale], 200, { "content-range": "0-0/1" });
    if (url.pathname.endsWith("/import_settings")) return send(missingSettings ? [] : [{ business_id: business, revision: changingImport ? ++revision : revision }]);
    if (url.pathname.includes("/marketplace_") && market.length) {
      if (missingSettings) return send({ code: "42501" }, 403);
      const stores = new Map(market.map(r => [r.store, { id: r.store, name: `Toko ${r.platform}`, platform: r.platform, business_id: business }]));
      const list = url.pathname.endsWith("/marketplace_stores") ? [...stores.values()] : market
        .filter(r => (r.kind === "order") === url.pathname.endsWith("/marketplace_orders"))
        .map((payload, i) => ({ id: payload.kind === "ad" ? "60000000-0000-4000-8000-000000000099" : `market-${i}`,
          version: 1, business_id: business, payload, store_id: payload.store, platform: payload.platform,
          external_id: wrongOrder && payload.kind === "order" ? "REF-LAIN" : payload.ref,
          kind: payload.kind, event_date: wrongDate ? "1999-12-31" : payload.date ?? null }));
      return send(list, 200, { "content-range": list.length ? `0-${list.length - 1}/${list.length}` : "*/0" });
    }
    if (url.pathname.endsWith("/import_sessions") && url.searchParams.get("actor") !== `eq.${actor}`) return send({ code: "42501" }, 403);
    return send([], 200, { "content-range": "*/0" });
  }
  if (url.pathname === "/rest/v1/rpc/flocktow_stage_import")
    return input.p_business_id === business ? send(false) : send({ code: "42501" }, 403);
  if (url.pathname === "/rest/v1/rpc/flocktow_cancel_sale") {
    if (!sale || input.p_business_id !== business || input.p_order_id !== sale.id) return send({ code: "42501" }, 403);
    if (input.p_version !== sale.version) return send({ code: "P0001", message: "Pesanan telah berubah." }, 409);
    sale = { ...sale, version: sale.version + 1, state: "Batal" };
    return send(sale.id);
  }
  if (url.pathname === "/rest/v1/products" || url.pathname === "/rest/v1/stock_movements") {
    if (!["GET", "HEAD"].includes(request.method) || url.searchParams.get("business_id") !== `eq.${business}`)
      return send({ code: "42501" }, 403);
    if (stock.unavailable) return send({ code: "42501" }, 403);
    const product = { business_id: business, id: financeSale.items[0].productId, sku: "OWNER-001", name: "Produk bisnis uji", barcode: null,
      size: "", color: "", variant: "", category: "Lainnya", location: "Gudang", stock_qty: stock.qty ?? 12, min_stock: 3,
      cost_price: stock.cost ?? 25000, selling_price: 50000, is_active: true };
    if (url.pathname.endsWith("/stock_movements")) {
      if (!stock.movement) return send([], 200, { "content-range": "*/0" });
      return send([{ business_id: stock.foreignMovement ? randomUUID() : business, id: randomUUID(), product_id: product.id,
        created_at: "2026-11-19T09:00:00+07:00", movement_type: "sale", qty_delta: -1,
        before_qty: product.stock_qty + 1, after_qty: product.stock_qty, reference: "ORD-FIXTURE", note: "Catatan internal stok" }],
      200, { "content-range": "0-0/1" });
    }
    const products = new Map([[product.id, product]]);
    for (const row of market) if (row.kind === "order") for (const line of row.items)
      products.set(line.productId, { ...product, id: line.productId, sku: line.sku, name: line.name, variant: line.variant });
    if (stock.foreign) product.business_id = randomUUID();
    const list = [...products.values()];
    return send(list, 200, { "content-range": `0-${list.length - 1}/${list.length}` });
  }
  if (/^\/rest\/v1\/(hosts|host_shifts|host_attendance|host_attendance_changes|live_sessions|live_session_changes)$/.test(url.pathname)) return attendance.read(url, send);
  const accountCall = url.pathname.match(/^\/rest\/v1\/rpc\/(flocktow_(?:save_)?(?:host_\w+|studio_screens?))$/)?.[1];
  if (accountCall) return accounts.owner(accountCall, url, input, send, actor);
  if (url.pathname === "/rest/v1/rpc/flocktow_correct_live") return attendance.correctLive(input, send, actor);
  if (url.pathname === "/rest/v1/rpc/flocktow_save_attendance") {
    return attendance.write(input, send, actor);
  }
  if (url.pathname === "/rest/v1/assets") {
    if (failing) return send({ code: "PGRST205" }, 404);
    if (url.searchParams.get("business_id") !== `eq.${business}` || url.searchParams.get("deleted_at") !== "is.null") {
      return send([], 200, { "content-range": "*/0" });
    }
    const all = assets.map(a => ({ ...a, business_id: business })).sort((a, b) => b.date.localeCompare(a.date) || a.number - b.number);
    if (malformed && all[0]) all[0] = { ...all[0], life: 0 };
    if (foreignAsset && all[0]) all[0].business_id = business.replace(/099$/, "098");
    if (duplicate && all.length > 1) all[all.length - 1] = all[0];
    // Exercise pagination even for the seven-item reference dataset.
    const start = Number(url.searchParams.get("offset") ?? 0), end = Math.min(start + 5, all.length);
    const count = oversized ? 10001 : all.length;
    return send(all.slice(start, end), 200, { "content-range": count ? `${start}-${end - 1}/${count}` : "*/0" });
  }
  if (url.pathname === "/rest/v1/rpc/flocktow_save_asset") {
    if (input.p_business_id !== business) return send({ code: "42501" }, 403);
    const command = input.p_command;
    const previous = assetRequests.get(command.request);
    if (previous) return previous.actor === actor && JSON.stringify(previous.command) === JSON.stringify(command) ? send(previous.id) : send({ code: "23505" }, 409);
    let id = command.id;
    if (command.kind === "create") {
      id = randomUUID();
      assets.push({ ...command.asset, id, version: 1, number: ++lastNumber });
    } else {
      const row = assets.find(a => a.id === id);
      if (!row || row.version !== command.version) return send({ code: "40001" }, 409);
      if (command.kind === "edit") Object.assign(row, command.asset, { version: row.version + 1 });
      else assets = assets.filter(a => a.id !== id);
    }
    assetRequests.set(command.request, { id, command, actor });
    if (responseLost) { responseLost = false; return send({ code: "503" }, 503); }
    return send(id);
  }
  if (url.pathname === "/rest/v1/operating_expense_entries") {
    if (failing) return send({ code: "PGRST205", message: "Fixture unavailable" }, 404);
    if (url.searchParams.get("business_id") !== `eq.${business}`) return send([], 200, { "content-range": "*/0" });
    const start = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 1000);
    const all = rows.map(r => ({ ...r, business_id: business })).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    if (malformed && all[0]) all[0] = { ...all[0], amount: null };
    return send(all.slice(start, start + limit), 200, { "content-range": `${start}-${Math.min(all.length, start + limit) - 1}/${oversized ? 10001 : all.length}` });
  }
  if (url.pathname === "/rest/v1/rpc/flocktow_save_expense") {
    if (input.p_business_id !== business) return send({ code: "42501" }, 403);
    if (conflict) return send({ code: "40001" }, 409);
    const command = input.p_command;
    if (command.kind === "create") {
      const previous = createIds.get(command.request);
      if (previous) return previous.actor === actor && JSON.stringify(previous.command) === JSON.stringify(command) ? send(previous.id) : send({ code: "P0001" }, 409);
      const recordId = randomUUID();
      rows.push({ ...command.expense, id: `manual:${recordId}`, recordId, number: `EXP-${recordId.replaceAll("-", "")}`,
        source: "manual", version: 1, store: null, platform: null });
      createIds.set(command.request, { id: recordId, command, actor });
      if (responseLost) { responseLost = false; return send({ code: "503", message: "Synthetic lost response after save" }, 503); }
      return send(recordId);
    }
    const row = rows.find(e => e.recordId === command.id && e.source === "manual");
    if (!row || row.version !== command.version) return send({ code: "40001" }, 409);
    if (command.kind === "edit") Object.assign(row, command.expense, { version: row.version + 1 });
    else rows = rows.filter(e => e.id !== row.id);
    return send(row.recordId);
  }
  return send({ message: "Unexpected fixture request", path: url.pathname }, 404);
});
server.listen(54321, "127.0.0.1");
