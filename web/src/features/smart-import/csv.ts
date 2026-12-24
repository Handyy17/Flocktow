import type { StockProduct } from "../inventory/model";
import type { SalesRow } from "../sales/model";
import { clean, type Row, type Worksheet } from "./detect";
import { cents } from "./finance";
import { csvOrder, type CsvOrder } from "./schema";

export const csvFields = [
  ["id","No Order","order","order id","nomor pesanan","nomor order"],
  ["date","Tanggal","tanggal pesanan","order date"],
  ["customer","Customer","nama customer","pelanggan","buyer"],
  ["platform","Platform","marketplace","kanal"],
  ["sku","SKU","kode sku"], ["qty","Qty","jumlah","quantity"],
  ["price","Harga Unit","harga jual","harga satuan"], ["discount","Diskon","potongan"],
  ["fee","Biaya Platform","biaya admin"], ["shipStatus","Status Pengiriman","status kirim"],
  ["payStatus","Status Pembayaran","pembayaran"],
] as const;
type Field = typeof csvFields[number][0];
export type Mapping = Record<Field, number>;
export function autoMap(headers: Row) {
  const cols = Array.from(headers, h => clean(h).toLowerCase());
  return Object.fromEntries(csvFields.map(([key, ...choices]) => [key,
    cols.findIndex(h => [key, ...choices].some(label => h === label.toLowerCase()))])) as Mapping;
}
const numeric = (value: string) => /^\d+(\.\d{1,2})?$/.test(value) ? Number(value) : NaN;

export function validateCsv(sheet: Worksheet, mapping: Mapping, products: StockProduct[], orders: SalesRow[]) {
  const errors: string[] = [];
  const grouped = new Map<string, CsvOrder>();
  const existing = new Set(orders.filter(o => o.source !== "marketplace").map(o => o.number));
  const catalog = new Map<string, StockProduct | null>();
  for (const p of products) {
    const key = p.sku.toUpperCase();
    catalog.set(key, catalog.has(key) ? null : p);
  }
  const used = new Map<StockProduct, number>();
  for (const [key, name] of csvFields.slice(0, 7)) {
    if (mapping[key] < 0) errors.push(`Kolom wajib belum dipetakan: ${name}`);
  }
  const assigned = Object.values(mapping).filter(n => n >= 0);
  if (new Set(assigned).size !== assigned.length) errors.push("Gunakan kolom yang berbeda untuk setiap isian.");
  if (sheet.rows.length < 2) errors.push("CSV kosong atau tidak memiliki baris data.");
  if (errors.length) return { valid: [], errors };
  for (let i = 1; i < sheet.rows.length; i++) {
    const value = (key: Field) => clean(sheet.rows[i][mapping[key]]);
    const ref = value("id"), position = `Baris ${sheet.lines[i]}: `;
    if (existing.has(ref)) { errors.push(`${position}Nomor order ${ref} sudah tersedia.`); continue; }
    const product = catalog.get(value("sku").toUpperCase());
    if (!product?.active) { errors.push(`${position}Periksa SKU ${value("sku")} dan status produk.`); continue; }
    const parsed = csvOrder.safeParse({
      kind: "csv", ref, date: value("date").replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$2-$1"),
      customer: value("customer"), platform: value("platform"), shipStatus: value("shipStatus") || "Belum Dikirim",
      payStatus: value("payStatus") || "Lunas", discount: numeric(value("discount") || "0"), fee: numeric(value("fee") || "0"),
      items: [{ productId: product.id, sku: product.sku, qty: numeric(value("qty")), price: numeric(value("price")), expectedCost: product.cost }],
    });
    if (!parsed.success) {
      errors.push(`${position}Periksa nomor order, tanggal, customer, platform, qty, harga, diskon, biaya dan status.`);
      continue;
    }
    const order = parsed.data, previous = grouped.get(ref);
    if (previous) {
      if (previous.date !== order.date || previous.customer !== order.customer || previous.platform !== order.platform ||
          previous.shipStatus !== order.shipStatus || previous.payStatus !== order.payStatus ||
          previous.fee !== order.fee || previous.discount !== order.discount) {
        errors.push(`${position}Identitas, status atau biaya order ${ref} tidak konsisten.`);
        continue;
      }
      previous.items.push(order.items[0]);
    } else grouped.set(ref, order);
    used.set(product, (used.get(product) ?? 0) + order.items[0].qty);
  }
  for (const [p, qty] of used) if (qty > p.stock) errors.push(`Stok ${p.sku} tidak cukup untuk impor: tersedia ${p.stock}, perlu ${qty}.`);
  const valid = Array.from(grouped.values());
  if (valid.length > 10000) errors.push("Maksimal 10.000 pesanan per impor.");
  for (const o of valid) {
    if (o.items.length > 100) errors.push(`Maksimal 100 item pada ${o.ref}.`);
    const subtotal = o.items.reduce((s, i) => s + i.qty * cents(i.price), 0);
    const hpp = o.items.reduce((s, i) => s + i.qty * cents(i.expectedCost), 0);
    if (cents(o.discount) > subtotal) errors.push(`Diskon pada ${o.ref} melebihi subtotal.`);
    if (![subtotal, hpp, subtotal - cents(o.discount) - hpp - cents(o.fee)].every(Number.isSafeInteger))
      errors.push(`Nominal pada ${o.ref} melampaui batas.`);
  }
  return { valid, errors };
}
