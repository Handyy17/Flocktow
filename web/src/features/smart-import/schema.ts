import { z } from "zod";
import { platforms as salesPlatforms } from "../dashboard/model";

export const costs = ["admin", "service", "process", "transaction", "affiliate", "affAds", "shipping", "returns"] as const;
export const platforms = ["Shopee", "TikTok"] as const;
const platform = z.enum(platforms);
export const storeSchema = z.object({ id: z.uuid(), platform, name: z.string().min(1) });
export type Store = z.infer<typeof storeSchema>;
const money = z.number().multipleOf(0.01).min(-1e12).max(1e12);
const positive = money.nonnegative();
const day = z.iso.date().refine(d => !d.startsWith("0000"));
const text = z.string().trim().max(500);
const identity = {
  store: z.uuid(), platform,
  ref: z.string().regex(/^[a-zA-Z0-9_./-]{1,85}$/).refine(x => !/^[0-9.]+e[+-]?\d+$/i.test(x)),
};
const line = z.strictObject({
  sourceSku: text.min(1).max(110), productId: z.uuid().nullable(),
  sku: text.min(1), name: text.min(1), variant: text,
  qty: z.int().positive().max(1e6), price: positive, total: positive, expectedCost: positive,
  restocked: z.int().nonnegative(),
}).refine(i => i.restocked <= i.qty && Math.round(Math.round(i.total * 100) / i.qty) === Math.round(i.price * 100));
export const marketplaceOrder = z.strictObject({
  ...identity, kind: z.literal("order"), date: day, completed: day.nullable(), original: text.max(70),
  state: z.enum(["Selesai", "Diproses", "Batal", "Retur"]), method: text.min(1).max(65),
  shipStatus: z.enum(["Dikirim", "Belum Dikirim"]), payStatus: z.enum(["Lunas", "Belum Lunas"]),
  discount: positive, items: z.array(line).min(1).max(100),
}).refine(o => {
  const total = o.items.reduce((n, i) => n + Math.round(i.total * 100), 0);
  const cost = o.items.reduce((n, i) => n + i.qty * Math.round(i.expectedCost * 100), 0);
  return total >= Math.round(o.discount * 100) && [total, cost].every(Number.isSafeInteger);
});
export const settlement = z.strictObject({
  ...identity, kind: z.enum(["income", "adjust"]), date: day.nullable(), category: text.max(100), event: text.max(150),
  net: money.nullable(), sales: money.nullable(), fees: positive.nullable(), refund: money, adj: money, topup: positive,
  admin: positive, service: positive, process: positive, transaction: positive, affiliate: positive,
  affAds: positive, shipping: positive, returns: positive,
});
const returned = z.strictObject({
  ...identity, kind: z.literal("return"), sku: text.max(110), status: text.min(1).max(60),
  reason: text.max(120), qty: z.int().nonnegative(), refund: positive,
});
const ad = z.strictObject({
  store: z.uuid(), platform, kind: z.literal("ad"), ref: text.min(1).max(120), name: text.min(1).max(120),
  date: day, amount: positive,
});
export const report = z.discriminatedUnion("kind", [settlement, returned, ad]);
export const entry = z.discriminatedUnion("kind", [marketplaceOrder, settlement, returned, ad]);
export type Entry = z.infer<typeof entry>;
export type MarketOrder = z.infer<typeof marketplaceOrder>;
export type Settlement = z.infer<typeof settlement>;
export type ReturnRow = z.infer<typeof returned>;
export type Ad = z.infer<typeof ad>;
export type ImportData = { revision: number; stores: Store[]; rows: Entry[]; examples?: Entry[] };
export const correction = z.strictObject({
  business: z.uuid(), revision: z.int().nonnegative(), store: identity.store, ref: identity.ref,
  units: z.array(z.int().min(0).max(1e6)).min(1).max(100),
});
export const confirmation = z.strictObject({ business: z.uuid(), session: z.uuid(), revision: z.int().nonnegative() });
export const csvOrder = z.strictObject({
  kind: z.literal("csv"), ref: text.min(1).max(120).refine(v => !/^[0-9.]+e[+-]?\d+$/i.test(v)),
  date: day, customer: text.min(1).max(250), platform: z.enum(salesPlatforms),
  shipStatus: z.enum(["Dikirim", "Belum Dikirim"]), payStatus: z.enum(["Lunas", "Belum Lunas"]),
  discount: positive, fee: positive,
  items: z.array(z.strictObject({
    productId: z.uuid(), sku: text.min(1), qty: z.int().positive().max(999999999), price: positive, expectedCost: positive,
  })).min(1).max(100),
});
export type CsvOrder = z.infer<typeof csvOrder>;
export const importCommand = confirmation.extend({ csv: z.boolean() });
export const chunk = confirmation.extend({
  part: z.int().min(1), parts: z.int().min(1).max(500), count: z.int().min(1).max(10000),
  files: z.array(text.min(1).max(255)).min(1).max(50), rows: z.array(z.union([entry, csvOrder])).min(1).max(200),
}).refine(c => c.part <= c.parts && c.parts <= c.count &&
  (!c.rows.some(r => r.kind === "csv") || (c.files.length === 1 && c.rows.every(r => r.kind === "csv"))));
export type Chunk = z.infer<typeof chunk>;

export const orderKey = (row: Pick<Entry, "store" | "ref">) => JSON.stringify([row.store, row.ref]);
export function entryKey(row: Entry) {
  const key = [row.store, row.ref, row.kind];
  if (row.kind === "return") key.push(row.sku);
  else if (row.kind === "ad") key.push(row.date);
  else if (row.kind !== "order") key.push(row.date ?? "", row.category, row.event);
  return JSON.stringify(key);
}
