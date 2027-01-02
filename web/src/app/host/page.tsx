import { redirect } from "next/navigation";
import { currentSession, requireHost } from "@/features/auth/session";
import { HostPage } from "@/features/host/host-page";
import { HostShell } from "@/features/host/host-shell";
import { qrCode } from "@/features/host/model";
import { hostView } from "@/features/host/queries";

export default async function Page({ searchParams }: PageProps<"/host">) {
  // The studio QR opens /host?k=..., often before the Host has signed in.
  const code = qrCode((await searchParams).k);
  if (code && !await currentSession()) redirect(`/login?k=${code}`);
  const [{ account }, view] = await Promise.all([requireHost(), hostView()]);
  return <HostShell account={account} notice={view.kind === "home" ? undefined : view} title={view.kind === "home" ? `Halo, ${view.host.name}` : ""} current="/host">
    {view.kind === "home" && <HostPage host={view.host} records={view.records} sessions={view.sessions} now={view.now} code={code} />}
  </HostShell>;
}
