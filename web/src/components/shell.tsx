"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLogout } from "@/features/auth/use-logout";
import { notifications, periods, type Period, type Range } from "@/features/dashboard/model";
import type { BusinessAlerts, SidebarData } from "@/features/dashboard/report";
import { profitTotals, reportRange } from "@/features/finance/report";
import { dateFmt, money } from "@/lib/format";
import { appearance, menus, navigate, primaryActionLabels } from "@/lib/navigation";
import { useConfirmation } from "./confirm-dialog";
import { ThemeToggle } from "./theme-toggle";
import { useWorkspace } from "./workspace";
import { Icon } from "./icon";
import { useBusinessRefresh } from "./business-refresh";

type Profit = { net: number; range: Range };
type FinanceControls = { exportCash?: () => void; exportHint?: string; profit?: Profit; warning?: string };

function Sidebar({ open, close, active, profit }: {
  open: boolean; close: () => void; active: keyof typeof subtitles;
  profit?: Profit;
}) {
  const { email, demo } = useWorkspace();
  const logout = useLogout();

  return (
    <aside id="sidebar" className={`sidebar${open ? " open" : ""}`}>
      <div className="brand">
        <span className="brand-symbol" aria-hidden="true" />
        <div>
          <strong>Flocktow<span style={{ color: "var(--accent)", fontSize: 20 }}>.</span></strong>
          <span>Business Dashboard</span>
        </div>
      </div>
      <div className="navlabel">Workspace</div>
      <nav className="nav">
        {menus.map(([slug, label, icon]) => (
          <button key={slug} data-page={slug} className={`navitem${slug === active ? " active" : ""}`}
            aria-current={slug === active ? "page" : undefined}
            onClick={() => {
              if (slug !== active) return navigate(slug);
              close();
              window.scrollTo(0, 0);
            }}>
            <Icon name={icon} size={18} /><span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="side-bottom">
        <div className="side-profit">
          <div className="between"><span className="small muted">Laba Bersih</span>{demo && <span className="demo-label">Mode Demo</span>}</div>
          <strong className="num">{profit ? money(profit.net) : "—"}</strong>
          <span className="tiny muted">{profit ? `${dateFmt(profit.range[0])} – ${dateFmt(profit.range[1])} · sebelum pajak` : "Laporan belum tersedia"}</span>
        </div>
        <div className="profile">
          <span className="avatar">{email.slice(0, 2).toUpperCase()}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ display: "block", fontSize: 12 }}>Akun Flocktow</strong>
            <span className="auth-signed-user" title={email}>{email}</span>
          </span>
          <button className="iconbtn" title="Logout" aria-label="Logout" onClick={logout}><Icon name="logout" /></button>
        </div>
      </div>
    </aside>
  );
}

function CustomDates() {
  const { setDates, custom } = useWorkspace();
  const [draft, setDraft] = useState<Range>();
  const [start, end] = draft ?? custom;
  function change(range: Range) {
    // Keep the draft while the user moves both ends past the previous range.
    setDraft(!range[0] || !range[1] || range[0] > range[1] ? range : undefined);
    if (range[0] && range[1]) setDates(range);
  }
  return (
    <>
      <input className="datefield" type="date" id="customStart" value={start} aria-label="Tanggal mulai"
        onChange={e => change([e.target.value, end])} />
      <input className="datefield" type="date" id="customEnd" value={end} aria-label="Tanggal akhir"
        onChange={e => change([start, e.target.value])} />
    </>
  );
}

function PeriodSelect() {
  const { period, setPeriod } = useWorkspace();
  return (
    <>
      <select className="sel" id="periodSelect" aria-label="Filter periode" value={period}
        onChange={e => setPeriod(e.target.value as Period)}>
        {Object.entries(periods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      {period === "custom" && <CustomDates />}
    </>
  );
}

type Dropdown = "notifications" | "settings" | null;

const subtitles = {
  dashboard: "Pantau performa dan perkembangan bisnis Anda",
  penjualan: "Kelola transaksi dan status pesanan",
  stok: "Kelola SKU, persediaan, dan mutasi barang",
  operasional: "Catat pengeluaran operasional secara terstruktur",
  investasi: "Monitor nilai aset dan depresiasi",
  keuangan: "Analisis arus kas dan profitabilitas",
  absensi: "Pantau kehadiran dan jadwal kerja host",
} as const;

export function Shell({ children, stock, sales, expenses, assets, attendance, finance, dashboard, sidebar }: {
  children: ReactNode;
  dashboard?: { profit?: Profit; alerts?: BusinessAlerts };
  sidebar?: SidebarData;
  stock?: { add?: () => void; disabled: boolean; low: number };
  sales?: { add?: () => void; disabled: boolean; low: number; unsent: number };
  expenses?: { add?: () => void; disabled: boolean };
  assets?: { add?: () => void; disabled: boolean };
  finance?: FinanceControls;
  attendance?: { add?: () => void; disabled: boolean; late: number };
}) {
  const active = stock ? "stok" : sales ? "penjualan" : expenses ? "operasional" : assets ? "investasi" : attendance ? "absensi" : finance ? "keuangan" : "dashboard";
  const title = menus.find(([slug]) => slug === active)?.[1];
  const label = primaryActionLabels[active];
  const primary = stock ?? sales ?? expenses ?? assets ?? attendance;
  const { demo, reset, data, currentDay, demoStats, period, custom } = useWorkspace();
  useBusinessRefresh(!demo && !primary?.disabled);
  const confirm = useConfirmation();
  const summary = sidebar?.summary;
  const computed = useMemo(() => {
    if (!summary) return;
    const range = reportRange(summary, period, currentDay, custom);
    return { range, net: profitTotals(summary, range).net / 100 };
  }, [summary, period, currentDay, custom]);
  const profit = demoStats ?? dashboard?.profit ?? finance?.profit ?? computed;
  const business = dashboard?.alerts ?? sidebar?.alerts;
  const alerts = demo ? notifications(data, currentDay) : business;
  const late = attendance?.late ?? alerts?.late;
  const low = stock?.low ?? sales?.low ?? alerts?.low;
  const unsent = sales?.unsent ?? alerts?.unsent;
  const warning = finance?.warning || business?.warning;
  const hasAlert = warning || (!finance && [low, unsent, late].some(count => count === undefined || count > 0));
  const [mobile, setMobile] = useState(false);
  const [drop, setDrop] = useState<Dropdown>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const notificationsButton = useRef<HTMLButtonElement>(null);
  const demoSettingsButton = useRef<HTMLButtonElement>(null);
  const toggle = (name: Dropdown) => setDrop(drop === name ? null : name);
  const close = () => { setDrop(null); setMobile(false); };

  useEffect(() => {
    if (!mobile && !drop) return;
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const trigger = drop === "settings" ? demoSettingsButton : drop === "notifications" ? notificationsButton : menu;
      trigger.current?.focus();
      close();
    }
    function dismiss(e: PointerEvent) {
      if (!(e.target instanceof Element) || document.querySelector('[role="alertdialog"]')) return;
      if (!e.target.closest(".dropwrap")) setDrop(null);
      if (!e.target.closest("#sidebar, .mobilemenu")) setMobile(false);
    }
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [mobile, drop]);

  return (
    <div className="app">
      <Sidebar active={active} open={mobile} close={close} profit={profit} />
      <main className="main">
        <header className="topbar">
          <div className="flex">
            <button className="iconbtn mobilemenu" aria-label="Buka menu" ref={menu}
              aria-controls="sidebar" aria-expanded={mobile} onClick={() => setMobile(!mobile)}>
              <Icon name="menu" size={20} />
            </button>
            <div className="topbar-left">
              <h1 tabIndex={-1}>{title}</h1>
              <p>{subtitles[active]}</p>
            </div>
          </div>
          <div className="top-actions">
            <PeriodSelect />
            <div className="dropwrap">
              <button className="iconbtn" aria-label="Notifikasi" aria-expanded={drop === "notifications"} ref={notificationsButton}
                onClick={() => toggle("notifications")}>
                <Icon name="bell" size={18} />{hasAlert && <span className="dot" />}
              </button>
              {drop === "notifications" && (finance ? (
                <div className="dropdown">
                  <h3>Notifikasi Keuangan</h3>
                  <div className="drop-row">
                    {finance.profit ? finance.warning || "Tidak ada peringatan laporan keuangan." : "Laporan belum tersedia."}
                    {finance.warning && <button className="btn ghost" onClick={() => navigate("penjualan")}>Lihat Penjualan</button>}
                  </div>
                </div>
              ) : (
                <div className="dropdown">
                  <h3>Notifikasi Bisnis</h3>
                  {!profit && <div className="drop-row">Laporan keuangan belum tersedia.</div>}
                  {warning && <div className="drop-row">{warning}{" "}<button className="btn ghost" onClick={() => navigate("keuangan")}>Lihat Keuangan</button></div>}
                  <div className="drop-row">
                    <span className="badge warn">Stok</span>{low === undefined ? " Data belum tersedia " : ` ${low} SKU stok menipis / habis `}
                    <button className="btn ghost" onClick={() => navigate("stok")}>Lihat</button>
                  </div>
                  <div className="drop-row">
                    <span className="badge warn">Pesanan</span>{unsent === undefined ? " Data belum tersedia " : ` ${unsent} pesanan belum dikirim `}
                    <button className="btn ghost" onClick={() => navigate("penjualan", { salesShip: "Belum Dikirim" })}>Lihat</button>
                  </div>
                  <div className="drop-row"><span className="badge neutral">Host</span>{late === undefined ? " Data belum tersedia" : ` ${late} catatan terlambat hari ini`}</div>
                </div>
              ))}
            </div>
            <ThemeToggle />
            {demo && <div className="dropwrap">
              <button className="iconbtn" aria-label={appearance.demo.label} aria-expanded={drop === "settings"}
                ref={demoSettingsButton} onClick={() => toggle("settings")}><Icon name="settings" size={18} /></button>
              {drop === "settings" && <div className="dropdown">
                <h3>{appearance.demo.label}</h3>
                <div className="drop-row">
                  <button className="btn danger" onClick={() => confirm({
                    title: "Reset seluruh data demo?",
                    description: "Perubahan data demo di browser ini akan hilang dan data contoh awal akan dipulihkan.",
                    actionLabel: appearance.demo.reset, destructive: true,
                    run: () => { close(); reset(); },
                  })}>{appearance.demo.reset}</button>
                  <p className="tiny muted" style={{ marginTop: 6 }}>Hanya mereset data demo lokal.</p>
                </div>
              </div>}
            </div>}
            {finance ? (
              <button className="btn primary" data-action="exportCash" onClick={finance.exportCash} title={finance.exportHint} disabled={!finance.exportCash}>
                <Icon name="download" size={15} /> {label}
              </button>
            ) : primary ? (
              <button className="btn primary" onClick={primary.add} disabled={primary.disabled}>
                <Icon name="plus" size={15} /> {label}
              </button>
            ) : (
              <button className="btn primary" disabled={!demo && !dashboard?.profit} onClick={() => navigate("penjualan")}>
                <Icon name="arrow-right" size={15} /> {label}
              </button>
            )}
          </div>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
