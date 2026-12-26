"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { Heading, Kpi } from "@/components/panels";
import { Shell } from "@/components/shell";
import { Pager, Table, type Column } from "@/components/table";
import { useWorkspace } from "@/components/workspace";
import { BusinessAlert } from "@/features/auth/business-alert";
import { getRange } from "@/features/dashboard/model";
import { downloadCsv } from "@/lib/csv";
import { dateFmt, number, today } from "@/lib/format";
import { saveAttendance } from "./actions";
import { HostForm, RecordForm } from "./forms";
import { HostTable } from "./host-table";
import { attendanceCommand, attendanceCsv, filterRecords, statuses, summary, type Attendance, type AttendanceData, type Host } from "./model";
import { fitsShift, hhmm, isLate, weekday, weekOf, workHours } from "./time";

export function AttendanceNotice({ message }: { message: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <Shell attendance={{ disabled: true, late: 0 }}><section className="card panel">
    <Heading title="Absensi Host Supabase" subtitle="Data host dan kehadiran bisnis aktif" />
    <BusinessAlert message={message} next="absensi" />
    <button className="btn primary" style={{ marginTop: 15 }} disabled={busy} onClick={() => start(() => router.refresh())}>Coba Refresh Supabase</button>
  </section></Shell>;
}

type Selection = { kind: "host"; host?: Host } | { kind: "entry"; hosts: Host[]; record?: Attendance };
const initial = { hostId: "", status: "" };
const badge = { "Belum Hadir": "warn", "Sedang Bekerja": "success", Selesai: "success", Izin: "neutral", "Tidak Hadir": "danger" };

function WeeklySchedule({ hosts, day }: { hosts: Host[]; day: string }) {
  const week = weekOf(day);
  const columns: Column<Host>[] = [
    { label: "Host", value: h => h.name, render: h => <b>{h.name}</b> },
    ...week.map((d, i): Column<Host> => {
      const shift = (h: Host) => h.days.includes(i + 1) ? `${h.shiftStart}–${h.shiftEnd}` : "—";
      return { label: `${d.slice(8)}/${d.slice(5, 7)}`, value: shift,
        render: h => <span className="badge neutral">{shift(h)}</span> };
    }),
  ];
  return <section className="card panel" style={{ marginBottom: 16 }}>
    <Heading title="Jadwal Host Mingguan" subtitle={`Jadwal berulang untuk pekan ${dateFmt(week[0])} – ${dateFmt(week[6])}`} />
    {hosts.length ? <HostTable columns={columns} hosts={hosts} /> :
      <p className="muted small">Tambahkan host aktif melalui Kelola Host untuk mengatur jadwal.</p>}
  </section>;
}

export function AttendancePage({ businessId, hosts, records, serverTime }: AttendanceData) {
  const { stats, period, toast } = useWorkspace();
  const router = useRouter();
  const [now, setNow] = useState(serverTime);
  const day = today(new Date(now));
  const [filters, setFilters] = useState(initial);
  const [position, setPosition] = useState({ range: "", index: 1 });
  const [selection, setSelection] = useState<Selection>();
  const locked = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useMemo(() => hosts.filter(h => h.active), [hosts]);
  const names = useMemo(() => new Map(hosts.map(h => [h.id, h.name])), [hosts]);
  const range = useMemo(() => getRange({ attendance: records }, period, day, stats.range), [records, period, day, stats.range]);
  const rows = useMemo(() => filterRecords(records, range, filters.hostId, filters.status), [records, range, filters]);
  const metrics = summary(hosts, records, rows, day, now);
  const key = range.join("/");
  const page = position.range === key ? Math.min(position.index, Math.max(1, Math.ceil(rows.length / 10))) : 1;
  const go = (index: number) => setPosition({ range: key, index });
  const filter = (next: typeof filters) => { go(1); setFilters(next); };
  const reset = () => filter(initial);

  useEffect(() => {
    // Use elapsed time since the last server render. A device's wall clock
    // must not move a business date or alter an open shift's duration.
    const start = performance.now();
    const tick = () => setNow(serverTime + performance.now() - start);
    const first = requestAnimationFrame(tick);
    const timer = window.setInterval(tick, 30_000);
    return () => {
      cancelAnimationFrame(first);
      window.clearInterval(timer);
    };
  }, [serverTime]);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible" && !locked.current) router.refresh(); };
    // The action refreshes this tab. Reuse the listener to notify only other tabs.
    const listener = new BroadcastChannel("flocktow-attendance");
    channel.current = listener;
    listener.onmessage = refresh;
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      listener.close();
      channel.current = null;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  const open = (value?: Selection) => { if (!locked.current) setSelection(value); };
  const close = () => open();
  const manage = () => open({ kind: "host" });
  async function save(input: unknown) {
    if (locked.current) return;
    const parsed = attendanceCommand.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return toast(["custom", "too_small"].includes(issue.code) ? issue.message : "Periksa data host, jadwal dan waktu absensi.", true);
    }
    const cmd = parsed.data;
    if ("checkIn" in cmd) {
      if (selection?.kind !== "entry") return;
      const shift = cmd.kind === "record" ? selection.hosts.find(h => h.id === cmd.hostId) : selection.record;
      const date = cmd.kind === "record" ? cmd.date : selection.record?.date;
      if (!shift || !date) return toast("Data absensi berubah. Muat ulang sebelum menyimpan.", true);
      if ("days" in shift && !shift.days.includes(weekday(date))) return toast("Host tidak terjadwal pada tanggal ini.", true);
      if (!fitsShift(date, shift, cmd)) return toast("Jam kehadiran tidak sesuai tanggal shift.", true);
    }
    locked.current = true;
    setBusy(true);
    try {
      const result = await saveAttendance(businessId, cmd);
      if (result.error) return toast(result.error, true);
      setSelection(undefined);
      toast(cmd.kind === "correct" ? "Koreksi dan riwayat berhasil disimpan." :
        cmd.kind === "record" ? "Absensi berhasil dicatat." : "Data host dan shift berhasil disimpan.");
      channel.current?.postMessage("changed");
    } catch { toast("Penyimpanan belum dapat dikonfirmasi. Periksa daftar atau coba lagi dengan formulir yang sama.", true); }
    finally { locked.current = false; setBusy(false); }
  }
  const columns: Column<Attendance>[] = [
    { label: "Nama Host", value: a => names.get(a.hostId)! },
    { label: "Tanggal", value: a => a.date, render: a => dateFmt(a.date) },
    { label: "Shift", value: a => `${a.shiftStart}–${a.shiftEnd}` },
    { label: "Check-in", value: a => hhmm(a.checkIn) },
    { label: "Check-out", value: a => hhmm(a.checkOut) },
    { label: "Durasi", right: true, value: a => workHours(a, now), render: a => `${workHours(a, now).toFixed(2)} jam` },
    { label: "Keterlambatan", value: a => a.checkIn ? Number(isLate(a)) : -1, render: a => !a.checkIn ? "—" : isLate(a)
      ? <span className="badge warn">Terlambat</span> : <span className="badge success">Tepat waktu</span> },
    { label: "Status", value: a => a.status, render: a => <span className={`badge ${badge[a.status]}`}>{a.status}</span> },
    { label: "Aksi", value: () => "", render: a =>
      <button className="action" disabled={busy} onClick={() => open({ kind: "entry", hosts, record: a })}><Icon name="edit" size={13} /> Koreksi</button> },
  ];
  return <>
    <Shell attendance={{ add: manage, disabled: busy, late: metrics.late }}>
      <div className="between wrap" style={{ marginBottom: 17 }}>
        <div className="tabbar"><button type="button" className="active" aria-current="page" onClick={reset}>Dashboard Admin</button></div>
        <button className="btn primary" disabled={busy || !active.length} onClick={() => open({ kind: "entry", hosts: active })}>
          <Icon name="plus" size={15} /> Catat Absensi
        </button>
      </div>
      <div className="grid kpis">
        <Kpi title="Host Terjadwal" value={number(metrics.scheduled)} foot="Shift terjadwal hari ini" icon="users" color="lime" />
        <Kpi title="Sedang Bekerja" value={number(metrics.working)} foot="Sudah check-in, belum check-out" icon="clock" color="green" />
        <Kpi title="Host Terlambat" value={number(metrics.late)} foot="Toleransi keterlambatan 5 menit" icon="activity" color="amber" />
        <Kpi title="Total Jam Kerja" value={`${metrics.hours.toFixed(1)} jam`} foot="Akumulasi catatan hasil filter" icon="calendar-check" color="purple" />
      </div>
      <section className="card panel" style={{ marginBottom: 16 }}>
        <Heading title="Riwayat Absensi" subtitle="Kehadiran dipisahkan dari sesi live"><div className="flex wrap">
          <button className="btn" onClick={() => {
            downloadCsv("flocktow_rekap_absensi.csv", attendanceCsv(rows, names, now));
            toast("CSV berhasil disiapkan untuk diunduh.");
          }}><Icon name="download" size={15} /> Ekspor Rekap</button>
          <button className="btn primary" disabled={busy} onClick={manage}><Icon name="plus" size={15} /> Kelola Host</button>
        </div></Heading>
        <div className="toolbar">
          <select className="sel" aria-label="Semua host" data-filter="attHost" value={filters.hostId} onChange={e => filter({ ...filters, hostId: e.target.value })}>
            <option value="">Semua host</option>{hosts.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
          <select className="sel" aria-label="Semua status" data-filter="attStatus" value={filters.status} onChange={e => filter({ ...filters, status: e.target.value })}>
            <option value="">Semua status</option>{statuses.map(s => <option key={s}>{s}</option>)}
          </select>
          <button className="btn ghost" onClick={reset}>Reset</button>
        </div>
        <Table key={JSON.stringify([range, filters, page])} columns={columns} rows={rows.slice((page - 1) * 10, page * 10)} reset={reset} />
        <Pager page={page} total={rows.length} onPage={go} />
      </section>
      <WeeklySchedule hosts={active} day={day} />
      <div className="note-box">Jam kerja mengikuti WIB. Shift malam dihitung pada tanggal mulai. Koreksi absensi menyimpan alasan dan riwayat perubahan.</div>
    </Shell>
    {selection?.kind === "host" && <HostForm key={selection.host?.id ?? "new"} host={selection.host} hosts={hosts} busy={busy} save={save} close={close}
      edit={host => open({ kind: "host", host })} />}
    {selection?.kind === "entry" && <RecordForm businessId={businessId} hosts={selection.hosts} record={selection.record} day={day} busy={busy} close={close} save={save} />}
  </>;
}
