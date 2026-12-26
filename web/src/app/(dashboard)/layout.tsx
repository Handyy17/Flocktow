import type { ReactNode } from "react";
import { headers } from "next/headers";
import { requireSession } from "@/features/auth/session";
import { demoData } from "@/features/dashboard/demo";
import { today } from "@/lib/format";
import { WorkspaceProvider } from "@/components/workspace";
import { ConfirmationProvider } from "@/components/confirm-dialog";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const path = (await headers()).get("x-flocktow-path");
  const next = path?.slice(1);
  const { account } = await requireSession(next === "stok" || next === "penjualan" || next === "operasional" || next === "investasi" || next === "absensi" ? next : undefined);
  return (
    <ConfirmationProvider key={account.id}>
      <WorkspaceProvider account={account} initial={demoData()} day={today()}>
        {children}
      </WorkspaceProvider>
    </ConfirmationProvider>
  );
}
