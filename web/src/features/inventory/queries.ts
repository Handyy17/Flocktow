import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { requireSession } from "@/features/auth/session";
import { toMovement, toProduct, type Inventory } from "./model";

type Client = SupabaseClient<Database>;
const unavailable = "Tidak dapat mengambil data Supabase.";
const rowLimit = 10_000;

export async function ownerBusiness(client: Client, ownerId: string) {
  const { data, error } = await client.from("businesses").select("id,name").eq("owner_id", ownerId).limit(2);
  if (error) return { error: unavailable } as const;
  if (!data.length) return { error: "Akun Owner belum terhubung ke bisnis Flocktow (cek bootstrap dan RLS)." } as const;
  if (data.length > 1) return { error: "Ada lebih dari satu bisnis. Pilih bisnis secara eksplisit sebelum melanjutkan." } as const;
  return { business: data[0] } as const;
}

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
    .select("id,sku,barcode,name,variant,size,color,category,location,stock_qty,min_stock,cost_price,selling_price,is_active", { count: "exact" })
    .eq("business_id", businessId).order("sku").range(start, start + 999));
  return products.map(toProduct);
}

export async function inventory(): Promise<Inventory> {
  const { client, account } = await requireSession("stok");
  if (!client) return { mode: "demo" };
  try {
    const result = await ownerBusiness(client, account.id);
    if (!result.business) return { mode: "error", message: result.error };
    const businessId = result.business.id;
    const [products, movements] = await Promise.all([
      businessProducts(client, businessId),
      allRows(start => client.from("stock_movements")
        .select("id,product_id,created_at,movement_type,qty_delta,before_qty,after_qty,reference,note", { count: "exact" })
        .eq("business_id", businessId).order("created_at", { ascending: false }).order("id").range(start, start + 999)),
    ]);
    return { mode: "supabase", businessId, products, movements: movements.map(toMovement) };
  } catch (error) {
    return { mode: "error", message: error instanceof RangeError
      ? "Jumlah data melebihi batas 10.000 baris untuk versi frontend ini." : unavailable };
  }
}
