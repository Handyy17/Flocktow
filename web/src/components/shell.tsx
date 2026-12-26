"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { logout as signOut } from "@/features/auth/actions";
import { notifications, periods, type Period, type Range } from "@/features/dashboard/model";
import { dateFmt, money } from "@/lib/format";
import { menus, navigate } from "@/lib/navigation";
import { useWorkspace } from "./workspace";
import { Icon } from "./icon";

function Sidebar({ open, settings, close, active }: {
  open: boolean; settings: () => void; close: () => void; active: keyof typeof pages;
}) {
  const { email, stats, toast } = useWorkspace();
  const [start, end] = stats.range;
  async function logout() {
    if (!confirm("Keluar dari akun Flocktow sekarang?")) return;
    try {
      await signOut();
      window.location.replace("/login?logout=1");
    } catch {
      toast("Logout gagal: Coba lagi.", true);
    }
  }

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
          <div className="between"><span className="small muted">Laba Bersih</span><span className="demo-label">Mode Demo</span></div>
          <strong className="num">{money(stats.net)}</strong>
          <span className="tiny muted">{`${dateFmt(start)} – ${dateFmt(end)} · sebelum pajak`}</span>
        </div>
        <div className="profile">
          <span className="avatar">{email.slice(0, 2).toUpperCase()}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ display: "block", fontSize: 12 }}>Akun Flocktow</strong>
            <span className="auth-signed-user" title={email}>{email}</span>
          </span>
          <button className="iconbtn" aria-label="Pengaturan" onClick={settings}><Icon name="settings" /></button>
          <button className="iconbtn" title="Logout" aria-label="Logout" onClick={logout}><Icon name="logout" /></button>
        </div>
      </div>
    </aside>
  );
}

function CustomDates() {
  const { setDates, stats } = useWorkspace();
  const [draft, setDraft] = useState<Range>();
  const [start, end] = draft ?? stats.range;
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

const pages = {
  dashboard: ["Dashboard", "Pantau performa dan perkembangan bisnis Anda"],
  penjualan: ["Penjualan", "Kelola transaksi dan status pesanan", "Tambah Penjualan"],
  stok: ["Data Stok", "Kelola SKU, persediaan, dan mutasi barang", "Tambah Produk"],
  operasional: ["Operasional", "Catat pengeluaran operasional secara terstruktur", "Tambah Pengeluaran"],
  investasi: ["Investasi & Aset", "Monitor nilai aset dan depresiasi", "Tambah Aset"],
  absensi: ["Absensi Host", "Pantau kehadiran dan jadwal kerja host", "Kelola Host"],
} as const;

export function Shell({ children, stock, sales, expenses, assets, attendance }: {
  children: ReactNode;
  stock?: { add?: () => void; disabled: boolean; low: number };
  sales?: { add?: () => void; disabled: boolean; low: number; unsent: number };
  expenses?: { add?: () => void; disabled: boolean };
  assets?: { add?: () => void; disabled: boolean };
  attendance?: { add?: () => void; disabled: boolean; late: number };
}) {
  const active = stock ? "stok" : sales ? "penjualan" : expenses ? "operasional" : assets ? "investasi" : attendance ? "absensi" : "dashboard";
  const [title, subtitle, label] = pages[active];
  const primary = stock ?? sales ?? expenses ?? assets ?? attendance;
  const { light, toggleTheme, reset, data, currentDay } = useWorkspace();
  const { low: demoLow, unsent: demoUnsent, late: demoLate } = notifications(data, currentDay);
  const late = attendance?.late ?? demoLate;
  const low = stock?.low ?? sales?.low ?? demoLow;
  const unsent = sales?.unsent ?? demoUnsent;
  const [mobile, setMobile] = useState(false);
  const [drop, setDrop] = useState<Dropdown>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const toggle = (name: Dropdown) => setDrop(drop === name ? null : name);
  const close = () => { setDrop(null); setMobile(false); };

  useEffect(() => {
    if (!mobile && !drop) return;
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || document.querySelector('[role="dialog"]')) return;
      if (mobile) menu.current?.focus();
      close();
    }
    function dismiss(e: PointerEvent) {
      if (!(e.target instanceof Element)) return;
      if (!e.target.closest(".dropwrap, .profile")) setDrop(null);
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
      <Sidebar active={active} open={mobile}
        settings={() => { setMobile(false); toggle("settings"); }} close={close} />
      <main className="main">
        <header className="topbar">
          <div className="flex">
            <button className="iconbtn mobilemenu" aria-label="Buka menu" ref={menu}
              aria-controls="sidebar" aria-expanded={mobile} onClick={() => setMobile(!mobile)}>
              <Icon name="menu" size={20} />
            </button>
            <div className="topbar-left">
              <h1>{title}</h1>
              <p>{subtitle}</p>
            </div>
          </div>
          <div className="top-actions">
            <PeriodSelect />
            <div className="dropwrap">
              <button className="iconbtn" aria-label="Notifikasi" aria-expanded={drop === "notifications"}
                onClick={() => toggle("notifications")}>
                <Icon name="bell" size={18} />{low + unsent + late > 0 && <span className="dot" />}
              </button>
              {drop === "notifications" && (
                <div className="dropdown">
                  <h3>Notifikasi Bisnis</h3>
                  <div className="drop-row">
                    <span className="badge warn">Stok</span>{` ${low} SKU stok menipis / habis `}
                    <button className="btn ghost" onClick={() => navigate("stok")}>Lihat</button>
                  </div>
                  <div className="drop-row">
                    <span className="badge warn">Pesanan</span>{` ${unsent} pesanan belum dikirim `}
                    <button className="btn ghost" onClick={() => navigate("penjualan", { salesShip: "Belum Dikirim" })}>Lihat</button>
                  </div>
                  <div className="drop-row"><span className="badge neutral">Host</span>{` ${late} catatan terlambat hari ini`}</div>
                </div>
              )}
            </div>
            <div className="dropwrap">
              <button className="iconbtn" aria-label="Pengaturan tampilan" aria-expanded={drop === "settings"}
                onClick={() => toggle("settings")}><Icon name="settings" size={18} /></button>
              {drop === "settings" && (
                <div className="dropdown">
                  <h3>Pengaturan</h3>
                  <div className="drop-row between">
                    <span>Mode tampilan</span>
                    <button className="btn" onClick={() => { toggleTheme(); close(); }}>
                      <Icon name={light ? "moon" : "sun"} size={15} />{light ? " Dark mode" : " Light mode"}
                    </button>
                  </div>
                  <div className="drop-row">
                    <button className="btn danger" onClick={() => { reset(); close(); }}>Reset Data Demo</button>
                    <p className="tiny muted" style={{ marginTop: 6 }}>Hanya mereset data demo lokal; stok Supabase tidak diubah.</p>
                  </div>
                </div>
              )}
            </div>
            {primary ? (
              <button className="btn primary" onClick={primary.add} disabled={primary.disabled}>
                <Icon name="plus" size={15} /> {label}
              </button>
            ) : (
              <button className="btn primary" onClick={() => navigate("penjualan")}>
                <Icon name="arrow-right" size={15} /> Lihat Penjualan
              </button>
            )}
          </div>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
