import { labels, titles } from "./labels.json";
import { costs, type Store } from "./schema";

export { titles };
export type Field = keyof typeof labels;
export const types = {
  orders: "Pesanan", income: "Penghasilan / Settlement", adjust: "Penyesuaian", returns: "Retur • pelacakan",
  ads: "Iklan • biaya", skip: "Lewati lembar",
};
export type Kind = keyof typeof types;
export const groups: Record<Kind, Field[]> = {
  orders: ["id","date","state","sku","qty","price","sub","after","discount","voucher","name","variant","paid","complete","method","channel"],
  income: ["id","link","released","net","sales","refund","back","fees",...costs,"adj","category","event","topup","sku"],
  adjust: ["id","link","released","adj","category","event"],
  returns: ["id","sku","rstate","reason","rqty","refund"], ads: ["adDate","campaign","adId","spend"], skip: [],
};
export const required: Record<Kind, Field[]> = {
  orders: ["id","date","state","sku","qty"], income: ["id"], adjust: ["id","adj"], returns: ["id","rstate"],
  ads: ["adDate","spend"], skip: [],
};
export type Row = (string | number | null)[];
export type Worksheet = { file: string; name: string; rows: Row[]; lines: number[]; epoch: boolean };
export type Sheet = Worksheet & {
  fileId: number; head: number; type: Kind; map: Record<Field, number>; mode: "lines" | "order";
  platform: Store["platform"] | ""; store: string; sample?: boolean;
};
export const clean = (v: unknown) => String(v ?? "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
export const norm = (v: unknown) => clean(v).toLowerCase().replace(/\b(idr|rp|utc\s*\+?7|wib)\b/g, "").replace(/[^a-z0-9]+/g, "");
const aliases = Object.entries(labels).map(([k, v]) => [k, v.split("|").map(norm)] as const);
export function mapAt(row: Row) {
  const h = Array.from(row, norm);
  return Object.fromEntries(aliases.map(([k, opts]) => [k, opts.map(a => h.indexOf(a)).find(j => j >= 0) ?? -1])) as Record<Field, number>;
}

export function detect(sheet: Worksheet, fileId: number, stores: Store[]): Sheet {
  let head = 0, best = -1;
  for (const [i, row] of sheet.rows.slice(0, 60).entries()) {
    const m = mapAt(row);
    const score = new Set(Object.values(m).filter(j => j >= 0)).size + (m.id >= 0 ? 4 : 0);
    if (score > best) { head = i; best = score; }
  }
  const map = mapAt(sheet.rows[head]);
  const has = (...keys: Field[]) => keys.some(k => map[k] >= 0);
  const name = norm(sheet.name), file = norm(sheet.file), h = sheet.rows[head].map(norm).join(" ");
  let type: Kind = "skip";
  if (!/^(summary|ringkasan|laporan$|reports?$|withdrawal|riwayatpenarikan|feese|penjelasan|perbedaan|shippingfee|petunjuk)/.test(name)) {
    if (has("id") && has("adj") && (/adjust|penyesuaian/.test(name) || !has("net","fees","admin","sales"))) type = "adjust";
    else if (has("id") && has("state") && has("qty") && has("date") && !has("net")) type = "orders";
    else if (has("id") && has("net","fees","admin","affiliate","process","service","sales","transaction")) type = "income";
    else if (has("id") && has("state","qty") && has("date","price","sub","after")) type = "orders";
    else if (has("id") && has("rstate")) type = "returns";
    else if (has("spend") && has("adId","campaign")) type = "ads";
    else if (has("id") && has("refund","adj")) type = "income";
  }
  const platform = /shopee|sudahdilepas|orderall/.test(file) ? "Shopee" : /tiktok|gmvmax/.test(file) ? "TikTok"
    : /nomorreferensisku|tanggaldanadilepas|biayaadministrasi|waktupesanandibuat|nopesanan|voucherditanggungpenjual/.test(h) ? "Shopee"
    : /sellersku|skusubtotal|orderadjustment|orderid|idpesanan|totalsettlement|komisiplatform|createdtime/.test(h)
      || /orderdetails|detailpesanan/.test(name) ? "TikTok" : "";
  const matches = stores.filter(s => s.platform === platform);
  return { ...sheet, fileId, head, map, platform, type, store: matches.length === 1 ? matches[0].id : "",
    mode: type === "income" && (has("sku") || platform === "TikTok") ? "lines" : "order" };
}
