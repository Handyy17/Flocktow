"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Heading } from "@/components/panels";
import { Shell } from "@/components/shell";
import { useWorkspace } from "@/components/workspace";
import { BusinessAlert } from "@/features/auth/business-alert";
import { downloadCsv } from "@/lib/csv";
import { notify } from "@/lib/notifications";
import type { Book } from "./book";
import { CashOverview, CashTable } from "./cash";
import { Profit } from "./profit";
import { cashCsv, cashTotals, defaults, filterCash, profitForRange, reportRange } from "./report";

export function FinanceNotice({ message }: { message: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <Shell finance={{}}><section className="card panel">
    <Heading title="Pemasukan & Pengeluaran" subtitle="Laporan keuangan bisnis aktif" />
    <BusinessAlert message={message} next="keuangan" />
    <button className="btn primary" style={{ marginTop: 15 }} disabled={busy} onClick={() => start(() => router.refresh())}>Coba Refresh Supabase</button>
  </section></Shell>;
}

export function Finance({ book }: { book: Book }) {
  const { currentDay, period, stats } = useWorkspace();
  const range = useMemo(() => reportRange(book, period, currentDay, stats.range), [book, period, currentDay, stats.range]);
  const [showProfit, setProfit] = useState(false);
  const router = useRouter();
  useEffect(() => {
    let frame = 0;
    const refresh = () => {
      cancelAnimationFrame(frame);
      if (document.visibilityState === "visible") frame = requestAnimationFrame(() => router.refresh());
    };
    const channels = [new BroadcastChannel("flocktow-assets"), new BroadcastChannel("flocktow-expenses")];
    for (const channel of channels) channel.onmessage = refresh;
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelAnimationFrame(frame);
      for (const channel of channels) channel.close();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  const periodKey = range.join(":");
  const [selection, setSelection] = useState({ periodKey, filters: defaults });
  const cash = useMemo(() => cashTotals(book.movements, range), [book, range]);
  const profit = useMemo(() => profitForRange(book, range), [book, range]);
  const categories = useMemo(() => [...new Set(cash.rows.map(m => m.category))].sort(), [cash]);
  const filters = selection.periodKey === periodKey && (!selection.filters.category || categories.includes(selection.filters.category))
    ? selection.filters : defaults;
  const visible = useMemo(() => filterCash(cash.rows, filters).reverse(), [cash, filters]);
  function exportCash() {
    const rows = showProfit ? cash.rows : [...visible].reverse();
    if (!rows.length) return notify.info("Belum ada mutasi kas untuk diekspor.");
    downloadCsv("flocktow_mutasi_kas.csv", cashCsv(rows));
    notify.info(`${rows.length} mutasi kas siap diunduh.`);
  }
  const warning = [book.pending && `${book.pending} referensi menunggu pesanan.`,
    book.incomplete && `${book.incomplete} pesanan belum memiliki rincian pencairan lengkap.`].filter(Boolean).join(" ");
  const exportHint = showProfit ? "Ekspor semua mutasi pada periode ini" : "Ekspor semua halaman sesuai filter mutasi";
  return <Shell finance={{ exportCash, exportHint, warning, profit: { net: profit.net / 100, range } }}>
    <div className="tabbar" role="group" aria-label="Laporan keuangan" style={{ marginBottom: 18 }}>
      <button className={!showProfit ? "active" : ""} aria-pressed={!showProfit} onClick={() => setProfit(false)}>Arus Kas</button>
      <button className={showProfit ? "active" : ""} aria-pressed={showProfit} onClick={() => setProfit(true)}>Profitabilitas</button>
    </div>
    {warning && <div role="status" className="note-box" style={{ marginBottom: 16 }}>
      Data marketplace belum lengkap. {warning}{" "}
      Periksa seluruh periode di Penjualan. Hanya dana dengan pesanan, tanggal dan nominal yang sesuai masuk ke arus kas.
    </div>}
    {showProfit ? <Profit book={book} range={range} result={profit} /> : <>
      <CashOverview cash={cash} />
      <CashTable key={periodKey} rows={visible} categories={categories} filters={filters}
        change={filters => setSelection({ periodKey, filters })} />
    </>}
  </Shell>;
}
