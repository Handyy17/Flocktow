import { Fragment, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { dateFmt, money, number } from "@/lib/format";
import type { StockProduct } from "../inventory/model";
import { clean, groups, mapAt, required, titles, types, type Kind, type Sheet } from "./detect";
import { platforms, type Store } from "./schema";
import { sum } from "./finance";
import type { Choice, Choices, review } from "./normalize";

type Plan = ReturnType<typeof review>;
export function Sheets({ sheets, stores, update, remove }: {
  sheets: Sheet[]; stores: Store[]; update: (i: number, change: Partial<Sheet>) => void; remove: (file: number) => void;
}) {
  return sheets.map((sh, i) => {
    const skip = sh.type === "skip", fields = groups[sh.type];
    const header = Array.from(sh.rows[sh.head], (value, j) => `${j+1}. ${clean(value).slice(0,90) || "Tanpa nama"}`);
    const available = stores.filter(s => s.platform === sh.platform);
    return (
      <Fragment key={`${sh.fileId}-${sh.name}-${i}`}>
        {sheets[i-1]?.fileId !== sh.fileId && (
          <div className="siFile">
            <b><Icon name="file-text" size={15} /> {sh.sample ? "Simulasi • tanpa penyimpanan" : sh.file}</b>
            <button className="btn ghost" data-remove={sh.fileId} onClick={() => remove(sh.fileId)}>Hapus</button>
          </div>
        )}
        <section className={`siSheet${skip ? " skipped" : ""}`} data-sheet={i}>
          <div className="siGrid">
            <div><strong>{sh.sample ? sh.file : sh.name}</strong><small>{`${number(sh.rows.length-sh.head-1)} baris setelah judul`}</small></div>
            <label>Jenis laporan<select className="sel" data-opt="type" value={sh.type}
              onChange={e => update(i, { type: e.target.value as Kind })}>
              {Object.entries(types).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
            {!skip && <label>Marketplace<select className="sel" data-opt="platform" value={sh.platform} onChange={e => {
              const platform = e.target.value as Sheet["platform"], matches = stores.filter(s => s.platform === platform);
              update(i, { platform, store: matches.length === 1 ? matches[0].id : "" });
            }}>
              <option value="">Pilih marketplace</option>
              {platforms.map(p => <option key={p} value={p}>{p === "TikTok" ? "TikTok Shop" : p}</option>)}
            </select></label>}
            {!skip && available.length > 1 && <label>Toko<select className="sel" value={sh.store}
              onChange={e => update(i, { store: e.target.value })}>
              <option value="">Pilih toko</option>
              {available.map(s => <option value={s.id} key={s.id}>{s.name}</option>)}
            </select></label>}
            {sh.type === "income" && <label>Rincian biaya<select className="sel" data-opt="mode" value={sh.mode}
              onChange={e => update(i, { mode: e.target.value as Sheet["mode"] })}>
              <option value="order">Per pesanan</option><option value="lines">Per SKU / baris</option>
            </select></label>}
          </div>
          {!skip && <details>
            <summary>Periksa pemetaan kolom · {fields.filter(k => sh.map[k] >= 0).length} terhubung</summary>
            <div className="siGrid">
              <label>Baris judul<select className="sel" data-opt="head" value={sh.head} onChange={e => {
                const head = Number(e.target.value);
                update(i, { head, map: mapAt(sh.rows[head]) });
              }}>
                {sh.rows.slice(0,60).map((row,j) => <option key={j} value={j}>
                  {`${sh.lines[j]} · ${row.filter(x => clean(x)).join(" / ").slice(0,68)}`}
                </option>)}
              </select></label>
              {fields.map(k => <label key={k}>{titles[k]}{required[sh.type].includes(k) ? " *" : ""}
                <select className="sel" data-map={k} value={sh.map[k]}
                  onChange={e => update(i, { map: { ...sh.map, [k]: Number(e.target.value) } })}>
                  <option value="-1">— Abaikan —</option>
                  {header.map((text,j) => <option key={j} value={j}>{text}</option>)}
                </select>
              </label>)}
            </div>
            <p>* Wajib. Periksa nominal dan identitas pesanan di bawah sebelum menyimpan.</p>
          </details>}
        </section>
      </Fragment>
    );
  });
}

export function MatchProducts({ plan, choices, products, choose }: {
  plan: Plan; choices: Choices; products: StockProduct[]; choose: (sku: string, choice: Choice) => void;
}) {
  if (!plan.needed.size) return null;
  return <>
    <div className="siFile"><b>Cocokkan {plan.needed.size} SKU baru</b></div>
    <p>Pilih produk atau masukkan HPP per unit untuk membuat produk dengan stok awal nol.</p>
    <div className="siCosts">
      {[...plan.needed].map(([sku, { name }]) => {
        const choice = choices.get(sku);
        return <div className="siGrid" key={sku}>
          <div><b>{sku}</b><small>{name}</small></div>
          <label>Produk Flocktow<select className="sel" data-choice={sku} value={choice?.id ?? ""}
            onChange={e => choose(sku, { ...choice, id: e.target.value })}>
            <option value="">Buat produk baru</option>
            {products.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}
          </select></label>
          <label>HPP per unit (Rp)<input className="field" type="number" min="0" step="0.01" placeholder="Masukkan HPP"
            data-cost={sku} disabled={!!choice?.id} onChange={e => choose(sku, { ...choice, cost: e.target.value })}
            value={(choice?.id ? products.find(p => p.id === choice.id)?.cost : choice?.cost) ?? ""} /></label>
        </div>;
      })}
    </div>
  </>;
}

function Messages({ list, advice }: { list: string[]; advice?: boolean }) {
  return list.length > 0 && <div className={`siProblem${advice ? " advice" : ""}`}>
    {list.slice(0,5).map((t,i) => <div key={i}>{t}</div>)}
    {list.length > 5 && <div>Dan {list.length-5} pesan lainnya.</div>}
  </div>;
}

function SmallTable({ headings, children }: { headings: string[]; children: ReactNode }) {
  return <div className="tablewrap"><table className="tbl">
    <thead><tr>{headings.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody>
  </table></div>;
}

export function ImportResult({ plan, count, simulation }: { plan: Plan; count: number; simulation: boolean }) {
  const { summary, ledger, preview, active, rows } = plan;
  const ads = rows.filter(r => r.kind === "ad"), returns = rows.filter(r => r.kind === "return");
  const shown = preview.slice(0,8);
  const stats = [
    ["Pesanan baru", plan.created, `${plan.updated} diperbarui · ${plan.unchanged} tetap`],
    ["Penjualan bersih", money(summary.revenue), `${summary.recognized} pesanan diakui`],
    ["Biaya efektif", money(summary.fee), `Refund ${money(summary.refund)}`],
    ["Setelah HPP & biaya", money(summary.profit), "Sebelum operasional"],
  ];
  return <div id="siResult">
    <div className="siFile"><b>Pratinjau impor</b><span className="muted">{active.length} lembar aktif · {count-active.length} dilewati</span></div>
    <div className="siStats">{stats.map(([title,value,sub]) => <div key={title} className="siStat">
      <span>{title}</span><strong>{value}</strong><small>{sub}</small>
    </div>)}</div>
    <Messages list={plan.errors} /><Messages list={plan.warnings} advice />
    {plan.samples > 0 && <p>{plan.samples} catatan cocok persis dengan data contoh Desember 2026.
      {" "}{plan.changes.length - plan.samples} catatan lain disimpan terpisah.</p>}
    {simulation && <p>Simulasi menggunakan data contoh. Pilih file sendiri untuk mulai mengimpor.</p>}
    {shown.length > 0 && <>
      <SmallTable headings={["No. pesanan","Status","Unit","Penjualan neto","Refund","Biaya","HPP","Dana neto"]}>
        {shown.map(o => <tr key={o.order.store + o.order.ref}>
          <td>{o.order.ref}<br /><small>{o.order.platform} · {dateFmt(o.order.date)}</small></td>
          <td><span className={`badge ${o.order.state === "Batal" ? "danger" : o.order.state === "Selesai" ? "success" : "neutral"}`}>{o.order.state}</span></td>
          <td>{sum(o.order.items, i => i.qty)}</td><td>{money(o.revenue)}</td><td>{money(o.refund)}</td>
          <td>{money(o.fee)}</td><td>{money(o.hpp)}</td><td>{o.net === null ? "—" : money(o.net)}</td>
        </tr>)}
      </SmallTable>
      <p>Menampilkan {shown.length} dari {preview.length} pesanan terkait. Angka di atas mencakup seluruh pesanan terkait, termasuk yang diperbarui.</p>
    </>}
    {ledger.length > 0 && <details open={!preview.length}>
      <summary>{ledger.length} rincian penghasilan dan penyesuaian · {plan.pending} nomor belum cocok</summary>
      <SmallTable headings={["Referensi","Tanggal","Admin","Affiliate","Refund","Koreksi","Dana neto"]}>
        {ledger.slice(0,6).map((l,i) => <tr key={i}>
          <td>{l.platform === "Shopee" ? "SP-" : "TT-"}{l.ref}</td><td>{l.date ? dateFmt(l.date) : "—"}</td>
          <td>{money(l.admin)}</td><td>{money(l.affiliate+l.affAds)}</td><td>{money(l.refund)}</td>
          <td>{money(l.adj)}</td><td>{l.net === null ? "—" : money(l.net)}</td>
        </tr>)}
      </SmallTable>
    </details>}
    {ads.length > 0 && <p>{ads.length} biaya iklan · {money(plan.adTotal)} akan dicatat sebagai pengeluaran iklan.</p>}
    {returns.length > 0 && <p>{returns.length} catatan retur untuk pelacakan.</p>}
  </div>;
}
