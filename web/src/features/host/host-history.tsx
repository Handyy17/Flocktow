"use client";

import { useOptimistic, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Detail } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { Heading } from "@/components/panels";
import { Alert } from "@/components/ui/alert";
import { dayNames, statusBadge, unfinished } from "@/features/attendance/model";
import { hhmm, weekday } from "@/features/attendance/time";
import { useServerTime } from "@/features/attendance/use-server-time";
import { durationText } from "@/features/live/model";
import { dateFmt, number } from "@/lib/format";
import { hostHistory, historyPeriods, type HistoryPeriod } from "./model";
import { hours, Note, Sessions } from "./parts";
import type { HostHistory as View } from "./queries";

const none = "\u2014";

function PeriodForm({ period, range }: Pick<View, "period" | "range">) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [shown, setShown] = useOptimistic<HistoryPeriod>(period);
  // Choosing dates shows two fields first. It ends when another period is loaded.
  const loaded = [period, ...range].join("/");
  const [choosing, setChoosing] = useState("");
  const [problem, setProblem] = useState("");
  const custom = shown === "tanggal" || choosing === loaded;
  const load = (next: HistoryPeriod, query = "") => start(() => {
    setShown(next);
    router.replace(`/host/riwayat?periode=${next}${query}`, { scroll: false });
  });

  function change(next: HistoryPeriod) {
    setProblem("");
    setChoosing(next === "tanggal" ? loaded : "");
    if (next !== "tanggal") load(next);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget), from = String(fields.get("dari")), to = String(fields.get("sampai"));
    if (from > to) return setProblem("Tanggal awal tidak boleh sesudah tanggal akhir.");
    setProblem("");
    load("tanggal", `&dari=${from}&sampai=${to}`);
  }

  return <form className="host-period" onSubmit={submit} aria-busy={busy}>
    <div className="form-group"><label htmlFor="period">Periode</label>
      <select className="field" id="period" value={custom ? "tanggal" : shown} onChange={e => change(e.target.value as HistoryPeriod)}>
        {Object.entries(historyPeriods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></div>
    {custom && <>
      <div className="host-dates" key={loaded}>
        <div className="form-group"><label htmlFor="dari">Dari</label>
          <input className="field" type="date" id="dari" name="dari" required defaultValue={range[0]} /></div>
        <div className="form-group"><label htmlFor="sampai">Sampai</label>
          <input className="field" type="date" id="sampai" name="sampai" required defaultValue={range[1]} /></div>
      </div>
      {problem && <Alert variant="destructive">{problem}</Alert>}
      <button type="submit" className="btn" disabled={busy}>{busy ? "Memuat." : "Tampilkan"}</button>
    </>}
  </form>;
}

export function HostHistory({ period, range, latest, records, sessions, now: serverTime }: Omit<View, "kind">) {
  const now = useServerTime(serverTime);
  const { shifts, stale, totals } = hostHistory(records, sessions ?? [], latest, now);
  const figures: [string, string][] = [
    ["Hari kerja", `${number(totals.days)} hari`], ["Jam kerja", durationText(totals.work)],
    ["Sesi live", sessions ? `${number(totals.sessions)} sesi` : none], ["Durasi live", sessions ? durationText(totals.live) : none],
    ["Keterlambatan", `${number(totals.late)} kali`],
  ];
  return <>
    <section className="card panel">
      <Heading title="Ringkasan" subtitle={`${dateFmt(range[0])} - ${dateFmt(range[1])}`} />
      <PeriodForm period={period} range={range} />
      {!sessions && <Alert variant="destructive">Sesi live tidak dapat dimuat. Muat ulang halaman ini untuk mencoba lagi.</Alert>}
      <dl className="host-figures">{figures.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="num">{value}</dd></div>)}</dl>
      {stale.size > 0 && <Note tone="warning">{`${number(stale.size)} shift perlu dikoreksi Owner dan belum dihitung.`}</Note>}
    </section>
    <section className="card panel">
      <Heading title="Riwayat Shift" subtitle="Ketuk untuk melihat rinciannya" />
      {shifts.length ? shifts.map(({ record, lives, late, work, live }) => {
        const waiting = stale.has(record.id), status = waiting ? unfinished : record.status;
        return <details className="host-history" key={record.id}>
          <summary>
            <span><b>{`${dayNames[weekday(record.date) - 1]}, ${dateFmt(record.date)}`}</b>
              <span className="num">{`${hours(record)}${record.location ? ` \u00b7 ${record.location}` : ""}`}</span></span>
            <span className={`badge ${waiting ? "warn" : statusBadge[record.status]}`}>{status}</span>
            <Icon name="arrow-right" size={16} />
          </summary>
          <Detail label="Check-in">{hhmm(record.checkIn)}{late && <span className="host-late">Terlambat</span>}</Detail>
          <Detail label="Check-out">{waiting ? "Belum tercatat" : hhmm(record.checkOut)}</Detail>
          <Detail label="Durasi kerja">{waiting ? "Belum dihitung" : record.checkIn ? durationText(work) : none}</Detail>
          {sessions && <Detail label="Durasi live">{lives.length ? durationText(live) : none}</Detail>}
          {lives.length > 0 && <Sessions lives={lives} stale={stale} serverTime={serverTime} />}
        </details>;
      }) : <p className="muted">Belum ada catatan pada periode ini.</p>}
    </section>
    <p className="note-box">Shift malam dihitung pada tanggal mulai. Jika ada yang keliru, hubungi Owner.</p>
  </>;
}
