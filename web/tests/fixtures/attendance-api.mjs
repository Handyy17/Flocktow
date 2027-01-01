// PostgREST-shaped responses on the isolated test listener. SQL policies and
// atomicity are covered separately in supabase/tests/attendance.sql.
import { randomUUID } from "node:crypto";
import { attendanceExamples, hostExamples, twoShiftRecords, twoShifts } from "./attendance-examples.ts";

export function attendanceFixture(business) {
  const hosts = structuredClone(hostExamples), records = structuredClone(attendanceExamples);
  const changes = [], receipts = new Map();
  let control = {};
  return {
    state: { hosts, records, changes },
    control(value) {
      control = value;
      if (value.empty) hosts.length = records.length = changes.length = 0;
      if (value.moreHosts) {
        for (let i = 6; i <= 11; i++) {
          hosts.push({ ...hostExamples[0], id: randomUUID(), name: i === 11 ? "W".repeat(100) : `Host ${i}` });
        }
      }
      if (value.twoShifts) {
        hosts[0].shifts = structuredClone(twoShifts);
        records.push(...structuredClone(twoShiftRecords));
      }
      if (value.shifts) hosts[0].shifts = structuredClone(value.shifts);
      // Yesterday's studio shift without a check-out.
      if (value.forgotten) records.push({ id: "65000000-0000-4000-8000-000000000200", hostId: hosts[0].id, date: "2026-12-18", version: 1,
        status: "Sedang Bekerja", shiftStart: "09:00", shiftEnd: "17:00", location: "Studio", checkIn: "2026-12-18T09:00:00+07:00", checkOut: null });
    },
    read(url, respond) {
      const filter = url.searchParams;
      // Return the requested columns only, like PostgREST.
      const keys = filter.get("select").split(",").map(column => column.split(":")[0]);
      const send = (body, ...rest) => respond(Array.isArray(body) ? body.map(row => Object.fromEntries(keys.map(k => [k, row[k]]))) : body, ...rest);
      if (control.failing) return send({ code: "PGRST205" }, 404);
      if (filter.get("business_id") !== `eq.${business}`) return send([], 200, { "content-range": "*/0" });
      const table = url.pathname.split("/").at(-1);
      const date = filter.get("work_date")?.slice(3);
      if (date && table === "host_attendance") {
        if (control.attendanceUnavailable) return send({ code: "42501" }, 403);
        const entries = records.filter(r => r.date === date).map(r => ({ ...r, business_id: business }));
        if (control.lateToday) entries.push({ ...attendanceExamples[0], date, business_id: business, status: "Sedang Bekerja",
          shiftStart: "09:00:00", shiftEnd: "16:00:00", checkIn: `${date}T09:06:00+07:00`, checkOut: null });
        return send(entries, 200, { "content-range": entries.length ? `0-${entries.length - 1}/${entries.length}` : "*/0" });
      }
      const data = {
        hosts: hosts.filter(h => !filter.has("id") || filter.get("id") === `eq.${h.id}`)
          .map(({ id, version, name, platform, active }) => ({ id, version, name, platform, active })),
        host_shifts: hosts.flatMap(h => h.shifts.map(({ shiftStart, shiftEnd, days, location }, i) => ({ host_id: h.id, position: i + 1,
          days, location, version: h.version, shiftStart: `${shiftStart}:00`, shiftEnd: `${shiftEnd}:00` }))),
        host_attendance: [...records].sort((a, b) => b.date.localeCompare(a.date)),
        // A first check-in has nothing from before and adds no version.
        host_attendance_changes: changes.filter(c => filter.get("attendance_id") === `eq.${c.attendance_id}` && c.before
          && filter.get("action") === "in.(correct,checkIn,checkOut)" && filter.get("before_data") === "not.is.null"),
      }[table].map(row => ({ ...row, business_id: business }));
      if (control.foreign && data.length) data[0].business_id = randomUUID();
      if (table === "host_shifts" && control.stale) data[0].version++;
      if (table === "host_shifts" && control.missingShift) data.shift();
      if (table === "host_attendance" && control.malformed) data[0].checkOut = null;
      if (table === "host_attendance" && control.duplicate) data[1] = { ...data[0], id: randomUUID() };
      if (table === "host_attendance_changes" && control.noAudit) return send({ code: "42501" }, 403);
      const start = Number(filter.get("offset") ?? 0), end = Math.min(start + 13, data.length);
      const total = control.oversized ? 10001 : data.length;
      return send(data.slice(start, end), 200, { "content-range": total ? `${start}-${end - 1}/${total}` : "*/0" });
    },
    write({ p_business_id, p_command: cmd }, send, actor) {
      const error = code => send({ code }, 409);
      if (business !== p_business_id) return error("42501");
      const retry = receipts.get(cmd.request);
      if (retry) return retry.actor === actor && JSON.stringify(retry.cmd) === JSON.stringify(cmd) ? send(retry.id) : error("23505");
      if (control.conflict) return error("40001");
      let id = cmd.id ?? randomUUID();
      const { kind, name, active, platform, shifts, hostId, date, shiftStart, checkIn, checkOut, status } = cmd;
      if (kind === "createHost" || kind === "editHost") {
        const host = hosts.find(h => h.id === id);
        if (kind === "editHost" && host?.version !== cmd.version) return error("40001");
        const profile = { id, name, active, platform, shifts, version: (host?.version ?? 0) + 1 };
        if (host) Object.assign(host, profile);
        else hosts.push(profile);
      } else if (kind === "record") {
        const host = hosts.find(h => h.id === hostId);
        if (host?.version !== cmd.hostVersion || !host.active) return error("40001");
        const shift = host.shifts.find(s => s.shiftStart === shiftStart && s.days.includes(new Date(date).getUTCDay() || 7));
        if (!shift) return error("22023");
        if (records.some(a => a.hostId === hostId && a.date === date && a.shiftStart === shiftStart)) return error("23505");
        records.push({ id, hostId, date, status, checkIn, checkOut, version: 1, shiftStart, shiftEnd: shift.shiftEnd, location: shift.location });
      } else {
        const entry = records.find(a => a.id === id);
        if (entry?.version !== cmd.version) return error("40001");
        const snapshot = () => ({ status: entry.status, check_in: entry.checkIn, check_out: entry.checkOut });
        const before = snapshot();
        Object.assign(entry, { status, checkIn, checkOut, version: entry.version + 1 });
        changes.unshift({ attendance_id: id, action: "correct", when: "2026-12-19T05:00:00Z", actor, reason: cmd.reason, before, after: snapshot() });
      }
      receipts.set(cmd.request, { id, cmd, actor });
      if (control.responseLost) { control.responseLost = false; return send({ code: "503" }, 503); }
      return send(id);
    },
  };
}
