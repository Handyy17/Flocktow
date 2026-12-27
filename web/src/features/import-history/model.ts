import { z } from "zod";
import { dateFmt } from "../../lib/format";
import type { Store } from "../smart-import/schema";

const count = z.int().nonnegative();
const stamp = z.iso.datetime({ offset: true });
export const batchSchema = z.object({
  id: z.uuid(), sample: z.boolean(), csv: z.boolean(), committed_at: stamp, undone_at: stamp.nullable(),
  files: z.array(z.string()), platforms: z.array(z.string()), preserved: z.array(z.string()).nullable(),
  first_date: z.iso.date().nullable(), last_date: z.iso.date().nullable(),
  created: count, updated: count, ledger: count, returns: count, ads: count, sku: count,
  refs: z.array(z.tuple([z.uuid().nullable(), z.string(), z.string()])),
});
export type Batch = z.infer<typeof batchSchema>;
export const pageSize = 10;
export type HistoryPage = { batches: Batch[]; active: number; total: number };
export const group = z.strictObject({ business: z.uuid(), session: z.uuid(), sample: z.boolean() });
const guard = z.string().regex(/^[a-f0-9]{64}$/);
export const undoCommand = group.extend({ guard });
export const outcome = z.union([
  z.object({ guard, removed: count, preserved: z.array(z.string()) }),
  z.object({ blocked: z.object({ at: stamp, sample: z.boolean(), platforms: z.array(z.string()) }) }),
  z.object({ error: z.string() }),
]);
export type Outcome = z.infer<typeof outcome>;

export const source = (b: Pick<Batch, "platforms">) =>
  b.platforms.map(p => p === "TikTok" ? "TikTok Shop" : p).join(" + ");
export const title = (b: Pick<Batch, "platforms" | "sample"> & { csv?: boolean }) =>
  b.sample ? "Data contoh Desember 2026" : b.csv ? "CSV Flocktow" : source(b);
export const when = (time: string) => new Date(time).toLocaleString("id-ID", {
  timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});
export function period(b: Batch) {
  return b.first_date && b.last_date ? [...new Set([b.first_date, b.last_date])].map(dateFmt).join(" – ") : "";
}
export function references(b: Batch, stores: Store[]) {
  const multi = new Set(stores.filter((a, i) => stores.some((s, j) => i !== j && s.platform === a.platform)).map(a => a.id));
  const names = new Map(stores.map(s => [s.id, s.name]));
  return b.refs.map(([id, platform, ref]) => {
    if (!id) return ref;
    const label = `${platform === "TikTok" ? "TT" : "SP"}-${ref}`;
    return multi.has(id) ? `${label} · ${names.get(id) ?? id}` : label;
  });
}
export function description(b: Batch) {
  return [b.created && `${b.created} pesanan baru`, b.updated && `${b.updated} diperbarui`, b.ledger && `${b.ledger} rincian keuangan`,
    b.returns && `${b.returns} retur`, b.ads && `${b.ads} biaya iklan`, b.sku && `${b.sku} SKU baru`].filter(Boolean).join(" · ");
}
export function impact(b: Batch, plan: Outcome) {
  return [
    b.created && `Hapus ${b.created} pesanan dari impor ini`,
    b.updated && `Pulihkan ${b.updated} pesanan ke kondisi sebelum impor`,
    b.ledger && `Batalkan perubahan pada ${b.ledger} rincian keuangan`,
    b.returns && `Batalkan perubahan pada ${b.returns} catatan retur`,
    b.ads && `Batalkan perubahan pada ${b.ads} biaya iklan`,
    b.sku && "removed" in plan && `Hapus ${plan.removed} SKU baru yang belum digunakan`,
  ].filter((item): item is string => typeof item === "string");
}
export function conflict(plan: Outcome) {
  if ("error" in plan) return plan.error;
  if ("blocked" in plan) {
    const b = plan.blocked;
    return `Ada transaksi yang sama di impor ${title(b)} (${when(b.at)}). Batalkan impor tersebut lebih dulu.`;
  }
}
export function receipt(b: Batch) {
  return [b.created && `${b.created} pesanan dihapus`, b.updated && `${b.updated} pesanan dipulihkan`,
    b.ledger && `${b.ledger} rincian keuangan dibatalkan`, b.returns && `${b.returns} retur dibatalkan`,
    b.ads && `${b.ads} biaya iklan dibatalkan`].filter(Boolean).join(" · ");
}
