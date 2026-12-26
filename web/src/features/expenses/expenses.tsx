"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dialog, Detail } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { Heading, Kpi } from "@/components/panels";
import { Shell } from "@/components/shell";
import { Pager, Table, type Column } from "@/components/table";
import { useWorkspace } from "@/components/workspace";
import { BusinessAlert } from "@/features/auth/business-alert";
import { useConfirmation } from "@/components/confirm-dialog";
import { notify } from "@/lib/notifications";
import { getRange } from "@/features/dashboard/model";
import { downloadCsv } from "@/lib/csv";
import { dateFmt, money, number } from "@/lib/format";
import { navigate } from "@/lib/navigation";
import { saveExpense } from "./actions";
import { ExpenseForm } from "./form";
import { categories, defaults, expenseCommand, expensesCsv, expenseSummary, filterExpenses, statuses,
  type Expense, type ExpensesData, type Filters } from "./model";

export function ExpensesNotice({ message }: { message: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <Shell expenses={{ disabled: true }}><section className="card panel">
    <Heading title="Operasional Supabase" subtitle="Pengeluaran bisnis aktif dan iklan hasil impor" />
    <BusinessAlert message={message} next="operasional" />
    <button className="btn primary" style={{ marginTop: 15 }} disabled={busy} onClick={() => start(() => router.refresh())}>Coba Refresh Supabase</button>
  </section></Shell>;
}
type Selection = { kind: "create" } | { kind: "edit" | "import"; expense: Expense };
const badge = (status: string) => <span className={`badge ${status === "Lunas" ? "success" : "warn"}`}>{status}</span>;

export function Expenses({ businessId, expenses }: ExpensesData) {
  const { currentDay, period, stats } = useWorkspace();
  const confirm = useConfirmation();
  const router = useRouter();
  const [filters, setFilters] = useState<Filters>(defaults);
  const [index, setIndex] = useState(1);
  const [selection, setSelection] = useState<Selection>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const range = getRange({ orders: [], expenses }, period, currentDay, stats.range);
  const all = filterExpenses(expenses, range);
  const rows = filterExpenses(expenses, range, filters);
  const summary = expenseSummary(all), filtered = expenseSummary(rows);
  const page = Math.min(index, Math.max(1, Math.ceil(rows.length / 10)));
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible" && !locked.current) router.refresh(); };
    const channel = new BroadcastChannel("flocktow-expenses");
    channel.onmessage = refresh;
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { channel.close(); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [router]);
  function filter(value: Filters) { setIndex(1); setFilters(value); }
  const reset = () => filter(defaults);
  const open = (value: Selection) => { if (!locked.current) setSelection(value); };
  const close = () => { if (!locked.current) setSelection(undefined); };
  async function save(value: unknown) {
    if (locked.current) return;
    const parsed = expenseCommand.safeParse(value);
    if (!parsed.success) return notify.error("Tanggal, deskripsi dan nominal positif wajib diisi dengan benar.");
    locked.current = true;
    setBusy(true);
    try {
      const result = await saveExpense(businessId, parsed.data);
      if (result.error) return notify.error(result.error);
      setSelection(undefined);
      notify.success(parsed.data.kind === "delete" ? "Pengeluaran berhasil dihapus." : "Pengeluaran berhasil disimpan.");
      const channel = new BroadcastChannel("flocktow-expenses");
      channel.postMessage("changed");
      channel.close();
    } catch { notify.error("Penyimpanan belum dapat dikonfirmasi. Muat ulang daftar sebelum membuat pengeluaran baru."); }
    finally { locked.current = false; setBusy(false); }
  }
  function remove(expense: Expense) {
    if (locked.current || expense.source !== "manual") return;
    confirm({
      title: "Hapus pengeluaran?",
      description: `Pengeluaran ${expense.number} akan dihapus dari daftar. Catatan perubahan tetap disimpan.`,
      actionLabel: "Hapus Pengeluaran", destructive: true,
      run: () => save({ kind: "delete", id: expense.recordId, version: expense.version }),
    });
  }
  const columns: Column<Expense>[] = [
    { label: "Tanggal", value: e => e.date, render: e => dateFmt(e.date) },
    { label: "Kategori", value: e => e.category },
    { label: "Deskripsi", value: e => e.description, render: e => <><strong>{e.description}</strong><br /><small className="muted">{`${e.number} · ${e.method}`}</small></> },
    { label: "Status", value: e => e.status, render: e => badge(e.status) },
    { label: "Nominal", right: true, className: "right num", value: e => e.amount, render: e => money(e.amount) },
    { label: "Aksi", value: () => "", render: e => <div className="actions">{e.source === "manual" ? <>
      <button className="action" title="Edit" aria-label={`Edit ${e.number}`} data-action="edit" disabled={busy} onClick={() => open({ kind: "edit", expense: e })}><Icon name="edit" size={13} /></button>
      <button className="action" title="Hapus" aria-label={`Hapus ${e.number}`} disabled={busy} onClick={() => remove(e)}><Icon name="trash" size={13} /></button>
    </> : <button className="action" title="Sumber Smart Import" aria-label={`Sumber ${e.number}`} onClick={() => open({ kind: "import", expense: e })}><Icon name="eye" size={13} /></button>}</div> },
  ];
  function select(key: "expCat" | "expStatus", label: string, options: readonly string[]) {
    return <select className="sel" data-filter={key} aria-label={label} value={filters[key]} onChange={e => filter({ ...filters, [key]: e.target.value })}>
      <option value="">{label}</option>{options.map(option => <option key={option}>{option}</option>)}
    </select>;
  }
  return <>
    <Shell expenses={{ add: () => open({ kind: "create" }), disabled: busy }}>
      <div className="grid kpis">
        <Kpi title="Total Pengeluaran" value={money(filtered.total)} foot="Pengeluaran operasional dalam filter" icon="receipt" color="lime" />
        <Kpi title="Kategori Terbesar" value={summary.byCategory[0].name} foot={money(summary.byCategory[0].total)} icon="activity" color="purple" />
        <Kpi title="Jumlah Entri" value={number(rows.length)} foot="Catatan pengeluaran" icon="file-text" color="green" />
        <Kpi title="Tagihan Belum Dibayar" value={money(summary.unpaid)} foot="Belum masuk kas keluar" icon="clock" color="amber" />
      </div>
      <div className="panels"><div className="card panel">
        <Heading title="Pengeluaran per Kategori" subtitle="Klik kategori untuk memfilter tabel" />
        {summary.byCategory.map((x, i) => <button className="bar-button" key={x.name} onClick={() => filter({ ...filters, expCat: x.name })}>
          <div className="bar-item"><div className="bar-head"><b>{x.name}</b><span>{money(x.total)}</span></div>
            <div className="bar-track"><div className="bar-fill" style={{ width: `${summary.byCategory[0].total ? x.total / summary.byCategory[0].total * 100 : 0}%`, background: i === 0 ? "var(--accent)" : "var(--purple)" }} /></div>
          </div></button>)}
      </div><div className="card panel"><Heading title="Status Pembayaran" subtitle="Ringkasan tagihan operasional" />
        {statuses.map(st => <div className="detail-row" key={st}><span>{badge(st)}</span><b>{money(st === "Lunas" ? summary.paid : summary.unpaid)}</b></div>)}
        <div className="note-box" style={{ marginTop: 18 }}>Pengeluaran yang belum dibayar memengaruhi laba rugi, namun belum menjadi arus kas keluar. Campaign iklan ditampilkan sebagai metrik marketing dan harus ditautkan ke pengeluaran bila hendak dicatat dalam beban.</div>
      </div></div>
      <section className="card panel"><Heading title="Daftar Pengeluaran" subtitle="Kelola pengeluaran dan metode pembayaran"><div className="flex wrap">
        <button className="btn" onClick={() => { downloadCsv("flocktow_operasional.csv", expensesCsv(rows)); notify.info("CSV berhasil disiapkan untuk diunduh."); }}><Icon name="download" size={14} /> Ekspor CSV</button>
      </div></Heading>
        <div className="toolbar"><input className="field" type="search" placeholder="Cari pengeluaran..." aria-label="Cari pengeluaran..." data-filter="expSearch"
          value={filters.expSearch} onChange={e => filter({ ...filters, expSearch: e.target.value })} />
          {select("expCat", "Semua kategori", categories)}{select("expStatus", "Semua status", statuses)}
          <button className="btn ghost" onClick={reset}>Reset</button>
        </div>
        <Table key={JSON.stringify([range, filters, page])} rows={rows.slice((page - 1) * 10, page * 10)} columns={columns} reset={reset} />
        <Pager total={rows.length} page={page} onPage={setIndex} />
      </section>
    </Shell>
    {(selection?.kind === "create" || selection?.kind === "edit") && <ExpenseForm expense={selection.kind === "edit" ? selection.expense : undefined} busy={busy} close={close} save={save} />}
    {selection?.kind === "import" && <Dialog title="Pengeluaran Smart Import" close={close}>
      <Detail label="Deskripsi">{selection.expense.description}</Detail><Detail label="Referensi">{selection.expense.number}</Detail>
      <Detail label="Tanggal">{dateFmt(selection.expense.date)}</Detail><Detail label="Nominal">{money(selection.expense.amount)}</Detail>
      <Detail label="Toko">{selection.expense.store}</Detail>
      <p className="note-box" style={{ marginTop: 14 }}>Iklan ini dibaca langsung dari laporan marketplace. Perbarui melalui Smart Import atau batalkan melalui Riwayat Import agar jejak impor tetap konsisten. Jangan catat ulang biaya yang sama secara manual.</p>
      <button className="btn primary" style={{ marginTop: 15 }} onClick={() => navigate("penjualan")}>Buka Penjualan</button>
    </Dialog>}
  </>;
}
