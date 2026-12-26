import type { ReactNode } from "react";
import { Icon, type IconName } from "./icon";

export function Kpi({ title, value, foot, icon, color, hint, action }: {
  title: string; value: string; foot: string; icon: IconName; color: string; hint?: string;
  action?: { label: string; open: () => void };
}) {
  return (
    <article className="card kpi" style={action ? { position: "relative" } : undefined}>
      <div className="kpi-top">
        <span>{`${title} `}{hint && <span title={hint} style={{ cursor: "help" }}><Icon name="info" size={12} /></span>}</span>
        <span className={`kpi-icon ${color}`}><Icon name={icon} size={16} /></span>
      </div>
      <div className="metric num" title={value}>{value}</div>
      <div className="kpi-foot">{foot}</div>
      {action && <button title={action.label} aria-label={action.label} aria-haspopup="dialog" onClick={action.open}
        style={{ position: "absolute", inset: 0, background: "transparent", border: 0, borderRadius: "inherit" }} />}
    </article>
  );
}

export function Heading({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return <div className="panel-head"><div><h2>{title}</h2><p>{subtitle}</p></div>{children}</div>;
}
