import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

// A local UI fixture only. This cookie must never authorize any database access.
export const demoEmail = "owner@example.invalid";
export const demoCookie = "flocktow_stage1_demo";

export async function requireLocalHost() {
  const host = (await headers()).get("host") ?? "";
  if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)) notFound();
}

export async function demoSignedIn() {
  await requireLocalHost();
  return (await cookies()).get(demoCookie)?.value === "preview";
}

export async function requireDemo() {
  if (!(await demoSignedIn())) redirect("/login");
  return demoEmail;
}
