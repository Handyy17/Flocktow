import type { ReactNode } from "react";
import { requireDemo } from "@/features/auth/session";
import { demoData } from "@/features/dashboard/demo";
import { today } from "@/lib/format";
import { Shell } from "@/components/shell";
import { WorkspaceProvider } from "@/components/workspace";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const email = await requireDemo();
  return (
    <WorkspaceProvider email={email} initial={demoData()} day={today()}>
      <Shell>{children}</Shell>
    </WorkspaceProvider>
  );
}
