// Supabase Auth administration and the functions of 6G.2 to 6G.4, as HTTP
// contracts. Links, password marks, QR codes, punch rules and isolation are
// proven against real RLS in supabase/tests/, never here.
import { randomUUID } from "node:crypto";

const secret = "sb_secret_fixture";
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
// The frozen time of the application server, and codes that start with this are accepted.
const today = "2026-12-19";
const valid = "Studio";

// Dates and WIB times sort as text.
const within = (filters, value) => filters.every(filter => filter.startsWith("gte.") ? value >= filter.slice(4)
  : filter.startsWith("lte.") ? value <= filter.slice(4) : value < filter.slice(3));
function page(rows, url, send) {
  const start = Number(url.searchParams.get("offset") ?? 0), part = rows.slice(start, start + 13);
  return send(part, 200, { "content-range": part.length ? `${start}-${start + part.length - 1}/${rows.length}` : `*/${rows.length}` });
}

export function accountsFixture(business, { hosts, records, changes, lives, liveChanges, liveCommands, touch }) {
  const users = [], links = [], screens = [], sessions = [], receipts = new Map(), punches = new Map(), calls = [], punchCalls = [];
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
  // The few punch rules that the browser tests rely on.
  function punch(host, user, cmd, answer, refuse) {
    const body = JSON.stringify(cmd), done = punches.get(cmd.request);
    if (done) return done.body === body && done.user === user ? answer(done.id) : refuse("23505");
    const out = cmd.kind === "checkOut";
    let entry = records.find(r => r.hostId === host.id
      && (out ? r.id === cmd.id : r.date === cmd.date && r.shiftStart === cmd.shiftStart));
    if (out ? !entry?.checkIn || entry.checkOut : entry && entry.status !== "Belum Hadir") return refuse("QA004");
    const shift = out ? entry : host.shifts.find(s => s.shiftStart === cmd.shiftStart);
    if (!shift) return refuse("22023");
    if (shift.location !== "Rumah") {
      if (!cmd.code) return refuse("QA002");
      if (!cmd.code.startsWith(valid)) return refuse("QA001");
    }
    const stored = () => ({ status: entry.status, check_in: entry.checkIn, check_out: entry.checkOut });
    const before = entry ? stored() : null;
    if (out && lives.some(s => s.attendanceId === entry.id && !s.endedAt)) return refuse("QA008");
    if (out) Object.assign(touch(entry), { checkOut: `${today}T12:00:00+07:00`, status: "Selesai", version: entry.version + 1 });
    else {
      entry = { id: randomUUID(), hostId: host.id, date: cmd.date, version: 1, status: "Sedang Bekerja", shiftStart: shift.shiftStart,
        shiftEnd: shift.shiftEnd, location: shift.location, checkIn: `${today}T11:59:00+07:00`, checkOut: null };
      records.push(touch(entry));
    }
    changes.unshift({ attendance_id: entry.id, action: cmd.kind, when: `${today}T05:00:00Z`, actor: user.id, reason: null, before, after: stored() });
    punches.set(cmd.request, { id: entry.id, body, user });
    return answer(entry.id);
  }
  function live(host, user, cmd, answer, refuse) {
    const body = JSON.stringify(cmd), done = punches.get(cmd.request);
    if (done) return done.body === body && done.user === user ? answer(done.id) : refuse("23505");
    const starting = cmd.kind === "startLive";
    let session = lives.find(s => s.hostId === host.id && !s.endedAt && (starting || s.id === cmd.id));
    const entry = records.find(r => r.hostId === host.id && r.id === (starting ? cmd.attendanceId : session?.attendanceId));
    if (!entry?.checkIn || entry.checkOut) return refuse("QA010");
    if (starting && session) return refuse("QA008");
    const stored = () => ({ platform: session.platform, note: session.note, started_at: session.startedAt, ended_at: session.endedAt });
    const before = session ? stored() : null;
    if (starting) {
      session = { id: randomUUID(), version: 1, hostId: host.id, attendanceId: entry.id, platform: cmd.platform, note: cmd.note,
        startedAt: `${today}T11:59:00+07:00`, endedAt: null };
      lives.push(touch(session));
    } else Object.assign(touch(session), { note: cmd.note, endedAt: `${today}T12:00:00+07:00`, version: session.version + 1 });
    liveChanges.unshift({ session_id: session.id, action: cmd.kind, when: `${today}T05:00:00Z`, actor: user.id, reason: null, before, after: stored() });
    punches.set(cmd.request, { id: session.id, body, user });
    return answer(session.id);
  }
  function saveScreen(cmd, answer, send) {
    const existing = screens.find(s => s.id === cmd.screenId);
    if (cmd.kind === "revokeScreen") {
      if (!existing) return send({ code: "42501" }, 403);
      existing.revoked = true;
      for (const link of links) if (link.screen === existing.id) link.revoked = true;
      return answer(existing.id);
    }
    const user = users.find(u => u.id === cmd.userId);
    if (existing) return links.some(l => l.screen === existing.id && l.user === user && !l.revoked) ? answer(existing.id) : send({ code: "23505" }, 409);
    if (user?.app_metadata.flocktow_business !== business || user.app_metadata.flocktow_screen !== cmd.screenId) return send({ code: "42501" }, 403);
    if (screens.some(s => !s.revoked && s.name.toLowerCase() === cmd.name.toLowerCase())) return send({ code: "23505" }, 409);
    screens.push({ id: cmd.screenId, name: cmd.name, created_at: "2026-12-19T02:00:00Z", revoked: false });
    links.push({ user, screen: cmd.screenId, password: "", revoked: false });
    return answer(cmd.screenId);
  }
  return {
    state: { calls, punchCalls, get activeAccounts() { return links.filter(l => !l.revoked).length; },
      get authAccounts() { return users.filter(u => !u.deleted).length; } },
    control(value) {
      control = structuredClone(value);
      for (const { host = 0, email, password = "rahasia-host", changed = true, linked = true, revoked = false, business: owner = business } of value.accounts ?? []) {
        const user = add(email, password, linked === null ? {} : { flocktow_business: owner, flocktow_host: hosts[host].id });
        if (linked) links.push({ user, host: hosts[host].id, password: changed ? "" : password, revoked, revision: randomUUID() });
      }
      if (value.screen) {
        const { name, email, password } = value.screen, id = randomUUID();
        screens.push({ id, name, created_at: "2026-12-01T02:00:00Z", revoked: false });
        links.push({ user: add(email, password, { flocktow_business: business, flocktow_screen: id }), screen: id, password: "", revoked: false });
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
        return send(links.filter(l => l.host && !l.revoked && (!host || l.host === host)).map(l => ({ host_id: control.foreignAccount ? randomUUID() : l.host,
          user_id: l.user.id, email: l.user.email, revision: l.revision, reset_pending: !!l.pending,
          created_at: l.user.created_at, last_sign_in_at: l.user.last_sign_in_at, must_change_password: temporary(l) })));
      }
      if (name === "flocktow_studio_screens") {
        return send(screens.filter(s => !s.revoked).map(s => {
          const { user } = links.find(l => l.screen === s.id && !l.revoked);
          return { screen_id: s.id, name: s.name, user_id: user.id, email: user.email, created_at: s.created_at, last_sign_in_at: user.last_sign_in_at };
        }));
      }
      if (name === "flocktow_host_leftover") {
        const user = users.find(u => u.email === p_email && u.app_metadata.flocktow_business === business && !active(u));
        return send(user ? [{ user_id: user.id, revoked: links.some(l => l.user === user) }] : []);
      }
      if (interrupted("before", { method: "POST" }, url, send)) return;
      const answer = value => interrupted("after", { method: "POST" }, url, send) || send(value);
      if (name === "flocktow_save_studio_screen") return saveScreen(cmd, answer, send);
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
    // Everything a signed-in Host or screen can reach. Other tables are empty through RLS.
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
      if (url.pathname === "/rest/v1/rpc/flocktow_studio_display") {
        const screen = screens.find(s => s.id === link?.screen && !s.revoked);
        return screen ? send([{ screen_name: screen.name, business_name: "Sintetis", code: valid.repeat(8), server_time: `${today}T05:00:00+00:00` }])
          : send({ code: "42501" }, 403);
      }
      const command = { "/rest/v1/rpc/flocktow_host_punch": punch, "/rest/v1/rpc/flocktow_host_live": live }[url.pathname];
      if (command) {
        (command === live ? liveCommands : punchCalls).push(input.p_command);
        if (!host?.active || temporary(link)) return send({ code: "42501" }, 403);
        if (interrupted("before", request, url, send)) return;
        const answer = value => interrupted("after", request, url, send) || send(value);
        return command(host, user, input.p_command, answer, code => send({ code }, 400));
      }
      if (url.pathname.startsWith("/rest/v1/rpc/") || request.method !== "GET") return send({ code: "42501" }, 403);
      const open = host?.active && !temporary(link) ? control.leak ? hosts : [host] : [];
      if (url.pathname === "/rest/v1/hosts") return send(open.map(({ id, version, name, platform, active }) => ({ id, version, name, platform, active })));
      if (url.pathname === "/rest/v1/host_shifts") return send(open.flatMap(h => h.shifts.map(({ shiftStart, shiftEnd, days, location }, i) => ({
        host_id: h.id, version: h.version, position: i + 1, days, location, shiftStart: `${shiftStart}:00`, shiftEnd: `${shiftEnd}:00` }))));
      if (url.pathname === "/rest/v1/host_attendance") {
        const own = records.filter(r => within(url.searchParams.getAll("work_date"), r.date) && open.some(h => h.id === r.hostId));
        if (url.searchParams.get("limit") !== "1") return page(own, url, send);
        return send(own.filter(r => r.checkIn).sort((a, b) => Date.parse(b.checkIn) - Date.parse(a.checkIn)).slice(0, 1));
      }
      if (url.pathname === "/rest/v1/live_sessions") {
        if (control.liveMissing) return send({ code: "PGRST205" }, 404);
        return page(lives.filter(s => within(url.searchParams.getAll("started_at"), s.startedAt) && open.some(h => h.id === s.hostId)), url, send);
      }
      return send([]);
    },
  };
}
