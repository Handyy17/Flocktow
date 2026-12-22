import "server-only";
import { requireSession } from "@/features/auth/session";
import { allRows, businessProducts, ownerBusiness } from "@/features/inventory/queries";
import { savedOrder, type SalesData } from "./model";
import { marketplace } from "@/features/smart-import/queries";

export async function salesData(): Promise<SalesData | { error: string }> {
  const { account, client } = await requireSession("penjualan");
  if (!client) return { error: "Penjualan Supabase memerlukan sesi Owner." };
  try {
    const result = await ownerBusiness(client, account.id);
    if (!result.business) return { error: result.error };
    const businessId = result.business.id;
    // Embed items in the same SQL read as the order and version. Reject an
    // incomplete response instead of saving a truncated basket on the next edit.
    const [products, rows, market] = await Promise.all([
      businessProducts(client, businessId),
      allRows(start => client.from("sales_orders").select(`
        id,number:order_number,source,version,date:order_date,customer,platform,state,shipStatus:ship_status,
        payStatus:pay_status,method,discount,fee,notes,item_count,
        items:sales_order_items(lineId:id,productId:product_id,position,sku,name,variant,qty,price:unit_price,expectedCost:unit_cost)
      `, { count: "exact" }).eq("business_id", businessId).in("source", ["manual", "flocktow_csv"])
        .order("order_date", { ascending: false }).order("order_number", { ascending: false }).range(start, start + 999)),
      marketplace(client, businessId),
    ]);
    const ids = new Set(products.map(p => p.id));
    const orders = rows.map(row => {
      row.items.sort((a, b) => a.position - b.position);
      if (row.item_count !== row.items.length || row.items.some((i, index) => i.position !== index + 1 || !ids.has(i.productId))) {
        throw Error("Rincian penjualan tidak lengkap.");
      }
      return savedOrder.parse(row);
    });
    if (market?.sales.some(o => o.items.some(i => !i.productId || !ids.has(i.productId)))) {
      throw Error("Katalog impor tidak lengkap.");
    }
    return { businessId, products, orders: [...orders, ...market?.sales ?? []], imports: market?.imports };
  } catch (error) {
    return { error: error instanceof RangeError ? "Jumlah data melebihi batas 10.000 baris untuk versi frontend ini."
      : "Katalog atau rincian penjualan Supabase tidak dapat dimuat." };
  }
}
