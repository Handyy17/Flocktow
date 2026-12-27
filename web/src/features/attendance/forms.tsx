import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import type { Column } from "@/components/table";
import { Alert } from "@/components/ui/alert";
import { dateFmt, dateTime } from "@/lib/format";
import { attendanceHistory } from "./actions";
import { HostTable } from "./host-table";
import { dayNames, platforms, statuses, type Attendance, type Correction, type Host } from "./model";
import { weekday, wibInput, wibInstant } from "./time";

type Controls = { busy: boolean; close: () => void; save: (input: unknown) => void };

function Footer({ form, busy, close }: Pick<Controls, "busy" | "close"> & { form: string }) {
  const submit = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    // Browsers drop focus when the submitted control becomes disabled.
    // After a rejected save keep Escape and Tab inside this dialog.
    if (!busy && document.activeElement === document.body) submit.current?.focus({ preventScroll: true });
  }, [busy]);
  return <>
    <button className="btn" type="button" disabled={busy} onClick={close}>Batal</button>
    <button ref={submit} className="btn primary" form={form} type="submit" disabled={busy}><Icon name="check" size={15} /> {busy ? "Menyimpan…" : "Simpan"}</button>
  </>;
}

export function HostForm({ hosts, busy, close, save, host, edit }: Controls & {
  hosts: Host[]; host?: Host; edit: (host: Host) => void;
}) {
  const [request] = useState(() => crypto.randomUUID());
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    save({ request, ...(host ? { kind: "editHost", id: host.id, version: host.version } : { kind: "createHost" }),
      name: fields.get("name"), platform: fields.get("platform"), active: fields.get("active") === "Aktif",
      shiftStart: fields.get("shift"), shiftEnd: fields.get("end"), days: fields.getAll("days").map(Number) });
  }
  const columns: Column<Host>[] = [
    { label: "Nama", value: h => h.name },
    { label: "Shift", value: h => `${h.shiftStart} – ${h.shiftEnd}` },
    { label: "Status", value: h => h.active ? "Aktif" : "Nonaktif",
      render: h => <span className={`badge ${h.active ? "success" : "danger"}`}>{h.active ? "Aktif" : "Nonaktif"}</span> },
    { label: "Aksi", value: () => "", render: h =>
      <button className="action" disabled={busy} onClick={() => edit(h)}>Edit</button> },
  ];
  return <Dialog title="Kelola Host & Shift" close={close} footer={<Footer form="hostForm" busy={busy} close={close} />}>
    <form id="hostForm" onSubmit={submit} aria-busy={busy}>
      <div className="form-grid">
        <div className="form-group"><label htmlFor="f_name">Nama Host *</label>
          <input className="field" id="f_name" name="name" type="text" required maxLength={100} defaultValue={host?.name} disabled={busy} /></div>
        <div className="form-group"><label htmlFor="f_platform">Platform Utama *</label>
          <select className="sel" id="f_platform" name="platform" required defaultValue={host?.platform} disabled={busy}>
            {platforms.map(p => <option key={p}>{p}</option>)}
          </select></div>
        <div className="form-group"><label htmlFor="f_shift">Shift Mulai (WIB) *</label>
          <input className="field" id="f_shift" name="shift" type="time" required defaultValue={host?.shiftStart ?? "09:00"} disabled={busy} /></div>
        <div className="form-group"><label htmlFor="f_end">Shift Selesai (WIB) *</label>
          <input className="field" id="f_end" name="end" type="time" required defaultValue={host?.shiftEnd ?? "17:00"} disabled={busy} /></div>
        <div className="form-group"><label htmlFor="f_active">Status *</label>
          <select className="sel" id="f_active" name="active" required defaultValue={host?.active === false ? "Nonaktif" : "Aktif"} disabled={busy}>
            <option>Aktif</option><option>Nonaktif</option>
          </select></div>
      </div>
      <div role="group" aria-label="Hari kerja" style={{ marginTop: 15 }}>
        <p className="note">Hari kerja berulang setiap pekan. Shift yang berakhir lebih awal dari jam mulai berlanjut ke hari berikutnya.</p>
        <div className="flex wrap small" style={{ marginTop: 10 }}>
          {dayNames.map((day, i) => <label key={day} style={{ display: "inline-flex", gap: 4, alignItems: "center", minHeight: 28 }}>
            <input type="checkbox" name="days" value={i + 1} disabled={busy} defaultChecked={host?.days.includes(i + 1) ?? true}
              style={{ accentColor: "var(--accent)" }} />{day}
          </label>)}
        </div>
      </div>
    </form>
    <h3 className="sectiontitle">Daftar Host</h3>
    {hosts.length ? <HostTable hosts={hosts} columns={columns} /> : <p className="muted small">Belum ada host.</p>}
  </Dialog>;
}

function changeText(value: Correction["before"]) {
  return [value.status, value.check_in && dateTime(value.check_in), value.check_out && dateTime(value.check_out)].filter(Boolean).join(" · ");
}

function History({ businessId, record }: { businessId: string; record: Attendance }) {
  const [changes, setChanges] = useState<Correction[] | null>();
  useEffect(() => {
    if (record.version === 1) return;
    let current = true;
    attendanceHistory(businessId, record.id).then(rows => {
      if (current) setChanges(rows?.length === record.version - 1 ? rows : null);
    }).catch(() => { if (current) setChanges(null); });
    return () => { current = false; };
  }, [businessId, record.id, record.version]);
  if (record.version === 1) return <p className="muted small">Belum ada koreksi.</p>;
  if (changes === undefined) return <p className="muted small">Memuat riwayat…</p>;
  if (!changes) return <Alert variant="destructive">Riwayat tidak dapat dimuat atau sudah berubah. Tutup formulir dan muat ulang.</Alert>;
  return changes.map((item, i) => <div className="detail-row small wrap" key={i} style={{ overflowWrap: "anywhere" }}>
    <span>{dateTime(item.when)} WIB · {item.by}<br />{item.reason}</span>
    <b>{changeText(item.before)} → {changeText(item.after)}</b>
  </div>);
}

export function RecordForm({ businessId, hosts, record, day, busy, close, save }: Controls & {
  businessId: string; hosts: Host[]; record?: Attendance; day: string;
}) {
  const [request] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(record?.date ?? day);
  const [hostId, setHostId] = useState(record?.hostId ?? hosts.find(h => h.days.includes(weekday(day)))?.id ?? hosts[0].id);
  const [status, setStatus] = useState<string>(record?.status ?? "Selesai");
  const host = hosts.find(h => h.id === hostId)!;
  const present = status === "Sedang Bekerja" || status === "Selesai";
  const form = record ? "correctionForm" : "attendanceForm";
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const checkIn = wibInstant(String(fields.get("checkIn") ?? ""));
    const checkOut = wibInstant(String(fields.get("checkOut") ?? ""));
    save({ request, status, checkIn, checkOut, ...(record
      ? { kind: "correct", id: record.id, version: record.version, reason: fields.get("reason") }
      : { kind: "record", date, hostId, hostVersion: host.version }) });
  }
  return <Dialog title={record ? "Koreksi Absensi" : "Catat Absensi"} close={close} footer={<Footer form={form} busy={busy} close={close} />}>
    <form id={form} onSubmit={submit} aria-busy={busy}>
      {record ? <p className="note" style={{ marginBottom: 15, overflowWrap: "anywhere" }}>{`${host.name} · ${dateFmt(record.date)}. Setiap koreksi disimpan dalam riwayat.`}</p> :
        <p className="note" style={{ marginBottom: 15 }}>Shift {host.shiftStart}–{host.shiftEnd} WIB{host.shiftEnd < host.shiftStart ? " (selesai esok hari)" : ""}.
          {" "}Gunakan tanggal mulai shift. {date && !host.days.includes(weekday(date)) && "Host tidak terjadwal pada hari ini."}</p>}
      <div className="form-grid">
        {!record && <>
          <div className="form-group"><label htmlFor="f_host">Nama Host *</label>
            <select className="sel" id="f_host" disabled={busy} value={hostId} onChange={e => setHostId(e.target.value)}>
              {hosts.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select></div>
          <div className="form-group"><label htmlFor="f_date">Tanggal shift *</label>
            <input className="field" id="f_date" type="date" min="0001-01-01" max={day} required value={date} disabled={busy}
              onChange={e => setDate(e.target.value)} /></div>
        </>}
        <div className="form-group"><label htmlFor="f_checkIn">Check-in (WIB)</label>
          <input className="field" id="f_checkIn" name="checkIn" type="datetime-local" defaultValue={wibInput(record?.checkIn ?? null)}
            disabled={busy || !present} required={present} /></div>
        <div className="form-group"><label htmlFor="f_checkOut">Check-out (WIB)</label>
          <input className="field" id="f_checkOut" name="checkOut" type="datetime-local" defaultValue={wibInput(record?.checkOut ?? null)}
            disabled={busy || status !== "Selesai"} required={status === "Selesai"} /></div>
        <div className="form-group"><label htmlFor="f_status">Status *</label>
          <select className="sel" id="f_status" value={status} required disabled={busy} onChange={e => setStatus(e.target.value)}>
            {statuses.map(s => <option key={s}>{s}</option>)}
          </select></div>
        {record && <div className="form-group"><label htmlFor="f_reason">Alasan Koreksi *</label>
          <input className="field" id="f_reason" name="reason" type="text" required maxLength={500} disabled={busy} /></div>}
      </div>
      {record && (record.checkIn && !present || record.checkOut && status === "Sedang Bekerja") &&
        <p className="note" style={{ marginTop: 12 }}>Jam yang tidak berlaku akan dikosongkan. Nilai sebelumnya tetap tercatat di riwayat.</p>}
    </form>
    {record && <><h3 className="sectiontitle">Riwayat Koreksi</h3><History businessId={businessId} record={record} /></>}
  </Dialog>;
}
