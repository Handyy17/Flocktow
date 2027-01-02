import "server-only";
import { ownerBusiness, type Client } from "@/features/inventory/queries";
import { stampOf } from "./model";

export async function latestChange(client: Client, ownerId: string) {
  const { business } = await ownerBusiness(client, ownerId);
  if (!business) return;
  const reads = await Promise.all((["host_attendance", "live_sessions"] as const).map(table => client.from(table)
    .select("updatedAt:updated_at").eq("business_id", business.id).order("updated_at", { ascending: false }).limit(1)));
  const [records, sessions] = reads.map(read => read.data);
  return records && sessions ? stampOf(records, sessions) : undefined;
}
