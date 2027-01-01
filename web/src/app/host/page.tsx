import { ConfirmationProvider } from "@/components/confirm-dialog";
import { requireHost } from "@/features/auth/session";
import { HostPage } from "@/features/host/host-page";
import { hostView } from "@/features/host/queries";
import "@/styles/host.css";

export default async function Page() {
  const [{ account }, view] = await Promise.all([requireHost(), hostView()]);
  return <ConfirmationProvider key={account.id}><HostPage email={account.email} view={view} /></ConfirmationProvider>;
}
