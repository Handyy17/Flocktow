import "server-only";
import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { configuration } from "./config";
import type { Database } from "./database.types";

export type Connection = Extract<ReturnType<typeof configuration>, { mode: "supabase" }>;

// Private requests are never cached or redirected, and always end.
export const transport: typeof fetch = (input, init) => {
  const timeout = AbortSignal.timeout(12_000);
  return fetch(input, {
    ...init, cache: "no-store", redirect: "error",
    signal: init?.signal ? AbortSignal.any([timeout, init.signal]) : timeout,
  });
};

// Only RSC, Proxy, Route Handlers and Server Actions access Supabase. The
// original HTML previews must not be able to read access or refresh tokens.
export function sessionClient(config: Connection, methods: CookieMethodsServer) {
  return createServerClient<Database>(config.url, config.key, {
    cookies: methods,
    db: { retry: false },
    cookieOptions: {
      name: config.cookie, path: "/", httpOnly: true, sameSite: "lax",
      secure: config.appOrigin?.startsWith("https:") ?? false,
    },
    global: { fetch: transport },
  });
}

export async function serverClient(config: Connection, writable = false) {
  const store = await cookies();
  return sessionClient(config, {
    getAll: () => store.getAll(),
    setAll(values) {
      // Proxy is responsible for the cookie lifecycle during RSC rendering.
      if (writable) for (const { name, value, options } of values) store.set(name, value, options);
    },
  });
}
