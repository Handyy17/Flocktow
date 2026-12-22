import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { currentSession } from "@/features/auth/session";
import { allRows, ownerBusiness } from "@/features/inventory/queries";
import { entry, marketplaceOrder, orderKey, report, storeSchema, type ImportData } from "./schema";
import { reconcile } from "./finance";

type Client = SupabaseClient<Database>;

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

export async function marketplace(client: Client, businessId: string) {
  const settings = () => client.from("import_settings").select("revision").eq("business_id", businessId).maybeSingle();
  const { data, error } = await settings();
  if (error) throw error;
  if (!data) return;
  const [stores, orders, reports, examples] = await Promise.all([
    allRows(start => client.from("marketplace_stores").select("id,platform,name", { count: "exact" })
      .eq("business_id", businessId).order("id").range(start, start + 999)),
    allRows(start => client.from("marketplace_orders").select("id,version,payload", { count: "exact" })
      .eq("business_id", businessId).order("id").range(start, start + 999)),
    allRows(start => client.from("marketplace_reports").select("payload", { count: "exact" })
      .eq("business_id", businessId).order("id").range(start, start + 999)),
    allRows(start => client.from("import_examples").select("payload", { count: "exact" })
      .eq("business_id", businessId).order("id").range(start, start + 999)),
  ]);
  // Detect changes between pages and between separate PostgREST reads.
  if ((await settings()).data?.revision !== data.revision) throw Error("Data impor berubah.");
  const saved = orders.map(o => ({ id: o.id, version: o.version, order: marketplaceOrder.parse(o.payload) }));
  const metadata = new Map(saved.map(o => [orderKey(o.order), o]));
  const imports: ImportData = {
    revision: data.revision, stores: storeSchema.array().parse(stores), examples: examples.map(r => entry.parse(r.payload)),
    rows: [...saved.map(o => o.order), ...reports.map(r => report.parse(r.payload))],
  };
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
