import "server-only";
import { cache } from "react";
import { requireSession } from "@/features/auth/session";
import { allRows, businessProducts, readBusiness, type Client } from "@/features/inventory/queries";
import { savedOrder, type SalesData } from "./model";
import { initialRevision, marketplace } from "@/features/smart-import/queries";

// Read the basket and the order in one query, including historical unit costs.
export const businessSales = cache(async (client: Client, businessId: string) => {
  await initialRevision(client, businessId);
  const rows = await allRows(start => client.from("sales_orders").select(`
    business_id,id,number:order_number,source,version,date:order_date,customer,platform,state,shipStatus:ship_status,
    payStatus:pay_status,method,discount,fee,notes,item_count,
    items:sales_order_items(lineId:id,productId:product_id,position,sku,name,variant,qty,price:unit_price,expectedCost:unit_cost)
  `, { count: "exact" }).eq("business_id", businessId).in("source", ["manual", "flocktow_csv"])
    .order("order_date", { ascending: false }).order("order_number", { ascending: false }).range(start, start + 999));
  if (new Set(rows.map(r => r.id)).size !== rows.length) throw Error("Penjualan rangkap.");
  return rows.map(row => {
    row.items.sort((a, b) => a.position - b.position);
    if (row.business_id !== businessId || row.item_count !== row.items.length || row.items.some((i, index) => i.position !== index + 1)) {
      throw Error("Rincian penjualan tidak lengkap.");
    }
    return savedOrder.parse(row);
  });
});

export async function salesData(): Promise<SalesData | { error: string }> {
  const { account, client } = await requireSession("penjualan");
  if (!client) return { error: "Masuk dengan akun Owner untuk melihat data bisnis." };
  try {
    const result = await readBusiness(client, account.id);
    if (!result.business) return { error: result.error };
    const businessId = result.business.id;
    const [products, orders, market] = await Promise.all([
      businessProducts(client, businessId),
      businessSales(client, businessId),
      marketplace(client, businessId),
    ]);
    const ids = new Set(products.map(p => p.id));
    if (orders.some(o => o.items.some(i => !ids.has(i.productId))) || market?.sales.some(o => o.items.some(i => !i.productId || !ids.has(i.productId)))) {
      throw Error("Katalog impor tidak lengkap.");
    }
    return { businessId, products, orders: [...orders, ...market?.sales ?? []], imports: market?.imports };
  } catch (error) {
    return { error: error instanceof RangeError ? "Data melebihi batas 10.000 baris. Hubungi pengelola Flocktow."
      : "Katalog atau rincian penjualan tidak dapat dimuat. Periksa koneksi internet dan coba lagi." };
  }
}
