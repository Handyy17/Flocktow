import { Detail, DetailActions, Dialog } from "@/components/dialog";
import { dateFmt, money, percent } from "@/lib/format";
import { lineSubtotal, totals, type Sale } from "./model";

function Badge({ text }: { text: string }) {
  const color = text === "Batal" ? "danger" : text === "Draft" || text.startsWith("Belum") ? "warn" : "success";
  return <span className={`badge ${color}`}>{text}</span>;
}

export function OrderDetails({ sale, edit, close }: { sale: Sale; edit: () => void; close: () => void }) {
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
          <b>{money(lineSubtotal(i))}</b>
        </div>
      ))}
      <h3 className="sectiontitle">Ringkasan Keuangan</h3>
      {sale.state !== "Selesai" && <p className="note">Simulasi pesanan {sale.state}. Tidak dihitung dalam omzet atau HPP.</p>}
      <Detail label="Subtotal">{money(subtotal)}</Detail>
      <Detail label="Diskon">{`− ${money(sale.discount)}`}</Detail>
      <Detail label="Revenue">{money(revenue)}</Detail>
      <Detail label="Total HPP">{`− ${money(hpp)}`}</Detail>
      <Detail label="Profit kotor">{money(profit)}</Detail>
      <Detail label="Margin">{percent(profit, revenue)}</Detail>
      <Detail label="Biaya platform">{`− ${money(sale.fee)}`}</Detail>
      <Detail label="Catatan">{sale.notes || "—"}</Detail>
      {sale.state === "Batal" ? <button className="btn" onClick={close}>Tutup</button> : <DetailActions edit={edit} close={close} />}
    </Dialog>
  );
}
