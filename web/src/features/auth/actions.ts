"use server";

import { cookies } from "next/headers";
import { demoCookie, demoEmail, requireLocalHost } from "./session";

export async function loginDemo(email: string, password: string) {
  await requireLocalHost();
  if (typeof email !== "string" || email.trim().toLowerCase() !== demoEmail || password !== "demo-flocktow") {
    return false;
  }
  (await cookies()).set(demoCookie, "preview", { httpOnly: true, sameSite: "lax", path: "/" });
  return true;
}

export async function logoutDemo() {
  await requireLocalHost();
  (await cookies()).delete(demoCookie);
}
