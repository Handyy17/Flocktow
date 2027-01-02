"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { businessChanged } from "@/components/business-refresh";
import { Icon } from "@/components/icon";
import { Heading, Kpi } from "@/components/panels";
import { Pager, Table, type Column } from "@/components/table";
import { platforms, unfinished, type Attendance, type Host } from "@/features/attendance/model";
import { hhmm } from "@/features/attendance/time";
import type { Range } from "@/features/dashboard/model";
import { downloadCsv } from "@/lib/csv";
import { dateFmt, number } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { correctLive } from "./actions";
import { Elapsed } from "./elapsed";
import { durationText, filterSessions, liveCorrection, liveCsv, liveMs, liveStamp, liveStates, stateOf, type LiveSession } from "./model";
import { SessionDetail, SessionForm } from "./session-dialog";

const every = 15_000;
const initial = { hostId: "", platform: "", status: "" };
const badge = { "Sedang Live": "success", Selesai: "neutral", [unfinished]: "warn" };

// Ask only whether something changed, and read the page again when it did.
function useLiveRefresh(stamp: string) {
  const router = useRouter();
  const [lost, setLost] = useState(false);
  useEffect(() => {
    let active = true, timer = 0;
    async function check() {
      // A hidden tab rests; coming back to it already rereads the page.
      if (document.visibilityState === "visible") {
        const answer = await fetch("/absensi/pantauan", { cache: "no-store", signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
        const latest = answer?.ok ? liveStamp.safeParse(await answer.json().catch(() => null)).data?.stamp : undefined;
        if (!active) return;
        setLost(!latest);
        // After a sign-out the page itself leads back to the login.
        if (answer?.status === 401 || (latest && latest !== stamp)) router.refresh();
      }
      timer = window.setTimeout(check, every);
    }
    timer = window.setTimeout(check, every);
    return () => { active = false; window.clearTimeout(timer); };
  }, [stamp, router]);
  return lost;
}

export function LiveMonitor({ businessId, hosts, records, sessions, stale, range, now, stamp, serverTime }: {
  businessId: string; hosts: Host[]; records: Attendance[]; sessions: LiveSession[]; stale: Set<string>;
  range: Range; now: number; stamp: string; serverTime: number;
}) {
  const lost = useLiveRefresh(stamp);
  const [filters, setFilters] = useState(initial);
  const [position, setPosition] = useState({ range: "", index: 1 });
  const [selection, setSelection] = useState<{ session: LiveSession; edit: boolean }>();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const names = useMemo(() => new Map(hosts.map(h => [h.id, h.name])), [hosts]);
  const entries = useMemo(() => new Map(records.map(a => [a.id, a])), [records]);
  const rows = useMemo(() => filterSessions(sessions, entries, range, filters, stale), [sessions, entries, range, filters, stale]);
  const running = useMemo(() => new Map(sessions.filter(s => stateOf(s, stale) === "Sedang Live").map(s => [s.attendanceId, s])), [sessions, stale]);
  const working = useMemo(() => records.filter(a => a.checkIn && !a.checkOut && !stale.has(a.id))
    .sort((a, b) => Number(running.has(b.id)) - Number(running.has(a.id)) || a.checkIn!.localeCompare(b.checkIn!)), [records, stale, running]);
  const waiting = sessions.filter(s => stateOf(s, stale) === unfinished).length;
  const total = rows.reduce((sum, s) => sum + liveMs(s, stale, now), 0);
  const key = range.join("/");
  const page = position.range === key ? Math.min(position.index, Math.max(1, Math.ceil(rows.length / 10))) : 1;
  const go = (index: number) => setPosition({ range: key, index });
  const filter = (next: typeof filters) => { go(1); setFilters(next); };
  const reset = () => filter(initial);
  const close = () => { if (!busy) setSelection(undefined); };

  async function save(input: unknown) {
    if (locked.current) return;
    const parsed = liveCorrection.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return notify.error(["custom", "too_small"].includes(issue.code) ? issue.message : "Periksa jam, platform dan catatan sesi live.");
    }
    locked.current = true;
    setBusy(true);
    try {
      const result = await correctLive(businessId, parsed.data);
      if (result.error) return notify.error(result.error);
      setSelection(undefined);
      notify.success("Koreksi sesi live dan riwayat berhasil disimpan.");
      businessChanged("attendance");
    } catch { notify.error("Penyimpanan belum dapat dikonfirmasi. Periksa riwayat atau coba lagi dengan formulir yang sama."); }
    finally { locked.current = false; setBusy(false); }
  }

  const current: Column<Attendance>[] = [
    { label: "Host", value: a => names.get(a.hostId)!, render: a => <b>{names.get(a.hostId)}</b> },
    { label: "Lokasi", value: a => a.location ?? "—" },
    { label: "Platform", value: a => running.get(a.id)?.platform ?? "—" },
    { label: "Status", value: a => running.has(a.id) ? "Sedang Live" : "Belum Live",
      render: a => running.has(a.id) ? <span className="badge success">Sedang Live</span> : <span className="badge neutral">Belum Live</span> },
    { label: "Durasi", right: true, value: a => -Date.parse(running.get(a.id)?.startedAt ?? a.checkIn!), render: a => {
      const live = running.get(a.id), since = live?.startedAt ?? a.checkIn!;
      return <><Elapsed since={since} serverTime={serverTime} /><div className="tiny muted">{`${live ? "Live" : "Bekerja"} sejak ${hhmm(since)}`}</div></>;
    } },
  ];
  const history: Column<LiveSession>[] = [
    { label: "Host", value: s => names.get(s.hostId)! },
    { label: "Tanggal", value: s => entries.get(s.attendanceId)!.date, render: s => dateFmt(entries.get(s.attendanceId)!.date) },
    { label: "Platform", value: s => s.platform },
    { label: "Mulai", value: s => hhmm(s.startedAt) },
    { label: "Selesai", value: s => hhmm(s.endedAt) },
    { label: "Durasi", right: true, value: s => liveMs(s, stale, now), render: s => stateOf(s, stale) === unfinished ? "—"
      : s.endedAt ? durationText(liveMs(s, stale, now)) : <Elapsed since={s.startedAt} serverTime={serverTime} /> },
    { label: "Status", value: s => stateOf(s, stale), render: s => <span className={`badge ${badge[stateOf(s, stale)]}`}>{stateOf(s, stale)}</span> },
    { label: "Aksi", value: () => "", render: s => <button className="action" disabled={busy} onClick={() => setSelection({ session: s, edit: false })}>Detail</button> },
  ];
  // The detail follows the newest data. The form keeps what it was opened with,
  // so a change made meanwhile is rejected instead of overwritten.
  const shown = selection && (selection.edit ? selection.session : sessions.find(s => s.id === selection.session.id));
  const record = shown && entries.get(shown.attendanceId);
  const dialog = shown && record && { session: shown, record, name: names.get(shown.hostId)!, stale };

  return <>
    <div className="grid kpis">
      <Kpi title="Sedang Bekerja" value={number(working.length)} icon="clock" color="green"
        foot={stale.size ? `${number(stale.size)} catatan perlu dikoreksi` : "Sudah check-in, belum check-out"} />
      <Kpi title="Sedang Live" value={number(running.size)} icon="live" color="lime"
        foot={waiting ? `${number(waiting)} sesi perlu dikoreksi` : "Sesi yang berjalan saat ini"} />
      <Kpi title="Total Sesi Live" value={number(rows.length)} icon="history" color="amber" foot="Jumlah sesi hasil filter" />
      <Kpi title="Total Durasi Live" value={`${(total / 3_600_000).toFixed(1)} jam`} icon="calendar-check" color="purple" foot="Akumulasi sesi hasil filter" />
    </div>
    <section className="card panel" style={{ marginBottom: 16 }}>
      <Heading title="Sedang Bekerja" subtitle="Host yang sudah check-in dan sesi live yang berjalan">
        <span className={`small ${lost ? "live-lost" : "muted"}`} role="status">
          {lost ? "Pembaruan terputus. Mencoba lagi." : "Diperbarui otomatis setiap 15 detik"}</span>
      </Heading>
      {working.length ? <Table columns={current} rows={working} reset={reset} />
        : <p className="muted small">Belum ada host yang sedang bekerja.</p>}
    </section>
    <section className="card panel" style={{ marginBottom: 16 }}>
      <Heading title="Riwayat Sesi Live" subtitle={filters.status === unfinished ? "Menampilkan semua tanggal" : "Satu shift dapat memiliki lebih dari satu sesi"}>
        <button className="btn" onClick={() => {
          downloadCsv("flocktow_sesi_live.csv", liveCsv(rows, entries, names, stale, now));
          notify.info("CSV berhasil disiapkan untuk diunduh.");
        }}><Icon name="download" size={15} /> Ekspor Sesi</button>
      </Heading>
      <div className="toolbar">
        <select className="sel" aria-label="Semua host" value={filters.hostId} onChange={e => filter({ ...filters, hostId: e.target.value })}>
          <option value="">Semua host</option>{hosts.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <select className="sel" aria-label="Semua platform" value={filters.platform} onChange={e => filter({ ...filters, platform: e.target.value })}>
          <option value="">Semua platform</option>{platforms.map(p => <option key={p}>{p}</option>)}
        </select>
        <select className="sel" aria-label="Semua status" value={filters.status} onChange={e => filter({ ...filters, status: e.target.value })}>
          <option value="">Semua status</option>{liveStates.map(s => <option key={s}>{s}</option>)}
        </select>
        <button className="btn ghost" onClick={reset}>Reset</button>
      </div>
      <Table key={JSON.stringify([range, filters, page])} columns={history} rows={rows.slice((page - 1) * 10, page * 10)} reset={reset} />
      <Pager page={page} total={rows.length} onPage={go} />
    </section>
    <div className="note-box">Sesi live dicatat oleh Host dari jam kerjanya dan dihitung pada tanggal mulai shift. Sesi yang perlu dikoreksi belum masuk durasi.</div>
    {dialog && (selection.edit ? <SessionForm {...dialog} busy={busy} save={save} close={close} />
      : <SessionDetail {...dialog} businessId={businessId} serverTime={serverTime} close={close}
      edit={() => setSelection({ session: dialog.session, edit: true })} />)}
  </>;
}
