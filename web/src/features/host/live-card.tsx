"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useConfirmation } from "@/components/confirm-dialog";
import { Heading } from "@/components/panels";
import { Alert } from "@/components/ui/alert";
import { platforms, type Attendance, type Host } from "@/features/attendance/model";
import { hhmm } from "@/features/attendance/time";
import { Elapsed } from "@/features/live/elapsed";
import type { LiveSession } from "@/features/live/model";
import { notify } from "@/lib/notifications";
import { saveLive } from "./actions";
import { Sessions } from "./parts";
import type { Repeat } from "./use-repeat";

const none = new Set<string>();

// `work` is the shift the Host is working in now. Without it nothing can go live.
export function LiveCard({ work, sessions, platform, serverTime, repeat }: {
  work?: Attendance; sessions: LiveSession[] | null; platform: Host["platform"]; serverTime: number; repeat: Repeat;
}) {
  const router = useRouter();
  const confirm = useConfirmation();
  const panel = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const own = sessions?.filter(s => s.attendanceId === work?.id) ?? [];
  const live = own.find(s => !s.endedAt);
  const ended = own.filter(s => s.endedAt);

  async function send(command: { kind: "startLive" | "endLive"; [field: string]: string }) {
    setProblem("");
    const { error } = await repeat(JSON.stringify(command), request => saveLive({ ...command, request }));
    if (!error) notify.success(command.kind === "startLive" ? "Sesi live dimulai." : "Sesi live selesai dicatat.");
    return error;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !work) return;
    const fields = new FormData(event.currentTarget), note = String(fields.get("note"));
    if (live) return confirm({
      title: "Akhiri sesi live?",
      description: "Jam selesai dicatat dengan waktu server. Sesudah itu hanya Owner yang dapat mengubahnya.",
      actionLabel: "Akhiri Live",
      async run() {
        const error = await send({ kind: "endLive", id: live.id, note });
        if (error) throw Error(error);
      },
    });
    setBusy(true);
    const error = await send({ kind: "startLive", attendanceId: work.id, platform: String(fields.get("platform")), note });
    setBusy(false);
    if (error) setProblem(error);
    else panel.current?.focus({ preventScroll: true });
  }

  const noteField = <div className="form-group"><label htmlFor="liveNote">Catatan (opsional)</label>
    <textarea className="field" id="liveNote" name="note" maxLength={500} defaultValue={live?.note ?? ""}
      placeholder="Produk yang ditampilkan, target, kendala..." /></div>;
  return <section className="card panel" tabIndex={-1} ref={panel} aria-label="Sesi Live">
    <Heading title="Sesi Live" subtitle="Satu shift dapat memiliki lebih dari satu sesi" />
    {problem && <Alert variant="destructive">{problem}</Alert>}
    {!sessions ? <>
      <Alert variant="destructive">Sesi live tidak dapat dimuat. Periksa koneksi internet dan coba lagi.</Alert>
      <button type="button" className="btn" onClick={() => router.refresh()}>Coba lagi</button>
    </> : !work ? <p className="muted">Sesi live dapat dimulai setelah check-in.</p>
      // The key gives every session its own note, also right after the last one.
      : <form key={live?.id ?? "start"} onSubmit={submit} aria-busy={busy}>
        {live ? <div className="host-timer live">
          <div><strong>{`Live di ${live.platform}`}</strong><span>{`Sejak ${hhmm(live.startedAt)}`}</span></div>
          <Elapsed since={live.startedAt} serverTime={serverTime} />
        </div> : <div className="form-group"><label htmlFor="livePlatform">Platform</label>
          <select className="field" id="livePlatform" name="platform" defaultValue={platform}>
            {platforms.map(p => <option key={p}>{p}</option>)}
          </select></div>}
        {noteField}
        <button type="submit" className={`btn ${live ? "danger" : "primary"}`} aria-disabled={busy}>
          {busy ? "Menyimpan." : live ? "Akhiri Live" : "Mulai Live"}</button>
      </form>}
    {ended.length > 0 && <><h3>Sudah selesai di shift ini</h3><Sessions lives={ended} stale={none} serverTime={serverTime} /></>}
  </section>;
}
