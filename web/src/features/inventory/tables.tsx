import { useState } from "react";
import { Table, Pager, type Column } from "@/components/table";
import { downloadCsv } from "@/lib/csv";
import { Icon } from "@/components/icon";
import { Heading } from "@/components/panels";
import { useWorkspace } from "@/components/workspace";
import { dateTime, money, number } from "@/lib/format";
import { StockBadge } from "./details";
import type { Selection } from "./forms";
import { stockCsv, stockStatus, type Movement, type StockProduct } from "./model";

function StockActions({ id, open }: { id: string; open: (target: Selection) => void }) {
  return (
    <div className="actions">
      <button className="action" aria-label="Detail" data-action="detail" onClick={() => open({ kind: "detail", id })}>
        <Icon name="eye" size={13} />
      </button>
      <button className="action" data-action="stockAdjust" onClick={() => open({ kind: "adjust", id })}>Stok</button>
      <button className="action" aria-label="Edit" data-action="edit" onClick={() => open({ kind: "edit", id })}>
        <Icon name="edit" size={13} />
      </button>
    </div>
  );
}

function masterColumns(open: (target: Selection) => void): Column<StockProduct>[] {
  return [
    { label: "Barcode", value: p => p.barcode, className: "num" },
    { label: "SKU", value: p => p.sku, render: p => <b>{p.sku}</b> },
    { label: "Nama Produk", value: p => p.name },
    { label: "Varian", value: p => p.variant },
    { label: "Kategori", value: p => p.category },
    { label: "Lokasi", value: p => p.location },
    { label: "Stok", right: true, value: p => p.stock, render: p => <b>{number(p.stock)}</b> },
    { label: "Minimum", right: true, value: p => p.minimum, render: p => number(p.minimum) },
    { label: "HPP / Unit", right: true, className: "right num", value: p => p.cost, render: p => money(p.cost) },
    { label: "Harga Jual", right: true, className: "right num", value: p => p.price, render: p => money(p.price) },
    { label: "Status", value: stockStatus, render: p => <StockBadge product={p} /> },
    { label: "Aksi", value: p => p.id, render: p => <StockActions id={p.id} open={open} /> },
  ];
}

function movementColumns(products: StockProduct[]): Column<Movement>[] {
  const names = new Map(products.map(p => [p.id, p.name]));
  return [
    { label: "Waktu", value: m => Date.parse(m.timestamp), render: m => dateTime(m.timestamp) },
    { label: "Produk", value: m => names.get(m.productId) ?? m.productId },
    { label: "Jenis", value: m => m.type },
    { label: "Qty +/−", right: true, value: m => m.delta, render: m => (
      <span style={{ color: m.delta >= 0 ? "var(--green)" : "var(--red)" }}>{`${m.delta > 0 ? "+" : ""}${m.delta}`}</span>
    ) },
    { label: "Sebelum", right: true, value: m => m.before ?? "—" },
    { label: "Sesudah", right: true, value: m => m.after ?? "—" },
    { label: "Referensi", value: m => m.ref || "—" },
    { label: "Catatan", value: m => m.note || "—" },
  ];
}

const defaults = { stockSearch: "", stockCat: "", stockLoc: "", stockStatus: "" };
const placeholder = "Cari barcode, SKU, produk...";
const pageSize = 10;

export function StockTables({ products, movements, categories, open, reload, loading, demo }: {
  products: StockProduct[]; movements: Movement[]; categories: string[]; open: (target: Selection) => void;
  reload: () => void; loading: boolean; demo: boolean;
}) {
  const { toast } = useWorkspace();
  const [filters, setFilters] = useState(defaults);
  const [index, setIndex] = useState(1);
  const search = filters.stockSearch.toLowerCase();
  const filtered = products.filter(p =>
    (!search || [p.barcode, p.sku, p.name, p.variant].join(" ").toLowerCase().includes(search))
    && (!filters.stockCat || p.category === filters.stockCat)
    && (!filters.stockLoc || p.location === filters.stockLoc)
    && (!filters.stockStatus || stockStatus(p) === filters.stockStatus)
  ).sort((a, b) => a.sku.localeCompare(b.sku, "id"));
  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(index, pages);
  const start = (page - 1) * pageSize;
  function filter(next: typeof defaults) { setIndex(1); setFilters(next); }
  const reset = () => filter(defaults);
  function select(key: keyof typeof defaults, first: string, options: string[]) {
    return (
      <select className="sel" data-filter={key} aria-label={first} value={filters[key]}
        onChange={e => filter({ ...filters, [key]: e.target.value })}>
        <option value="">{first}</option>
        {options.map(v => <option key={v}>{v}</option>)}
      </select>
    );
  }
  function download() {
    downloadCsv("flocktow_stok.csv", stockCsv(filtered));
    toast("CSV berhasil disiapkan untuk diunduh.");
  }
  return (
    <>
      <section className="card panel" style={{ marginBottom: 16 }}>
        <Heading title="Master Data Stok" subtitle={demo ? "Data demo lokal · Hanya dapat ditinjau"
          : "Data dari Supabase · Terpisah dari transaksi demo lokal"}>
          <div className="flex wrap">
            <button className="btn" onClick={() => open({ kind: "scan" })}><Icon name="scan-line" size={15} /> Scan Barcode</button>
            <button className="btn" onClick={download}><Icon name="download" size={15} /> Ekspor CSV</button>
            <button className="btn primary" onClick={() => open({ kind: "create" })}><Icon name="plus" size={15} /> Tambah Produk</button>
            <button className="btn" onClick={reload} disabled={loading}><Icon name="refresh-cw" size={15} /> Refresh Supabase</button>
          </div>
        </Heading>
        <div className="toolbar">
          <input className="field" type="search" placeholder={placeholder} aria-label={placeholder}
            data-filter="stockSearch" value={filters.stockSearch} onChange={e => filter({ ...filters, stockSearch: e.target.value })} />
          {select("stockCat", "Semua kategori", categories)}
          {select("stockLoc", "Semua lokasi", [...new Set(products.map(p => p.location))])}
          {select("stockStatus", "Semua status", ["Aman", "Menipis", "Habis"])}
          <button className="btn ghost" onClick={reset}>Reset</button>
        </div>
        <Table key={JSON.stringify([page, filters])} rows={filtered.slice(start, start + pageSize)}
          columns={masterColumns(open)} reset={reset} />
        <Pager total={total} page={page} onPage={setIndex} />
      </section>
      <section className="card panel">
        <Heading title="Riwayat Mutasi Stok" subtitle="Log masuk, keluar, penyesuaian, dan transaksi">
          <span className="badge neutral">{`${movements.length} mutasi`}</span>
        </Heading>
        <Table rows={movements.slice(0, 30)} columns={movementColumns(products)} reset={reset} />
        <p className="note" style={{ marginTop: 9 }}>
          {demo ? "Menampilkan 30 mutasi terbaru dari demo lokal."
            : "Menampilkan 30 mutasi terbaru. Riwayat stok dibaca dari database Supabase, bukan localStorage."}
        </p>
      </section>
    </>
  );
}
