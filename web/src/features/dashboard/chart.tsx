import { Fragment } from "react";
import { briefMoney, money } from "@/lib/format";
import type { trend } from "./model";

const series = [
  { key: "revenue", name: "Revenue", color: "var(--accent)" },
  { key: "profit", name: "Profit Kotor", color: "var(--purple)" },
] as const;

// Use the source SVG coordinate system, including the 12% vertical headroom.
export function TrendChart({ points }: { points: ReturnType<typeof trend> }) {
  const values = points.flatMap(p => [p.revenue, p.profit]);
  const max = Math.max(1, ...values) * 1.12;
  const min = Math.min(0, ...values) * 1.12;
  const x = (i: number) => 61 + (points.length < 2 ? 583 / 2 : i * 583 / (points.length - 1));
  const y = (v: number) => 198 - (v - min) / (max - min) * 182;
  const step = Math.max(1, Math.ceil(points.length / 6));
  return (
    <>
      <div className="panel-chart">
        <svg className="chart-svg" viewBox="0 0 660 230" preserveAspectRatio="none" role="img"
          aria-label="Grafik tren Revenue dan Profit Kotor">
          {[0, 1, 2, 3, 4].map(i => {
            const value = min + (max - min) * i / 4;
            return (
              <Fragment key={i}>
                <line x1="61" x2="644" y1={y(value)} y2={y(value)} stroke="var(--line)" strokeDasharray="4 5" />
                <text x="54" y={y(value) + 4} textAnchor="end" fontSize="10" fill="var(--muted)">{briefMoney(value)}</text>
              </Fragment>
            );
          })}
          {points.map((p, i) => (i % step === 0 || i === points.length - 1) && (
            <text key={i} x={x(i)} y="223" textAnchor="middle" fontSize="10" fill="var(--muted)">{p.label}</text>
          ))}
          {series.map(({ key, name, color }) => {
            const path = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p[key])}`).join(" ");
            return (
              <Fragment key={key}>
                {key === "revenue" && <path d={`${path} L${x(points.length - 1)},198 L${x(0)},198 Z`} fill={color} opacity=".055" />}
                <path d={path} stroke={color} strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                {points.map((p, i) => (
                  <circle key={i} cx={x(i)} cy={y(p[key])} r={points.length > 20 ? 2.5 : 4} fill={color}>
                    <title>{`${p.label} · ${name}: ${money(p[key])}`}</title>
                  </circle>
                ))}
              </Fragment>
            );
          })}
        </svg>
      </div>
      <div className="legend">
        {series.map(s => <span key={s.key}><i style={{ background: s.color }} />{s.name}</span>)}
      </div>
    </>
  );
}
