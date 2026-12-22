import { Fragment } from "react";
import { Icon } from "@/components/icon";
import type { Column } from "@/components/table";
import { dateFmt, money, percent } from "@/lib/format";
import { orderInput, payments, shipping, totals, type Sale, type SaleCommand } from "./model";

export type Selection = { kind: "create" } | { kind: "edit" | "detail"; sale: Sale };

export function salesColumns({ busy, open, cancel, save }: {
  busy: boolean; open: (target: Selection) => void; cancel: (sale: Sale) => void;
  save: (command: SaleCommand, message: string) => void;
}): Column<Sale>[] {
  function status(sale: Sale, field: "shipStatus" | "payStatus") {
    const ship = field === "shipStatus";
    return (
      <select className="sel" data-order-select={field} data-id={sale.number} value={sale[field]} disabled={busy || sale.state === "Batal"}
        aria-label={ship ? "Status pengiriman" : "Status pembayaran"} onChange={e => {
          const order = { ...orderInput(sale), [field]: e.target.value };
          save({ kind: "edit", id: sale.id, version: sale.version, order }, "Status order diperbarui tanpa mutasi stok tambahan.");
        }}>
        {(ship ? [...shipping] : [...payments]).reverse().map(option => <option key={option}>{option}</option>)}
      </select>
    );
  }
  const detail = (sale: Sale) => open({ kind: "detail", sale });
  const numeric = { right: true, className: "right num" };
  return [
    { label: "No Order", value: o => o.number, render: o => (
      <button className="btn ghost" data-action="detail" data-id={o.number} onClick={() => detail(o)}>{o.number}</button>
    ) },
    { label: "Tanggal", value: o => o.date, render: o => dateFmt(o.date) },
    { label: "Customer", value: o => o.customer },
    { label: "Platform", value: o => o.platform, render: o => <span className="badge neutral">{o.platform}</span> },
    { label: "Produk & Varian", value: o => o.items.map(i => i.name).join(" "), render: o => o.items.map((i, index) => (
      <Fragment key={i.lineId}>
        {index > 0 && <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "5px 0" }} />}
        {i.name} <span className="muted">{i.variant}</span><br /><small className="muted">{i.sku}</small>
      </Fragment>
    )) },
    { label: "Qty", right: true, value: o => totals(o).qty },
    { label: "Pengiriman", value: o => o.shipStatus, render: o => status(o, "shipStatus") },
    { label: "Pembayaran", value: o => o.payStatus, render: o => status(o, "payStatus") },
    { label: "Harga / Unit", ...numeric, value: o => o.items.length === 1 ? o.items[0].price : "Multi-item",
      render: o => o.items.length === 1 ? money(o.items[0].price) : "Multi-item" },
    { label: "Revenue", ...numeric, value: o => totals(o).revenue, render: o => money(totals(o).revenue) },
    { label: "Total HPP", ...numeric, value: o => totals(o).hpp, render: o => money(totals(o).hpp) },
    { label: "Profit Kotor", ...numeric, value: o => totals(o).profit, render: o => money(totals(o).profit) },
    { label: "Margin", right: true, value: o => totals(o).profit / (totals(o).revenue || 1),
      render: o => percent(totals(o).profit, totals(o).revenue) },
    { label: "Aksi", value: o => o.id, render: sale => (
      <div className="actions">
        <button className="action" title="Detail" onClick={() => detail(sale)}><Icon name="eye" size={13} /></button>
        {sale.state !== "Batal" && <>
          <button className="action" title="Edit" onClick={() => open({ kind: "edit", sale })}><Icon name="edit" size={13} /></button>
          <button className="action" title="Batalkan pesanan" disabled={busy} onClick={() => cancel(sale)}><Icon name="trash" size={13} /></button>
        </>}
      </div>
    ) },
  ];
}
