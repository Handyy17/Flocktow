import type { Metadata } from "next";
import { ConfirmationProvider } from "@/components/confirm-dialog";
import { requireScreen } from "@/features/auth/session";
import { screenCode } from "@/features/screen/queries";
import { ScreenPage } from "@/features/screen/screen-page";
import "@/styles/screen.css";

export const metadata: Metadata = { title: "Layar QR Studio — Flocktow" };

export default async function Page() {
  const { account, client } = await requireScreen();
  const initial = await screenCode(client);
  return <ConfirmationProvider key={account.id}><ScreenPage initial={initial} /></ConfirmationProvider>;
}
