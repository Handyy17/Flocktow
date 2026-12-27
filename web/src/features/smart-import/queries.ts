import "server-only";
import { cache } from "react";
import { currentSession } from "@/features/auth/session";
import { allRows, ownerBusiness, type Client } from "@/features/inventory/queries";
import { entry, entryKey, marketplaceOrder, orderKey, report, storeSchema, type Ad, type ImportData } from "./schema";
import { reconcile } from "./finance";

export async function importOwner(expected: string) {
  const session = await currentSession();
  if (!session?.client) return { status: 401 } as const;
  const { client, account } = session;
  const { business } = await ownerBusiness(client, account.id);
  if (business?.id !== expected) return { status: 403 } as const;
  const settings = await client.from("import_settings").select("revision").eq("business_id", business.id).maybeSingle();
  if (!settings.data) return { status: 403 } as const;
  return { client, actor: account.id, business: business.id } as const;
}

export async function importRevision(client: Client, businessId: string) {
  const { data, error } = await client.from("import_settings").select("business_id,revision").eq("business_id", businessId).maybeSingle();
  if (error) throw error;
  if (data && (data.business_id !== businessId || !Number.isSafeInteger(data.revision) || data.revision < 0)) {
    throw Error("Revisi impor tidak sesuai.");
  }
  return data?.revision;
}

// Page and sidebar must start from the same revision, before reading any
// imported sales or advertising expenses. The final check remains uncached.
export const initialRevision = cache(importRevision);

// Only confirmed business records. Examples and private upload sessions are
// never financial inputs, even for accounts that can use Smart Import.
export const marketplaceRows = cache(async (client: Client, businessId: string) => {
  const [stores, orders, reports] = await Promise.all([
    allRows(start => client.from("marketplace_stores").select("business_id,id,platform,name", { count: "exact" })
      .eq("business_id", businessId).order("id").range(start, start + 999)),
    allRows(start => client.from("marketplace_orders").select("business_id,id,store_id,external_id,version,payload", { count: "exact" })
      .eq("business_id", businessId).order("id").range(start, start + 999)),
    allRows(start => client.from("marketplace_reports").select("business_id,id,store_id,platform,external_id,kind,event_date,payload", { count: "exact" })
      .eq("business_id", businessId).order("id").range(start, start + 999)),
  ]);
  for (const source of [stores, orders, reports]) {
    if (source.some(row => row.business_id !== businessId) || new Set(source.map(row => row.id)).size !== source.length) {
      throw Error("Identitas atau bisnis data impor tidak sesuai.");
    }
  }
  const saved = orders.map(o => {
    const order = marketplaceOrder.parse(o.payload);
    if (o.store_id !== order.store || o.external_id !== order.ref) throw Error("Identitas pesanan impor tidak sesuai.");
    return { id: o.id, version: o.version, order };
  });
  const ads = new Map<string, Ad>();
  const details = reports.map(r => {
    const row = report.parse(r.payload);
    // The cash and expense views use the relational keys and date. Never
    // attribute a JSON amount to a different order, shop or business day.
    if (r.kind !== row.kind || r.store_id !== row.store || r.platform !== row.platform || r.external_id !== row.ref ||
        r.event_date !== (row.kind === "return" ? null : row.date)) throw Error("Rincian laporan impor tidak sesuai.");
    if (row.kind === "ad") ads.set(r.id, row);
    return row;
  });
  const rows = [...saved.map(o => o.order), ...details];
  const platforms = new Map(stores.map(s => [s.id, s.platform]));
  if (rows.some(r => platforms.get(r.store) !== r.platform) || new Set(rows.map(entryKey)).size !== rows.length) {
    throw Error("Data impor rangkap atau toko tidak sesuai.");
  }
  return { saved, stores: storeSchema.array().parse(stores), rows, ads };
});

export async function marketplace(client: Client, businessId: string) {
  const revision = await initialRevision(client, businessId);
  if (revision === undefined) return;
  const [{ saved, stores, rows }, examples] = await Promise.all([
    marketplaceRows(client, businessId),
    allRows(start => client.from("import_examples").select("payload", { count: "exact" })
      .eq("business_id", businessId).order("id").range(start, start + 999)),
  ]);
  // Detect changes between pages and between separate PostgREST reads.
  if (await importRevision(client, businessId) !== revision) throw Error("Data impor berubah.");
  const metadata = new Map(saved.map(o => [orderKey(o.order), o]));
  const imports: ImportData = { revision, stores, rows, examples: examples.map(r => entry.parse(r.payload)) };
  const sales = reconcile([], imports.rows).preview.map(finance => {
    const { order, fee } = finance;
    const { id, version } = metadata.get(orderKey(order))!;
    return {
      ...order, id, version, fee, finance, number: order.ref, customer: `Pelanggan ${order.platform}`,
      source: "marketplace" as const, notes: "Smart Import · Riwayat tanpa mutasi stok",
      items: order.items.map((i, index) => ({ ...i, lineId: `${id}-${index}` })),
    };
  });
  return { imports, sales };
}
