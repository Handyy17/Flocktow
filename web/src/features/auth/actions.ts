"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { emailInput } from "@/lib/email";
import { configuration } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";
import { demoCookie, demoEmail, requireAppHost, roleOf, type Role } from "./session";

const credentials = z.object({ email: emailInput, password: z.string().min(1).max(4096) });
const invalid = { error: "Email atau kata sandi salah. Periksa kembali dan coba lagi." };

export async function login(email: string, password: string): Promise<{ error?: string; role?: Role }> {
  await requireAppHost();
  const settings = configuration();
  if (settings.mode === "invalid") return { error: "Layanan masuk belum tersedia. Hubungi pengelola Flocktow." };
  const parsed = credentials.safeParse({ email, password });
  if (!parsed.success) return invalid;
  if (settings.mode === "demo") {
    if (parsed.data.email !== demoEmail || password !== "demo-flocktow") return invalid;
    (await cookies()).set(demoCookie, "preview", {
      httpOnly: true, sameSite: "lax", path: "/", secure: settings.appOrigin?.startsWith("https:") ?? false,
    });
    return {};
  }
  const client = await serverClient(settings, true);
  const { data, error } = await client.auth.signInWithPassword(parsed.data);
  if (error || !data.user || !data.session) {
    return error?.code === "invalid_credentials" ? invalid : { error: "Belum bisa masuk. Periksa akun dan koneksi internet, lalu coba lagi." };
  }
  (await cookies()).delete(demoCookie);
  return { role: roleOf(data.user) };
}

export async function logout() {
  await requireAppHost();
  const store = await cookies();
  const settings = configuration();
  if (settings.mode === "supabase") {
    const client = await serverClient(settings, true);
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw new Error("Belum bisa keluar. Coba lagi.");
  }
  store.delete(demoCookie);
}
