import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { requireSession } from "@/features/auth/session";
import { ownerAccess } from "@/features/auth/owner-access";
import { toMovement, toProduct, type Inventory } from "./model";

export type Client = SupabaseClient<Database>;
const unavailable = "Data bisnis tidak dapat dimuat. Periksa koneksi internet dan coba lagi.";
const rowLimit = 10_000;

async function additionalOwnerBusiness(client: Client, ownerId: string) {
  // RLS checks the active membership and the joined business in one read.
  const { data, error } = await client.from("business_members")
    .select("user_id,business_id,role,revoked_at,business:businesses!inner(id,name)")
    .eq("user_id", ownerId).eq("role", "owner").is("revoked_at", null).limit(2);
  // The pre-migration schema only has primary owners.
  if (error?.code === "PGRST205" || error?.code === "42P01") return { error: ownerAccess.missing } as const;
  if (error?.code === "42501") return { error: ownerAccess.denied } as const;
  if (error || !Array.isArray(data)) return { error: unavailable } as const;
  if (!data.length) return { error: ownerAccess.missing } as const;
  if (data.length > 1) return { error: ownerAccess.multiple } as const;
  const member = data[0];
  if (member?.user_id !== ownerId || member.role !== "owner" || member.revoked_at !== null ||
      !member.business?.id || member.business.id !== member.business_id) return { error: ownerAccess.mismatch } as const;
  return { business: { id: member.business.id, name: member.business.name } } as const;
}

export async function ownerBusiness(client: Client, ownerId: string) {
  if (!ownerId) return { error: ownerAccess.mismatch } as const;
  // Never retry a failed or inconsistent primary lookup as a member.
  const { data, error } = await client.from("businesses").select("id,name,owner_id").eq("owner_id", ownerId).limit(2);
  if (error?.code === "42501") return { error: ownerAccess.denied } as const;
  if (error || !Array.isArray(data)) return { error: unavailable } as const;
  if (!data.length) return additionalOwnerBusiness(client, ownerId);
  if (data.length > 1) return { error: ownerAccess.multiple } as const;
  const row = data[0];
  if (!row?.id || row.owner_id !== ownerId) return { error: ownerAccess.mismatch } as const;
  return { business: { id: row.id, name: row.name } } as const;
}

// Deduplicate only the initial lookup within one server render. Actions and
// post-read access checks always use the uncached ownerBusiness above.
export const readBusiness = cache(ownerBusiness);

// A previously opened form can outlive a failed catalog refresh in another
// tab. Recheck both reads with the caller's JWT before issuing any write.
export async function catalogAvailable(client: Client, businessId: string) {
  const tables = ["products", "stock_movements"] as const;
  const reads = await Promise.all(tables.map(table => client.from(table)
    .select("id", { head: true, count: "exact" }).eq("business_id", businessId)));
  return reads.every(({ error, count }) => !error && count !== null && count <= rowLimit);
}

// PostgREST can cap pages below the requested size. Never treat a partial
// result as a complete catalog. Use an id tie-breaker for equal timestamps.
export async function allRows<T>(query: (offset: number) => PromiseLike<{
  data: T[] | null; count: number | null; error: unknown;
}>) {
  const rows: T[] = [];
  let total: number | undefined;
  do {
    const { data, count, error } = await query(rows.length);
    if (error || !data || count === null || (total !== undefined && count !== total)) throw Error(unavailable);
    total = count;
    if (total > rowLimit) throw new RangeError();
    rows.push(...data);
    if (!data.length && rows.length < total) throw Error(unavailable);
  } while (rows.length < total);
  if (rows.length !== total) throw Error(unavailable);
  return rows;
}

export async function businessProducts(client: Client, businessId: string) {
  const products = await allRows(start => client.from("products")
    .select("business_id,id,sku,barcode,name,variant,size,color,category,location,stock_qty,min_stock,cost_price,selling_price,is_active", { count: "exact" })
    .eq("business_id", businessId).order("sku").range(start, start + 999));
  if (new Set(products.map(p => p.id)).size !== products.length || products.some(p => p.business_id !== businessId)) {
    throw Error("Katalog tidak sesuai.");
  }
  return products.map(toProduct);
}

export async function businessMovements(client: Client, businessId: string) {
  const rows = await allRows(start => client.from("stock_movements")
    .select("business_id,id,product_id,created_at,movement_type,qty_delta,before_qty,after_qty,reference,note", { count: "exact" })
    .eq("business_id", businessId).order("created_at", { ascending: false }).order("id").range(start, start + 999));
  if (new Set(rows.map(m => m.id)).size !== rows.length || rows.some(m => m.business_id !== businessId)) {
    throw Error("Mutasi tidak sesuai.");
  }
  return rows.map(toMovement);
}

export async function inventory(): Promise<Inventory> {
  const { client, account } = await requireSession("stok");
  if (!client) return { mode: "demo" };
  try {
    const result = await readBusiness(client, account.id);
    if (!result.business) return { mode: "error", message: result.error };
    const businessId = result.business.id;
    const [products, movements] = await Promise.all([
      businessProducts(client, businessId),
      businessMovements(client, businessId),
    ]);
    return { mode: "supabase", businessId, products, movements };
  } catch (error) {
    return { mode: "error", message: error instanceof RangeError
      ? "Data melebihi batas 10.000 baris. Hubungi pengelola Flocktow." : unavailable };
  }
}
