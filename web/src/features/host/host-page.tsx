"use client";

import { useState } from "react";
import { useConfirmation } from "@/components/confirm-dialog";
import { Heading } from "@/components/panels";
import { Alert } from "@/components/ui/alert";
import { dayNames } from "@/features/attendance/model";
import { earlyCheckIn, hhmm, shiftStartAt, weekday } from "@/features/attendance/time";
import { useServerTime } from "@/features/attendance/use-server-time";
import { Elapsed } from "@/features/live/elapsed";
import { dateFmt } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { punch } from "./actions";
import { LiveCard } from "./live-card";
import { punchCards, type Card } from "./model";
import { hours, Note } from "./parts";
import type { HostHome } from "./queries";
import { useRepeat } from "./use-repeat";

const checking = (card: Card) => card.state === "checkIn" || card.state === "open";

function cardText(card: Card) {
  const { record, state } = card;
  if (state === "open") return `Sedang bekerja sejak ${hhmm(record!.checkIn)}`;
  if (state === "done") return `Selesai \u00b7 ${hhmm(record!.checkIn)} - ${hhmm(record!.checkOut)}`;
  if (state === "absent") return `Dicatat Owner: ${record!.status}`;
  if (state === "early") return `Check-in dibuka pukul ${hhmm(new Date(shiftStartAt(card.date, card) - earlyCheckIn).toISOString())}`;
  if (state === "checkIn") return "Check-in sudah dibuka";
  if (state === "waiting") return "Check-out shift sebelumnya terlebih dahulu.";
  if (state === "missed") return "Shift selesai tanpa check-in. Jika Anda hadir, hubungi Owner.";
  if (state === "unfinished") return "Check-out belum tercatat. Minta Owner mengoreksinya.";
  return "Jam ini sudah dicatat. Jika keliru, hubungi Owner.";
}

export function HostPage({ host, records, sessions, now: serverTime, code: scanned }: Omit<HostHome, "kind"> & { code?: string }) {
  const now = useServerTime(serverTime);
  const confirm = useConfirmation();
  const repeat = useRepeat();
  const [code, setCode] = useState(scanned);
  const [pending, setPending] = useState<string>();
  const [problem, setProblem] = useState("");
  const { cards, forgotten, today: day } = punchCards(host, records, now);
  const work = cards.find(card => card.state === "open")?.record;
  // The database refuses a check-out while this session runs.
  const live = !!work && !!sessions?.some(s => s.attendanceId === work.id && !s.endedAt);
  const needsCode = (card: Card) => card.location === "Studio" && !code;

  async function send(card: Card) {
    const kind = card.state === "open" ? "checkOut" : "checkIn";
    setProblem("");
    const studio = card.location === "Studio" ? code ?? null : null;
    const result = await repeat(`${kind}/${card.date}/${card.shiftStart}`, request => punch(kind === "checkOut"
      ? { kind, request, id: card.record!.id, code: studio }
      : { kind, request, date: card.date, shiftStart: card.shiftStart, code: studio }));
    // Each scan is used once. An expired code must be scanned again.
    if (!result.error || result.code === "QA001") {
      setCode(undefined);
      window.history.replaceState(null, "", "/host");
    }
    if (!result.error) notify.success(kind === "checkIn" ? "Check-in tercatat." : "Check-out tercatat.");
    return result.error;
  }

  async function checkIn(card: Card, element: HTMLElement | null) {
    if (pending) return;
    setPending(`${card.date}/${card.shiftStart}`);
    const error = await send(card);
    setPending(undefined);
    if (error) setProblem(error);
    else element?.focus({ preventScroll: true });
  }
  const checkOut = (card: Card) => confirm({
    title: "Check-out sekarang?",
    description: "Jam selesai dicatat dengan waktu server. Sesudah itu hanya Owner yang dapat mengubahnya.",
    actionLabel: "Check-out",
    async run() {
      const error = await send(card);
      if (error) throw Error(error);
    },
  });

  return <>
    <section className="card panel">
      <Heading title="Shift Hari Ini" subtitle={`${dayNames[weekday(day) - 1]}, ${dateFmt(day)}`} />
      {problem && <Alert variant="destructive">{problem}</Alert>}
      {code && cards.some(c => checking(c) && c.location === "Studio") && !live &&
        <Note tone="warning" role="status">QR studio terbaca. Tekan tombol sekarang, sebelum kode kedaluwarsa.</Note>}
      {forgotten.map(a => <p className="note-box" key={a.id}>
        {`Check-out ${dateFmt(a.date)} (${hours(a)}) belum tercatat. Minta Owner mengoreksinya.`}</p>)}
      {cards.length ? cards.map(card => {
        const key = `${card.date}/${card.shiftStart}`;
        const action = card.state === "open" ? "Check-out" : "Check-in";
        const hint = card.date < day ? "Dimulai kemarin" : card.date > day ? "Dimulai esok hari" : card.shiftEnd < card.shiftStart ? "Selesai esok hari" : "";
        const blocked = card.state === "open" && live;
        // At night the same hours can be listed twice, so the day is part of the name.
        return <div className="host-card" key={key} tabIndex={-1} role="group"
          aria-label={`Shift ${hours(card)}${hint && `, ${hint.toLowerCase()}`}`}>
          <div className="host-shift">
            <div><strong className="num">{hours(card)}</strong>
              {hint && <span>{hint}</span>}</div>
            <span className="badge neutral">{card.location}</span>
          </div>
          <p className={`host-state ${card.state === "open" ? "working" : card.state !== "checkIn" ? "" : needsCode(card) ? "scan" : "ready"}`}>{cardText(card)}</p>
          {card.state === "open" && <div className="host-timer"><span>Durasi kerja</span>
            <Elapsed since={card.record!.checkIn!} serverTime={serverTime} /></div>}
          {blocked ? <Note tone="info">Akhiri sesi live dahulu sebelum check-out.</Note>
            : checking(card) && (needsCode(card)
              ? <Note tone="info">{`Scan QR di layar studio dengan kamera ponsel untuk ${action.toLowerCase()}.`}</Note>
              : <button type="button" className="btn primary" aria-disabled={!!pending} onClick={event => {
                if (card.state === "open") checkOut(card);
                else void checkIn(card, event.currentTarget.parentElement);
              }}>{pending === key ? "Menyimpan." : action}</button>)}
        </div>;
      }) : <p className="muted">Tidak ada shift hari ini.</p>}
    </section>
    <LiveCard work={work} sessions={sessions} platform={host.platform} serverTime={serverTime} repeat={repeat} />
    <p className="note-box">Semua jam dalam WIB. Shift studio memakai QR di layar studio, shift rumah cukup tombol.
      Check-in dibuka 30 menit sebelum shift.</p>
  </>;
}
