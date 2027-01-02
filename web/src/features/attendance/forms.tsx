import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import type { Column } from "@/components/table";
import { Alert } from "@/components/ui/alert";
import { dateFmt, dateTime } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { attendanceHistory } from "./actions";
import { HostTable } from "./host-table";
import { dayNames, locations, platforms, shiftChoices, shiftLimit, statuses, type Attendance, type Correction, type Host, type Shift } from "./model";
import type { LiveSession } from "@/features/live/model";
import { hhmm, wibInput, wibInstant } from "./time";

type Controls = { busy: boolean; close: () => void; save: (input: unknown) => void };

export function Footer({ form, busy, close }: Pick<Controls, "busy" | "close"> & { form: string }) {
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

type Draft = Shift & { key: string; added?: boolean };
const firstShift: Shift = { shiftStart: "09:00", shiftEnd: "17:00", days: [1, 2, 3, 4, 5, 6, 7], location: "Studio" };

function ShiftFields({ shift, number, busy, update, remove }: {
  shift: Draft; number: number; busy: boolean; update: (change: Partial<Shift>) => void; remove?: () => void;
}) {
  const id = (name: string) => `${name}-${shift.key}`;
  return <div className="shift-item" role="group" aria-labelledby={id("title")}>
    <div className="section-header">
      <b className="small" id={id("title")}>Shift {number}</b>
      {remove && <button type="button" className="iconbtn" title="Hapus shift" aria-label={`Hapus Shift ${number}`} disabled={busy} onClick={remove}>
        <Icon name="x" size={15} />
      </button>}
    </div>
    <div className="form-grid">
      <div className="form-group"><label htmlFor={id("start")}>Shift Mulai (WIB) *</label>
        <input className="field" id={id("start")} type="time" required autoFocus={shift.added} value={shift.shiftStart} disabled={busy}
          onChange={e => update({ shiftStart: e.target.value })} /></div>
      <div className="form-group"><label htmlFor={id("end")}>Shift Selesai (WIB) *</label>
        <input className="field" id={id("end")} type="time" required value={shift.shiftEnd} disabled={busy}
          onChange={e => update({ shiftEnd: e.target.value })} /></div>
      <div className="form-group"><label htmlFor={id("location")}>Lokasi *</label>
        <select className="sel" id={id("location")} value={shift.location} disabled={busy}
          onChange={e => update({ location: e.target.value as Shift["location"] })}>
          {locations.map(l => <option key={l}>{l}</option>)}
        </select></div>
    </div>
    <div role="group" aria-label="Hari kerja" className="flex wrap small" style={{ marginTop: 10 }}>
      {dayNames.map((day, i) => <label key={day} style={{ display: "inline-flex", gap: 6, alignItems: "center", minHeight: 28 }}>
        <input type="checkbox" disabled={busy} checked={shift.days.includes(i + 1)} style={{ accentColor: "var(--accent)", margin: 0 }}
          onChange={e => update({ days: e.target.checked ? [...shift.days, i + 1].sort() : shift.days.filter(d => d !== i + 1) })} />{day}
      </label>)}
    </div>
  </div>;
}

export function HostForm({ hosts, busy, close, save, host, edit, account, screens }: Controls & {
  hosts: Host[]; host?: Host; edit: (host: Host) => void; account: (host: Host) => void; screens: () => void;
}) {
  const [request] = useState(() => crypto.randomUUID());
  const [shifts, setShifts] = useState<Draft[]>(() => (host?.shifts ?? [firstShift]).map(s => ({ ...s, key: crypto.randomUUID() })));
  const addButton = useRef<HTMLButtonElement>(null);
  // A further shift usually keeps the same days, but never the same hours.
  const add = () => setShifts([...shifts, { ...shifts[shifts.length - 1], shiftStart: "", shiftEnd: "", key: crypto.randomUUID(), added: true }]);
  function remove(key: string) {
    flushSync(() => setShifts(shifts.filter(s => s.key !== key)));
    // The focused button is gone. Keep Escape and Tab inside this dialog.
    addButton.current?.focus({ preventScroll: true });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    save({ request, ...(host ? { kind: "editHost", id: host.id, version: host.version } : { kind: "createHost" }),
      name: fields.get("name"), platform: fields.get("platform"), active: fields.get("active") === "Aktif",
      shifts: shifts.map(({ shiftStart, shiftEnd, days, location }) => ({ shiftStart, shiftEnd, days, location })) });
  }
  const hours = (s: Shift) => `${s.shiftStart} – ${s.shiftEnd}${s.location === "Rumah" ? " · Rumah" : ""}`;
  const columns: Column<Host>[] = [
    { label: "Nama", value: h => h.name },
    { label: "Shift", value: h => h.shifts.map(hours).join(", "), render: h => h.shifts.map((s, i) => <div key={i}>{hours(s)}</div>) },
    { label: "Status", value: h => h.active ? "Aktif" : "Nonaktif",
      render: h => <span className={`badge ${h.active ? "success" : "danger"}`}>{h.active ? "Aktif" : "Nonaktif"}</span> },
    { label: "Aksi", value: () => "", render: h => <>
      <button className="action" disabled={busy} onClick={() => edit(h)}>Edit</button>{" "}
      <button className="action" disabled={busy} onClick={() => account(h)}>Akun</button>
    </> },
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
        <div className="form-group"><label htmlFor="f_active">Status *</label>
          <select className="sel" id="f_active" name="active" required defaultValue={host?.active === false ? "Nonaktif" : "Aktif"} disabled={busy}>
            <option>Aktif</option><option>Nonaktif</option>
          </select></div>
      </div>
      <div className="section-header" style={{ marginTop: 22 }}>
        <h3>Jadwal Shift</h3>
        <button ref={addButton} className="btn" type="button" disabled={busy || shifts.length >= shiftLimit} onClick={add}>
          <Icon name="plus" size={14} /> Tambah Shift
        </button>
      </div>
      <p className="note">Hari kerja berulang setiap pekan. Shift yang berakhir lebih awal dari jam mulai berlanjut ke hari berikutnya.</p>
      {shifts.map((shift, i) => <ShiftFields key={shift.key} shift={shift} number={i + 1} busy={busy}
        update={change => setShifts(shifts.map(s => s === shift ? { ...s, ...change } : s))}
        remove={shifts.length > 1 ? () => remove(shift.key) : undefined} />)}
    </form>
    <h3 className="sectiontitle">Daftar Host</h3>
    {hosts.length ? <HostTable hosts={hosts} columns={columns} /> : <p className="muted small">Belum ada host.</p>}
    <h3 className="sectiontitle">Layar QR Studio</h3>
    <p className="note">Perangkat di studio yang menampilkan QR untuk check-in dan check-out Host.</p>
    <button className="btn" type="button" disabled={busy} onClick={screens}>Kelola Layar QR</button>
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
    attendanceHistory(businessId, record.id, record.version).then(rows => {
      if (current) setChanges(rows);
    }).catch(() => { if (current) setChanges(null); });
    return () => { current = false; };
  }, [businessId, record.id, record.version]);
  if (record.version > 1 && changes === undefined) return <p className="muted small">Memuat riwayat…</p>;
  if (changes === null) return <Alert variant="destructive">Riwayat tidak dapat dimuat atau sudah berubah. Tutup formulir dan muat ulang.</Alert>;
  // A Host's own check-out is also a new version, but not a correction.
  if (!changes?.length) return <p className="muted small">Belum ada koreksi.</p>;
  return changes.map((item, i) => <div className="detail-row small wrap" key={i} style={{ overflowWrap: "anywhere" }}>
    <span>{dateTime(item.when)} WIB · {item.by}<br />{item.reason}</span>
    <b>{changeText(item.before)} → {changeText(item.after)}</b>
  </div>);
}

export const shiftText = (s: Pick<Attendance, "shiftStart" | "shiftEnd" | "location">) =>
  `${s.shiftStart}–${s.shiftEnd}${s.shiftEnd < s.shiftStart ? " (selesai esok hari)" : ""}${s.location ? ` · ${s.location}` : ""}`;

// Corrected hours must cover every live session of the record.
function liveNote(sessions: LiveSession[]) {
  if (!sessions.length) return "";
  if (sessions.some(s => !s.endedAt)) return " Ada sesi live yang belum diakhiri. Lengkapi dahulu di Pantauan Live.";
  const starts = sessions.map(s => s.startedAt).sort((a, b) => Date.parse(a) - Date.parse(b));
  const ends = sessions.map(s => s.endedAt!).sort((a, b) => Date.parse(a) - Date.parse(b));
  return ` Jam kerja harus mencakup sesi live pukul ${hhmm(starts[0])}–${hhmm(ends[ends.length - 1])}.`;
}

export function RecordForm({ businessId, hosts, records, record, sessions, unfinished, day, busy, close, save }: Controls & {
  businessId: string; hosts: Host[]; records: Attendance[]; record?: Attendance; sessions: LiveSession[]; unfinished: boolean; day: string;
}) {
  const [request] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(record?.date ?? day);
  const [hostId, setHostId] = useState(() => {
    if (record) return record.hostId;
    const entries = records.filter(a => a.date === day);
    return (hosts.find(h => shiftChoices(h, entries, day).some(s => !s.recorded)) ?? hosts[0]).id;
  });
  const [start, setStart] = useState("");
  // An unfinished record is usually completed with the real check-out time.
  const [status, setStatus] = useState<string>(unfinished ? "Selesai" : record?.status ?? "Selesai");
  const host = hosts.find(h => h.id === hostId)!;
  const choices = record ? [] : shiftChoices(host, records, date);
  const open = choices.filter(s => !s.recorded);
  const shift = open.find(s => s.shiftStart === start) ?? open[0];
  const problem = record || !date || shift ? "" : choices.length
    ? "Semua shift pada tanggal ini sudah dicatat. Gunakan Koreksi untuk mengubahnya." : "Host tidak terjadwal pada tanggal ini.";
  const present = status === "Sedang Bekerja" || status === "Selesai";
  const form = record ? "correctionForm" : "attendanceForm";
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (problem) return notify.error(problem);
    const fields = new FormData(event.currentTarget);
    const checkIn = wibInstant(String(fields.get("checkIn") ?? ""));
    const checkOut = wibInstant(String(fields.get("checkOut") ?? ""));
    save({ request, status, checkIn, checkOut, ...(record
      ? { kind: "correct", id: record.id, version: record.version, reason: fields.get("reason") }
      : { kind: "record", date, hostId, hostVersion: host.version, shiftStart: shift?.shiftStart }) });
  }
  return <Dialog title={record ? "Koreksi Absensi" : "Catat Absensi"} close={close} footer={<Footer form={form} busy={busy} close={close} />}>
    <form id={form} onSubmit={submit} aria-busy={busy}>
      {record ? <p className="note" style={{ marginBottom: 15, overflowWrap: "anywhere" }}>
        {`${host.name} · ${dateFmt(record.date)} · ${shiftText(record)}. Setiap koreksi disimpan dalam riwayat.`}
        {unfinished && " Check-out belum tercatat, jadi jam ini belum dihitung. Isi jam selesai yang sebenarnya."}
        {liveNote(sessions)}</p> :
        <p className="note" style={{ marginBottom: 15 }}>Gunakan tanggal mulai shift. <span role="status">{problem}</span></p>}
      <div className="form-grid">
        {!record && <>
          <div className="form-group"><label htmlFor="f_host">Nama Host *</label>
            <select className="sel" id="f_host" disabled={busy} value={hostId} onChange={e => setHostId(e.target.value)}>
              {hosts.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select></div>
          <div className="form-group"><label htmlFor="f_date">Tanggal shift *</label>
            <input className="field" id="f_date" type="date" min="0001-01-01" max={day} required value={date} disabled={busy}
              onChange={e => setDate(e.target.value)} /></div>
          <div className="form-group full"><label htmlFor="f_shift">Shift (WIB) *</label>
            <select className="sel" id="f_shift" required disabled={busy || !shift} value={shift?.shiftStart ?? ""} onChange={e => setStart(e.target.value)}>
              {!shift && <option value="">{choices.length ? "Semua shift sudah dicatat" : "Tidak ada shift"}</option>}
              {choices.map(s => <option key={s.shiftStart} value={s.shiftStart} disabled={s.recorded}>
                {`${shiftText(s)}${s.recorded ? " · sudah dicatat" : ""}`}
              </option>)}
            </select></div>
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
