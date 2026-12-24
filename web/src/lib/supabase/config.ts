type Settings = Record<string, string | undefined>;

export const localHost = (host: string | null) => /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host ?? "");

function site(value: string) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return;
    if (!localHost(url.host) && !/^[a-z0-9]+(?:[a-z0-9.-]*[a-z0-9])?$/i.test(url.hostname)) return;
    if (url.protocol !== "https:" && !(url.protocol === "http:" && localHost(url.host))) return;
    return url.origin;
  } catch { return; }
}

// Read at request time. The same build can serve Cloud or isolated UI tests.
// An incomplete configuration must never fall back to demo authentication.
export function configuration(env: Settings = process.env) {
  const mode = env.FLOCKTOW_MODE;
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  const app = env.FLOCKTOW_APP_URL?.trim();
  const appOrigin = app ? site(app) : undefined;
  if (app && !appOrigin) return { mode: "invalid" } as const;
  const remoteApp = appOrigin && !localHost(new URL(appOrigin).host);
  if (mode === "demo" && !url && !key && !remoteApp) return { mode: "demo", appOrigin } as const;
  const port = url?.match(/^http:\/\/(?:localhost|127\.0\.0\.1):(54321|55431)\/?$/)?.[1];
  const project = url?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1];
  if ((mode && mode !== "supabase") || (!port && !project) || (!project && remoteApp)
    || !key || !/^sb_publishable_[\w-]+$/.test(key)) {
    return { mode: "invalid" } as const;
  }
  return {
    mode: "supabase", target: project ? "cloud" : "local",
    url: project ? `https://${project}.supabase.co` : `http://127.0.0.1:${port}`, key, appOrigin,
    cookie: project ? `flocktow_cloud_${project}` : `flocktow_stage2_${port}`,
  } as const;
}

// Match the configured application, never a wildcard or a forwarded host from
// the caller. Without an application URL, development remains on loopback.
export function applicationOrigin(host: string | null, settings = configuration()) {
  if (!host) return;
  if (settings.mode !== "invalid" && settings.appOrigin) {
    return host.toLowerCase() === new URL(settings.appOrigin).host ? settings.appOrigin : undefined;
  }
  return localHost(host) ? `http://${host.toLowerCase()}` : undefined;
}

export function sameOrigin(headers: Headers, settings = configuration()) {
  const origin = applicationOrigin(headers.get("host"), settings);
  return !!origin && headers.get("origin") === origin;
}
