"use client";

import { useTransition } from "react";
import { useWorkspace } from "@/components/workspace";
import type { Menu } from "@/lib/navigation";
import { logout } from "./actions";
import { ownerAccess } from "./owner-access";

export function BusinessAlert({ message, next }: { message: string; next: Menu }) {
  const { email, toast } = useWorkspace();
  const [busy, start] = useTransition();
  const accountIssue = Object.values(ownerAccess).some(reason => reason === message);

  function signInAgain() {
    if (!confirm("Keluar dari sesi ini dan masuk kembali sebagai Owner?")) return;
    start(async () => {
      try {
        await logout();
        window.location.replace(`/login?logout=1&next=${next}`);
      } catch {
        toast("Tidak dapat keluar dari sesi. Periksa koneksi dan coba lagi.", true);
      }
    });
  }

  return <div className="note-box" role="alert">
    Gagal memuat: {message}
    {accountIssue && <>
      <p style={{ marginTop: 10, overflowWrap: "anywhere" }}>Akun aktif: <b>{email}</b></p>
      <p style={{ marginTop: 6 }}>Gunakan akun Owner utama atau Owner tambahan yang sudah diberi akses. Jika email sudah benar, minta administrator memeriksa akses bisnis di Supabase.</p>
      <button type="button" className="btn" style={{ marginTop: 12 }} disabled={busy} onClick={signInAgain}>
        {busy ? "Keluar…" : "Masuk ulang sebagai Owner"}
      </button>
    </>}
  </div>;
}
