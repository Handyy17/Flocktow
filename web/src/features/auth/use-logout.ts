"use client";

import { useConfirmation } from "@/components/confirm-dialog";
import type { Menu } from "@/lib/navigation";
import { logout } from "./actions";

export function useLogout(next?: Menu) {
  const confirm = useConfirmation();
  return () => confirm({
    title: next ? "Masuk ulang sebagai Owner?" : "Keluar dari akun Flocktow?",
    description: next ? "Setelah masuk lagi, Anda akan kembali ke halaman ini."
      : "Anda akan kembali ke halaman masuk.",
    actionLabel: next ? "Keluar dan Masuk Ulang" : "Keluar",
    async run() {
      try {
        await logout();
        window.location.replace(next ? `/login?logout=1&next=${next}` : "/login?logout=1");
      } catch {
        throw new Error("Belum bisa keluar dari akun. Periksa koneksi dan coba lagi.");
      }
    },
  });
}
