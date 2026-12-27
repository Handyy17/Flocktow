"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { businessChanged } from "@/components/business-refresh";
import type { SidebarData } from "@/features/dashboard/report";
import { Icon } from "@/components/icon";
import { Heading, Kpi } from "@/components/panels";
import { Shell } from "@/components/shell";
import { Pager, Table } from "@/components/table";
import { useWorkspace } from "@/components/workspace";
import { BusinessAlert } from "@/features/auth/business-alert";
import { useConfirmation } from "@/components/confirm-dialog";
import { notify } from "@/lib/notifications";
import { getRange, platforms } from "@/features/dashboard/model";
import { ImportHistory } from "@/features/import-history/dialog";
import type { Batch } from "@/features/import-history/model";
import { CsvDialog } from "@/features/smart-import/csv-dialog";
import { SmartImport } from "@/features/smart-import/dialog";
import { sum } from "@/features/smart-import/finance";
import { downloadCsv } from "@/lib/csv";
import { money, percent } from "@/lib/format";
import { saveSale } from "./actions";
import { salesColumns, type Selection } from "./columns";
import { OrderDetails } from "./details";
import { OrderForm } from "./form";
import {
  defaults, filterSales, payments, saleCommand, salesCsv, salesSummary, shipping,
  type Filters, type Sale, type SalesData, type SalesRow,
} from "./model";

export function SalesNotice({ message }: { message: string }) {
  const router = useRouter();
  const [loading, start] = useTransition();
  return (
    <Shell sales={{ disabled: true, low: 0, unsent: 0 }}>
      <section className="card panel">
        <Heading title="Penjualan" subtitle="Pesanan dan produk bisnis aktif" />
        <BusinessAlert message={message} next="penjualan" />
        <button className="btn primary" style={{ marginTop: 15 }} disabled={loading} onClick={() => start(() => router.refresh())}>
          Coba lagi
        </button>
      </section>
    </Shell>
  );
}

function preview(section: "impor" | "riwayat") {
  // The isolated legacy response has its own CSP and no database connection.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/pratinjau-impor?buka=${section}`);
}

const placeholder = "Cari customer, order, produk, SKU...";

function ImportSummary({ rows }: { rows: SalesRow[] }) {
  const imported = rows.filter(o => o.source === "marketplace");
  if (!imported.length) return null;
  const used = imported.filter(o => o.finance.recognized);
  return <div className="siSummary">
    <span>Smart Import <b>{imported.length} pesanan</b></span>
    <span>Refund <b>{money(sum(used, o => o.finance.refund))}</b></span>
    <span>Admin <b>{money(sum(used, o => o.finance.breakdown.admin))}</b></span>
    <span>Biaya efektif <b>{money(sum(used, o => o.fee))}</b></span>
    <span>Setelah HPP &amp; biaya <b>{money(sum(used, o => o.finance.profit))}</b></span>
    <span>Tanpa penghasilan <b>{used.filter(o => !o.finance.settled).length}</b></span>
  </div>;
}

export function Sales({ businessId, products, orders, imports, initial, sidebar }: SalesData & { initial: Filters; sidebar?: SidebarData }) {
  const { currentDay, period, setPeriod, custom } = useWorkspace();
  const confirm = useConfirmation();
  const [filters, setFilters] = useState(initial);
  const [index, setIndex] = useState(1);
  const [selection, setSelection] = useState<Selection>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const range = getRange({ orders, expenses: [] }, period, currentDay, custom);
  const rows = filterSales(orders, range, filters);
  // As in the original importer, the first import unlocks source/status
  // filters. Always keep them available for manual draft and cancellation history.
  const showFilters = !imports || imports.rows.length > 0 || filters.salesSource || filters.salesState
    || orders.some(o => o.state !== "Selesai" || o.source === "flocktow_csv");
  const { revenue, hpp, profit } = salesSummary(rows);
  const page = Math.min(index, Math.max(1, Math.ceil(rows.length / 10)));
  const active = products.filter(p => p.active);
  const low = active.filter(p => p.stock <= p.minimum).length;
  const unsent = orders.filter(o => o.state === "Selesai" && o.shipStatus === "Belum Dikirim").length;
  const open = (target: Selection) => { if (!locked.current) setSelection(target); };
  const close = () => { if (!locked.current) setSelection(undefined); };
  function add() {
    if (!active.length) return notify.error("Tambahkan produk aktif di Data Stok terlebih dahulu.");
    open({ kind: "create" });
  }
  function filter(next: Filters) {
    setIndex(1);
    setFilters(next);
  }
  const reset = () => filter(defaults);
  function afterUndo(batch: Batch) {
    businessChanged("sales");
    const refs = new Set(batch.refs.map(([store, , ref]) => `${store}:${ref}`));
    const remaining = orders.filter(o => {
      if (o.source === "manual" || !batch.created || batch.updated) return true;
      return !refs.has(`${o.source === "marketplace" ? o.store : null}:${o.number}`);
    });
    if (filters.salesSource === "Smart Import" && !remaining.some(o => o.source === "marketplace"))
      filter({ ...filters, salesSource: "" });
    else setIndex(1);
    if (period === "custom" && batch.created && !remaining.some(o => o.date >= range[0] && o.date <= range[1]))
      setPeriod("latest");
    close();
  }
  function select(key: keyof Filters, label: string, options: readonly string[]) {
    return (
      <select className="sel" aria-label={label} data-filter={key} value={filters[key]}
        onChange={e => filter({ ...filters, [key]: e.target.value })}>
        <option value="">{label}</option>
        {options.map(option => <option key={option}>{option}</option>)}
      </select>
    );
  }
  async function save(value: unknown, message: string) {
    if (locked.current) return;
    const parsed = saleCommand.safeParse(value);
    if (!parsed.success) return notify.error("Periksa kembali tanggal, nama customer, jumlah, dan nominal pesanan.");
    locked.current = true;
    setBusy(true);
    try {
      const result = await saveSale(businessId, parsed.data);
      if (result.error) return notify.error(result.error);
      businessChanged("sales");
      const command = parsed.data;
      if (selection && command.kind !== "cancel") {
        filter({ ...filters, salesSource: "", salesState: command.order.state === "Selesai" ? "" : command.order.state });
      }
      setSelection(undefined);
      notify.success(message);
    } catch {
      notify.error("Penyimpanan belum dapat dikonfirmasi. Periksa daftar sebelum membuat pesanan baru.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function cancel(sale: Sale) {
    if (locked.current) return;
    confirm({
      title: "Batalkan pesanan?",
      description: `Pesanan ${sale.number} akan dibatalkan. Stok yang terpakai akan dikembalikan dan riwayat transaksi tetap tersimpan.`,
      actionLabel: "Batalkan Pesanan", destructive: true,
      run: () => save({ kind: "cancel", id: sale.id, version: sale.version }, "Pesanan dibatalkan dan stok disesuaikan."),
    });
  }
  function download() {
    downloadCsv("flocktow_penjualan.csv", salesCsv(rows));
    notify.info("CSV berhasil disiapkan untuk diunduh.");
  }
  return (
    <>
      <Shell sidebar={sidebar} sales={{ add, disabled: busy, low, unsent }}>
        <div className="grid kpis">
          <Kpi title="Total Revenue" value={money(revenue)} foot={`${rows.length} pesanan pada hasil filter`} icon="trending-up" color="lime" />
          <Kpi title="Total Modal / HPP" value={money(hpp)} foot="HPP saat transaksi tersimpan" icon="package" color="purple" />
          <Kpi title="Total Profit Kotor" value={money(profit)} foot="Revenue dikurangi HPP" icon="wallet" color="green" />
          <Kpi title="Margin Tertimbang" value={percent(profit, revenue)} foot="Profit kotor ÷ revenue" icon="activity" color="amber" />
        </div>
        <div className="card panel">
          <div className="toolbar">
            <input className="field" type="search" placeholder={placeholder} aria-label={placeholder} data-filter="salesSearch"
              value={filters.salesSearch} onChange={e => filter({ ...filters, salesSearch: e.target.value })} />
            {select("salesPlatform", "Semua platform", platforms)}
            {showFilters && select("salesSource", "Semua sumber", ["Smart Import", "Manual / CSV"])}
            {showFilters && select("salesState", "Semua status", ["Selesai", "Diproses", "Batal", "Retur", "Draft"])}
            {select("salesShip", "Semua pengiriman", [...shipping].reverse())}
            {select("salesPay", "Semua pembayaran", [...payments].reverse())}
            <button className="btn ghost" onClick={reset}>Reset</button>
            <span className="toolbar-spacer" />
            <button className="btn" title={imports ? "Impor ke penjualan bisnis Anda" : "Lihat contoh tanpa mengubah data bisnis"}
              onClick={() => imports ? open({ kind: "import" }) : preview("impor")}><Icon name="upload" size={14} /> Smart Import</button>
            <button className="btn" title={imports ? "Lihat riwayat impor bisnis Anda" : "Lihat contoh tanpa mengubah data bisnis"}
              onClick={() => imports ? open({ kind: "history" }) : preview("riwayat")}><Icon name="history" size={14} /> Riwayat Import</button>
            <button className="btn" onClick={download} disabled={["Draft", "Batal"].includes(filters.salesState)}><Icon name="download" size={14} /> Ekspor CSV</button>
          </div>
          <ImportSummary rows={rows} />
          <Table key={JSON.stringify([range, filters, page])} rows={rows.slice((page - 1) * 10, page * 10)}
            columns={salesColumns({ busy, open, cancel, save })} reset={reset} />
          <Pager total={rows.length} page={page} onPage={setIndex} />
          <p className="note">Transaksi mengikuti tanggal pesanan. Pesanan impor yang dibatalkan atau masih diproses tidak menambah omzet. Biaya efektif mencakup admin dan penyesuaian. Filter sumber hanya berlaku di halaman Penjualan.</p>
        </div>
      </Shell>
      {selection?.kind === "import" && imports && <SmartImport business={businessId} data={imports} products={products}
        close={close} csv={() => open({ kind: "csv" })} done={() => filter({ ...defaults, salesSource: "Smart Import" })} />}
      {selection?.kind === "history" && imports && <ImportHistory business={businessId} stores={imports.stores}
        close={close} smart={() => open({ kind: "import" })} done={afterUndo} />}
      {selection?.kind === "csv" && imports && <CsvDialog business={businessId} revision={imports.revision}
        products={products} orders={orders} close={close} done={() => filter({ ...defaults, salesSource: "Manual / CSV" })} />}
      {selection?.kind === "detail" && <OrderDetails sale={selection.sale} close={close} business={businessId} imports={imports}
        edit={() => { if (selection.sale.source === "manual") open({ kind: "edit", sale: selection.sale }); }} />}
      {(selection?.kind === "edit" || selection?.kind === "create") && (
        <OrderForm sale={selection.kind === "edit" ? selection.sale : undefined} products={products} busy={busy}
          close={close} save={save} cancel={cancel} />
      )}
    </>
  );
}
