"use client";

import { useConfirmation } from "@/components/confirm-dialog";
import type { Menu } from "@/lib/navigation";
import { logout } from "./actions";

export function useLogout(next?: Menu) {
  const confirm = useConfirmation();
  return () => confirm({
    title: next ? "Masuk ulang sebagai Owner?" : "Keluar dari akun Flocktow?",
    description: next ? "Sesi ini akan ditutup. Setelah login kembali, Anda akan diarahkan ke halaman ini."
      : "Sesi ini akan ditutup dan Anda akan kembali ke halaman login.",
    actionLabel: next ? "Keluar dan Masuk Ulang" : "Keluar",
    async run() {
      try {
        await logout();
        window.location.replace(next ? `/login?logout=1&next=${next}` : "/login?logout=1");
      } catch {
        throw new Error("Tidak dapat keluar dari sesi. Periksa koneksi dan coba lagi.");
      }
    },
  });
}
