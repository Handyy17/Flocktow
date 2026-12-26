import { useState, type FormEvent } from "react";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { useWorkspace } from "@/components/workspace";
import { categories, statuses, type Asset } from "./model";

export function AssetForm({ asset, busy, close, save }: {
  asset?: Asset; busy: boolean; close: () => void; save: (command: unknown) => Promise<void>;
}) {
  const { currentDay } = useWorkspace();
  const [request] = useState(() => crypto.randomUUID());
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    void save({ request, ...(asset ? { kind: "edit", id: asset.id, version: asset.version } : { kind: "create" }),
      asset: { date: fields.get("date"), name: fields.get("name"), category: fields.get("category"), location: fields.get("location"),
        cost: Number(fields.get("cost")), residual: Number(fields.get("residual")), life: Number(fields.get("life")), status: fields.get("status") } });
  }
  function field(label: string, name: "date" | "name" | "location" | "cost" | "residual" | "life", fallback: string | number) {
    const numeric = typeof fallback === "number";
    return <div className="form-group"><label htmlFor={`f_${name}`}>{label} *</label>
      <input className="field" id={`f_${name}`} name={name} defaultValue={asset?.[name] ?? fallback} required disabled={busy}
        type={numeric ? "number" : name === "date" ? "date" : "text"}
        min={name === "life" ? 0.1 : name === "cost" ? 1 : name === "residual" ? 0 : name === "date" ? "0001-01-01" : undefined}
        max={name === "life" ? 100 : numeric ? 1e12 : name === "date" ? "9999-12-31" : undefined}
        step={name === "life" ? 0.1 : numeric ? 0.01 : undefined} maxLength={numeric ? undefined : 200} />
    </div>;
  }
  function select(label: string, name: "category" | "status", options: readonly string[]) {
    return <div className="form-group"><label htmlFor={`f_${name}`}>{label} *</label>
      <select className="sel" id={`f_${name}`} name={name} defaultValue={asset?.[name] ?? options[0]} required disabled={busy}>
        {options.map(option => <option key={option}>{option}</option>)}
      </select></div>;
  }
  return <Dialog title={asset ? "Edit Aset" : "Tambah Aset"} close={close} footer={<>
    <button className="btn" disabled={busy} onClick={close}>Batal</button>
    <button className="btn primary" type="submit" form="assetForm" disabled={busy}><Icon name="check" size={15} /> {busy ? "Menyimpan…" : "Simpan"}</button>
  </>}>
    <form id="assetForm" onSubmit={submit} aria-busy={busy}><div className="form-grid">
      {field("Tanggal Pembelian", "date", currentDay)}{field("Nama Aset", "name", "")}
      {select("Kategori", "category", categories)}{field("Lokasi", "location", "")}
      {field("Harga Perolehan (Rp)", "cost", 0)}{field("Nilai Residu (Rp)", "residual", 0)}
      {field("Lifespan (tahun)", "life", 3)}{select("Status Aset", "status", statuses)}
    </div><p className="note" style={{ marginTop: 15 }}>Depresiasi garis lurus = (harga perolehan − nilai residu) / umur manfaat.</p></form>
  </Dialog>;
}
