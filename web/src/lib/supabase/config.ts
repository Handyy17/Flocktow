type Settings = Record<string, string | undefined>;

// Read at request time. A build may be used for both local test suites.
// Never fall back to demo auth on incomplete or disallowed Supabase settings.
export function configuration(env: Settings = process.env) {
  const mode = env.FLOCKTOW_MODE;
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (mode === "demo" && !url && !key) return { mode: "demo" } as const;
  const port = url?.match(/^http:\/\/(?:localhost|127\.0\.0\.1):(54321|55431)\/?$/)?.[1];
  if ((mode && mode !== "supabase") || !port || !key || !/^sb_publishable_[\w-]+$/.test(key)) {
    return { mode: "invalid" } as const;
  }
  return {
    mode: "supabase", url: `http://127.0.0.1:${port}`, key,
    cookie: `flocktow_stage2_${port}`,
  } as const;
}

export const localHost = (host: string | null) => /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host ?? "");
