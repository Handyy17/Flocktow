"use server";

import { refresh } from "next/cache";
import { requireHost } from "@/features/auth/session";
import { configuration } from "@/lib/supabase/config";
import { serverClient } from "@/lib/supabase/server";
import { liveCommand } from "@/features/live/model";
import { hostProfiles, liveProblems, newPassword, punchCommand, punchProblems } from "./model";
import type { Answer } from "./use-repeat";

const unconfirmed = "Kata sandi belum dapat disimpan. Periksa koneksi internet dan coba lagi.";

function answer(code: string | undefined, problems: Record<string, string>, unknown: string): Answer {
  const known = problems[code ?? ""];
  return { error: known ?? `${unknown} Periksa koneksi internet, lalu coba lagi.`, code, final: !!known };
}

export async function punch(input: unknown): Promise<Answer> {
  const { client } = await requireHost();
  const parsed = punchCommand.safeParse(input);
  if (!parsed.success) return { error: "Periksa jadwal terbaru di halaman ini, lalu coba lagi.", final: true };
  const { data, error } = await client.rpc("flocktow_host_punch", { p_command: parsed.data });
  refresh();
  return !error && data ? { final: true } : answer(error?.code, punchProblems, "Absen belum dapat dikonfirmasi.");
}

export async function saveLive(input: unknown): Promise<Answer> {
  const { client } = await requireHost();
  const parsed = liveCommand.safeParse(input);
  if (!parsed.success) return answer("22023", liveProblems, "");
  const { data, error } = await client.rpc("flocktow_host_live", { p_command: parsed.data });
  refresh();
  return !error && data ? { final: true } : answer(error?.code, liveProblems, "Sesi live belum dapat dikonfirmasi.");
}

const messages: Record<string, string> = {
  same_password: "Gunakan kata sandi yang berbeda dari kata sandi sementara.",
  weak_password: "Kata sandi ini mudah ditebak. Gabungkan huruf besar, huruf kecil, angka dan simbol.",
  // Only with stricter settings in the Supabase project.
  reauthentication_needed: "Demi keamanan, keluar lalu masuk lagi sebelum membuat kata sandi baru.",
  current_password_required: "Kata sandi belum bisa diganti di sini. Hubungi Owner bisnis Anda.",
};

export async function choosePassword(expectedEmail: string, input: string): Promise<{ error?: string }> {
  const { account, client } = await requireHost();
  const password = newPassword.safeParse(input);
  if (!password.success) return { error: password.error.issues[0].message };
  const settings = configuration();
  if (settings.mode !== "supabase") return { error: unconfirmed };
  const before = await client.rpc("flocktow_host_profile");
  if (before.error) return { error: unconfirmed };
  const me = hostProfiles.safeParse(before.data).data?.at(0);
  if (account.email !== expectedEmail || !me?.active || !me.must_change_password) {
    refresh();
    return { error: "Status akun sudah berubah. Periksa kembali akun Anda." };
  }
  // Auth also signs out every other device.
  const { error } = await (await serverClient(settings, true)).auth.updateUser({ password: password.data });
  // The database decides: an answer can get lost after the change itself.
  const profile = hostProfiles.safeParse((await client.rpc("flocktow_host_profile")).data).data?.at(0);
  refresh();
  return profile?.active && profile.host_id === me.host_id && !profile.must_change_password
    ? {} : { error: messages[error?.code ?? ""] ?? unconfirmed };
}
