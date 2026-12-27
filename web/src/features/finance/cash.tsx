import { memo, useState } from "react";
import { LineChart } from "@/components/line-chart";
import { Heading, Kpi } from "@/components/panels";
import { Pager, Table, type Column } from "@/components/table";
import { dateFmt, money, percent } from "@/lib/format";
import type { Movement } from "./book";
import { defaults, type cashTotals } from "./report";

const currency = (value: number) => money(value / 100);
export const CashOverview = memo(function CashOverview({ cash }: { cash: ReturnType<typeof cashTotals> }) {
  const labels = cash.daily.map(d => d.date.slice(5));
  return <>
    <div className="grid kpis">
      <Kpi title="Saldo Awal" value={currency(cash.opening)} foot="Saldo pada awal periode" icon="wallet" color="lime" />
      <Kpi title="Total Kas Masuk" value={currency(cash.income)} foot="Pembayaran dan pencairan" icon="trending-up" color="green" />
      <Kpi title="Total Kas Keluar" value={currency(cash.out)} foot="Biaya, operasional dan investasi" icon="receipt" color="purple" />
      <Kpi title="Saldo Akhir" value={currency(cash.ending)} foot={`Arus kas bersih ${currency(cash.net)}`} icon="wallet" color="amber" />
    </div>
    <div className="panels">
      <section className="card panel">
        <Heading title="Kas Masuk vs Kas Keluar" subtitle="Nominal transaksi kas per tanggal" />
        <LineChart labels={labels} series={[
          { name: "Kas Masuk", label: "Kas masuk", values: cash.daily.map(d => d.income / 100) },
          { name: "Kas Keluar", label: "Kas keluar", values: cash.daily.map(d => d.out / 100) },
        ]} />
      </section>
      <section className="card panel">
        <Heading title="Tren Saldo Kas" subtitle="Saldo kumulatif pada akhir hari transaksi" />
        <LineChart labels={labels} series={[
          { name: "Saldo Kas", label: "Saldo (Rp)", values: cash.daily.map(d => d.balance / 100), fill: true },
        ]} />
      </section>
    </div>
    <section className="card panel" style={{ marginBottom: 16 }}>
      <Heading title="Komposisi Kas Keluar" subtitle="Pembagian pengeluaran aktual menurut kategori" />
      {cash.categories.length ? cash.categories.map(([name, value]) => <div className="bar-item" key={name}>
        <div className="bar-head"><b>{name}</b><span>{`${currency(value)} (${percent(value, cash.out)})`}</span></div>
        <div className="bar-track"><div className="bar-fill" style={{ width: `${value / cash.out * 100}%` }} /></div>
      </div>) : <div className="empty">Belum ada pengeluaran kas.</div>}
    </section>
  </>;
});

const columns: Column<Movement>[] = [
  { label: "Tanggal", value: m => m.date, render: m => dateFmt(m.date) },
  { label: "Referensi", value: m => m.ref },
  { label: "Jenis", value: m => m.type, render: m => <span className={`badge ${m.type === "Masuk" ? "neutral" : "danger"}`}>{m.type}</span> },
  { label: "Kategori", value: m => m.category }, { label: "Deskripsi", value: m => m.description },
  { label: "Nominal", right: true, className: "right num", value: m => m.type === "Masuk" ? m.amount : -m.amount,
    render: m => <span style={{ color: m.type === "Masuk" ? "var(--green)" : "var(--red)" }}>{`${m.type === "Masuk" ? "+" : "−"}${currency(m.amount)}`}</span> },
  { label: "Metode", value: m => m.method },
];

export function CashTable({ rows, categories, filters, change }: {
  rows: Movement[]; categories: string[]; filters: typeof defaults; change: (value: typeof defaults) => void;
}) {
  const [index, setIndex] = useState(1);
  const page = Math.min(index, Math.max(1, Math.ceil(rows.length / 10)));
  function filter(value: typeof defaults) { setIndex(1); change(value); }
  const reset = () => filter(defaults);
  return <section className="card panel">
    <Heading title="Mutasi Kas" subtitle="Pencarian dan filter berlaku untuk tabel dan ekspor CSV. Ringkasan tetap mengikuti periode." />
    <div className="toolbar">
      <input className="field" type="search" name="cashSearch" autoComplete="off" placeholder="Cari referensi atau deskripsi…" aria-label="Cari mutasi kas"
        value={filters.search} onChange={e => filter({ ...filters, search: e.target.value })} />
      <select className="sel" name="cashType" aria-label="Jenis mutasi" value={filters.type} onChange={e => filter({ ...filters, type: e.target.value })}>
        <option value="">Semua jenis</option><option>Masuk</option><option>Keluar</option>
      </select>
      <select className="sel" name="cashCategory" aria-label="Kategori mutasi" value={filters.category} onChange={e => filter({ ...filters, category: e.target.value })}>
        <option value="">Semua kategori</option>{categories.map(c => <option key={c}>{c}</option>)}
      </select>
      <button className="btn ghost" onClick={reset}>Reset</button>
    </div>
    <Table key={JSON.stringify([filters, page])} columns={columns} rows={rows.slice((page - 1) * 10, page * 10)} reset={reset} />
    <Pager total={rows.length} page={page} onPage={setIndex} />
    <p className="note">Saldo awal dihitung dari mutasi sebelum periode ini, mulai dari Rp0. Pembayaran manual dan biaya lunas memakai tanggal transaksi. Dana marketplace mengikuti tanggal pencairan atau penyesuaian. Pembelian aset mengurangi kas satu kali. Depresiasi hanya memengaruhi laba.</p>
  </section>;
}
