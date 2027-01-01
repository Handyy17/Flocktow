// Supabase Auth administration and the functions of 6G.2, as HTTP contracts.
// Links, password marks and isolation are proven against real RLS in
// supabase/tests/host_accounts.sql, never here.
import { randomUUID } from "node:crypto";

const secret = "sb_secret_fixture";
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");

export function accountsFixture(business, hosts) {
  const users = [], links = [], sessions = [], receipts = new Map(), calls = [];
  let control = {};
  const active = user => links.find(l => l.user === user && !l.revoked);
  const temporary = link => link.password === link.user.password;
  const json = ({ id, email, app_metadata, created_at, last_sign_in_at }) => ({ id, email, app_metadata, created_at, last_sign_in_at,
    aud: "authenticated", role: "authenticated", is_anonymous: false, user_metadata: {} });
  function add(email, password, app_metadata) {
    const user = { id: randomUUID(), email, password, app_metadata: { provider: "email", ...app_metadata }, created_at: "2026-12-01T02:00:00Z", last_sign_in_at: null };
    users.push(user);
    return user;
  }
  const signOut = (user, except) => { for (const s of [...sessions]) if (s.user === user && s !== except) sessions.splice(sessions.indexOf(s), 1); };
  // Answer 503 before or after the work, like a dropped connection.
  function interrupted(moment, request, url, send) {
    const index = control[moment]?.indexOf(`${request.method} ${url.pathname.replace(/[0-9a-f-]{36}$/, ":id")}`) ?? -1;
    if (index < 0) return false;
    control[moment].splice(index, 1);
    send({ message: "Synthetic interruption" }, 503);
    return true;
  }
  return {
    state: { calls, get activeAccounts() { return links.filter(l => !l.revoked).length; },
      get authAccounts() { return users.filter(u => !u.deleted).length; } },
    control(value) {
      control = structuredClone(value);
      for (const { host = 0, email, password = "rahasia-host", changed = true, linked = true, revoked = false, business: owner = business } of value.accounts ?? []) {
        const user = add(email, password, linked === null ? {} : { flocktow_business: owner, flocktow_host: hosts[host].id });
        if (linked) links.push({ user, host: hosts[host].id, password: changed ? "" : password, revoked, revision: randomUUID() });
      }
      if (value.inactiveHost) hosts[0].active = false;
      if (value.reactivateHost) hosts[0].active = true;
    },
    signIn({ email, password }) {
      const user = users.find(u => u.email === email && u.password === password && !u.deleted);
      if (!user) return;
      user.last_sign_in_at = "2026-12-19T04:30:00Z";
      const id = randomUUID();
      const claims = { sub: user.id, session_id: id, exp: 4102444800, aud: "authenticated", role: "authenticated", app_metadata: user.app_metadata };
      const session = { id, user, access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}.fixture` };
      sessions.push(session);
      return { user: json(user), access_token: session.access_token };
    },
    admin(request, url, input, send) {
      const [, , , , , id] = url.pathname.split("/");
      if (request.headers.apikey !== secret || request.headers.authorization !== `Bearer ${secret}` || control.secretRejected) {
        return send({ message: "Invalid API key" }, 401);
      }
      calls.push(`${request.method}${input.should_soft_delete ? " soft" : ""}`);
      if (interrupted("before", request, url, send)) return;
      const answer = (...response) => interrupted("after", request, url, send) || send(...response);
      if (request.method === "POST" && !id) {
        if (!input.email_confirm || !input.password) return send({ code: "validation_failed" }, 400);
        if (users.some(u => u.email === input.email) || input.email.endsWith("@sudah-dipakai.invalid")) return send({ code: "email_exists" }, 422);
        return answer(json(add(input.email, input.password, input.app_metadata)));
      }
      const user = users.find(u => u.id === id && !u.deleted);
      if (!user) return send({ code: "user_not_found" }, 404);
      // Supabase JS fetches the user before each soft or hard deletion.
      if (request.method === "GET") return answer(json(user));
      if (request.method === "PUT") {
        user.password = input.password;
        Object.assign(user.app_metadata, input.app_metadata);
        signOut(user);
        return answer(json(user));
      }
      if (request.method !== "DELETE") return send({}, 405);
      if (input.should_soft_delete) Object.assign(user, { deleted: true, email: `deleted-${user.id}`, password: null, app_metadata: {} });
      else if (links.some(l => l.user === user)) return send({ code: "unexpected_failure" }, 500);
      else users.splice(users.indexOf(user), 1);
      signOut(user);
      return answer({});
    },
    owner(name, url, { p_business_id, p_email, p_command: cmd }, send, actor) {
      if (control.accountsMissing) return send({ code: "PGRST202" }, 404);
      if (p_business_id !== business) return send({ code: "42501" }, 403);
      if (name === "flocktow_host_accounts") {
        const host = url.searchParams.get("host_id")?.slice(3);
        return send(links.filter(l => !l.revoked && (!host || l.host === host)).map(l => ({ host_id: control.foreignAccount ? randomUUID() : l.host,
          user_id: l.user.id, email: l.user.email, revision: l.revision, reset_pending: !!l.pending,
          created_at: l.user.created_at, last_sign_in_at: l.user.last_sign_in_at, must_change_password: temporary(l) })));
      }
      if (name === "flocktow_host_leftover") {
        const user = users.find(u => u.email === p_email && u.app_metadata.flocktow_business === business && !active(u));
        return send(user ? [{ user_id: user.id, revoked: links.some(l => l.user === user) }] : []);
      }
      if (interrupted("before", { method: "POST" }, url, send)) return;
      const answer = value => interrupted("after", { method: "POST" }, url, send) || send(value);
      const body = JSON.stringify({ actor, ...cmd });
      if (receipts.has(cmd.request)) return receipts.get(cmd.request) === body ? answer(cmd.userId) : send({ code: "23505" }, 409);
      const user = users.find(u => u.id === cmd.userId), host = hosts.find(h => h.id === cmd.hostId);
      const link = links.find(l => l.user === user && l.host === cmd.hostId && !l.revoked);
      if (cmd.kind === "createAccount") {
        if (!host?.active) return send({ code: "22023" }, 400);
        if (user?.app_metadata.flocktow_business !== business || user.app_metadata.flocktow_host !== host.id) return send({ code: "42501" }, 403);
        if (control.taken || links.some(l => l.host === host.id && !l.revoked)) return send({ code: "23505" }, 409);
        links.push({ user, host: host.id, password: user.password, revoked: false, revision: cmd.request });
      } else if (!link || cmd.revision !== link.revision) return send({ code: "40001" }, 409);
      else if (cmd.kind === "beginReset") {
        if (!control.expireReset && link.pending && link.pending !== cmd.request) return send({ code: "55P03" }, 409);
        control.expireReset = false;
        link.pending = cmd.request;
        return answer(cmd.userId);
      } else if (cmd.kind === "resetPassword") {
        if (control.resetCommitUnavailable) return send({ message: "Synthetic interruption" }, 503);
        if (link.pending !== cmd.request) return send({ code: "40001" }, 409);
        link.pending = null;
        if (user.app_metadata.flocktow_reset !== cmd.request) return answer(null);
        link.password = user.password;
        link.revision = cmd.request;
      } else if (cmd.kind === "revokeAccount") link.revoked = true;
      else return send({ code: "22023" }, 400);
      receipts.set(cmd.request, body);
      return answer(cmd.userId);
    },
    session: authorization => sessions.find(s => authorization === `Bearer ${s.access_token}`),
    // Everything a signed-in Host can reach. Other tables are empty through RLS.
    host(session, request, url, input, send) {
      const { user } = session, link = active(user);
      const host = hosts.find(h => h.id === link?.host && (!user.app_metadata.flocktow_reset || user.app_metadata.flocktow_reset === link.revision));
      if (url.pathname === "/auth/v1/logout") { sessions.splice(sessions.indexOf(session), 1); return send({}); }
      if (url.pathname === "/auth/v1/user") {
        if (request.method === "GET") return send(json(user));
        if (control.passwordProblem) return send({ code: control.passwordProblem }, 422);
        if (input.password === user.password) return send({ code: "same_password" }, 422);
        if (interrupted("before", request, url, send)) return;
        user.password = input.password;
        signOut(user, session);
        return interrupted("after", request, url, send) || send(json(user));
      }
      if (control.hostUnavailable) return send({ code: "PGRST000" }, 503);
      if (url.pathname === "/rest/v1/rpc/flocktow_host_profile") {
        return send(host ? [{ host_id: host.id, name: host.name, active: host.active, must_change_password: temporary(link) }] : []);
      }
      if (url.pathname.startsWith("/rest/v1/rpc/") || request.method !== "GET") return send({ code: "42501" }, 403);
      const open = host?.active && !temporary(link) ? control.leak ? hosts : [host] : [];
      if (url.pathname === "/rest/v1/hosts") return send(open.map(({ id, version, name, platform, active }) => ({ id, version, name, platform, active })));
      if (url.pathname === "/rest/v1/host_shifts") return send(open.flatMap(h => h.shifts.map(({ shiftStart, shiftEnd, days, location }, i) => ({
        host_id: h.id, version: h.version, position: i + 1, days, location, shiftStart: `${shiftStart}:00`, shiftEnd: `${shiftEnd}:00` }))));
      return send([]);
    },
  };
}
