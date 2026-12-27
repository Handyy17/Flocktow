"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { Pager } from "@/components/table";
import { Alert } from "@/components/ui/alert";
import { notify } from "@/lib/notifications";
import type { Store } from "../smart-import/schema";
import { confirmUndo, loadHistory, previewUndo } from "./actions";
import {
  conflict, description, impact, pageSize, period, receipt, references, source, title, when,
  type Batch, type HistoryPage, type Outcome,
} from "./model";

function Refs({ batch, stores }: { batch: Batch; stores: Store[] }) {
  if (!batch.refs.length) return null;
  return <details>
    <summary>{`Nomor transaksi (${batch.refs.length})`}</summary>
    <div className="ihRefs">{references(batch, stores).map((ref, i) => <span key={i}>{ref}</span>)}</div>
  </details>;
}

function Card({ batch: b, stores, check, busy }: {
  batch: Batch; stores: Store[]; check: () => void; busy: boolean;
}) {
  return <section className="siSheet ihEntry">
    <div className="ihLine">
      <div className="ihTitle"><b>{title(b)}</b>
        <span className={`badge ${b.undone_at ? "neutral" : "success"}`}>{b.undone_at ? "Dibatalkan" : "Tersimpan"}</span>
      </div>
      <small>{when(b.committed_at)}</small>
    </div>
    <small>{[b.csv || b.sample ? source(b) : "Smart Import", period(b)].filter(Boolean).join(" · ")}</small>
    <div className="ihSummary">{description(b)}</div>
    <div className="ihLine">
      <div className="ihDetails">
        <details>
          <summary>{`${b.files.length} file sumber`}</summary>
          {b.files.map((file, i) => <div key={i} className="ihSource"><Icon name="file-text" size={14} />{file}</div>)}
        </details>
        <Refs batch={b} stores={stores} />
      </div>
      {!b.undone_at && <button className="btn" data-action="undoImport" onClick={check} disabled={busy}>
        <Icon name="repeat" size={14} /> Undo Import
      </button>}
    </div>
    {b.undone_at && <small>{`Dibatalkan pada ${when(b.undone_at)}${b.preserved?.length ? ` · ${b.preserved.length} SKU dipertahankan` : ""}`}</small>}
  </section>;
}

function Undo({ batch: b, stores, plan }: { batch: Batch; stores: Store[]; plan: Outcome }) {
  const error = conflict(plan);
  const stock = b.csv ? "Stok yang dipotong saat impor dikembalikan melalui mutasi baru." : "Stok fisik tetap.";
  return <div id="si">
    <div className="siTop"><div><b>{title(b)}</b>
      <small>{[when(b.committed_at), b.sample ? source(b) : "", period(b)].filter(Boolean).join(" · ")}</small>
    </div></div>
    {error ? <Alert className="siProblem advice" variant="destructive">{error}</Alert> : <p>Periksa dampaknya sebelum mengonfirmasi.</p>}
    <section className="siSheet">
      <ul className="ihImpact">{impact(b, plan).map(text => <li key={text}>{text}</li>)}</ul>
      <Refs batch={b} stores={stores} />
    </section>
    {"preserved" in plan && plan.preserved.length > 0 && <p>SKU yang sudah dipakai atau diubah tetap disimpan · {plan.preserved.join(", ")}</p>}
    {!error && <p>{`${stock} Transaksi lain tetap tersimpan. Untuk memasukkan data kembali, impor ulang file sumber.`}</p>}
  </div>;
}

const offline = "Tidak dapat memeriksa status. Buka kembali Riwayat Import.";

export function ImportHistory({ business, stores, close, smart, done }: {
  business: string; stores: Store[]; close: () => void; smart: () => void; done: (batch: Batch) => void;
}) {
  const [page, setPage] = useState(1);
  const [list, setList] = useState<HistoryPage | { error: string }>();
  const [pending, setPending] = useState<{ batch: Batch; plan: Outcome }>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const group = (b: Batch) => ({ business, session: b.id, sample: b.sample });
  const dismiss = () => { if (!locked.current) close(); };
  useEffect(() => {
    if (pending) return;
    let live = true;
    loadHistory({ business, page }).then(result => {
      if (live) setList(result);
    }).catch(() => { if (live) setList({ error: offline }); });
    return () => { live = false; };
  }, [business, page, pending]);

  function back(next = page) {
    if (locked.current) return;
    setList(undefined);
    setPage(next);
    setPending(undefined);
  }
  async function check(batch: Batch) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    const plan = await previewUndo(group(batch)).catch(() => ({ error: offline }));
    setPending({ batch, plan });
    locked.current = false;
    setBusy(false);
  }
  async function commit() {
    if (locked.current || !pending || !("guard" in pending.plan)) return;
    locked.current = true;
    setBusy(true);
    const { batch } = pending;
    const result = await confirmUndo({ ...group(batch), guard: pending.plan.guard }).catch(() => ({ error: offline }));
    locked.current = false;
    setBusy(false);
    if ("error" in result) return setPending({ batch, plan: { error: result.error } });
    done(batch);
    if (result.already) notify.info("Impor ini sudah dibatalkan.");
    else notify.success(`Undo berhasil · ${receipt(batch)}`);
  }

  if (pending) {
    const allowed = "guard" in pending.plan;
    return <Dialog key="undo" title="Undo Import" close={dismiss} footer={<>
      <button className="btn" disabled={busy} onClick={() => back()}>{allowed ? "Batal" : "Kembali"}</button>
      {allowed && <button className="btn danger" data-action="confirmUndo" disabled={busy} onClick={commit}>
        {busy ? "Membatalkan…" : "Konfirmasi Undo"}
      </button>}
    </>}>
      <Undo {...pending} stores={stores} />
    </Dialog>;
  }
  return <Dialog key={page} title="Riwayat Import" close={dismiss}
    footer={<button className="btn" onClick={dismiss} disabled={busy}>Tutup</button>}>
    <div id="si" aria-busy={!list || busy}>
      {!list ? <p role="status">Memuat riwayat…</p> : "error" in list ? <Alert className="siProblem" variant="destructive">{list.error}</Alert> : <>
        <div className="siTop"><div><b>{`${list.active} impor aktif`}</b><p>Semua periode · Bisnis ini</p></div>
          <button className="btn" onClick={smart} disabled={busy}><Icon name="upload" size={14} /> Smart Import</button>
        </div>
        {list.batches.map(b => <Card key={`${b.id}-${b.sample}`} batch={b} busy={busy} stores={stores} check={() => check(b)} />)}
        {!list.total && <div className="ihEmpty"><span className="siIcon"><Icon name="history" size={21} /></span>
          <b>Belum ada riwayat import</b><p>Impor yang berhasil disimpan akan muncul di sini.</p>
        </div>}
        {list.total > pageSize && <Pager total={list.total} page={page} onPage={back} />}
        <p>Undo Import membatalkan kelompok yang Anda pilih. Data yang sama persis dengan contoh Flocktow dicatat terpisah dari transaksi lain. Daftar file mencakup semua kelompok yang diimpor bersamaan.</p>
      </>}
    </div>
  </Dialog>;
}
