import type { ReactNode } from "react";
import { headers } from "next/headers";
import { requireSession } from "@/features/auth/session";
import { demoData } from "@/features/dashboard/demo";
import { today } from "@/lib/format";
import { WorkspaceProvider } from "@/components/workspace";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const stock = (await headers()).get("x-flocktow-path") === "/stok";
  const { account } = await requireSession(stock ? "stok" : undefined);
  return (
    <WorkspaceProvider key={account.id} account={account} initial={demoData()} day={today()}>
      {children}
    </WorkspaceProvider>
  );
}
