"use client";

import { Alert } from "@/components/ui/alert";
import { useWorkspace } from "@/components/workspace";
import type { Menu } from "@/lib/navigation";
import { ownerAccess } from "./owner-access";
import { useLogout } from "./use-logout";

export function BusinessAlert({ message, next }: { message: string; next: Menu }) {
  const { email } = useWorkspace();
  const signInAgain = useLogout(next);
  const accountIssue = Object.values(ownerAccess).some(reason => reason === message);

  return <Alert variant="destructive">
    Gagal memuat: {message}
    {accountIssue && <>
      <p style={{ marginTop: 10, overflowWrap: "anywhere" }}>Akun aktif: <b>{email}</b></p>
      <p style={{ marginTop: 6 }}>Gunakan akun Owner utama atau Owner tambahan yang sudah diberi akses. Jika email sudah benar, minta administrator memeriksa akses bisnis di Supabase.</p>
      <button type="button" className="btn" style={{ marginTop: 12 }} onClick={signInAgain}>
        Masuk ulang sebagai Owner
      </button>
    </>}
  </Alert>;
}
