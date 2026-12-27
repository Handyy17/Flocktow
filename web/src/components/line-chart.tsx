import { Fragment } from "react";
import { briefMoney, money } from "@/lib/format";

type Series = { name: string; label?: string; values: number[]; fill?: boolean };

// Use the source SVG coordinate system, including the 12% vertical headroom.
export function LineChart({ labels, series }: { labels: string[]; series: [Series] | [Series, Series] }) {
  const colors = ["var(--accent)", "var(--purple)"];
  const max = Math.max(...series.map(s => s.values.reduce((a, b) => Math.max(a, b), 1))) * 1.12;
  const min = Math.min(...series.map(s => s.values.reduce((a, b) => Math.min(a, b), 0))) * 1.12;
  const x = (i: number) => 61 + (labels.length < 2 ? 583 / 2 : i * 583 / (labels.length - 1));
  const y = (v: number) => 198 - (v - min) / (max - min) * 182;
  const step = Math.max(1, Math.ceil(labels.length / 6));
  return (
    <>
      <div className="panel-chart">
        <svg className="chart-svg" viewBox="0 0 660 230" preserveAspectRatio="none" role="img"
          aria-label={`Grafik tren ${series.map(s => s.name).join(" dan ")}`}>
          {[0, 1, 2, 3, 4].map(i => {
            const value = min + (max - min) * i / 4;
            return (
              <Fragment key={i}>
                <line x1="61" x2="644" y1={y(value)} y2={y(value)} stroke="var(--line)" strokeDasharray="4 5" />
                <text x="54" y={y(value) + 4} textAnchor="end" fontSize="10" fill="var(--muted)">{briefMoney(value)}</text>
              </Fragment>
            );
          })}
          {labels.map((label, i) => (i % step === 0 || i === labels.length - 1) && (
            <text key={i} x={x(i)} y="223" textAnchor="middle" fontSize="10" fill="var(--muted)">{label}</text>
          ))}
          {series.map(({ name, values, fill }, index) => {
            const color = colors[index];
            const path = values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
            return (
              <Fragment key={name}>
                {fill && <path d={`${path} L${x(labels.length - 1)},198 L${x(0)},198 Z`} fill={color} opacity=".055" />}
                <path d={path} stroke={color} strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                {values.map((v, i) => (
                  <circle key={i} cx={x(i)} cy={y(v)} r={labels.length > 20 ? 2.5 : 4} fill={color}>
                    <title>{`${labels[i]} · ${name}: ${money(v)}`}</title>
                  </circle>
                ))}
              </Fragment>
            );
          })}
        </svg>
      </div>
      <div className="legend">
        {series.map((s, index) => <span key={s.name}><i style={{ background: colors[index] }} />{s.label ?? s.name}</span>)}
      </div>
    </>
  );
}
