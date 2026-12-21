import { redirect } from "next/navigation";
import { demoSignedIn } from "@/features/auth/session";

export default async function Home() {
  redirect((await demoSignedIn()) ? "/dashboard" : "/login");
}
