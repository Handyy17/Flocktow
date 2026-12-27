import { useState } from "react";
import { businessChanged } from "@/components/business-refresh";
import { Detail, DetailActions, Dialog } from "@/components/dialog";
import { dateFmt, money, percent } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { correctReturn } from "../smart-import/actions";
import { titles } from "../smart-import/detect";
import { costs, type ImportData } from "../smart-import/schema";
import { lineSubtotal, totals, type ImportedSale, type SalesRow } from "./model";

function Badge({ text }: { text: string }) {
  const color = text === "Batal" ? "danger" : text === "Draft" || text.startsWith("Belum") ? "warn"
    : text === "Diproses" || text === "Retur" ? "neutral" : "success";
  return <span className={`badge ${color}`}>{text}</span>;
}

function ImportDetails({ sale, business, imports, close }: {
  sale: ImportedSale; business: string; imports: ImportData; close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const f = sale.finance;
  async function correct(form: FormData) {
    setBusy(true);
    try {
      const { error } = await correctReturn({ business, revision: imports.revision, store: sale.store, ref: sale.ref,
        units: form.getAll("units").map(Number) });
      if (error) return notify.error(error);
      businessChanged("sales");
      close();
      notify.success("HPP retur diperbarui tanpa mengubah stok fisik.");
    } catch {
      notify.error("Periksa kembali koreksi retur di Penjualan.");
    } finally { setBusy(false); }
  }
  return <>
    <h3 className="sectiontitle">Smart Import · {sale.ref}</h3>
    <Detail label="Toko">{imports.stores.find(s => s.id === sale.store)?.name}</Detail>
    <Detail label="Status sumber">{sale.original}</Detail>
    <Detail label="Tanggal selesai">{sale.completed ? dateFmt(sale.completed) : "—"}</Detail>
    <Detail label="Refund bersih">{money(f.refund)}</Detail>
    {costs.filter(k => f.breakdown[k]).map(k => <Detail key={k} label={titles[k]}>{money(f.breakdown[k])}</Detail>)}
    <Detail label="Penyesuaian">{money(f.adj)}</Detail>
    <Detail label="Selisih biaya lain bersih">{money(f.other)}</Detail>
    <Detail label="Potongan iklan terpisah">{money(f.topup)}</Detail>
    <Detail label="Dana marketplace">{f.net === null ? "Belum tersedia" : money(f.net)}</Detail>
    <Detail label="Pencairan / koreksi terakhir">{f.release ? dateFmt(f.release) : "—"}</Detail>
    <Detail label="Setelah HPP dan biaya">{money(f.profit)}</Detail>
    {f.returns.map(r => <Detail key={r.sku} label={`Retur ${r.sku}`}>{r.status} · {r.reason}</Detail>)}
    {f.recognized && (f.refund > 0 || f.returns.length > 0 || sale.items.some(i => i.restocked)) && <>
      <h3 className="sectiontitle">Koreksi HPP retur</h3>
      <p className="note">Masukkan jumlah unit yang sudah kembali dan dapat dijual lagi. HPP dikurangi untuk unit tersebut. Stok fisik tetap.</p>
      <form action={correct}>
        {sale.items.map((i,j) => <label className="detail-row" key={i.lineId}><span>{i.sku} · maks. {i.qty}</span>
          <input className="field" style={{ width: 96 }} id={`siReturn${j}`} type="number" required min={0}
            max={i.qty} name="units" defaultValue={i.restocked} /></label>)}
        <button className="btn" disabled={busy}>Simpan koreksi HPP</button>
      </form>
    </>}
    <p className="note">Riwayat marketplace tidak mengubah stok. Perbarui detail dengan mengimpor ulang laporan.</p>
  </>;
}

export function OrderDetails({ sale, edit, close, business, imports }: {
  sale: SalesRow; edit: () => void; close: () => void; business: string; imports?: ImportData;
}) {
  const { subtotal, revenue, hpp, profit } = totals(sale);
  return (
    <Dialog drawer title={`Detail Pesanan ${sale.number}`} close={close}>
      <Detail label="Tanggal">{dateFmt(sale.date)}</Detail>
      <Detail label="Customer">{sale.customer}</Detail>
      <Detail label="Platform">{sale.platform}</Detail>
      <Detail label="Status transaksi"><Badge text={sale.state} /></Detail>
      <Detail label="Pengiriman"><Badge text={sale.shipStatus} /></Detail>
      <Detail label="Pembayaran"><Badge text={sale.payStatus} /></Detail>
      <Detail label="Metode">{sale.method}</Detail>
      <h3 className="sectiontitle">Item Produk</h3>
      {sale.items.map(i => (
        <div key={i.lineId} className="detail-row">
          <span><strong>{i.name}</strong><br /><small>{`${i.sku} · ${i.variant} · ${i.qty} unit`}</small><br />
            <small className="muted">{`Harga ${money(i.price)} · HPP ${money(i.expectedCost)}/unit`}</small></span>
          <b>{money("total" in i ? i.total : lineSubtotal(i))}</b>
        </div>
      ))}
      <h3 className="sectiontitle">Ringkasan Keuangan</h3>
      {(sale.source === "marketplace" ? !sale.finance.recognized : sale.state !== "Selesai") &&
        <p className="note">Simulasi pesanan {sale.state}. Tidak dihitung dalam omzet atau HPP.</p>}
      <Detail label="Subtotal">{money(subtotal)}</Detail>
      <Detail label="Diskon">{`− ${money(sale.discount)}`}</Detail>
      <Detail label="Revenue">{money(revenue)}</Detail>
      <Detail label="Total HPP">{`− ${money(hpp)}`}</Detail>
      <Detail label="Profit kotor">{money(profit)}</Detail>
      <Detail label="Margin">{percent(profit, revenue)}</Detail>
      <Detail label="Biaya platform">{`${sale.fee < 0 ? "+" : "−"} ${money(Math.abs(sale.fee))}`}</Detail>
      {sale.source === "marketplace" && imports && <ImportDetails sale={sale} business={business} imports={imports} close={close} />}
      <Detail label="Catatan">{sale.notes || "—"}</Detail>
      {sale.source === "flocktow_csv" && <p className="note">Untuk membatalkan penjualan CSV dan mengembalikan stok, buka Riwayat Import → Undo Import.</p>}
      {sale.source !== "manual" || sale.state === "Batal" ? <button className="btn" onClick={close}>Tutup</button> : <DetailActions edit={edit} close={close} />}
    </Dialog>
  );
}
