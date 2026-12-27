import { useState, type FormEvent } from "react";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { useWorkspace } from "@/components/workspace";
import { Alert } from "@/components/ui/alert";
import { platforms } from "@/features/dashboard/model";
import type { StockProduct } from "@/features/inventory/model";
import { money, percent } from "@/lib/format";
import { methods, payments, shipping, states, totals, type Sale } from "./model";

type Row = {
  key: string; productId: string; qty: string; price: string; cost: number; original?: Sale["items"][number];
};

function newRow(product: StockProduct): Row {
  return { key: crypto.randomUUID(), productId: product.id, qty: "1", price: String(product.price), cost: product.cost };
}

function Select({ label, name, options, value }: {
  label: string; name: string; options: readonly string[]; value: string;
}) {
  return (
    <div className="form-group">
      <label htmlFor={`f_${name}`}>{label} *</label>
      <select className="sel" id={`f_${name}`} name={name} defaultValue={value} required>
        {options.map(option => <option key={option}>{option}</option>)}
      </select>
    </div>
  );
}

function LineFields({ row, products, update, remove }: {
  row: Row; products: StockProduct[]; update: (change: Partial<Row>) => void; remove: () => void;
}) {
  function pick(id: string) {
    const product = products.find(p => p.id === id);
    if (!product) return;
    const original = row.original?.productId === id ? row.original : undefined;
    update({ productId: id, price: String(original?.price ?? product.price), cost: original?.expectedCost ?? product.cost });
  }
  return (
    <div className="order-item" data-line={row.key}>
      <div className="form-group">
        <label htmlFor={`product-${row.key}`}>Produk / Varian / SKU</label>
        <select className="sel" id={`product-${row.key}`} data-item="product" value={row.productId} onChange={e => pick(e.target.value)}>
          {products.filter(p => p.active || p.id === row.original?.productId).map(p => (
            <option key={p.id} value={p.id}>{`${p.name} · ${p.variant} (${p.sku}) · ${p.stock} stok${p.active ? "" : " · Nonaktif"}`}</option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor={`qty-${row.key}`}>Qty</label>
        <input className="field" id={`qty-${row.key}`} data-item="qty" type="number" min="1" required
          value={row.qty} onChange={e => update({ qty: e.target.value })} />
      </div>
      <div className="form-group">
        <label htmlFor={`price-${row.key}`}>Harga / Unit</label>
        <input className="field" id={`price-${row.key}`} data-item="price" type="number" min="0" step="0.01" required
          value={row.price} onChange={e => update({ price: e.target.value })} />
      </div>
      <div className="form-group">
        <label htmlFor={`cost-${row.key}`}>HPP / Unit</label>
        <input className="field" id={`cost-${row.key}`} data-item="cost" type="number" min="0" value={row.cost}
          readOnly title="HPP otomatis dari master saat produk dipilih" />
      </div>
      <button type="button" className="iconbtn" title="Hapus produk" aria-label="Hapus baris produk" onClick={remove}>
        <Icon name="x" size={15} />
      </button>
    </div>
  );
}

export function OrderForm({ sale, products, busy, close, save, cancel }: {
  sale?: Sale; products: StockProduct[]; busy: boolean; close: () => void;
  save: (input: unknown, message: string) => void; cancel: (sale: Sale) => void;
}) {
  const { currentDay } = useWorkspace();
  const [error, setError] = useState("");
  const first = products.find(p => p.active);
  // One key per open form, including a retry after a lost response.
  const [request] = useState(() => crypto.randomUUID());
  const [rows, setRows] = useState<Row[]>(() => sale ? sale.items.map(original => ({
    key: original.lineId, original, productId: original.productId, cost: original.expectedCost,
    qty: String(original.qty), price: String(original.price),
  })) : first ? [newRow(first)] : []);
  const [discount, setDiscount] = useState(String(sale?.discount ?? 0));
  const [fee, setFee] = useState(String(sale?.fee ?? 0));
  const basket = { discount: Number(discount), fee: Number(fee), items: rows.map(row => ({
    productId: row.productId, lineId: row.original?.productId === row.productId ? row.original.lineId : undefined,
    qty: Number(row.qty), price: Number(row.price), expectedCost: row.cost,
  })) };
  const preview = totals(basket);
  function remove(row: Row) {
    if (rows.length === 1) return setError("Pesanan harus memiliki minimal satu baris produk.");
    setError("");
    setRows(rows.filter(item => item !== row));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const fields = new FormData(event.currentTarget);
    if (sale && fields.get("state") === "Batal") return cancel(sale);
    if (preview.revenue < 0) return setError("Diskon tidak boleh melebihi subtotal, biaya tidak boleh negatif.");
    const order = { ...basket, date: fields.get("date"), customer: fields.get("customer"), platform: fields.get("platform"),
      state: fields.get("state"), shipStatus: fields.get("shipStatus"), payStatus: fields.get("payStatus"),
      method: fields.get("method"), notes: fields.get("notes") };
    const command = sale ? { kind: "edit", id: sale.id, version: sale.version } : { kind: "create", request };
    save({ ...command, order }, `Penjualan ${sale ? "diperbarui" : "ditambahkan"} dan stok disesuaikan.`);
  }
  return (
    <Dialog wide title={sale ? `Edit Penjualan — ${sale.number}` : "Tambah Penjualan"} close={close} footer={<>
      <button className="btn" type="button" onClick={close} disabled={busy}>Batal</button>
      <button className="btn primary" type="submit" form="orderForm" disabled={busy}><Icon name="check" size={15} /> Simpan</button>
    </>}>
      <form id="orderForm" onSubmit={submit} onChange={() => { if (error) setError(""); }} aria-busy={busy} inert={busy}>
        {error && <Alert variant="destructive" style={{ marginBottom: 12 }}>{error}</Alert>}
        <div className="form-grid">
          <div className="form-group"><label htmlFor="f_date">Tanggal *</label>
            <input id="f_date" className="field" name="date" type="date" required defaultValue={sale?.date ?? currentDay} /></div>
          <div className="form-group"><label htmlFor="f_customer">Nama Customer *</label>
            <input id="f_customer" className="field" name="customer" required maxLength={250} defaultValue={sale?.customer} /></div>
          <Select label="Platform Penjualan" name="platform" options={platforms} value={sale?.platform ?? platforms[0]} />
          <Select label="Status Transaksi" name="state" options={states} value={sale?.state ?? "Selesai"} />
          <Select label="Status Pengiriman" name="shipStatus" options={shipping} value={sale?.shipStatus ?? "Belum Dikirim"} />
          <Select label="Status Pembayaran" name="payStatus" options={payments} value={sale?.payStatus ?? "Lunas"} />
          <Select label="Metode Pembayaran" name="method" options={methods} value={sale?.method ?? methods[0]} />
          <div className="form-group"><label htmlFor="orderNumber">Nomor Order</label>
            <input className="field" id="orderNumber" name="orderNumber" value={sale?.number ?? "Otomatis saat simpan"} readOnly={!!sale} disabled={!sale} />
          </div>
        </div>
        <div className="section-header" style={{ marginTop: 22 }}>
          <h3>Produk dalam Pesanan</h3>
          <button className="btn" type="button" disabled={!first || rows.length >= 100} onClick={() => first && setRows([...rows, newRow(first)])}>
            <Icon name="plus" size={14} /> Tambah Baris
          </button>
        </div>
        <div id="orderLines">{rows.map(row => <LineFields key={row.key} row={row} products={products} remove={() => remove(row)}
          update={change => setRows(rows.map(item => item === row ? { ...row, ...change } : item))} />)}</div>
        <div className="form-grid" style={{ marginTop: 13 }}>
          <div className="form-group"><label htmlFor="f_discount">Diskon Order (Rp) *</label>
            <input className="field" id="f_discount" name="discount" type="number" required min="0" step="0.01" value={discount}
              onChange={e => setDiscount(e.target.value)} /></div>
          <div className="form-group"><label htmlFor="f_fee">Biaya Platform (Rp) *</label>
            <input className="field" id="f_fee" name="fee" type="number" required min="0" step="0.01" value={fee}
              onChange={e => setFee(e.target.value)} /></div>
          <div className="form-group full"><label htmlFor="f_notes">Catatan Pesanan</label>
            <textarea className="field" id="f_notes" name="notes" maxLength={4000} defaultValue={sale?.notes} /></div>
        </div>
        <div id="orderPreview" className="order-total">
          <div><small>Subtotal</small><strong>{money(preview.subtotal)}</strong></div>
          <div><small>Revenue setelah diskon</small><strong>{money(preview.revenue)}</strong></div>
          <div><small>HPP</small><strong>{money(preview.hpp)}</strong></div>
          <div><small>Profit kotor / Margin</small><strong>{money(preview.profit)}<br />{percent(preview.profit, preview.revenue)}</strong></div>
          <div className="tiny muted" style={{ gridColumn: "1/-1" }}>Biaya platform {money(basket.fee)} dipotong dalam laba bersih, bukan HPP.</div>
        </div>
        <p className="note" style={{ marginTop: 10 }}>Stok hanya berkurang satu kali untuk order Selesai. Draft/Batal tidak diakui sebagai revenue. HPP per unit dibekukan pada transaksi.</p>
      </form>
    </Dialog>
  );
}
