import type { ReactNode } from "react";
import { headers } from "next/headers";
import { requireSession } from "@/features/auth/session";
import { demoData, marketingOnly } from "@/features/dashboard/demo";
import { today } from "@/lib/format";
import { menuFrom } from "@/lib/navigation";
import { WorkspaceProvider } from "@/components/workspace";
import { ConfirmationProvider } from "@/components/confirm-dialog";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const path = (await headers()).get("x-flocktow-path");
  const next = menuFrom(path?.slice(1));
  const { account, client } = await requireSession(next === "dashboard" ? undefined : next);
  return (
    <ConfirmationProvider key={account.id}>
      <WorkspaceProvider account={account} initial={client ? marketingOnly() : demoData()} day={today()}>
        {children}
      </WorkspaceProvider>
    </ConfirmationProvider>
  );
}
