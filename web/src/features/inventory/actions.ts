"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/features/auth/session";
import { adjustment, commandSchema, masterValues } from "./model";
import { catalogAvailable, ownerBusiness } from "./queries";

function failure(message: string) {
  return { ok: false, message } as const;
}

function rejected(error: { code: string; message: string } | null) {
  if (error?.code === "23505") return failure("SKU atau barcode sudah terdaftar pada bisnis Flocktow.");
  if (error?.code === "42501") return failure("Produk tidak ditemukan, nonaktif, atau akses ditolak.");
  if (error?.code === "P0001" && error.message.startsWith("Stok tidak cukup.")) return failure(error.message);
  if (error?.code === "22003") return failure("Jumlah atau harga melampaui batas yang diizinkan.");
  return failure("Penyimpanan belum dapat dikonfirmasi. Refresh Supabase dan periksa riwayat sebelum mengulang.");
}

export async function saveInventory(expectedBusiness: string, value: unknown) {
  const { client, account } = await requireSession("stok");
  if (!client) return failure("Data Stok hanya dapat ditinjau dalam demo lokal.");
  const parsed = commandSchema.safeParse(value);
  if (!parsed.success) return failure("Periksa kembali data produk, jumlah, dan alasan mutasi.");
  const input = parsed.data;
  // expectedBusiness is a stale-form guard only. Authorization and the RPC
  // business id always come from the verified owner and RLS.
  const { business } = await ownerBusiness(client, account.id);
  if (!business || business.id !== expectedBusiness || !await catalogAvailable(client, business.id)) {
    refresh();
    return failure("Data stok belum siap atau akun berubah. Klik Refresh Supabase untuk memuat ulang.");
  }
  let message: string;
  if (input.kind === "create") {
    const { data, error } = await client.rpc("flocktow_create_product", {
      p_business_id: business.id, p_sku: input.sku, p_name: input.name, p_barcode: input.barcode || undefined,
      p_variant: input.variant, p_size: input.size, p_color: input.color, p_category: input.category,
      p_location: input.location, p_initial_stock: input.stock, p_min_stock: input.minimum,
      p_cost_price: input.cost, p_selling_price: input.price,
    });
    if (error || !data) return rejected(error);
    message = "Produk baru berhasil ditambahkan ke Supabase.";
  } else if (input.kind === "edit") {
    const { data, error } = await client.from("products").update(masterValues(input))
      .eq("business_id", business.id).eq("id", input.id).select("id").maybeSingle();
    if (error) return rejected(error);
    if (!data) return failure("Edit produk tidak diizinkan atau produk sudah tidak ditemukan.");
    message = "Produk berhasil diperbarui di Supabase.";
  } else {
    const { data, error } = await client.rpc("flocktow_change_stock", {
      ...adjustment(input), p_reference: `UI-${crypto.randomUUID()}`,
    });
    if (error || typeof data !== "number") return rejected(error);
    message = `Mutasi tersimpan di Supabase. Stok terbaru: ${data} unit.`;
  }
  refresh();
  return { ok: true, message } as const;
}
