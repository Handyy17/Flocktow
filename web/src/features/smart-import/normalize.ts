import { clean, groups, norm, required, titles, type Field, type Row, type Sheet } from "./detect";
import { cents, reconcile, sum } from "./finance";
import { ImportError } from "./error";
import { costs, entry, entryKey, orderKey, type Entry, type ImportData, type MarketOrder, type Settlement } from "./schema";
import type { StockProduct } from "../inventory/model";

export type Choice = { id?: string; cost?: string };
export type Choices = Map<string, Choice>;
const blank = (v: unknown) => !clean(v) || /^(-|—|n\/a|null)$/i.test(clean(v));
const fail = (message: string): never => { throw new ImportError(message); };
const message = (e: unknown) => e instanceof ImportError ? e.message : "Periksa isi dan format laporan.";
function amount(value: unknown) {
  if (blank(value)) return 0;
  let s = clean(value).replace(/rp\.?|idr|\s/gi, "").replace(/−/g, "-").replace(/^\((.*)\)$/, "-$1");
  if (typeof value !== "number") {
    if (/^[+-]?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replaceAll(".", "");
    else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replaceAll(",", "");
  }
  s = s.replace(",", ".");
  if (!/^[+-]?\d+(\.\d{1,2})?$/.test(s) || Math.abs(+s) > 1e12) fail("Periksa nominal dan angka desimal.");
  return Number(s);
}
function date(value: unknown, epoch: boolean) {
  const s = clean(value), m = s.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?=$|[ T])/);
  let day = "";
  if (m) day = (m[1].length === 4 ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]]).map(x => x.padStart(2, "0")).join("-");
  else if (/^\d{8}$/.test(s)) day = `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6)}`;
  else if (+s > 20000 && +s < 85000) day = new Date((Math.floor(+s) - (epoch ? 24107 : 25569)) * 86400000).toISOString().slice(0,10);
  if (!day || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10) !== day) {
    fail("Tanggal tidak valid. Gunakan DD/MM/YYYY atau YYYY-MM-DD.");
  }
  return day;
}
function stateOf(value: string): MarketOrder["state"] {
  const s = norm(value);
  if (/cancel|batal|gagalkirim|failed|kedaluwarsa|expired|tidakberhasil/.test(s)) return "Batal";
  if (/belumselesai|incomplete|inprogress|belumbayar|unpaid|pending|to(ship|pay|deliver)|await|dikemas|diproses|dikirim|sedang|perlu|intransit|ready|shipped|menunggu|onhold|toreceive|diterima|delivered|terkirim|pengiriman|belum|shipping|processing|siap|pickup|proses|partiallyshipped/.test(s)) return "Diproses";
  if (/selesai|complete|success|berhasil|fulfilled|^done$|^paid$|^lunas$|^settled$|^closed$/.test(s)) return "Selesai";
  if (/refund|retur|return|pengembalian|dikembalikan/.test(s)) return "Retur";
  return fail("Status belum dikenali. Periksa kolom status.");
}

function fields(sh: Sheet, row: Row) {
  const value = (key: Field) => groups[sh.type].includes(key) ? row[sh.map[key]] : null;
  const str = (key: Field) => {
    const cell = value(key);
    if (typeof cell === "number" && Math.abs(cell) >= 1e15 && ["id","link","event","sku","adId"].includes(key)) {
      fail("Gunakan kolom teks untuk ID panjang.");
    }
    return clean(cell).replace(/^'(.*)$/, "$1").replace(/^="([^"]+)"$/, "$1").trim();
  };
  const num = (key: Field) => amount(value(key));
  const abs = (key: Field) => Math.abs(num(key));
  const optional = (key: Field) => blank(value(key)) ? null : num(key);
  const day = (key: Field) => date(value(key), sh.epoch);
  return { str, num, abs, optional, day };
}

function validate(sh: Sheet, keys: Field[], data: ImportData) {
  const missing = required[sh.type].filter(k => sh.map[k] < 0).map(k => titles[k]);
  const has = (...fields: Field[]) => fields.some(k => keys.includes(k));
  if (!sh.platform) missing.push("Marketplace");
  else if (!data.stores.some(s => s.id === sh.store && s.platform === sh.platform)) missing.push("Toko");
  if (sh.type === "orders" && !has("price","sub","after")) missing.push("Harga unit atau subtotal");
  if (sh.type === "income" && !has("net","fees","adj","refund","sales",...costs)) missing.push("Dana, biaya atau refund");
  if (sh.type === "ads" && !has("campaign","adId")) missing.push("ID atau nama iklan");
  if (new Set(keys.map(k => sh.map[k])).size !== keys.length) missing.push("Satu kolom dipakai dua kali");
  return missing;
}

type Basket = { order: MarketOrder; voucher: number; source: Sheet; seen: Set<string> };
type Source = { sheet: Sheet; seen: Set<string> };
// Match the database rule for grouping examples: all old and new rows of
// the order must be exact matches, including the store and product identity.
function countSamples(data: ImportData, changes: Entry[]) {
  if (!data.examples?.length) return 0;
  const examples = new Set(data.examples.map(r => JSON.stringify(r)));
  const eligible = new Set(changes.filter(r => r.kind !== "ad").map(orderKey));
  for (const row of [...data.rows, ...changes]) {
    if (row.kind !== "ad" && !examples.has(JSON.stringify(row))) eligible.delete(orderKey(row));
  }
  return changes.filter(r => r.kind !== "ad" && eligible.has(orderKey(r))).length;
}

export function review(sheets: Sheet[], data: ImportData, products: StockProduct[], choices: Choices) {
  const errors: string[] = [], warnings: string[] = [];
  const catalog = new Map<string, StockProduct | null>();
  for (const product of products) {
    const sku = product.sku.toUpperCase();
    catalog.set(sku, catalog.has(sku) ? null : product);
  }
  const byId = new Map(products.filter(p => p.active).map(p => [p.id, p]));
  const prior = new Map(data.rows.filter(r => r.kind === "order").map(o => [orderKey(o), o]));
  const baskets = new Map<string, Basket>(), reports = new Map<string, Entry>(), sources = new Map<string, Source>();
  const needed = new Map<string, { name: string; variant: string }>(), added = new Set<string>();
  let duplicates = 0, ignored = 0;
  const active = sheets.filter(sh => sh.type !== "skip");
  if (!active.length) errors.push("Pilih jenis laporan pada lembar yang akan diimpor.");
  for (const sh of active) {
    const where = `${sh.file} / ${sh.name}`, platform = sh.platform, store = sh.store;
    const keys = groups[sh.type].filter(k => sh.map[k] >= 0);
    const missing = validate(sh, keys, data);
    if (missing.length || !platform) { errors.push(`${where} — ${missing.join(", ")}`); continue; }
    for (let i = sh.head + 1; i < sh.rows.length; i++) {
      const row = sh.rows[i];
      if (keys.every(k => blank(row[sh.map[k]]))) continue;
      try {
        const { str, num, abs, optional, day } = fields(sh, row);
        const id = str("id");
        if ((i === sh.head + 1 && /^(uniqueidentifier|uniqueid|anumber|theorder|thisis|nomorunik|idunik|nomoridentifikasi|uniquenumber)/.test(norm(id)))
          || /^(grandtotal|total|subtotal|totalgeneral|jumlahtotal|ringkasan)$/.test(norm(id || row.find(x => !blank(x))))
          || (id && norm(id) === norm(sh.rows[sh.head][sh.map.id])) || /^tokopedia/.test(norm(str("channel")))) {
          ignored++; continue;
        }
        const ref = blank(str("link")) ? id : str("link");
        const identity = { platform, store, ref };
        const key = orderKey(identity);
        if (sh.type === "orders") {
          const sku = str("sku").toUpperCase(), qty = num("qty"), original = str("state"), state = stateOf(original);
          const date = day("date");
          if (blank(sku) || sku.length > 110) fail("SKU kosong atau terlalu panjang.");
          if (!Number.isInteger(qty) || qty < 1 || qty > 1e6) fail("Jumlah unit harus bilangan bulat positif.");
          const sub = optional("sub"), unit = optional("price");
          const total = sub ?? (unit !== null ? cents(unit) * qty / 100 : optional("after") ?? fail("Harga atau subtotal kosong."));
          const price = Math.round(cents(total) / qty) / 100;
          const cut = sub !== null || (unit !== null && !/setelahdiskon|afterdiscount/.test(norm(sh.rows[sh.head][sh.map.price]))) ? abs("discount") : 0;
          if (total < cut) fail("Harga atau diskon tidak wajar.");
          let basket = baskets.get(key);
          if (!basket) {
            const sent = state === "Selesai" || state === "Retur" || /^(dikirim|intransit|delivered|terkirim|shipped|diterima)/.test(norm(original));
            const paid = state === "Selesai" || !blank(str("paid")) || /^(paid|lunas)$/.test(norm(original));
            basket = { source: sh, seen: new Set(), voucher: 0, order: { ...identity, kind: "order", date, state,
              original: original.slice(0,70), completed: blank(str("complete")) ? null : day("complete"),
              method: str("method").slice(0,65) || platform, shipStatus: sent ? "Dikirim" : "Belum Dikirim",
              payStatus: paid ? "Lunas" : "Belum Lunas", discount: 0, items: [] } };
            baskets.set(key, basket);
          }
          const order = basket.order;
          if (order.date !== date || order.state !== state) fail(`Tanggal atau status berbeda untuk ${ref}.`);
          const stamp = JSON.stringify([sku, qty, total, cut, str("variant"), abs("voucher")]);
          if (basket.seen.has(stamp)) { duplicates++; continue; }
          if (basket.source !== sh) fail(`Pesanan ${ref} tumpang tindih antarfile. Gunakan satu ekspor lengkap.`);
          basket.seen.add(stamp);
          basket.voucher = Math.max(basket.voucher, abs("voucher"));
          order.discount = sum([order.discount, cut], n => n);
          const previous = prior.get(key)?.items ?? [];
          const old = previous.filter(it => it.sourceSku === sku);
          // Preserve separate return corrections on equal lines of the same SKU.
          const position = previous[order.items.length];
          const history = position?.sourceSku === sku && position.qty === qty && position.total === total
            ? position : old.find(it => it.qty === qty && it.total === total) ?? old[0];
          const choice = choices.get(sku), product = catalog.get(sku);
          if (!history && product === null) fail(`Lebih dari satu produk memakai SKU ${sku}. Periksa katalog.`);
          let target = product;
          if (!history && !product) {
            if (!needed.has(sku)) needed.set(sku, { name: str("name").slice(0,155) || sku, variant: str("variant").slice(0,80) || "Standar" });
            if (choice?.id) target = byId.get(choice.id) ?? fail("Produk tidak tersedia.");
            else if (choice?.cost?.trim()) added.add(sku);
          }
          if (!history && target && !target.active) fail(`Produk ${sku} nonaktif.`);
          const fallback = needed.get(sku);
          order.items.push({ sourceSku: sku, qty, price, total, productId: history?.productId ?? target?.id ?? null,
            sku: history?.sku ?? target?.sku ?? sku, name: history?.name ?? target?.name ?? fallback?.name ?? sku,
            variant: history?.variant ?? target?.variant ?? fallback?.variant ?? "",
            expectedCost: history?.expectedCost ?? target?.cost ?? Number(choice?.cost ?? 0),
            restocked: history?.qty === qty && history.total === total ? history.restocked : 0 });
          continue;
        }
        let record: Entry;
        if (sh.type === "ads") {
          if (blank(str("spend"))) fail("Periksa biaya iklan.");
          const name = str("campaign") || str("adId");
          record = { kind: "ad", store, platform, ref: str("adId") || name, name, date: day("adDate"), amount: num("spend") };
        } else if (sh.type === "returns") {
          record = { ...identity, kind: "return", sku: str("sku"), status: str("rstate"), reason: str("reason").slice(0,120),
            qty: abs("rqty"), refund: abs("refund") };
        } else {
          const category = str("category"), kind = sh.type === "adjust" || (/adjustment|penyesuaian/.test(norm(category))
            && optional("adj") !== null) ? "adjust" : "income";
          if (kind === "adjust" && optional("adj") === null) fail("Nominal penyesuaian kosong.");
          if (!(["net","sales","refund","fees","adj",...costs] as Field[]).some(k => !blank(str(k)))) fail("Baris keuangan kosong.");
          record = { ...identity, kind, category, date: blank(str("released")) ? null : day("released"),
            event: str("event") || (id !== ref ? id : ""), net: optional("net"), sales: optional("sales"),
            fees: optional("fees") === null ? null : abs("fees"), refund: (cents(abs("refund")) - cents(abs("back"))) / 100,
            adj: num("adj"), topup: abs("topup"), admin: abs("admin"), service: abs("service"), process: abs("process"),
            transaction: abs("transaction"), affiliate: abs("affiliate"), affAds: abs("affAds"), shipping: abs("shipping"), returns: abs("returns") };
        }
        const k = entryKey(record), src = sources.get(k), prev = reports.get(k);
        const stamp = JSON.stringify([record, sh.mode === "lines" ? str("sku") : ""]);
        if (src?.seen.has(stamp)) { duplicates++; continue; }
        if (src && prev) {
          if (src.sheet !== sh || sh.mode !== "lines" || record.kind !== "income" || prev.kind !== "income") {
            fail(`Rincian berbeda untuk ${ref}. Pilih satu sumber atau rincian per SKU.`);
          } else {
            for (const field of ["net","sales","fees","refund","adj","topup",...costs] as const) {
              if (field === "net" || field === "sales" || field === "fees") {
                prev[field] = prev[field] === null || record[field] === null ? null : sum([prev[field], record[field]], n => n);
              } else prev[field] = sum([prev[field], record[field]], n => n);
            }
            src.seen.add(stamp);
          }
        } else {
          reports.set(k, record);
          sources.set(k, { sheet: sh, seen: new Set([stamp]) });
        }
      } catch (err) { errors.push(`${where} · ${sh.lines[i]} — ${message(err)}`); }
    }
  }
  for (const sku of needed.keys()) {
    if (!choices.get(sku)?.id && !added.has(sku)) errors.push(`Lengkapi HPP atau pilih produk untuk ${sku}.`);
  }
  const rows: Entry[] = [];
  for (const { order, voucher } of baskets.values()) {
    order.discount = sum([order.discount, voucher], n => n);
    reports.set(entryKey(order), order);
  }
  for (const r of reports.values()) {
    const parsed = entry.safeParse(r);
    if (!parsed.success) errors.push("Periksa ID pesanan (gunakan teks), SKU, HPP, jumlah, diskon dan nominal.");
    else rows.push(parsed.data);
  }
  let result, adTotal = 0;
  try {
    adTotal = sum(rows, r => r.kind === "ad" ? r.amount : 0);
    result = reconcile(data.rows, rows);
  }
  catch (e) { errors.push(message(e)); result = reconcile([], []); }
  if (rows.length > 10000) errors.push("Maksimal 10.000 catatan. Perkecil periode ekspor.");
  if (ignored) warnings.push(`${ignored} baris ringkasan, judul berulang, atau Tokopedia dilewati.`);
  if (duplicates) warnings.push(`${duplicates} duplikat identik dilewati. Pastikan unit identik sudah digabung dalam kolom jumlah.`);
  if (result.pending) warnings.push(`${result.pending} nomor belum memiliki pesanan. Rincian disimpan terpisah dan otomatis dicocokkan saat pesanan masuk.`);
  const provisional = result.preview.filter(o => o.recognized && !o.settled).length;
  if (provisional) warnings.push(`${provisional} pesanan selesai belum memiliki laporan penghasilan. Laba masih sementara.`);
  if (rows.some(r => r.kind === "return") || result.summary.refund) warnings.push("Retur hanya untuk pelacakan. Refund dihitung dari penghasilan. HPP tetap dibebankan sampai barang layak jual dikonfirmasi.");
  if (result.preview.some(o => Math.abs(o.other) > 1)) warnings.push("Ada selisih antara dana bersih dan biaya terpetakan. Selisih masuk biaya lain bersih. Periksa rincian sebelum menyimpan.");
  if (rows.some(r => r.kind === "ad")) warnings.push("Periksa pengeluaran manual dan potongan iklan agar biaya tidak dihitung ganda.");
  if (active.some(sh => sh.type === "orders" && sh.map.price < 0 && sh.map.sub < 0 && sh.map.after >= 0)) {
    warnings.push("Subtotal setelah diskon dipakai sebagai nilai produk. Cek subsidi marketplace pada laporan penghasilan.");
  }
  const ledger = rows.filter((r): r is Settlement => r.kind === "income" || r.kind === "adjust");
  const samples = countSamples(data, result.changes);
  return { ...result, rows, errors, warnings, needed, added, active, ledger, samples, adTotal };
}
