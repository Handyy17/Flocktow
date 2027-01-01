import "server-only";
import { recordRow } from "@/features/attendance/model";
import { isLate } from "@/features/attendance/time";
import { requireSession } from "@/features/auth/session";
import { ownerReport } from "@/features/finance/queries";
import { marketWarning } from "@/features/finance/report";
import type { Book } from "@/features/finance/book";
import { allRows, businessMovements, businessProducts, type Client } from "@/features/inventory/queries";
import { today } from "@/lib/format";
import type { Menu } from "@/lib/navigation";
import { dashboardSchema } from "./model";
import { dashboardBook, sidebarSummary, type SidebarData } from "./report";

type Module = Exclude<Menu, "dashboard" | "keuangan">;

async function lateToday(client: Client, businessId: string) {
  const day = today();
  const entries = await allRows(start => client.from("host_attendance")
    .select("business_id,id,version,hostId:host_id,date:work_date,shiftStart:shift_start,shiftEnd:shift_end,location,checkIn:check_in,checkOut:check_out,status", { count: "exact" })
    .eq("business_id", businessId).eq("work_date", day).order("id").range(start, start + 999));
  if (new Set(entries.map(e => `${e.hostId}:${e.shiftStart}`)).size !== entries.length ||
    entries.some(e => e.business_id !== businessId || e.date !== day)) throw Error("Absensi tidak sesuai.");
  return entries.filter(e => isLate(recordRow.parse(e))).length;
}

async function lowStock(client: Client, businessId: string) {
  const products = await allRows(start => client.from("products")
    .select("business_id,id,stock_qty,min_stock,is_active", { count: "exact" })
    .eq("business_id", businessId).order("id").range(start, start + 999));
  if (new Set(products.map(p => p.id)).size !== products.length ||
    products.some(p => p.business_id !== businessId || !Number.isInteger(p.stock_qty) || !Number.isInteger(p.min_stock) ||
      typeof p.is_active !== "boolean")) throw Error("Stok tidak sesuai.");
  return products.filter(p => p.is_active && p.stock_qty <= p.min_stock).length;
}

function alerts(book: Book, low?: number, late?: number) {
  const unsent = book.income.filter(o => !o.returned && o.shipStatus === "Belum Dikirim").length;
  return { low, late, unsent, warning: marketWarning(book) };
}

async function sidebarData(menu: Module) {
  const { client, account } = await requireSession(menu);
  if (!client) return;
  const report = await ownerReport(client, account.id, async id => {
    const [low, late] = await Promise.all([
      menu === "stok" || menu === "penjualan" ? undefined : lowStock(client, id).catch(() => undefined),
      menu === "absensi" ? undefined : lateToday(client, id).catch(() => undefined),
    ]);
    return { low, late };
  });
  if ("error" in report) return;
  const { businessId, book, extra } = report;
  return { businessId, summary: sidebarSummary(book), alerts: alerts(book, extra.low, extra.late) };
}

// Bind the summary to this page render, including Server Action refreshes.
// A failed financial read must not disable an otherwise usable module.
export async function withSidebar<T extends object>(menu: Module, page: Promise<T>) {
  const [data, report] = await Promise.all([page, sidebarData(menu)]);
  const sidebar: SidebarData | undefined = report && "businessId" in data && data.businessId === report.businessId
    ? report : undefined;
  return { data, sidebar };
}

async function catalog(client: Client, businessId: string) {
  const [products, movements] = await Promise.all([
    businessProducts(client, businessId), businessMovements(client, businessId),
  ]);
  const counts = new Map(products.map(p => [p.id, 0]));
  // ProductDetails displays at most eight movements. Strip reference and note.
  const recent = movements.filter(m => {
    const count = counts.get(m.productId);
    if (count === undefined) throw Error("Produk mutasi tidak tersedia.");
    counts.set(m.productId, count + 1);
    return count < 8;
  });
  return dashboardSchema.pick({ products: true, movements: true }).parse({ products, movements: recent });
}

export async function dashboardData() {
  const { client, account } = await requireSession();
  if (!client) return { mode: "demo" } as const;
  const report = await ownerReport(client, account.id, async id => {
    const [stock, late] = await Promise.all([
      catalog(client, id).catch(() => undefined), lateToday(client, id).catch(() => undefined),
    ]);
    return { stock, late };
  });
  if ("error" in report) return { mode: "error", message: report.error } as const;
  const { businessId, book, extra: { stock, late } } = report;
  const ids = new Set(book.income.flatMap(o => o.products.map(p => p.id)));
  const low = stock?.products.filter(p => p.active && p.stock <= p.minimum).length;
  const products = stock?.products.filter(p => ids.has(p.id)) ?? [];
  const movements = stock?.movements.filter(m => ids.has(m.productId)) ?? [];
  return { mode: "supabase", businessId, book: dashboardBook(book), products, movements,
    catalogIncomplete: !stock || products.length !== ids.size, alerts: alerts(book, low, late) } as const;
}
export type DashboardDataSource = Awaited<ReturnType<typeof dashboardData>>;
