import { useRef, useState, type FormEvent } from "react";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { Alert } from "@/components/ui/alert";
import { number } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { saveInventory } from "./actions";
import { businessChanged } from "@/components/business-refresh";
import { commandSchema, movementKinds, type StockProduct } from "./model";

export type Selection =
  | { kind: "create" | "scan" }
  | { kind: "detail" | "adjust" | "edit"; id: string };

export function Scanner({ products, open, close }: {
  products: StockProduct[]; open: (target: Selection) => void; close: () => void;
}) {
  const [value, setValue] = useState("");
  const [code, setCode] = useState<string>();
  const product = code ? products.find(p => p.barcode === code) : undefined;
  function simulate() {
    const first = products.find(p => p.barcode);
    if (!first) return notify.warning("Belum ada produk Supabase yang memiliki barcode.");
    setValue(first.barcode);
    setCode(first.barcode);
  }
  return (
    <Dialog title="Scan Barcode — Simulasi" close={close}>
      <div className="note-box">Demo mendukung scanner barcode USB yang mengetik kode lalu Enter. Kamera tidak terhubung.</div>
      <form onSubmit={e => { e.preventDefault(); setCode(value.trim()); }}>
        <div className="form-group" style={{ margin: "14px 0" }}>
          <label htmlFor="barcodeInput">Kode Barcode</label>
          <input className="field" id="barcodeInput" placeholder="Ketik / pindai barcode dan tekan Enter"
            autoComplete="off" value={value} onChange={e => setValue(e.target.value)} />
        </div>
        <div className="flex wrap" style={{ marginBottom: 16 }}>
          <button className="btn" type="submit"><Icon name="search" size={15} /> Cari</button>
          <button className="btn primary" type="button" onClick={simulate}><Icon name="scan-line" size={15} /> Simulasikan Scan</button>
        </div>
      </form>
      <div className="scanresult" id="scanResult" aria-live="polite">
        {code === undefined ? "Belum ada barcode dipindai." : product ? (
          <>
            <b>{product.name}</b>
            <p className="small muted">{`${product.sku} · ${product.variant} · ${number(product.stock)} unit tersedia`}</p>
            <div className="flex wrap" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => open({ kind: "detail", id: product.id })}>Detail Produk</button>
              <button className="btn primary" onClick={() => open({ kind: "adjust", id: product.id })}>Mutasi Stok</button>
            </div>
          </>
        ) : (
          <>
            <b>Barcode tidak dikenal</b>
            <p className="small muted">{`${code} tidak cocok dengan produk yang terdaftar.`}</p>
            <button className="btn primary" style={{ marginTop: 9 }} onClick={() => open({ kind: "create" })}>
              <Icon name="plus" size={14} /> Tambah Produk Baru
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}

function Field({ label, name, value, optional, readOnly, options }: {
  label: string; name: string; value: string | number; optional?: boolean; readOnly?: boolean; options?: readonly string[];
}) {
  const common = { id: `f_${name}`, name, required: !optional, defaultValue: value };
  const numeric = typeof value === "number";
  return (
    <div className="form-group">
      <label htmlFor={common.id}>{label}{!optional && " *"}</label>
      {options ? (
        <select className="sel" {...common}>{options.map(x => <option key={x}>{x}</option>)}</select>
      ) : (
        <input className="field" {...common} type={numeric ? "number" : "text"} readOnly={readOnly}
          inputMode={name === "barcode" ? "numeric" : undefined}
          min={numeric ? name === "qty" ? 1 : 0 : undefined}
          step={name === "price" || name === "cost" ? "0.01" : undefined} />
      )}
    </div>
  );
}

function MasterFields({ product: p, categories }: { product?: StockProduct; categories: string[] }) {
  const options = [...new Set([...categories, "Accessories", "T-Shirt", "Outerwear", "Pants", "Lainnya"])];
  return (
    <>
      <div className="form-grid">
        <Field label="SKU" name="sku" value={p?.sku ?? ""} />
        <Field label="Barcode" name="barcode" value={p?.barcode ?? ""} />
        <Field label="Nama Produk" name="name" value={p?.name ?? ""} />
        <Field label="Varian" name="variant" value={p?.variant ?? ""} optional />
        <Field label="Ukuran" name="size" value={p?.size ?? ""} optional />
        <Field label="Warna" name="color" value={p?.color ?? ""} optional />
        <Field label="Kategori" name="category" value={p?.category || "T-Shirt"} options={options} />
        <Field label="Lokasi Penyimpanan" name="location" value={p?.location || "Gudang A"} />
        <Field label={p ? "Stok Tersedia (ubah via Penyesuaian)" : "Stok Awal"} name="stock" value={p?.stock ?? 0} readOnly={!!p} />
        <Field label="Minimum Stok" name="minimum" value={p?.minimum ?? 10} />
        <Field label="HPP / Unit (Rp)" name="cost" value={p?.cost ?? 0} />
        <Field label="Harga Jual (Rp)" name="price" value={p?.price ?? 0} />
        <Field label="Status Produk" name="active" value={p && !p.active ? "Nonaktif" : "Aktif"} options={["Aktif", "Nonaktif"]} />
      </div>
      <p className="note" style={{ marginTop: 13 }}>Data master disimpan di Supabase. Ubah stok hanya melalui Mutasi Stok agar histori tercatat.</p>
    </>
  );
}

function AdjustmentFields({ product }: { product: StockProduct }) {
  return (
    <>
      <div className="note-box" style={{ marginBottom: 14 }}>
        {`${product.name} · ${product.sku}`}<br />Stok tersedia: <strong>{number(product.stock)} unit</strong>
      </div>
      <div className="form-grid">
        <Field label="Jenis Mutasi" name="type" options={movementKinds} value="Stok Masuk" />
        <Field label="Jumlah (unit)" name="qty" value={1} />
        <Field label="Alasan / Referensi" name="reason" value="Stok masuk dari pemasok" />
      </div>
    </>
  );
}

function command(data: FormData, product: StockProduct | undefined, adjusting: boolean) {
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const numeric = (name: string) => text(name) ? Number(text(name)) : NaN;
  if (adjusting) {
    return { kind: "adjust", id: product?.id, type: text("type"), qty: numeric("qty"), reason: text("reason") };
  }
  return {
    ...(product ? { kind: "edit", id: product.id } : { kind: "create", stock: numeric("stock") }),
    sku: text("sku"), barcode: text("barcode"), name: text("name"), variant: text("variant"),
    size: text("size"), color: text("color"), category: text("category"), location: text("location"),
    minimum: numeric("minimum"), cost: numeric("cost"), price: numeric("price"), active: text("active") === "Aktif",
  };
}

export function StockForm({ product, categories, adjusting, businessId, close }: {
  product?: StockProduct; categories: string[]; adjusting: boolean; businessId?: string; close: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const form = adjusting ? "adjustForm" : "productForm";
  const title = adjusting ? "Mutasi Stok" : product ? "Edit Produk" : "Tambah Produk";
  function cancel() { if (!locked.current) close(); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    setError("");
    if (!businessId) return setError("Data Stok hanya dapat ditinjau dalam demo lokal.");
    const data = new FormData(event.currentTarget);
    if (!adjusting && !product && data.get("active") !== "Aktif") {
      return setError("Buat produk sebagai Aktif terlebih dahulu; status dapat diubah setelahnya.");
    }
    const parsed = commandSchema.safeParse(command(data, product, adjusting));
    if (!parsed.success) {
      return setError(adjusting ? "Qty harus bilangan bulat positif dan alasan wajib diisi."
        : "Periksa kembali SKU, nama, lokasi, stok dan harga produk.");
    }
    locked.current = true;
    setBusy(true);
    try {
      const result = await saveInventory(businessId, parsed.data);
      if (!result.ok) return setError(result.message);
      close();
      businessChanged("stock");
      notify.success(result.message);
    } catch {
      setError("Penyimpanan belum dapat dikonfirmasi. Refresh Supabase dan periksa riwayat sebelum mengulang.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog title={title} close={cancel} footer={
      <>
        <button className="btn" type="button" onClick={cancel} disabled={busy}>Batal</button>
        <button className="btn primary" type="submit" form={form} disabled={busy}>
          {busy ? "Menyimpan ke Supabase..." : <><Icon name="check" size={15} /> Simpan</>}
        </button>
      </>
    }>
      <form id={form} onSubmit={submit} onChange={() => { if (error) setError(""); }}>
        {error && <Alert variant="destructive" style={{ marginBottom: 12 }}>{error}</Alert>}
        {adjusting && product ? <AdjustmentFields product={product} /> : <MasterFields product={product} categories={categories} />}
      </form>
    </Dialog>
  );
}
