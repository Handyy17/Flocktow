import "server-only";
import { createClient } from "@supabase/supabase-js";
import { transport, type Connection } from "./server";

// The secret key bypasses RLS. Hand out Auth account management only, so this
// key can never read or write business data. That always uses the user's JWT.
export function authAdmin({ url }: Connection) {
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!key || !/^sb_secret_[\w-]+$/.test(key)) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: transport },
  }).auth.admin;
}
