import { redirect } from "next/navigation";
import { ConfirmationProvider } from "@/components/confirm-dialog";
import { currentSession, requireHost } from "@/features/auth/session";
import { HostPage } from "@/features/host/host-page";
import { qrCode } from "@/features/host/model";
import { hostView } from "@/features/host/queries";
import "@/styles/host.css";

export default async function Page({ searchParams }: PageProps<"/host">) {
  // The studio QR opens /host?k=..., often before the Host has signed in.
  const code = qrCode((await searchParams).k);
  if (code && !await currentSession()) redirect(`/login?k=${code}`);
  const [{ account }, view] = await Promise.all([requireHost(), hostView()]);
  return <ConfirmationProvider key={account.id}><HostPage email={account.email} view={view} code={code} /></ConfirmationProvider>;
}
