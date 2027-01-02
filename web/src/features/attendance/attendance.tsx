"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { businessChanged } from "@/components/business-refresh";
import type { SidebarData } from "@/features/dashboard/report";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icon";
import { Heading, Kpi } from "@/components/panels";
import { Shell } from "@/components/shell";
import { LiveMonitor } from "@/features/live/monitor";
import { Pager, Table, type Column } from "@/components/table";
import { useWorkspace } from "@/components/workspace";
import { Alert } from "@/components/ui/alert";
import { BusinessAlert } from "@/features/auth/business-alert";
import { notify } from "@/lib/notifications";
import { getRange } from "@/features/dashboard/model";
import { downloadCsv } from "@/lib/csv";
import { dateFmt, number, today } from "@/lib/format";
import { AccountDialog } from "./account";
import { saveAttendance } from "./actions";
import { HostForm, RecordForm } from "./forms";
import { HostTable } from "./host-table";
import {
  attendanceCommand, attendanceCsv, filterRecords, shiftsOn, statusBadge, statuses, summary, unfinished, unfinishedRecords,
  type Attendance, type AttendanceData, type Host, type Shift,
} from "./model";
import { ScreensDialog } from "./screens";
import { fitsShift, hhmm, isLate, weekday, weekOf, workHours } from "./time";
import { useServerTime } from "./use-server-time";

export function AttendanceNotice({ message }: { message: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <Shell attendance={{ disabled: true, late: 0 }}><section className="card panel">
    <Heading title="Absensi Host" subtitle="Data host dan kehadiran bisnis aktif" />
    <BusinessAlert message={message} next="absensi" />
    <button className="btn primary" style={{ marginTop: 15 }} disabled={busy} onClick={() => start(() => router.refresh())}>Coba lagi</button>
  </section></Shell>;
}

// The record form keeps the schedule and entries it was opened with. A change
// from another tab is rejected on save instead of silently moving to another shift.
type Selection = { kind: "host"; host?: Host } | { kind: "account"; host: Host } | { kind: "screens" }
  | { kind: "entry"; hosts: Host[]; records: Attendance[]; record?: Attendance };
const initial = { hostId: "", status: "" };

function WeeklySchedule({ hosts, day }: { hosts: Host[]; day: string }) {
  const week = weekOf(day);
  const columns: Column<Host>[] = [
    { label: "Host", value: h => h.name, render: h => <b>{h.name}</b> },
    ...week.map((d, i): Column<Host> => {
      const hours = (s: Shift) => `${s.shiftStart}–${s.shiftEnd}${s.location === "Rumah" ? " · Rumah" : ""}`;
      const shifts = (h: Host) => h.shifts.some(s => s.days.includes(i + 1)) ? shiftsOn(h, i + 1).map(hours) : ["—"];
      return { label: `${d.slice(8)}/${d.slice(5, 7)}`, value: h => shifts(h).join(", "), render: h => {
        const badges = shifts(h).map(text => <span className="badge neutral" key={text}>{text}</span>);
        return badges.length > 1 ? <div style={{ display: "grid", gap: 4, justifyItems: "start" }}>{badges}</div> : badges;
      } };
    }),
  ];
  return <section className="card panel" style={{ marginBottom: 16 }}>
    <Heading title="Jadwal Host Mingguan" subtitle={`Jadwal berulang untuk pekan ${dateFmt(week[0])} – ${dateFmt(week[6])}`} />
    {hosts.length ? <HostTable columns={columns} hosts={hosts} /> :
      <p className="muted small">Tambahkan host aktif melalui Kelola Host untuk mengatur jadwal.</p>}
  </section>;
}

function LiveUnavailable() {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <section className="card panel">
    <Heading title="Pantauan Live" subtitle="Sesi live dari semua host" />
    <Alert variant="destructive">Data sesi live tidak dapat dimuat. Periksa koneksi internet dan coba lagi. Dashboard Admin tetap dapat digunakan.</Alert>
    <button className="btn primary" style={{ marginTop: 15 }} disabled={busy} onClick={() => start(() => router.refresh())}>Coba lagi</button>
  </section>;
}

export function AttendancePage({ businessId, hosts, records, sessions, stamp, serverTime, sidebar }: AttendanceData & { sidebar?: SidebarData }) {
  const { custom, period } = useWorkspace();
  const monitoring = useSearchParams().get("tab") === "live";
  const now = useServerTime(serverTime);
  const day = today(new Date(now));
  const [filters, setFilters] = useState(initial);
  const [position, setPosition] = useState({ range: "", index: 1 });
  const [selection, setSelection] = useState<Selection>();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const active = useMemo(() => hosts.filter(h => h.active), [hosts]);
  const names = useMemo(() => new Map(hosts.map(h => [h.id, h.name])), [hosts]);
  const stale = useMemo(() => unfinishedRecords(records, now), [records, now]);
  const range = useMemo(() => getRange({ attendance: records }, period, day, custom), [records, period, day, custom]);
  const rows = useMemo(() => filterRecords(records, range, filters.hostId, filters.status, stale), [records, range, filters, stale]);
  const metrics = summary(hosts, records, rows, day, now, stale);
  const hoursOf = (a: Attendance) => stale.has(a.id) ? 0 : workHours(a, now);
  const key = range.join("/");
  const page = position.range === key ? Math.min(position.index, Math.max(1, Math.ceil(rows.length / 10))) : 1;
  const go = (index: number) => setPosition({ range: key, index });
  const filter = (next: typeof filters) => { go(1); setFilters(next); };
  const reset = () => filter(initial);
  // The address keeps the tab after a reload, without asking the server again.
  const show = (tab: string) => window.history.replaceState(null, "", `/absensi${tab}`);

  const open = (value?: Selection) => { if (!locked.current) setSelection(value); };
  const close = () => open();
  const manage = () => open({ kind: "host" });
  async function save(input: unknown) {
    if (locked.current) return;
    const parsed = attendanceCommand.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return notify.error(["custom", "too_small"].includes(issue.code) ? issue.message : "Periksa data host, jadwal dan waktu absensi.");
    }
    const cmd = parsed.data;
    if ("checkIn" in cmd) {
      if (selection?.kind !== "entry") return;
      const date = cmd.kind === "record" ? cmd.date : selection.record?.date;
      const shift = cmd.kind === "correct" ? selection.record : selection.hosts.find(h => h.id === cmd.hostId)?.shifts
        .find(s => s.shiftStart === cmd.shiftStart && s.days.includes(weekday(cmd.date)));
      if (!shift || !date) return notify.error("Data absensi berubah. Muat ulang sebelum menyimpan.");
      if (!fitsShift(date, shift, cmd)) return notify.error("Jam kehadiran tidak sesuai tanggal shift.");
    }
    locked.current = true;
    setBusy(true);
    try {
      const result = await saveAttendance(businessId, cmd);
      if (result.error) return notify.error(result.error);
      setSelection(undefined);
      notify.success(cmd.kind === "correct" ? "Koreksi dan riwayat berhasil disimpan." :
        cmd.kind === "record" ? "Absensi berhasil dicatat." : "Data host dan shift berhasil disimpan.");
      businessChanged("attendance");
    } catch { notify.error("Penyimpanan belum dapat dikonfirmasi. Periksa daftar atau coba lagi dengan formulir yang sama."); }
    finally { locked.current = false; setBusy(false); }
  }
  const columns: Column<Attendance>[] = [
    { label: "Nama Host", value: a => names.get(a.hostId)! },
    { label: "Tanggal", value: a => a.date, render: a => dateFmt(a.date) },
    { label: "Shift", value: a => `${a.shiftStart}–${a.shiftEnd}`, render: a =>
      <>{`${a.shiftStart}–${a.shiftEnd}`}{a.location === "Rumah" && <>{" "}<span className="badge neutral">Rumah</span></>}</> },
    { label: "Check-in", value: a => hhmm(a.checkIn) },
    { label: "Check-out", value: a => hhmm(a.checkOut) },
    { label: "Durasi", right: true, value: hoursOf, render: a => stale.has(a.id) ? "—" : `${hoursOf(a).toFixed(2)} jam` },
    { label: "Keterlambatan", value: a => a.checkIn ? Number(isLate(a)) : -1, render: a => !a.checkIn ? "—" : isLate(a)
      ? <span className="badge warn">Terlambat</span> : <span className="badge success">Tepat waktu</span> },
    { label: "Status", value: a => stale.has(a.id) ? unfinished : a.status, render: a => stale.has(a.id)
      ? <span className="badge warn">{unfinished}</span> : <span className={`badge ${statusBadge[a.status]}`}>{a.status}</span> },
    { label: "Aksi", value: () => "", render: a =>
      <button className="action" disabled={busy} onClick={() => open({ kind: "entry", hosts, records, record: a })}><Icon name="edit" size={13} /> Koreksi</button> },
  ];
  return <>
    <Shell sidebar={sidebar} attendance={{ add: manage, disabled: busy, late: metrics.late }}>
      <div className="between wrap attendance-tabs" style={{ marginBottom: 17 }}>
        <div className="tabbar">
          <button type="button" className={monitoring ? "" : "active"} aria-current={monitoring ? undefined : "page"}
            onClick={() => monitoring ? show("") : reset()}>Dashboard Admin</button>
          <button type="button" className={monitoring ? "active" : ""} aria-current={monitoring ? "page" : undefined}
            onClick={() => show("?tab=live")}>Pantauan Live</button>
        </div>
        {!monitoring && <button className="btn primary" disabled={busy || !active.length} onClick={() => open({ kind: "entry", hosts: active, records })}>
          <Icon name="plus" size={15} /> Catat Absensi
        </button>}
      </div>
      {monitoring ? sessions ? <LiveMonitor businessId={businessId} hosts={hosts} records={records} sessions={sessions} stale={stale}
        range={range} now={now} stamp={stamp} serverTime={serverTime} /> : <LiveUnavailable /> : <>
      <div className="grid kpis">
        <Kpi title="Host Terjadwal" value={number(metrics.scheduled)} icon="users" color="lime"
          foot={metrics.shifts > metrics.scheduled ? `${number(metrics.shifts)} shift terjadwal hari ini` : "Shift terjadwal hari ini"} />
        <Kpi title="Sedang Bekerja" value={number(metrics.working)} icon="clock" color="green"
          foot={metrics.unfinished ? `${number(metrics.unfinished)} catatan perlu dikoreksi` : "Sudah check-in, belum check-out"} />
        <Kpi title="Host Terlambat" value={number(metrics.lateHosts)} foot="Toleransi keterlambatan 5 menit" icon="activity" color="amber" />
        <Kpi title="Total Jam Kerja" value={`${metrics.hours.toFixed(1)} jam`} foot="Akumulasi catatan hasil filter" icon="calendar-check" color="purple" />
      </div>
      <section className="card panel" style={{ marginBottom: 16 }}>
        <Heading title="Riwayat Absensi" subtitle={filters.status === unfinished
          ? "Menampilkan semua tanggal" : "Kehadiran dipisahkan dari sesi live"}><div className="flex wrap">
          <button className="btn" onClick={() => {
            downloadCsv("flocktow_rekap_absensi.csv", attendanceCsv(rows, names, now, stale));
            notify.info("CSV berhasil disiapkan untuk diunduh.");
          }}><Icon name="download" size={15} /> Ekspor Rekap</button>
        </div></Heading>
        <div className="toolbar">
          <select className="sel" aria-label="Semua host" data-filter="attHost" value={filters.hostId} onChange={e => filter({ ...filters, hostId: e.target.value })}>
            <option value="">Semua host</option>{hosts.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
          <select className="sel" aria-label="Semua status" data-filter="attStatus" value={filters.status} onChange={e => filter({ ...filters, status: e.target.value })}>
            <option value="">Semua status</option>{[...statuses, unfinished].map(s => <option key={s}>{s}</option>)}
          </select>
          <button className="btn ghost" onClick={reset}>Reset</button>
        </div>
        <Table key={JSON.stringify([range, filters, page])} columns={columns} rows={rows.slice((page - 1) * 10, page * 10)} reset={reset} />
        <Pager page={page} total={rows.length} onPage={go} />
      </section>
      <WeeklySchedule hosts={active} day={day} />
      <div className="note-box">Jam kerja mengikuti WIB. Shift malam dihitung pada tanggal mulai. Koreksi absensi menyimpan alasan dan riwayat perubahan.</div>
      </>}
    </Shell>
    {selection?.kind === "host" && <HostForm key={selection.host?.id ?? "new"} host={selection.host} hosts={hosts} busy={busy} save={save} close={close}
      edit={host => open({ kind: "host", host })} account={host => open({ kind: "account", host })} screens={() => open({ kind: "screens" })} />}
    {selection?.kind === "account" && <AccountDialog businessId={businessId} host={selection.host} close={manage} />}
    {selection?.kind === "screens" && <ScreensDialog businessId={businessId} close={manage} />}
    {selection?.kind === "entry" && <RecordForm businessId={businessId} hosts={selection.hosts} records={selection.records} record={selection.record}
      sessions={sessions?.filter(s => s.attendanceId === selection.record?.id) ?? []}
      unfinished={!!selection.record && stale.has(selection.record.id)} day={day} busy={busy} close={close} save={save} />}
  </>;
}
