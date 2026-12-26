import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { applicationOrigin, configuration } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";

// A local UI fixture only. This cookie must never authorize any database access.
export const demoEmail = "owner@example.invalid";
export const demoCookie = "flocktow_stage1_demo";

export async function requireAppHost() {
  if (!applicationOrigin((await headers()).get("host"))) notFound();
}

export type Account = { id: string; email: string };

// React cache deduplicates only within the current server render.
export const currentSession = cache(async () => {
  await requireAppHost();
  const settings = configuration();
  if (settings.mode === "invalid") return null;
  if (settings.mode === "demo") {
    if ((await cookies()).get(demoCookie)?.value !== "preview") return null;
    return { account: { id: "synthetic", email: demoEmail }, client: null };
  }
  const client = await serverClient(settings);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.id || !user.email || user.is_anonymous) return null;
  return { account: { id: user.id, email: user.email }, client };
});

export async function requireSession(next?: "stok" | "penjualan" | "operasional" | "investasi" | "absensi") {
  const session = await currentSession();
  if (!session) redirect(next ? `/login?next=${next}` : "/login");
  return session;
}
