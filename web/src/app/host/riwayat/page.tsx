import type { Metadata } from "next";
import { requireHost } from "@/features/auth/session";
import { HostHistory } from "@/features/host/host-history";
import { HostShell } from "@/features/host/host-shell";
import { historyView } from "@/features/host/queries";

export const metadata: Metadata = { title: "Riwayat - Flocktow" };

export default async function Page({ searchParams }: PageProps<"/host/riwayat">) {
  const [{ account }, view] = await Promise.all([requireHost(), historyView(await searchParams)]);
  return <HostShell account={account} notice={view.kind === "history" ? undefined : view} title="Riwayat" current="/host/riwayat">
    {view.kind === "history" && <HostHistory period={view.period} range={view.range} latest={view.latest}
      records={view.records} sessions={view.sessions} now={view.now} />}
  </HostShell>;
}
