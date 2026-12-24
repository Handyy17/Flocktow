import { useEffect, useState, type FormEvent } from "react";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { useWorkspace } from "@/components/workspace";
import { number } from "@/lib/format";
import { categories, methods, statuses, type Expense } from "./model";

export function ExpenseForm({ expense, busy, close, save }: {
  expense?: Expense; busy: boolean; close: () => void; save: (command: unknown) => Promise<void>;
}) {
  const { currentDay } = useWorkspace();
  const [request] = useState(() => crypto.randomUUID());
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview.url); };
  }, [preview]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    void save({ ...(expense ? { kind: "edit", id: expense.recordId, version: expense.version } : { kind: "create", request }),
      expense: { date: fields.get("date"), category: fields.get("category"), description: fields.get("description"),
        amount: Number(fields.get("amount")), status: fields.get("status"), method: fields.get("method") } });
  }
  function field(label: string, name: string, value: string | number, type = "text") {
    return <div className="form-group"><label htmlFor={`f_${name}`}>{label} *</label>
      <input className="field" id={`f_${name}`} name={name} defaultValue={value} type={type} required disabled={busy}
        min={type === "number" ? 0.01 : type === "date" ? "0001-01-01" : undefined}
        max={type === "number" ? 1e12 : type === "date" ? "9999-12-31" : undefined}
        step={type === "number" ? "0.01" : undefined} maxLength={type === "text" ? 500 : undefined} />
    </div>;
  }
  function select(label: string, name: string, value: string, options: readonly string[]) {
    return <div className="form-group"><label htmlFor={`f_${name}`}>{label} *</label>
      <select className="sel" id={`f_${name}`} name={name} defaultValue={value} required disabled={busy}>
        {options.map(option => <option key={option}>{option}</option>)}
      </select></div>;
  }
  return <Dialog title={expense ? "Edit Pengeluaran" : "Tambah Pengeluaran"} close={close} footer={<>
    <button className="btn" disabled={busy} onClick={close}>Batal</button>
    <button className="btn primary" type="submit" form="expenseForm" disabled={busy}><Icon name="check" size={15} /> {busy ? "Menyimpan…" : "Simpan"}</button>
  </>}>
    <form id="expenseForm" onSubmit={submit} aria-busy={busy}><div className="form-grid">
      {field("Tanggal Pengeluaran", "date", expense?.date ?? currentDay, "date")}
      {select("Kategori", "category", expense?.category ?? categories[0], categories)}
      {field("Deskripsi", "description", expense?.description ?? "")}
      {field("Nominal (Rp)", "amount", expense?.amount ?? 0, "number")}
      {select("Status Pembayaran", "status", expense?.status ?? statuses[0], statuses)}
      {select("Metode Pembayaran", "method", expense?.method ?? methods[0], methods)}
      <div className="form-group full"><label htmlFor="proofInput">Bukti Pembayaran (preview lokal)</label>
        <input className="field" id="proofInput" type="file" accept="image/*,.pdf" disabled={busy}
          onChange={e => {
            const file = e.target.files?.[0];
            setFile(file);
            setPreview(file?.type.startsWith("image/") ? { file, url: URL.createObjectURL(file) } : undefined);
          }} />
        <div id="proofPreview" className="note">{file ? <>
          <span>Preview lokal: {file.name} ({number(Math.ceil(file.size / 1024))} KB)</span>
          {/* A local object URL is never sent to an upload endpoint. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview?.file === file && <img src={preview.url} alt="Preview bukti pembayaran"
            style={{ display: "block", maxWidth: 250, maxHeight: 180, marginTop: 8, borderRadius: 8 }} />}
        </> : "Lampiran hanya ditampilkan di perangkat; tidak diunggah ke server."}</div>
      </div>
    </div></form>
  </Dialog>;
}
