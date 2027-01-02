import type { Metadata } from "next";
import { requireHost } from "@/features/auth/session";
import { HostSchedule } from "@/features/host/host-schedule";
import { HostShell } from "@/features/host/host-shell";
import { hostView } from "@/features/host/queries";

export const metadata: Metadata = { title: "Jadwal - Flocktow" };

export default async function Page() {
  const [{ account }, view] = await Promise.all([requireHost(), hostView()]);
  return <HostShell account={account} notice={view.kind === "home" ? undefined : view} title="Jadwal" current="/host/jadwal">
    {view.kind === "home" && <HostSchedule host={view.host} now={view.now} />}
  </HostShell>;
}
