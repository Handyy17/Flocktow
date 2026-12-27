"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { businessChanged } from "@/components/business-refresh";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { Alert } from "@/components/ui/alert";
import { useWorkspace } from "@/components/workspace";
import { notify } from "@/lib/notifications";
import type { StockProduct } from "../inventory/model";
import { detect, type Sheet, type Worksheet } from "./detect";
import { review, type Choices } from "./normalize";
import { ImportResult, MatchProducts, Sheets } from "./preview";
import { orderKey, type ImportData, type Store } from "./schema";
import { ImportError } from "./error";
import { upload } from "./upload";

function simulation(sku: string, today: string, stores: Store[]) {
  return [
    ["Shopee · Pesanan", ["No. Pesanan","Waktu Pesanan Dibuat","Status Pesanan","Nomor Referensi SKU","Jumlah","Harga Setelah Diskon"],
      ["CONTOH-01", today, "Selesai", sku, 2, 70000]],
    ["Shopee · Penghasilan", ["No. Pesanan","Tanggal Dana Dilepaskan","Biaya Administrasi","Pengembalian Dana ke Pembeli","Total Penghasilan"],
      ["CONTOH-01", today, -7000, -13000, 120000]],
    ["TikTok · Pesanan", ["Order ID","Created Time","Order Status","Seller SKU","Quantity","SKU Unit Original Price"],
      ["CONTOH-02", today, "Completed", sku, 1, 85000]],
    ["TikTok · Income", ["Order/adjustment ID","Order settled time","Platform Commission","Total settlement amount"],
      ["CONTOH-02", today, -5000, 80000]],
  ].map(([file, head, row]) => ({
    ...detect({ file: String(file), name: "Contoh", rows: [Array.from(head), Array.from(row)], lines: [1,2], epoch: false }, -1, stores),
    sample: true,
  }));
}

export function readFile(worker: Worker, file: File) {
  return new Promise<Worksheet[]>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new ImportError("Pembacaan terlalu lama. Perkecil periode ekspor.")), 45000);
    worker.onmessage = ({ data }) => {
      clearTimeout(timeout);
      if (data.error) reject(new ImportError(data.error));
      else resolve(data.sheets);
    };
    worker.onerror = () => {
      clearTimeout(timeout);
      reject(new ImportError("Gagal membaca file. Coba ekspor ulang."));
    };
    worker.postMessage(file);
  });
}

function Help({ pending }: { pending: number }) {
  return <>
    <details className="siHelp"><summary>Panduan laporan &amp; cara hitung</summary>
      <p><b>Shopee</b> · Pesanan Saya → Semua dan Penghasilan Saya → Sudah Dilepas. Sertakan lembar Penyesuaian jika berisi nomor pesanan.</p>
      <p><b>TikTok Shop</b> · Kelola Pesanan → Semua dan Keuangan → Transaksi → Selesai. Pilih lembar Detail pesanan, lewati ringkasan. Pisahkan ekspor Tokopedia.</p>
      <p>Gunakan satu toko per lembar, tanggal DD/MM/YYYY atau YYYY-MM-DD, dan ID sebagai teks. Satu ekspor lengkap per pesanan. Impor ulang memperbarui pesanan, rincian keuangan dicocokkan per tanggal, jenis, dan ID transaksi. Baris identik dihitung satu kali.</p>
      <p>Harga memakai subtotal sebelum diskon, lalu harga unit, lalu subtotal sesudah diskon. Untuk harga awal, petakan diskon penjual per baris. Voucher dihitung sekali per pesanan. Pendapatan bersih dari Income diutamakan bila tersedia. Jika dana bersih dipetakan, biaya efektif dihitung dari selisih pendapatan dan dana bersih setelah koreksi iklan. Jika tidak, total biaya didahulukan atas rincian.</p>
      <p>Retur melengkapi riwayat, tanpa memotong refund lagi. Iklan opsional memerlukan tanggal, biaya, dan ID atau nama kampanye. Gunakan satu baris per iklan per hari. Hapus pemetaan kolom yang tidak sesuai.</p>
    </details>
    <div className="note-box">Setelah Anda konfirmasi, laporan marketplace tersimpan dalam data bisnis Anda. Stok fisik tetap.
      {" "}Untuk membatalkan impor, buka Riwayat Import. CSV Flocktow mengurangi stok untuk penjualan selesai.
      {pending > 0 && <><br />{pending} pesanan masih menunggu pasangan laporan.</>}
    </div>
  </>;
}

export function SmartImport({ business, data, products, close, csv, done }: {
  business: string; data: ImportData; products: StockProduct[]; close: () => void; csv: () => void; done: () => void;
}) {
  const { currentDay, setPeriod, setDates } = useWorkspace();
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null), worker = useRef<Worker | null>(null);
  const nextFile = useRef(1), session = useRef<string | null>(null), saving = useRef(false);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [choices, setChoices] = useState<Choices>(new Map());
  const [problems, setProblems] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const sample = sheets.some(s => s.sample);
  const plan = useMemo(() => review(sheets, sample ? { ...data, rows: [] } : data, products, choices), [sheets, data, products, choices, sample]);
  const pending = useMemo(() => {
    const ids = new Set(data.rows.filter(r => r.kind === "income" || r.kind === "adjust").map(orderKey));
    for (const r of data.rows) if (r.kind === "order") ids.delete(orderKey(r));
    return ids.size;
  }, [data]);
  const count = plan.errors.length + problems.length;
  const disabled = !!busy || sample || !!count || !plan.changes.length;
  const footer = !sheets.length ? "Belum ada file" : sample ? "Mode simulasi" : count ? `${count} perlu diperiksa`
    : !plan.changes.length ? "Tidak ada perubahan" : `${plan.created} baru · ${plan.updated} diperbarui · ${plan.added.size} SKU baru`;
  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = null;
  }, []);

  function resetSession() { session.current = null; setError(""); }
  function dismiss() { if (!saving.current) close(); }
  function update(rows: Sheet[]) {
    if (busy) return;
    resetSession();
    setSheets(rows);
  }
  async function load(files: File[]) {
    if (busy || !files.length) return;
    const rows = sheets.filter(s => !s.sample);
    if (files.length + new Set(rows.map(s => s.fileId)).size > 50) return setError("Pilih maksimal 50 file.");
    resetSession();
    if (sample) setChoices(new Map());
    const failed = problems.slice();
    for (const file of files) {
      setBusy(`Membaca ${file.name}…`);
      try {
        worker.current = new Worker(new URL("../../workers/import.worker.ts", import.meta.url), { type: "module" });
        const result = await readFile(worker.current, file);
        const id = nextFile.current++;
        for (const sh of result) rows.push(detect(sh, id, data.stores));
      } catch (e) {
        if (!worker.current && e instanceof ImportError) return;
        failed.push(`${file.name} — ${e instanceof ImportError ? e.message : "File tidak dapat dibaca. Ekspor ulang dan coba lagi."}`);
      } finally {
        worker.current?.terminate();
        worker.current = null;
      }
    }
    setProblems(failed);
    setSheets(rows);
    setBusy("");
  }
  async function commit() {
    if (saving.current || disabled) return;
    saving.current = true;
    setError("");
    session.current ??= crypto.randomUUID();
    const files = [...new Map(plan.active.map(s => [s.fileId, s.file])).values()];
    const id = notify.loading("Sedang menyimpan Smart Import…");
    try {
      const { recovered } = await upload({ business, revision: data.revision, session: session.current }, files, plan.changes, setBusy);
      if (recovered) router.refresh();
      businessChanged("sales");
      const days = plan.preview.map(p => p.order.date).sort();
      if (days.length) {
        setDates([days[0], days.at(-1)!]);
        setPeriod("custom");
        done();
      }
      close();
      notify.success(`Impor berhasil · ${plan.created} baru, ${plan.updated} diperbarui, ${plan.pending} menunggu pesanan. Stok tetap.`, { id });
    } catch (err) {
      const message = err instanceof ImportError ? err.message : "Periksa Riwayat Import sebelum mencoba lagi.";
      setError(message);
      notify.error("Penyimpanan Smart Import belum dapat dikonfirmasi.", { id });
    } finally {
      saving.current = false;
      setBusy("");
    }
  }
  return <Dialog wide title="Smart Import" close={dismiss} footer={<>
    {error ? <Alert id="siFooter" variant="destructive">{error}</Alert>
      : <span id="siFooter" className="muted" role="status">{busy || footer}</span>}
    <button className="btn" onClick={dismiss}>Batal</button>
    <button className="btn primary" id="siConfirm" disabled={disabled} onClick={commit}><Icon name="check" size={15} /> Konfirmasi Impor</button>
  </>}>
    <div id="si" inert={!!busy}>
      <div className="siTop"><div><b>Shopee &amp; TikTok Shop</b><p>Gabungkan pesanan dan laporan penghasilan dalam satu impor.</p></div>
        <button className="btn" onClick={csv} title="Impor penjualan dengan mutasi stok"><Icon name="file-text" size={14} /> CSV Flocktow</button>
      </div>
      <input type="file" multiple id="siFiles" accept=".xlsx,.csv" hidden ref={picker}
        onChange={e => { void load(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      <button type="button" id="siDrop" className={over ? "over" : ""} onClick={() => picker.current?.click()}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); void load(Array.from(e.dataTransfer.files)); }}>
        <span className="siIcon"><Icon name="upload" size={22} /></span>
        <span><b>Pilih file atau letakkan di sini</b><small>XLSX atau CSV · Bisa beberapa file · Maks. 24 MB per file</small></span>
      </button>
      <div id="siBusy" role="status">{busy}</div>
      <div id="siFilesList">
        {problems.map((problem,i) => <Alert key={i} className="siProblem" variant="destructive">{problem}{" "}
          <button className="btn" data-problem={i} onClick={() => setProblems(problems.filter((_,j) => i !== j))}>Hapus</button>
        </Alert>)}
        <Sheets sheets={sheets} stores={data.stores} remove={id => update(sheets.filter(sh => sh.fileId !== id))}
          update={(i, change) => update(sheets.map((sh,j) => i === j ? { ...sh, ...change } : sh))} />
      </div>
      <div id="siReview">
        {!sheets.length ? <div className="siDemo">Baru pertama kali?{" "}
          <button className="btn ghost" data-sample="1" onClick={() => {
            const product = products.find(p => p.active);
            if (product) update(simulation(product.sku, currentDay, data.stores));
            else notify.warning("Simulasi memerlukan satu produk aktif.");
          }}>Lihat simulasi impor <Icon name="arrow-right" size={14} /></button>
        </div> : <>
          <MatchProducts plan={plan} choices={choices} products={products}
            choose={(sku, choice) => { resetSession(); setChoices(new Map(choices).set(sku, choice)); }} />
          <ImportResult plan={plan} count={sheets.length} simulation={sample} />
        </>}
      </div>
      <Help pending={pending} />
    </div>
  </Dialog>;
}
