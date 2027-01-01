import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { applicationOrigin, configuration } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";
import type { Menu } from "@/lib/navigation";

// A local UI fixture only. This cookie must never authorize any database access.
export const demoEmail = "owner@example.invalid";
export const demoCookie = "flocktow_stage1_demo";

export async function requireAppHost() {
  if (!applicationOrigin((await headers()).get("host"))) notFound();
}

export type Account = { id: string; email: string };

// Chooses the page only. Supabase Auth never lets an account change its own
// app_metadata, and RLS still decides what each login can read.
export type Role = "owner" | "host" | "screen";
export const roleOf = (user: User): Role =>
  user.app_metadata.flocktow_host ? "host" : user.app_metadata.flocktow_screen ? "screen" : "owner";
export const home = ({ role }: { role: Role }) => role === "owner" ? "/dashboard" : role === "host" ? "/host" : "/layar";

// React cache deduplicates only within the current server render.
export const currentSession = cache(async () => {
  await requireAppHost();
  const settings = configuration();
  if (settings.mode === "invalid") return null;
  if (settings.mode === "demo") {
    if ((await cookies()).get(demoCookie)?.value !== "preview") return null;
    return { account: { id: "synthetic", email: demoEmail }, client: null, role: "owner" as const };
  }
  const client = await serverClient(settings);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.id || !user.email || user.is_anonymous) return null;
  return { account: { id: user.id, email: user.email }, client, role: roleOf(user) };
});

export async function requireSession(next?: Menu) {
  const session = await currentSession();
  if (!session) redirect(next ? `/login?next=${next}` : "/login");
  if (session.role !== "owner") redirect(home(session));
  return session;
}

async function requireRole(role: "host" | "screen") {
  const session = await currentSession();
  if (!session) redirect("/login");
  if (!session.client || session.role !== role) redirect(home(session));
  return session;
}
export const requireHost = () => requireRole("host");
export const requireScreen = () => requireRole("screen");
