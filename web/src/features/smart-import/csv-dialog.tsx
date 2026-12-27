"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { businessChanged } from "@/components/business-refresh";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { Table } from "@/components/table";
import { Alert } from "@/components/ui/alert";
import { useWorkspace } from "@/components/workspace";
import { csv, downloadCsv } from "@/lib/csv";
import { notify } from "@/lib/notifications";
import type { StockProduct } from "../inventory/model";
import type { SalesRow } from "../sales/model";
import { autoMap, csvFields, validateCsv, type Mapping } from "./csv";
import { clean, type Worksheet } from "./detect";
import { readFile } from "./dialog";
import { ImportError } from "./error";
import { upload } from "./upload";

type Source = { sheet: Worksheet; mapping: Mapping };
export function CsvDialog({ business, revision, products, orders, close, done }: {
  business: string; revision: number; products: StockProduct[]; orders: SalesRow[]; close: () => void; done: () => void;
}) {
  const router = useRouter();
  const { currentDay, setDates, setPeriod } = useWorkspace();
  const worker = useRef<Worker | null>(null), session = useRef<string | null>(null), saving = useRef(false);
  const [source, setSource] = useState<Source>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const plan = useMemo(() => source && validateCsv(source.sheet, source.mapping, products, orders), [source, products, orders]);
  const dismiss = () => { if (!saving.current) close(); };
  useEffect(() => () => worker.current?.terminate(), []);

  function template() {
    const first = products.find(p => p.active);
    if (!first) return setError("Tambahkan produk aktif di Data Stok terlebih dahulu.");
    downloadCsv("flocktow_template_penjualan.csv", csv([csvFields.map(f => f[1]),
      ["ORD-CONTOH-001", currentDay, "Customer Contoh", "TikTok", first.sku, 1, first.price, 0, 0, "Belum Dikirim", "Lunas"]]));
  }
  async function load(file?: File) {
    if (busy) return;
    session.current = null;
    setSource(undefined);
    setError("");
    if (!file) return;
    if (!/\.csv$/i.test(file.name) || file.size > 4 * 1024 ** 2) return setError("Pilih CSV Flocktow maksimal 4 MB.");
    setBusy("Membaca CSV…");
    try {
      worker.current = new Worker(new URL("../../workers/import.worker.ts", import.meta.url), { type: "module" });
      const sheets = await readFile(worker.current, file);
      if (sheets.length !== 1) throw new ImportError("Gunakan satu file CSV Flocktow.");
      setSource({ sheet: sheets[0], mapping: autoMap(sheets[0].rows[0]) });
    } catch (e) {
      setError(e instanceof ImportError ? e.message : "File CSV tidak valid.");
    } finally {
      worker.current?.terminate();
      worker.current = null;
      setBusy("");
    }
  }
  async function commit() {
    if (saving.current || !source || !plan?.valid.length || plan.errors.length) return;
    saving.current = true;
    session.current ??= crypto.randomUUID();
    setError("");
    const id = notify.loading("Sedang menyimpan impor CSV…");
    try {
      const result = await upload({ business, revision, session: session.current }, [source.sheet.file], plan.valid, setBusy);
      if (result.recovered) router.refresh();
      businessChanged("sales");
      const dates = plan.valid.map(o => o.date).sort();
      setDates([dates[0], dates.at(-1)!]);
      setPeriod("custom");
      done();
      close();
      notify.success(`${plan.valid.length} pesanan CSV berhasil diimpor dan stok diperbarui.`, { id });
    } catch (e) {
      setError(e instanceof ImportError ? e.message : "Periksa status impor CSV.");
      notify.error("Penyimpanan impor CSV belum dapat dikonfirmasi.", { id });
    } finally { saving.current = false; setBusy(""); }
  }
  return <Dialog wide title="Impor Data Penjualan (CSV)" close={dismiss} footer={<>
    <button className="btn" onClick={dismiss} disabled={!!busy && !!source}>Batal</button>
    <button className="btn primary" id="importConfirm" disabled={!!busy || !plan?.valid.length || !!plan.errors.length}
      onClick={commit}>Konfirmasi Impor</button>
  </>}>
    <p className="note">Di Excel, pilih format CSV UTF-8. Gunakan satu baris per produk. Baris dengan nomor pesanan yang sama akan digabung. Setelah Anda konfirmasi, penjualan tersimpan di bisnis Anda dan stok berkurang sesuai jumlah yang terjual. Untuk laporan marketplace, gunakan Smart Import.</p>
    <div className="flex wrap" style={{ margin: "14px 0" }}>
      <button className="btn" onClick={template}><Icon name="download" size={14} /> Unduh Template CSV</button>
    </div>
    <div className="form-group"><label htmlFor="csvFile">File CSV</label>
      <input type="file" className="field" id="csvFile" accept=".csv,text/csv" disabled={!!busy}
        onChange={e => void load(e.currentTarget.files?.[0])} />
    </div>
    <div id="importPreview" style={{ marginTop: 15 }} className="note-box">
      {!source || !plan ? "Belum ada file dipilih." : <>
        <h3 style={{ marginBottom: 10 }}>Cocokkan kolom · {source.sheet.file}</h3>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 9 }}>
          {csvFields.map(([key, label], index) => <div className="form-group" key={key}>
            <label htmlFor={`csv-${key}`}>{`${label} ${index < 7 ? "*" : ""}`}</label>
            <select className="sel" id={`csv-${key}`} data-mapping={key} value={source.mapping[key]} disabled={!!busy}
              onChange={e => {
                session.current = null;
                setError("");
                setSource({ ...source, mapping: { ...source.mapping, [key]: Number(e.target.value) } });
              }}>
              <option value={-1}>Tidak dipakai</option>
              {Array.from(source.sheet.rows[0], (h, i) => <option key={i} value={i}>{clean(h) || `Kolom ${i + 1}`}</option>)}
            </select>
          </div>)}
        </div>
        <h3 className="sectiontitle">Pratinjau (5 baris pertama)</h3>
        <Table rows={source.sheet.rows.slice(1, 6).map((row, i) => ({ id: String(source.sheet.lines[i + 1]), row }))}
          columns={[{ label: "Baris", value: r => r.id }, ...csvFields.slice(0, 7).map(([key, label]) => ({
            label, value: ({ row }: { row: Worksheet["rows"][number] }) => row[source.mapping[key]] ?? "—",
          }))]} reset={() => setSource(undefined)} />
        <div className="note-box" style={{ marginTop: 10 }}>
          <strong>{plan.valid.length} pesanan sesuai dari {source.sheet.rows.length - 1} baris</strong><br />
          {plan.errors.length ? <span style={{ color: "var(--red)" }}>
            {plan.errors.slice(0, 8).map((text, i) => <Fragment key={i}>{text}<br /></Fragment>)}{plan.errors.length > 8 && "…"}
          </span> : "Data siap diimpor."}
        </div>
      </>}
    </div>
    {busy && <p role="status">{busy}</p>}
    {error && <Alert variant="destructive">{error}</Alert>}
  </Dialog>;
}
