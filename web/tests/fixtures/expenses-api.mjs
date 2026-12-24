// HTTP contract fixture, never a database or a replacement for RLS/SQL tests.
// Started only by playwright.expenses.config.ts on loopback with synthetic data.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { expenseExamples } from "./expense-examples.ts";

const business = "20000000-0000-4000-8000-000000000099";
const owner = "10000000-0000-4000-8000-000000000099";
const user = { id: owner, email: "sales@example.invalid", aud: "authenticated", role: "authenticated", is_anonymous: false,
  app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const access = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: owner, exp: 4102444800, aud: "authenticated", role: "authenticated" })}.fixture`;
let rows = structuredClone(expenseExamples);
let commands = [];
let failing = false, conflict = false, changedOwner = false, responseLost = false, malformed = false, oversized = false;
let createIds = new Map();

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:54321");
  const body = [];
  for await (const part of request) body.push(part);
  const input = body.length ? JSON.parse(Buffer.concat(body).toString()) : {};
  const send = (value, status = 200, headers = {}) => {
    response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
    response.end(JSON.stringify(value));
  };
  if (url.pathname === "/health") return send({ fixture: "expenses-http-only" });
  if (url.pathname === "/test/reset") {
    rows = structuredClone(expenseExamples); commands = [];
    failing = conflict = changedOwner = responseLost = malformed = oversized = false; createIds = new Map();
    return send(true);
  }
  if (url.pathname === "/test/state") return send({ rows, commands });
  if (url.pathname === "/test/control") {
    failing = !!input.failing; conflict = !!input.conflict; changedOwner = !!input.changedOwner;
    responseLost = !!input.responseLost; malformed = !!input.malformed; oversized = !!input.oversized;
    if (input.empty) rows = [];
    if (input.ad) {
      rows.push({ ...rows[0], id: "marketplace:60000000-0000-4000-8000-000000000099", recordId: "60000000-0000-4000-8000-000000000099",
        number: "ADS-UJI", source: "marketplace", category: "Marketing/Endorsement", description: "Shopee Ads · Uji impor", amount: 100000,
        date: "2026-11-19", status: "Lunas", method: "Saldo iklan", store: "80000000-0000-4000-8000-000000000099", platform: "Shopee" });
    }
    if (input.undo) rows = rows.filter(r => r.source !== "marketplace");
    return send(true);
  }
  if (url.pathname === "/auth/v1/token") {
    if (input.email !== user.email || input.password !== "fixture-only") return send({ code: "invalid_credentials" }, 400);
    return send({ access_token: access, refresh_token: "fixture-refresh", token_type: "bearer", expires_in: 3600000, expires_at: 4102444800, user });
  }
  if (request.headers.authorization !== `Bearer ${access}`) return send({ code: "42501" }, 401);
  if (url.pathname === "/auth/v1/user") return send(user);
  if (url.pathname === "/auth/v1/logout") return send({});
  if (url.pathname === "/rest/v1/businesses") return send([{ id: changedOwner ? business.replace(/099$/, "098") : business, name: "Sintetis" }]);
  if (url.pathname === "/rest/v1/operating_expense_entries") {
    if (failing) return send({ code: "PGRST205", message: "Fixture unavailable" }, 404);
    if (url.searchParams.get("business_id") !== `eq.${business}`) return send([], 200, { "content-range": "*/0" });
    const start = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 1000);
    const all = [...rows].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    if (malformed && all[0]) all[0] = { ...all[0], amount: null };
    return send(all.slice(start, start + limit), 200, { "content-range": `${start}-${Math.min(all.length, start + limit) - 1}/${oversized ? 10001 : all.length}` });
  }
  if (url.pathname === "/rest/v1/rpc/flocktow_save_expense") {
    commands.push(input);
    if (input.p_business_id !== business) return send({ code: "42501" }, 403);
    if (conflict) return send({ code: "40001" }, 409);
    const command = input.p_command;
    if (command.kind === "create") {
      if (createIds.has(command.request)) return send(createIds.get(command.request));
      const recordId = randomUUID();
      rows.push({ ...command.expense, id: `manual:${recordId}`, recordId, number: `EXP-${recordId.replaceAll("-", "")}`,
        source: "manual", version: 1, store: null, platform: null });
      createIds.set(command.request, recordId);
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
