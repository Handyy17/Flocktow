import { Icon } from "@/components/icon";
import type { Shift } from "@/features/attendance/model";
import { hhmm } from "@/features/attendance/time";
import { Elapsed } from "@/features/live/elapsed";
import { durationText, liveMs, stateOf, type LiveSession } from "@/features/live/model";

export const hours = (s: Pick<Shift, "shiftStart" | "shiftEnd">) => `${s.shiftStart} - ${s.shiftEnd}`;

export function Note({ tone, children, ...props }: { tone: "info" | "warning"; children: string; role?: "status" }) {
  return <p className={`note-box host-note ${tone}`} {...props}><Icon name={tone} size={18} /><span>{children}</span></p>;
}

export function Sessions({ lives, stale, serverTime }: { lives: LiveSession[]; stale: Set<string>; serverTime: number }) {
  return <ul className="host-sessions">{lives.map(s => {
    const state = stateOf(s, stale);
    return <li key={s.id}>
      <div><b>{s.platform}</b><span className="num">{`${hhmm(s.startedAt)} - ${s.endedAt ? hhmm(s.endedAt) : state === "Sedang Live" ? "sekarang" : "belum tercatat"}`}</span></div>
      <span>{state === "Sedang Live" ? <Elapsed since={s.startedAt} serverTime={serverTime} />
        : state === "Selesai" ? durationText(liveMs(s, stale, serverTime)) : state}</span>
      {s.note && <p className="muted">{s.note}</p>}
    </li>;
  })}</ul>;
}
