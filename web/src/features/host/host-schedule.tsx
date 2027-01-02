"use client";

import { Heading } from "@/components/panels";
import { dayNames, shiftsOn, type Host } from "@/features/attendance/model";
import { weekOf } from "@/features/attendance/time";
import { useServerTime } from "@/features/attendance/use-server-time";
import { today } from "@/lib/format";
import { hours } from "./parts";

export function HostSchedule({ host, now }: { host: Host; now: number }) {
  const day = today(new Date(useServerTime(now)));
  return <>
    <section className="card panel">
      <Heading title="Jadwal Mingguan" subtitle="Berulang setiap pekan" />
      {weekOf(day).map((date, i) => <div className="detail-row" key={date} aria-current={date === day ? "date" : undefined}>
        <span>{dayNames[i]}</span>
        <b>{shiftsOn(host, i + 1).map(s => <span className="num" key={s.shiftStart}>{`${hours(s)} \u00b7 ${s.location}`}</span>)}
          {!shiftsOn(host, i + 1).length && <span className="muted">Tidak ada shift</span>}</b>
      </div>)}
    </section>
    <p className="note-box">Semua jam dalam WIB. Jika jadwal tidak sesuai, hubungi Owner.</p>
  </>;
}
