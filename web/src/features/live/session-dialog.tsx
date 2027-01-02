import { useEffect, useState, type FormEvent } from "react";
import { Detail, Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { Alert } from "@/components/ui/alert";
import { Footer, shiftText } from "@/features/attendance/forms";
import { platforms, unfinished, type Attendance } from "@/features/attendance/model";
import { hhmm, wibInput, wibInstant } from "@/features/attendance/time";
import { dateFmt, dateTime } from "@/lib/format";
import { liveHistory } from "./actions";
import { Elapsed } from "./elapsed";
import { durationText, liveMs, stateOf, type LiveChange, type LiveSession } from "./model";

type Props = { session: LiveSession; record: Attendance; name: string; stale: Set<string>; close: () => void };
const hours = (from: string, to: string | null) => `${dateTime(from)} – ${to ? hhmm(to) : "belum selesai"}`;

function History({ businessId, session }: { businessId: string; session: LiveSession }) {
  const { id, version } = session;
  const [loaded, setLoaded] = useState<{ version: number; changes: LiveChange[] | null }>();
  useEffect(() => {
    if (version === 1) return;
    let current = true;
    liveHistory(businessId, id, version).catch(() => null).then(changes => { if (current) setLoaded({ version, changes }); });
    return () => { current = false; };
  }, [businessId, id, version]);
  if (version > 1 && loaded?.version !== version) return <p className="muted small">Memuat riwayat…</p>;
  if (version > 1 && !loaded?.changes) return <Alert variant="destructive">Riwayat tidak dapat dimuat atau sudah berubah. Tutup detail dan muat ulang.</Alert>;
  const changes = version > 1 ? loaded!.changes! : [];
  // The Host ending a session is also a new version, but not a correction.
  if (!changes.length) return <p className="muted small">Belum ada koreksi.</p>;
  const text = (s: LiveChange["before"]) => `${s.platform} · ${hours(s.started_at, s.ended_at)}${s.note ? ` · ${s.note}` : ""}`;
  return changes.map(item => <div className="detail-row small wrap" key={item.when} style={{ overflowWrap: "anywhere" }}>
    <span>{dateTime(item.when)} WIB · {item.by}<br />{item.reason}</span>
    <b>{text(item.before)} → {text(item.after)}</b>
  </div>);
}

export function SessionDetail({ businessId, session, record, name, stale, serverTime, edit, close }: Props & {
  businessId: string; serverTime: number; edit: () => void;
}) {
  const state = stateOf(session, stale);
  return <Dialog drawer title="Detail Sesi Live" close={close}>
    <div className="session-detail">
      <Detail label="Host">{name}</Detail>
      <Detail label="Tanggal shift">{dateFmt(record.date)}</Detail>
      <Detail label="Shift">{shiftText(record)}</Detail>
      <Detail label="Jam kerja">{`${hhmm(record.checkIn)} – ${record.checkOut ? hhmm(record.checkOut) : "belum check-out"}`}</Detail>
      <Detail label="Platform">{session.platform}</Detail>
      <Detail label="Mulai">{dateTime(session.startedAt)}</Detail>
      <Detail label="Selesai">{session.endedAt ? dateTime(session.endedAt) : "—"}</Detail>
      <Detail label="Durasi">{state === "Sedang Live" ? <Elapsed since={session.startedAt} serverTime={serverTime} />
        : state === unfinished ? "Belum dihitung" : durationText(liveMs(session, stale, serverTime))}</Detail>
      <Detail label="Status">{state}</Detail>
      <h3 className="sectiontitle">Catatan</h3>
      <p className={`small${session.note ? "" : " muted"}`}>{session.note ?? "Tidak ada catatan."}</p>
      <h3 className="sectiontitle">Riwayat Koreksi</h3>
      <History businessId={businessId} session={session} />
    </div>
    <div className="flex" style={{ margin: "23px 0" }}>
      <button className="btn primary" type="button" onClick={edit}><Icon name="edit" size={15} /> Koreksi Sesi</button>
      <button className="btn" type="button" onClick={close}>Tutup</button>
    </div>
  </Dialog>;
}

export function SessionForm({ session, record, name, stale, busy, save, close }: Props & { busy: boolean; save: (input: unknown) => void }) {
  const [request] = useState(() => crypto.randomUUID());
  const running = stateOf(session, stale) === "Sedang Live";
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? "");
    save({ request, id: session.id, version: session.version, platform: text("platform"), note: text("note"),
      startedAt: wibInstant(text("startedAt")), endedAt: wibInstant(text("endedAt")), reason: text("reason") });
  }
  return <Dialog title="Koreksi Sesi Live" close={close} footer={<Footer form="sessionForm" busy={busy} close={close} />}>
    <form id="sessionForm" onSubmit={submit} aria-busy={busy}>
      <p className="note" style={{ marginBottom: 15, overflowWrap: "anywhere" }}>
        {`${name} · ${dateFmt(record.date)} · ${shiftText(record)}. Sesi harus berada di dalam jam kerja ${hhmm(record.checkIn)}–${record.checkOut ? hhmm(record.checkOut) : "check-out"}.`}
        {running && " Kosongkan jam selesai bila Host masih live."}
        {stateOf(session, stale) === unfinished && " Lengkapi jam selesai yang sebenarnya, lalu koreksi check-out di Dashboard Admin."}</p>
      <div className="form-grid">
        <div className="form-group"><label htmlFor="f_startedAt">Mulai (WIB) *</label>
          <input className="field" id="f_startedAt" name="startedAt" type="datetime-local" required disabled={busy} defaultValue={wibInput(session.startedAt)} /></div>
        <div className="form-group"><label htmlFor="f_endedAt">Selesai (WIB){!running && " *"}</label>
          <input className="field" id="f_endedAt" name="endedAt" type="datetime-local" required={!running} disabled={busy} defaultValue={wibInput(session.endedAt)} /></div>
        <div className="form-group"><label htmlFor="f_livePlatform">Platform *</label>
          <select className="sel" id="f_livePlatform" name="platform" required disabled={busy} defaultValue={session.platform}>
            {platforms.map(p => <option key={p}>{p}</option>)}
          </select></div>
        <div className="form-group"><label htmlFor="f_liveReason">Alasan Koreksi *</label>
          <input className="field" id="f_liveReason" name="reason" type="text" required maxLength={500} disabled={busy} /></div>
        <div className="form-group full"><label htmlFor="f_liveNote">Catatan</label>
          <textarea className="field" id="f_liveNote" name="note" maxLength={500} disabled={busy} defaultValue={session.note ?? ""} /></div>
      </div>
    </form>
  </Dialog>;
}
