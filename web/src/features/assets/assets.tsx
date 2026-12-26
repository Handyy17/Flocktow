"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
import { saveAsset } from "./actions";
import { annualDepreciation, bookValue } from "./depreciation";
import { AssetDetail, PeriodDetail } from "./detail";
import { AssetForm } from "./form";
import { assetCode, assetCommand, assetSummary, assetsCsv, categories, defaults, filterAssets, statuses,
  type Asset, type AssetsData } from "./model";

export function AssetsNotice({ message }: { message: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <Shell assets={{ disabled: true }}><section className="card panel">
    <Heading title="Investasi & Aset Supabase" subtitle="Daftar aset bisnis aktif" />
    <BusinessAlert message={message} next="investasi" />
    <button className="btn primary" style={{ marginTop: 15 }} disabled={busy} onClick={() => start(() => router.refresh())}>Coba Refresh Supabase</button>
  </section></Shell>;
}

type Selection = { kind: "create" | "period" } | { kind: "edit" | "detail"; asset: Asset };
const currency = (label: string, value: (a: Asset) => number): Column<Asset> => ({
  label, value, right: true, className: "right num", render: a => money(value(a)),
});

export function Assets({ businessId, assets }: AssetsData) {
  const { currentDay, period, stats } = useWorkspace();
  const confirm = useConfirmation();
  const router = useRouter();
  const [filters, setFilters] = useState(defaults);
  const [index, setIndex] = useState(1);
  const [selection, setSelection] = useState<Selection>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const range = useMemo(() => getRange({ purchases: assets }, period, currentDay, stats.range), [assets, period, currentDay, stats.range]);
  const summary = useMemo(() => assetSummary(assets, currentDay), [assets, currentDay]);
  const rows = useMemo(() => filterAssets(assets, range, filters), [assets, range, filters]);
  const page = Math.min(index, Math.max(1, Math.ceil(rows.length / 10)));

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible" && !locked.current) router.refresh(); };
    const channel = new BroadcastChannel("flocktow-assets");
    channel.onmessage = refresh;
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { channel.close(); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [router]);

  const filter = (value: typeof defaults) => { setIndex(1); setFilters(value); };
  const reset = () => filter(defaults);
  const open = (value?: Selection) => { if (!locked.current) setSelection(value); };
  const close = () => open();
  const add = () => open({ kind: "create" });
  async function save(value: unknown) {
    if (locked.current) return;
    const parsed = assetCommand.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return notify.error(issue.code === "custom" ? issue.message : "Periksa nama, lokasi, tanggal, nilai aset dan umur manfaat (0,1–100 tahun).");
    }
    locked.current = true;
    setBusy(true);
    try {
      const result = await saveAsset(businessId, parsed.data);
      if (result.error) return notify.error(result.error);
      setSelection(undefined);
      notify.success(parsed.data.kind === "delete" ? "Aset berhasil dihapus." : "Aset berhasil disimpan.");
      const channel = new BroadcastChannel("flocktow-assets");
      channel.postMessage("changed");
      channel.close();
    } catch { notify.error("Penyimpanan belum dapat dikonfirmasi. Periksa daftar atau coba lagi dengan formulir yang sama."); }
    finally { locked.current = false; setBusy(false); }
  }
  function remove(asset: Asset) {
    if (locked.current) return;
    confirm({
      title: "Hapus aset?",
      description: `Aset ${asset.name} akan dihapus dari daftar. Riwayat perubahan tetap disimpan.`,
      actionLabel: "Hapus Aset", destructive: true,
      run: () => save({ kind: "delete", id: asset.id, version: asset.version, request: crypto.randomUUID() }),
    });
  }
  const columns: Column<Asset>[] = [
    { label: "Tanggal", value: a => a.date, render: a => dateFmt(a.date) },
    { label: "Nama Aset", value: a => a.name, render: a => <><b>{a.name}</b><br /><small className="muted">{assetCode(a)}</small></> },
    { label: "Kategori", value: a => a.category }, { label: "Lokasi", value: a => a.location },
    currency("Harga Beli", a => a.cost), currency("Nilai Residu", a => a.residual),
    { label: "Lifespan", right: true, value: a => a.life, render: a => `${number(a.life)} thn` },
    currency("Depresiasi / Thn", annualDepreciation), currency("Nilai Buku", a => bookValue(a, currentDay)),
    { label: "Status", value: a => a.status, render: a => <span className={`badge ${a.status === "Aktif" ? "success" : "danger"}`}>{a.status}</span> },
    { label: "Aksi", value: () => "", render: asset => <div className="actions">
      <button className="action" title="Detail" aria-label={`Detail ${assetCode(asset)}`} disabled={busy} onClick={() => open({ kind: "detail", asset })}><Icon name="eye" size={13} /></button>
      <button className="action" title="Edit" aria-label={`Edit ${assetCode(asset)}`} disabled={busy} onClick={() => open({ kind: "edit", asset })}><Icon name="edit" size={13} /></button>
      <button className="action" title="Hapus" aria-label={`Hapus ${assetCode(asset)}`} disabled={busy} onClick={() => remove(asset)}><Icon name="trash" size={13} /></button>
    </div> },
  ];
  function select(key: "assetCat" | "assetStatus", label: string, options: readonly string[]) {
    return <select className="sel" data-filter={key} aria-label={label} value={filters[key]} onChange={e => filter({ ...filters, [key]: e.target.value })}>
      <option value="">{label}</option>{options.map(option => <option key={option}>{option}</option>)}
    </select>;
  }
  return <>
    <Shell assets={{ add, disabled: busy }}>
      <div className="grid kpis">
        <Kpi title="Total Investasi Aset" value={money(summary.cost)} foot="Total harga perolehan aset aktif" icon="pie-chart" color="lime" />
        <Kpi title="Depresiasi / Tahun" value={money(summary.annual)} foot="Metode garis lurus" icon="activity" color="purple"
          action={{ label: "Lihat penyusutan periode", open: () => open({ kind: "period" }) }} />
        <Kpi title="Jumlah Aset Aktif" value={number(summary.count)} foot="Aset berstatus aktif" icon="package" color="green" />
        <Kpi title="Nilai Buku Saat Ini" value={money(summary.book)} foot="Tidak kurang dari nilai residu" icon="wallet" color="amber" />
      </div>
      <section className="card panel"><Heading title="Daftar Investasi & Aset" subtitle="Investasi dicatat terpisah dari pengeluaran operasional"><div className="flex wrap">
        <button className="btn" onClick={() => { downloadCsv("flocktow_aset.csv", assetsCsv(rows, currentDay)); notify.info("CSV berhasil disiapkan untuk diunduh."); }}><Icon name="download" size={14} /> Ekspor CSV</button>
      </div></Heading>
        <div className="toolbar"><input className="field" type="search" placeholder="Cari aset atau lokasi..." aria-label="Cari aset atau lokasi..." data-filter="assetSearch"
          value={filters.assetSearch} onChange={e => filter({ ...filters, assetSearch: e.target.value })} />
          {select("assetCat", "Semua kategori", categories)}{select("assetStatus", "Semua status", statuses)}
          <button className="btn ghost" onClick={reset}>Reset</button>
        </div>
        <Table key={JSON.stringify([range, filters, page])} columns={columns} rows={rows.slice((page - 1) * 10, page * 10)} reset={reset} />
        <Pager total={rows.length} page={page} onPage={setIndex} />
        <div className="note-box" style={{ marginTop: 15 }}>Harga beli aset dicatat sebagai arus kas investasi, bukan beban operasional sekaligus. Laba periode hanya memperhitungkan depresiasi selama aset digunakan.</div>
      </section>
    </Shell>
    {(selection?.kind === "create" || selection?.kind === "edit") && <AssetForm asset={selection.kind === "edit" ? selection.asset : undefined} busy={busy} close={close} save={save} />}
    {selection?.kind === "detail" && <AssetDetail asset={selection.asset} close={close} edit={() => open({ kind: "edit", asset: selection.asset })} />}
    {selection?.kind === "period" && <PeriodDetail assets={assets} range={range} close={close} />}
  </>;
}
