import { z } from "zod";
import type { Tables } from "../../lib/supabase/database.types";
import type { Product } from "../dashboard/model";

export type StockProduct = Product & { size: string; color: string };
export type Movement = {
  id: string; productId: string; timestamp: string; type: string; delta: number;
  before?: number; after?: number; ref?: string; note?: string;
};
export type Inventory =
  | { mode: "demo" }
  | { mode: "error"; message: string }
  | { mode: "supabase"; businessId: string; products: StockProduct[]; movements: Movement[] };

export function toProduct(row: Omit<Tables<"products">, "business_id" | "created_at" | "updated_at">): StockProduct {
  return {
    id: row.id, sku: row.sku, name: row.name, barcode: row.barcode ?? "", variant: row.variant,
    category: row.category || "Lainnya", location: row.location || "Gudang", size: row.size, color: row.color, active: row.is_active,
    stock: row.stock_qty, minimum: row.min_stock, cost: row.cost_price, price: row.selling_price,
  };
}

const types: Record<string, string> = {
  opening: "Stok Awal", stock_in: "Stok Masuk", adjustment: "Penyesuaian", sale: "Penjualan", sale_cancel: "Pembatalan",
};
export function toMovement(row: Omit<Tables<"stock_movements">, "business_id" | "actor_id">): Movement {
  return {
    id: row.id, timestamp: row.created_at, productId: row.product_id,
    type: types[row.movement_type] ?? row.movement_type, delta: row.qty_delta,
    before: row.before_qty, after: row.after_qty, ref: row.reference ?? "", note: row.note,
  };
}

export function stockStatus(product: Product) {
  return product.stock <= 0 ? "Habis" : product.stock <= product.minimum ? "Menipis" : "Aman";
}

const text = z.string().trim().max(500);
const required = text.min(1);
const units = z.number().int().min(0).max(2_147_483_647);
const price = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER / 100).multipleOf(0.01);
const master = {
  sku: required.toUpperCase(), name: required, barcode: text, category: required,
  variant: text, size: text, color: text, location: required, minimum: units,
  cost: price, price, active: z.boolean(),
};
export const movementKinds = ["Stok Masuk", "Penyesuaian Tambah", "Penyesuaian Kurang"] as const;
export const commandSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("create"), ...master, stock: units, active: z.literal(true) }),
  z.strictObject({ kind: z.literal("edit"), ...master, id: z.uuid() }),
  z.strictObject({ kind: z.literal("adjust"), id: z.uuid(), type: z.enum(movementKinds),
    qty: units.positive(), reason: required }),
]);
export type Command = z.infer<typeof commandSchema>;

export function adjustment(input: Extract<Command, { kind: "adjust" }>) {
  return {
    p_product_id: input.id, p_reason: input.reason,
    p_kind: input.type === "Stok Masuk" ? "stock_in" : "adjustment",
    p_delta: input.type === "Penyesuaian Kurang" ? -input.qty : input.qty,
  };
}

export function masterValues(input: Exclude<Command, { kind: "adjust" }>) {
  return {
    sku: input.sku, name: input.name, barcode: input.barcode || null,
    variant: input.variant, size: input.size, color: input.color, category: input.category,
    location: input.location, min_stock: input.minimum, cost_price: input.cost,
    selling_price: input.price, is_active: input.active,
  };
}

export function stockCsv(rows: StockProduct[]) {
  function escape(value: string | number) {
    const text = String(value);
    const prefix = /^[\s]*[=+@-]/.test(text) ? "'" : "";
    return `"${prefix}${text.replaceAll('"', '""')}"`;
  }
  const header = ["Barcode", "SKU", "Produk", "Varian", "Kategori", "Lokasi", "Stok", "Minimum", "HPP Unit", "Harga Unit", "Status"];
  const values = rows.map(p => [p.barcode, p.sku, p.name, p.variant, p.category, p.location,
    p.stock, p.minimum, p.cost, p.price, stockStatus(p)]);
  return "\ufeff" + [header, ...values].map(row => row.map(escape).join(",")).join("\r\n");
}
