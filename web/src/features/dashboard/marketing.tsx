"use client";

import { useState } from "react";
import {
  getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable, type ColumnDef,
} from "@tanstack/react-table";
import { Detail, DetailActions, Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { useWorkspace } from "@/components/workspace";
import { useConfirmation } from "@/components/confirm-dialog";
import { notify } from "@/lib/notifications";
import { dateFmt, money, number } from "@/lib/format";
import { CampaignForm } from "./campaign-form";
import { adPlatforms, campaignStates, sum, type Campaign } from "./model";

const roas = (revenue: number, spend: number) => spend ? `${(revenue / spend).toFixed(2)}×` : "—";
const dates = (c: Campaign) => `${dateFmt(c.start)} – ${dateFmt(c.end)}`;

function Status({ value }: { value: Campaign["status"] }) {
  return <span className={`badge ${value === "Ditunda" ? "neutral" : "success"}`}>{value}</span>;
}

function Insights({ campaigns }: { campaigns: Campaign[] }) {
  return (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", marginBottom: 15 }}>
      {adPlatforms.map(platform => {
        const items = campaigns.filter(c => c.platform === platform);
        const spend = sum(items, c => c.spend);
        const attributed = sum(items, c => c.attributedRevenue);
        return (
          <div key={platform} className="insight">
            <div className="between"><b>{platform}</b><span className="badge neutral">Demo</span></div>
            <p>{`Spend ${money(spend)} · Clicks ${number(sum(items, c => c.clicks))}`}</p>
            <p>{`Conversions ${number(sum(items, c => c.conversions))} · Revenue ${money(attributed)}`}</p>
            <div className="between" style={{ marginTop: 8 }}>
              <span className="tiny muted">ROAS</span><strong>{roas(attributed, spend)}</strong>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const columns: ColumnDef<Campaign>[] = [
  { accessorKey: "name", header: "Campaign" },
  { accessorKey: "platform", header: "Platform Iklan", filterFn: "equalsString" },
  { accessorKey: "start", header: "Periode" },
  { accessorKey: "status", header: "Status", filterFn: "equalsString" },
  { accessorKey: "spend", header: "Spend" },
  { accessorKey: "clicks", header: "Clicks" },
  { accessorKey: "conversions", header: "Conversions" },
  { accessorKey: "attributedRevenue", header: "Attributed Revenue" },
  { id: "roas", header: "ROAS", accessorFn: c => c.spend ? c.attributedRevenue / c.spend : 0 },
];

type Selection = { mode: "detail" | "edit" | "metrics"; campaign: Campaign } | { mode: "new" };

function CampaignTable({ select }: { select: (selection: Selection) => void }) {
  "use no memo"; // TanStack Table v8 mutates the table instance when filters change.
  const { stats, saveCampaigns } = useWorkspace();
  const confirm = useConfirmation();
  // eslint-disable-next-line react-hooks/incompatible-library -- Table stays in this non-memoized component.
  const table = useReactTable({
    data: stats.campaigns, columns, getRowId: c => c.id,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(), enableSortingRemoval: false, sortDescFirst: false,
  });
  const rows = table.getRowModel().rows;
  function remove(campaign: Campaign) {
    confirm({
      title: "Hapus campaign?",
      description: `Campaign ${campaign.name} dan metriknya akan dihapus dari data demo lokal.`,
      actionLabel: "Hapus Campaign", destructive: true,
      run: () => {
        if (saveCampaigns(current => current.filter(c => c.id !== campaign.id))) {
          notify.success("Campaign berhasil dihapus.");
        }
      },
    });
  }
  function filter(id: string, first: string, options: readonly string[]) {
    const column = table.getColumn(id);
    return (
      <select className="sel" aria-label={first} data-filter={id === "platform" ? "cmpPlatform" : "cmpStatus"}
        value={String(column?.getFilterValue() ?? "")} onChange={e => column?.setFilterValue(e.target.value)}>
        <option value="">{first}</option>
        {options.map(x => <option value={x} key={x}>{x}</option>)}
      </select>
    );
  }
  return (
    <>
      <div className="toolbar">
        {filter("platform", "Semua platform iklan", adPlatforms)}
        {filter("status", "Semua status", campaignStates)}
        <span className="tiny muted">{`${rows.length} campaign`}</span>
      </div>
      <div className="tablewrap">
        <table className="tbl">
          <thead>
            <tr>
              {table.getAllLeafColumns().map((column, i) => {
                const label = String(column.columnDef.header);
                const sort = () => {
                  if (rows.length < 2) return;
                  column.toggleSorting();
                };
                return (
                  <th key={column.id} className={i >= 4 ? "right" : ""} onClick={sort} tabIndex={0}
                    aria-sort={column.getIsSorted() === "asc" ? "ascending" : column.getIsSorted() === "desc" ? "descending" : "none"}
                    onKeyDown={e => {
                      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sort(); }
                    }}>{label}</th>
                );
              })}
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ original: c }) => (
              <tr key={c.id}>
                <td>
                  <button className="btn ghost" data-action="detail" onClick={() => select({ mode: "detail", campaign: c })}>{c.name}</button>
                </td>
                <td>{c.platform}</td><td>{dates(c)}</td><td><Status value={c.status} /></td>
                <td className="right num">{money(c.spend)}</td>
                <td className="right num">{number(c.clicks)}</td>
                <td className="right num">{number(c.conversions)}</td>
                <td className="right num">{money(c.attributedRevenue)}</td>
                <td className="right num"><b>{roas(c.attributedRevenue, c.spend)}</b></td>
                <td>
                  <div className="actions">
                    <button className="action" title="Detail" onClick={() => select({ mode: "detail", campaign: c })}><Icon name="eye" size={13} /></button>
                    <button className="action" title="Edit" onClick={() => select({ mode: "edit", campaign: c })}><Icon name="edit" size={13} /></button>
                     <button className="action" title="Hapus" onClick={() => remove(c)}><Icon name="trash" size={13} /></button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={10}>
                <div className="empty">
                  <strong>Data tidak ditemukan</strong><span>Belum ada data untuk filter ini</span>
                  <button className="btn" onClick={() => table.resetColumnFilters()}>Reset Filter</button>
                </div>
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function CampaignDetails({ campaign: c, edit, close }: { campaign: Campaign; edit: () => void; close: () => void }) {
  return (
    <Dialog drawer title={`Detail Campaign ${c.name}`} close={close}>
      <Detail label="Platform Iklan">{c.platform}</Detail>
      <Detail label="Periode">{dates(c)}</Detail>
      <Detail label="Status"><Status value={c.status} /></Detail>
      <Detail label="Spend">{money(c.spend)}</Detail>
      <Detail label="Clicks">{number(c.clicks)}</Detail>
      <Detail label="Conversions">{number(c.conversions)}</Detail>
      <Detail label="Attributed Revenue">{money(c.attributedRevenue)}</Detail>
      <Detail label="ROAS">{roas(c.attributedRevenue, c.spend)}</Detail>
      <Detail label="Referensi Pengeluaran">{c.expenseId || "Tidak terhubung"}</Detail>
      <div className="note-box" style={{ marginTop: 14 }}>Platform iklan adalah sumber belanja iklan; tidak harus sama dengan kanal penjualan. Attributed revenue bukan tambahan omzet.</div>
      <DetailActions edit={edit} close={close} />
    </Dialog>
  );
}

export function Marketing() {
  const { stats, data } = useWorkspace();
  const [selected, select] = useState<Selection>();
  const close = () => select(undefined);
  function inputMetrics() {
    const first = data.campaigns[0];
    if (first) select({ mode: "metrics", campaign: first });
    else notify.warning("Buat campaign dahulu.");
  }
  return (
    <section className="card panel" style={{ marginBottom: 18 }}>
      <div className="panel-head">
        <div>
          <h2>Ringkasan Marketing</h2>
          <p>Metrik input manual · platform iklan tidak harus sama dengan platform penjualan <span title="Attributed revenue hanya untuk menghitung ROAS, tidak menambah omzet bisnis">ⓘ</span></p>
        </div>
        <div className="flex wrap">
          <button className="btn" onClick={inputMetrics}>Input Metrik</button>
          <button className="btn primary" onClick={() => select({ mode: "new" })}><Icon name="plus" size={15} /> Tambah Campaign</button>
        </div>
      </div>
      <Insights campaigns={stats.campaigns} />
      <CampaignTable select={select} />
      <div className="summary-strip">* ROAS = attributed revenue ÷ spend. Belanja iklan yang sudah masuk pengeluaran operasional tidak dihitung ulang.</div>
      {selected && (selected.mode === "detail"
        ? <CampaignDetails campaign={selected.campaign} close={close} edit={() => select({ ...selected, mode: "edit" })} />
        : <CampaignForm campaign={selected.mode === "new" ? undefined : selected.campaign} metricsOnly={selected.mode === "metrics"} close={close} />
      )}
    </section>
  );
}
