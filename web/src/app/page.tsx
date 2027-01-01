import { redirect } from "next/navigation";
import { currentSession, home } from "@/features/auth/session";

export default async function Home() {
  const session = await currentSession();
  redirect(session ? home(session) : "/login");
}
