import { createBrowserClient } from "@supabase/ssr";
import { configuration } from "./config";
import type { Database } from "./database.types";

// Independent, short-lived public client. Used to verify the permissions a
// browser has via the Data API, separately from the HttpOnly Next.js session.
export function browserClient(url: string, publishableKey: string) {
  const settings = configuration({
    NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
  });
  if (settings.mode !== "supabase") throw new Error("Konfigurasi Supabase tidak valid.");
  return createBrowserClient<Database>(settings.url, settings.key, {
    isSingleton: false,
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    db: { retry: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: "error", cache: "no-store" }) },
  });
}
