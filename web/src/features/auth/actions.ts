"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { configuration } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";
import { demoCookie, demoEmail, requireLocalHost } from "./session";

const credentials = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()), password: z.string().min(1).max(4096) });
const invalid = "Login gagal: Invalid login credentials";

export async function login(email: string, password: string) {
  await requireLocalHost();
  const settings = configuration();
  if (settings.mode === "invalid") return "Konfigurasi Supabase lokal tidak valid. Periksa .env.local.";
  const parsed = credentials.safeParse({ email, password });
  if (!parsed.success) return invalid;
  if (settings.mode === "demo") {
    if (parsed.data.email !== demoEmail || password !== "demo-flocktow") return invalid;
    (await cookies()).set(demoCookie, "preview", { httpOnly: true, sameSite: "lax", path: "/" });
  } else {
    const client = await serverClient(settings, true);
    const { data, error } = await client.auth.signInWithPassword(parsed.data);
    if (error || !data.user || !data.session) {
      return error?.code === "invalid_credentials" ? invalid : "Login gagal: Periksa akun dan koneksi Supabase lokal.";
    }
    (await cookies()).delete(demoCookie);
  }
  return null;
}

export async function logout() {
  await requireLocalHost();
  const store = await cookies();
  const settings = configuration();
  if (settings.mode === "supabase") {
    const client = await serverClient(settings, true);
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw new Error("Logout gagal: Coba lagi.");
  }
  store.delete(demoCookie);
}
